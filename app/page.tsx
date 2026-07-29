'use client';

import { useEffect, useState } from 'react';
import { useProject, type Phase } from '@/hooks/useProject';
import Editor from '@/components/Editor';
import type { AvailableProviders, ScriptProvider, VoiceProvider } from '@/lib/types';

const PHASE_TEXT: Record<Phase, string> = {
  idle: '',
  writing: 'Menulis naskah…',
  voicing: 'Merekam voiceover…',
  gathering: 'Mengumpulkan footage…',
  ready: '',
  error: '',
};
const STEPS: Phase[] = ['writing', 'voicing', 'gathering'];

const EMPTY: AvailableProviders = {
  claude: false,
  elevenlabs: false,
  replicate: false,
  pexels: false,
  pixabay: false,
};

export default function Page() {
  const { state, draftAvailable, run, research, generateImageFor, updateClip, updateCue, restore, reset } =
    useProject();
  const [topic, setTopic] = useState('');
  const [providers, setProviders] = useState<AvailableProviders>(EMPTY);
  const [scriptProvider, setScriptProvider] = useState<ScriptProvider>('free');
  const [voiceProvider, setVoiceProvider] = useState<VoiceProvider>('edge');

  useEffect(() => {
    fetch('/api/config')
      .then((r) => r.json())
      .then((p: AvailableProviders) => {
        setProviders(p);
        if (p.claude) setScriptProvider('claude'); // pakai Claude kalau tersedia
        if (p.elevenlabs) setVoiceProvider('elevenlabs');
      })
      .catch(() => {});
  }, []);

  if (state.phase === 'ready') {
    return (
      <Editor
        state={state}
        replicateReady={providers.replicate}
        updateClip={updateClip}
        updateCue={updateCue}
        onResearch={research}
        onGenerateImage={generateImageFor}
        onReset={reset}
      />
    );
  }

  const busy = state.phase === 'writing' || state.phase === 'voicing' || state.phase === 'gathering';
  const start = () => topic.trim() && run(topic.trim(), { scriptProvider, voiceProvider });

  return (
    <main className="landing">
      <div className="landing-inner">
        <div className="kicker">Naskah → voiceover → footage → timeline</div>
        <h1>
          Dari satu ide, <span className="accent">satu klik</span> ke ruang edit.
        </h1>
        <p className="lede">
          Ketik topik. Studio menulis naskahnya, membacakannya, lalu menarik footage gratis sesuai
          tiap adegan, siap kamu susun dan poles.
        </p>

        {draftAvailable && state.phase === 'idle' && (
          <div className="draft-banner">
            Ada draft yang belum selesai.
            <button onClick={restore}>Lanjutkan draft</button>
          </div>
        )}

        <div className="composer">
          <input
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="mis. kenapa laut dalam masih jadi misteri terbesar"
            disabled={busy}
            onKeyDown={(e) => e.key === 'Enter' && start()}
          />
          <button disabled={busy || !topic.trim()} onClick={start}>
            {busy ? 'Memproses…' : 'Bikin'}
          </button>
        </div>

        <div className="providers">
          <div className="prov-group">
            <span>Naskah</span>
            <button
              className={scriptProvider === 'free' ? 'on' : ''}
              onClick={() => setScriptProvider('free')}
            >
              Gratis
            </button>
            <button
              className={scriptProvider === 'claude' ? 'on' : ''}
              disabled={!providers.claude}
              onClick={() => setScriptProvider('claude')}
              title={providers.claude ? '' : 'Set ANTHROPIC_API_KEY dulu'}
            >
              Claude
            </button>
          </div>
          <div className="prov-group">
            <span>Suara</span>
            <button
              className={voiceProvider === 'edge' ? 'on' : ''}
              onClick={() => setVoiceProvider('edge')}
            >
              Edge (gratis)
            </button>
            <button
              className={voiceProvider === 'elevenlabs' ? 'on' : ''}
              disabled={!providers.elevenlabs}
              onClick={() => setVoiceProvider('elevenlabs')}
              title={providers.elevenlabs ? '' : 'Set ELEVENLABS_API_KEY dulu'}
            >
              ElevenLabs
            </button>
          </div>
        </div>

        {busy && (
          <div className="steps">
            {STEPS.map((s) => {
              const activeIdx = STEPS.indexOf(state.phase as Phase);
              const thisIdx = STEPS.indexOf(s);
              const cls = thisIdx < activeIdx ? 'done' : thisIdx === activeIdx ? 'active' : '';
              return (
                <div key={s} className={`step ${cls}`}>
                  <span className="tick" />
                  {PHASE_TEXT[s]}
                </div>
              );
            })}
          </div>
        )}

        {state.phase === 'error' && (
          <div className="error">
            <strong>Gagal.</strong> {state.error}
            <button onClick={reset}>Coba lagi</button>
          </div>
        )}
      </div>
    </main>
  );
}
