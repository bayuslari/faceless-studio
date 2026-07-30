import { NextResponse } from 'next/server';
import { generateVideo } from '@/lib/replicate';

export const runtime = 'nodejs';
// Video generation is much slower than images — give it room.
// Capped at 300: Vercel Hobby plan's serverless function limit.
export const maxDuration = 300;

export async function POST(req: Request) {
  try {
    const { prompt, model } = (await req.json()) as { prompt: string; model?: string };
    if (!prompt?.trim()) {
      return NextResponse.json({ error: 'Empty prompt.' }, { status: 400 });
    }
    const url = await generateVideo(prompt, model);
    return NextResponse.json({ url });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? 'Failed to generate video.' }, { status: 500 });
  }
}
