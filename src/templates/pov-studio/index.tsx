import React, { useMemo } from "react";
import {
  AbsoluteFill,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
  type CalculateMetadataFunction,
} from "remotion";
import type { PovAvatarStyle, PovMood, PovScene, ReelScript } from "../../core/schema";
import { isPovScene } from "../../core/schema";
import { resolveCaptions } from "../../core/captions";
import { buildTimeline, locateFrame } from "../../core/timeline";
import { CaptionBar } from "../../core/components/CaptionBar";
import { CtaBanner } from "../../core/components/CtaBanner";
import { SafeZoneGuide } from "../../core/components/SafeZoneGuide";
import { splitByHighlight } from "../../core/components/text";
import { hexAlpha, KOREAN_FONT_STACK } from "../../core/theme";
import type { TemplateProps } from "../types";
import { DeskRoomScene } from "./DeskRoomScene";
import { NleTimeline } from "./NleTimeline";

export const calculatePovStudioMetadata: CalculateMetadataFunction<TemplateProps> = ({ props }) => {
  const timeline = buildTimeline(props.script);
  return {
    durationInFrames: timeline.totalFrames,
    fps: timeline.fps,
    width: timeline.width,
    height: timeline.height,
    props,
  };
};

const DEFAULT_ACCENT = "#5ee7ff";
const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/** Weighted em width (Korean = 1em, Latin ≈ 0.58em) for auto-fitting POV text. */
function estimateEm(text: string): number {
  let em = 0;
  for (const char of Array.from(text)) {
    if (char === " ") em += 0.35;
    else if (/[\u1100-\u11ff\u3000-\u9fff\uac00-\ud7af]/.test(char)) em += 1;
    else if (/[A-Z]/.test(char)) em += 0.66;
    else if (/[a-z0-9]/.test(char)) em += 0.58;
    else em += 0.45;
  }
  return Math.max(1, em);
}

function fitPovFontSize(text: string, maxWidth: number): number {
  const lines = text.split("\n");
  const widest = Math.max(1, ...lines.map((line) => estimateEm(line)));
  const nominal = lines.length >= 3 ? 64 : lines.length === 2 ? 78 : 92;
  const byWidth = Math.floor(maxWidth / widest);
  return clamp(Math.min(nominal, byWidth), 38, 94);
}

interface PovOverlayModel {
  text: string;
  highlight?: string;
  subtext?: string;
  pill?: string;
}

const PovPlate: React.FC<{
  model: PovOverlayModel;
  accent: string;
  localFrame: number;
}> = ({ model, accent, localFrame }) => {
  const enter = interpolate(localFrame, [0, 8], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const lines = model.text.split("\n");
  const fontSize = fitPovFontSize(model.text, 930);
  const pillPulse = 1 + 0.018 * Math.sin(localFrame / 5);

  return (
    <div
      style={{
        position: "absolute",
        top: 780,
        left: 56,
        right: 56,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 8,
        fontFamily: KOREAN_FONT_STACK,
        opacity: enter,
        transform: `translateY(${interpolate(enter, [0, 1], [18, 0])}px)`,
      }}
    >
      <div
        style={{
          maxWidth: 968,
          padding: "16px 32px 18px",
          borderRadius: 26,
          backgroundColor: "rgba(8, 10, 18, 0.82)",
          border: `1.5px solid ${hexAlpha(accent, 0.5)}`,
          boxShadow: `0 0 42px ${hexAlpha(accent, 0.2)}, 0 18px 44px rgba(0, 0, 0, 0.5)`,
          textAlign: "center",
        }}
      >
        {lines.map((line, lineIndex) => (
          <div
            key={`${line}-${lineIndex}`}
            style={{
              fontSize,
              fontWeight: 900,
              lineHeight: 1.13,
              letterSpacing: -2,
              color: "#ffffff",
              whiteSpace: "nowrap",
              textShadow:
                "0 3px 0 rgba(0,0,0,0.65), 0 0 26px rgba(0,0,0,0.7), 0 0 2px rgba(0,0,0,0.9)",
            }}
          >
            {splitByHighlight(line, model.highlight).map((segment, segIndex) =>
              segment.match ? (
                <span
                  key={`${segment.text}-${segIndex}`}
                  style={{
                    color: accent,
                    textShadow: `0 3px 0 rgba(0,0,0,0.65), 0 0 24px ${hexAlpha(accent, 0.8)}`,
                  }}
                >
                  {segment.text}
                </span>
              ) : (
                <React.Fragment key={`${segment.text}-${segIndex}`}>
                  {segment.text}
                </React.Fragment>
              ),
            )}
          </div>
        ))}
      </div>

      {model.subtext ? (
        <div
          style={{
            padding: "6px 22px",
            borderRadius: 999,
            backgroundColor: "rgba(15, 18, 30, 0.9)",
            border: "1.5px solid rgba(255,255,255,0.16)",
            color: "rgba(255,255,255,0.9)",
            fontSize: 26,
            fontWeight: 800,
            letterSpacing: -0.4,
          }}
        >
          {model.subtext}
        </div>
      ) : null}

      {model.pill ? (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
            padding: "11px 28px",
            borderRadius: 999,
            background: `linear-gradient(90deg, ${accent} 0%, #ff5d8f 100%)`,
            color: "#0a0c14",
            fontSize: 30,
            fontWeight: 900,
            letterSpacing: -0.5,
            boxShadow: `0 0 30px ${hexAlpha(accent, 0.5)}, 0 7px 0 rgba(0,0,0,0.45)`,
            transform: `scale(${pillPulse})`,
          }}
        >
          <svg width="32" height="32" viewBox="0 0 32 32">
            <path
              d="M5 6 h22 a3 3 0 0 1 3 3 v12 a3 3 0 0 1 -3 3 h-12 l-7 5 v-5 h-3 a3 3 0 0 1 -3 -3 v-12 a3 3 0 0 1 3 -3 z"
              fill="#0a0c14"
            />
            <circle cx="11" cy="15" r="1.8" fill={accent} />
            <circle cx="16" cy="15" r="1.8" fill={accent} />
            <circle cx="21" cy="15" r="1.8" fill={accent} />
          </svg>
          <span>{model.pill}</span>
        </div>
      ) : null}
    </div>
  );
};

