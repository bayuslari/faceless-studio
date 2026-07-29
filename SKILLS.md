# SKILLS.md

The core capability blocks of this app, how to use them, and what they cost.
Think of this as a "toolbox" that can be reassembled.

## 1. Write the script

- **Files:** `lib/openrouter.ts` (free), `lib/anthropic.ts` (Claude)
- **Route:** `POST /api/generate` — body `{ topic, provider: 'free'|'claude', targetWords? }`
- **Output:** `VideoScript` = `{ title, hook, segments[], outro }`. Each
  segment has a `type` (stock/ai_video/image/motion_graphic) and `keywords[]`.
- **Providers:**
  - `free`: OpenRouter `openai/gpt-oss-20b:free`, fallback `openrouter/free`.
    Slower, a bit flat. Good for testing the app. The free slug gets rotated
    often; the fallback covers that.
  - `claude`: `claude-haiku-4-5`. Fast, lively. ~$1/$5 per million tokens →
    ~1 cent/script.
- **Note:** output is forced to JSON. Claude is primed with `{` on the
  assistant turn so it starts as JSON right away. `extractJson()` cleans up
  any fence/preamble.

## 1b. Manual script (pasted from outside)

- **Files:** `lib/script-import.ts`, its prompt lives at `prompts/script.md`
- The homepage has two tabs: "Start from a topic" and "Already have a
  script". The second tab accepts a pasted script, then `runFromScript()`
  skips the `writing` phase and goes straight to voiceover + footage. If an
  audio file is also uploaded in that tab, `runFromScriptAndAudio()` runs
  instead — synthesis is skipped entirely, replaced by forced alignment (see
  2b).
- `parseScriptInput(raw)` accepts **JSON** (the `VideoScript` shape — the
  main path, using the prompt in `prompts/script.md`) or **plain text** (the
  fallback path: split by paragraph, `guessed: true`, footage keywords are
  just guesses from the English narration and produce weaker stock results).
- Every field is validated/normalized: an unknown `type` becomes `stock`,
  empty `keywords` get a guess, segments with no narration are dropped.

## 2. Voiceover + word timing

- **Files:** `lib/tts.ts` (Edge, free), `lib/elevenlabs.ts` (premium),
  `lib/minimax-tts.ts` (Minimax via Replicate)
- **Route:** `POST /api/tts` — body `{ script, provider: 'edge'|'elevenlabs'|'minimax', voice?, model? }`
- **Output:** `{ audioBase64, mimeType, words: WordBoundary[], durationSec, ranges, cues, srt }`
- **Providers:**
  - `edge`: Microsoft Edge TTS via `msedge-tts`. Free, no key,
    `en-US-AndrewNeural` by default. Word boundaries come from the stream's
    metadata (100ns units).
  - `elevenlabs`: the `with-timestamps` endpoint, per-character timing
    aggregated into per-word. Model is selectable in the homepage:
    `eleven_flash_v2_5` (default, 0.5 credit/character ≈ $0.05 per 1,000
    characters), `eleven_multilingual_v2` and `eleven_v3` (1 credit/character
    ≈ $0.10). v3 is NOT more expensive than v2, but not cheaper either —
    Flash is the cheap one.
  - `minimax`: Minimax Speech 2.8 Turbo via Replicate (`minimax/speech-2.8-turbo`),
    ~$0.06 per 1,000 characters. Strong voice cloning + emotion control,
    40+ languages. Returns raw PCM with **no timing of its own** — see 2b.
    Minimax caps a single request at ~5,000 characters, so
    `lib/minimax-tts.ts` splits long scripts into several synthesis calls on
    segment boundaries, concatenates the raw PCM, wraps it once as WAV, then
    aligns the whole thing in one pass.
- **Key point:** `WordBoundary[]` is what makes segments and captions
  precise.

## 2b. Forced alignment (for voices with no timing)

- **File:** `lib/align.ts` · **Route:** `POST /api/align` (multipart: `audio` + `script`)
- **Why it exists:** Minimax and any uploaded voiceover file do NOT carry
  per-word timing. `alignWords(audio, fileName, mime, transcript)` calls
  ElevenLabs' `POST /v1/forced-alignment` endpoint (audio + transcript →
  `words[]` with `start`/`end`) to patch it in.
- **Consequence:** both paths need `ELEVENLABS_API_KEY` even though the
  voice itself isn't from ElevenLabs. Priced like Speech to Text (~$0.22/hour),
  so a 10-minute video costs about $0.04.
- `/api/align` deliberately returns a shape identical to `/api/tts`
  (`audioBase64`, `mimeType`, `words`, `durationSec`, `ranges`, `cues`, `srt`)
  so `gatherFrom()` in `useProject` can consume either one without a branch.
- **`mimeType` has to travel all the way to `ProjectEDL`**: audio is no
  longer always mp3. The Editor and Remotion build their `data:` URI from
  this field.

## 3. Timing & captions

- **File:** `lib/timing.ts`
- `segmentTimeRanges(script, words)` → time range for each segment (by
  counting words).
- `groupCues(words)` → short captions (max 7 words / 3s / gap > 0.45s). Does
  not depend on punctuation (see AGENT.md for why).
- `cuesToSrt(cues)` → an SRT string (used by the Export SRT button; cues may
  already be user-edited).

## 4. Search stock footage

- **File:** `lib/footage.ts`
- **Route:** `POST /api/footage` — body `{ keywords[], perPage? }`
- **Output:** `FootageClip[]` (source pexels/pixabay, `kind: 'video'`),
  normalized.
- Pexels + Pixabay are searched in parallel then merged. Needs at least one
  key.

## 5. AI generation (scenes stock doesn't have)

- **File:** `lib/replicate.ts` — shared `runPrediction()` helper used by both.
- **Image:** `POST /api/image` — body `{ prompt, model? }` → `{ url }`.
  Default `prunaai/p-image` (optimized Flux-Schnell, ~$0.01/image). Cheaper:
  `black-forest-labs/flux-schnell` (~$0.003).
- **Video:** `POST /api/video` — body `{ prompt, model? }` → `{ url }`.
  Default `wan-video/wan-2.2-t2v-fast`. Slower and pricier than images —
  polling can run up to ~10 minutes.
- Both use `Prefer: wait` for a synchronous fast path, with a polling
  fallback while still processing.
- Result becomes a `FootageClip` (`kind: 'image'|'video', source: 'ai'`) →
  the editor renders it as `<img>`/`<video>` with Ken Burns applied the same
  as any other clip.

## 6. Editor (preview + timeline)

- **Files:** `components/Editor.tsx`, `components/Inspector.tsx`, `lib/kenburns.ts`
- Voiceover is the master clock. Preview renders `<video>` or `<img>`
  depending on `kind`, with the Ken Burns transform driven by segment
  progress.
- Timeline: one block per segment, colored by type. Click a segment to
  select + seek. Space bar = play/pause. Captions are editable (double-click).
- Inspector: swap footage, trim (video), pick a motion preset, generate an
  AI image or AI video.

## 7. Draft memory

- **File:** `lib/draft.ts` (IndexedDB)
- Autosaves project state (800ms debounce) during the `ready` phase.
  Restored via the "Resume draft" banner. The "New" button clears the draft.

## 8. Export MP4

- **Files:** `remotion/` (index, Root, Video)
- The editor exports `project.json` (EDL: audio + clips + trim + motion + cues).
- `pnpm run render` → `out/video.mp4` (1920x1080, 30fps). Remotion uses the
  SAME Ken Burns helper as the preview, plus burns in captions from the cues.
