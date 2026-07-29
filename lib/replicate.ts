const DEFAULT_MODEL = process.env.REPLICATE_IMAGE_MODEL ?? 'prunaai/p-image';

/** Normalisasi output Replicate (string | string[] | {output}) jadi satu URL. */
function pickUrl(out: any): string | null {
  if (!out) return null;
  if (typeof out === 'string') return out;
  if (Array.isArray(out)) return typeof out[0] === 'string' ? out[0] : null;
  if (typeof out.url === 'string') return out.url;
  return null;
}

/**
 * Generate satu gambar dari prompt. Memakai header `Prefer: wait` agar sinkron
 * (menunggu hasil sampai ~60 detik), dengan fallback polling bila masih diproses.
 */
export async function generateImage(prompt: string, model = DEFAULT_MODEL): Promise<string> {
  const token = process.env.REPLICATE_API_TOKEN;
  if (!token) throw new Error('REPLICATE_API_TOKEN belum di-set di .env.local');

  const start = await fetch(`https://api.replicate.com/v1/models/${model}/predictions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Prefer: 'wait',
    },
    body: JSON.stringify({
      input: { prompt, aspect_ratio: '16:9', output_format: 'webp' },
    }),
  });
  if (!start.ok) throw new Error(`Replicate ${start.status}: ${await start.text()}`);

  let pred: any = await start.json();

  // fallback polling kalau belum selesai
  const pollUrl: string | undefined = pred?.urls?.get;
  let tries = 0;
  while (pred?.status && !['succeeded', 'failed', 'canceled'].includes(pred.status) && pollUrl && tries < 40) {
    await new Promise((r) => setTimeout(r, 1500));
    const p = await fetch(pollUrl, { headers: { Authorization: `Bearer ${token}` } });
    pred = await p.json();
    tries++;
  }

  if (pred.status !== 'succeeded') {
    throw new Error(`Generate gambar gagal: ${pred.error ?? pred.status}`);
  }
  const url = pickUrl(pred.output);
  if (!url) throw new Error('Replicate tidak mengembalikan URL gambar.');
  return url;
}
