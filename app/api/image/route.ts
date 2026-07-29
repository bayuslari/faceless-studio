import { NextResponse } from 'next/server';
import { generateImage } from '@/lib/replicate';
import { generateFreeImage } from '@/lib/pollinations';

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function POST(req: Request) {
  try {
    const { prompt, model, provider } = (await req.json()) as {
      prompt: string;
      model?: string;
      provider?: 'free' | 'paid';
    };
    if (!prompt?.trim()) {
      return NextResponse.json({ error: 'Empty prompt.' }, { status: 400 });
    }
    const url = provider === 'free' ? generateFreeImage(prompt) : await generateImage(prompt, model);
    return NextResponse.json({ url });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? 'Failed to generate image.' }, { status: 500 });
  }
}
