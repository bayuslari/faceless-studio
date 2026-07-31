'use client';

import { useState } from 'react';
import { Copy, Check, Sparkles, Tag } from 'lucide-react';
import type { SeoMetadata, VideoScript } from '@/lib/types';
import SidePanel from './SidePanel';

interface Props {
  script: VideoScript;
  seo: SeoMetadata | null;
  claudeReady: boolean;
  onGenerate: (script: VideoScript) => Promise<void>;
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      className="seo-copy"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1200);
      }}
      title="Copy to clipboard"
    >
      {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

export default function SeoPanel({ script, seo, claudeReady, onGenerate }: Props) {
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const generate = async () => {
    setGenerating(true);
    setError(null);
    try {
      await onGenerate(script);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to generate SEO metadata.');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <SidePanel icon={<Tag size={12} />} title="SEO metadata" status={seo ? 'Ready' : 'Not generated'}>
      <button
        className="ai-gen"
        disabled={generating || !claudeReady}
        title={claudeReady ? '' : 'Set ANTHROPIC_API_KEY first'}
        onClick={generate}
      >
        <Sparkles size={14} /> {generating ? 'Generating…' : seo ? 'Regenerate' : 'Generate title, description & tags'}
      </button>
      {error && <p className="seo-error">{error}</p>}

      {seo && (
        <>
          <div className="field seo-field">
            <span>Title options</span>
            <div className="seo-titles">
              {seo.titles.map((title, i) => (
                <div key={i} className="seo-title-row">
                  <span className="seo-title-text">{title}</span>
                  <CopyButton text={title} />
                </div>
              ))}
            </div>
          </div>

          <div className="field seo-field">
            <span>Description</span>
            <div className="seo-block">
              <p className="seo-description">{seo.description}</p>
              <CopyButton text={seo.description} />
            </div>
          </div>

          <div className="field seo-field">
            <span>Tags</span>
            <div className="seo-block">
              <div className="seo-tags">
                {seo.tags.map((tag) => (
                  <span key={tag} className="seo-tag">
                    {tag}
                  </span>
                ))}
              </div>
              <CopyButton text={seo.tags.join(', ')} />
            </div>
          </div>
        </>
      )}
    </SidePanel>
  );
}
