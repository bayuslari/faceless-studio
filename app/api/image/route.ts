import { NextResponse } from 'next/server';
import { generateImage } from '@/lib/replicate';

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function POST(req: Request) {
  try {
    const { prompt, model } = (await req.json()) as { prompt: string; model?: string };
    if (!prompt?.trim()) {
      return NextResponse.json({ error: 'Prompt kosong.' }, { status: 400 });
    }
    const url = await generateImage(prompt, model);
    return NextResponse.json({ url });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? 'Gagal generate gambar.' }, { status: 500 });
  }
}
