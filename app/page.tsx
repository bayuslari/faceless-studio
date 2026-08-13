'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Clapperboard, Clock, Trash2 } from 'lucide-react';
import type { Phase } from '@/hooks/useProject';
import { useProjectContext } from '@/hooks/ProjectContext';
import { parseScriptInput } from '@/lib/script-import';
import { formatDuration, relativeTime } from '@/lib/util';
import type {
  AvailableProviders,
  ScriptProvider,
  VoiceModel,
  VoiceProvider,
} from '@/lib/types';

const PHASE_TEXT: Record<Phase, string> = {
  idle: '',
  writing: 'Writing the script…',
  voicing: 'Recording the voiceover…',
  gathering: 'Gathering footage…',
  ready: '',
  error: '',
};

const EMPTY: AvailableProviders = {
  claude: false,
  elevenlabs: false,
  replicate: false,
  pexels: false,
  pixabay: false,
  minimaxNative: false,
  jamendo: false,
  freesound: false,
};

/** ElevenLabs model choices + price per 1,000 characters, for cost awareness. */
const VOICE_MODELS: { id: VoiceModel; label: string; note: string }[] = [
  { id: 'eleven_flash_v2_5', label: 'Flash v2.5', note: 'Cheapest — ~$0.05 / 1,000 characters' },
  { id: 'eleven_multilingual_v2', label: 'Multilingual v2', note: 'Stable — ~$0.10 / 1,000 characters' },
  { id: 'eleven_v3', label: 'v3', note: 'Most expressive — ~$0.10 / 1,000 characters' },
];

type Mode = 'topic' | 'script';

const NICHE_PRESETS = [
  'How Things Work',
  'Science & Space',
  'Human Body & Health',
  'Money & Economics',
  'History Explained',
  'Psychology & Behavior',
  'Nature & Animals',
  'Technology Explained',
];

