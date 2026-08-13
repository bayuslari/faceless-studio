'use client';

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Mic2, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import type { ProjectState } from '@/hooks/useProject';
import type { EditClip, MusicClip, ProjectEDL, ThumbnailOverlay, VideoScript } from '@/lib/types';
import { kenBurns, toCss } from '@/lib/kenburns';
import { TYPE_COLOR } from '@/lib/palette';
import { base64ToBlob, download, timecode } from '@/lib/util';
import { cuesToSrt } from '@/lib/timing';
import AutoSegmentPanel from './AutoSegmentPanel';
import AiVideoConfigPanel, { type AiVideoConfig } from './AiVideoConfigPanel';
import Inspector from './Inspector';
import MusicPanel from './MusicPanel';
import PerClipModelPicker from './PerClipModelPicker';
import SeoPanel from './SeoPanel';
import ThumbnailPanel from './ThumbnailPanel';

const MemoInspector = memo(Inspector);
const MemoMusicPanel = memo(MusicPanel);
const MemoSeoPanel = memo(SeoPanel);
const MemoThumbnailPanel = memo(ThumbnailPanel);
const MemoAutoSegmentPanel = memo(AutoSegmentPanel);
const MemoAiVideoConfigPanel = memo(AiVideoConfigPanel);

const SPEEDS = [0.5, 1, 1.5, 2];

interface Props {
  state: ProjectState;
  replicateReady: boolean;
  claudeReady: boolean;
  updateClip: (index: number, patch: Partial<EditClip>) => void;
  updateCue: (index: number, text: string) => void;
  onAcceptAutoSegments: (segments: EditClip[]) => void;
  onRegenerateAutoSegments: () => void;
  onCancelAutoSegments: () => void;
  onResearch: (index: number, keywords: string[]) => Promise<void>;
  onGenerateImage: (index: number, prompt: string, provider?: 'free' | 'paid') => Promise<void>;
  onGenerateVideo: (index: number, prompt: string, heroClipCount: number) => Promise<void>;
  onSearchMusic: (query: string) => Promise<MusicClip[]>;
  onSetMusic: (clip: MusicClip | null) => void;
  onSetMusicVolume: (v: number) => void;
  onSetMusicStartSec: (sec: number) => void;
  onSetAiVideoConfig: (config: Partial<AiVideoConfig>) => void;
  onGenerateSeo: (script: VideoScript) => Promise<void>;
  onGenerateThumbnailPrompt: (script: VideoScript) => Promise<void>;
  onGenerateThumbnailImage: (prompt: string, titleForDefault: string, provider: 'free' | 'paid') => Promise<void>;
  onSetThumbnailImage: (imageUrl: string, titleForDefault: string) => void;
  onUpdateThumbnailOverlay: (patch: Partial<ThumbnailOverlay>) => void;
  onReset: () => void;
  onSaveDraft: () => Promise<void>;
}

