import type { TtsResult } from './types.js';
// no extension: these are runtime imports, unlike the type-only import above
import { pcmToWav, pcmDurationSec } from './audio';
import { alignWords } from './align';
import { runPrediction } from './replicate';

const MODEL = process.env.REPLICATE_VOICE_MODEL ?? 'minimax/speech-2.8-turbo';
const DEFAULT_VOICE = process.env.MINIMAX_VOICE_ID ?? 'Wise_Woman';
const SAMPLE_RATE = 24_000;
// Minimax caps a single request at 5,000 characters; stay well under that.
const MAX_CHARS_PER_CALL = 4_500;

/** Normalize a Replicate output (string | string[] | {url}) into one URL. */
function pickUrl(out: any): string | null {
  if (!out) return null;
  if (typeof out === 'string') return out;
  if (Array.isArray(out)) return typeof out[0] === 'string' ? out[0] : null;
  if (typeof out?.audio?.url === 'string') return out.audio.url;
  if (typeof out?.url === 'string') return out.url;
  return null;
}

/**
 * Greedily pack narration blocks (hook, each segment, outro) into groups that
 * stay under Minimax's per-request character cap, without splitting a block
 * mid-sentence. If a single block is somehow still too long, it's split on
 * sentence boundaries as a last resort.
 */
function chunkBlocks(blocks: string[], maxChars = MAX_CHARS_PER_CALL): string[] {
  const pieces: string[] = [];
  for (const block of blocks) {
    if (block.length <= maxChars) {
      pieces.push(block);
      continue;
    }
    let rest = block;
    while (rest.length > maxChars) {
      const cut = rest.lastIndexOf('. ', maxChars);
      const at = cut > maxChars * 0.5 ? cut + 1 : maxChars;
      pieces.push(rest.slice(0, at).trim());
      rest = rest.slice(at).trim();
    }
    if (rest) pieces.push(rest);
  }

  const chunks: string[] = [];
  let current = '';
  for (const piece of pieces) {
    const next = current ? `${current} ${piece}` : piece;
    if (next.length > maxChars && current) {
      chunks.push(current);
      current = piece;
    } else {
      current = next;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

/**
 * Minimax Speech 2.8 Turbo via Replicate. IMPORTANT: this returns raw PCM
 * with no word timing of its own, so timing comes from forced alignment —
 * same pattern as the upload-your-own-voiceover path. That also sidesteps
 * Minimax's undocumented-on-Replicate subtitle granularity entirely.
 *
 * Long scripts are split into multiple synthesis calls (Minimax caps a
 * single request at ~5,000 characters) and the resulting PCM is concatenated
 * before alignment runs once over the full audio.
 */
export async function synthesizeMinimax(text: string, voiceId = DEFAULT_VOICE): Promise<TtsResult> {
  if (!process.env.REPLICATE_API_TOKEN) {
    throw new Error('REPLICATE_API_TOKEN is not set in .env.local');
  }

  const chunks = chunkBlocks(text.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean));
  const pcmParts: Buffer[] = [];

  for (const chunk of chunks) {
    const output = await runPrediction(
      MODEL,
      {
        text: chunk,
        voice_id: voiceId,
        sample_rate: SAMPLE_RATE,
        // the model's input field is `audio_format`, not `format` — sending
        // the wrong key silently fell back to the model's mp3 default, which
        // we then wrapped in a raw-PCM WAV header, producing static noise
        audio_format: 'pcm',
      },
      { pollTries: 80, pollIntervalMs: 1500 },
    );
    const url = pickUrl(output);
    if (!url) throw new Error('Minimax did not return an audio URL.');
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to download Minimax audio: ${res.status}`);
    pcmParts.push(Buffer.from(await res.arrayBuffer()));
  }

  const pcm = Buffer.concat(pcmParts);
  const durationSec = pcmDurationSec(pcm, SAMPLE_RATE);
  const wav = pcmToWav(pcm, SAMPLE_RATE);

  const words = await alignWords(wav, 'voiceover.wav', 'audio/wav', text);

  return {
    audioBase64: wav.toString('base64'),
    mimeType: 'audio/wav',
    words,
    durationSec,
  };
}
