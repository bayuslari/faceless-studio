import { NextResponse } from 'next/server';
import { alignWords } from '@/lib/align';
import { audioMimeFor } from '@/lib/audio';
import { fullNarration } from '@/lib/openrouter';
import { fullTimeRanges, groupCues, cuesToSrt, reattachPunctuation } from '@/lib/timing';
import type { VideoScript } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 300;

/**
 * "Already have a voiceover" path: the user uploads an audio file plus its
 * script, and we run forced alignment to get per-word timing. The output is
 * deliberately identical to `/api/tts` so `useProject` can consume either
 * one without an extra branch.
 */
export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const file = form.get('audio');
    const scriptRaw = form.get('script');

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'No audio file provided.' }, { status: 400 });
    }
    if (typeof scriptRaw !== 'string') {
      return NextResponse.json({ error: 'No script provided.' }, { status: 400 });
    }

    let script: VideoScript;
    try {
      script = JSON.parse(scriptRaw) as VideoScript;
    } catch {
      return NextResponse.json({ error: 'Script is not readable.' }, { status: 400 });
    }
    if (!script?.segments?.length) {
      return NextResponse.json({ error: 'Invalid script.' }, { status: 400 });
    }

    const audio = Buffer.from(await file.arrayBuffer());
    const mimeType = audioMimeFor(file.name, file.type);
    const narration = fullNarration(script);

    const rawWords = await alignWords(audio, file.name || 'voiceover', mimeType, narration);
    const words = reattachPunctuation(rawWords, narration);
    const durationSec = words[words.length - 1].endSec;
    const ranges = fullTimeRanges(script, words);
    const cues = groupCues(words, 7, 3, ranges.map((r) => r.startSec));

    return NextResponse.json({
      audioBase64: audio.toString('base64'),
      mimeType,
      words,
      durationSec,
      ranges,
      cues,
      srt: cuesToSrt(cues),
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message ?? 'Failed to align the script with the audio.' },
      { status: 500 },
    );
  }
}
