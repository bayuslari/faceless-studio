/**
 * Byte-level audio helpers. Used by any voice source that returns raw PCM
 * (no container) instead of a ready-to-play file — currently Minimax via
 * Replicate.
 */

/** Wrap signed 16-bit little-endian PCM into a valid WAV file. */
export function pcmToWav(
  pcm: Buffer,
  sampleRate = 24_000,
  channels = 1,
  bitsPerSample = 16,
): Buffer {
  const blockAlign = (channels * bitsPerSample) / 8;
  const byteRate = sampleRate * blockAlign;
  const header = Buffer.alloc(44);

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4); // file size - 8
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // fmt chunk size
  header.writeUInt16LE(1, 20); // format 1 = PCM
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);

  return Buffer.concat([header, pcm]);
}

export interface ParsedWav {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  data: Buffer;
}

/**
 * Read a WAV file's real `fmt `/`data` chunks instead of assuming a sample
 * rate/bit depth/channel count. Used for provider audio we can't otherwise
 * verify the byte layout of — guessing wrong there (e.g. assuming 16-bit
 * mono when it's actually something else) plays back at the wrong pitch/
 * speed, which sounds exactly like "robotic and slow".
 */
export function parseWav(buf: Buffer): ParsedWav {
  if (buf.length < 12 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('Not a valid WAV file.');
  }
  let channels = 1;
  let sampleRate = 24_000;
  let bitsPerSample = 16;
  let data: Buffer | null = null;

  let offset = 12;
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === 'fmt ') {
      channels = buf.readUInt16LE(body + 2);
      sampleRate = buf.readUInt32LE(body + 4);
      bitsPerSample = buf.readUInt16LE(body + 14);
    } else if (id === 'data') {
      data = buf.subarray(body, body + size);
    }
    offset = body + size + (size % 2); // chunks are word-aligned
  }
  if (!data) throw new Error('WAV file has no data chunk.');
  return { sampleRate, channels, bitsPerSample, data };
}

/** Duration in seconds of raw PCM (not WAV — compute before wrapping). */
export function pcmDurationSec(
  pcm: Buffer,
  sampleRate = 24_000,
  channels = 1,
  bitsPerSample = 16,
): number {
  return pcm.length / (sampleRate * channels * (bitsPerSample / 8));
}

const EXT_MIME: Record<string, string> = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  flac: 'audio/flac',
  webm: 'audio/webm',
};

/**
 * MIME type usable in a `data:` URI. Browsers sometimes send an empty type
 * or `application/octet-stream` for audio files, so the extension is a
 * fallback source of truth.
 */
export function audioMimeFor(fileName: string, reportedType?: string): string {
  if (reportedType && reportedType.startsWith('audio/')) return reportedType;
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  return EXT_MIME[ext] ?? 'audio/mpeg';
}
