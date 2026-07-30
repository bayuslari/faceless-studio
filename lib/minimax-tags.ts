/**
 * MiniMax's `text` input accepts inline markup that other TTS engines (Edge,
 * ElevenLabs) and forced alignment don't understand: pause markers like
 * `<#0.5#>` and human-sound tags like `(breath)`. This strips both so the
 * same narration string is safe to use for captions, alignment transcripts,
 * or a non-MiniMax voice provider.
 */

// Whitelisted so ordinary parenthetical narration ("(and that's the twist)")
// is never mistaken for a tag. Per the MiniMax README's "human-like sounds"
// list, plus a few reasonable variants.
const SOUND_TAGS = [
  'laughs', 'chuckle', 'sighs', 'coughs', 'gasps', 'humming', 'whistles',
  'crying', 'breath', 'pant', 'sneezes', 'clears throat', 'sniffs',
  'inhale', 'exhale', 'moans', 'groans', 'yawns', 'screams', 'gulps',
];
const SOUND_TAG_RE = new RegExp(`\\((?:${SOUND_TAGS.join('|')})\\)`, 'gi');
const PAUSE_RE = /<#\s*[\d.]+\s*#>/g;

export function stripMinimaxTags(text: string): string {
  return text
    .replace(SOUND_TAG_RE, ' ')
    .replace(PAUSE_RE, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}
