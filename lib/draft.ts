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
      tx.objectStore(STORE).add({ title: 'Draft 1', updatedAt: Date.now(), data: old });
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
    const metas = await new Promise<DraftMeta[]>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const out: DraftMeta[] = [];
      const req = tx.objectStore(STORE).openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          const { id, title, updatedAt } = cursor.value;
          out.push({ id, title, updatedAt });
          cursor.continue();
        } else {
          resolve(out);
        }
      };
      req.onerror = () => reject(req.error);
    });
    db.close();
    return metas.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

/** Create a new numbered draft slot ("Draft N") and return its id. */
export async function createDraft(data: unknown): Promise<number> {
  const existing = await listDrafts();
  const n = existing.length + 1;
  const db = await open();
  const id = await new Promise<number>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    const req = tx.objectStore(STORE).add({ title: `Draft ${n}`, updatedAt: Date.now(), data });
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
      const store = tx.objectStore(STORE);
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const existing = getReq.result;
        store.put({ id, title: existing?.title ?? `Draft ${id}`, updatedAt: Date.now(), data });
      };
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
