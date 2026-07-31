'use client';

import { useMemo, useState } from 'react';
import { Music2, Search, SlidersHorizontal, Trash2, Volume2 } from 'lucide-react';
import type { MusicClip } from '@/lib/types';
import SidePanel from './SidePanel';

interface Props {
  music: MusicClip | null;
  volume: number;
  startSec: number;
  onSearch: (query: string) => Promise<MusicClip[]>;
  onSelect: (clip: MusicClip | null) => void;
  onVolumeChange: (v: number) => void;
  onStartSecChange: (sec: number) => void;
}

type LicenseFilter = 'all' | 'cc0' | 'ccby';

function formatDur(sec: number): string {
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function isCc0(license: string): boolean {
  return /cc0/i.test(license);
}

function LicenseBadge({ license, href }: { license: string; href?: string }) {
  const badge = (
    <span
      className={`license-badge${isCc0(license) ? ' cc0' : ''}`}
      title={isCc0(license) ? 'Public domain — use it however you like, no credit needed' : 'Free to use, including commercially — but you must credit the artist (e.g. in the video description)'}
    >
      {license}
    </span>
  );
  return href ? (
    <a href={href} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
      {badge}
    </a>
  ) : (
    badge
  );
}

export default function MusicPanel({
  music,
  volume,
  startSec,
  onSearch,
  onSelect,
  onVolumeChange,
  onStartSecChange,
}: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<MusicClip[]>([]);
  const [searching, setSearching] = useState(false);
  const [filter, setFilter] = useState<LicenseFilter>('all');

  const runSearch = async () => {
    setSearching(true);
    setResults(await onSearch(query));
    setSearching(false);
  };

  const filtered = useMemo(() => {
    if (filter === 'all') return results;
    return results.filter((r) => (filter === 'cc0' ? isCc0(r.license) : !isCc0(r.license)));
  }, [results, filter]);

  return (
    <SidePanel
      icon={<Music2 size={12} />}
      title="Background music"
      status={music ? music.title : 'No track'}
    >
      {music ? (
        <div className="music-current">
          <div className="music-title">{music.title}</div>
          <div className="music-meta">
            <span>{music.artist}</span>
            <span className="dot-sep">·</span>
            <span>{formatDur(music.durationSec)}</span>
            <span className="dot-sep">·</span>
            <LicenseBadge license={music.license} href={music.licenseUrl} />
          </div>
        </div>
      ) : (
        <p className="muted">No track selected yet.</p>
      )}

      <label className="field music-volume">
        <span>
          <Volume2 size={13} /> Music volume <em>{Math.round(volume * 100)}%</em>
        </span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={volume}
          onChange={(e) => onVolumeChange(Number(e.target.value))}
        />
      </label>

      {music && music.durationSec > 5 && (
        <label className="field music-volume">
          <span>
            <SlidersHorizontal size={13} /> Start from <em>{formatDur(startSec)}</em>
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(0, music.durationSec - 3)}
            step={0.5}
            value={startSec}
            onChange={(e) => onStartSecChange(Number(e.target.value))}
          />
          <small className="muted">Skips an intro, then loops the rest of the track from here.</small>
        </label>
      )}

      {music && (
        <button className="danger music-remove" onClick={() => onSelect(null)}>
          <Trash2 size={13} /> Remove music
        </button>
      )}

      <div className="panel-divider" />

      <div className="insp-search">
        <Search className="insp-search-icon" size={14} />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="search music (mood, genre, topic)"
          onKeyDown={(e) => e.key === 'Enter' && runSearch()}
        />
        <button disabled={searching} onClick={runSearch}>
          {searching ? '…' : 'Search'}
        </button>
      </div>

      <div className="license-filter-row">
        <button className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>
          All
        </button>
        <button className={filter === 'cc0' ? 'on' : ''} onClick={() => setFilter('cc0')}>
          CC0
        </button>
        <button className={filter === 'ccby' ? 'on' : ''} onClick={() => setFilter('ccby')}>
          CC BY
        </button>
      </div>
      <p className="license-legend muted">
        <strong>CC0</strong> — no credit needed, use freely. <strong>CC BY</strong> — free to use, but you must credit
        the artist (e.g. in your video description).
      </p>

      <div className="music-results">
        {searching && <p className="muted">Searching…</p>}
        {!searching && filtered.length === 0 && (
          <p className="muted">
            {results.length === 0 ? 'No results yet. Try a different search.' : 'No tracks match this filter.'}
          </p>
        )}
        {!searching &&
          filtered.map((r) => (
            <button
              key={r.id}
              className={`music-result${music?.id === r.id ? ' selected' : ''}`}
              onClick={() => onSelect(r)}
              title={`${r.artist} · ${r.license}`}
            >
              <div className="music-result-text">
                <span className="music-result-title">{r.title}</span>
                <span className="music-result-meta">
                  {r.artist} · {formatDur(r.durationSec)}
                </span>
              </div>
              <LicenseBadge license={r.license} />
            </button>
          ))}
      </div>
    </SidePanel>
  );
}
