const DEFAULT_IMAGE_MODEL = process.env.REPLICATE_IMAGE_MODEL ?? 'prunaai/p-image';
const DEFAULT_VIDEO_MODEL = process.env.REPLICATE_VIDEO_MODEL ?? 'wan-video/wan-2.2-t2v-fast';

/** Normalize a Replicate output (string | string[] | {url}) into one URL. */
function pickUrl(out: any): string | null {
  if (!out) return null;
  if (typeof out === 'string') return out;
  if (Array.isArray(out)) return typeof out[0] === 'string' ? out[0] : null;
  if (typeof out.url === 'string') return out.url;
  return null;
}

interface RunOptions {
  /** Extra poll attempts after the `Prefer: wait` window expires. */
  pollTries?: number;
  pollIntervalMs?: number;
}

/**
 * Create a prediction, retrying on 429. Replicate throttles new/low-credit
 * accounts hard (as little as 1 request burst, 6/min) — a multi-chunk job
 * (e.g. Minimax TTS on a long script) can trip this on its 2nd or 3rd call
 * even though each individual call is well-formed. Retrying with the
 * `retry_after` the API reports avoids failing (and wasting whatever earlier
 * chunks already succeeded and got billed) on a purely transient throttle.
 */
async function createPrediction(model: string, input: Record<string, unknown>, token: string): Promise<any> {
  const maxAttempts = 5;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const res = await fetch(`https://api.replicate.com/v1/models/${model}/predictions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Prefer: 'wait',
      },
      body: JSON.stringify({ input }),
    });
    if (res.status === 429 && attempt < maxAttempts) {
      const body = await res.text();
      let retryAfter = 3;
      try {
        retryAfter = Number(JSON.parse(body)?.retry_after) || 3;
      } catch {
        /* use the default backoff */
      }
      await new Promise((r) => setTimeout(r, (retryAfter + 1) * 1000));
      continue;
    }
    if (!res.ok) throw new Error(`Replicate ${res.status}: ${await res.text()}`);
    return res.json();
  }
  throw new Error('Replicate: still throttled after repeated retries.');
}

/**
 * Run one Replicate prediction to completion. Uses `Prefer: wait` so short
 * jobs (images, TTS) resolve synchronously, falling back to polling for
 * longer jobs (video) that don't finish inside that window.
 */
export async function runPrediction(
  model: string,
  input: Record<string, unknown>,
  { pollTries = 40, pollIntervalMs = 1500 }: RunOptions = {},
): Promise<any> {
  const token = process.env.REPLICATE_API_TOKEN;
  if (!token) throw new Error('REPLICATE_API_TOKEN is not set in .env.local');

  let pred: any = await createPrediction(model, input, token);

  const pollUrl: string | undefined = pred?.urls?.get;
  let tries = 0;
  while (
    pred?.status &&
    !['succeeded', 'failed', 'canceled'].includes(pred.status) &&
    pollUrl &&
    tries < pollTries
  ) {
    await new Promise((r) => setTimeout(r, pollIntervalMs));
    const p = await fetch(pollUrl, { headers: { Authorization: `Bearer ${token}` } });
    pred = await p.json();
    tries++;
  }

  if (pred.status !== 'succeeded') {
    throw new Error(`Replicate prediction failed: ${pred.error ?? pred.status}`);
  }
  return pred.output;
}

/**
 * Generate one image from a prompt. Waits up to ~60s synchronously, with a
 * polling fallback while it's still processing.
 */
export async function generateImage(prompt: string, model = DEFAULT_IMAGE_MODEL): Promise<string> {
  const output = await runPrediction(model, {
    prompt,
    aspect_ratio: '16:9',
    output_format: 'webp',
  });
  const url = pickUrl(output);
  if (!url) throw new Error('Replicate did not return an image URL.');
  return url;
}

/**
 * Generate one short video clip from a prompt. Video generation is much
 * slower than images, so this polls for up to ~10 minutes.
 */
export async function generateVideo(prompt: string, model = DEFAULT_VIDEO_MODEL): Promise<string> {
  const output = await runPrediction(
    model,
    { prompt },
    { pollTries: 240, pollIntervalMs: 2500 },
  );
  const url = pickUrl(output);
  if (!url) throw new Error('Replicate did not return a video URL.');
  return url;
}

/**
 * Generate video using Pruna (prunaai/p-video).
 * Supports draft mode (4x faster/cheaper) for filler clips.
 *
 * @param prompt - Video description prompt
 * @param draft - true = draft mode (faster, lower quality), false = standard
 * @returns Video URL
 */
export async function generateVideoPruna(prompt: string, draft: boolean): Promise<string> {
  const output = await runPrediction(
    'prunaai/p-video',
    {
      prompt,
      image: null, // no image input for motion only
      draft,
      resolution: '720p',
      fps: 24,
      duration: 6,
    },
    { pollTries: 240, pollIntervalMs: 2500 },
  );
  const url = pickUrl(output);
  if (!url) throw new Error('Replicate did not return a video URL.');
  return url;
}

/**
 * Generate video using Kling (kwaivgi/kling-v3-video).
 * IMPORTANT: Audio defaults ON and roughly triples cost — always pass sound: 'off'.
 *
 * @param prompt - Video description prompt
 * @param mode - 'standard' (720p), 'pro' (1080p+), '4k' (4K)
 * @returns Video URL
 */
export async function generateVideoKling(
  prompt: string,
  mode: 'standard' | 'pro' | '4k' = 'standard',
): Promise<string> {
  const output = await runPrediction(
    'kwaivgi/kling-v3-video',
    {
      prompt,
      start_image: null,
      duration: 6, // int, 3-15 seconds
      mode,
      sound: 'off', // CRITICAL: suppress audio to reduce cost
    },
    { pollTries: 240, pollIntervalMs: 2500 },
  );
  const url = pickUrl(output);
  if (!url) throw new Error('Replicate did not return a video URL.');
  return url;
}

/**
 * Generate video using Seedance (bytedance/seedance-2.0).
 * High quality with good prompt adherence. Premium pricing.
 *
 * @param prompt - Video description prompt
 * @returns Video URL
 */
export async function generateVideoSeedance(prompt: string): Promise<string> {
  const output = await runPrediction(
    'bytedance/seedance-2.0',
    {
      prompt,
      image: null,
      duration: 6,
      resolution: '720p',
      aspect_ratio: '16:9',
      generate_audio: false,
    },
    { pollTries: 240, pollIntervalMs: 2500 },
  );
  const url = pickUrl(output);
  if (!url) throw new Error('Replicate did not return a video URL.');
  return url;
}

/**
 * Generate video using Veo (google/veo-3.1-lite).
 * Best quality among available models, official pricing.
 * IMPORTANT: duration must snap to one of: 4, 6, or 8 seconds.
 *
 * @param prompt - Video description prompt
 * @param duration - 4, 6, or 8 seconds (snaps to nearest if provided)
 * @returns Video URL
 */
export async function generateVideoVeo(
  prompt: string,
  duration: 4 | 6 | 8 = 6,
): Promise<string> {
  // Validate duration is one of the allowed values
  if (![4, 6, 8].includes(duration)) {
    duration = 6; // default to 6 if invalid
  }

  const output = await runPrediction(
    'google/veo-3.1-lite',
    {
      prompt,
      image: null,
      duration,
      resolution: '720p',
    },
    { pollTries: 240, pollIntervalMs: 2500 },
  );
  const url = pickUrl(output);
  if (!url) throw new Error('Replicate did not return a video URL.');
  return url;
}
