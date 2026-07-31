'use client';

import { useRef, useState } from 'react';
import { Copy, Check, Download, Image as ImageIcon, Sparkles, Upload } from 'lucide-react';
import type { ThumbnailOverlay, ThumbnailState, VideoScript } from '@/lib/types';
import { canvasSafeSrc, compositeThumbnail } from '@/lib/thumbnail';
import SidePanel from './SidePanel';

interface Props {
  script: VideoScript;
  thumbnailPrompt: string;
  thumbnail: ThumbnailState | null;
  claudeReady: boolean;
  replicateReady: boolean;
  onGeneratePrompt: (script: VideoScript) => Promise<void>;
  onGenerateImage: (prompt: string, titleForDefault: string, provider: 'free' | 'paid') => Promise<void>;
  onSetImage: (imageUrl: string, titleForDefault: string) => void;
  onUpdateOverlay: (patch: Partial<ThumbnailOverlay>) => void;
}

const V_ALIGNS: ThumbnailOverlay['vAlign'][] = ['top', 'middle', 'bottom'];
const H_ALIGNS: ThumbnailOverlay['hAlign'][] = ['left', 'center', 'right'];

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
    >
      {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

export default function ThumbnailPanel({
  script,
  thumbnailPrompt,
  thumbnail,
  claudeReady,
  replicateReady,
  onGeneratePrompt,
  onGenerateImage,
  onSetImage,
  onUpdateOverlay,
}: Props) {
  const [busy, setBusy] = useState<'prompt' | 'image' | 'download' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [imageProvider, setImageProvider] = useState<'free' | 'paid'>(replicateReady ? 'paid' : 'free');
  const fileRef = useRef<HTMLInputElement>(null);

  const runPrompt = async () => {
    setBusy('prompt');
    setError(null);
    try {
      await onGeneratePrompt(script);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to generate prompt.');
    } finally {
      setBusy(null);
    }
  };

  const runImage = async () => {
    setBusy('image');
    setError(null);
    try {
      await onGenerateImage(thumbnailPrompt || script.title, script.title, imageProvider);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to generate thumbnail image.');
    } finally {
      setBusy(null);
    }
  };

  const onUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => onSetImage(String(reader.result), script.title);
    reader.readAsDataURL(file);
  };

  const downloadPng = async () => {
    if (!thumbnail) return;
    setBusy('download');
    setError(null);
    try {
      const dataUrl = await compositeThumbnail(thumbnail.imageUrl, thumbnail.overlay);
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${script.title.replace(/[^\w-]+/g, '_').slice(0, 60)}_thumbnail.png`;
      a.click();
    } catch (err: any) {
      setError(err?.message ?? 'Failed to render thumbnail.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <SidePanel
      icon={<ImageIcon size={12} />}
      title="Thumbnail"
      status={thumbnail ? 'Ready' : thumbnailPrompt ? 'Prompt ready' : 'Not generated'}
    >
      <button
        className="ai-gen"
        disabled={busy !== null || !claudeReady}
        title={claudeReady ? '' : 'Set ANTHROPIC_API_KEY first'}
        onClick={runPrompt}
      >
        <Sparkles size={14} /> {busy === 'prompt' ? 'Writing prompt…' : 'Generate image prompt'}
      </button>

      {error && <p className="seo-error">{error}</p>}

      {thumbnailPrompt && (
        <div className="field seo-field">
          <span>Prompt (paste into Gemini/ChatGPT, or use below)</span>
          <div className="seo-block">
            <p className="seo-description">{thumbnailPrompt}</p>
            <CopyButton text={thumbnailPrompt} />
          </div>
        </div>
      )}

      <div className="panel-divider" />

      <div className="thumb-source-row">
        <div className="ai-provider-row">
          <span>Image:</span>
          <button
            className={imageProvider === 'free' ? 'on' : ''}
            onClick={() => setImageProvider('free')}
            title="Pollinations.ai — no key needed, lower quality"
          >
            Free
          </button>
          <button
            className={imageProvider === 'paid' ? 'on' : ''}
            disabled={!replicateReady}
            onClick={() => setImageProvider('paid')}
            title={replicateReady ? '' : 'Set REPLICATE_API_TOKEN first'}
          >
            Paid
          </button>
        </div>
        <button className="ai-gen" disabled={busy !== null} onClick={runImage}>
          <Sparkles size={14} /> {busy === 'image' ? 'Generating…' : 'Generate with AI'}
        </button>
      </div>

      <div className="thumb-source-row">
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={onUpload} />
        <button className="ghost" onClick={() => fileRef.current?.click()}>
          <Upload size={13} /> Upload your own image
        </button>
      </div>

      {thumbnail && (
        <>
          <div className="panel-divider" />

          <div className="thumb-preview">
            <img src={canvasSafeSrc(thumbnail.imageUrl)} alt="" />
            <div
              className="thumb-overlay-text"
              style={{
                justifyContent:
                  thumbnail.overlay.hAlign === 'left'
                    ? 'flex-start'
                    : thumbnail.overlay.hAlign === 'right'
                      ? 'flex-end'
                      : 'center',
                alignItems:
                  thumbnail.overlay.vAlign === 'top'
                    ? 'flex-start'
                    : thumbnail.overlay.vAlign === 'bottom'
                      ? 'flex-end'
                      : 'center',
                textAlign: thumbnail.overlay.hAlign,
              }}
            >
              <span
                style={{
                  color: thumbnail.overlay.color,
                  WebkitTextStroke: `${Math.max(1, thumbnail.overlay.fontSize * 0.02)}px ${thumbnail.overlay.strokeColor}`,
                  fontSize: `${thumbnail.overlay.fontSize * 0.22}px`,
                }}
              >
                {thumbnail.overlay.text.toUpperCase()}
              </span>
            </div>
          </div>

          <label className="field">
            <span>Title text</span>
            <input
              value={thumbnail.overlay.text}
              onChange={(e) => onUpdateOverlay({ text: e.target.value })}
              placeholder="thumbnail title"
            />
          </label>

          <div className="field">
            <span>Position</span>
            <div className="thumb-align-grid">
              {V_ALIGNS.map((v) => (
                <div key={v} className="thumb-align-row">
                  {H_ALIGNS.map((h) => (
                    <button
                      key={h}
                      className={`preset${thumbnail.overlay.vAlign === v && thumbnail.overlay.hAlign === h ? ' active' : ''}`}
                      onClick={() => onUpdateOverlay({ vAlign: v, hAlign: h })}
                    >
                      {v}-{h}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </div>

          <label className="field music-volume">
            <span>
              Font size <em>{thumbnail.overlay.fontSize}px</em>
            </span>
            <input
              type="range"
              min={32}
              max={140}
              step={2}
              value={thumbnail.overlay.fontSize}
              onChange={(e) => onUpdateOverlay({ fontSize: Number(e.target.value) })}
            />
          </label>

          <div className="thumb-color-row">
            <label className="thumb-color-field">
              <span>Text</span>
              <input type="color" value={thumbnail.overlay.color} onChange={(e) => onUpdateOverlay({ color: e.target.value })} />
            </label>
            <label className="thumb-color-field">
              <span>Outline</span>
              <input
                type="color"
                value={thumbnail.overlay.strokeColor}
                onChange={(e) => onUpdateOverlay({ strokeColor: e.target.value })}
              />
            </label>
          </div>

          <button className="ai-gen" disabled={busy !== null} onClick={downloadPng}>
            <Download size={14} /> {busy === 'download' ? 'Rendering…' : 'Download PNG (1280×720)'}
          </button>
        </>
      )}
    </SidePanel>
  );
}
