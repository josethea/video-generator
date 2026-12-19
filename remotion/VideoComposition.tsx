import React, { useMemo } from "react";
import {
  AbsoluteFill,
  Audio,
  Easing,
  Img,
  OffthreadVideo,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { framingFor, musicSchedule, musicTracks, type Brand, type ColorGrade, type Highlight, type Music, type Project, type Scene, type SubtitleStyle, type Word } from "../lib/types";
import { fontFamilyFor } from "./fonts";
import { Highlights } from "./highlights/Highlights";
import { Graded, Grain, LETTERBOX_BAR, Letterbox, Vignette, resolveLook, transitionFramesOf } from "./look";

export type CompositionProps = Pick<
  Project,
  "audio" | "words" | "scenes" | "subtitles" | "brand" | "music" | "highlights" | "look"
>;

/** Legacy scene.overlayText is drawn as a centered "phrase" highlight with the current template. */
function legacyHighlights(scenes: Scene[]): Highlight[] {
  return scenes
    .filter((s) => s.overlayText && s.overlayText.trim())
    .map((s) => ({
      id: `legacy-${s.id}`,
      kind: "phrase" as const,
      text: s.overlayText!.trim(),
      start: s.start + 0.2,
      end: s.end,
      position: "center" as const,
      sceneId: s.id,
    }));
}

export const VideoComposition: React.FC<CompositionProps> = (props) => {
  const { audio, words, scenes, subtitles, brand, music } = props;
  const { fps, durationInFrames } = useVideoConfig();
  const look = useMemo(() => resolveLook(props.look), [props.look]);
  const highlights = useMemo(
    () => [...(Array.isArray(props.highlights) ? props.highlights : []), ...legacyHighlights(scenes)],
    [props.highlights, scenes],
  );
  const overlap = transitionFramesOf(look);
  const dipHalf = Math.max(2, Math.round(overlap / 2));

  return (
    <AbsoluteFill style={{ backgroundColor: "#000" }}>
      {scenes.map((scene, i) => {
        const startF = Math.round(scene.start * fps);
        const endF = i === scenes.length - 1 ? durationInFrames : Math.round(scene.end * fps);
        const prevStartF = i > 0 ? Math.round(scenes[i - 1].start * fps) : 0;
        const overlaps = i > 0 && scene.transition !== "cut" && scene.transition !== "dip";
        // Never start before the previous scene does, and leave the new scene room to breathe.
        const lead = overlaps ? Math.max(0, Math.min(overlap, startF - prevStartF - 1, Math.floor((endF - startF) / 2))) : 0;
        const from = Math.max(0, startF - lead);
        const dur = Math.max(1, endF - from);
        const dipIn = i > 0 && scene.transition === "dip" ? Math.min(dipHalf, Math.floor(dur / 2)) : 0;
        const next = scenes[i + 1];
        const dipOut = next && next.transition === "dip" ? Math.min(dipHalf, Math.floor(dur / 2)) : 0;
        return (
          <Sequence key={scene.id} from={from} durationInFrames={dur} name={`Escena ${i + 1}`}>
            <SceneClip scene={scene} lead={startF - from} dipIn={dipIn} dipOut={dipOut} grade={look.grade} />
          </Sequence>
        );
      })}
      {look.vignette ? <Vignette /> : null}
      {look.grain ? <Grain /> : null}
      {look.letterbox ? <Letterbox /> : null}
      <Highlights highlights={highlights} look={look} subtitles={subtitles} />
      {brand.logo ? <Logo brand={brand} /> : null}
      {subtitles.preset !== "none" ? <Subtitles words={words} style={subtitles} letterbox={look.letterbox} /> : null}
      {audio.src ? <Audio src={audio.src} /> : null}
      {musicTracks(music).length ? <MusicTrack music={music} words={words} /> : null}
    </AbsoluteFill>
  );
};

/**
 * A clip shorter than its scene plays slower so it lasts the whole scene instead of freezing on its
 * last frame; clips as long as the scene or longer keep their normal speed. `shown` includes the
 * transition lead, when the clip is already on screen.
 */
export function slowMotionRate(clip: number | undefined, shown: number) {
  if (!clip || clip <= 0 || shown <= clip) return 1;
  // a hair of margin so the last frame is never reached before the cut
  return Math.max(0.05, (clip - 0.05) / shown);
}

const CLAMP = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

const SceneClip: React.FC<{ scene: Scene; lead: number; dipIn: number; dipOut: number; grade: ColorGrade }> = ({
  scene,
  lead,
  dipIn,
  dipOut,
  grade,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames, width, fps } = useVideoConfig();
  const p = durationInFrames > 1 ? frame / (durationInFrames - 1) : 0;

  let transform = "";
  switch (scene.motion) {
    case "zoom-in":
      transform = `scale(${interpolate(p, [0, 1], [1, 1.15])})`;
      break;
    case "zoom-out":
      transform = `scale(${interpolate(p, [0, 1], [1.15, 1])})`;
      break;
    case "pan-left":
      transform = `scale(1.15) translateX(${interpolate(p, [0, 1], [4, -4])}%)`;
      break;
    case "pan-right":
      transform = `scale(1.15) translateX(${interpolate(p, [0, 1], [-4, 4])}%)`;
      break;
  }

  const outer: React.CSSProperties = { overflow: "hidden" };
  if (lead > 0) {
    const t = interpolate(frame, [0, lead], [0, 1], { ...CLAMP, easing: Easing.inOut(Easing.cubic) });
    switch (scene.transition) {
      case "fade":
        outer.opacity = interpolate(frame, [0, lead], [0, 1], CLAMP);
        break;
      case "slide":
        outer.transform = `translateX(${(1 - t) * width}px)`;
        break;
      case "slide-right":
        outer.transform = `translateX(${-(1 - t) * width}px)`;
        break;
      case "wipe":
        outer.clipPath = `inset(0 ${((1 - t) * 100).toFixed(3)}% 0 0)`;
        break;
      case "zoom":
        outer.opacity = interpolate(frame, [0, lead * 0.7], [0, 1], CLAMP);
        outer.transform = `scale(${1.25 - 0.25 * t})`;
        break;
    }
  }

  let black = 0;
  if (dipIn > 0) black = Math.max(black, interpolate(frame, [0, dipIn], [1, 0], CLAMP));
  if (dipOut > 0) black = Math.max(black, interpolate(frame, [durationInFrames - dipOut, durationInFrames - 1], [0, 1], CLAMP));

  const media: React.CSSProperties = { width: "100%", height: "100%", objectFit: "cover", transform };
  const asset = scene.asset;
  const rate = asset?.type === "video" ? slowMotionRate(asset.duration, durationInFrames / fps) : 1;
  return (
    <AbsoluteFill style={outer}>
      <Graded grade={grade}>
        {asset?.type === "video" ? (
          <OffthreadVideo src={asset.src} muted style={media} playbackRate={rate} />
        ) : asset?.type === "image" && framingFor(scene) === "framed" ? (
          <FramedImage src={asset.src} p={p} motion={scene.motion} />
        ) : asset?.type === "image" ? (
          <Img src={asset.src} style={media} />
        ) : (
          <Placeholder scene={scene} />
        )}
      </Graded>
      {black > 0 ? <AbsoluteFill style={{ backgroundColor: "#000", opacity: black }} /> : null}
    </AbsoluteFill>
  );
};

/**
 * Blurred Background Fill + Framed Image Overlay: the image, blurred and enlarged, fills the 16:9
 * frame; on top, the whole image (uncropped) inside a white frame with a drop shadow. The camera
 * motion is softened so the framed photo is never cut.
 */
const BG_DOWN = 8;

const FramedImage: React.FC<{ src: string; p: number; motion: Scene["motion"] }> = ({ src, p, motion }) => {
  const { width, height } = useVideoConfig();
  const bgScale = interpolate(p, [0, 1], [1.25, 1.35]);
  let fg = "";
  switch (motion) {
    case "zoom-in":
      fg = `scale(${interpolate(p, [0, 1], [1, 1.06])})`;
      break;
    case "zoom-out":
      fg = `scale(${interpolate(p, [0, 1], [1.06, 1])})`;
      break;
    case "pan-left":
      fg = `scale(1.03) translateX(${interpolate(p, [0, 1], [1.5, -1.5])}%)`;
      break;
    case "pan-right":
      fg = `scale(1.03) translateX(${interpolate(p, [0, 1], [-1.5, 1.5])}%)`;
      break;
  }
  return (
    <AbsoluteFill style={{ backgroundColor: "#000" }}>
      {/* The blurred fill is drawn at 1/BG_DOWN size with a proportionally smaller blur and scaled up:
          it looks the same, and the blur filter (the most expensive part of the frame) touches
          BG_DOWN² fewer pixels. */}
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          width: Math.round(width / BG_DOWN),
          height: Math.round(height / BG_DOWN),
          transform: `translate(-50%, -50%) scale(${BG_DOWN * bgScale})`,
          overflow: "hidden",
        }}
      >
        <Img
          src={src}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            filter: `blur(${48 / BG_DOWN}px) brightness(0.55) saturate(1.15)`,
          }}
        />
      </div>
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at center, rgba(0,0,0,0) 40%, rgba(0,0,0,0.45) 100%)" }} />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
        <div style={{ display: "flex", transform: fg }}>
          <Img
            src={src}
            style={{
              display: "block",
              maxWidth: Math.round(width * 0.86),
              maxHeight: Math.round(height * 0.82),
              width: "auto",
              height: "auto",
              objectFit: "contain",
              border: "10px solid #ffffff",
              borderRadius: 6,
              boxShadow: "0 30px 80px rgba(0,0,0,0.65), 0 0 0 1px rgba(0,0,0,0.25)",
              boxSizing: "border-box",
            }}
          />
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const Placeholder: React.FC<{ scene: Scene }> = ({ scene }) => (
  <AbsoluteFill
    style={{
      background: "radial-gradient(circle at 30% 30%, #2b2f4a, #0b0c14)",
      alignItems: "center",
      justifyContent: "center",
      color: "rgba(255,255,255,0.35)",
      fontFamily: "sans-serif",
      fontSize: 40,
      textAlign: "center",
      padding: 120,
    }}
  >
    {scene.keywords.join(" · ") || "Sin recurso"}
  </AbsoluteFill>
);

