import type { FootageClip } from './types.js';

/** Pick the Pexels video file whose width is closest to ~1280 (enough for a 1080p timeline). */
function pickPexelsFile(files: any[]): any | null {
  if (!files?.length) return null;
  const sorted = [...files].sort(
    (a, b) => Math.abs((a.width ?? 0) - 1280) - Math.abs((b.width ?? 0) - 1280),
  );
  return sorted[0] ?? null;
}

async function searchPexels(query: string, perPage: number): Promise<FootageClip[]> {
  const key = process.env.PEXELS_API_KEY;
  if (!key) return [];
  const url = `https://api.pexels.com/videos/search?query=${encodeURIComponent(query)}&per_page=${perPage}&orientation=landscape`;
  const res = await fetch(url, { headers: { Authorization: key } });
  if (!res.ok) return [];
  const data: any = await res.json();
  return (data.videos ?? [])
    .map((v: any): FootageClip | null => {
      const file = pickPexelsFile(v.video_files);
      if (!file) return null;
      return {
        id: `pexels-${v.id}`,
        source: 'pexels',
        kind: 'video',
        thumb: v.image,
        videoUrl: file.link,
        width: file.width ?? v.width,
        height: file.height ?? v.height,
        durationSec: v.duration ?? 0,
        author: v.user?.name ?? 'Pexels',
        pageUrl: v.url,
      };
    })
    .filter(Boolean) as FootageClip[];
}

async function searchPixabay(query: string, perPage: number): Promise<FootageClip[]> {
  const key = process.env.PIXABAY_API_KEY;
  if (!key) return [];
  const url = `https://pixabay.com/api/videos/?key=${key}&q=${encodeURIComponent(query)}&per_page=${Math.max(3, perPage)}`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const data: any = await res.json();
  return (data.hits ?? []).map((h: any): FootageClip => {
    const v = h.videos?.medium ?? h.videos?.small ?? h.videos?.large ?? {};
    return {
      id: `pixabay-${h.id}`,
      source: 'pixabay',
      kind: 'video',
      thumb: `https://i.vimeocdn.com/video/${h.picture_id}_295x166.jpg`,
      videoUrl: v.url,
      width: v.width ?? 1280,
      height: v.height ?? 720,
      durationSec: h.duration ?? 0,
      author: h.user ?? 'Pixabay',
      pageUrl: h.pageURL,
    };
  });
}

/** Search both sources and merge results (Pexels first — usually cleaner quality). */
export async function searchFootage(keywords: string[], perPage = 8): Promise<FootageClip[]> {
  const query = keywords.join(' ').trim() || 'abstract background';
  const [pexels, pixabay] = await Promise.all([
    searchPexels(query, perPage).catch(() => []),
    searchPixabay(query, perPage).catch(() => []),
  ]);
  return [...pexels, ...pixabay];
}
