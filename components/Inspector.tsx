'use client';

import { useState } from 'react';
import type { EditClip, FootageClip, Segment } from '@/lib/types';
import { KEN_BURNS_PRESETS } from '@/lib/kenburns';
import { TYPE_COLOR, TYPE_LABEL } from '@/lib/palette';

interface Props {
  segment: Segment;
  edit: EditClip;
  footage: FootageClip[];
  replicateReady: boolean;
  onChange: (patch: Partial<EditClip>) => void;
  onResearch: (keywords: string[]) => Promise<void>;
  onGenerateImage: (prompt: string) => Promise<void>;
}

const PRESET_LABEL: Record<string, string> = {
  'zoom-in': 'Zoom in',
  'zoom-out': 'Zoom out',
  'pan-left': 'Pan kiri',
  'pan-right': 'Pan kanan',
  'pan-up': 'Pan atas',
  'pan-down': 'Pan bawah',
  none: 'Diam',
};

export default function Inspector({
  segment,
  edit,
  footage,
  replicateReady,
  onChange,
  onResearch,
  onGenerateImage,
}: Props) {
  const [query, setQuery] = useState(segment.keywords.join(' '));
  const [prompt, setPrompt] = useState(segment.visual);
  const [searching, setSearching] = useState(false);
  const [generating, setGenerating] = useState(false);

  const segDur = Math.max(0.1, edit.endSec - edit.startSec);
  const clip = edit.clip;
  const maxTrim = clip && clip.kind === 'video' ? Math.max(0, clip.durationSec - segDur) : 0;

  return (
    <div className="inspector">
      <div className="insp-head">
        <span className="chip" style={{ background: TYPE_COLOR[segment.type] }}>
          {TYPE_LABEL[segment.type]}
        </span>
        <span className="insp-dur">{segDur.toFixed(1)}s</span>
      </div>

      <p className="insp-visual">{segment.visual}</p>

      {replicateReady && (
        <div className="ai-box">
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={2}
            placeholder="deskripsi gambar AI"
          />
          <button
            className="ai-gen"
            disabled={generating || !prompt.trim()}
            onClick={async () => {
              setGenerating(true);
              try {
                await onGenerateImage(prompt.trim());
              } finally {
                setGenerating(false);
              }
            }}
          >
            {generating ? 'Membuat gambar…' : 'Generate gambar AI'}
          </button>
        </div>
      )}

      <div className="insp-search">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="kata kunci footage"
        />
        <button
          disabled={searching}
          onClick={async () => {
            setSearching(true);
            await onResearch(query.split(/\s+/).filter(Boolean));
            setSearching(false);
          }}
        >
          {searching ? '…' : 'Cari'}
        </button>
      </div>

      <div className="footage-grid">
        {footage.length === 0 && <p className="muted">Belum ada hasil. Coba kata kunci lain.</p>}
        {footage.map((f) => (
          <button
            key={f.id}
            className={`footage-cell${clip?.id === f.id ? ' selected' : ''}`}
            onClick={() => onChange({ clip: f, trimStartSec: 0 })}
            title={`${f.author} · ${f.source}`}
          >
            <img src={f.thumb} alt="" loading="lazy" />
            <span className="src-badge">{f.source}</span>
          </button>
        ))}
      </div>

      {clip && (
        <>
          <label className="field">
            <span>
              Trim mulai <em>{edit.trimStartSec.toFixed(1)}s</em>
            </span>
            <input
              type="range"
              min={0}
              max={maxTrim}
              step={0.1}
              value={edit.trimStartSec}
              disabled={maxTrim <= 0}
              onChange={(e) => onChange({ trimStartSec: Number(e.target.value) })}
            />
            {clip.kind === 'image' && <small className="muted">Gambar diam — atur gerakan di bawah.</small>}
            {clip.kind === 'video' && maxTrim <= 0 && (
              <small className="muted">Klip lebih pendek dari segmen.</small>
            )}
          </label>

          <div className="field">
            <span>Gerakan</span>
            <div className="preset-row">
              {KEN_BURNS_PRESETS.map((p) => (
                <button
                  key={p}
                  className={`preset${edit.kenBurns === p ? ' active' : ''}`}
                  onClick={() => onChange({ kenBurns: p })}
                >
                  {PRESET_LABEL[p]}
                </button>
              ))}
            </div>
          </div>

          {clip.source !== 'ai' && (
            <a className="attrib" href={clip.pageUrl} target="_blank" rel="noreferrer">
              {clip.author} · {clip.source} ↗
            </a>
          )}
        </>
      )}
    </div>
  );
}
