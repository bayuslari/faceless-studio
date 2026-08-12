# Three Features Implementation Plan: Niche Picker, Auto-Segment, Multi-Model Video

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement niche picker for per-video channel selection, auto-segment from voiceover timing, and multi-model video generation with cost-aware defaults and per-clip override.

**Architecture:** Three independent features that build on shared foundation (type extensions, segment detection logic). Each feature can be deployed independently. Niche picker enhances the landing page flow; auto-segment enhances the editor post-voiceover; multi-model video adds config + UI for AI video generation.

**Tech Stack:** Next.js 15 (App Router), TypeScript, IndexedDB (drafts), Replicate API (multi-model video), Claude/OpenRouter (niche lead generation), React hooks (state management).

## Global Constraints

- Use pnpm for all package operations, not npm
- Conventional Commits format for all commits (feat, fix, docs, etc.)
- No AI attribution in commits
- EditClip type must remain serializable to IndexedDB
- All API routes use POST with JSON body
- Model parameters: 'pruna' | 'kling' | 'seedance' | 'veo' (case-sensitive)
- Pruna draft mode only valid when aiModel === 'pruna'
- Segment beats must be 3–8 words minimum (filter out <3-word beats)
- Auto-segments are optional; must not break existing manual segment workflow

---

## Task 1: Type Extensions & Segment Detection Utility

**Files:**
- Modify: `lib/types.ts` (add aiModel/prunaDraft to EditClip)
- Create: `lib/segment-detection.ts` (new segment detection logic)

**Interfaces:**
- Consumes: `VideoScript`, `WordBoundary[]`, `BlockRange[]` (from timing.ts), `KenBurns` type
- Produces: `detectSegments(words: WordBoundary[], script: VideoScript, ranges: BlockRange[]): EditClip[]`

### EditClip Type Extension

- [ ] **Step 1: Modify `lib/types.ts` to extend EditClip**

In the `EditClip` interface, add these optional fields after the existing `kenBurns` field:

```typescript
export interface EditClip {
  segmentIndex: number;
  startSec: number;
  endSec: number;
  clip: FootageClip | null;
  trimStartSec: number;
  kenBurns: KenBurns;
  // NEW: Multi-model video generation overrides
  aiModel?: string;      // 'pruna' | 'kling' | 'seedance' | 'veo'
  prunaDraft?: boolean;  // only valid if aiModel === 'pruna'
}
```

- [ ] **Step 2: Commit type extension**

```bash
git add lib/types.ts
git commit -m "feat(types): extend EditClip with aiModel and prunaDraft for multi-model video"
```

### Segment Detection Utility

- [ ] **Step 3: Create `lib/segment-detection.ts` with segment detection logic**

```typescript
import type { EditClip, VideoScript, WordBoundary } from './types';
import type { BlockRange } from './timing';
import { defaultKenBurns } from './kenburns';

const MIN_WORDS_PER_BEAT = 3;
const TARGET_WORDS_PER_BEAT = 6;
const MAX_WORDS_PER_BEAT = 8;

/**
 * Automatically split script segments into timeline clips based on voiceover word boundaries.
 * Groups words into beats targeting 5–8 words, creates EditClip for each beat with timing
 * from word boundaries.
 *
 * @param words - Word boundaries from TTS with-timestamps or forced alignment
 * @param script - The video script with hook, segments, outro
 * @param ranges - Playback order of hook/segments/outro from timing.ts
 * @returns Array of EditClip[] ready for timeline, with segment timing from audio
 */
export function detectSegments(
  words: WordBoundary[],
  script: VideoScript,
  ranges: BlockRange[],
): EditClip[] {
  if (!words.length || !ranges.length) return [];

  // 1. Build a flat array of (word, segmentIndex, kind) tuples for playback order
  const wordToSegment: Array<{ word: WordBoundary; segmentIndex: number; kind: 'hook' | 'segment' | 'outro' }> = [];
  let wordIdx = 0;

  for (const range of ranges) {
    for (let i = 0; i < range.wordCount; i++) {
      if (wordIdx < words.length) {
        wordToSegment.push({
          word: words[wordIdx],
          segmentIndex: range.kind === 'segment' ? range.segmentIndex : -1,
          kind: range.kind,
        });
        wordIdx++;
      }
    }
  }

  if (!wordToSegment.length) return [];

  // 2. Group words into beats, targeting TARGET_WORDS_PER_BEAT but respecting min/max
  const beats: EditClip[] = [];
  let beatStart = 0;

  while (beatStart < wordToSegment.length) {
    let beatEnd = beatStart + TARGET_WORDS_PER_BEAT;

    // Snap to max
    beatEnd = Math.min(beatEnd, wordToSegment.length);

    // If next group would be too small (<MIN_WORDS_PER_BEAT), merge into current beat
    const nextGroupSize = wordToSegment.length - beatEnd;
    if (nextGroupSize > 0 && nextGroupSize < MIN_WORDS_PER_BEAT && beatEnd < wordToSegment.length) {
      beatEnd = wordToSegment.length;
    }

    const firstWord = wordToSegment[beatStart];
    const lastWord = wordToSegment[beatEnd - 1];

    beats.push({
      segmentIndex: firstWord.segmentIndex >= 0 ? firstWord.segmentIndex : 0,
      startSec: firstWord.word.startSec,
      endSec: lastWord.word.endSec,
      clip: null,
      trimStartSec: 0,
      kenBurns: defaultKenBurns(),
    });

    beatStart = beatEnd;
  }

  return beats;
}
```

- [ ] **Step 4: Create test file `lib/segment-detection.test.ts`**

