# Faceless Studio

Web app: from one topic → script → voiceover → free footage → editor
timeline (trim + Ken Burns pan/zoom) → export MP4.

Next.js (App Router) + TypeScript. Every AI step runs in a server route.

## What it uses (all with a free tier)
- **Script**: OpenRouter (`:free`, OpenAI-compatible) or Claude
- **Voiceover + word timing**: Microsoft Edge TTS (free, no key), or
  ElevenLabs / Minimax (via Replicate) for premium voices
- **Footage**: Pexels + Pixabay (free, each needs its own API key)
- **AI image/video**: Replicate, for scenes stock footage doesn't have
- **Export MP4**: Remotion (renders from the EDL)

## Setup
```bash
pnpm install
cp .env.example .env.local
# fill in at least: OPENROUTER_API_KEY, then PEXELS_API_KEY and/or PIXABAY_API_KEY
pnpm run dev
```
Open http://localhost:3000, type a topic, click Create.

Get free keys:
- OpenRouter: https://openrouter.ai/keys
- Pexels: https://www.pexels.com/api/
- Pixabay: https://pixabay.com/api/docs/

## App flow
1. Type a topic → the app writes the script, reads it aloud, then pulls
   footage per scene. Or paste a script you already wrote (see
   `prompts/script.md`), with or without your own voiceover audio.
2. Enter the editor: preview on the left, timeline colored by clip type
   below it, inspector on the right.
3. Click a segment in the timeline to select it. In the inspector: swap
   footage, adjust trim, pick a motion preset (zoom in/out, pan), or
   generate an AI image/video. Preview follows the voiceover as its clock.
4. Top buttons: download SRT, download the voiceover, or **Export EDL**
   (`project.json`).

Clip color on the timeline = its source: blue stock, amber AI video, violet
image, pink data.

## Export to MP4
The editor exports `project.json` (EDL: audio + clip list + trim + motion).
Render it with Remotion:
```bash
# put project.json in the repo root, then:
pnpm run render
# output: out/video.mp4  (1920x1080, 30fps)
```
The Remotion composition (`remotion/Video.tsx`) uses the same Ken Burns
helper as the preview, so the render matches what you see in the editor.

> License note: Remotion is free for individuals and small companies. Check
> https://remotion.dev/license if used at a larger company.

## Notes
- The OpenRouter free model slug rotates often. The app auto-falls back to
  `openrouter/free`; change `OPENROUTER_MODEL` in `.env.local` if needed.
- Free tiers: OpenRouter ~50 requests/day, Pexels 200/hour, Pixabay
  100/minute. Enough for a few videos a day.
- Attribution: Pexels & Pixabay don't require it, but crediting the creator
  is good form. Creator links are in the inspector for each clip.
- Minimax and uploaded voiceovers need `ELEVENLABS_API_KEY` too — not for
  the voice itself, but for forced alignment (per-word timing patched onto
  audio that doesn't have its own).
- Structure: `lib/` core logic, `app/api/` server routes, `components/`
  editor UI, `remotion/` render composition.
```
faceless-studio/
  app/           layout, page, globals.css, api/{generate,tts,align,footage,image,video}
  components/    Editor.tsx, Inspector.tsx
  hooks/         useProject.ts
  lib/           openrouter, anthropic, tts, elevenlabs, minimax-tts, align,
                 footage, replicate, timing, kenburns, util, palette,
                 script-import, audio, draft, types
  remotion/      index, Root, Video   (MP4 export)
  prompts/       script.md            (manual script-writing prompt)
```
