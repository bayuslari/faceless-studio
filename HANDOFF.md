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
5. This session: removed Gemini TTS (no word timing, ruled out), added
   Minimax Speech 2.8 Turbo via Replicate as a voice option (native audio
   quality, timing patched in via forced alignment), added an
   upload-your-own-voiceover path, added AI video generation alongside AI
   images and stock search, and translated the entire repo to English.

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
- Clean typecheck: `pnpm run typecheck` AND `pnpm exec tsc -p tsconfig.remotion.json`
  AND `pnpm exec next build --no-lint`.

## Not yet tested

- The editor's visual look and playback (needs a browser).
- Live API calls: OpenRouter/Claude/Edge/ElevenLabs/Minimax/Pexels/Pixabay/Replicate
  (needs real keys in `.env.local`). Test manually via `pnpm run dev`.
- The Minimax + forced-alignment path specifically: Minimax's exact
  Replicate input field names (`voice_id`, `sample_rate`, `format`) and PCM
  output shape are based on documentation, not a live call — this needs a
  real smoke test before shipping.
- AI video generation timing: `wan-video/wan-2.2-t2v-fast` can take minutes;
  `maxDuration` on `/api/video` and on serverless hosts may need tuning.

## Next steps (proposed, not started)

- Trigger a Remotion render straight from the UI (currently CLI-only).
- Drag to reorder / split clips within a segment.
- Cleaner distinction between `image` vs `ai_video` slots in the UI.
- Ideal 2-line caption length + position control.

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