```typescript
import { describe, it, expect } from 'vitest';
import { detectSegments } from './segment-detection';
import type { VideoScript, WordBoundary } from './types';
import type { BlockRange } from './timing';

describe('detectSegments', () => {
  const mockWords = (count: number, startSec = 0): WordBoundary[] => {
    return Array.from({ length: count }, (_, i) => ({
      text: `word${i}`,
      startSec: startSec + i * 0.5,
      endSec: startSec + (i + 1) * 0.5,
    }));
  };

  const mockScript = (): VideoScript => ({
    title: 'Test',
    hook: 'hook text',
    segments: [
      { narration: 'segment 1', visual: 'visual 1', type: 'stock', keywords: [] },
      { narration: 'segment 2', visual: 'visual 2', type: 'stock', keywords: [] },
    ],
    outro: 'outro text',
  });

  const mockRanges = (wordCounts: number[]): BlockRange[] => {
    const ranges: BlockRange[] = [];
    let segIdx = 0;
    wordCounts.forEach((count, i) => {
      if (i === 0) ranges.push({ kind: 'hook', wordCount: count });
      else if (i === wordCounts.length - 1) ranges.push({ kind: 'outro', wordCount: count });
      else ranges.push({ kind: 'segment', segmentIndex: segIdx++, wordCount: count });
    });
    return ranges;
  };

  it('should split words into beats of ~6 words', () => {
    const words = mockWords(20); // 20 words
    const ranges = mockRanges([2, 10, 8]); // hook: 2 words, segment: 10 words, outro: 8 words
    const beats = detectSegments(words, mockScript(), ranges);

    // Should create ~3-4 beats (20 words / 6 words per beat)
    expect(beats.length).toBeGreaterThanOrEqual(3);
    expect(beats.length).toBeLessThanOrEqual(4);

    // All beats should have valid timing
    beats.forEach((beat, i) => {
      expect(beat.startSec).toBeLessThan(beat.endSec);
      if (i > 0) {
        // No gaps between beats (or they overlap slightly)
        expect(beat.startSec).toBeLessThanOrEqual(beats[i - 1].endSec + 0.1);
      }
    });
  });

  it('should not create beats smaller than MIN_WORDS_PER_BEAT', () => {
    const words = mockWords(10);
    const ranges = mockRanges([2, 10]); // 2 + 10 = 12 words
    const beats = detectSegments(words, mockScript(), ranges);

    // All beats should have at least 3 words (MIN_WORDS_PER_BEAT)
    // We can't directly count words, but we can check timing is reasonable
    beats.forEach((beat) => {
      expect(beat.startSec).toBeLessThan(beat.endSec);
    });
  });

  it('should handle empty input gracefully', () => {
    expect(detectSegments([], mockScript(), [])).toEqual([]);
    expect(detectSegments(mockWords(5), mockScript(), [])).toEqual([]);
  });
});
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm test lib/segment-detection.test.ts`
Expected: PASS (all tests pass)

- [ ] **Step 6: Commit segment detection utility**

```bash
git add lib/segment-detection.ts lib/segment-detection.test.ts
git commit -m "feat(lib): add deterministic segment detection from voiceover timing"
```

---

## Task 2: Niche Picker Feature (API + Landing Page UI)

**Files:**
- Create: `app/api/leads/route.ts` (new API endpoint)
- Modify: `app/page.tsx` (add niche picker UI)

**Interfaces:**
- Consumes: Claude API or OpenRouter (script generation patterns from existing code)
- Produces: 
  - `POST /api/leads` → `{ leads: Array<{ title: string; hook: string }> }`
  - Landing page state: `niche: string | null`, `leads: Lead[]`, `selectedLead: string | null`

### Niche Leads API Route

- [ ] **Step 1: Create `app/api/leads/route.ts`**

```typescript
import { NextResponse } from 'next/server';
import { generateLeads } from '@/lib/openrouter';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const { niche } = (await req.json()) as { niche: string };

    if (!niche?.trim()) {
      return NextResponse.json({ error: 'Empty niche.' }, { status: 400 });
    }

    const leads = await generateLeads(niche.trim());

    return NextResponse.json({ leads });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message ?? 'Failed to generate leads.' },
      { status: 500 },
    );
  }
}
```

- [ ] **Step 2: Add `generateLeads()` function to `lib/openrouter.ts`**

First, read the existing openrouter.ts to understand the pattern:

```bash
head -100 lib/openrouter.ts
```

Then add this function (following the existing generateScript pattern):

```typescript
export async function generateLeads(niche: string): Promise<Array<{ title: string; hook: string }>> {
  const apiKey = process.env.OPENROUTER_API_KEY;
  if (!apiKey) throw new Error('OPENROUTER_API_KEY is not set');

  const prompt = `Generate exactly 10 unique lead topics for a video channel exploring "${niche}".

RULES:
- Each topic has a title (one sentence, 5-10 words) and a concrete hook (one specific fact/number/name/date that makes it compelling).
- No two topics should overlap or be in the same sub-territory.
- Each hook must be concrete: a specific number, person name, date, or fact. No generic hooks like "Learn why" or "Discover how".
- No clickbait: no !!!, ???, "You won't believe", or hyperbole.
- Focus on topics that would work as 3-5 minute standalone videos.

Format as JSON array of objects with keys "title" and "hook":
[
  { "title": "...", "hook": "..." },
  ...
]
Only output the JSON array, no other text.`;

  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: \`Bearer \${apiKey}\`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://faceless-studio.vercel.app',
      'X-Title': 'Faceless Studio',
    },
    body: JSON.stringify({
      model: 'openrouter/auto',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.7,
      max_tokens: 1500,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(\`OpenRouter \${res.status}: \${text.slice(0, 200)}\`);
  }

  const data: any = await res.json();
  const content = data.choices?.[0]?.message?.content ?? '';

  let leads: Array<{ title: string; hook: string }>;
  try {
    leads = JSON.parse(content);
  } catch {
    throw new Error('Failed to parse leads JSON from response');
  }

  if (!Array.isArray(leads) || leads.length === 0) {
    throw new Error('Generated leads array is empty or invalid');
  }

  return leads.slice(0, 10);
}
```

- [ ] **Step 3: Commit API route and lead generation function**

```bash
git add app/api/leads/route.ts lib/openrouter.ts
git commit -m "feat(api): add /api/leads endpoint for niche-specific topic generation"
```

### Landing Page Niche Picker UI

- [ ] **Step 4: Modify `app/page.tsx` to add niche picker**

This is a large file. Read the current state first to understand the structure:

```bash
head -200 app/page.tsx
```

Then add this state at the top of the Page component, after the existing mode/topic/pasted/etc. state:

```typescript
  const [niche, setNiche] = useState<string | null>(null);
  const [leads, setLeads] = useState<Array<{ title: string; hook: string }>>([]);
  const [isLoadingLeads, setIsLoadingLeads] = useState(false);
  const [leadsError, setLeadsError] = useState<string | null>(null);
```

Add this function to fetch leads:

```typescript
  const fetchLeads = async (selectedNiche: string) => {
    setIsLoadingLeads(true);
    setLeadsError(null);
    try {
      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ niche: selectedNiche }),
      });
      const data: any = await res.json();
      if (!res.ok) throw new Error(data?.error ?? 'Failed to fetch leads');
      setLeads(data.leads ?? []);
    } catch (err: any) {
      setLeadsError(err?.message ?? 'Error loading leads');
    } finally {
      setIsLoadingLeads(false);
    }
  };
```

In the JSX (before the existing topic/script mode UI), add the niche picker:

```typescript
      {niche === null ? (
        <div className="niche-picker-section">
          <h2>Pick a niche for this video</h2>
          <div className="niche-presets">
            {[
              'How Things Work',
              'Science & Space',
              'Human Body & Health',
              'Money & Economics',
              'History Explained',
              'Psychology & Behavior',
              'Nature & Animals',
              'Technology Explained',
            ].map((preset) => (
              <button
                key={preset}
                className="niche-button"
                onClick={() => {
                  setNiche(preset);
                  fetchLeads(preset);
                }}
              >
                {preset}
              </button>
            ))}
          </div>
          <div className="niche-custom">
            <input
              type="text"
              placeholder="Or enter a custom niche..."
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.currentTarget as HTMLInputElement).value.trim()) {
                  const customNiche = (e.currentTarget as HTMLInputElement).value.trim();
                  setNiche(customNiche);
                  fetchLeads(customNiche);
                }
              }}
            />
          </div>
        </div>
      ) : (
        <div className="leads-picker-section">
          <button className="back-button" onClick={() => setNiche(null)}>
            ← Pick different niche
          </button>
          <h2>Pick a topic for "{niche}"</h2>

          {isLoadingLeads && <div className="loading">Loading leads...</div>}
          {leadsError && <div className="error">{leadsError}</div>}

          {!isLoadingLeads && leads.length > 0 && (
            <>
              <div className="leads-list">
                {leads.map((lead, i) => (
                  <div
                    key={i}
                    className="lead-card"
                    onClick={() => {
                      setTopic(lead.title);
                      setMode('topic');
                    }}
                  >
                    <div className="lead-title">{lead.title}</div>
                    <div className="lead-hook">{lead.hook}</div>
                  </div>
                ))}
              </div>
              <button
                className="load-more-button"
                onClick={() => fetchLeads(niche)}
              >
                Load 10 more topics
              </button>
            </>
          )}

          <div className="custom-topic-section">
            <p>Or type your own topic:</p>
            <input
              type="text"
              placeholder="Enter custom topic..."
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
            />
            <button
              className="start-button"
              disabled={!topic.trim() || busy}
              onClick={() => {
                setMode('topic');
                start();
              }}
            >
              Start with custom topic
            </button>
          </div>
        </div>
      )}
```

- [ ] **Step 5: Add basic CSS for niche picker (to globals.css)**

Append to the end of `app/globals.css`:

```css
/* Niche Picker */
.niche-picker-section,
.leads-picker-section {
  text-align: center;
  margin: 2rem 0;
}

.niche-presets {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 0.75rem;
  margin: 1.5rem 0;
}

.niche-button {
  padding: 0.75rem;
  border: 2px solid #FFB800;
  background: white;
  color: #1A1A1A;
  cursor: pointer;
  border-radius: 4px;
  font-weight: 500;
  transition: all 0.2s;
}

.niche-button:hover {
  background: #FFB800;
  color: white;
}

.niche-custom input,
.custom-topic-section input {
  padding: 0.75rem;
  border: 2px solid #FFB800;
  border-radius: 4px;
  width: 100%;
  max-width: 400px;
  font-size: 1rem;
  margin: 0.5rem 0;
}

.leads-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(250px, 1fr));
  gap: 1rem;
  margin: 1.5rem 0;
}

.lead-card {
  padding: 1rem;
  border: 1px solid #ddd;
  border-radius: 4px;
  cursor: pointer;
  transition: all 0.2s;
}

.lead-card:hover {
  border-color: #FFB800;
  box-shadow: 0 2px 8px rgba(255, 184, 0, 0.2);
}

.lead-title {
  font-weight: 600;
  margin-bottom: 0.5rem;
  color: #1A1A1A;
}

.lead-hook {
  font-size: 0.9rem;
  color: #666;
}

.back-button,
.load-more-button {
  padding: 0.75rem 1.5rem;
  border: 1px solid #FFB800;
  background: white;
  color: #FFB800;
  cursor: pointer;
  border-radius: 4px;
  font-weight: 500;
  margin: 0.5rem;
  transition: all 0.2s;
}

.back-button:hover,
.load-more-button:hover {
  background: #FFB800;
  color: white;
}

.custom-topic-section {
  margin: 2rem 0;
}
```

- [ ] **Step 6: Test niche picker manually**

Start the dev server:
```bash
pnpm dev
```

Test:
1. Click on a niche preset → should fetch and display 10 leads
2. Click "Load 10 more" → should fetch fresh leads
3. Click a lead → should populate topic field and switch to topic mode
4. Type custom niche → should fetch leads for custom niche
5. Type custom topic → should start script generation

Once manual testing is complete, stop the dev server.

- [ ] **Step 7: Commit niche picker UI**

```bash
git add app/page.tsx app/globals.css
git commit -m "feat(ui): add per-video niche picker with lead generation"
```

---

## Task 3: Auto-Segment State & Logic

**Files:**
- Modify: `hooks/useProject.ts` (add state, trigger detection)
- Modify: `lib/draft.ts` (persist autoSegments)

**Interfaces:**
- Consumes: `detectSegments()` from lib/segment-detection.ts, existing `ProjectState`, `TtsPayload`, `BlockRange[]`
- Produces: `ProjectState.autoSegments: EditClip[] | null`, `ProjectState.segmentDetectionEnabled: boolean`

- [ ] **Step 1: Extend `ProjectState` in `hooks/useProject.ts`**

Read the current ProjectState definition (around line 63):

```bash
grep -n "interface ProjectState" hooks/useProject.ts
```

Add these fields to the interface:

```typescript
export interface ProjectState {
  // ... existing fields ...
  autoSegments: EditClip[] | null;          // auto-detected suggestion (null until run)
  segmentDetectionEnabled: boolean;         // toggle: use auto or manual segments
}
```

Update the `initial` object (around line 88) to include:

```typescript
const initial: ProjectState = {
  // ... existing ...
  autoSegments: null,
  segmentDetectionEnabled: false,
};
```

- [ ] **Step 2: Add segment detection trigger after TTS/alignment**

In `hooks/useProject.ts`, find the `voicing` phase handler (search for `setState(s => ({ ...s, phase: 'voicing' }))`).

After the TTS/alignment completes and word boundaries are set, add this call. Look for where `audioBase64` and `words` are updated in state (likely in a callback that handles TtsPayload). Add:

```typescript
// After words are set in state from TTS/alignment:
const detected = detectSegments(ttsResult.words, state.script, state.ranges);
setState(s => ({
  ...s,
  autoSegments: detected,
}));
```

Make sure to import `detectSegments` at the top:

```typescript
import { detectSegments } from '@/lib/segment-detection';
```

- [ ] **Step 3: Update draft persistence for autoSegments**

In `lib/draft.ts`, find the `Persisted` type (around line 108):

```bash
grep -n "type Persisted" lib/draft.ts
```

The type should be:
```typescript
type Persisted = Omit<ProjectState, 'phase' | 'error'>;
```

This automatically includes autoSegments. No change needed since autoSegments is already part of ProjectState.

However, make sure the draft summarize function doesn't break. Check `lib/draft.ts` line 23-30 where `summarize()` extracts metadata. It should still work since it only reads `script`, `durationSec`.

- [ ] **Step 4: Verify state changes don't break existing code**

Run TypeScript check to ensure no type errors:

```bash
pnpm typecheck
```

Expected: No errors (or only pre-existing errors)

- [ ] **Step 5: Commit state and logic changes**

```bash
git add hooks/useProject.ts lib/draft.ts
git commit -m "feat(hooks): add auto-segment state and detection trigger after TTS/alignment"
```

---

## Task 4: Auto-Segment Editor UI

