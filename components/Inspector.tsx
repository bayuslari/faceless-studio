'use client';

import { useState } from 'react';
import {
  Clapperboard,
  ExternalLink,
  Maximize2,
  Minimize2,
  Move,
  MoveDown,
  MoveLeft,
  MoveRight,
  MoveUp,
  Search,
  Sparkles,
  Video,
} from 'lucide-react';
import type { EditClip, FootageClip, Segment } from '@/lib/types';
import { KEN_BURNS_PRESETS } from '@/lib/kenburns';
import { TYPE_COLOR, TYPE_LABEL } from '@/lib/palette';
import SidePanel from './SidePanel';

interface Props {
  segment: Segment;
  edit: EditClip;
  footage: FootageClip[];
  replicateReady: boolean;
  onChange: (patch: Partial<EditClip>) => void;
  onResearch: (keywords: string[]) => Promise<void>;
  onGenerateImage: (prompt: string, provider?: 'free' | 'paid') => Promise<void>;
  onGenerateVideo: (prompt: string) => Promise<void>;
}

const PRESET_LABEL: Record<string, string> = {
  'zoom-in': 'Zoom in',
  'zoom-out': 'Zoom out',
  'pan-left': 'Pan left',
  'pan-right': 'Pan right',
  'pan-up': 'Pan up',
  'pan-down': 'Pan down',
  none: 'Static',
};

const PRESET_ICON: Record<string, typeof Maximize2> = {
  'zoom-in': Maximize2,
  'zoom-out': Minimize2,
  'pan-left': MoveLeft,
  'pan-right': MoveRight,
  'pan-up': MoveUp,
  'pan-down': MoveDown,
  none: Move,
};

export default function Inspector({
  segment,
  edit,
  footage,
  replicateReady,
  onChange,
  onResearch,
  onGenerateImage,
  onGenerateVideo,
}: Props) {
  const [query, setQuery] = useState(segment.keywords.join(' '));
  const [prompt, setPrompt] = useState(segment.visual);
  const [searching, setSearching] = useState(false);
  const [generating, setGenerating] = useState<'image' | 'video' | null>(null);
  const [imageProvider, setImageProvider] = useState<'free' | 'paid'>(replicateReady ? 'paid' : 'free');

  const segDur = Math.max(0.1, edit.endSec - edit.startSec);
  const clip = edit.clip;
  const maxTrim = clip && clip.kind === 'video' ? Math.max(0, clip.durationSec - segDur) : 0;

  return (
    <SidePanel
      icon={<Clapperboard size={12} />}
      title="Segment"
      defaultOpen
      status={
        <span className="insp-head-status">
          <span className="chip" style={{ background: TYPE_COLOR[segment.type] }}>
            {TYPE_LABEL[segment.type]}
          </span>
          <span className="insp-dur">{segDur.toFixed(1)}s</span>
        </span>
      }
    >
      <p className="insp-visual">{segment.visual}</p>

      <div className="ai-box">
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={4}
          placeholder="AI visual description"
        />
        <div className="ai-provider-row">
          <span>Image:</span>
          <button
            className={imageProvider === 'free' ? 'on' : ''}
            onClick={() => setImageProvider('free')}
            title="Pollinations.ai — no key needed, lower quality, good for testing pacing"
          >
            Free
          </button>
          <button
            className={imageProvider === 'paid' ? 'on' : ''}
            disabled={!replicateReady}
            onClick={() => setImageProvider('paid')}
            title={replicateReady ? '' : 'Set REPLICATE_API_TOKEN first'}
          >
            Paid
          </button>
        </div>
        <div className="ai-actions">
          <button
            className="ai-gen"
            disabled={!!generating || !prompt.trim()}
            onClick={async () => {
              setGenerating('image');
              try {
                await onGenerateImage(prompt.trim(), imageProvider);
              } finally {
                setGenerating(null);
              }
            }}
          >
            <Sparkles size={14} /> {generating === 'image' ? 'Generating image…' : 'Generate AI image'}
          </button>
          <button
            className="ai-gen ai-gen-video"
            disabled={!!generating || !prompt.trim() || !replicateReady}
            title={
              replicateReady
                ? 'Video generation is slower and pricier than images'
                : 'Set REPLICATE_API_TOKEN first — there is no free video option'
            }
            onClick={async () => {
              setGenerating('video');
              try {
                await onGenerateVideo(prompt.trim());
              } finally {
                setGenerating(null);
              }
            }}
          >
            <Video size={14} /> {generating === 'video' ? 'Generating video…' : 'Generate AI video (paid)'}
          </button>
        </div>
      </div>

      <div className="insp-search">
        <Search className="insp-search-icon" size={14} />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="footage keywords"
        />
        <button
          disabled={searching}
          onClick={async () => {
            setSearching(true);
            await onResearch(query.split(/\s+/).filter(Boolean));
            setSearching(false);
          }}
        >
          {searching ? '…' : 'Search'}
        </button>
      </div>

      <div className="footage-grid">
        {searching && <p className="muted">Searching…</p>}
        {!searching && footage.length === 0 && (
          <p className="muted">No results yet. Try different keywords.</p>
        )}
        {!searching &&
          footage.map((f) => (
            <button
              key={f.id}
              className={`footage-cell${clip?.id === f.id ? ' selected' : ''}`}
              onClick={() => onChange({ clip: f, trimStartSec: 0 })}
              title={`${f.author} · ${f.source}`}
            >
              {f.source === 'pixabay' ? (
                // Pixabay's video API has no real thumbnail field — show the
                // first frame of the clip itself instead of a guessed URL.
                <video src={`${f.videoUrl}#t=0.5`} muted playsInline preload="metadata" />
              ) : (
                <img
                  src={f.thumb}
                  alt=""
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.visibility = 'hidden';
                  }}
                />
              )}
              <span className="src-badge">{f.source}</span>
            </button>
          ))}
      </div>

      {clip && (
        <>
          <label className="field">
            <span>
              Trim start <em>{edit.trimStartSec.toFixed(1)}s</em>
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
            {clip.kind === 'image' && <small className="muted">Still image — set motion below.</small>}
            {clip.kind === 'video' && maxTrim <= 0 && (
              <small className="muted">Clip is shorter than the segment.</small>
            )}
          </label>

          <div className="field">
            <span>Motion</span>
            <div className="preset-row">
              {KEN_BURNS_PRESETS.map((p) => {
                const Icon = PRESET_ICON[p];
                return (
                  <button
                    key={p}
                    className={`preset${edit.kenBurns === p ? ' active' : ''}`}
                    onClick={() => onChange({ kenBurns: p })}
                  >
                    <Icon size={13} /> {PRESET_LABEL[p]}
                  </button>
                );
              })}
            </div>
          </div>

          {clip.source !== 'ai' && (
            <a className="attrib" href={clip.pageUrl} target="_blank" rel="noreferrer">
              {clip.author} · {clip.source} <ExternalLink size={11} />
            </a>
          )}
        </>
      )}
    </SidePanel>
  );
}
