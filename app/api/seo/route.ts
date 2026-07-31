import { NextResponse } from 'next/server';
import { generateSeoMetadata } from '@/lib/anthropic';
import type { VideoScript } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const { script } = (await req.json()) as { script: VideoScript };
    if (!script?.title) {
      return NextResponse.json({ error: 'Missing script.' }, { status: 400 });
    }
    const seo = await generateSeoMetadata(script);
    return NextResponse.json({ seo });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? 'Failed to generate SEO metadata.' }, { status: 500 });
  }
}
