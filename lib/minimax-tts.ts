import type { TtsResult } from './types.js';
// no extension: these are runtime imports, unlike the type-only import above
import { pcmToWav, pcmDurationSec, parseWav } from './audio';
import { alignWords } from './align';
import { runPrediction } from './replicate';
import { stripMinimaxTags } from './minimax-tags';
import { chunkBlocks } from './minimax-chunk';
import { synthesizeMinimaxNative } from './minimax-native';

const MODEL = process.env.REPLICATE_VOICE_MODEL ?? 'minimax/speech-2.8-turbo';
const DEFAULT_VOICE = process.env.MINIMAX_VOICE_ID ?? 'Wise_Woman';
const SAMPLE_RATE = 24_000;

// Schema defaults (speed 1, volume 1, pitch 0, emotion 'auto') — same values
// shown in the Replicate playground's "Settings" panel. Overridable via env
// since voice pacing/loudness preference is per-project.
const SPEED = Number(process.env.MINIMAX_SPEED ?? 1);
const VOLUME = Number(process.env.MINIMAX_VOLUME ?? 1);
const PITCH = Number(process.env.MINIMAX_PITCH ?? 0);
// auto | neutral | happy | sad | angry | fearful | disgusted | surprised | calm | fluent
const EMOTION = process.env.MINIMAX_EMOTION ?? 'auto';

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
 * Minimax Speech 2.8 Turbo. Prefers MiniMax's own API (real word-level
 * timestamps, no ElevenLabs dependency) when MINIMAX_API_KEY is set;
 * otherwise falls back to Replicate + ElevenLabs forced alignment (Replicate
 * only returns audio, no timing of its own).
 *
 * Long scripts are split into multiple synthesis calls either way (Minimax
 * caps a single request's length) and the resulting audio is concatenated.
 */
export async function synthesizeMinimax(text: string, voiceId = DEFAULT_VOICE): Promise<TtsResult> {
  if (process.env.MINIMAX_API_KEY) return synthesizeMinimaxNative(text, voiceId);
  if (!process.env.REPLICATE_API_TOKEN) {
    throw new Error('REPLICATE_API_TOKEN is not set in .env.local');
  }

  const chunks = chunkBlocks(text.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean));
  const pcmParts: Buffer[] = [];
  // read from the model's own WAV header instead of assuming a byte layout —
  // requesting raw `pcm` and guessing 16-bit/mono/24kHz previously produced
  // static (wrong format entirely) and later a "slow/robotic" sound (right
  // format, unverified sample rate/bit depth); asking for a real WAV
  // container removes the guesswork on both counts.
  let sampleRate = SAMPLE_RATE;
  let channels = 1;
  let bitsPerSample = 16;

  for (const chunk of chunks) {
    const output = await runPrediction(
      MODEL,
      {
        text: chunk,
        voice_id: voiceId,
        sample_rate: SAMPLE_RATE,
        audio_format: 'wav',
        speed: SPEED,
        volume: VOLUME,
        pitch: PITCH,
        emotion: EMOTION,
      },
      { pollTries: 80, pollIntervalMs: 1500 },
    );
    const url = pickUrl(output);
    if (!url) throw new Error('Minimax did not return an audio URL.');
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to download Minimax audio: ${res.status}`);
    const parsed = parseWav(Buffer.from(await res.arrayBuffer()));
    sampleRate = parsed.sampleRate;
    channels = parsed.channels;
    bitsPerSample = parsed.bitsPerSample;
    pcmParts.push(parsed.data);
  }

  const pcm = Buffer.concat(pcmParts);
  const durationSec = pcmDurationSec(pcm, sampleRate, channels, bitsPerSample);
  const wav = pcmToWav(pcm, sampleRate, channels, bitsPerSample);

  // the raw text may contain MiniMax-only markup (<#0.5#> pauses, (breath)
  // sound tags) — real audio, but not real spoken words, so align against
  // the stripped transcript or forced alignment tries to match them as words
  const words = await alignWords(wav, 'voiceover.wav', 'audio/wav', stripMinimaxTags(text));

  return {
    audioBase64: wav.toString('base64'),
    mimeType: 'audio/wav',
    words,
    durationSec,
  };
}
