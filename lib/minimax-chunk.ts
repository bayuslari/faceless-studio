// Minimax caps a single request well under 10,000 characters in practice;
// stay conservative so long scripts split cleanly regardless of provider.
const MAX_CHARS_PER_CALL = 4_500;

/**
 * Greedily pack narration blocks (hook, each segment, outro) into groups that
 * stay under Minimax's per-request character cap, without splitting a block
 * mid-sentence. If a single block is somehow still too long, it's split on
 * sentence boundaries as a last resort.
 *
 * A script this fast-cut can be 60-70 short blocks packed into one call —
 * joining them with a bare space made MiniMax read them as one unbroken
 * run-on sentence with no room to breathe, which read as "robotic". A tiny
 * pause marker between blocks (each one a distinct hook/segment/outro beat)
 * restores natural sentence-to-sentence pacing.
 */
export function chunkBlocks(blocks: string[], maxChars = MAX_CHARS_PER_CALL): string[] {
  const pieces: string[] = [];
  for (const block of blocks) {
    if (block.length <= maxChars) {
      pieces.push(block);
      continue;
    }
    let rest = block;
    while (rest.length > maxChars) {
      const cut = rest.lastIndexOf('. ', maxChars);
      const at = cut > maxChars * 0.5 ? cut + 1 : maxChars;
      pieces.push(rest.slice(0, at).trim());
      rest = rest.slice(at).trim();
    }
    if (rest) pieces.push(rest);
  }

  const chunks: string[] = [];
  let current = '';
  for (const piece of pieces) {
    const next = current ? `${current} <#0.25#> ${piece}` : piece;
    if (next.length > maxChars && current) {
      chunks.push(current);
      current = piece;
    } else {
      current = next;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}