const TopBar: React.FC<{
  script: ReelScript;
  frame: number;
  fps: number;
  accent: string;
}> = ({ script, frame, fps, accent }) => {
  const totalSeconds = Math.floor(frame / Math.max(1, fps));
  const mm = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const ss = String(totalSeconds % 60).padStart(2, "0");
  const ff = String(Math.floor(frame % Math.max(1, fps))).padStart(2, "0");
  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        top: 0,
        height: 92,
        backgroundColor: "rgba(11, 13, 20, 0.96)",
        borderBottom: "1.5px solid #1e2438",
        display: "flex",
        alignItems: "center",
        padding: "0 34px",
        boxSizing: "border-box",
        fontFamily: KOREAN_FONT_STACK,
      }}
    >
      <div style={{ display: "flex", gap: 10, marginRight: 26 }}>
        <div style={{ width: 15, height: 15, borderRadius: 8, background: "#ff5f57" }} />
        <div style={{ width: 15, height: 15, borderRadius: 8, background: "#febc2e" }} />
        <div style={{ width: 15, height: 15, borderRadius: 8, background: "#28c840" }} />
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <span style={{ fontSize: 26, fontWeight: 900, color: "#eef1ff", letterSpacing: -0.5 }}>
          {script.slug ?? script.template}.reel
        </span>
        <span
          style={{
            padding: "4px 12px",
            borderRadius: 8,
            backgroundColor: "rgba(255,255,255,0.07)",
            border: "1px solid #2a3149",
            fontSize: 15,
            fontWeight: 800,
            color: "#9aa6c7",
            letterSpacing: 0.6,
          }}
        >
          reels-studio v2 · NLE
        </span>
      </div>
      <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 14 }}>
        <span
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: 16,
            fontWeight: 900,
            letterSpacing: 1.4,
            color: "#7ef0a8",
          }}
        >
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: 5,
              backgroundColor: "#34d399",
              boxShadow: "0 0 12px #34d399",
            }}
          />
          RENDERING
        </span>
        <span
          style={{
            fontFamily: '"SFMono-Regular", "Menlo", "Consolas", monospace',
            fontSize: 20,
            fontWeight: 800,
            color: accent,
          }}
        >
          {mm}:{ss}:{ff}
        </span>
      </div>
    </div>
  );
};

function fallbackPovScene(templatePov: PovScene | undefined, caption: string | undefined, id: string): PovScene {
  return {
    id,
    kind: "pov",
    durationInFrames: 90,
    caption,
    mood: templatePov?.mood ?? "night",
    accent: templatePov?.accent,
    avatar: templatePov?.avatar,
  };
}

