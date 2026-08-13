import type { EditClip } from './types';

export interface ModelCost {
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

/** Look up per-second cost for a model, resolving Pruna's draft/standard split. */
export function getModelCost(model: string, prunaDraft?: boolean): ModelCost {
  if (model === 'pruna') {
    return prunaDraft ? MODEL_COSTS['pruna_draft'] : MODEL_COSTS['pruna_standard'];
  }
  return MODEL_COSTS[model] || MODEL_COSTS['pruna_draft'];
}

/**
 * Estimate total AI video generation cost across all `ai`-sourced clips.
 * The first `heroClipCount` clips (by timeline order) use the hero model/draft
 * settings, the rest use filler — per-clip `aiModel`/`prunaDraft` overrides win
 * when set, since those represent an explicit user choice for that clip.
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
    const model = clip.aiModel ?? (isHero ? heroModel : fillerModel);
    const prunaDraft = clip.aiModel != null ? clip.prunaDraft ?? false : isHero ? prunaHeroDraft : prunaFillerDraft;
    const duration = clip.endSec - clip.startSec;

    const cost = getModelCost(model, prunaDraft).costPerSec * duration;
    total += cost;

    if (isHero) heroCount++;
    else fillerCount++;
  });

  const breakdown = `${heroCount} hero (${heroModel})${fillerCount > 0 ? `, ${fillerCount} filler (${fillerModel})` : ''}`;
  return { total, breakdown };
}
