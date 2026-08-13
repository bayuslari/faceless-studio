import { NextResponse } from 'next/server';
import {
  generateVideo,
  generateVideoPruna,
  generateVideoKling,
  generateVideoSeedance,
  generateVideoVeo,
} from '@/lib/replicate';

export const runtime = 'nodejs';
// Video generation is much slower than images — give it room.
// Capped at 300: Vercel Hobby plan's serverless function limit.
export const maxDuration = 300;

export async function POST(req: Request) {
  try {
    const { prompt, model, prunaDraft } = (await req.json()) as {
      prompt: string;
      model?: string;
      prunaDraft?: boolean;
    };

    if (!prompt?.trim()) {
      return NextResponse.json({ error: 'Empty prompt.' }, { status: 400 });
    }

    let url: string;

    switch (model) {
      case 'pruna':
        url = await generateVideoPruna(prompt, prunaDraft ?? true);
        break;
      case 'kling':
        url = await generateVideoKling(prompt, 'standard');
        break;
      case 'seedance':
        url = await generateVideoSeedance(prompt);
        break;
      case 'veo':
        url = await generateVideoVeo(prompt, 6);
        break;
      default:
        // Fallback to default model if not recognized
        url = await generateVideo(prompt, model);
    }

    return NextResponse.json({ url });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? 'Failed to generate video.' }, { status: 500 });
  }
}
