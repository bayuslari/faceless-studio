import { NextResponse } from 'next/server';
import { generateThumbnailPrompt } from '@/lib/anthropic';
import type { VideoScript } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const { script } = (await req.json()) as { script: VideoScript };
    if (!script?.title) {
      return NextResponse.json({ error: 'Missing script.' }, { status: 400 });
    }
    const prompt = await generateThumbnailPrompt(script);
    return NextResponse.json({ prompt });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? 'Failed to generate thumbnail prompt.' }, { status: 500 });
  }
}