export const PovStudio: React.FC<TemplateProps> = ({ script, showSafeZones }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const timeline = useMemo(() => buildTimeline(script), [script]);
  const captions = useMemo(
    () => resolveCaptions(script as ReelScript, timeline),
    [script, timeline],
  );
  const loc = locateFrame(timeline, frame);

  const firstPovScene = timeline.scenes.find((span) => isPovScene(span.scene))
    ?.scene as PovScene | undefined;

  let accent = DEFAULT_ACCENT;
  let mood: PovMood = "night";
  let avatar: PovAvatarStyle | undefined = firstPovScene?.avatar;
  let deskFrame = frame;
  let model: PovOverlayModel | null = null;
  let localFrame = loc.localFrame;

  if (loc.phase === "hook") {
    mood = firstPovScene?.mood ?? "night";
    accent = firstPovScene?.accent ?? DEFAULT_ACCENT;
    model = {
      text: script.hook.text,
      highlight: script.hook.highlight,
      subtext: script.hook.subtext,
      pill: firstPovScene?.ctaPill,
    };
  } else if (loc.phase === "scene") {
    const span = timeline.scenes[loc.sceneIndex];
    const rawScene = span.scene;
    const pov = isPovScene(rawScene)
      ? rawScene
      : fallbackPovScene(firstPovScene, rawScene.caption, rawScene.id);
    accent = pov.accent ?? firstPovScene?.accent ?? DEFAULT_ACCENT;
    mood = pov.mood ?? "night";
    avatar = pov.avatar ?? firstPovScene?.avatar;
    localFrame = loc.localFrame;
    model = {
      text: pov.povText ?? script.hook.text,
      highlight: pov.povHighlight ?? (pov.povText ? undefined : script.hook.highlight),
      subtext: pov.povSubtext ?? (pov.povText ? undefined : script.hook.subtext),
      pill: pov.ctaPill ?? firstPovScene?.ctaPill,
    };
  } else {
    const lastSpan = timeline.scenes[timeline.scenes.length - 1];
    const lastScene = lastSpan?.scene;
    const pov = isPovScene(lastScene)
      ? lastScene
      : fallbackPovScene(firstPovScene, lastScene?.caption, lastScene?.id ?? "cta");
    accent = pov.accent ?? firstPovScene?.accent ?? DEFAULT_ACCENT;
    mood = pov.mood ?? "night";
    avatar = pov.avatar ?? firstPovScene?.avatar;
  }

  return (
    <AbsoluteFill style={{ backgroundColor: "#070910", fontFamily: KOREAN_FONT_STACK }}>
      {/* NLE workspace backdrop */}
      <AbsoluteFill
        style={{
          background:
            "radial-gradient(900px 620px at 18% 8%, rgba(122, 92, 255, 0.22), rgba(122, 92, 255, 0) 70%), radial-gradient(900px 620px at 86% 92%, rgba(34, 211, 238, 0.16), rgba(34, 211, 238, 0) 70%), linear-gradient(180deg, #0b0e18 0%, #070910 100%)",
        }}
      />
      <AbsoluteFill
        style={{
          backgroundImage:
            "linear-gradient(rgba(255,255,255,0.028) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.028) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
          opacity: 0.7,
        }}
      />

      {/* PROGRAM monitor */}
      <div
        style={{
          position: "absolute",
          left: 36,
          right: 36,
          top: 110,
          height: 662,
          borderRadius: 24,
          backgroundColor: "rgba(12, 15, 23, 0.96)",
          border: "1.5px solid #262d44",
          boxShadow: `0 24px 60px rgba(0,0,0,0.5), 0 0 0 1px ${hexAlpha(accent, 0.18)}`,
          padding: 16,
          boxSizing: "border-box",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            height: 30,
            marginBottom: 8,
            padding: "0 4px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 9, height: 9, borderRadius: 9, background: accent, boxShadow: `0 0 10px ${accent}` }} />
            <span style={{ fontSize: 16, fontWeight: 900, letterSpacing: 1.8, color: "#c9d3f2" }}>
              PROGRAM · ReelsPovStudio
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            {["9:16", "1080×1920", `${timeline.fps} FPS`].map((chip) => (
              <span
                key={chip}
                style={{
                  fontSize: 13,
                  fontWeight: 800,
                  letterSpacing: 0.8,
                  color: "#8e99ba",
                  padding: "3px 10px",
                  borderRadius: 7,
                  border: "1px solid #2a3149",
                  backgroundColor: "rgba(255,255,255,0.035)",
                }}
              >
                {chip}
              </span>
            ))}
          </div>
        </div>
        <div
          style={{
            width: "100%",
            height: 564,
            borderRadius: 16,
            overflow: "hidden",
            border: `1.5px solid ${hexAlpha(accent, 0.35)}`,
            boxShadow: `inset 0 0 60px rgba(0,0,0,0.65), 0 0 30px ${hexAlpha(accent, 0.16)}`,
            backgroundColor: "#0c0a1e",
          }}
        >
          <DeskRoomScene frame={deskFrame} mood={mood} accent={accent} avatar={avatar} />
        </div>
      </div>

      {/* big POV overlay text + comment-funnel CTA pill */}
      {model ? <PovPlate model={model} accent={accent} localFrame={localFrame} /> : null}

      {/* captions */}
      <CaptionBar captions={captions} accent={accent} lift={214} insetLeft={110} insetRight={110} />

      {/* end-screen CTA */}
      {loc.phase === "cta" ? (
        <CtaBanner
          cta={script.cta}
          startFrame={timeline.cta.startFrame}
          accent={accent}
          footnote="reels-studio v2 · ReelsPovStudio"
        />
      ) : null}

      {/* in-composition NLE timeline */}
      <NleTimeline script={script as ReelScript} timeline={timeline} frame={frame} accent={accent} />

      {/* editor chrome */}
      <TopBar script={script as ReelScript} frame={frame} fps={fps} accent={accent} />

      <SafeZoneGuide visible={showSafeZones} />
    </AbsoluteFill>
  );
};
