# HANDOFF.md

Project status as of the last handoff. Written so work can continue without
starting from zero.

## Summary

Faceless Studio: a Next.js app for producing faceless "you need to know
this" videos. Topic → script → voiceover → footage → editor timeline →
export MP4. See `AGENT.md` (working rules) and `SKILLS.md` (capability
blocks).

## Journey

1. Started as a CLI (`faceless-pipeline`).
2. Script generation was Gemini at first, but `gemini-2.0-flash` was
   shut down by Google on 2026-06-01 → moved to OpenRouter's free tier.
3. Grew into a full Next.js web app with an editor.
4. Later session: added a "already have a script" paste flow, ElevenLabs
   Flash as the default cheap voice, and a Gemini TTS option.
5. Removed Gemini TTS (no word timing, ruled out), added Minimax Speech 2.8
   Turbo via Replicate as a voice option (native audio quality, timing
   patched in via forced alignment), added an upload-your-own-voiceover
   path, added AI video generation alongside AI images and stock search,
   and translated the entire repo to English.
6. This session: fixed the outro/scene-stacking timeline bug, added a
   free/CC-licensed background music feature (Jamendo + Freesound), added
   full playback controls (scrubber, speed, per-track volume), switched the
   icon set to `lucide-react` and redesigned the editor sidebar, added an
   SEO metadata generator and a thumbnail generator (both Claude + Replicate
   powered), then rebuilt all sidebar panels on one shared collapsible
   component so the accordion behavior is actually consistent.

## Done & verified

- Full flow: generate → tts → footage → editor → export.
- **Fixed the "giant caption" bug:** sentence detection used to rely on
  punctuation, but Edge TTS word tokens don't include it. Cues are now
  grouped by word count/duration/gap instead. Verified: 46 words with no
  punctuation → 7 short cues. **Captions are also editable** (double-click
  in the preview).
- **Script provider switch:** Free (OpenRouter) vs Claude Haiku 4.5.
  Auto-picks Claude when `ANTHROPIC_API_KEY` is set.
- **Voice provider switch:** Edge (free) vs ElevenLabs vs Minimax (via
  Replicate).
- **"Already have a script" flow:** paste JSON (from the `prompts/script.md`
  prompt) or plain text, skip straight to voiceover + footage.
- **"Already have a voiceover" flow:** upload an audio file alongside the
  pasted script; synthesis is skipped, timing comes from forced alignment
  (`lib/align.ts`, `/api/align`).
- **AI images and AI video via Replicate** in the segment inspector; images
  render as `<img>` + Ken Burns, video as `<video>` + Ken Burns; Remotion
  renders both and burns in captions.
- **Draft memory (IndexedDB):** autosave + "Resume draft" banner; the "New"
  button clears the draft.
- **Outro/scene-stacking bug fixed:** `lib/timing.ts`'s `fullTimeRanges` used
  to silently collapse trailing blocks to `startSec: 0` when the TTS word
  array ran short, which showed up as two separate-looking bugs (outro
  sharing the last scene's footage, and scene blocks visually stacking on
  the timeline). Both were the same root cause; fixed by continuing
  monotonically from the previous block's `endSec` instead of resetting.
- **Background music (`lib/music.ts`, `/api/music`):** searches Jamendo +
  Freesound in parallel, filters to CC0/CC-BY/CC-BY-SA only (regex-excludes
  anything `-nc`) before a track ever reaches the client, so anything the
  app picks is monetization-safe. One track for the whole video; AI
  auto-picks a default matching the script's title, user can browse/search
  and override, with a license filter (All/CC0/CC BY) and a persistent
  legend explaining both. A "start from" control skips a track's intro and
  loops the rest. Music playback is locked to the voiceover's timeline (not
  its own independent clock) via a modulo-looped position check.
- **Playback controls:** draggable scrubber/playhead, skip prev/next scene,
  4 speed presets, and independent volume sliders for voiceover vs. music
  (previously one conflated "master" volume).
- **Icon set + sidebar redesign:** switched to `lucide-react` throughout
  (Inspector, Editor, all sidebar panels). All sidebar panels (Music, SEO,
  Thumbnail, and the segment Inspector) now share one collapsible shell,
  `components/SidePanel.tsx` — see AGENT.md's Conventions section for the
  rule this enforces.
