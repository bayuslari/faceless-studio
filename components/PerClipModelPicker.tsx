'use client';

import { useState } from 'react';
import type { EditClip } from '@/lib/types';
import { getModelCost } from '@/lib/cost-estimation';

interface PerClipModelPickerProps {
  clip: EditClip;
  projectModel: string;
  onApply: (aiModel: string, prunaDraft?: boolean) => void;
  onCancel: () => void;
}

const MODELS = ['pruna', 'kling', 'seedance', 'veo'] as const;

export default function PerClipModelPicker({
  clip,
  projectModel,
  onApply,
  onCancel,
}: PerClipModelPickerProps) {
  const [selectedModel, setSelectedModel] = useState(clip.aiModel || projectModel);
  const [prunaDraft, setPrunaDraft] = useState(clip.prunaDraft ?? false);

  const duration = Math.max(0, clip.endSec - clip.startSec);
  const projectCost = getModelCost(projectModel);
  const selectedCost = getModelCost(selectedModel, prunaDraft);
  const costDelta = selectedCost.costPerSec - projectCost.costPerSec;
  const sign = costDelta > 0 ? '+' : costDelta < 0 ? '−' : '';

  return (
    <div className="per-clip-model-picker" onClick={(e) => e.stopPropagation()}>
      <h4>Override model for this clip</h4>

      <div className="picker-section">
        <label className="field">
          <span>Model</span>
          <select value={selectedModel} onChange={(e) => setSelectedModel(e.target.value)}>
            {MODELS.map((m) => (
              <option key={m} value={m}>
                {m.charAt(0).toUpperCase() + m.slice(1)} — {getModelCost(m).description}
              </option>
            ))}
          </select>
        </label>
      </div>

      {selectedModel === 'pruna' && (
        <div className="picker-section">
          <label className="checkbox">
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
        <div className="picker-cost-row">
          <span className="muted">Default</span>
          <span>${projectCost.costPerSec.toFixed(4)}/sec</span>
        </div>
        <div className="picker-cost-row">
          <span className="muted">Override</span>
          <span>${selectedCost.costPerSec.toFixed(4)}/sec</span>
        </div>
        <div className={`picker-cost-delta ${costDelta > 0 ? 'cost-delta-up' : costDelta < 0 ? 'cost-delta-down' : ''}`}>
          {sign}${Math.abs(costDelta).toFixed(4)}/sec · this clip ({duration.toFixed(1)}s): {sign}$
          {Math.abs(costDelta * duration).toFixed(2)}
        </div>
      </div>

      <div className="picker-actions">
        <button className="btn-apply" onClick={() => onApply(selectedModel, selectedModel === 'pruna' ? prunaDraft : undefined)}>
          Apply override
        </button>
        <button className="btn-cancel" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
