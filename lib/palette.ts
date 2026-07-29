import type { VisualType } from './types.js';

/** Warna per tipe visual — ini informasi (sumber klip), bukan dekorasi. */
export const TYPE_COLOR: Record<VisualType, string> = {
  stock: '#5B9CFF', // biru: footage stock
  ai_video: '#F5A524', // amber: perlu generate AI (ada biayanya)
  image: '#A78BFA', // violet: gambar diam + pan/zoom
  motion_graphic: '#F471B5', // pink: angka / data
};

export const TYPE_LABEL: Record<VisualType, string> = {
  stock: 'Stock',
  ai_video: 'AI video',
  image: 'Gambar',
  motion_graphic: 'Motion',
};
