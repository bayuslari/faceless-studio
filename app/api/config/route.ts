import { NextResponse } from 'next/server';
import type { AvailableProviders } from '@/lib/types';

export const runtime = 'nodejs';

// Return which providers are available — NEVER return the key values themselves.
export async function GET() {
  const providers: AvailableProviders = {
    claude: !!process.env.ANTHROPIC_API_KEY,
    elevenlabs: !!process.env.ELEVENLABS_API_KEY,
    replicate: !!process.env.REPLICATE_API_TOKEN,
    pexels: !!process.env.PEXELS_API_KEY,
    pixabay: !!process.env.PIXABAY_API_KEY,
    minimaxNative: !!process.env.MINIMAX_API_KEY,
    jamendo: !!process.env.JAMENDO_CLIENT_ID,
    freesound: !!process.env.FREESOUND_API_KEY,
  };
  return NextResponse.json(providers);
}
