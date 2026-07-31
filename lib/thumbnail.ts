import type { ThumbnailOverlay } from './types';

export const THUMB_W = 1280;
export const THUMB_H = 720;
const PADDING = 48;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load thumbnail image.'));
    img.src = src;
  });
}

/** Same-origin-safe source for canvas drawing — data: URLs are already safe, remote URLs go through our proxy. */
export function canvasSafeSrc(imageUrl: string): string {
  return imageUrl.startsWith('data:') ? imageUrl : `/api/thumbnail-fetch?url=${encodeURIComponent(imageUrl)}`;
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Draws the background image (cover-fit) + word-wrapped stroked title text, returns a PNG data URL. */
export async function compositeThumbnail(imageUrl: string, overlay: ThumbnailOverlay): Promise<string> {
  const img = await loadImage(canvasSafeSrc(imageUrl));

  const canvas = document.createElement('canvas');
  canvas.width = THUMB_W;
  canvas.height = THUMB_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas not supported.');

  // cover-fit
  const scale = Math.max(THUMB_W / img.width, THUMB_H / img.height);
  const w = img.width * scale;
  const h = img.height * scale;
  ctx.drawImage(img, (THUMB_W - w) / 2, (THUMB_H - h) / 2, w, h);

  if (overlay.text.trim()) {
    const fontSize = overlay.fontSize;
    ctx.font = `800 ${fontSize}px system-ui, sans-serif`;
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;

    const maxWidth = THUMB_W - PADDING * 2;
    const lines = wrapLines(ctx, overlay.text.toUpperCase(), maxWidth);
    const lineHeight = fontSize * 1.15;
    const blockHeight = lines.length * lineHeight;

    const x =
      overlay.hAlign === 'left' ? PADDING : overlay.hAlign === 'right' ? THUMB_W - PADDING : THUMB_W / 2;
    ctx.textAlign = overlay.hAlign;

    let y =
      overlay.vAlign === 'top'
        ? PADDING + fontSize
        : overlay.vAlign === 'bottom'
          ? THUMB_H - PADDING - blockHeight + fontSize
          : (THUMB_H - blockHeight) / 2 + fontSize;

    for (const line of lines) {
      ctx.strokeStyle = overlay.strokeColor;
      ctx.lineWidth = fontSize * 0.12;
      ctx.strokeText(line, x, y);
      ctx.fillStyle = overlay.color;
      ctx.fillText(line, x, y);
      y += lineHeight;
    }
  }

  return canvas.toDataURL('image/png');
}

export function defaultOverlay(text: string): ThumbnailOverlay {
  return { text, vAlign: 'bottom', hAlign: 'left', fontSize: 72, color: '#ffffff', strokeColor: '#000000' };
}
