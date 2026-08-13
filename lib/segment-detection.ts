import type { EditClip, VideoScript, WordBoundary } from './types.js';
import type { BlockRange } from './timing.js';
import { defaultKenBurns } from './kenburns.js';

const MIN_WORDS_PER_BEAT = 3;
const TARGET_WORDS_PER_BEAT = 6;
const MAX_WORDS_PER_BEAT = 8;

/**
 * Automatically split script segments into timeline clips based on voiceover word boundaries.
 * Groups words into beats targeting 5–8 words, creates EditClip for each beat with timing
 * from word boundaries.
 *
 * @param words - Word boundaries from TTS with-timestamps or forced alignment
 * @param script - The video script with hook, segments, outro
 * @param ranges - Playback order of hook/segments/outro from timing.ts
 * @returns Array of EditClip[] ready for timeline, with segment timing from audio
 */
export function detectSegments(
  words: WordBoundary[],
  script: VideoScript,
  ranges: BlockRange[],
): EditClip[] {
  if (!words.length || !ranges.length) return [];

  // 1. Build a flat array of (word, segmentIndex, kind) tuples for playback order
  // We need to map words to ranges based on timing
  const wordToSegment: Array<{
    word: WordBoundary;
    segmentIndex: number;
    kind: 'hook' | 'segment' | 'outro';
  }> = [];

  for (const word of words) {
    // Find which range this word belongs to
    const range = ranges.find(
      (r) => word.startSec >= r.startSec && word.startSec < r.endSec,
    );

    if (range) {
      wordToSegment.push({
        word,
        segmentIndex: range.kind === 'segment' ? ranges.indexOf(range) : -1,
        kind: range.kind,
      });
    }
  }

  if (!wordToSegment.length) return [];

  // 2. Group words into beats, targeting TARGET_WORDS_PER_BEAT but respecting min/max
  const beats: EditClip[] = [];
  let beatStart = 0;

  while (beatStart < wordToSegment.length) {
    let beatEnd = Math.min(beatStart + TARGET_WORDS_PER_BEAT, wordToSegment.length);

    // If next group would be too small (<MIN_WORDS_PER_BEAT), merge into current beat
    const nextGroupSize = wordToSegment.length - beatEnd;
    if (nextGroupSize > 0 && nextGroupSize < MIN_WORDS_PER_BEAT && beatEnd < wordToSegment.length) {
      beatEnd = wordToSegment.length;
    }

    const firstWord = wordToSegment[beatStart];
    const lastWord = wordToSegment[beatEnd - 1];

    beats.push({
      segmentIndex: firstWord.segmentIndex >= 0 ? firstWord.segmentIndex : 0,
      startSec: firstWord.word.startSec,
      endSec: lastWord.word.endSec,
      clip: null,
      trimStartSec: 0,
      kenBurns: defaultKenBurns('none'),
    });

    beatStart = beatEnd;
  }

  return beats;
}
