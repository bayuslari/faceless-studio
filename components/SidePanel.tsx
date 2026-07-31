'use client';

import { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

interface Props {
  icon: ReactNode;
  title: string;
  /** Short always-visible status, shown next to the chevron even while collapsed (e.g. current track, duration). */
  status?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}

/**
 * Shared collapsible sidebar panel shell. Everything except the header lives
 * inside the toggled body — no content should ever render outside `open`,
 * or the header's collapsed state stops being trustworthy.
 */
export default function SidePanel({ icon, title, status, defaultOpen = false, children }: Props) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="panel">
      <button type="button" className="panel-head" onClick={() => setOpen((o) => !o)}>
        <span className="panel-head-label">
          <span className="panel-icon">{icon}</span>
          {title}
        </span>
        <span className="panel-head-right">
          {status && <span className="panel-status">{status}</span>}
          <ChevronDown className={`chev${open ? ' open' : ''}`} size={16} />
        </span>
      </button>
      {open && <div className="panel-body">{children}</div>}
    </div>
  );
}
