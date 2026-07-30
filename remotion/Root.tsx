import { Composition } from 'remotion';
import { Video } from './Video';
import type { ProjectEDL } from '../lib/types';

const FPS = 30;

const empty: ProjectEDL = {
  title: '',
  audioBase64: '',
  mimeType: 'audio/mpeg',
  durationSec: 10,
  clips: [],
  cues: [],
  music: null,
  musicVolume: 0.18,
  musicStartSec: 0,
};

export const Root: React.FC = () => {
  return (
    <Composition
      id="Video"
      component={Video}
      fps={FPS}
      width={1920}
      height={1080}
      defaultProps={{ edl: empty }}
      calculateMetadata={({ props }) => ({
        durationInFrames: Math.max(1, Math.round((props.edl.durationSec || 10) * FPS)),
      })}
    />
  );
};
