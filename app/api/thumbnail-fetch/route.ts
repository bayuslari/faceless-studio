import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 30;

// Proxies a remote thumbnail image through our own origin so the browser can
// draw it onto a <canvas> (text overlay compositing) without CORS-tainting —
// Replicate/Pollinations-hosted images don't send permissive CORS headers.
export async function GET(req: Request) {
  const target = new URL(req.url).searchParams.get('url');
  if (!target) return NextResponse.json({ error: 'Missing url.' }, { status: 400 });

  let parsed: URL;
  try {
    parsed = new URL(target);
  } catch {
    return NextResponse.json({ error: 'Invalid url.' }, { status: 400 });
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return NextResponse.json({ error: 'Only http(s) URLs are allowed.' }, { status: 400 });
  }

  const res = await fetch(parsed.toString());
  if (!res.ok || !res.body) {
    return NextResponse.json({ error: `Fetch failed (${res.status}).` }, { status: 502 });
  }
  return new NextResponse(res.body, {
    headers: { 'Content-Type': res.headers.get('content-type') ?? 'image/webp' },
  });
}
