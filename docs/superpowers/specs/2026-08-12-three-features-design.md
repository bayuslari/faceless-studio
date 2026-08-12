# Faceless Studio: Niche Picker, Auto-Segment, Multi-Model Video — Design Spec

**Date:** 2026-08-12  
**Status:** Design approved, ready for implementation planning  
**Priority:** Urgent  

## Overview

Three independent features to expand Faceless Studio's flexibility and cost control:

1. **Niche Picker** — per-video channel concept selection before script generation
2. **Auto-Segment from Voiceover** — deterministic segment splitting based on actual voiceover timing
3. **Multi-Model AI Video** — cost-aware hybrid video generation with per-clip model override

Each feature is self-contained and can be deployed independently.

---

## Feature 1: Niche Picker

### Purpose
Replace the hardcoded "how everyday things work" concept with a per-video niche selection flow, enabling diverse channel concepts (Science & Space, History, Psychology, etc.) on the same app instance.

### User Flow
```
Landing page → Mode select (topic/script) → [NEW] Niche select → Leads → Pick/custom → Script generation
```

### UI Design

**Step 1: Niche Selection**
- Display preset niches: "How Things Work", "Science & Space", "Human Body & Health", "Money & Economics", "History Explained", "Psychology & Behavior", "Nature & Animals", "Technology Explained"
- Free-text input for custom niches
- Selection persists in page state (not persisted to draft)

**Step 2: Leads Generator**
- On niche selection, fetch `/api/leads?niche=...` → display 10 leads
- Each lead: title (sentence) + concrete hook (number, name, date, specific fact)
- "Load 10 more" button regenerates leads for the same niche
- User selects a lead or types custom title → flows to script generation

### Implementation Details

**State (app/page.tsx):**
```typescript
const [niche, setNiche] = useState<string | null>(null);
const [leads, setLeads] = useState<{ title: string; hook: string }[]>([]);
const [selectedLead, setSelectedLead] = useState<string | null>(null);
```

**API Route: `POST /api/leads`**
```typescript
// Input: { niche: string }
// Output: { leads: Array<{ title: string; hook: string }> }
// Uses Claude/OpenRouter LLM to generate 10 niche-specific leads
// Rules (from AGENT.md):
//   - No two leads in same sub-territory
//   - Each has a concrete hook (number, name, date, not clickbait)
//   - No clickbait punctuation (!!!, ???)
```

**IndexedDB Schema:**
- No schema change needed; niche context is implicit in the script topic and not persisted separately

### Success Criteria
- User can pick from 8 presets or input custom niche
- Leads are specific to the chosen niche
- "Load more" generates fresh leads without duplication
- Flow integrates seamlessly with existing script generation

---

## Feature 2: Auto-Segment from Voiceover Timing

### Purpose
Automatically split the script into timeline segments based on actual voiceover word boundaries (from forced alignment or TTS with-timestamps), replacing manual segment creation.

### When It Triggers
After voiceover synthesis/alignment completes:
- Script + TTS with-timestamps → word boundaries ✓
- Script + external audio + forced alignment → word boundaries ✓

### Algorithm
1. Parse script segments and hook/outro
2. Group segments by combining with hook/outro in playback order
3. Split into beats: ~5–8 words per beat at ~2.5 words/second
4. Map each beat to an `EditClip` with:
   - `startSec` / `endSec` from word boundaries
   - `segmentIndex` pointing to original script segment
   - `clip: null` (no footage assigned yet)
   - `kenBurns: 'none'` (default)

### User Interaction
- After audio is ready, user sees auto-detected segments in the editor timeline
- Preview shows: segment count, total duration, duration per segment
- User can accept, manually adjust segment boundaries, or re-run detection

### Implementation Details

**State (useProject hook):**
```typescript
export interface ProjectState {
  // ... existing fields ...
  autoSegments: EditClip[] | null;       // auto-detected suggestion (null if not yet run)
  segmentDetectionEnabled: boolean;      // toggle: accept auto-segments or manual
}
```

