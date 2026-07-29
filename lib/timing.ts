import type { WordBoundary, VideoScript, CaptionCue } from './types.js';

/**
 * Kelompokkan kata jadi cue caption pendek (seperti subtitle).
 * Batas cue: jumlah kata maksimum, durasi maksimum, atau jeda antar-kata
 * yang panjang (indikasi pergantian kalimat) — TIDAK bergantung tanda baca,
 * karena Edge TTS sering tidak menyertakannya di token kata.
 */
export function groupCues(words: WordBoundary[], maxWords = 7, maxSeconds = 3): CaptionCue[] {
  const cues: CaptionCue[] = [];
  let bucket: WordBoundary[] = [];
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

/** Jumlah kata dalam sepotong teks (dipakai untuk memetakan segmen ke waktu). */
function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/**
 * Petakan tiap bagian naskah (hook, tiap segment, outro) ke rentang waktu di
 * voiceover, dengan menghitung kata dan menjumlahkan boundary secara berurutan.
 * Mengembalikan rentang [startSec, endSec] untuk tiap SEGMENT (bukan hook/outro).
 */
export function segmentTimeRanges(
  script: VideoScript,
  words: WordBoundary[],
): { startSec: number; endSec: number }[] {
  // urutan blok teks sesuai fullNarration: hook, segments..., outro
  const blocks = [script.hook, ...script.segments.map((s) => s.narration), script.outro];
  const counts = blocks.map(wordCount);

  const ranges: { startSec: number; endSec: number }[] = [];
  let wordIdx = 0;
  blocks.forEach((_, blockIdx) => {
    const n = counts[blockIdx];
    const first = words[wordIdx];
    const last = words[Math.min(wordIdx + n - 1, words.length - 1)];
    const startSec = first?.startSec ?? 0;
    const endSec = last?.endSec ?? startSec;
    // hanya simpan blok yang merupakan segment (bukan index 0 = hook, bukan terakhir = outro)
    if (blockIdx >= 1 && blockIdx <= script.segments.length) {
      ranges.push({ startSec, endSec });
    }
    wordIdx += n;
  });
  return ranges;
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

/** Render cue caption (mungkin sudah diedit user) jadi string SRT. */
export function cuesToSrt(cues: CaptionCue[]): string {
  return cues
    .map((c, i) => `${i + 1}\n${fmt(c.startSec)} --> ${fmt(c.endSec)}\n${c.text}\n`)
    .join('\n');
}

/** Bangun SRT langsung dari word boundaries (jalur cepat tanpa edit). */
export function buildSrt(words: WordBoundary[]): string {
  return cuesToSrt(groupCues(words));
}
