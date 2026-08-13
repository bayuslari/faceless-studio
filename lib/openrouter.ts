import type { VideoScript } from './types.js';

const MODEL = process.env.OPENROUTER_MODEL ?? 'openai/gpt-oss-20b:free';
const FALLBACK = 'openrouter/free';

const SYSTEM = `You write scripts for a faceless "you need to know this" YouTube channel, in English.
Style: conversational, warm, a strong hook in the first 5 seconds, no stale opening lines.

Reply with ONLY a valid JSON object (no other text, no markdown fence):
{
  "title": string,
  "hook": string,
  "segments": [
    { "narration": string, "visual": string, "type": "stock"|"ai_video"|"image"|"motion_graphic", "keywords": string[] }
  ],
  "outro": string
}

Segments must be SHORT: each one is about 20-25 words (roughly 8-10 seconds read aloud), 1 sentence, one single visual beat. A 1,500-word script should end up with 60-70 segments, not 10-16. Never merge two different visual ideas into one segment.

"type" rules (to keep production cost down):
- "stock": generic visual, easy to find in free footage. USE AS MUCH AS POSSIBLE.
- "ai_video": ONLY specific/imaginative visuals impossible to get from stock. Max 6.
- "image": a still photo/illustration for a pan-zoom effect.
- "motion_graphic": for numbers, statistics, or data comparisons.
"keywords": exactly 3-4 English keywords for stock search, each a specific concrete noun/adjective, e.g. ["deep ocean","bioluminescence","diver","dark water"]. Never a single vague word.`;

function extractJson(raw: string): string {
  let s = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  const first = s.indexOf('{');
  const last = s.lastIndexOf('}');
  if (first !== -1 && last !== -1) s = s.slice(first, last + 1);
  return s;
}

export async function generateScript(topic: string, targetWords = 1500): Promise<VideoScript> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error('OPENROUTER_API_KEY is not set in .env.local');

  const prompt = `Topic: "${topic}".
Write a full script of about ${targetWords} words total (hook + all narration + outro).
Break it into many short segments (~20-25 words / one sentence each, see system rules above) — that's roughly ${Math.round(targetWords / 22)} segments for this length.
The outro must ask viewers to subscribe and prompt a comment.`;

  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'X-Title': 'faceless-studio',
    },
    body: JSON.stringify({
      model: MODEL,
      models: [MODEL, FALLBACK],
      messages: [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: prompt },
      ],
      response_format: { type: 'json_object' },
      temperature: 0.9,
      // ~40-60 short segments needs more room than a free model's default cap
      max_tokens: 6000,
    }),
  });

  if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${await res.text()}`);
  const data: any = await res.json();
  const content: string = data?.choices?.[0]?.message?.content ?? '';
  if (!content) throw new Error('OpenRouter: empty response (check the model slug / rate limit)');
  return JSON.parse(extractJson(content)) as VideoScript;
}

const LEADS_SYSTEM = `You are a topic strategist for a faceless "you need to know this" YouTube channel, in English.
Given a niche, generate 10 distinct video topic leads.

Reply with ONLY a valid JSON object (no other text, no markdown fence):
{
  "leads": [
    { "title": string, "hook": string }
  ]
}

Rules:
- Exactly 10 leads.
- "title": 1-2 sentences, 5-10 words, phrased as a video topic (not a question header, not clickbait).
- "hook": one concrete, specific fact, number, name, or date that anchors the video — never a generic phrase like "learn why" or "discover how".
- No two leads may cover the same sub-territory within the niche — each must open a clearly different angle.
- No clickbait: no exclamation marks, no question marks, no hyperbole ("insane", "shocking", "you won't believe").
- Each topic must fit a 3-5 minute video (a single focused idea, not a broad survey).`;

export async function generateLeads(
  niche: string,
): Promise<Array<{ title: string; hook: string }>> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error('OPENROUTER_API_KEY is not set in .env.local');

  const prompt = `Niche: "${niche}".
Generate 10 distinct video topic leads for this niche, following the system rules above.`;

  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'X-Title': 'faceless-studio',
    },
    body: JSON.stringify({
      model: MODEL,
      models: [MODEL, FALLBACK],
      messages: [
        { role: 'system', content: LEADS_SYSTEM },
        { role: 'user', content: prompt },
      ],
      response_format: { type: 'json_object' },
      temperature: 0.7,
      max_tokens: 1500,
    }),
  });

  if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${await res.text()}`);
  const data: any = await res.json();
  const content: string = data?.choices?.[0]?.message?.content ?? '';
  if (!content) throw new Error('OpenRouter: empty response (check the model slug / rate limit)');
  const parsed = JSON.parse(extractJson(content)) as { leads: Array<{ title: string; hook: string }> };
  return parsed.leads ?? [];
}

export function fullNarration(script: VideoScript): string {
  return [script.hook, ...script.segments.map((s) => s.narration), script.outro]
    .map((t) => t.trim())
    .filter(Boolean)
    .join('\n\n');
}
