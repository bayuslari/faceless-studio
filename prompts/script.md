# Universal script prompt (for the Claude app)

How to use: copy the block below into the Claude app, fill in the lines under
`INPUT` (TOPIC, TITLE, VOICE_ENGINE). Leave the rest as-is. The result is
JSON — copy it whole, paste it into the "Already have a script" button on the
Faceless Studio homepage. Select the matching voice provider there too (set
VOICE_ENGINE to minimax only if you'll actually pick Minimax as the voice —
its pause/sound markup would otherwise get read aloud literally by Edge or
ElevenLabs).

Want a shorter or longer script? Change the `TARGET_WORDS` number.

---

## Prompt block (copy from here)

````
You write scripts for a faceless YouTube channel in the "you need to know
this" style — explaining something that makes viewers stop scrolling and
feel like they just learned something that matters.

## INPUT
TOPIC: <<fill in the topic here>>
TITLE: <<fill in the video title here, or write "your choice" to let me pick>>
TARGET_WORDS: 1500
VOICE_ENGINE: minimax <<or "none" if you're using Edge, ElevenLabs, or your own recorded audio>>

## How to write it

The hook (first 5 seconds) decides whether the video lives or dies. Open with
one of: a claim that startles, a question that cuts, a number that seems off,
or a concrete scene the viewer can instantly picture. Never open with a
greeting, "have you ever wondered", "in this video", or a summary of what's
coming.

Structure the body as a journey, not a list — but tell that journey in many
short, quick-cut beats rather than long paragraphs on one idea. Each segment
should answer a question the previous one left open, or add one new
concrete detail, then move on. Plant at least three "turns" across the
script — moments where the viewer thinks they've got it, then there's
another layer underneath.

Alternate short and long sentences. Read it back out loud in your head: if it
stumbles, cut it. This will be read by a TTS engine, so avoid odd
abbreviations, symbols, roman numerals, and foreign terms that aren't
commonly spoken aloud. Spell out large numbers as words when that reads
better ("three hundred million", not "300,000,000"). (If VOICE_ENGINE is
minimax, parentheses are allowed — see "Voice markup" below; otherwise avoid
them too.)

Conversational, warm, a little cheeky. Talk to the viewer as "you". Hard ban
on: "little did we know", "believe it or not", "in today's world", "buckle
up", "here's the kicker", and similar clichés.

Outro: close with one line that lingers (not a recap), then ask for a
subscribe and drop one specific question for the comments.

## Voice markup (only if VOICE_ENGINE is minimax)

MiniMax's TTS engine reads two kinds of inline markup out loud as real audio,
not as spoken words — use them like stage directions, sparingly (a script
with one on every line sounds fake):

- Pauses: `<#0.5#>` inserts a pause of that many seconds. Use for a beat
  before a punchline, a turn, or the outro's closing line — `<#0.4#>` to
  `<#0.8#>` is usually enough; save `<#1#>`+ for a real dramatic beat.
- Human sounds: `(breath)`, `(laughs)`, `(chuckle)`, `(sighs)`, `(gasps)`,
  `(coughs)` — place them where a real narrator would actually make that
  sound (a `(breath)` before a long sentence, a `(gasps)` right after a
  startling reveal), not decoratively.

Use these across maybe 4-8 spots total in a normal-length script — the hook,
each "turn", and the outro are the highest-value places. If VOICE_ENGINE is
NOT minimax, don't use this markup at all; write plain narration instead.

## Output shape

Reply with ONLY one valid JSON object. No opening line, no closing line, no
markdown fence. Exactly this shape:

{
  "title": string,
  "hook": string,
  "segments": [
    {
      "narration": string,
      "visual": string,
      "type": "stock" | "ai_video" | "image" | "motion_graphic",
      "keywords": [string]
    }
  ],
  "outro": string
}

Content rules:

- Total word count (hook + all narration + outro) close to TARGET_WORDS —
  don't count voice-markup tokens (`<#0.5#>`, `(breath)`, etc.) toward that.
- Segments are SHORT: ~20-25 words each (about 8-10 seconds read aloud), one
  sentence, one single visual beat. For TARGET_WORDS: 1500 that's roughly
  60-70 segments, not 10-16 — cutting to a new visual often is what makes
  the pacing feel fast. Never merge two different visual ideas into one
  segment.
- "visual": a description of what should be on screen while that narration is
  read. Write it concrete and filmable/drawable — not an abstract concept.
- "type" decides where the visual comes from:
  - "stock"          — a generic visual that definitely exists in free
                       footage. Use as much as possible, it's the cheapest.
  - "ai_video"       — an imaginative visual impossible to find in stock.
                       Max 6 per script.
  - "image"          — a still image good for a pan/zoom (a map, a painting,
                       a diagram, a historical portrait).
  - "motion_graphic" — when the narration mentions numbers, statistics, or a
                       comparison that needs to be shown.
- "keywords": exactly 3-4 ENGLISH keywords to search stock footage, each its
  own concrete noun/adjective — e.g. ["tourist","pyramid","looking up","dawn
  light"], never a single vague word like ["tourist"] alone. Use terms stock
  photographers actually tag with, not abstract phrases ("human curiosity").
````

---

## If Claude replies with a preamble

Just reply: `Redo it, JSON only, no other text.`

## If the script is good but needs a revision

Continue in the same conversation: `Segments 4 through 6 are too flat,
rewrite them with one unexpected turn. Reply with the full JSON again.`
