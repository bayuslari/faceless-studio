import { NextResponse } from 'next/server';
import { searchMusic } from '@/lib/music';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  try {
    const { query } = (await req.json()) as { query: string };
    const clips = await searchMusic(query ?? '');
    return NextResponse.json({ clips });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? 'Failed to search music.' }, { status: 500 });
  }
}
