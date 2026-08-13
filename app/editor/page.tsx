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
    acceptAutoSegments,
    regenerateAutoSegments,
    dismissAutoSegments,
    research,
    generateImageFor,
    generateVideoFor,
    searchMusic,
    setMusic,
    setMusicVolume,
    setMusicStartSec,
    setAiVideoConfig,
    generateSeo,
    generateThumbnailPrompt,
    generateThumbnailImage,
    setThumbnailImage,
    updateThumbnailOverlay,
    reset,
    saveNow,
  } = useProjectContext();
  const [replicateReady, setReplicateReady] = useState(false);
  const [claudeReady, setClaudeReady] = useState(false);

  useEffect(() => {
    fetch('/api/config')
      .then((r) => r.json())
      .then((p: AvailableProviders) => {
        setReplicateReady(p.replicate);
        setClaudeReady(p.claude);
      })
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
      claudeReady={claudeReady}
      updateClip={updateClip}
      updateCue={updateCue}
      onAcceptAutoSegments={acceptAutoSegments}
      onRegenerateAutoSegments={regenerateAutoSegments}
      onCancelAutoSegments={dismissAutoSegments}
      onResearch={research}
      onGenerateImage={generateImageFor}
      onGenerateVideo={generateVideoFor}
      onSearchMusic={searchMusic}
      onSetMusic={setMusic}
      onSetMusicVolume={setMusicVolume}
      onSetMusicStartSec={setMusicStartSec}
      onSetAiVideoConfig={setAiVideoConfig}
      onGenerateSeo={generateSeo}
      onGenerateThumbnailPrompt={generateThumbnailPrompt}
      onGenerateThumbnailImage={generateThumbnailImage}
      onSetThumbnailImage={setThumbnailImage}
      onUpdateThumbnailOverlay={updateThumbnailOverlay}
      onReset={() => {
        reset();
        router.push('/');
      }}
      onSaveDraft={saveNow}
    />
  );
}
