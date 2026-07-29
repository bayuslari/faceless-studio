'use client';

import { useEffect, useMemo, useState } from 'react';
import { useProject, type Phase } from '@/hooks/useProject';
import Editor from '@/components/Editor';
import { parseScriptInput } from '@/lib/script-import';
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
};

/** ElevenLabs model choices + price per 1,000 characters, for cost awareness. */
const VOICE_MODELS: { id: VoiceModel; label: string; note: string }[] = [
  { id: 'eleven_flash_v2_5', label: 'Flash v2.5', note: 'Cheapest — ~$0.05 / 1,000 characters' },
  { id: 'eleven_multilingual_v2', label: 'Multilingual v2', note: 'Stable — ~$0.10 / 1,000 characters' },
  { id: 'eleven_v3', label: 'v3', note: 'Most expressive — ~$0.10 / 1,000 characters' },
];

type Mode = 'topic' | 'script';

export default function Page() {
  const {
    state,
    drafts,
    run,
    runFromScript,
    runFromScriptAndAudio,
    research,
    generateImageFor,
    generateVideoFor,
    updateClip,
    updateCue,
    restore,
    reset,
    removeDraft,
    saveNow,
  } = useProject();
  const [mode, setMode] = useState<Mode>('topic');
  const [topic, setTopic] = useState('');
  const [pasted, setPasted] = useState('');
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [providers, setProviders] = useState<AvailableProviders>(EMPTY);
  const [scriptProvider, setScriptProvider] = useState<ScriptProvider>('free');
  const [voiceProvider, setVoiceProvider] = useState<VoiceProvider>('edge');
  const [voiceModel, setVoiceModel] = useState<VoiceModel>('eleven_flash_v2_5');

  useEffect(() => {
    fetch('/api/config')
      .then((r) => r.json())
      .then((p: AvailableProviders) => {
        setProviders(p);
        if (p.claude) setScriptProvider('claude'); // use Claude when available
        if (p.elevenlabs) setVoiceProvider('elevenlabs');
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

  if (state.phase === 'ready') {
    return (
      <Editor
        state={state}
        replicateReady={providers.replicate}
        updateClip={updateClip}
        updateCue={updateCue}
        onResearch={research}
        onGenerateImage={generateImageFor}
        onGenerateVideo={generateVideoFor}
        onReset={reset}
        onSaveDraft={saveNow}
      />
    );
  }

  const busy = state.phase === 'writing' || state.phase === 'voicing' || state.phase === 'gathering';
  const opts = { scriptProvider, voiceProvider, voiceModel };
  const steps: Phase[] = mode === 'script' ? ['voicing', 'gathering'] : ['writing', 'voicing', 'gathering'];
  const minimaxReady = providers.replicate && providers.elevenlabs;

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

        {drafts.length > 0 && state.phase === 'idle' && (
          <div className="draft-banner draft-list">
            <span>Saved drafts:</span>
            {drafts.map((d) => (
              <span key={d.id} className="draft-item">
                <button onClick={() => restore(d.id)}>{d.title}</button>
                <button
                  className="draft-delete"
                  title="Delete this draft"
                  onClick={() => removeDraft(d.id)}
                >
                  ×
                </button>
              </span>
            ))}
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
                  !providers.replicate
                    ? 'Set REPLICATE_API_TOKEN first'
                    : !providers.elevenlabs
                      ? 'Minimax has no word timing of its own — needs ELEVENLABS_API_KEY for alignment'
                      : 'Voice cloning + emotion control, ~$0.06/1,000 characters'
                }
              >
                Minimax
              </button>
              {providers.replicate && !providers.elevenlabs && (
                <span className="prov-hint">
                  Minimax needs ELEVENLABS_API_KEY too — not for the voice, but to time-align
                  its audio (it returns none on its own). A free ElevenLabs account is enough.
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
