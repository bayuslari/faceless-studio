import type { TtsResult, WordBoundary } from './types.js';
import { pcmToWav, pcmDurationSec, parseWav } from './audio';
import { chunkBlocks } from './minimax-chunk';

const API_URL = 'https://api.minimax.io/v1/t2a_v2';
const MODEL = process.env.MINIMAX_MODEL ?? 'speech-2.8-turbo';
const DEFAULT_VOICE = process.env.MINIMAX_VOICE_ID ?? 'Wise_Woman';
const SAMPLE_RATE = 24_000;

const SPEED = Number(process.env.MINIMAX_SPEED ?? 1);
const VOLUME = Number(process.env.MINIMAX_VOLUME ?? 1);
const PITCH = Number(process.env.MINIMAX_PITCH ?? 0);
const EMOTION = process.env.MINIMAX_EMOTION ?? 'auto';

/**
 * Word-timestamp entries in MiniMax's subtitle file aren't documented field-
 * by-field anywhere public — try the plausible key names and fail loudly
 * (dumping the real shape) if none of them match, rather than silently
 * producing empty captions.
 */
function parseSubtitleEntry(e: any): WordBoundary | null {
  const text = e?.text ?? e?.word ?? e?.subtitle ?? e?.content;
  const startMs = e?.begin_time ?? e?.start_time ?? e?.time_begin ?? e?.begin ?? e?.bg ?? e?.start;
  const endMs = e?.end_time ?? e?.time_end ?? e?.end ?? e?.ed;
  if (typeof text !== 'string' || !text.trim()) return null;
  if (typeof startMs !== 'number' || typeof endMs !== 'number') return null;
  return { text: text.trim(), startSec: startMs / 1000, endSec: endMs / 1000 };
}

async function fetchSubtitleWords(url: string): Promise<WordBoundary[]> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to download Minimax subtitle file: ${res.status}`);
  const raw = await res.json();
  const list: any[] = Array.isArray(raw) ? raw : (raw?.subtitles ?? raw?.data ?? []);
  const words = list.map(parseSubtitleEntry).filter((w): w is WordBoundary => w !== null);
  if (!words.length) {
    throw new Error(
      `Minimax subtitle file had an unrecognized shape. First entry: ${JSON.stringify(list[0])}`,
    );
  }
  return words;
}

/**
 * MiniMax's own T2A v2 API (not the Replicate wrapper). Used instead of
 * Replicate + ElevenLabs forced-alignment when MINIMAX_API_KEY is set:
 * MiniMax returns real word-level timestamps itself (subtitle_type: 'word'),
 * so there's no need to pay for/depend on ElevenLabs just for timing.
 */
export async function synthesizeMinimaxNative(text: string, voiceId = DEFAULT_VOICE): Promise<TtsResult> {
  const apiKey = process.env.MINIMAX_API_KEY;
  if (!apiKey) throw new Error('MINIMAX_API_KEY is not set in .env.local');

  const chunks = chunkBlocks(text.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean));
  const pcmParts: Buffer[] = [];
  const words: WordBoundary[] = [];
  let offsetSec = 0;
  let sampleRate = SAMPLE_RATE;
  let channels = 1;
  let bitsPerSample = 16;

  for (const chunk of chunks) {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: MODEL,
        text: chunk,
        stream: false,
        output_format: 'url',
        subtitle_enable: true,
        subtitle_type: 'word',
        voice_setting: { voice_id: voiceId, speed: SPEED, vol: VOLUME, pitch: PITCH, emotion: EMOTION },
        audio_setting: { sample_rate: SAMPLE_RATE, format: 'wav', channel: 1 },
      }),
    });
    if (!res.ok) throw new Error(`Minimax ${res.status}: ${await res.text()}`);
    const body: any = await res.json();
    if (body?.base_resp?.status_code && body.base_resp.status_code !== 0) {
      throw new Error(`Minimax error: ${body.base_resp.status_msg ?? body.base_resp.status_code}`);
    }
    const audioUrl = body?.data?.audio;
    if (typeof audioUrl !== 'string') throw new Error('Minimax did not return an audio URL.');

    const audioRes = await fetch(audioUrl);
    if (!audioRes.ok) throw new Error(`Failed to download Minimax audio: ${audioRes.status}`);
    const parsed = parseWav(Buffer.from(await audioRes.arrayBuffer()));
    sampleRate = parsed.sampleRate;
    channels = parsed.channels;
    bitsPerSample = parsed.bitsPerSample;
    pcmParts.push(parsed.data);

    if (typeof body?.data?.subtitle_file === 'string') {
      const chunkWords = await fetchSubtitleWords(body.data.subtitle_file);
      for (const w of chunkWords) {
        words.push({ text: w.text, startSec: w.startSec + offsetSec, endSec: w.endSec + offsetSec });
      }
    }
    offsetSec += pcmDurationSec(parsed.data, parsed.sampleRate, parsed.channels, parsed.bitsPerSample);
  }

  const pcm = Buffer.concat(pcmParts);
  const durationSec = pcmDurationSec(pcm, sampleRate, channels, bitsPerSample);
  const wav = pcmToWav(pcm, sampleRate, channels, bitsPerSample);

  if (!words.length) {
    throw new Error('Minimax returned no subtitle words — check MINIMAX_API_KEY and try again.');
  }

  return {
    audioBase64: wav.toString('base64'),
    mimeType: 'audio/wav',
    words,
    durationSec,
  };
}
