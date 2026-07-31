# AGENT.md

Guide for an AI agent (or a new developer) working in this repo. Read this
before writing code.

## What this is

Faceless Studio: a Next.js web app (App Router + TypeScript) for producing
faceless "you need to know this" videos. Flow: topic → script → voiceover →
footage → editor timeline (trim + Ken Burns) → export MP4.

Product principle: every AI step has a free option, with a switch to a paid
one. Keeping cost down is the main goal — don't lock the user into an
expensive provider.

## Running it

```bash
pnpm install
cp .env.example .env.local     # fill in at least OPENROUTER_API_KEY + PEXELS/PIXABAY
pnpm run dev                    # http://localhost:3000
pnpm run typecheck              # tsc --noEmit for the app
pnpm exec tsc -p tsconfig.remotion.json   # typecheck the Remotion composition (separate)
pnpm run render                 # render MP4 from project.json via Remotion
```

## Architecture rules

- **Every call that needs a key runs server-side**, in `app/api/*/route.ts`,
  with `export const runtime = 'nodejs'`. Never put an API key or provider
  call in a client component. `msedge-tts` in particular REQUIRES the Node
  runtime and is already registered in `serverExternalPackages`
  (next.config.mjs).
- **Vercel Hobby plan caps `maxDuration` at 300s per serverless function.**
  Exceeding it is a hard build failure, not a runtime error. If a route
  legitimately needs longer (video generation did, at 600), the fix is
  either capping at 300 or upgrading the plan — never silently raise it
  again without checking the plan limit first.
- **`lib/` = pure logic + provider integrations.** One file per provider:
  `openrouter.ts`, `anthropic.ts` (also generates SEO metadata + thumbnail
  prompts, see below), `tts.ts` (Edge), `elevenlabs.ts`, `minimax-tts.ts`
  (Minimax via Replicate), `align.ts` (forced alignment), `footage.ts`
  (Pexels+Pixabay), `replicate.ts` (image/video generation), `music.ts`
  (Jamendo+Freesound, CC-license-filtered), `thumbnail.ts` (client-side
  canvas compositing — the only `lib/` file that's browser-only, not a
  server provider integration). Routes just call into `lib/`, and stay thin.
- **Types are centralized in `lib/types.ts`.** Add a field there first, so
  the Editor, hooks, and Remotion all get flagged wherever they're out of
  sync.
- **Provider is chosen client-side, sent as a param** to the route
  (`provider: 'free' | 'claude'`, etc). `app/api/config` only returns which
  providers are available as booleans (NEVER the key values themselves).
- **Project state lives in `hooks/useProject.ts`.** Single source of truth.
  Autosaves to IndexedDB (`lib/draft.ts`), not localStorage, because the
  audio base64 can be 3-4 MB.
- **Audio isn't always mp3.** `TtsResult` and `ProjectEDL` carry a
  `mimeType`; the Editor and Remotion build their `data:` URI from that
  field. Don't hardcode `audio/mpeg` again.
- **`lib/` imports between files: use the `.js` extension ONLY for
  `import type`** (erased at compile time, so webpack never sees it).
  Runtime imports must have no extension, or `next build` fails "Module not
  found" — and `tsc --noEmit` does NOT catch this. Run `pnpm exec next build`
  whenever you add a new `lib/` file.

## Timing is the backbone

Three voice sources feed the editor, and they split into two groups:

- **Native timing:** `lib/tts.ts` (Edge) and `lib/elevenlabs.ts` return
  `WordBoundary[]` straight from synthesis.
- **Patched-in timing:** `lib/minimax-tts.ts` (Minimax via Replicate) and the
  upload-your-own-voiceover path return raw audio with no timing, so both
  run through `lib/align.ts` (ElevenLabs forced alignment: audio + transcript
  → per-word timing) afterward. Rule: whatever reaches the editor MUST carry
  `WordBoundary[]`, no exceptions.

From there:
- `segmentTimeRanges()` maps each script segment to a time range in the
  voiceover (by counting words, NOT guessing).
- `groupCues()` splits words into short captions based on word count /
  duration / gaps between words. DO NOT go back to punctuation detection:
  Edge TTS doesn't include punctuation in word tokens, and that was the
  cause of the old "giant caption" bug.

The voiceover (`<audio>`) is the editor's master clock. All visuals and
captions follow `audio.currentTime`, not their own clock.

## Conventions

- UI text, comments, and script-writing prompts: English.
- CSS in `app/globals.css` uses CSS variables + semantic class names (not
  Tailwind utilities). Stay consistent with that.
- Clip color on the timeline = INFORMATION (clip source), not decoration.
  See `lib/palette.ts`.
- Ken Burns (`lib/kenburns.ts`) is shared between the preview and Remotion.
  If you change it, check both so the render matches the preview.
- Icons: `lucide-react` throughout (chosen deliberately for this project —
  don't mix in a second icon library).
- **Every collapsible sidebar panel uses `components/SidePanel.tsx`.** The
  rule is absolute: the header (icon badge + title + a short always-visible
  status string) is the ONLY thing rendered outside the toggle. Every
  button, control, and result list lives inside the panel's `children`
  (rendered only when `open`). This was a real bug once — Generate buttons
  and current-state info leaked outside the collapsed body inconsistently
  across panels — don't reintroduce it by adding new content next to a
  panel header instead of inside `SidePanel`'s body.
- Remote images (Replicate/Pollinations/Jamendo covers) can't be read back
  by `<canvas>` due to CORS — if you ever need pixel access to a
  server-hosted image client-side again, route it through
  `/api/thumbnail-fetch?url=...` (a same-origin proxy) rather than fetching
  it directly, or the canvas gets tainted and `toDataURL()` throws.

## Before saying "done"

Run both typechecks above AND `pnpm exec next build --no-lint` (the build
catches module-resolution errors that `tsc` misses). The code currently
passes all three. Not yet tested end-to-end: the editor's visual look, the
Minimax + forced-alignment path, AI video generation, background music
playback sync, SEO metadata generation, and the thumbnail canvas
compositing/download — and any live API call in general (needs a browser +
real keys). If you touch that area, test manually with `pnpm run dev`.
