import { NextResponse } from 'next/server';
import { searchFootage } from '@/lib/footage';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  try {
    const { keywords, perPage } = (await req.json()) as { keywords: string[]; perPage?: number };
    const clips = await searchFootage(keywords ?? [], perPage ?? 8);
    return NextResponse.json({ clips });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? 'Failed to search footage.' }, { status: 500 });
  }
}
