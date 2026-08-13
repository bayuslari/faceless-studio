'use client';

import type { EditClip } from '@/lib/types';
import { formatDuration } from '@/lib/util';

interface AutoSegmentPanelProps {
  autoSegments: EditClip[] | null;
  currentClips: EditClip[];
  onAccept: (segments: EditClip[]) => void;
  onRegenerate: () => void;
  onCancel: () => void;
}

export default function AutoSegmentPanel({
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
        <button className="close-btn" onClick={onCancel} aria-label="Dismiss">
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
          Auto-segments match your current segment count. Click &quot;Accept&quot; to sync timing.
        </div>
      )}
    </div>
  );
}