export default function Editor({
  state,
  replicateReady,
  claudeReady,
  updateClip,
  updateCue,
  onAcceptAutoSegments,
  onRegenerateAutoSegments,
  onCancelAutoSegments,
  onResearch,
  onGenerateImage,
  onGenerateVideo,
  onSearchMusic,
  onSetMusic,
  onSetMusicVolume,
  onSetMusicStartSec,
  onSetAiVideoConfig,
  onGenerateSeo,
  onGenerateThumbnailPrompt,
  onGenerateThumbnailImage,
  onSetThumbnailImage,
  onUpdateThumbnailOverlay,
  onReset,
  onSaveDraft,
}: Props) {
  const {
    script,
    clips,
    cues,
    footage,
    audioBase64,
    mimeType,
    durationSec,
    music,
    musicVolume,
    musicStartSec,
    seo,
    thumbnailPrompt,
    thumbnail,
    autoSegments,
    aiVideoConfig,
  } = state;
  const audioRef = useRef<HTMLAudioElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const musicRef = useRef<HTMLAudioElement>(null);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [editingCaption, setEditingCaption] = useState(false);
  const [saved, setSaved] = useState(false);
  const [voiceoverVolume, setVoiceoverVolume] = useState(1);
  const [rate, setRate] = useState(1);
  const [heroClipCount, setHeroClipCount] = useState(3);
  const [overrideIndex, setOverrideIndex] = useState<number | null>(null);
  const scrubbing = useRef(false);
  const dragStart = useRef<number | null>(null);

  const audioSrc = useMemo(
    () => `data:${mimeType};base64,${audioBase64}`,
    [mimeType, audioBase64],
  );

  const activeIndex = useMemo(() => {
    let idx = clips.findIndex((c) => t >= c.startSec && t < c.endSec);
    if (idx === -1) {
      for (let i = 0; i < clips.length; i++) if (clips[i].startSec <= t) idx = i;
    }
    return idx === -1 ? 0 : idx;
  }, [clips, t]);

  const active = clips[activeIndex];
  const isVideo = active?.clip?.kind === 'video';

  const activeCueIndex = useMemo(
    () => cues.findIndex((c) => t >= c.startSec && t <= c.endSec),
    [cues, t],
  );
  const caption = activeCueIndex >= 0 ? cues[activeCueIndex].text : '';

  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const a = audioRef.current;
      if (a) setT(a.currentTime);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  // swap the video source when the active video clip changes
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !active?.clip || active.clip.kind !== 'video') return;
    if (v.getAttribute('data-clip') !== active.clip.id) {
      v.setAttribute('data-clip', active.clip.id);
      v.src = active.clip.videoUrl;
      v.currentTime = active.trimStartSec;
      if (playing) v.play().catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex, active?.clip?.id]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || !isVideo || !active?.clip) return;
    const desired = active.trimStartSec + (t - active.startSec);
    if (Math.abs(v.currentTime - desired) > 0.35 && isFinite(desired)) {
      v.currentTime = Math.max(0, desired);
    }
  }, [t, active, isVideo]);

  // voiceover and music volumes are independent — each is its own final gain, not a mix
  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = voiceoverVolume;
  }, [voiceoverVolume]);

  useEffect(() => {
    if (musicRef.current) musicRef.current.volume = musicVolume;
  }, [musicVolume]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = rate;
    if (videoRef.current) videoRef.current.playbackRate = rate;
    if (musicRef.current) musicRef.current.playbackRate = rate;
  }, [rate]);

  // swap the music source when the picked track changes, keeping it in sync with play state
  useEffect(() => {
    const m = musicRef.current;
    if (!m) return;
    if (!music) {
      m.removeAttribute('src');
      return;
    }
    if (m.getAttribute('data-track') !== music.id) {
      m.setAttribute('data-track', music.id);
      m.src = music.url;
      m.currentTime = musicStartSec;
      if (playing) m.play().catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [music?.id]);

  // keep the music locked to the overall timeline (loops within its usable
  // range from musicStartSec onward) so skipping/scrubbing the voiceover
  // carries the music along instead of leaving it on its own drifting clock
  useEffect(() => {
    const m = musicRef.current;
    if (!m || !music) return;
    const usableDur = Math.max(1, music.durationSec - musicStartSec);
    const desired = musicStartSec + (t % usableDur);
    if (Math.abs(m.currentTime - desired) > 0.35 && isFinite(desired)) {
      m.currentTime = desired;
    }
  }, [t, music, musicStartSec]);

  const toggle = useCallback(() => {
    const a = audioRef.current;
    const v = videoRef.current;
    const m = musicRef.current;
    if (!a) return;
    if (a.paused) {
      a.play();
      v?.play().catch(() => {});
      if (m?.src) m.play().catch(() => {});
      setPlaying(true);
    } else {
      a.pause();
      v?.pause();
      m?.pause();
      setPlaying(false);
    }
  }, []);

  const seek = useCallback((sec: number) => {
    const a = audioRef.current;
    if (a) a.currentTime = Math.max(0, Math.min(sec, a.duration || sec));
  }, []);

  // selecting a segment just seeks there — the active/highlighted segment is
  // always whichever one the playhead (`t`) is actually inside, so playback
  // and clicking a clip both drive the same single source of truth
  const selectSegment = useCallback(
    (i: number) => {
      seek((clips[i]?.startSec ?? 0) + 0.01);
    },
    [clips, seek],
  );

  const skipScene = useCallback(
    (dir: -1 | 1) => {
      const next = Math.max(0, Math.min(clips.length - 1, activeIndex + dir));
      selectSegment(next);
    },
    [clips.length, activeIndex, selectSegment],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target as HTMLElement)?.closest('input,textarea')) {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle]);

  const progress = active ? (t - active.startSec) / Math.max(0.1, active.endSec - active.startSec) : 0;
  const transform = active ? toCss(kenBurns(active.kenBurns, progress)) : 'none';

  const exportEdl = () => {
    if (!script) return;
    const edl: ProjectEDL = {
      title: script.title,
      audioBase64,
      mimeType,
      durationSec,
      clips,
      cues,
      music,
      musicVolume,
      musicStartSec,
    };
    download('project.json', JSON.stringify(edl, null, 2), 'application/json');
  };

  return (
    <div className="editor">
      <header className="topbar">
        <Link href="/" className="brand" title="Back to homepage">
          <span className="dot" /> Faceless Studio
        </Link>
        <div className="title">{script?.title}</div>
        <div className="exports">
          <button onClick={() => download('captions.srt', cuesToSrt(cues))}>SRT</button>
          <button
            onClick={() =>
              download(
                `voiceover.${mimeType === 'audio/wav' ? 'wav' : 'mp3'}`,
                base64ToBlob(audioBase64, mimeType),
              )
            }
          >
            Voiceover
          </button>
          <button className="primary" onClick={exportEdl}>
            Export EDL
          </button>
          <button
            className="ghost"
            onClick={async () => {
              await onSaveDraft();
              setSaved(true);
              setTimeout(() => setSaved(false), 1500);
            }}
          >
            {saved ? 'Saved ✓' : 'Save draft'}
          </button>
          <button className="ghost" onClick={onReset}>
            New
          </button>
        </div>
      </header>

      <div className="workspace">
        <section className="stage-col">
          <div className="stage">
            <div className="frame">
              {active?.clip ? (
                isVideo ? (
                  <video ref={videoRef} className="media" style={{ transform }} muted playsInline preload="auto" />
                ) : (
                  <img className="media" style={{ transform }} src={active.clip.videoUrl} alt="" />
                )
              ) : (
                <div className="media placeholder" style={{ transform }}>
                  <span>{active ? 'No visual for this segment yet' : '—'}</span>
                </div>
              )}

              {caption &&
                (editingCaption && activeCueIndex >= 0 ? (
                  <textarea
                    className="caption-edit"
                    autoFocus
                    defaultValue={caption}
                    onBlur={(e) => {
                      updateCue(activeCueIndex, e.target.value);
                      setEditingCaption(false);
                    }}
                  />
                ) : (
                  <div
                    className="caption"
                    onDoubleClick={() => activeCueIndex >= 0 && setEditingCaption(true)}
                    title="Double-click to edit"
                  >
                    {caption}
                  </div>
                ))}
            </div>
          </div>

          <div className="transport">
            <button className="skip" onClick={() => skipScene(-1)} title="Previous scene">
              <SkipBack size={15} fill="currentColor" />
            </button>
            <button className="play" onClick={toggle}>
              {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
            </button>
            <button className="skip" onClick={() => skipScene(1)} title="Next scene">
              <SkipForward size={15} fill="currentColor" />
            </button>
            <span className="tc">{timecode(t)}</span>
            <span className="tc muted">/ {timecode(durationSec)}</span>

            <div className="speed-row">
              {SPEEDS.map((s) => (
                <button key={s} className={rate === s ? 'on' : ''} onClick={() => setRate(s)}>
                  {s}x
                </button>
              ))}
            </div>

            <label className="volume-row" title="Voiceover volume">
              <Mic2 size={14} />
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={voiceoverVolume}
                onChange={(e) => setVoiceoverVolume(Number(e.target.value))}
              />
            </label>
          </div>

          <div
            className="timeline"
            onPointerDown={(e) => {
              // don't seek yet — a plain click on a clip button must reach its
              // own onClick. Only becomes a scrub once the pointer actually moves.
              dragStart.current = e.clientX;
            }}
            onPointerMove={(e) => {
              if (dragStart.current == null) return;
              if (!scrubbing.current) {
                if (Math.abs(e.clientX - dragStart.current) < 4) return;
                scrubbing.current = true;
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              }
              const rect = e.currentTarget.getBoundingClientRect();
              const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              seek(frac * durationSec);
            }}
            onPointerUp={() => {
              scrubbing.current = false;
              dragStart.current = null;
            }}
          >
            {clips.map((c, i) => {
              const seg = script?.segments[i];
              const left = (c.startSec / durationSec) * 100;
              const width = ((c.endSec - c.startSec) / durationSec) * 100;
              const isAi = c.clip?.source === 'ai';
              return (
                <button
                  key={i}
                  className={`clip${activeIndex === i ? ' selected' : ''}${c.clip ? '' : ' empty'}`}
                  style={{ left: `${left}%`, width: `${width}%`, background: seg ? TYPE_COLOR[seg.type] : '#333' }}
                  onClick={() => selectSegment(i)}
                  onContextMenu={(e) => {
                    if (!isAi) return;
                    e.preventDefault();
                    selectSegment(i);
                    setOverrideIndex(i);
                  }}
                  title={isAi ? `${seg?.visual ?? ''} — right-click to override AI model` : seg?.visual}
                >
                  <span className="clip-idx">{i + 1}</span>
                  {isAi && <span className="clip-ai-badge">{c.aiModel ? c.aiModel[0].toUpperCase() : 'AI'}</span>}
                </button>
              );
            })}
            <div className="playhead" style={{ left: `${(t / durationSec) * 100}%` }} />
          </div>
        </section>

        <aside className="side">
          <MemoAiVideoConfigPanel
            config={aiVideoConfig}
            clips={clips}
            heroClipCount={heroClipCount}
            onHeroClipCountChange={setHeroClipCount}
            onConfigChange={onSetAiVideoConfig}
          />
          <MemoMusicPanel
            music={music}
            volume={musicVolume}
            startSec={musicStartSec}
            onSearch={onSearchMusic}
            onSelect={onSetMusic}
            onVolumeChange={onSetMusicVolume}
            onStartSecChange={onSetMusicStartSec}
          />
          {script && (
            <MemoSeoPanel script={script} seo={seo} claudeReady={claudeReady} onGenerate={onGenerateSeo} />
          )}
          {script && (
            <MemoThumbnailPanel
              script={script}
              thumbnailPrompt={thumbnailPrompt}
              thumbnail={thumbnail}
              claudeReady={claudeReady}
              replicateReady={replicateReady}
              onGeneratePrompt={onGenerateThumbnailPrompt}
              onGenerateImage={onGenerateThumbnailImage}
              onSetImage={onSetThumbnailImage}
              onUpdateOverlay={onUpdateThumbnailOverlay}
            />
          )}
          {script && clips[activeIndex] && script.segments[clips[activeIndex].segmentIndex] && (
            <MemoInspector
              segment={script.segments[clips[activeIndex].segmentIndex]}
              edit={clips[activeIndex]}
              footage={footage[activeIndex] ?? []}
              replicateReady={replicateReady}
              onChange={(patch) => updateClip(activeIndex, patch)}
              onResearch={(kw: string[]) => onResearch(activeIndex, kw)}
              onGenerateImage={(p: string, prov?: 'free' | 'paid') => onGenerateImage(activeIndex, p, prov)}
              onGenerateVideo={(p: string) => onGenerateVideo(activeIndex, p, heroClipCount)}
            />
          )}
        </aside>
      </div>

      <MemoAutoSegmentPanel
        autoSegments={autoSegments}
        currentClips={clips}
        onAccept={onAcceptAutoSegments}
        onRegenerate={onRegenerateAutoSegments}
        onCancel={onCancelAutoSegments}
      />

      {overrideIndex !== null && clips[overrideIndex] && (
        <div className="modal-backdrop" onClick={() => setOverrideIndex(null)}>
          <PerClipModelPicker
            clip={clips[overrideIndex]}
            projectModel={overrideIndex < heroClipCount ? aiVideoConfig.heroModel : aiVideoConfig.fillerModel}
            onApply={(aiModel, prunaDraft) => {
              updateClip(overrideIndex, { aiModel, prunaDraft });
              setOverrideIndex(null);
            }}
            onCancel={() => setOverrideIndex(null)}
          />
        </div>
      )}

      <audio ref={audioRef} src={audioSrc} onEnded={() => setPlaying(false)} hidden />
      <audio ref={musicRef} loop hidden />
    </div>
  );
}