export default function Page() {
  const router = useRouter();
  const { state, drafts, run, runFromScript, runFromScriptAndAudio, restore, reset, removeDraft } =
    useProjectContext();
  const [mode, setMode] = useState<Mode>('topic');
  const [topic, setTopic] = useState('');
  const [pasted, setPasted] = useState('');
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [providers, setProviders] = useState<AvailableProviders>(EMPTY);
  const [scriptProvider, setScriptProvider] = useState<ScriptProvider>('free');
  const [voiceProvider, setVoiceProvider] = useState<VoiceProvider>('edge');
  const [voiceModel, setVoiceModel] = useState<VoiceModel>('eleven_flash_v2_5');
  const [niche, setNiche] = useState<string | null>(null);
  const [customNiche, setCustomNiche] = useState('');
  const [leads, setLeads] = useState<Array<{ title: string; hook: string }>>([]);
  const [isLoadingLeads, setIsLoadingLeads] = useState(false);
  const [leadsError, setLeadsError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/config')
      .then((r) => r.json())
      .then((p: AvailableProviders) => {
        setProviders(p);
        if (p.claude) setScriptProvider('claude'); // use Claude when available
        // prefer Minimax when it's usable (own API key, or replicate +
        // elevenlabs for alignment), otherwise plain ElevenLabs, then Edge
        if (p.minimaxNative || (p.replicate && p.elevenlabs)) setVoiceProvider('minimax');
        else if (p.elevenlabs) setVoiceProvider('elevenlabs');
      })
      .catch(() => {});
  }, []);

  // preview of the parsed script: segment count + rough cost, before committing
  const preview = useMemo(() => {
    if (mode !== 'script' || !pasted.trim()) return null;
    try {
      const { script, guessed } = parseScriptInput(pasted);
      const chars = [script.hook, ...script.segments.map((s) => s.narration), script.outro]
        .join(' ')
        .length;
      const words = script.segments.reduce(
        (n, s) => n + s.narration.trim().split(/\s+/).filter(Boolean).length,
        0,
      );
      return { script, guessed, chars, words };
    } catch {
      return null;
    }
  }, [mode, pasted]);

  // the editor lives on its own URL so the browser back/forward buttons work.
  // Only forward on the *transition* into 'ready' (a run just finished) —
  // otherwise navigating back here from the editor while a project is still
  // 'ready' would just bounce straight back to /editor.
  const prevPhase = useRef(state.phase);
  useEffect(() => {
    if (state.phase === 'ready' && prevPhase.current !== 'ready') router.push('/editor');
    prevPhase.current = state.phase;
  }, [state.phase, router]);

  const busy = state.phase === 'writing' || state.phase === 'voicing' || state.phase === 'gathering';
  const opts = { scriptProvider, voiceProvider, voiceModel };
  const steps: Phase[] = mode === 'script' ? ['voicing', 'gathering'] : ['writing', 'voicing', 'gathering'];
  const minimaxReady = providers.minimaxNative || (providers.replicate && providers.elevenlabs);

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

  const start = () => {
    if (mode === 'topic') {
      if (topic.trim()) run(topic.trim(), opts);
      return;
    }
    try {
      const { script } = parseScriptInput(pasted);
      setParseError(null);
      // already have audio → skip synthesis, just align the timing
      if (audioFile) runFromScriptAndAudio(script, audioFile);
      else runFromScript(script, opts);
    } catch (err: any) {
      setParseError(err?.message ?? 'Could not read the script.');
    }
  };

  const canStart = mode === 'topic' ? !!topic.trim() : !!preview;

  /** Rough voiceover cost estimate for the pasted script, so there's no surprise. */
  const costNote = (() => {
    if (!preview) return null;
    if (audioFile) {
      // own audio: only forced alignment is billed (~$0.22/hour)
      const minutes = preview.words / 150; // assume ~150 words per minute
      return `~$${((minutes / 60) * 0.22).toFixed(3)} alignment`;
    }
    if (voiceProvider === 'elevenlabs') {
      const rate = voiceModel === 'eleven_flash_v2_5' ? 0.05 : 0.1;
      return `~$${((preview.chars / 1000) * rate).toFixed(2)} voiceover`;
    }
    if (voiceProvider === 'minimax') {
      const synth = (preview.chars / 1000) * 0.06;
      const minutes = preview.words / 150;
      const align = (minutes / 60) * 0.22;
      return `~$${(synth + align).toFixed(2)} voiceover + alignment`;
    }
    return 'free';
  })();

  return (
    <main className="landing">
      <div className="landing-inner">
        <div className="kicker">Script → voiceover → footage → timeline</div>
        <h1>
          From one idea, <span className="accent">one click</span> to the edit room.
        </h1>
        <p className="lede">
          Type a topic and Studio writes the script itself — or paste a script you already wrote,
          and jump straight to voiceover.
        </p>

        {drafts.length > 0 && !busy && (
          <div className="draft-section">
            <span className="draft-section-label">Saved drafts</span>
            <div className="draft-grid">
              {drafts.map((d) => (
                <div key={d.id} className="draft-card">
                  <button
                    className="draft-card-main"
                    title={d.title}
                    onClick={() => {
                      restore(d.id);
                      router.push('/editor');
                    }}
                  >
                    <span className="draft-card-title">{d.title}</span>
                    <span className="draft-card-meta">
                      <span className="draft-card-meta-item">
                        <Clock size={12} /> {relativeTime(d.updatedAt)}
                      </span>
                      {d.durationSec > 0 && (
                        <span className="draft-card-meta-item">{formatDuration(d.durationSec)}</span>
                      )}
                      {d.segments > 0 && (
                        <span className="draft-card-meta-item">
                          <Clapperboard size={12} /> {d.segments} scenes
                        </span>
                      )}
                    </span>
                  </button>
                  <button
                    className="draft-card-delete"
                    title="Delete this draft"
                    onClick={() => removeDraft(d.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {niche === null ? (
          <div className="niche-picker-section">
            <span className="draft-section-label">Pick a niche to get topic ideas</span>
            <div className="niche-presets">
              {NICHE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  className="niche-button"
                  disabled={busy}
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
                value={customNiche}
                onChange={(e) => setCustomNiche(e.target.value)}
                placeholder="Or type your own niche…"
                disabled={busy}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && customNiche.trim()) {
                    setNiche(customNiche.trim());
                    fetchLeads(customNiche.trim());
                  }
                }}
              />
              <button
                disabled={busy || !customNiche.trim()}
                onClick={() => {
                  setNiche(customNiche.trim());
                  fetchLeads(customNiche.trim());
                }}
              >
                Go
              </button>
            </div>
          </div>
        ) : (
          <div className="leads-picker-section">
            <button
              className="back-button"
              disabled={busy}
              onClick={() => {
                setNiche(null);
                setLeads([]);
                setLeadsError(null);
              }}
            >
              ← Pick different niche
            </button>

            {isLoadingLeads && <div className="loading">Loading leads…</div>}
            {leadsError && <div className="error">{leadsError}</div>}

            {!isLoadingLeads && leads.length > 0 && (
              <>
                <div className="leads-list">
                  {leads.map((lead, i) => (
                    <button
                      key={i}
                      className="lead-card"
                      disabled={busy}
                      onClick={() => {
                        setTopic(lead.title);
                        setMode('topic');
                      }}
                    >
                      <span className="lead-title">{lead.title}</span>
                      <span className="lead-hook">{lead.hook}</span>
                    </button>
                  ))}
                </div>
                <button
                  className="load-more-button"
                  disabled={busy || isLoadingLeads}
                  onClick={() => fetchLeads(niche)}
                >
                  Load 10 more topics
                </button>
              </>
            )}

            <div className="custom-topic-section">
              <span className="draft-section-label">Or write your own topic</span>
              <div className="composer">
                <input
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="e.g. why the deep ocean is still the biggest mystery on earth"
                  disabled={busy}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && topic.trim()) {
                      setMode('topic');
                      run(topic.trim(), opts);
                    }
                  }}
                />
                <button
                  disabled={busy || !topic.trim()}
                  onClick={() => {
                    setMode('topic');
                    run(topic.trim(), opts);
                  }}
                >
                  {busy ? 'Working…' : 'Start with custom topic'}
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="mode-tabs">
          <button
            className={mode === 'topic' ? 'on' : ''}
            disabled={busy}
            onClick={() => setMode('topic')}
          >
            Start from a topic
          </button>
          <button
            className={mode === 'script' ? 'on' : ''}
            disabled={busy}
            onClick={() => setMode('script')}
          >
            Already have a script
          </button>
        </div>

        {mode === 'topic' ? (
          <div className="composer">
            <input
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. why the deep ocean is still the biggest mystery on earth"
              disabled={busy}
              onKeyDown={(e) => e.key === 'Enter' && start()}
            />
            <button disabled={busy || !canStart} onClick={start}>
              {busy ? 'Working…' : 'Create'}
            </button>
          </div>
        ) : (
          <div className="paste-box">
            <textarea
              value={pasted}
              onChange={(e) => {
                setPasted(e.target.value);
                setParseError(null);
              }}
              disabled={busy}
              rows={10}
              placeholder={
                'Paste the JSON produced by the script prompt from the Claude app here.\n\nPlain text also works — but footage keywords will just be guesses, so you\'ll need to re-search per segment in the Inspector.'
              }
            />
            <div className="voice-upload">
              <label className={audioFile ? 'on' : ''}>
                <input
                  type="file"
                  accept="audio/*"
                  disabled={busy}
                  onChange={(e) => setAudioFile(e.target.files?.[0] ?? null)}
                />
                {audioFile ? 'Replace voiceover file' : 'Already have a voiceover too? Upload the audio'}
              </label>
              {audioFile ? (
                <span className="voice-upload-note">
                  <strong>{audioFile.name}</strong> ({(audioFile.size / 1024 / 1024).toFixed(1)} MB)
                  — synthesis skipped, timing comes from forced alignment.
                  <button type="button" className="linkish" onClick={() => setAudioFile(null)}>
                    remove
                  </button>
                </span>
              ) : (
                <span className="voice-upload-note">
                  Leave this empty to have the voiceover generated here instead. MP3 uses
                  much less memory than WAV.
                </span>
              )}
            </div>

            <div className="paste-foot">
              <div className="paste-info">
                {parseError && <span className="paste-bad">{parseError}</span>}
                {!parseError && preview && (
                  <>
                    <strong>{preview.script.title}</strong> · {preview.script.segments.length} segments
                    · {preview.words} words
                    {costNote && ` · ${costNote}`}
                    {preview.guessed && (
                      <div className="paste-warn">
                        Read as plain text, not JSON. Footage keywords are just guesses — use
                        the prompt in <code>prompts/script.md</code> for the best results.
                      </div>
                    )}
                  </>
                )}
                {!parseError && !preview && pasted.trim() && (
                  <span className="paste-bad">Couldn't read the script — check the format.</span>
                )}
              </div>
              <button disabled={busy || !canStart} onClick={start}>
                {busy
                  ? 'Working…'
                  : audioFile
                    ? 'Align & continue'
                    : 'Continue to voiceover'}
              </button>
            </div>
          </div>
        )}

        <div className="providers">
          {mode === 'topic' && (
            <div className="prov-group">
              <span>Script</span>
              <button
                className={scriptProvider === 'free' ? 'on' : ''}
                onClick={() => setScriptProvider('free')}
              >
                Free
              </button>
              <button
                className={scriptProvider === 'claude' ? 'on' : ''}
                disabled={!providers.claude}
                onClick={() => setScriptProvider('claude')}
                title={providers.claude ? '' : 'Set ANTHROPIC_API_KEY first'}
              >
                Claude
              </button>
            </div>
          )}
          {!audioFile && (
            <div className="prov-group">
              <span>Voice</span>
              <button
                className={voiceProvider === 'edge' ? 'on' : ''}
                onClick={() => setVoiceProvider('edge')}
              >
                Edge (free)
              </button>
              <button
                className={voiceProvider === 'elevenlabs' ? 'on' : ''}
                disabled={!providers.elevenlabs}
                onClick={() => setVoiceProvider('elevenlabs')}
                title={providers.elevenlabs ? '' : 'Set ELEVENLABS_API_KEY first'}
              >
                ElevenLabs
              </button>
              <button
                className={voiceProvider === 'minimax' ? 'on' : ''}
                disabled={!minimaxReady}
                onClick={() => setVoiceProvider('minimax')}
                title={
                  minimaxReady
                    ? 'Voice cloning + emotion control, ~$0.06/1,000 characters'
                    : !providers.replicate
                      ? 'Set MINIMAX_API_KEY, or REPLICATE_API_TOKEN + ELEVENLABS_API_KEY'
                      : 'Minimax has no word timing of its own — needs MINIMAX_API_KEY or ELEVENLABS_API_KEY for alignment'
                }
              >
                Minimax
              </button>
              {providers.replicate && !providers.elevenlabs && !providers.minimaxNative && (
                <span className="prov-hint">
                  Minimax needs either MINIMAX_API_KEY (native word timing, no ElevenLabs needed)
                  or ELEVENLABS_API_KEY (to time-align Replicate's audio, which has no timing of
                  its own).
                </span>
              )}
              {voiceProvider === 'minimax' && mode === 'script' && (
                <span className="prov-hint">
                  Minimax tip: write pauses as <code>&lt;#0.5#&gt;</code> (seconds) and human
                  sounds as <code>(breath)</code>, <code>(laughs)</code>, <code>(sighs)</code>,
                  <code>(coughs)</code>, <code>(gasps)</code> directly in the narration — they're
                  stripped automatically before captions/alignment.
                </span>
              )}
            </div>
          )}
          {!audioFile && voiceProvider === 'elevenlabs' && (
            <div className="prov-group">
              <span>Model</span>
              {VOICE_MODELS.map((m) => (
                <button
                  key={m.id}
                  className={voiceModel === m.id ? 'on' : ''}
                  onClick={() => setVoiceModel(m.id)}
                  title={m.note}
                >
                  {m.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {busy && (
          <div className="steps">
            {steps.map((s) => {
              const activeIdx = steps.indexOf(state.phase as Phase);
              const thisIdx = steps.indexOf(s);
              const cls = thisIdx < activeIdx ? 'done' : thisIdx === activeIdx ? 'active' : '';
              return (
                <div key={s} className={`step ${cls}`}>
                  <span className="tick" />
                  {s === 'voicing' && audioFile
                    ? 'Aligning the script with the audio…'
                    : PHASE_TEXT[s]}
                </div>
              );
            })}
          </div>
        )}

        {state.phase === 'error' && (
          <div className="error">
            <strong>Failed.</strong> {state.error}
            <button onClick={reset}>Try again</button>
          </div>
        )}
      </div>
    </main>
  );
}
