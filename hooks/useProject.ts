'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CaptionCue,
  EditClip,
  FootageClip,
  MusicClip,
  ScriptProvider,
  Segment,
  SeoMetadata,
  VideoScript,
  VoiceModel,
  VoiceProvider,
  WordBoundary,
} from '@/lib/types';
import type { BlockRange } from '@/lib/timing';
import { defaultKenBurns } from '@/lib/kenburns';
import { detectSegments } from '@/lib/segment-detection';
import { guessKeywords } from '@/lib/script-import';
import { saveDraft, loadDraft, createDraft, deleteDraft, listDrafts, type DraftMeta } from '@/lib/draft';
import { defaultOverlay } from '@/lib/thumbnail';
import type { ThumbnailOverlay, ThumbnailState } from '@/lib/types';

export type Phase = 'idle' | 'writing' | 'voicing' | 'gathering' | 'ready' | 'error';

interface TtsPayload {
  audioBase64: string;
  mimeType: string;
  words: WordBoundary[];
  durationSec: number;
  ranges: BlockRange[];
  cues: CaptionCue[];
  srt: string;
}

/**
 * The hook and outro are narrated but, on their own, have no visual/keywords
 * — fold them into ordinary segments (in playback order, per `ranges`) so
 * they get their own timeline slot and footage search instead of being
 * silently skipped.
 */
function withHookAndOutro(script: VideoScript, ranges: BlockRange[]): VideoScript {
  let segIdx = 0;
  const segments: Segment[] = ranges.map((r) => {
    if (r.kind === 'hook') {
      // no LLM-written visual description exists for the hook — use the hook
      // text itself so the AI-prompt box has something real to work with
      return { narration: script.hook, visual: script.hook, type: 'stock', keywords: guessKeywords(script.hook) };
    }
    if (r.kind === 'outro') {
      return {
        narration: script.outro,
        visual: script.outro,
        type: 'stock',
        keywords: guessKeywords(script.outro),
      };
    }
    return script.segments[segIdx++];
  });
  return { ...script, segments };
}

export interface ProjectState {
  phase: Phase;
  error: string | null;
  script: VideoScript | null;
  audioBase64: string;
  mimeType: string;
  durationSec: number;
  words: WordBoundary[];
  ranges: BlockRange[];
  cues: CaptionCue[];
  clips: EditClip[];
  footage: Record<number, FootageClip[]>;
  music: MusicClip | null;
  musicVolume: number;
  musicStartSec: number;
  seo: SeoMetadata | null;
  thumbnailPrompt: string;
  thumbnail: ThumbnailState | null;
  autoSegments: EditClip[] | null;
  segmentDetectionEnabled: boolean;
  aiVideoConfig: {
    heroModel: 'pruna' | 'kling' | 'seedance' | 'veo';
    fillerModel: 'pruna' | 'kling' | 'seedance' | 'veo';
    prunaHeroDraft: boolean;
    prunaFillerDraft: boolean;
  };
}

export interface RunOptions {
  scriptProvider: ScriptProvider;
  voiceProvider: VoiceProvider;
  voiceModel: VoiceModel;
}

const initial: ProjectState = {
  phase: 'idle',
  error: null,
  script: null,
  audioBase64: '',
  mimeType: 'audio/mpeg',
  durationSec: 0,
  words: [],
  ranges: [],
  cues: [],
  clips: [],
  footage: {},
  music: null,
  // quiet by default — sits under the voiceover rather than competing with it
  musicVolume: 0.18,
  musicStartSec: 0,
  seo: null,
  thumbnailPrompt: '',
  thumbnail: null,
  autoSegments: null,
  segmentDetectionEnabled: false,
  aiVideoConfig: {
    heroModel: 'veo',
    fillerModel: 'pruna',
    prunaHeroDraft: false,
    prunaFillerDraft: true,
  },
};

type Persisted = Omit<ProjectState, 'phase' | 'error'>;

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error ?? `Request failed (${res.status})`);
  return data as T;
}

