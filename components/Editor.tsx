'use client';

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import type { ProjectState } from '@/hooks/useProject';
import type { EditClip, ProjectEDL } from '@/lib/types';
import { kenBurns, toCss } from '@/lib/kenburns';
import { TYPE_COLOR } from '@/lib/palette';
import { base64ToBlob, download, timecode } from '@/lib/util';
import { cuesToSrt } from '@/lib/timing';
import Inspector from './Inspector';

const MemoInspector = memo(Inspector);

interface Props {
  state: ProjectState;
  replicateReady: boolean;
  updateClip: (index: number, patch: Partial<EditClip>) => void;
  updateCue: (index: number, text: string) => void;
  onResearch: (index: number, keywords: string[]) => Promise<void>;
  onGenerateImage: (index: number, prompt: string, provider?: 'free' | 'paid') => Promise<void>;
  onGenerateVideo: (index: number, prompt: string) => Promise<void>;
  onReset: () => void;
  onSaveDraft: () => Promise<void>;
}

export default function Editor({
  state,
  replicateReady,
  updateClip,
  updateCue,
  onResearch,
  onGenerateImage,
  onGenerateVideo,
  onReset,
  onSaveDraft,
}: Props) {
  const { script, clips, cues, footage, audioBase64, mimeType, durationSec } = state;
  const audioRef = useRef<HTMLAudioElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [selected, setSelected] = useState(0);
  const [editingCaption, setEditingCaption] = useState(false);
  const [saved, setSaved] = useState(false);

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

  const toggle = useCallback(() => {
    const a = audioRef.current;
    const v = videoRef.current;
    if (!a) return;
    if (a.paused) {
      a.play();
      v?.play().catch(() => {});
      setPlaying(true);
    } else {
      a.pause();
      v?.pause();
      setPlaying(false);
    }
  }, []);

  const seek = useCallback((sec: number) => {
    const a = audioRef.current;
    if (a) a.currentTime = Math.max(0, Math.min(sec, a.duration || sec));
  }, []);

  const selectSegment = useCallback(
    (i: number) => {
      setSelected(i);
      seek((clips[i]?.startSec ?? 0) + 0.01);
    },
    [clips, seek],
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
    const edl: ProjectEDL = { title: script.title, audioBase64, mimeType, durationSec, clips, cues };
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
            <button className="play" onClick={toggle}>
              {playing ? '❚❚' : '►'}
            </button>
            <span className="tc">{timecode(t)}</span>
            <span className="tc muted">/ {timecode(durationSec)}</span>
          </div>

          <div
            className="timeline"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              seek(((e.clientX - rect.left) / rect.width) * durationSec);
            }}
          >
            {clips.map((c, i) => {
              const seg = script?.segments[i];
              const left = (c.startSec / durationSec) * 100;
              const width = ((c.endSec - c.startSec) / durationSec) * 100;
              return (
                <button
                  key={i}
                  className={`clip${selected === i ? ' selected' : ''}${c.clip ? '' : ' empty'}`}
                  style={{ left: `${left}%`, width: `${width}%`, background: seg ? TYPE_COLOR[seg.type] : '#333' }}
                  onClick={(e) => {
                    e.stopPropagation();
                    selectSegment(i);
                  }}
                  title={seg?.visual}
                >
                  <span className="clip-idx">{i + 1}</span>
                </button>
              );
            })}
            <div className="playhead" style={{ left: `${(t / durationSec) * 100}%` }} />
          </div>
        </section>

        <aside className="side">
          {script && clips[selected] && (
            <MemoInspector
              segment={script.segments[selected]}
              edit={clips[selected]}
              footage={footage[selected] ?? []}
              replicateReady={replicateReady}
              onChange={(patch) => updateClip(selected, patch)}
              onResearch={(kw: string[]) => onResearch(selected, kw)}
              onGenerateImage={(p: string, prov?: 'free' | 'paid') => onGenerateImage(selected, p, prov)}
              onGenerateVideo={(p: string) => onGenerateVideo(selected, p)}
            />
          )}
        </aside>
      </div>

      <audio ref={audioRef} src={audioSrc} onEnded={() => setPlaying(false)} hidden />
    </div>
  );
}