- **SEO metadata generator** (`lib/anthropic.ts`'s `generateSeoMetadata`,
  `/api/seo`, `components/SeoPanel.tsx`): Claude writes 5 alt titles, one
  structured description (hook → body → CTA → hashtags), and 12-18 tags
  from the finished script. Manual "Generate" button, not automatic.
- **Thumbnail generator** (`lib/anthropic.ts`'s `generateThumbnailPrompt`,
  `lib/thumbnail.ts`, `/api/thumbnail-prompt`, `/api/thumbnail-fetch`,
  `components/ThumbnailPanel.tsx`): two funnels — (1) Claude writes an
  image-gen prompt you can copy into Gemini/ChatGPT and upload the result
  back in, or (2) generate the background directly via Replicate (paid) or
  Pollinations (free). Either way, the title text is composited on top
  client-side via `<canvas>` (not baked in by the AI image), with an
  editable position/font-size/color overlay editor and a
  "Download PNG (1280×720)" button. Remote images are proxied through
  `/api/thumbnail-fetch` first so canvas export doesn't hit a CORS taint.
- Clean typecheck: `pnpm run typecheck` AND `pnpm exec tsc -p tsconfig.remotion.json`
  AND `pnpm exec next build --no-lint`.

## Not yet tested

- The editor's visual look and playback (needs a browser).
- Live API calls: OpenRouter/Claude/Edge/ElevenLabs/Minimax/Pexels/Pixabay/Replicate/Jamendo/Freesound
  (needs real keys in `.env.local`). Test manually via `pnpm run dev`.
- The Minimax + forced-alignment path specifically: Minimax's exact
  Replicate input field names (`voice_id`, `sample_rate`, `format`) and PCM
  output shape are based on documentation, not a live call — this needs a
  real smoke test before shipping.
- AI video generation timing: `wan-video/wan-2.2-t2v-fast` can take minutes;
  capped `maxDuration` at 300 on `/api/video` for the Vercel Hobby plan — if
  a generation regularly needs longer, that's a plan upgrade, not a bigger
  number.
- **Thumbnail canvas compositing** (`lib/thumbnail.ts`): the CORS proxy
  approach (`/api/thumbnail-fetch`) and the `toDataURL()` export haven't
  been exercised against a real Replicate/Pollinations image in a browser
  yet — verify the download actually produces a clean 1280×720 PNG with the
  overlay text positioned correctly.
- **SEO metadata + thumbnail prompt generation**: both are new Claude calls
  (`generateSeoMetadata`, `generateThumbnailPrompt`) that haven't been run
  against the live API yet — verify JSON parsing holds up on a real
  response, not just the local type-check.
- `FREESOUND_API_KEY` was still unset as of this handoff (Jamendo alone is
  configured) — music search will silently return Jamendo-only results
  until it's filled in.

## Next steps (proposed, not started)

- Trigger a Remotion render straight from the UI (currently CLI-only).
- Drag to reorder / split clips within a segment.
- Cleaner distinction between `image` vs `ai_video` slots in the UI.
- Ideal 2-line caption length + position control.
- The long-deferred "3 thumbnail hook variants with caption/title" idea
  from early on is effectively superseded by the new Thumbnail panel above
  — revisit only if the single-thumbnail flow turns out insufficient.

## Important notes

- **Security:** a Gemini API key was once visible in a screenshot in an
  earlier session. If it hasn't been revoked, revoke it and issue a new one.
- **The OpenRouter free model slug rotates often.** The `openrouter/free`
  fallback is in place; if it still errors, change `OPENROUTER_MODEL` in
  `.env.local`.
- **Cheap combo cost** (Claude + Edge + a few AI images): well under
  $0.20/video.
- **Minimax isn't the cheapest voice.** ~$0.06 per 1,000 characters plus
  ~$0.04 alignment for a 10-minute script, vs. ElevenLabs Flash at ~$0.05 per
  1,000 characters with timing already included. Minimax's value is voice
  cloning and emotion control, not raw price — and it does need
  `ELEVENLABS_API_KEY` too, purely for alignment.
- **OpenRouter's own TTS endpoint isn't used.** It exists
  (`/api/v1/audio/speech`, OpenAI-compatible), but it has no free tier and
  returns raw audio bytes with no timestamps at all — a dead end for this
  app's editor.
