import { NextResponse } from 'next/server';
import { synthesize } from '@/lib/tts';
import { synthesizeElevenLabs } from '@/lib/elevenlabs';
import { fullNarration } from '@/lib/openrouter';
import { segmentTimeRanges, groupCues, cuesToSrt } from '@/lib/timing';
import type { VideoScript, VoiceProvider } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function POST(req: Request) {
  try {
    const { script, voice, rate, provider } = (await req.json()) as {
      script: VideoScript;
      voice?: string;
      rate?: string;
      provider?: VoiceProvider;
    };
    if (!script?.segments) {
      return NextResponse.json({ error: 'Script tidak valid.' }, { status: 400 });
    }
    const narration = fullNarration(script);
    const tts =
      provider === 'elevenlabs'
        ? await synthesizeElevenLabs(narration, voice)
        : await synthesize(narration, voice, rate);
    const ranges = segmentTimeRanges(script, tts.words);
    const cues = groupCues(tts.words);
    return NextResponse.json({ ...tts, ranges, cues, srt: cuesToSrt(cues) });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? 'Gagal sintesis suara.' }, { status: 500 });
  }
}
