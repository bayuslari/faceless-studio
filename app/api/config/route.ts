import { NextResponse } from 'next/server';
import type { AvailableProviders } from '@/lib/types';

export const runtime = 'nodejs';

// Kembalikan provider mana yang tersedia — TIDAK pernah mengembalikan nilai key.
export async function GET() {
  const providers: AvailableProviders = {
    claude: !!process.env.ANTHROPIC_API_KEY,
    elevenlabs: !!process.env.ELEVENLABS_API_KEY,
    replicate: !!process.env.REPLICATE_API_TOKEN,
    pexels: !!process.env.PEXELS_API_KEY,
    pixabay: !!process.env.PIXABAY_API_KEY,
  };
  return NextResponse.json(providers);
}
