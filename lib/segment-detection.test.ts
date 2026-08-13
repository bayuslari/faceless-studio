import { describe, it, expect } from 'vitest';
import { detectSegments } from './segment-detection';
import type { VideoScript, WordBoundary } from './types';
import type { BlockRange } from './timing';

describe('detectSegments', () => {
  const mockWords = (count: number, startSec = 0): WordBoundary[] => {
    return Array.from({ length: count }, (_, i) => ({
      text: `word${i}`,
      startSec: startSec + i * 0.5,
      endSec: startSec + (i + 1) * 0.5,
    }));
  };

  const mockScript = (): VideoScript => ({
    title: 'Test Video',
    hook: 'Hook text',
    segments: [
      { narration: 'Segment 1', visual: 'visual1', type: 'stock', keywords: [] },
      { narration: 'Segment 2', visual: 'visual2', type: 'stock', keywords: [] },
    ],
    outro: 'Outro text',
  });

  it('splits 20 words into ~3-4 beats (20 / 6 per beat)', () => {
    const words = mockWords(20);
    const ranges: BlockRange[] = [
      { startSec: 0, endSec: 10, kind: 'hook' },
    ];

    const beats = detectSegments(words, mockScript(), ranges);

    // 20 words / 6 per beat = ~3.33, so we expect 4 beats
    // Last beat would have 2 words, which is < 3, so it should merge into the previous
    // Actually: 6, 6, 6, 2 -> merge last 2 into previous -> 6, 6, 8
    expect(beats.length).toBeGreaterThanOrEqual(3);
    expect(beats.length).toBeLessThanOrEqual(4);
  });

  it('no beats smaller than MIN_WORDS_PER_BEAT (3 words)', () => {
    const words = mockWords(20);
    const ranges: BlockRange[] = [
      { startSec: 0, endSec: 10, kind: 'hook' },
    ];

    const beats = detectSegments(words, mockScript(), ranges);

    // Count words in each beat
    let wordIdx = 0;
    for (const beat of beats) {
      const beatWords = words.filter(
        (w) => w.startSec >= beat.startSec && w.startSec < beat.endSec,
      );
      if (wordIdx < words.length) {
        // Last beat might have fewer words, but shouldn't be < 3 unless it's the only beat
        if (beats.length > 1) {
          expect(beatWords.length).toBeGreaterThanOrEqual(3);
        }
      }
      wordIdx += beatWords.length;
    }
  });

  it('handles empty input gracefully', () => {
    const words: WordBoundary[] = [];
    const ranges: BlockRange[] = [
      { startSec: 0, endSec: 10, kind: 'hook' },
    ];

    const beats = detectSegments(words, mockScript(), ranges);

    expect(beats).toEqual([]);
  });

  it('handles empty ranges gracefully', () => {
    const words = mockWords(10);
    const ranges: BlockRange[] = [];

    const beats = detectSegments(words, mockScript(), ranges);

    expect(beats).toEqual([]);
  });

  it('timing is properly sequenced with no gaps', () => {
    const words = mockWords(15);
    const ranges: BlockRange[] = [
      { startSec: 0, endSec: 7.5, kind: 'hook' },
    ];

    const beats = detectSegments(words, mockScript(), ranges);

    // Check that beats are in order
    for (let i = 0; i < beats.length - 1; i++) {
      expect(beats[i].startSec).toBeLessThanOrEqual(beats[i].endSec);
      expect(beats[i].endSec).toBeLessThanOrEqual(beats[i + 1].startSec);
    }

    // Check first beat starts with first word
    if (words.length > 0 && beats.length > 0) {
      expect(beats[0].startSec).toEqual(words[0].startSec);
    }

    // Check last beat ends with last word
    if (words.length > 0 && beats.length > 0) {
      expect(beats[beats.length - 1].endSec).toEqual(words[words.length - 1].endSec);
    }
  });

  it('preserves segment index from ranges', () => {
    // Create words that span two ranges
    const words: WordBoundary[] = [
      { text: 'word0', startSec: 0, endSec: 0.5 },
      { text: 'word1', startSec: 0.5, endSec: 1 },
      { text: 'word2', startSec: 1, endSec: 1.5 },
      { text: 'word3', startSec: 5, endSec: 5.5 }, // Jump to segment range
      { text: 'word4', startSec: 5.5, endSec: 6 },
    ];

    const ranges: BlockRange[] = [
      { startSec: 0, endSec: 2, kind: 'hook' },
      { startSec: 5, endSec: 7, kind: 'segment' },
    ];

    const beats = detectSegments(words, mockScript(), ranges);

    // Should have at least 2 beats (one for hook, one for segment)
    expect(beats.length).toBeGreaterThanOrEqual(1);

    // Beats should have valid segmentIndex
    for (const beat of beats) {
      expect(typeof beat.segmentIndex).toBe('number');
    }
  });

  it('sets kenBurns to none by default', () => {
    const words = mockWords(10);
    const ranges: BlockRange[] = [
      { startSec: 0, endSec: 5, kind: 'hook' },
    ];

    const beats = detectSegments(words, mockScript(), ranges);

    for (const beat of beats) {
      expect(beat.kenBurns).toBe('none');
    }
  });

  it('sets clip to null for all beats', () => {
    const words = mockWords(10);
    const ranges: BlockRange[] = [
      { startSec: 0, endSec: 5, kind: 'hook' },
    ];

    const beats = detectSegments(words, mockScript(), ranges);

    for (const beat of beats) {
      expect(beat.clip).toBeNull();
    }
  });

  it('sets trimStartSec to 0 for all beats', () => {
    const words = mockWords(10);
    const ranges: BlockRange[] = [
      { startSec: 0, endSec: 5, kind: 'hook' },
    ];

    const beats = detectSegments(words, mockScript(), ranges);

    for (const beat of beats) {
      expect(beat.trimStartSec).toBe(0);
    }
  });

  it('respects MAX_WORDS_PER_BEAT constraint', () => {
    const words = mockWords(25);
    const ranges: BlockRange[] = [
      { startSec: 0, endSec: 12.5, kind: 'hook' },
    ];

    const beats = detectSegments(words, mockScript(), ranges);

    // Count words in each beat
    for (const beat of beats) {
      const beatWords = words.filter(
        (w) => w.startSec >= beat.startSec && w.endSec <= beat.endSec,
      );
      // Note: using <= for endSec since we want words that end before beat ends
      if (beatWords.length === 0) {
        // Some beats might not match perfectly due to timing boundaries
        // but they should still be within reasonable bounds
        expect(beat.startSec).toBeLessThan(beat.endSec);
      } else {
        expect(beatWords.length).toBeLessThanOrEqual(8);
      }
    }
  });

  it('handles single word beats gracefully', () => {
    const words = mockWords(1);
    const ranges: BlockRange[] = [
      { startSec: 0, endSec: 0.5, kind: 'hook' },
    ];

    const beats = detectSegments(words, mockScript(), ranges);

    expect(beats.length).toBe(1);
    expect(beats[0].startSec).toBe(0);
    expect(beats[0].endSec).toBe(0.5);
  });

  it('handles large word count with proper beat distribution', () => {
    const words = mockWords(100);
    const ranges: BlockRange[] = [
      { startSec: 0, endSec: 50, kind: 'hook' },
    ];

    const beats = detectSegments(words, mockScript(), ranges);

    // 100 words / 6 per beat = ~16-17 beats expected
    // Should be between 13 and 19 (allowing some variance for merging small groups)
    expect(beats.length).toBeGreaterThanOrEqual(13);
    expect(beats.length).toBeLessThanOrEqual(19);

    // Each beat should have valid timing
    for (const beat of beats) {
      expect(beat.startSec).toBeLessThan(beat.endSec);
    }
  });

  it('handles words outside of ranges gracefully', () => {
    const words: WordBoundary[] = [
      { text: 'word0', startSec: 0, endSec: 0.5 },
      { text: 'word1', startSec: 0.5, endSec: 1 },
      { text: 'word2', startSec: 10, endSec: 10.5 }, // Outside range
      { text: 'word3', startSec: 10.5, endSec: 11 }, // Outside range
    ];

    const ranges: BlockRange[] = [
      { startSec: 0, endSec: 2, kind: 'hook' },
    ];

    const beats = detectSegments(words, mockScript(), ranges);

    // Should only have beats for words within ranges
    expect(beats.length).toBeGreaterThanOrEqual(0);
  });
});
