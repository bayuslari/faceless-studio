export type VisualType = 'stock' | 'ai_video' | 'image' | 'motion_graphic';

export interface Segment {
  narration: string;
  visual: string;
  type: VisualType;
  keywords: string[];
}

export interface VideoScript {
  title: string;
  hook: string;
  segments: Segment[];
  outro: string;
}

/** Satu kata dengan timing dari TTS (detik). */
export interface WordBoundary {
  text: string;
  startSec: number;
  endSec: number;
}

/** Hasil TTS yang dikirim ke client. */
export interface TtsResult {
  audioBase64: string; // mp3
  words: WordBoundary[];
  durationSec: number;
}

/** Klip footage yang sudah dinormalisasi dari Pexels/Pixabay/AI. */
export interface FootageClip {
  id: string;
  source: 'pexels' | 'pixabay' | 'ai';
  kind: 'video' | 'image';
  thumb: string;
  videoUrl: string; // untuk kind 'image', ini URL gambarnya
  width: number;
  height: number;
  durationSec: number;
  author: string;
  pageUrl: string;
}

/** Satu baris caption dengan waktu tampilnya. */
export interface CaptionCue {
  startSec: number;
  endSec: number;
  text: string;
}

/** Preset gerakan Ken Burns. */
export type KenBurns =
  | 'none'
  | 'zoom-in'
  | 'zoom-out'
  | 'pan-left'
  | 'pan-right'
  | 'pan-up'
  | 'pan-down';

/** Keputusan edit per segmen (Edit Decision List). */
export interface EditClip {
  segmentIndex: number;
  startSec: number; // posisi di timeline voiceover
  endSec: number;
  clip: FootageClip | null; // media yang dipilih
  trimStartSec: number; // in-point di dalam source video
  kenBurns: KenBurns;
}

/** Seluruh state proyek yang bisa di-serialize (untuk export Remotion). */
export interface ProjectEDL {
  title: string;
  audioBase64: string;
  durationSec: number;
  clips: EditClip[];
  cues: CaptionCue[];
}

export type ScriptProvider = 'free' | 'claude';
export type VoiceProvider = 'edge' | 'elevenlabs';

/** Provider mana yang tersedia (key-nya terpasang di server). */
export interface AvailableProviders {
  claude: boolean;
  elevenlabs: boolean;
  replicate: boolean;
  pexels: boolean;
  pixabay: boolean;
}
