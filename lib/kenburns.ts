import type { KenBurns } from './types.js';

const clamp = (n: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));

export interface Transform {
  scale: number;
  x: number; // percent
  y: number; // percent
}

/**
 * Compute the Ken Burns transform at progress 0..1 (start..end of segment).
 * While panning, scale is held above 1 so the media's edge is never visible.
 */
export function kenBurns(preset: KenBurns, progress: number): Transform {
  const p = clamp(progress);
  const PAN = 5; // percent shift
  switch (preset) {
    case 'zoom-in':
      return { scale: 1.06 + 0.12 * p, x: 0, y: 0 };
    case 'zoom-out':
      return { scale: 1.18 - 0.12 * p, x: 0, y: 0 };
    case 'pan-left':
      return { scale: 1.14, x: PAN - 2 * PAN * p, y: 0 };
    case 'pan-right':
      return { scale: 1.14, x: -PAN + 2 * PAN * p, y: 0 };
    case 'pan-up':
      return { scale: 1.14, x: 0, y: PAN - 2 * PAN * p };
    case 'pan-down':
      return { scale: 1.14, x: 0, y: -PAN + 2 * PAN * p };
    case 'none':
    default:
      return { scale: 1, x: 0, y: 0 };
  }
}

export function toCss(t: Transform): string {
  return `scale(${t.scale.toFixed(4)}) translate(${t.x.toFixed(3)}%, ${t.y.toFixed(3)}%)`;
}

export const KEN_BURNS_PRESETS: KenBurns[] = [
  'zoom-in',
  'zoom-out',
  'pan-left',
  'pan-right',
  'pan-up',
  'pan-down',
  'none',
];

/** Default motion based on visual type. */
export function defaultKenBurns(type: string): KenBurns {
  if (type === 'image' || type === 'motion_graphic') return 'zoom-in';
  return 'zoom-in';
}