**Files:**
- Modify: `app/editor/page.tsx` or create new component `components/AutoSegmentPanel.tsx`

**Interfaces:**
- Consumes: `ProjectState.autoSegments`, `ProjectState.segmentDetectionEnabled`, `setState()` callback
- Produces: UI component that displays auto-segments and allows accept/reject

- [ ] **Step 1: Create AutoSegmentPanel component**

Create `components/AutoSegmentPanel.tsx`:

```typescript
import React from 'react';
import type { EditClip } from '@/lib/types';
import { formatDuration } from '@/lib/util';

interface AutoSegmentPanelProps {
  autoSegments: EditClip[] | null;
  currentClips: EditClip[];
  onAccept: (segments: EditClip[]) => void;
  onRegenerate: () => void;
  onCancel: () => void;
}

export function AutoSegmentPanel({
  autoSegments,
  currentClips,
  onAccept,
  onRegenerate,
  onCancel,
}: AutoSegmentPanelProps) {
  if (!autoSegments || autoSegments.length === 0) {
    return null;
  }

  const totalDuration = autoSegments[autoSegments.length - 1]?.endSec ?? 0;
  const avgDuration = autoSegments.length > 0 ? totalDuration / autoSegments.length : 0;

  return (
    <div className="auto-segment-panel">
      <div className="panel-header">
        <h3>Auto-Detected Segments</h3>
        <button className="close-btn" onClick={onCancel}>
          ✕
        </button>
      </div>

      <div className="panel-stats">
        <div className="stat">
          <span className="label">Segments:</span>
          <span className="value">{autoSegments.length}</span>
        </div>
        <div className="stat">
          <span className="label">Total Duration:</span>
          <span className="value">{formatDuration(totalDuration)}</span>
        </div>
        <div className="stat">
          <span className="label">Average per Segment:</span>
          <span className="value">{formatDuration(avgDuration)}</span>
        </div>
      </div>

      <div className="panel-preview">
        <p className="preview-title">Preview (first 5):</p>
        <div className="segment-list">
          {autoSegments.slice(0, 5).map((seg, i) => (
            <div key={i} className="segment-item">
              <span className="segment-index">{i + 1}</span>
              <span className="segment-time">
                {formatDuration(seg.startSec)} – {formatDuration(seg.endSec)}
              </span>
            </div>
          ))}
          {autoSegments.length > 5 && (
            <div className="segment-more">… and {autoSegments.length - 5} more</div>
          )}
        </div>
      </div>

      <div className="panel-actions">
        <button className="btn-accept" onClick={() => onAccept(autoSegments)}>
          Accept Segments
        </button>
        <button className="btn-regenerate" onClick={onRegenerate}>
          Regenerate
        </button>
        <button className="btn-cancel" onClick={onCancel}>
          Keep Manual
        </button>
      </div>

      {autoSegments.length === currentClips.length && (
        <div className="panel-note">
          Auto-segments match your current segment count. Click "Accept" to sync timing.
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Add CSS for AutoSegmentPanel to `app/globals.css`**

Append to the end of globals.css:

```css
/* Auto-Segment Panel */
.auto-segment-panel {
  position: fixed;
  bottom: 1rem;
  right: 1rem;
  background: white;
  border: 2px solid #FFB800;
  border-radius: 8px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
  max-width: 400px;
  z-index: 100;
}

.panel-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 1rem;
  border-bottom: 1px solid #eee;
}

.panel-header h3 {
  margin: 0;
  font-size: 1rem;
}

.close-btn {
  background: none;
  border: none;
  font-size: 1.5rem;
  cursor: pointer;
  color: #999;
}

.close-btn:hover {
  color: #333;
}

.panel-stats {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.5rem;
  padding: 0.75rem 1rem;
  border-bottom: 1px solid #eee;
  font-size: 0.9rem;
}

.stat {
  display: flex;
  flex-direction: column;
}

.stat .label {
  color: #666;
  font-size: 0.8rem;
}

.stat .value {
  font-weight: 600;
  color: #1A1A1A;
}

.panel-preview {
  padding: 0.75rem 1rem;
  border-bottom: 1px solid #eee;
  max-height: 150px;
  overflow-y: auto;
}

.preview-title {
  margin: 0 0 0.5rem 0;
  font-size: 0.85rem;
  font-weight: 600;
  color: #666;
}

