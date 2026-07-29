'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CaptionCue,
  EditClip,
  FootageClip,
  ScriptProvider,
  VideoScript,
  VoiceProvider,
  WordBoundary,
} from '@/lib/types';
import { defaultKenBurns } from '@/lib/kenburns';
import { saveDraft, loadDraft, clearDraft } from '@/lib/draft';

export type Phase = 'idle' | 'writing' | 'voicing' | 'gathering' | 'ready' | 'error';

interface TtsPayload {
  audioBase64: string;
  words: WordBoundary[];
  durationSec: number;
  ranges: { startSec: number; endSec: number }[];
  cues: CaptionCue[];
  srt: string;
}

export interface ProjectState {
  phase: Phase;
  error: string | null;
  script: VideoScript | null;
  audioBase64: string;
  durationSec: number;
  words: WordBoundary[];
  cues: CaptionCue[];
  clips: EditClip[];
  footage: Record<number, FootageClip[]>;
}

export interface RunOptions {
  scriptProvider: ScriptProvider;
  voiceProvider: VoiceProvider;
}

const initial: ProjectState = {
  phase: 'idle',
  error: null,
  script: null,
  audioBase64: '',
  durationSec: 0,
  words: [],
  cues: [],
  clips: [],
  footage: {},
};

type Persisted = Omit<ProjectState, 'phase' | 'error'>;

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error ?? `Request gagal (${res.status})`);
  return data as T;
}

export function useProject() {
  const [state, setState] = useState<ProjectState>(initial);
  const [draftAvailable, setDraftAvailable] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    loadDraft<Persisted>().then((d) => {
      if (d?.script) setDraftAvailable(true);
    });
  }, []);

  useEffect(() => {
    if (state.phase !== 'ready') return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      const { phase, error, ...persisted } = state;
      void saveDraft(persisted);
    }, 800);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [state]);

  const run = useCallback(async (topic: string, opts: RunOptions) => {
    setState({ ...initial, phase: 'writing' });
    try {
      const { script } = await postJson<{ script: VideoScript }>('/api/generate', {
        topic,
        provider: opts.scriptProvider,
      });
      setState((s) => ({ ...s, script, phase: 'voicing' }));

      const tts = await postJson<TtsPayload>('/api/tts', {
        script,
        provider: opts.voiceProvider,
      });
      const clips: EditClip[] = script.segments.map((seg, i) => ({
        segmentIndex: i,
        startSec: tts.ranges[i]?.startSec ?? 0,
        endSec: tts.ranges[i]?.endSec ?? 0,
        clip: null,
        trimStartSec: 0,
        kenBurns: defaultKenBurns(seg.type),
      }));
      setState((s) => ({
        ...s,
        audioBase64: tts.audioBase64,
        durationSec: tts.durationSec,
        words: tts.words,
        cues: tts.cues,
        clips,
        phase: 'gathering',
      }));

      await Promise.all(
        script.segments.map(async (seg, i) => {
          try {
            const { clips: found } = await postJson<{ clips: FootageClip[] }>('/api/footage', {
              keywords: seg.keywords,
            });
            setState((s) => {
              const nextClips = [...s.clips];
              if (found[0]) nextClips[i] = { ...nextClips[i], clip: found[0] };
              return { ...s, footage: { ...s.footage, [i]: found }, clips: nextClips };
            });
          } catch {
            /* satu segmen gagal tidak menggagalkan semua */
          }
        }),
      );

      setState((s) => ({ ...s, phase: 'ready' }));
    } catch (err: any) {
      setState((s) => ({ ...s, phase: 'error', error: err?.message ?? 'Terjadi kesalahan.' }));
    }
  }, []);

  const research = useCallback(async (index: number, keywords: string[]) => {
    try {
      const { clips: found } = await postJson<{ clips: FootageClip[] }>('/api/footage', {
        keywords,
      });
      setState((s) => ({ ...s, footage: { ...s.footage, [index]: found } }));
    } catch {
      /* biarkan hasil lama */
    }
  }, []);

  const generateImageFor = useCallback(async (index: number, prompt: string) => {
    const { url } = await postJson<{ url: string }>('/api/image', { prompt });
    const aiClip: FootageClip = {
      id: `ai-${index}-${Date.now()}`,
      source: 'ai',
      kind: 'image',
      thumb: url,
      videoUrl: url,
      width: 1280,
      height: 720,
      durationSec: 0,
      author: 'AI',
      pageUrl: url,
    };
    setState((s) => {
      const clips = [...s.clips];
      clips[index] = { ...clips[index], clip: aiClip, trimStartSec: 0 };
      const existing = s.footage[index] ?? [];
      return { ...s, clips, footage: { ...s.footage, [index]: [aiClip, ...existing] } };
    });
  }, []);

  const updateClip = useCallback((index: number, patch: Partial<EditClip>) => {
    setState((s) => {
      const clips = [...s.clips];
      clips[index] = { ...clips[index], ...patch };
      return { ...s, clips };
    });
  }, []);

  const updateCue = useCallback((index: number, text: string) => {
    setState((s) => {
      const cues = [...s.cues];
      if (cues[index]) cues[index] = { ...cues[index], text };
      return { ...s, cues };
    });
  }, []);

  const restore = useCallback(async () => {
    const d = await loadDraft<Persisted>();
    if (d?.script) {
      setState({ ...initial, ...d, phase: 'ready' });
      setDraftAvailable(false);
    }
  }, []);

  const reset = useCallback(async () => {
    await clearDraft();
    setDraftAvailable(false);
    setState(initial);
  }, []);

  return {
    state,
    draftAvailable,
    run,
    research,
    generateImageFor,
    updateClip,
    updateCue,
    restore,
    reset,
  };
}
