import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import type { TtsResult, WordBoundary } from './types.js';

const TICKS_PER_SECOND = 10_000_000;

function parseWordBoundaries(items: any[]): WordBoundary[] {
  const words: WordBoundary[] = [];
  for (const item of items) {
    if (item?.Type !== 'WordBoundary' || !item.Data) continue;
    const text = item.Data.text?.Text ?? item.Data.Text ?? '';
    if (!text) continue;
    const offset = item.Data.Offset ?? 0;
    const duration = item.Data.Duration ?? 0;
    words.push({
      text,
      startSec: offset / TICKS_PER_SECOND,
      endSec: (offset + duration) / TICKS_PER_SECOND,
    });
  }
  return words;
}

export async function synthesize(
  text: string,
  voice = 'en-US-AndrewNeural',
  rate = '-4%',
): Promise<TtsResult> {
  const tts = new MsEdgeTTS();
  await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3, {
    wordBoundaryEnabled: true,
  });
  const { audioStream, metadataStream } = tts.toStream(text, { rate });

  const rawMeta: any[] = [];
  if (metadataStream) {
    metadataStream.on('data', (chunk: Buffer) => {
      try {
        const obj = JSON.parse(chunk.toString());
        if (Array.isArray(obj?.Metadata)) rawMeta.push(...obj.Metadata);
      } catch {
        /* ignore non-JSON chunks */
      }
    });
  }

  const chunks: Buffer[] = [];
  await new Promise<void>((resolve, reject) => {
    audioStream.on('data', (d: Buffer) => chunks.push(d));
    audioStream.on('end', () => resolve());
    audioStream.on('error', reject);
  });
  tts.close();

  const words = parseWordBoundaries(rawMeta);
  const durationSec = words.length ? words[words.length - 1].endSec : 0;
  return {
    audioBase64: Buffer.concat(chunks).toString('base64'),
    mimeType: 'audio/mpeg',
    words,
    durationSec,
  };
}
