/**
 * Free, no-key text-to-image via Pollinations.ai — for testing scene pacing
 * without spending on Replicate. Quality is noticeably lower than the paid
 * models, but it needs no credentials and returns a usable image URL
 * directly, so it's a plain URL builder rather than an API call.
 */
export function generateFreeImage(prompt: string): string {
  const seed = Math.floor(Math.random() * 1_000_000);
  return `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=1280&height=720&seed=${seed}&nologo=true`;
}