const Logo: React.FC<{ brand: Brand }> = ({ brand }) => {
  const pos: React.CSSProperties = { position: "absolute", margin: 48 };
  if (brand.logoPosition.startsWith("top")) pos.top = 0;
  else pos.bottom = 0;
  if (brand.logoPosition.endsWith("left")) pos.left = 0;
  else pos.right = 0;
  return (
    <Img
      src={brand.logo!}
      style={{ ...pos, width: brand.logoSize, height: "auto", opacity: brand.logoOpacity, objectFit: "contain" }}
    />
  );
};

// ---------- Subtitles ----------

type Group = { words: Word[]; start: number; end: number };

export function groupWords(words: Word[], perLine: number): Group[] {
  const groups: Group[] = [];
  let cur: Word[] = [];
  const flush = () => {
    if (cur.length) groups.push({ words: cur, start: cur[0].start, end: cur[cur.length - 1].end });
    cur = [];
  };
  words.forEach((w, i) => {
    const prev = words[i - 1];
    if (cur.length && (cur.length >= perLine || w.start - prev.end > 0.7 || /[.!?…]$/.test(prev.text))) flush();
    cur.push(w);
  });
  flush();
  // Keep a line on screen through short pauses
  for (let i = 0; i < groups.length - 1; i++) {
    if (groups[i + 1].start - groups[i].end < 0.7) groups[i].end = groups[i + 1].start;
  }
  return groups;
}