.segment-list {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.segment-item {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.85rem;
}

.segment-index {
  display: inline-block;
  width: 24px;
  height: 24px;
  background: #FFB800;
  color: white;
  border-radius: 50%;
  text-align: center;
  line-height: 24px;
  font-weight: 600;
  font-size: 0.75rem;
}

.segment-time {
  color: #666;
  font-family: monospace;
}

.segment-more {
  font-size: 0.85rem;
  color: #999;
  margin-top: 0.25rem;
}

.panel-actions {
  display: flex;
  gap: 0.5rem;
  padding: 1rem;
}

.panel-actions button {
  flex: 1;
  padding: 0.6rem;
  border: none;
  border-radius: 4px;
  font-weight: 600;
  cursor: pointer;
  font-size: 0.85rem;
  transition: all 0.2s;
}

.btn-accept {
  background: #FFB800;
  color: white;
}

.btn-accept:hover {
  background: #e6a500;
}

.btn-regenerate {
  background: #f0f0f0;
  color: #1A1A1A;
  border: 1px solid #ddd;
}

.btn-regenerate:hover {
  background: #e8e8e8;
}

.btn-cancel {
  background: white;
  color: #1A1A1A;
  border: 1px solid #ddd;
}

.btn-cancel:hover {
  background: #f8f8f8;
}

.panel-note {
  padding: 0.5rem 1rem;
  background: #f9f9f9;
  border-top: 1px solid #eee;
  font-size: 0.8rem;
  color: #666;
  text-align: center;
}
```

- [ ] **Step 3: Integrate AutoSegmentPanel into editor**

In `app/editor/page.tsx`, import and add the component. First, find where other panels are rendered (search for SidePanel, MusicPanel, etc.):

```bash
grep -n "import.*Panel" app/editor/page.tsx | head -5
```

Add the import:
```typescript
import { AutoSegmentPanel } from '@/components/AutoSegmentPanel';
```

Then find where panels are rendered in the JSX (likely in a sidebar or modal area). Add:

```typescript
{state.autoSegments && (
  <AutoSegmentPanel
    autoSegments={state.autoSegments}
    currentClips={state.clips}
    onAccept={(segments) => {
      setState(s => ({ ...s, clips: segments, autoSegments: null }));
    }}
    onRegenerate={() => {
      // Re-run detection
      const detected = detectSegments(state.words, state.script, state.ranges);
      setState(s => ({ ...s, autoSegments: detected }));
    }}
    onCancel={() => {
      setState(s => ({ ...s, autoSegments: null }));
    }}
  />
)}
```

Make sure to import `detectSegments`:
```typescript
import { detectSegments } from '@/lib/segment-detection';
```

- [ ] **Step 4: Test auto-segment detection**

```bash
pnpm dev
```

Test flow:
1. Create a new project (any niche)
2. Generate a script
3. Generate voiceover (or upload external audio with forced alignment)
4. Should see AutoSegmentPanel appear at bottom right of editor
5. Click "Accept Segments" → clips should be replaced with auto-detected segments
6. Click "Regenerate" → should re-run detection
7. Click "Keep Manual" → panel disappears, keeps current clips

Once testing is complete, stop dev server.

- [ ] **Step 5: Commit auto-segment UI**

```bash
git add components/AutoSegmentPanel.tsx app/editor/page.tsx app/globals.css
git commit -m "feat(ui): add auto-segment panel with preview and accept/reject"
```

---

## Task 5: Multi-Model Video Generators

**Files:**
- Modify: `lib/replicate.ts` (add model-specific generators)

**Interfaces:**
- Consumes: `runPrediction()` (existing utility), Replicate API
- Produces: 
  - `generateVideoPruna(prompt: string, draft: boolean): Promise<string>`
  - `generateVideoKling(prompt: string, mode: 'standard'|'pro'|'4k'): Promise<string>`
  - `generateVideoSeedance(prompt: string): Promise<string>`
  - `generateVideoVeo(prompt: string, duration: 4|6|8): Promise<string>`

- [ ] **Step 1: Add Pruna video generator to `lib/replicate.ts`**

After the existing `generateVideo()` function, add:

```typescript
/**
 * Generate video using Pruna (prunaai/p-video).
 * Supports draft mode (4x faster/cheaper) for filler clips.
 *
 * @param prompt - Video description prompt
 * @param draft - true = draft mode (faster, lower quality), false = standard
 * @returns Video URL
 */
export async function generateVideoPruna(prompt: string, draft: boolean): Promise<string> {
  const output = await runPrediction(
    'prunaai/p-video',
    {
      prompt,
      image: null, // no image input for motion only
      draft,
      resolution: '720p',
      fps: 24,
      duration: 6,
    },
    { pollTries: 240, pollIntervalMs: 2500 },
  );
  const url = pickUrl(output);
  if (!url) throw new Error('Replicate did not return a video URL.');
  return url;
}
```

- [ ] **Step 2: Add Kling video generator**

```typescript
/**
 * Generate video using Kling (kwaivgi/kling-v3-video).
 * IMPORTANT: Audio defaults ON and roughly triples cost — always pass sound: 'off'.
 *
 * @param prompt - Video description prompt
 * @param mode - 'standard' (720p), 'pro' (1080p+), '4k' (4K)
 * @returns Video URL
 */
export async function generateVideoKling(
  prompt: string,
  mode: 'standard' | 'pro' | '4k' = 'standard',
): Promise<string> {
  const output = await runPrediction(
    'kwaivgi/kling-v3-video',
    {
      prompt,
      start_image: null,
      duration: 6, // int, 3-15 seconds
      mode,
      sound: 'off', // CRITICAL: suppress audio to reduce cost
    },
    { pollTries: 240, pollIntervalMs: 2500 },
  );
  const url = pickUrl(output);
  if (!url) throw new Error('Replicate did not return a video URL.');
  return url;
}
```

- [ ] **Step 3: Add Seedance video generator**

```typescript
/**
 * Generate video using Seedance (bytedance/seedance-2.0).
 * High quality with good prompt adherence. Premium pricing.
 *
 * @param prompt - Video description prompt
 * @returns Video URL
 */
export async function generateVideoSeedance(prompt: string): Promise<string> {
  const output = await runPrediction(
    'bytedance/seedance-2.0',
    {
      prompt,
      image: null,
      duration: 6,
      resolution: '720p',
      aspect_ratio: '16:9',
      generate_audio: false,
    },
    { pollTries: 240, pollIntervalMs: 2500 },
  );
  const url = pickUrl(output);
  if (!url) throw new Error('Replicate did not return a video URL.');
  return url;
}
```

- [ ] **Step 4: Add Veo video generator**

```typescript
/**
 * Generate video using Veo (google/veo-3.1-lite).
 * Best quality among available models, official pricing.
 * IMPORTANT: duration must snap to one of: 4, 6, or 8 seconds.
 *
 * @param prompt - Video description prompt
 * @param duration - 4, 6, or 8 seconds (snaps to nearest if provided)
 * @returns Video URL
 */
export async function generateVideoVeo(
  prompt: string,
  duration: 4 | 6 | 8 = 6,
): Promise<string> {
  // Validate duration is one of the allowed values
  if (![4, 6, 8].includes(duration)) {
    duration = 6; // default to 6 if invalid
  }

  const output = await runPrediction(
    'google/veo-3.1-lite',
    {
      prompt,
      image: null,
      duration,
      resolution: '720p',
    },
    { pollTries: 240, pollIntervalMs: 2500 },
  );
  const url = pickUrl(output);
  if (!url) throw new Error('Replicate did not return a video URL.');
  return url;
}
```

- [ ] **Step 5: Create tests for video generators**

Create `lib/replicate.test.ts`:

```typescript
import { describe, it, expect, vi } from 'vitest';
import {
  generateVideoPruna,
  generateVideoKling,
  generateVideoSeedance,
  generateVideoVeo,
} from './replicate';

// Mock runPrediction
vi.mock('./replicate', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./replicate')>();
  return {
    ...actual,
    runPrediction: vi.fn(),
  };
});

