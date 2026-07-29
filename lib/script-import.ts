import type { Segment, VideoScript, VisualType } from './types.js';

const VISUAL_TYPES: VisualType[] = ['stock', 'ai_video', 'image', 'motion_graphic'];

/** Strip markdown fence / preamble, keep the outermost JSON object. */
function extractJson(raw: string): string | null {
  const s = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a === -1 || b === -1 || b <= a) return null;
  return s.slice(a, b + 1);
}

function asString(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v.trim() : fallback;
}

/**
 * Words that are useless as footage search keywords. Only used on the
 * plain-text fallback path, never on the JSON path.
 */
const STOPWORDS = new Set([
  'that', 'this', 'with', 'from', 'have', 'will', 'would', 'could', 'should',
  'about', 'there', 'their', 'because', 'still', 'like', 'very', 'more',
  'they', 'them', 'these', 'those', 'when', 'while', 'every', 'other',
  'been', 'were', 'into', 'over', 'just', 'only', 'than', 'then',
  // common filler verbs — length>=5 lets them slip past the noun filter
  // otherwise, and they add nothing to a stock search
  'makes', 'made', 'gets', 'getting', 'needs', 'wants', 'really', 'actually',
  'maybe', 'perhaps', 'might', 'seems', 'seemed', 'looks', 'looked', 'feels',
  'felt', 'think', 'thought', 'knows', 'known', 'tells', 'told', 'shows',
  'showed', 'start', 'starts', 'started', 'comes', 'coming', 'going', 'using',
  'takes', 'taking', 'gives', 'giving', 'turns', 'turning', 'becomes', 'began',
  'people', 'things', 'something', 'someone',
]);

/** Rough keyword guess from English narration — crude, but a starting point. */
export function guessKeywords(text: string): string[] {
  const seen = new Set<string>();
  const candidates: string[] = [];
  for (const w of text.toLowerCase().split(/[^a-z0-9]+/)) {
    if (w.length < 5 || STOPWORDS.has(w) || seen.has(w)) continue;
    seen.add(w);
    candidates.push(w);
  }
  // longer words tend to be more specific nouns than short generic ones
  return candidates.sort((a, b) => b.length - a.length).slice(0, 4);
}

function normalizeSegment(raw: any, fallbackIndex: number): Segment | null {
  const narration = asString(raw?.narration);
  if (!narration) return null;
  const type = VISUAL_TYPES.includes(raw?.type) ? (raw.type as VisualType) : 'stock';
  const given = Array.isArray(raw?.keywords)
    ? raw.keywords.map((k: unknown) => asString(k)).filter(Boolean)
    : [];
  // a single word is too generic for a good stock search (e.g. just
  // "tourist") — pad it out with a guess from the narration itself
  let keywords: string[] = given.slice(0, 4);
  if (keywords.length < 2) {
    const seen = new Set(keywords.map((k: string) => k.toLowerCase()));
    for (const guess of guessKeywords(narration)) {
      if (keywords.length >= 3) break;
      if (seen.has(guess.toLowerCase())) continue;
      keywords.push(guess);
    }
  }
  return {
    narration,
    visual: asString(raw?.visual) || `Scene ${fallbackIndex + 1}`,
    type,
    keywords: keywords.length ? keywords : guessKeywords(narration),
  };
}

/** Turn a JSON script (from the Claude app prompt) into a validated VideoScript. */
function fromJson(json: string): VideoScript | null {
  let parsed: any;
  try {
    parsed = JSON.parse(json);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const rawSegments = Array.isArray(parsed.segments) ? parsed.segments : [];
  const segments = rawSegments
    .map((s: any, i: number) => normalizeSegment(s, i))
    .filter((s: Segment | null): s is Segment => s !== null);
  if (!segments.length) return null;
  return {
    title: asString(parsed.title, 'Untitled script'),
    hook: asString(parsed.hook),
    segments,
    outro: asString(parsed.outro),
  };
}

/**
 * Fallback: plain text split by paragraph. First paragraph becomes the hook,
 * last becomes the outro (if there are enough paragraphs), the rest become
 * segments. Keywords are just guesses — you'll still need to re-search
 * footage per segment in the Inspector.
 */
function fromPlainText(raw: string): VideoScript | null {
  let blocks = raw
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);

  // No blank lines: split by sentence instead, then group every 2 sentences.
  if (blocks.length < 3) {
    const sentences = raw
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    blocks = [];
    for (let i = 0; i < sentences.length; i += 2) {
      blocks.push(sentences.slice(i, i + 2).join(' '));
    }
  }
  if (!blocks.length) return null;

  const hook = blocks.length > 2 ? blocks[0] : '';
  const outro = blocks.length > 3 ? blocks[blocks.length - 1] : '';
  const body = blocks.slice(hook ? 1 : 0, outro ? -1 : undefined);
  if (!body.length) return null;

  return {
    title: (blocks[0].slice(0, 60) + (blocks[0].length > 60 ? '…' : '')).trim(),
    hook,
    segments: body.map((narration, i) => ({
      narration,
      visual: `Scene ${i + 1}`,
      type: 'stock' as VisualType,
      keywords: guessKeywords(narration),
    })),
    outro,
  };
}

export interface ParsedScript {
  script: VideoScript;
  /** true if the input wasn't JSON, meaning footage keywords are just guesses. */
  guessed: boolean;
}

/**
 * Accept a pasted script: JSON from the Claude app prompt (the main path),
 * or plain text (the fallback path). Throws if both fail.
 */
export function parseScriptInput(raw: string): ParsedScript {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error('The script is empty.');

  const json = extractJson(trimmed);
  if (json) {
    const script = fromJson(json);
    if (script) return { script, guessed: false };
  }

  const plain = fromPlainText(trimmed);
  if (plain) return { script: plain, guessed: true };

  throw new Error('Could not read the script. Paste JSON from the prompt, or plain script text.');
}