const Subtitles: React.FC<{ words: Word[]; style: SubtitleStyle; letterbox?: boolean }> = ({ words, style, letterbox }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const groups = useMemo(
    () => groupWords(words, style.preset === "word" ? 1 : Math.max(1, style.wordsPerLine)),
    [words, style.preset, style.wordsPerLine],
  );
  const g = groups.find((x) => t >= x.start && t < x.end + 0.05);
  if (!g) return null;

  const family = fontFamilyFor(style.fontFamily);
  const justify = style.position === "top" ? "flex-start" : style.position === "center" ? "center" : "flex-end";
  const textStyle: React.CSSProperties = {
    fontFamily: family,
    fontWeight: 800,
    fontSize: style.preset === "word" ? style.fontSize * 1.6 : style.fontSize,
    color: style.color,
    WebkitTextStroke: style.strokeWidth ? `${style.strokeWidth}px ${style.strokeColor}` : undefined,
    paintOrder: "stroke fill",
    textTransform: style.uppercase ? "uppercase" : "none",
    lineHeight: 1.2,
    textAlign: "center",
  };

  // index of the word being spoken (or the last one already spoken)
  let active = -1;
  g.words.forEach((w, i) => {
    if (t >= w.start) active = i;
  });

  const startFrame = Math.round(g.start * fps);
  const pop = spring({ frame: frame - startFrame, fps, config: { damping: 12, stiffness: 180 } });

  return (
    <AbsoluteFill
      style={{ justifyContent: justify, alignItems: "center", padding: `${letterbox ? LETTERBOX_BAR + 24 : 90}px 160px` }}
    >
      <div
        style={{
          ...textStyle,
          background: style.background ? "rgba(0,0,0,0.6)" : undefined,
          borderRadius: 16,
          padding: style.background ? "10px 28px" : 0,
          transform: style.preset === "word" ? `scale(${0.7 + 0.3 * pop})` : undefined,
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          columnGap: "0.3em",
        }}
      >
        {g.words.map((w, i) => {
          const isActive = style.preset === "karaoke" && i === active;
          const ws = Math.round(w.start * fps);
          const wp = isActive ? spring({ frame: frame - ws, fps, config: { damping: 10, stiffness: 200 } }) : 0;
          return (
            <span
              key={i}
              style={{
                display: "inline-block",
                color: isActive ? style.highlightColor : style.color,
                transform: isActive ? `translateY(${-8 * wp}px)` : undefined,
                opacity: style.preset === "karaoke" && i > active ? 0.85 : 1,
              }}
            >
              {w.text}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

// ---------- Music with ducking ----------

function speechIntervals(words: Word[]): [number, number][] {
  const out: [number, number][] = [];
  for (const w of words) {
    const last = out[out.length - 1];
    if (last && w.start - last[1] < 0.6) last[1] = Math.max(last[1], w.end);
    else out.push([w.start, w.end]);
  }
  return out;
}

const MusicTrack: React.FC<{ music: Music; words: Word[] }> = ({ music, words }) => {
  const { fps } = useVideoConfig();
  const intervals = useMemo(() => speechIntervals(words), [words]);
  const volumeAt = (f: number) => {
    const t = f / fps;
    let lo = 0;
    let hi = intervals.length - 1;
    let dist = Infinity;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const [a, b] = intervals[mid];
      if (t < a) {
        dist = Math.min(dist, a - t);
        hi = mid - 1;
      } else if (t > b) {
        dist = Math.min(dist, t - b);
        lo = mid + 1;
      } else {
        dist = 0;
        break;
      }
    }
    const k = Math.min(1, dist / 0.5);
    return music.duckVolume + (music.volume - music.duckVolume) * k;
  };
  const { durationInFrames } = useVideoConfig();
  const schedule = useMemo(() => musicSchedule(musicTracks(music), durationInFrames / fps), [music, durationInFrames, fps]);
  const fade = Math.round(0.4 * fps);
  if (schedule.length === 1 && !(schedule[0].track.duration > 0)) {
    // Old projects: one track of unknown length, looped.
    return <Audio src={schedule[0].track.src} loop volume={volumeAt} />;
  }
  return (
    <>
      {schedule.map(({ track, start, end }, i) => {
        const from = Math.round(start * fps);
        const len = Math.max(1, Math.round(end * fps) - from);
        // Short fade in/out at every change of track (and every loop of a single track).
        const edge = (f: number) => Math.min(1, (f + 1) / fade, (len - f) / fade);
        return (
          <Sequence key={`${i}-${track.src}`} from={from} durationInFrames={len} layout="none">
            <Audio src={track.src} volume={(f) => volumeAt(f + from) * Math.max(0, edge(f))} />
          </Sequence>
        );
      })}
    </>
  );
};
