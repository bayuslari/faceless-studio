import type { WordBoundary } from './types.js';

export function timecode(sec: number): string {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const cs = Math.floor((sec * 100) % 100);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(m)}:${p(s)}.${p(cs)}`;
}

/** The sentence being read aloud at time t (for a caption overlay). */
export function activeCaption(words: WordBoundary[], t: number): string {
  if (!words.length) return '';
  let idx = words.findIndex((w) => t >= w.startSec && t <= w.endSec);
  if (idx === -1) {
    // take the nearest word before t
    for (let i = 0; i < words.length; i++) {
      if (words[i].startSec <= t) idx = i;
      else break;
    }
  }
  if (idx === -1) idx = 0;
  // expand to sentence boundaries
  let start = idx;
  while (start > 0 && !/[.!?]$/.test(words[start - 1].text)) start--;
  let end = idx;
  while (end < words.length - 1 && !/[.!?]$/.test(words[end].text)) end++;
  return words
    .slice(start, end + 1)
    .map((w) => w.text)
    .join(' ')
    .replace(/\s+([.,!?])/g, '$1');
}

export function download(filename: string, data: string | Blob, mime = 'text/plain') {
  const blob = typeof data === 'string' ? new Blob([data], { type: mime }) : data;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function base64ToBlob(base64: string, mime: string): Blob {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}