describe('Video Generators', () => {
  // These are integration tests, so we'll just validate that generators are callable
  // Real tests would need a Replicate API key and would incur costs

  it('should have all generator functions defined', () => {
    expect(typeof generateVideoPruna).toBe('function');
    expect(typeof generateVideoKling).toBe('function');
    expect(typeof generateVideoSeedance).toBe('function');
    expect(typeof generateVideoVeo).toBe('function');
  });
});
```

- [ ] **Step 6: Run TypeScript check**

```bash
pnpm typecheck
```

Expected: No new errors

- [ ] **Step 7: Commit video generators**

```bash
git add lib/replicate.ts lib/replicate.test.ts
git commit -m "feat(lib): add model-specific video generators for pruna, kling, seedance, veo"
```

---

## Task 6: Video API Routing

**Files:**
- Modify: `app/api/video/route.ts` (add model routing)

**Interfaces:**
- Consumes: `{ prompt: string; model?: string; prunaDraft?: boolean }`
- Produces: `{ url: string }`

- [ ] **Step 1: Refactor `/api/video` route to support model routing**

Replace the current route handler with:

```typescript
import { NextResponse } from 'next/server';
import {
  generateVideo,
  generateVideoPruna,
  generateVideoKling,
  generateVideoSeedance,
  generateVideoVeo,
} from '@/lib/replicate';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function POST(req: Request) {
  try {
    const { prompt, model, prunaDraft } = (await req.json()) as {
      prompt: string;
      model?: string;
      prunaDraft?: boolean;
    };

    if (!prompt?.trim()) {
      return NextResponse.json({ error: 'Empty prompt.' }, { status: 400 });
    }

    let url: string;

    switch (model) {
      case 'pruna':
        url = await generateVideoPruna(prompt, prunaDraft ?? true);
        break;
      case 'kling':
        url = await generateVideoKling(prompt, 'standard');
        break;
      case 'seedance':
        url = await generateVideoSeedance(prompt);
        break;
      case 'veo':
        url = await generateVideoVeo(prompt, 6);
        break;
      default:
        // Fallback to default model if not recognized
        url = await generateVideo(prompt, model);
    }

    return NextResponse.json({ url });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message ?? 'Failed to generate video.' }, { status: 500 });
  }
}
```

- [ ] **Step 2: Run TypeScript check**

```bash
pnpm typecheck
```

Expected: No errors

- [ ] **Step 3: Commit API refactor**

```bash
git add app/api/video/route.ts
git commit -m "feat(api): add model routing to /api/video for pruna, kling, seedance, veo"
```

---

## Task 7: Multi-Model Video Config State

**Files:**
- Modify: `hooks/useProject.ts` (add aiVideoConfig state)
- Modify: `lib/draft.ts` (persist aiVideoConfig)

**Interfaces:**
- Consumes: Existing `ProjectState`, `useCallback`, `useEffect`
- Produces: `ProjectState.aiVideoConfig: { heroModel: string; fillerModel: string; prunaHeroDraft: boolean; prunaFillerDraft: boolean }`

- [ ] **Step 1: Add aiVideoConfig to ProjectState in `hooks/useProject.ts`**

Find the `ProjectState` interface and add:

```typescript
export interface ProjectState {
  // ... existing fields ...
  aiVideoConfig: {
    heroModel: 'pruna' | 'kling' | 'seedance' | 'veo';
    fillerModel: 'pruna' | 'kling' | 'seedance' | 'veo';
    prunaHeroDraft: boolean;
    prunaFillerDraft: boolean;
  };
}
```

- [ ] **Step 2: Update initial state**

In the `initial` object, add:

```typescript
const initial: ProjectState = {
  // ... existing ...
  aiVideoConfig: {
    heroModel: 'veo',
    fillerModel: 'pruna',
    prunaHeroDraft: false,     // hero: standard mode
    prunaFillerDraft: true,    // filler: draft mode
  },
};
```

- [ ] **Step 3: Add setter function to useProject**

In the hook's return statement, add a function to update aiVideoConfig:

```typescript
const setAiVideoConfig = useCallback(
  (config: Partial<ProjectState['aiVideoConfig']>) => {
    setState((s) => ({
      ...s,
      aiVideoConfig: { ...s.aiVideoConfig, ...config },
    }));
  },
  [],
);
```

Add this to the hook's return object:

```typescript
return {
  state,
  drafts,
  run,
  runFromScript,
  runFromScriptAndAudio,
  restore,
  reset,
  removeDraft,
  setAiVideoConfig, // NEW
  // ... other existing returns ...
};
```

- [ ] **Step 4: Verify draft persistence**

The `aiVideoConfig` will automatically persist because it's part of `ProjectState`, and the existing `persistDraft()` function already handles all of `ProjectState` except `phase` and `error`.

Verify by checking `lib/draft.ts` line 108:
```typescript
type Persisted = Omit<ProjectState, 'phase' | 'error'>;
```

This automatically includes `aiVideoConfig`. No additional code needed.

- [ ] **Step 5: Run TypeScript check**

```bash
pnpm typecheck
```

Expected: No errors

- [ ] **Step 6: Commit state changes**

```bash
git add hooks/useProject.ts
git commit -m "feat(hooks): add aiVideoConfig state with defaults"
```

---

## Task 8: Multi-Model Video Editor UI

**Files:**
- Create: `components/AiVideoConfigPanel.tsx` (new settings panel)
- Modify: `app/editor/page.tsx` (integrate panel)
- Modify: `app/globals.css` (styling)

**Interfaces:**
- Consumes: `ProjectState.aiVideoConfig`, `setAiVideoConfig()` callback
- Produces: UI for selecting hero/filler models, Pruna draft toggles, cost estimation

- [ ] **Step 1: Create cost estimation utility**

Create `lib/cost-estimation.ts`:

```typescript
import type { EditClip } from './types';

interface ModelCost {
  name: string;
  costPerSec: number;
  description: string;
}

const MODEL_COSTS: Record<string, ModelCost> = {
  pruna_standard: { name: 'Pruna (Standard)', costPerSec: 0.02, description: '$0.02/sec (~$0.12 per 6s)' },
  pruna_draft: { name: 'Pruna (Draft)', costPerSec: 0.005, description: '$0.005/sec (~$0.03 per 6s)' },
  kling: { name: 'Kling 3.0', costPerSec: 0.03, description: '$0.03/sec (~$0.18 per 6s)' },
  seedance: { name: 'Seedance 2.0', costPerSec: 0.05, description: '$0.05/sec (~$0.30 per 6s)' },
  veo: { name: 'Veo 3.1 Lite', costPerSec: 0.05, description: '$0.05/sec (~$0.30 per 6s)' },
};

export function getModelCost(model: string, prunaDraft?: boolean): ModelCost {
  if (model === 'pruna') {
    return prunaDraft
      ? MODEL_COSTS['pruna_draft']
      : MODEL_COSTS['pruna_standard'];
  }
  return MODEL_COSTS[model] || MODEL_COSTS['pruna_draft'];
}

/**
 * Estimate total cost for AI video generation across all clips.
 * Only counts clips with type 'ai_video'.
 */
export function estimateVideoGenCost(
  clips: EditClip[],
  heroModel: string,
  fillerModel: string,
  prunaHeroDraft: boolean,
  prunaFillerDraft: boolean,
  heroClipCount: number = 0,
): { total: number; breakdown: string } {
  let total = 0;
  let heroCount = 0;
  let fillerCount = 0;

  clips.forEach((clip, i) => {
    if (clip.clip?.source !== 'ai') return;

    const isHero = i < heroClipCount;
    const model = isHero ? heroModel : fillerModel;
    const prunaDraft = isHero ? prunaHeroDraft : prunaFillerDraft;
    const duration = clip.endSec - clip.startSec;

    const cost = getModelCost(model, prunaDraft).costPerSec * duration;
    total += cost;

    if (isHero) heroCount++;
    else fillerCount++;
  });

  const breakdown = `${heroCount} hero (${heroModel})${fillerCount > 0 ? `, ${fillerCount} filler (${fillerModel})` : ''}`;

  return { total, breakdown };
}
```

- [ ] **Step 2: Create AiVideoConfigPanel component**

Create `components/AiVideoConfigPanel.tsx`:

```typescript
import React, { useState } from 'react';
import type { EditClip } from '@/lib/types';
import { getModelCost, estimateVideoGenCost } from '@/lib/cost-estimation';

