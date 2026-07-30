import {
  AbsoluteFill,
  Audio,
  Img,
  OffthreadVideo,
  Sequence,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import type { ProjectEDL } from '../lib/types';
import { kenBurns, toCss } from '../lib/kenburns';

const ClipLayer: React.FC<{
  clip: ProjectEDL['clips'][number];
  durationInFrames: number;
}> = ({ clip, durationInFrames }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const progress = durationInFrames > 0 ? frame / durationInFrames : 0;
  const style: React.CSSProperties = {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
    transform: toCss(kenBurns(clip.kenBurns, progress)),
  };
  if (!clip.clip) return null;
  return (
    <AbsoluteFill style={{ overflow: 'hidden', backgroundColor: '#000' }}>
      {clip.clip.kind === 'image' ? (
        <Img src={clip.clip.videoUrl} style={style} />
      ) : (
        <OffthreadVideo
          src={clip.clip.videoUrl}
          startFrom={Math.round(clip.trimStartSec * fps)}
          muted
          style={style}
        />
      )}
    </AbsoluteFill>
  );
};

const Captions: React.FC<{ cues: ProjectEDL['cues'] }> = ({ cues }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const cue = cues.find((c) => t >= c.startSec && t <= c.endSec);
  if (!cue) return null;
  return (
    <AbsoluteFill style={{ justifyContent: 'flex-end', alignItems: 'center', padding: '0 8% 6%' }}>
      <div
        style={{
          textAlign: 'center',
          color: '#fff',
          fontFamily: 'sans-serif',
          fontWeight: 700,
          fontSize: 44,
          lineHeight: 1.25,
          textShadow: '0 2px 8px rgba(0,0,0,0.9)',
          maxWidth: '84%',
        }}
      >
        {cue.text}
      </div>
    </AbsoluteFill>
  );
};

export const Video: React.FC<{ edl: ProjectEDL }> = ({ edl }) => {
  const { fps } = useVideoConfig();
  return (
    <AbsoluteFill style={{ backgroundColor: '#000' }}>
      {edl.audioBase64 && (
        <Audio src={`data:${edl.mimeType ?? 'audio/mpeg'};base64,${edl.audioBase64}`} />
      )}
      {edl.music && (
        <Audio
          src={edl.music.url}
          volume={edl.musicVolume}
          loop
          startFrom={Math.round(edl.musicStartSec * fps)}
        />
      )}
      {edl.clips.map((c, i) => {
        if (!c.clip) return null;
        const from = Math.round(c.startSec * fps);
        const dur = Math.max(1, Math.round((c.endSec - c.startSec) * fps));
        return (
          <Sequence key={i} from={from} durationInFrames={dur}>
            <ClipLayer clip={c} durationInFrames={dur} />
          </Sequence>
        );
      })}
      <Captions cues={edl.cues} />
    </AbsoluteFill>
  );
};
