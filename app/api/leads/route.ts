import { NextResponse } from 'next/server';
import { generateLeads } from '@/lib/openrouter';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const { niche } = (await req.json()) as { niche: string };

    if (!niche?.trim()) {
      return NextResponse.json({ error: 'Empty niche.' }, { status: 400 });
    }

    const leads = await generateLeads(niche.trim());

    return NextResponse.json({ leads });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message ?? 'Failed to generate leads.' },
      { status: 500 },
    );
  }
}
