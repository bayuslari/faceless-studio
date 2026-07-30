import type { WordBoundary, VideoScript, CaptionCue } from './types.js';

/**
 * Some TTS engines (Edge, and forced alignment on a plain transcript) return
 * word boundaries with punctuation stripped, which makes captions read as
 * one long run-on line. Re-attach it by matching each returned word against
 * the original (punctuated) script text in order — tolerant of small drift
 * so one missed match doesn't cascade.
 */
export function reattachPunctuation(words: WordBoundary[], sourceText: string): WordBoundary[] {
  const tokens = sourceText.split(/\s+/).filter(Boolean);
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  let ti = 0;
  return words.map((w) => {
    const target = norm(w.text);
    if (!target) return w;
    for (let j = ti; j < Math.min(tokens.length, ti + 6); j++) {
      if (norm(tokens[j]) === target) {
        ti = j + 1;
        return tokens[j] === w.text ? w : { ...w, text: tokens[j] };
      }
    }
    return w;
  });
}

/**
 * Group words into short subtitle-like caption cues. Cut points: a maximum
 * word count, a maximum duration, a long gap between words, a sentence
 * ender, OR a scene `boundary` — so a caption never lags behind a visual
 * that has already cut to the next segment.
 */
export function groupCues(
  words: WordBoundary[],
  maxWords = 7,
  maxSeconds = 3,
  boundaries: number[] = [],
): CaptionCue[] {
  const cues: CaptionCue[] = [];
  let bucket: WordBoundary[] = [];
  let boundaryIdx = 0;
  const flush = () => {
    if (!bucket.length) return;
    cues.push({
      startSec: bucket[0].startSec,
      endSec: bucket[bucket.length - 1].endSec,
      text: bucket
        .map((w) => w.text)
        .join(' ')
        .replace(/\s+([.,!?])/g, '$1'),
    });
    bucket = [];
  };
  for (const w of words) {
    while (boundaryIdx < boundaries.length && w.startSec >= boundaries[boundaryIdx]) {
      flush();
      boundaryIdx++;
    }
    if (bucket.length) {
      const prev = bucket[bucket.length - 1];
      const spanned = w.endSec - bucket[0].startSec;
      const gap = w.startSec - prev.endSec;
      const endsSentence = /[.!?]$/.test(prev.text);
      if (bucket.length >= maxWords || spanned > maxSeconds || gap > 0.45 || endsSentence) flush();
    }
    bucket.push(w);
  }
  flush();
  return cues;
}

/** Word count of a piece of text (used to map segments to time). */
function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export type BlockKind = 'hook' | 'segment' | 'outro';

export interface BlockRange {
  startSec: number;
  endSec: number;
  kind: BlockKind;
}

/**
 * Map every part of the script (hook, each segment, outro) to a time range
 * in the voiceover, by counting words and summing boundaries in order.
 * Blocks with no narration (an empty hook or outro) are skipped entirely.
 */
export function fullTimeRanges(script: VideoScript, words: WordBoundary[]): BlockRange[] {
  // block order matches fullNarration: hook, segments..., outro
  const blocks: { text: string; kind: BlockKind }[] = [
    { text: script.hook, kind: 'hook' },
    ...script.segments.map((s) => ({ text: s.narration, kind: 'segment' as const })),
    { text: script.outro, kind: 'outro' },
  ];

  const ranges: BlockRange[] = [];
  let wordIdx = 0;
  let prevEnd = 0;
  for (const b of blocks) {
    const n = wordCount(b.text);
    if (n > 0) {
      // if the TTS-returned words ran short, don't collapse trailing blocks
      // to startSec 0 — continue from where the previous block left off so
      // every block still gets a distinct, monotonically increasing range
      const first = words[wordIdx] ?? { startSec: prevEnd };
      const last = words[Math.min(wordIdx + n - 1, words.length - 1)] ?? first;
      const startSec = first.startSec ?? prevEnd;
      const endSec = Math.max(last.endSec ?? startSec, startSec);
      ranges.push({ startSec, endSec, kind: b.kind });
      prevEnd = endSec;
    }
    wordIdx += n;
  }
  return ranges;
}

/** Same as `fullTimeRanges`, but only the SEGMENT blocks (not hook/outro). */
export function segmentTimeRanges(
  script: VideoScript,
  words: WordBoundary[],
): { startSec: number; endSec: number }[] {
  return fullTimeRanges(script, words)
    .filter((r) => r.kind === 'segment')
    .map(({ startSec, endSec }) => ({ startSec, endSec }));
}

function fmt(sec: number): string {
  const ms = Math.round(sec * 1000);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const milli = ms % 1000;
  const p = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${p(h)}:${p(m)}:${p(s)},${p(milli, 3)}`;
}

/** Render caption cues (possibly user-edited) as an SRT string. */
export function cuesToSrt(cues: CaptionCue[]): string {
  return cues
    .map((c, i) => `${i + 1}\n${fmt(c.startSec)} --> ${fmt(c.endSec)}\n${c.text}\n`)
    .join('\n');
}

/** Build an SRT straight from word boundaries (fast path, no editing). */
export function buildSrt(words: WordBoundary[]): string {
  return cuesToSrt(groupCues(words));
}