async function searchMusicApi(query: string): Promise<MusicClip[]> {
  try {
    const { clips } = await postJson<{ clips: MusicClip[] }>('/api/music', { query });
    return clips;
  } catch {
    return [];
  }
}

export function useProject() {
  const [state, setState] = useState<ProjectState>(initial);
  const [drafts, setDrafts] = useState<DraftMeta[]>([]);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // which draft slot the current project is saved to — null until the
  // first autosave creates one, so a new project never overwrites the last
  const draftId = useRef<number | null>(null);

  const refreshDrafts = useCallback(async () => {
    setDrafts(await listDrafts());
  }, []);

  useEffect(() => {
    void refreshDrafts();
  }, [refreshDrafts]);

  const persistDraft = useCallback(
    async (s: ProjectState) => {
      const { phase, error, ...persisted } = s;
      if (draftId.current == null) {
        draftId.current = await createDraft(persisted);
      } else {
        await saveDraft(draftId.current, persisted);
      }
      void refreshDrafts();
    },
    [refreshDrafts],
  );

  useEffect(() => {
    // save as soon as paid voiceover work exists (phase 'gathering'), not just
    // once footage search finishes too — a reload mid-search shouldn't throw
    // away audio that already cost money to generate
    if (state.phase !== 'ready' && state.phase !== 'gathering') return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => void persistDraft(state), 800);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [state, persistDraft]);

  /** Explicit "Save draft" — saves immediately instead of waiting on the debounce. */
  const saveNow = useCallback(async () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    await persistDraft(state);
  }, [state, persistDraft]);

  /**
   * Stage once a voiceover exists (whatever its source): attach audio +
   * timing, then pull footage for each segment. `/api/tts` and `/api/align`
   * deliberately return the same shape so either one can flow through here.
   */
  const gatherFrom = useCallback(async (rawScript: VideoScript, tts: TtsPayload) => {
    // fold hook/outro into their own segments so nothing is left without a visual
    const script = withHookAndOutro(rawScript, tts.ranges);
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
      script,
      audioBase64: tts.audioBase64,
      mimeType: tts.mimeType ?? 'audio/mpeg',
      durationSec: tts.durationSec,
      words: tts.words,
      ranges: tts.ranges,
      cues: tts.cues,
      clips,
      phase: 'gathering',
    }));

    // best-effort auto-segmentation from voiceover word boundaries — purely a
    // suggestion the editor UI can opt into; never overrides manual clips
    const detected = detectSegments(tts.words, script, tts.ranges);
    setState((s) => ({ ...s, autoSegments: detected }));

    // pick a default background track matching the video's topic — the user
    // can always browse and swap it from the music panel afterwards
    void searchMusicApi(script.title).then((found) => {
      if (found[0]) setState((s) => (s.music ? s : { ...s, music: found[0] }));
    });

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
          /* one segment failing doesn't fail the whole run */
        }
      }),
    );

    setState((s) => ({ ...s, phase: 'ready' }));
  }, []);

  /** Synthesize voiceover from a script, then move on to footage. */
  const voiceAndGather = useCallback(
    async (script: VideoScript, opts: RunOptions) => {
      setState((s) => ({ ...s, script, phase: 'voicing' }));
      const tts = await postJson<TtsPayload>('/api/tts', {
        script,
        provider: opts.voiceProvider,
        // only meaningful for ElevenLabs — omit it otherwise so the request
        // body doesn't show a stale/irrelevant model for other providers
        model: opts.voiceProvider === 'elevenlabs' ? opts.voiceModel : undefined,
      });
      await gatherFrom(script, tts);
    },
    [gatherFrom],
  );

  const fail = useCallback((err: any) => {
    setState((s) => ({ ...s, phase: 'error', error: err?.message ?? 'Something went wrong.' }));
  }, []);

  /** Entry point 1: from a topic — script is AI-written, then voiceover + footage. */
  const run = useCallback(
    async (topic: string, opts: RunOptions) => {
      draftId.current = null;
      setState({ ...initial, phase: 'writing' });
      try {
        const { script } = await postJson<{ script: VideoScript }>('/api/generate', {
          topic,
          provider: opts.scriptProvider,
        });
        await voiceAndGather(script, opts);
      } catch (err: any) {
        fail(err);
      }
    },
    [voiceAndGather, fail],
  );

  /**
   * Entry point 3: both script AND voiceover already exist. Audio is
   * uploaded, per-word timing comes from forced alignment via `/api/align`.
   */
  const runFromScriptAndAudio = useCallback(
    async (script: VideoScript, audio: File) => {
      draftId.current = null;
      setState({ ...initial, script, phase: 'voicing' });
      try {
        const form = new FormData();
        form.append('audio', audio);
        form.append('script', JSON.stringify(script));
        const res = await fetch('/api/align', { method: 'POST', body: form });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error ?? `Alignment failed (${res.status})`);
        await gatherFrom(script, data as TtsPayload);
      } catch (err: any) {
        fail(err);
      }
    },
    [gatherFrom, fail],
  );

  /** Entry point 2: script already exists (written manually in the Claude app), straight to voiceover. */
  const runFromScript = useCallback(
    async (script: VideoScript, opts: RunOptions) => {
      draftId.current = null;
      setState({ ...initial, phase: 'voicing' });
      try {
        await voiceAndGather(script, opts);
      } catch (err: any) {
        fail(err);
      }
    },
    [voiceAndGather, fail],
  );

  const research = useCallback(async (index: number, keywords: string[]) => {
    try {
      const { clips: found } = await postJson<{ clips: FootageClip[] }>('/api/footage', {
        keywords,
      });
      setState((s) => ({ ...s, footage: { ...s.footage, [index]: found } }));
    } catch {
      /* keep the previous results */
    }
  }, []);

  const generateImageFor = useCallback(async (index: number, prompt: string, provider: 'free' | 'paid' = 'paid') => {
    const { url } = await postJson<{ url: string }>('/api/image', { prompt, provider });
    const aiClip: FootageClip = {
      id: `ai-image-${index}-${Date.now()}`,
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

  const generateVideoFor = useCallback(
    async (index: number, prompt: string, heroClipCount: number) => {
      const isHero = index < heroClipCount;
      const model = isHero ? state.aiVideoConfig.heroModel : state.aiVideoConfig.fillerModel;
      const prunaDraft = isHero ? state.aiVideoConfig.prunaHeroDraft : state.aiVideoConfig.prunaFillerDraft;
      const clip = state.clips[index];
      const effectiveModel = clip?.aiModel ?? model;
      const effectiveDraft = clip?.prunaDraft ?? prunaDraft;
      const { url } = await postJson<{ url: string }>('/api/video', {
        prompt,
        model: effectiveModel,
        prunaDraft: effectiveDraft,
      });
      const aiClip: FootageClip = {
        id: `ai-video-${index}-${Date.now()}`,
        source: 'ai',
        kind: 'video',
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
    },
    [state.aiVideoConfig, state.clips],
  );

  const updateClip = useCallback((index: number, patch: Partial<EditClip>) => {
    setState((s) => {
      const clips = [...s.clips];
      clips[index] = { ...clips[index], ...patch };
      return { ...s, clips };
    });
  }, []);

  const searchMusic = useCallback((query: string) => searchMusicApi(query), []);

  const setMusic = useCallback((clip: MusicClip | null) => {
    setState((s) => ({ ...s, music: clip, musicStartSec: 0 }));
  }, []);

  const setMusicVolume = useCallback((volume: number) => {
    setState((s) => ({ ...s, musicVolume: volume }));
  }, []);

  const setMusicStartSec = useCallback((sec: number) => {
    setState((s) => ({ ...s, musicStartSec: sec }));
  }, []);

  const setAiVideoConfig = useCallback(
    (config: Partial<ProjectState['aiVideoConfig']>) => {
      setState((s) => ({
        ...s,
        aiVideoConfig: { ...s.aiVideoConfig, ...config },
      }));
    },
    [],
  );

  const generateSeo = useCallback(async (script: VideoScript) => {
    const { seo } = await postJson<{ seo: SeoMetadata }>('/api/seo', { script });
    setState((s) => ({ ...s, seo }));
  }, []);

  const generateThumbnailPrompt = useCallback(async (script: VideoScript) => {
    const { prompt } = await postJson<{ prompt: string }>('/api/thumbnail-prompt', { script });
    setState((s) => ({ ...s, thumbnailPrompt: prompt }));
  }, []);

  /** Used both for the paid Replicate/free Pollinations funnel and for accepting an uploaded data: URL. */
  const setThumbnailImage = useCallback((imageUrl: string, titleForDefault: string) => {
    setState((s) => ({
      ...s,
      thumbnail: { imageUrl, overlay: s.thumbnail?.overlay ?? defaultOverlay(titleForDefault) },
    }));
  }, []);

  const generateThumbnailImage = useCallback(
    async (prompt: string, titleForDefault: string, provider: 'free' | 'paid' = 'paid') => {
      const { url } = await postJson<{ url: string }>('/api/image', { prompt, provider });
      setThumbnailImage(url, titleForDefault);
    },
    [setThumbnailImage],
  );

  const updateThumbnailOverlay = useCallback((patch: Partial<ThumbnailOverlay>) => {
    setState((s) => (s.thumbnail ? { ...s, thumbnail: { ...s.thumbnail, overlay: { ...s.thumbnail.overlay, ...patch } } } : s));
  }, []);

  /** Swap the manual timeline for the auto-detected one and dismiss the suggestion panel. */
  const acceptAutoSegments = useCallback((segments: EditClip[]) => {
    setState((s) => ({ ...s, clips: segments, autoSegments: null }));
  }, []);

  /** Re-run beat detection against the current voiceover timing (e.g. after tweaking words/cues). */
  const regenerateAutoSegments = useCallback(() => {
    setState((s) => {
      if (!s.script || !s.words.length || !s.ranges.length) return s;
      return { ...s, autoSegments: detectSegments(s.words, s.script, s.ranges) };
    });
  }, []);

  /** Dismiss the suggestion without touching the manual clips. */
  const dismissAutoSegments = useCallback(() => {
    setState((s) => ({ ...s, autoSegments: null }));
  }, []);

  const updateCue = useCallback((index: number, text: string) => {
    setState((s) => {
      const cues = [...s.cues];
      if (cues[index]) cues[index] = { ...cues[index], text };
      return { ...s, cues };
    });
  }, []);

  const restore = useCallback(async (id: number) => {
    const d = await loadDraft<Persisted>(id);
    if (d?.script) {
      draftId.current = id;
      setState({ ...initial, ...d, phase: 'ready' });
      // drafts saved before the music feature existed (or where it was never
      // picked) won't have a track — auto-pick one now, same as a fresh run
      if (!d.music) {
        void searchMusicApi(d.script.title).then((found) => {
          if (found[0]) setState((s) => (s.music ? s : { ...s, music: found[0] }));
        });
      }
    }
  }, []);

  /** Start a new project. The current one stays saved under its own draft slot. */
  const reset = useCallback(() => {
    draftId.current = null;
    setState(initial);
  }, []);

  const removeDraft = useCallback(
    async (id: number) => {
      await deleteDraft(id);
      if (draftId.current === id) draftId.current = null;
      await refreshDrafts();
    },
    [refreshDrafts],
  );

  return {
    state,
    drafts,
    run,
    runFromScript,
    runFromScriptAndAudio,
    research,
    generateImageFor,
    generateVideoFor,
    updateClip,
    updateCue,
    acceptAutoSegments,
    regenerateAutoSegments,
    dismissAutoSegments,
    searchMusic,
    setMusic,
    setMusicVolume,
    setMusicStartSec,
    setAiVideoConfig,
    generateSeo,
    generateThumbnailPrompt,
    generateThumbnailImage,
    setThumbnailImage,
    updateThumbnailOverlay,
    restore,
    reset,
    removeDraft,
    saveNow,
  };
}
