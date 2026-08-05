'use client';

// Store project drafts in IndexedDB. localStorage is too small for the
// audio base64 (can be 3-4MB), IndexedDB doesn't have that ~5MB cap.
//
// Each project gets its own numbered slot ("Draft 1", "Draft 2", ...) so
// starting a new project never overwrites a previous one.

const DB = 'faceless-studio';
const STORE = 'drafts';
const OLD_STORE = 'draft';
const OLD_KEY = 'current';

export interface DraftMeta {
  id: number;
  title: string;
  updatedAt: number;
  durationSec: number;
  segments: number;
}

/** Pulls the small, list-friendly fields out of a full persisted project so the drafts list never has to load the (much heavier) audio/footage blob just to render its cards. */
function summarize(data: unknown): { title: string; durationSec: number; segments: number } {
  const d = data as { script?: { title?: string; segments?: unknown[] }; durationSec?: number } | null;
  return {
    title: d?.script?.title?.trim() || 'Untitled',
    durationSec: d?.durationSec ?? 0,
    segments: d?.script?.segments?.length ?? 0,
  };
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(OLD_STORE)) db.createObjectStore(OLD_STORE);
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

let migrated = false;
/** One-time move of the old single-slot draft (pre-multi-draft) into the new store. */
async function migrateLegacy(db: IDBDatabase): Promise<void> {
  if (migrated) return;
  migrated = true;
  try {
    const old = await new Promise<unknown>((resolve) => {
      const tx = db.transaction(OLD_STORE, 'readonly');
      const req = tx.objectStore(OLD_STORE).get(OLD_KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(undefined);
    });
    if (old == null) return;
    const count = await new Promise<number>((resolve) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).count();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(0);
    });
    if (count > 0) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction([STORE, OLD_STORE], 'readwrite');
      tx.objectStore(STORE).add({ ...summarize(old), updatedAt: Date.now(), data: old });
      tx.objectStore(OLD_STORE).delete(OLD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    /* best-effort migration */
  }
}

export async function listDrafts(): Promise<DraftMeta[]> {
  try {
    const db = await open();
    await migrateLegacy(db);
    const records: any[] = [];
    const metas = await new Promise<DraftMeta[]>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const out: DraftMeta[] = [];
      const req = tx.objectStore(STORE).openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          records.push(cursor.value);
          const { id, title, updatedAt, durationSec, segments } = cursor.value;
          out.push({ id, title, updatedAt, durationSec: durationSec ?? 0, segments: segments ?? 0 });
          cursor.continue();
        } else {
          resolve(out);
        }
      };
      req.onerror = () => reject(req.error);
    });

    // Records saved before titles reflected the actual script were stuck on
    // a generic "Draft N" forever — backfill them from their own data now,
    // instead of waiting on a save that may never come again.
    const stale = records.filter((r) => {
      const real = summarize(r.data).title;
      return real !== 'Untitled' && real !== r.title;
    });
    if (stale.length) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE, 'readwrite');
        const store = tx.objectStore(STORE);
        for (const r of stale) {
          const fixed = summarize(r.data);
          store.put({ ...r, ...fixed });
          const meta = metas.find((m) => m.id === r.id);
          if (meta) Object.assign(meta, fixed);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }

    db.close();
    return metas.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

/** Create a new draft slot, titled after the script (falls back to "Untitled" if none yet). */
export async function createDraft(data: unknown): Promise<number> {
  const db = await open();
  const id = await new Promise<number>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const req = tx.objectStore(STORE).add({ ...summarize(data), updatedAt: Date.now(), data });
    req.onsuccess = () => resolve(req.result as number);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return id;
}

export async function saveDraft(id: number, data: unknown): Promise<void> {
  try {
    const db = await open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({ id, ...summarize(data), updatedAt: Date.now(), data });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    /* best-effort draft save */
  }
}

export async function loadDraft<T>(id: number): Promise<T | null> {
  try {
    const db = await open();
    const result = await new Promise<T | null>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(id);
      req.onsuccess = () => resolve((req.result?.data as T) ?? null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function deleteDraft(id: number): Promise<void> {
  try {
    const db = await open();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    /* ignore */
  }
}
