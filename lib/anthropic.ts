import type { VideoScript } from './types.js';

const MODEL = process.env.ANTHROPIC_MODEL ?? 'claude-haiku-4-5';

const SYSTEM = `You write scripts for a faceless "you need to know this" YouTube channel, in English.
Style: conversational, warm, a strong hook in the first 5 seconds, no stale opening lines, no clichés.
Reply with ONLY a valid JSON object (no other text, no markdown fence) shaped like:
{"title":string,"hook":string,"segments":[{"narration":string,"visual":string,"type":"stock"|"ai_video"|"image"|"motion_graphic","keywords":string[]}],"outro":string}
Segments must be SHORT: each one is about 20-25 words (roughly 8-10 seconds read aloud), 1 sentence, one single visual beat. A 1,500-word script should end up with 60-70 segments, not 10-16 — cutting to a new visual often is what makes the pacing feel fast. Never merge two different visual ideas into one segment.
"type" rules: "stock" = generic visual available in free footage (use as much as possible); "ai_video" = imaginative visual impossible to find in stock (max 6); "image" = still image for a pan-zoom; "motion_graphic" = numbers/statistics.
"keywords": exactly 3-4 English keywords for stock search, each a specific concrete noun/adjective (e.g. ["tourist","pyramid","looking up","dawn light"]), never a single vague word like ["tourist"] alone.`;

function extractJson(raw: string): string {
  let s = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a !== -1 && b !== -1) s = s.slice(a, b + 1);
  return s;
}

export async function generateScriptClaude(topic: string, targetWords = 1500): Promise<VideoScript> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY is not set in .env.local');

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: MODEL,
      // ~40-60 short segments produces much more JSON than the old 10-16
      // segment format did — 4096 was truncating output, cutting the script short.
      max_tokens: 8192,
      system: SYSTEM,
      messages: [
        {
          role: 'user',
          content: `Topic: "${topic}".
Write a full script of about ${targetWords} words total (hook + all narration + outro).
Break it into many short segments (~20-25 words / one sentence each, see system rules above) — that's roughly ${Math.round(targetWords / 22)} segments for this length.
The outro must ask viewers to subscribe and prompt a comment.`,
        },
        // priming so the output starts as JSON straight away
        { role: 'assistant', content: '{' },
      ],
    }),
  });

  if (!res.ok) throw new Error(`Anthropic ${res.status}: ${await res.text()}`);
  const data: any = await res.json();
  const text: string = data?.content?.map((b: any) => b.text ?? '').join('') ?? '';
  // we primed with '{', so add it back in front
  const json = extractJson(text.trim().startsWith('{') ? text : `{${text}`);
  return JSON.parse(json) as VideoScript;
}
