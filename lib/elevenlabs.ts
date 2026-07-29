import type { TtsResult, VoiceModel, WordBoundary } from './types.js';

const DEFAULT_VOICE = process.env.ELEVENLABS_VOICE_ID ?? 'JBFqnCBsd6RMkjVDRZzb';
const DEFAULT_MODEL = (process.env.ELEVENLABS_MODEL ?? 'eleven_flash_v2_5') as VoiceModel;

/** Merge ElevenLabs per-character timing into per-word timing. */
function charsToWords(
  chars: string[],
  starts: number[],
  ends: number[],
): WordBoundary[] {
  const words: WordBoundary[] = [];
  let cur = '';
  let curStart = 0;
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (/\s/.test(ch)) {
      if (cur) {
        words.push({ text: cur, startSec: curStart, endSec: ends[i - 1] ?? curStart });
        cur = '';
      }
    } else {
      if (!cur) curStart = starts[i] ?? 0;
      cur += ch;
    }
  }
  if (cur) words.push({ text: cur, startSec: curStart, endSec: ends[ends.length - 1] ?? curStart });
  return words;
}

export async function synthesizeElevenLabs(
  text: string,
  voiceId = DEFAULT_VOICE,
  model: VoiceModel = DEFAULT_MODEL,
): Promise<TtsResult> {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) throw new Error('ELEVENLABS_API_KEY is not set in .env.local');

  const res = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}/with-timestamps`,
    {
      method: 'POST',
      headers: { 'xi-api-key': apiKey, 'content-type': 'application/json' },
      body: JSON.stringify({ text, model_id: model, output_format: 'mp3_44100_128' }),
    },
  );
  if (!res.ok) throw new Error(`ElevenLabs ${res.status}: ${await res.text()}`);

  const data: any = await res.json();
  const a = data.alignment ?? data.normalized_alignment ?? {};
  const words = charsToWords(
    a.characters ?? [],
    a.character_start_times_seconds ?? [],
    a.character_end_times_seconds ?? [],
  );
  const durationSec = words.length ? words[words.length - 1].endSec : 0;
  return { audioBase64: data.audio_base64 ?? '', mimeType: 'audio/mpeg', words, durationSec };
}
