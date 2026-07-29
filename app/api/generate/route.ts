import { NextResponse } from 'next/server';
import { generateScript } from '@/lib/openrouter';
import { generateScriptClaude } from '@/lib/anthropic';
import type { ScriptProvider } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const { topic, targetWords, provider } = (await req.json()) as {
      topic: string;
      targetWords?: number;
      provider?: ScriptProvider;
    };
    if (!topic?.trim()) {
      return NextResponse.json({ error: 'Empty topic.' }, { status: 400 });
    }
    const script =
      provider === 'claude'
        ? await generateScriptClaude(topic, targetWords ?? 1500)
        : await generateScript(topic, targetWords ?? 1500);
    return NextResponse.json({ script });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? 'Failed to generate script.' }, { status: 500 });
  }
}
