import React from "react";
import { Composition } from "remotion";
import { VideoComposition, type CompositionProps } from "./VideoComposition";
import { DEFAULT_BRAND, DEFAULT_LOOK, DEFAULT_MUSIC, DEFAULT_SUBTITLES, FPS, HEIGHT, WIDTH } from "../lib/types";

const defaultProps: CompositionProps = {
  audio: { src: "", duration: 5 },
  words: [],
  scenes: [],
  subtitles: DEFAULT_SUBTITLES,
  brand: DEFAULT_BRAND,
  music: DEFAULT_MUSIC,
  highlights: [],
  look: DEFAULT_LOOK,
};

export const RemotionRoot: React.FC = () => (
  <Composition
    id="MyTake"
    component={VideoComposition}
    fps={FPS}
    width={WIDTH}
    height={HEIGHT}
    durationInFrames={FPS * 5}
    defaultProps={defaultProps}
    calculateMetadata={({ props }) => ({
      durationInFrames: Math.max(1, Math.ceil((props.audio?.duration || 5) * FPS)),
    })}
  />
);