**Utility: `lib/segment-detection.ts`**
```typescript
export function detectSegments(
  words: WordBoundary[],
  script: VideoScript,
  ranges: BlockRange[], // from timing.ts (hook/segment/outro order)
): EditClip[] {
  // 1. Build a flat array of (word, segmentIndex) tuples
  // 2. Group words into beats (target 5-8 words/beat)
  // 3. Return EditClip[] with timing from word boundaries
}
```

**Trigger Point (useProject hook, after TTS or alignment):**
```typescript
// In the voicing phase, after tts/alignment completes:
const detected = detectSegments(state.words, state.script, state.ranges);
setState(s => ({ ...s, autoSegments: detected }));
```

**IndexedDB Schema Addition:**
```typescript
// In draft storage (lib/draft.ts):
// autoSegments?: EditClip[]; // optional, can be undefined if not used
```

### Success Criteria
- Segments are split deterministically from word boundaries
- Each segment is 5–8 words (matching typical stock footage clip length)
- Preview shows segment count and timing before user accepts
- User can override or re-run detection

---

## Feature 3: Multi-Model AI Video Generation

### Purpose
Support multiple video generation models (Pruna, Kling, Seedance, Veo) with cost-aware defaults (hero clips use premium, filler uses cheap), and per-clip override in the editor.

### Scope
- Only applies to AI fallback clips (`type: 'ai_video'`)
- Most segments should still use stock footage; AI fills gaps when search returns nothing

### Model Options & Pricing

| Model | Mode | Cost/6s | Quality | Notes |
|---|---|---|---|---|
| Pruna | Draft | $0.02–0.04 | Low | Fastest, 4x cheaper |
| Pruna | Standard | $0.06–0.12 | Medium | Balanced |
| Kling 3.0 | Standard | $0.18 | High | Audio must be OFF |
| Veo 3.1 Lite | – | $0.30 | High | Best quality, 720p default |
| Seedance 2.0 | – | $0.30–0.60 | Highest | Most expensive |

**Reference: 50-clip video (6s each, 720p)**
- All Pruna (filler draft): ~$3–6
- Mix: 5 Veo hero + 45 Pruna filler: ~$7–8
- All Veo: ~$15

### Configuration

**Project-level defaults (IndexedDB):**
```typescript
aiVideoConfig: {
  heroModel: 'pruna' | 'kling' | 'seedance' | 'veo';
  fillerModel: 'pruna' | 'kling' | 'seedance' | 'veo';
  // Pruna-specific draft modes:
  prunaHeroDraft: boolean;   // true = draft mode (cheaper), false = standard
  prunaFillerDraft: boolean; // true = draft mode (default)
}

// Defaults:
const defaultAiVideoConfig = {
  heroModel: 'veo',          // hero clips: highest quality
  fillerModel: 'pruna',      // filler: cheapest
  prunaHeroDraft: false,     // hero: standard mode
  prunaFillerDraft: true,    // filler: draft mode
};
```

**Per-clip override (in editor):**
- Each `EditClip` with `type: 'ai_video'` can have:
  ```typescript
  aiModel?: string;      // override the config default
  prunaDraft?: boolean;  // only valid if aiModel is 'pruna'
  ```

### User Experience

**Settings panel in editor:**
- Hero model selector + "What counts as hero? (first N clips, key beats)"
- Filler model selector
- Pruna draft toggles (if Pruna is selected for either)
- Cost estimate updates live as user adjusts

**Per-clip override (timeline editor):**
- Right-click AI clip → "Change model" → picker showing cost delta

### API Changes

**Extend `POST /api/video`:**
```typescript
export async function POST(req: Request) {
  const { prompt, model, prunaDraft } = await req.json();
  
  if (!prompt?.trim()) throw new Error('Empty prompt');
  
  const url = model === 'pruna'
    ? await generateVideoPruna(prompt, prunaDraft)
    : await generateVideo(prompt, model);
  
  return NextResponse.json({ url });
}
```

**New utilities in `lib/replicate.ts`:**
```typescript
// Model-specific generators with correct input shapes
export async function generateVideoPruna(prompt: string, draft: boolean): Promise<string>
export async function generateVideoKling(prompt: string, mode: 'standard'|'pro'|'4k'): Promise<string>
export async function generateVideoSeedance(prompt: string): Promise<string>
export async function generateVideoVeo(prompt: string, duration: 4|6|8): Promise<string>
```

