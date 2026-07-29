import type { WordBoundary } from './types.js';

/**
 * ElevenLabs forced alignment: audio + transcript → per-word timing.
 *
 * This patches in timing for voice sources that DON'T return their own word
 * boundaries (Minimax via Replicate, or a voiceover file the user uploads).
 * Edge and ElevenLabs TTS don't need this — they already return
 * `WordBoundary[]` straight from synthesis.
 *
 * Priced the same as Speech to Text (~$0.22/hour), so a 10-minute video costs
 * roughly $0.04.
 */
export async function alignWords(
  audio: Buffer,
  fileName: string,
  mimeType: string,
  transcript: string,
): Promise<WordBoundary[]> {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) {
    throw new Error(
      'Forced alignment needs ELEVENLABS_API_KEY (used to match the script against the audio).',
    );
  }

  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(audio)], { type: mimeType }), fileName);
  form.append('text', transcript);

  const res = await fetch('https://api.elevenlabs.io/v1/forced-alignment', {
    method: 'POST',
    headers: { 'xi-api-key': apiKey },
    body: form,
  });
  if (!res.ok) throw new Error(`Forced alignment ${res.status}: ${await res.text()}`);

  const data: any = await res.json();
  const raw: any[] = Array.isArray(data?.words) ? data.words : [];
  const words: WordBoundary[] = raw
    .map((w) => ({
      text: String(w?.text ?? '').trim(),
      startSec: Number(w?.start ?? 0),
      endSec: Number(w?.end ?? 0),
    }))
    // the API sometimes inserts empty whitespace tokens between words
    .filter((w) => w.text.length > 0);

  if (!words.length) {
    throw new Error('Alignment produced no words. Check that the audio and script actually match.');
  }
  return words;
}
