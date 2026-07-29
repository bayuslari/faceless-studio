import { NextResponse } from 'next/server';
import { generateVideo } from '@/lib/replicate';

export const runtime = 'nodejs';
// Video generation is much slower than images — give it room.
export const maxDuration = 600;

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
