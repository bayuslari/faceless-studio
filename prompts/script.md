# Universal script prompt (for the Claude app)

How to use: copy the block below into the Claude app, change **only** the two
lines under `INPUT` (TOPIC and TITLE). Leave the rest as-is. The result is
JSON — copy it whole, paste it into the "Already have a script" button on the
Faceless Studio homepage.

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
abbreviations, symbols, roman numerals, parentheses, and foreign terms that
aren't commonly spoken aloud. Spell out large numbers as words when that
reads better ("three hundred million", not "300,000,000").

Conversational, warm, a little cheeky. Talk to the viewer as "you". Hard ban
on: "little did we know", "believe it or not", "in today's world", "buckle
up", "here's the kicker", and similar clichés.

Outro: close with one line that lingers (not a recap), then ask for a
subscribe and drop one specific question for the comments.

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

- Total word count (hook + all narration + outro) close to TARGET_WORDS.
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
