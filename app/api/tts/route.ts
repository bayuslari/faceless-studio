import { NextResponse } from 'next/server';
import { synthesize } from '@/lib/tts';
import { synthesizeElevenLabs } from '@/lib/elevenlabs';
import { synthesizeMinimax } from '@/lib/minimax-tts';
import { fullNarration } from '@/lib/openrouter';
import { fullTimeRanges, groupCues, cuesToSrt, reattachPunctuation } from '@/lib/timing';
import { stripMinimaxTags } from '@/lib/minimax-tags';
import type { VideoScript, VoiceModel, VoiceProvider } from '@/lib/types';

export const runtime = 'nodejs';
// Minimax splits long scripts into several synthesis calls, then runs
// alignment once — can take a while on serverless hosts. Bump if you see
// timeouts on long scripts with the Minimax provider.
export const maxDuration = 300;

export async function POST(req: Request) {
  try {
    const { script, voice, rate, provider, model } = (await req.json()) as {
      script: VideoScript;
      voice?: string;
      rate?: string;
      provider?: VoiceProvider;
      model?: VoiceModel;
    };
    if (!script?.segments) {
      return NextResponse.json({ error: 'Invalid script.' }, { status: 400 });
    }
    const narration = fullNarration(script);
    let tts;
    if (provider === 'elevenlabs') tts = await synthesizeElevenLabs(narration, voice, model);
    else if (provider === 'minimax') tts = await synthesizeMinimax(narration, voice);
    else tts = await synthesize(narration, voice, rate);

    // MiniMax narration may contain <#0.5#> pause markers / (breath) sound
    // tags — real audio, but not real words, so the word-count-based hook/
    // segment/outro boundaries and the caption transcript need the clean text.
    const cleanNarration = provider === 'minimax' ? stripMinimaxTags(narration) : narration;
    const cleanScript: VideoScript =
      provider === 'minimax'
        ? {
            ...script,
            hook: stripMinimaxTags(script.hook),
            segments: script.segments.map((s) => ({ ...s, narration: stripMinimaxTags(s.narration) })),
            outro: stripMinimaxTags(script.outro),
          }
        : script;

    const words = reattachPunctuation(tts.words, cleanNarration);
    const ranges = fullTimeRanges(cleanScript, words);
    const cues = groupCues(words, 7, 3, ranges.map((r) => r.startSec));
    return NextResponse.json({ ...tts, words, ranges, cues, srt: cuesToSrt(cues) });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? 'Failed to synthesize voiceover.' }, { status: 500 });
  }
}
