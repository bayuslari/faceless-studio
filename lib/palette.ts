import type { VisualType } from './types.js';

/** Color per visual type — this is information (clip source), not decoration. */
export const TYPE_COLOR: Record<VisualType, string> = {
  stock: '#5B9CFF', // blue: stock footage
  ai_video: '#F5A524', // amber: needs AI generation (has a cost)
  image: '#A78BFA', // violet: still image + pan/zoom
  motion_graphic: '#F471B5', // pink: numbers / data
};

export const TYPE_LABEL: Record<VisualType, string> = {
  stock: 'Stock',
  ai_video: 'AI video',
  image: 'Image',
  motion_graphic: 'Motion',
};
