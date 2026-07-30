'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useProjectContext } from '@/hooks/ProjectContext';
import Editor from '@/components/Editor';
import type { AvailableProviders } from '@/lib/types';

export default function EditorPage() {
  const router = useRouter();
  const {
    state,
    updateClip,
    updateCue,
    research,
    generateImageFor,
    generateVideoFor,
    reset,
    saveNow,
  } = useProjectContext();
  const [replicateReady, setReplicateReady] = useState(false);

  useEffect(() => {
    fetch('/api/config')
      .then((r) => r.json())
      .then((p: AvailableProviders) => setReplicateReady(p.replicate))
      .catch(() => {});
  }, []);

  // landed here directly (refresh, bookmark, back button after a reset) with
  // nothing loaded — send back to the homepage instead of showing a blank editor
  useEffect(() => {
    if (state.phase !== 'ready') router.replace('/');
  }, [state.phase, router]);

  if (state.phase !== 'ready') return null;

  return (
    <Editor
      state={state}
      replicateReady={replicateReady}
      updateClip={updateClip}
      updateCue={updateCue}
      onResearch={research}
      onGenerateImage={generateImageFor}
      onGenerateVideo={generateVideoFor}
      onReset={() => {
        reset();
        router.push('/');
      }}
      onSaveDraft={saveNow}
    />
  );
}