### State Management

**useProject hook additions:**
```typescript
export interface ProjectState {
  // ... existing ...
  aiVideoConfig: {
    heroModel: string;
    fillerModel: string;
    prunaHeroDraft: boolean;
    prunaFillerDraft: boolean;
  };
}

// Persisted to IndexedDB draft
```

**EditClip extension (lib/types.ts):**
```typescript
export interface EditClip {
  // ... existing ...
  aiModel?: string;       // override project default
  prunaDraft?: boolean;   // only if aiModel === 'pruna'
}
```

### Implementation Order (within this feature)
1. Add `aiVideoConfig` state + IndexedDB persistence
2. Implement model-specific generators in `lib/replicate.ts`
3. Extend `/api/video` route to route by model
4. Add editor UI for config + per-clip override
5. Add cost estimation utility

### Success Criteria
- User can select different models per project (hero vs filler)
- Pruna draft mode toggle works when Pruna is selected
- Per-clip override in editor changes model for that clip
- Cost estimate updates live
- Replicate calls use correct input shape for each model

---

## Data Model Summary

### IndexedDB Draft Schema (lib/draft.ts, DraftMeta + persisted data)

**New fields:**
```typescript
// In the persisted project data (Persisted type):
niche?: string;                    // optional, for reference/logging
autoSegments?: EditClip[];         // optional, auto-detected from voiceover
aiVideoConfig: {
  heroModel: string;
  fillerModel: string;
  prunaHeroDraft: boolean;
  prunaFillerDraft: boolean;
};
```

### Type Changes (lib/types.ts)

**EditClip extension:**
```typescript
export interface EditClip {
  segmentIndex: number;
  startSec: number;
  endSec: number;
  clip: FootageClip | null;
  trimStartSec: number;
  kenBurns: KenBurns;
  // NEW:
  aiModel?: string;              // override project aiVideoConfig.fillerModel/heroModel
  prunaDraft?: boolean;          // only valid if aiModel === 'pruna'
}
```

---

## Integration Points

### 1. Landing Page (app/page.tsx)
- Add niche picker UI before mode select
- Fetch leads on niche selection
- Pass selected niche/topic to script generation

### 2. useProject Hook (hooks/useProject.ts)
- Add `autoSegments` and `segmentDetectionEnabled` state
- Add `aiVideoConfig` to ProjectState
- Trigger `detectSegments()` after TTS/alignment completes
- Trigger AI video generation with model parameter

### 3. Editor (app/editor)
- Display auto-segments timeline (if enabled)
- Add settings panel for AI video config + model selection
- Per-clip model override UI
- Live cost estimation

### 4. API Routes
- `POST /api/leads` — new, generates niche-specific leads
- `POST /api/video` — refactor to support model routing

---

## Risks & Mitigations

| Risk | Mitigation |
|---|---|
| State explosion in useProject | Each feature is optional; defaults handle absent config |
| Replicate model input shape errors | Test each model's generator before shipping; validate input schema |
| Pruna draft vs standard confusion | Clear UI labels; defaults handle it (hero=standard, filler=draft) |
| Forced alignment cost surprises | Show cost preview before uploading external audio |
| Auto-segment over-splits long words | Min beat size; filter out single-word or <3-word beats |

---

## Success Criteria (Overall)

- [ ] Niche picker deployed, leads generate niche-specific topics
- [ ] Auto-segment works from both TTS and forced-alignment
- [ ] Multi-model video generation routes to correct Replicate endpoint
- [ ] Pruna draft mode halves the cost of filler clips
- [ ] Per-clip model override changes output video model
- [ ] All three features work independently (no blocking dependencies)
- [ ] No regressions in existing footage search or TTS workflows

---

## Out of Scope

- Automatic niche detection from existing videos
- AI-based hero vs filler classification (user manually marks)
- Caching of Replicate video outputs (would require CDN/storage)
- Per-niche prompt engineering (future, if needed)
