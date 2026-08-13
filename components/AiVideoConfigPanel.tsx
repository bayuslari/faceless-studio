'use client';

import { Cpu } from 'lucide-react';
import type { EditClip } from '@/lib/types';
import { getModelCost, estimateVideoGenCost } from '@/lib/cost-estimation';
import SidePanel from './SidePanel';

export type AiModel = 'pruna' | 'kling' | 'seedance' | 'veo';

export interface AiVideoConfig {
  heroModel: AiModel;
  fillerModel: AiModel;
  prunaHeroDraft: boolean;
  prunaFillerDraft: boolean;
}

interface AiVideoConfigPanelProps {
  config: AiVideoConfig;
  clips: EditClip[];
  heroClipCount: number;
  onHeroClipCountChange: (n: number) => void;
  onConfigChange: (config: Partial<AiVideoConfig>) => void;
}

const MODELS = ['pruna', 'kling', 'seedance', 'veo'] as const;

export default function AiVideoConfigPanel({
  config,
  clips,
  heroClipCount,
  onHeroClipCountChange,
  onConfigChange,
}: AiVideoConfigPanelProps) {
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
    <SidePanel
      icon={<Cpu size={12} />}
      title="AI video generation"
      status={`$${total.toFixed(2)}`}
    >
      <div className="ai-video-config-panel">
        <label className="field">
          <span>
            Hero clips (first N) <em>{heroClipCount}</em>
          </span>
          <input
            type="number"
            min={0}
            max={aiClips.length}
            value={heroClipCount}
            onChange={(e) => onHeroClipCountChange(Math.max(0, parseInt(e.target.value, 10) || 0))}
          />
        </label>

        <div className="config-section">
          <label className="field">
            <span>Hero model</span>
            <select
              value={config.heroModel}
              onChange={(e) => onConfigChange({ heroModel: e.target.value as AiModel })}
            >
              {MODELS.map((m) => (
                <option key={m} value={m}>
                  {m.charAt(0).toUpperCase() + m.slice(1)} — {getModelCost(m).description}
                </option>
              ))}
            </select>
          </label>
          {config.heroModel === 'pruna' && (
            <label className="checkbox">
              <input
                type="checkbox"
                checked={config.prunaHeroDraft}
                onChange={(e) => onConfigChange({ prunaHeroDraft: e.target.checked })}
              />
              Draft mode (faster, lower quality)
            </label>
          )}
        </div>

        <div className="config-section">
          <label className="field">
            <span>Filler model</span>
            <select
              value={config.fillerModel}
              onChange={(e) => onConfigChange({ fillerModel: e.target.value as AiModel })}
            >
              {MODELS.map((m) => (
                <option key={m} value={m}>
                  {m.charAt(0).toUpperCase() + m.slice(1)} — {getModelCost(m).description}
                </option>
              ))}
            </select>
          </label>
          {config.fillerModel === 'pruna' && (
            <label className="checkbox">
              <input
                type="checkbox"
                checked={config.prunaFillerDraft}
                onChange={(e) => onConfigChange({ prunaFillerDraft: e.target.checked })}
              />
              Draft mode (faster, lower quality)
            </label>
          )}
        </div>

        <div className="config-cost-estimate">
          <div className="cost-header">Cost estimate</div>
          <div className="cost-value">${total.toFixed(2)}</div>
          <div className="cost-breakdown muted">{breakdown}</div>
        </div>
      </div>
    </SidePanel>
  );
}
