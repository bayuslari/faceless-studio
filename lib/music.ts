import type { MusicClip } from './types.js';

/** Only allow licenses that are safe for a monetized YouTube video — CC0 or plain CC-BY, never *-NC (non-commercial). */
function isCommercialSafeCcUrl(url?: string): boolean {
  if (!url) return false;
  return /creativecommons\.org\/(publicdomain\/zero|licenses\/by(?:-sa)?\/)/i.test(url) && !/-nc/i.test(url);
}

function licenseLabel(url: string): string {
  if (/publicdomain\/zero/i.test(url)) return 'CC0';
  const m = url.match(/licenses\/([a-z-]+)/i);
  return m ? `CC ${m[1].toUpperCase()}` : 'CC';
}

async function searchJamendo(query: string, perPage: number): Promise<MusicClip[]> {
  const clientId = process.env.JAMENDO_CLIENT_ID;
  if (!clientId) return [];
  // `search` matches track name + artist + tags (moods like "chill", "calm")
  // — `namesearch` only matches the track title and returns far fewer hits.
  const url = `https://api.jamendo.com/v3.0/tracks/?client_id=${clientId}&format=json&limit=${perPage}&search=${encodeURIComponent(query)}&include=musicinfo&audioformat=mp32`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const data: any = await res.json();
  return (data.results ?? [])
    .filter((t: any) => isCommercialSafeCcUrl(t.license_ccurl))
    .map((t: any): MusicClip => ({
      id: `jamendo-${t.id}`,
      source: 'jamendo',
      title: t.name,
      artist: t.artist_name,
      url: t.audio,
      durationSec: t.duration ?? 0,
      license: licenseLabel(t.license_ccurl),
      licenseUrl: t.license_ccurl,
      pageUrl: t.shareurl ?? t.audio,
    }));
}

async function searchFreesound(query: string, perPage: number): Promise<MusicClip[]> {
  const token = process.env.FREESOUND_API_KEY;
  if (!token) return [];
  // tag:music filters out sound-effect results far more reliably than
  // appending "music" to the free-text query (which just matches filenames)
  const url =
    `https://freesound.org/apiv2/search/text/?query=${encodeURIComponent(query)}` +
    `&token=${token}&page_size=${perPage}&fields=id,name,previews,duration,license,username,url` +
    `&filter=${encodeURIComponent('duration:[15 TO 600] tag:music')}`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const data: any = await res.json();
  return (data.results ?? [])
    .filter((s: any) => isCommercialSafeCcUrl(s.license))
    .map((s: any): MusicClip => ({
      id: `freesound-${s.id}`,
      source: 'freesound',
      title: s.name,
      artist: s.username,
      url: s.previews?.['preview-hq-mp3'] ?? s.previews?.['preview-lq-mp3'],
      durationSec: s.duration ?? 0,
      license: licenseLabel(s.license),
      licenseUrl: s.license,
      pageUrl: s.url,
    }));
}

/** Search Jamendo + Freesound for commercial-safe CC/CC0 background music. */
export async function searchMusic(query: string, perPage = 20): Promise<MusicClip[]> {
  const q = query.trim() || 'ambient background';
  const [jamendo, freesound] = await Promise.all([
    searchJamendo(q, perPage).catch(() => []),
    searchFreesound(q, perPage).catch(() => []),
  ]);
  return [...jamendo, ...freesound].filter((c) => c.url);
}
