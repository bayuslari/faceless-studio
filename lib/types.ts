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

/** One word with its TTS timing (seconds). */
export interface WordBoundary {
  text: string;
  startSec: number;
  endSec: number;
}

/** TTS result sent to the client. */
export interface TtsResult {
  audioBase64: string;
  /** Audio MIME type — Edge/ElevenLabs/Minimax are mp3, uploads can be wav/m4a/etc. */
  mimeType: string;
  words: WordBoundary[];
  durationSec: number;
}

/** Footage clip normalized from Pexels/Pixabay/AI. */
export interface FootageClip {
  id: string;
  source: 'pexels' | 'pixabay' | 'ai';
  kind: 'video' | 'image';
  thumb: string;
  videoUrl: string; // for kind 'image', this is the image URL
  width: number;
  height: number;
  durationSec: number;
  author: string;
  pageUrl: string;
}

/** AI-generated YouTube title/description/tags for a finished script. */
export interface SeoMetadata {
  titles: string[];
  description: string;
  tags: string[];
}

/** Title-text overlay drawn on top of a thumbnail background image. */
export interface ThumbnailOverlay {
  text: string;
  vAlign: 'top' | 'middle' | 'bottom';
  hAlign: 'left' | 'center' | 'right';
  fontSize: number;
  color: string;
  strokeColor: string;
}

/** A thumbnail background image (AI-generated or user-uploaded) plus its text overlay. */
export interface ThumbnailState {
  /** Remote URL (AI-generated) or a data: URL (uploaded file) — either way same-origin-safe for canvas export via the fetch proxy. */
  imageUrl: string;
  overlay: ThumbnailOverlay;
}

/** Free/CC-licensed background music track (Jamendo or Freesound). */
export interface MusicClip {
  id: string;
  source: 'jamendo' | 'freesound';
  title: string;
  artist: string;
  url: string;
  durationSec: number;
  /** Short license label, e.g. "CC BY 4.0" or "CC0" — commercial-safe only, pre-filtered server-side. */
  license: string;
  licenseUrl: string;
  pageUrl: string;
}



/** One caption line with its on-screen time range. */
export interface CaptionCue {
  startSec: number;
  endSec: number;
  text: string;
}

/** Ken Burns motion preset. */
export type KenBurns =
  | 'none'
  | 'zoom-in'
  | 'zoom-out'
  | 'pan-left'
  | 'pan-right'
  | 'pan-up'
  | 'pan-down';

/** Edit decision for one segment (Edit Decision List). */
export interface EditClip {
  segmentIndex: number;
  startSec: number; // position on the voiceover timeline
  endSec: number;
  clip: FootageClip | null; // chosen media
  trimStartSec: number; // in-point inside the source video
  kenBurns: KenBurns;
  // Multi-model video generation overrides
  aiModel?: string; // 'pruna' | 'kling' | 'seedance' | 'veo'
  prunaDraft?: boolean; // only valid if aiModel === 'pruna'
}

/** Whole serializable project state (for Remotion export). */
export interface ProjectEDL {
  title: string;
  audioBase64: string;
  mimeType: string;
  durationSec: number;
  clips: EditClip[];
  cues: CaptionCue[];
  music: MusicClip | null;
  musicVolume: number;
  /** Seconds into the track to start from (skip an intro), then loop from there. */
  musicStartSec: number;
}

export type ScriptProvider = 'free' | 'claude';

/**
 * `upload` isn't a synthesizer: the user brings their own audio file and its
 * timing comes from forced alignment. See `lib/align.ts`.
 */
export type VoiceProvider = 'edge' | 'elevenlabs' | 'minimax' | 'upload';

/**
 * ElevenLabs model. Flash = 0.5 credit/character (~$0.05 per 1,000 characters);
 * v3 and multilingual v2 = 1 credit/character (~$0.10). All three support
 * the `with-timestamps` endpoint we rely on.
 */
export type VoiceModel = 'eleven_flash_v2_5' | 'eleven_multilingual_v2' | 'eleven_v3';

/** Which providers are available (their key is set on the server). */
export interface AvailableProviders {
  claude: boolean;
  elevenlabs: boolean;
  replicate: boolean;
  pexels: boolean;
  pixabay: boolean;
  /** MiniMax's own API — real word-level timestamps, no ElevenLabs needed for Minimax. */
  minimaxNative: boolean;
  jamendo: boolean;
  freesound: boolean;
}