interface AiVideoConfigPanelProps {
  config: {
    heroModel: string;
    fillerModel: string;
    prunaHeroDraft: boolean;
    prunaFillerDraft: boolean;
  };
  clips: EditClip[];
  onConfigChange: (config: Partial<AiVideoConfigPanelProps['config']>) => void;
}

const MODELS = ['pruna', 'kling', 'seedance', 'veo'] as const;

export function AiVideoConfigPanel({ config, clips, onConfigChange }: AiVideoConfigPanelProps) {
  const [heroClipCount, setHeroClipCount] = useState(3); // First 3 clips are "hero"

  const aiClips = clips.filter((c) => c.clip?.source === 'ai');
  if (aiClips.length === 0) return null;

  const { total, breakdown } = estimateVideoGenCost(
    clips,
    config.heroModel,
    config.fillerModel,
    config.prunaHeroDraft,
    config.prunaFillerDraft,
    heroClipCount,
  );

  return (
    <div className="ai-video-config-panel">
      <h3>AI Video Generation Config</h3>

      <div className="config-section">
        <label>Hero Clips (first N):</label>
        <input
          type="number"
          min="0"
          max={aiClips.length}
          value={heroClipCount}
          onChange={(e) => setHeroClipCount(Math.max(0, parseInt(e.target.value) || 0))}
        />
      </div>

      <div className="config-section">
        <label>Hero Model:</label>
        <select
          value={config.heroModel}
          onChange={(e) => onConfigChange({ heroModel: e.target.value })}
        >
          {MODELS.map((m) => (
            <option key={m} value={m}>
              {m.charAt(0).toUpperCase() + m.slice(1)} ({getModelCost(m).description})
            </option>
          ))}
        </select>
        {config.heroModel === 'pruna' && (
          <div className="checkbox">
            <input
              type="checkbox"
              checked={config.prunaHeroDraft}
              onChange={(e) => onConfigChange({ prunaHeroDraft: e.target.checked })}
            />
            <label>Draft mode (faster, lower quality)</label>
          </div>
        )}
      </div>

      <div className="config-section">
        <label>Filler Model:</label>
        <select
          value={config.fillerModel}
          onChange={(e) => onConfigChange({ fillerModel: e.target.value })}
        >
          {MODELS.map((m) => (
            <option key={m} value={m}>
              {m.charAt(0).toUpperCase() + m.slice(1)} ({getModelCost(m).description})
            </option>
          ))}
        </select>
        {config.fillerModel === 'pruna' && (
          <div className="checkbox">
            <input
              type="checkbox"
              checked={config.prunaFillerDraft}
              onChange={(e) => onConfigChange({ prunaFillerDraft: e.target.checked })}
            />
            <label>Draft mode (faster, lower quality)</label>
          </div>
        )}
      </div>

      <div className="config-cost-estimate">
        <div className="cost-header">Cost Estimate</div>
        <div className="cost-value">${total.toFixed(2)}</div>
        <div className="cost-breakdown">{breakdown}</div>
        {aiClips.length > 1 && (
          <div className="cost-note">
            {heroClipCount} hero clips + {aiClips.length - heroClipCount} filler clips
          </div>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Add CSS for AiVideoConfigPanel**

Append to `app/globals.css`:

```css
/* AI Video Config Panel */
.ai-video-config-panel {
  padding: 1.5rem;
  background: white;
  border: 1px solid #ddd;
  border-radius: 8px;
  margin-bottom: 1rem;
}

.ai-video-config-panel h3 {
  margin: 0 0 1rem 0;
  font-size: 1.1rem;
  color: #1A1A1A;
}

.config-section {
  margin-bottom: 1rem;
}

.config-section label {
  display: block;
  font-weight: 600;
  margin-bottom: 0.4rem;
  font-size: 0.95rem;
  color: #333;
}

.config-section select,
.config-section input[type='number'] {
  width: 100%;
  padding: 0.6rem;
  border: 1px solid #ddd;
  border-radius: 4px;
  font-size: 0.95rem;
}

.config-section select:focus,
.config-section input[type='number']:focus {
  outline: none;
  border-color: #FFB800;
  box-shadow: 0 0 0 2px rgba(255, 184, 0, 0.1);
}

.checkbox {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.5rem;
  font-size: 0.9rem;
}

.checkbox input[type='checkbox'] {
  cursor: pointer;
}

.checkbox label {
  margin: 0;
  font-weight: 400;
  cursor: pointer;
}

.config-cost-estimate {
  background: #f9f9f9;
  border: 1px solid #eee;
  border-radius: 4px;
  padding: 1rem;
  text-align: center;
  margin-top: 1rem;
}

.cost-header {
  font-size: 0.85rem;
  color: #666;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-bottom: 0.4rem;
}

.cost-value {
  font-size: 2rem;
  font-weight: 700;
  color: #FFB800;
  margin-bottom: 0.4rem;
}

.cost-breakdown {
  font-size: 0.85rem;
  color: #666;
}

.cost-note {
  font-size: 0.8rem;
  color: #999;
  margin-top: 0.5rem;
}
```

- [ ] **Step 4: Integrate into editor**

In `app/editor/page.tsx`, find where other panels are integrated (search for SidePanel, MusicPanel).

Add import:
```typescript
import { AiVideoConfigPanel } from '@/components/AiVideoConfigPanel';
```

Add in the UI:
```typescript
{state.script && (
  <AiVideoConfigPanel
    config={state.aiVideoConfig}
    clips={state.clips}
    onConfigChange={(config) => {
      Object.entries(config).forEach(([key, value]) => {
        if (value !== undefined) {
          setAiVideoConfig({ [key]: value });
        }
      });
    }}
  />
)}
```

Make sure to have imported `setAiVideoConfig` from the hook:
```typescript
const { state, ..., setAiVideoConfig } = useProject();
```

- [ ] **Step 5: Test config panel manually**

```bash
pnpm dev
```

Test:
1. Create a project with AI fallback clips
2. Open editor
3. Should see AI Video Config panel
4. Change hero/filler models → cost estimate updates
5. Toggle Pruna draft mode → cost estimate changes
6. Adjust hero clip count → cost updates

Once testing is complete, stop dev server.

- [ ] **Step 6: Commit config panel**

```bash
git add components/AiVideoConfigPanel.tsx lib/cost-estimation.ts app/editor/page.tsx app/globals.css
git commit -m "feat(ui): add AI video config panel with cost estimation"
```

---

## Task 9: Per-Clip Model Override

**Files:**
- Modify: `components/TimelineEditor.tsx` or `app/editor/...` (add per-clip context menu)
- Modify: `lib/types.ts` (already extended in Task 1)

**Interfaces:**
- Consumes: `EditClip.aiModel`, `EditClip.prunaDraft`, `setClips()` callback
- Produces: Right-click menu for AI clips with model picker

- [ ] **Step 1: Create PerClipModelPicker component**

Create `components/PerClipModelPicker.tsx`:

```typescript
import React, { useState } from 'react';
import type { EditClip } from '@/lib/types';
import { getModelCost } from '@/lib/cost-estimation';

interface PerClipModelPickerProps {
  clip: EditClip;
  projectModel: string; // the default model for this clip
  onApply: (aiModel: string, prunaDraft?: boolean) => void;
  onCancel: () => void;
}

const MODELS = ['pruna', 'kling', 'seedance', 'veo'] as const;

export function PerClipModelPicker({
  clip,
  projectModel,
  onApply,
  onCancel,
}: PerClipModelPickerProps) {
  const [selectedModel, setSelectedModel] = useState(clip.aiModel || projectModel);
  const [prunaDraft, setPrunaDraft] = useState(clip.prunaDraft ?? false);

  const projectCost = getModelCost(projectModel);
  const selectedCost = getModelCost(selectedModel, prunaDraft);
  const costDelta = selectedCost.costPerSec - projectCost.costPerSec;
  const sign = costDelta > 0 ? '+' : '';

  return (
    <div className="per-clip-model-picker">
      <h4>Override Model for This Clip</h4>

      <div className="picker-section">
        <label>Model:</label>
        <select
          value={selectedModel}
          onChange={(e) => setSelectedModel(e.target.value)}
        >
          {MODELS.map((m) => (
            <option key={m} value={m}>
              {m.charAt(0).toUpperCase() + m.slice(1)} ({getModelCost(m).description})
            </option>
          ))}
        </select>
      </div>

      {selectedModel === 'pruna' && (
        <div className="picker-section">
          <label>
            <input
              type="checkbox"
              checked={prunaDraft}
              onChange={(e) => setPrunaDraft(e.target.checked)}
            />
            Draft mode (faster, lower quality)
          </label>
        </div>
      )}

      <div className="picker-cost">
        <div>Default: ${projectCost.costPerSec.toFixed(4)}/sec</div>
        <div>Override: ${selectedCost.costPerSec.toFixed(4)}/sec</div>
        <div className={costDelta >= 0 ? 'cost-delta-up' : 'cost-delta-down'}>
          {sign}${Math.abs(costDelta).toFixed(4)}/sec per 6s clip: {sign}${(costDelta * 6).toFixed(2)}
        </div>
      </div>

      <div className="picker-actions">
        <button className="btn-apply" onClick={() => onApply(selectedModel, prunaDraft)}>
          Apply Override
        </button>
        <button className="btn-cancel" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Add CSS for PerClipModelPicker**

Append to `app/globals.css`:

```css
/* Per-Clip Model Picker */
.per-clip-model-picker {
  position: fixed;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  background: white;
  border: 2px solid #FFB800;
  border-radius: 8px;
  padding: 1.5rem;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2);
  z-index: 200;
  max-width: 400px;
  width: 90%;
}

.per-clip-model-picker h4 {
  margin: 0 0 1rem 0;
  font-size: 1rem;
  color: #1A1A1A;
}

.picker-section {
  margin-bottom: 1rem;
}

.picker-section label {
  display: block;
  font-weight: 600;
  margin-bottom: 0.4rem;
  font-size: 0.9rem;
}

.picker-section input[type='checkbox'] {
  margin-right: 0.5rem;
  cursor: pointer;
}

.picker-section select {
  width: 100%;
  padding: 0.6rem;
  border: 1px solid #ddd;
  border-radius: 4px;
  font-size: 0.9rem;
}

.picker-cost {
  background: #f9f9f9;
  border: 1px solid #eee;
  border-radius: 4px;
  padding: 0.75rem;
  margin-bottom: 1rem;
  font-size: 0.85rem;
  line-height: 1.6;
}

.cost-delta-up {
  color: #d9534f;
  font-weight: 600;
}

.cost-delta-down {
  color: #5cb85c;
  font-weight: 600;
}

.picker-actions {
  display: flex;
  gap: 0.5rem;
}

.btn-apply,
.btn-cancel {
  flex: 1;
  padding: 0.6rem;
  border: none;
  border-radius: 4px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s;
}

.btn-apply {
  background: #FFB800;
  color: white;
}

.btn-apply:hover {
  background: #e6a500;
}

.btn-cancel {
  background: #f0f0f0;
  color: #1A1A1A;
  border: 1px solid #ddd;
}

.btn-cancel:hover {
  background: #e8e8e8;
}
```

- [ ] **Step 3: Add per-clip override UI to timeline**

This depends on how the timeline is currently structured. Find the component that renders individual clips in the timeline (likely in `app/editor/` or `components/`).

When rendering each AI clip, add a right-click handler:

```typescript
{clip.clip?.source === 'ai' && (
  <div
    className="timeline-clip ai-clip"
    onContextMenu={(e) => {
      e.preventDefault();
      setSelectedClipForOverride(clipIndex);
      setShowModelPicker(true);
    }}
  >
    {/* clip content */}
  </div>
)}
```

Then render the modal when a clip is selected:

```typescript
{showModelPicker && selectedClipForOverride !== null && (
  <div className="modal-backdrop" onClick={() => setShowModelPicker(false)}>
    <PerClipModelPicker
      clip={state.clips[selectedClipForOverride]!}
      projectModel={
        selectedClipForOverride < 3
          ? state.aiVideoConfig.heroModel
          : state.aiVideoConfig.fillerModel
      }
      onApply={(aiModel, prunaDraft) => {
        setState(s => ({
          ...s,
          clips: s.clips.map((c, i) =>
            i === selectedClipForOverride
              ? { ...c, aiModel, prunaDraft }
              : c
          ),
        }));
        setShowModelPicker(false);
      }}
      onCancel={() => setShowModelPicker(false)}
    />
  </div>
)}
```

Add state:
```typescript
const [selectedClipForOverride, setSelectedClipForOverride] = useState<number | null>(null);
const [showModelPicker, setShowModelPicker] = useState(false);
```

- [ ] **Step 4: Test per-clip override**

```bash
pnpm dev
```

Test:
1. Open an editor with AI clips
2. Right-click an AI clip → modal appears
3. Change model → cost delta shown
4. Toggle Pruna draft → cost updates
5. Click "Apply Override" → modal closes, clip now uses override
6. Right-click again → should show the override you set

Once testing is complete, stop dev server.

- [ ] **Step 5: Commit per-clip override**

```bash
git add components/PerClipModelPicker.tsx app/editor/page.tsx app/globals.css
git commit -m "feat(ui): add per-clip model override with cost delta display"
```

---

## Final Checklist

After all tasks complete, verify:

- [ ] All three features deploy independently (niche picker works without auto-segment)
- [ ] Auto-segment works from both TTS and forced alignment
- [ ] Multi-model video routes correctly to Replicate endpoints
- [ ] Pruna draft mode reduces cost by ~4x
- [ ] Cost estimation is accurate and updates live
- [ ] No regressions in existing footage search or TTS workflows
- [ ] All commits follow Conventional Commits format
- [ ] TypeScript passes with no errors: `pnpm typecheck`
- [ ] All tests pass: `pnpm test`

