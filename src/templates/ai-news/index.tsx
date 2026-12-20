import React, { useMemo } from "react";
import {
  AbsoluteFill,
  interpolate,
  useCurrentFrame,
  type CalculateMetadataFunction,
} from "remotion";
import type { NewsScene, ReelScript } from "../../core/schema";
import { isNewsScene } from "../../core/schema";
import { resolveCaptions } from "../../core/captions";
import { buildTimeline, locateFrame } from "../../core/timeline";
import { CaptionBar } from "../../core/components/CaptionBar";
import { CtaBanner } from "../../core/components/CtaBanner";
import { HookBanner } from "../../core/components/HookBanner";
import { MediaClip, resolveClipSource } from "../../core/components/MediaClip";
import { SafeZoneGuide } from "../../core/components/SafeZoneGuide";
import { COLORS, KOREAN_FONT_STACK, NEWS_ACCENTS, SAFE_ZONES } from "../../core/theme";
import type { TemplateProps } from "../types";
import { NewsBackdrop } from "./NewsBackdrop";
import { NewsSceneView } from "./NewsSceneView";

export const calculateAiNewsMetadata: CalculateMetadataFunction<TemplateProps> = ({ props }) => {
  const timeline = buildTimeline(props.script);
  return {
    durationInFrames: timeline.totalFrames,
    fps: timeline.fps,
    width: timeline.width,
    height: timeline.height,
    props,
  };
};

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

function sceneAccent(scene: NewsScene, index: number): string {
  return scene.accent ?? NEWS_ACCENTS[index % NEWS_ACCENTS.length];
}

/** Fallback when a non-news scene (e.g. a town scene) is rendered here. */
function toNewsScene(scene: ReelScript["scenes"][number]): NewsScene {
  if (isNewsScene(scene)) return scene;
  return {
    id: scene.id,
    kind: "news",
    durationInFrames: scene.durationInFrames,
    caption: scene.caption,
    narration: scene.narration,
    clip: scene.clip,
    mediaUrl: scene.mediaUrl,
    videoProvider: scene.videoProvider,
    kicker: "REELS STUDIO",
    headline: scene.caption ?? scene.id,
    layout: "hero",
  };
}

export const AiNews: React.FC<TemplateProps> = ({ script, showSafeZones }) => {
  const frame = useCurrentFrame();
  const timeline = useMemo(() => buildTimeline(script), [script]);
  const captions = useMemo(
    () => resolveCaptions(script as ReelScript, timeline),
    [script, timeline],
  );
  const loc = locateFrame(timeline, frame);

  let accent: string = COLORS.cyan;
  let chapterLabel = "INTRO";
  let flash = 0;
  let sceneLayer: React.ReactNode = null;
  let heroText: React.ReactNode = null;
  let activeClip: ReturnType<typeof resolveClipSource> = null;

  if (loc.phase === "hook") {
    chapterLabel = "INTRO";
    heroText = (
      <HookBanner
        hook={script.hook}
        accent={COLORS.cyan}
        kicker="AI NEWS"
        outline="#05081a"
        top={400}
      />
    );
  } else if (loc.phase === "scene") {
    const span = timeline.scenes[loc.sceneIndex];
    const newsScene = toNewsScene(span.scene);
    accent = sceneAccent(newsScene, loc.sceneIndex);
    chapterLabel = `${String(loc.sceneIndex + 1).padStart(2, "0")} / ${String(timeline.scenes.length).padStart(2, "0")}`;

    const inFlash = interpolate(loc.localFrame, [0, 6], [0.45, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const isLast = loc.sceneIndex === timeline.scenes.length - 1;
    const outFlash = isLast
      ? 0
      : interpolate(loc.localFrame, [loc.durationInFrames - 3, loc.durationInFrames], [0, 0.25], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });
    flash = Math.max(inFlash, outFlash);

    activeClip = resolveClipSource(span.scene);
    sceneLayer = activeClip ? null : (
      <NewsSceneView
        scene={newsScene}
        localFrame={loc.localFrame}
        index={loc.sceneIndex}
        accent={accent}
      />
    );
  } else {
    accent = COLORS.cyan;
    chapterLabel = "OUTRO";
    sceneLayer = (
      <CtaBanner cta={script.cta} startFrame={timeline.cta.startFrame} accent={COLORS.cyan} />
    );
  }

  return (
    <AbsoluteFill style={{ backgroundColor: "#05081a", fontFamily: KOREAN_FONT_STACK }}>
      {activeClip ? <MediaClip clip={activeClip} /> : <NewsBackdrop accent={accent} frame={frame} />}
      {sceneLayer}
      {heroText}

      {/* header: live chip + chapter + per-scene progress bars */}
      <div
        style={{
          position: "absolute",
          left: 78,
          right: 128,
          top: SAFE_ZONES.top + 26,
          fontFamily: KOREAN_FONT_STACK,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 18,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 14,
              fontSize: 28,
              fontWeight: 900,
              letterSpacing: 3.5,
              color: "#ffffff",
            }}
          >
            <span
              style={{
                width: 16,
                height: 16,
                borderRadius: 8,
                backgroundColor: accent,
                boxShadow: `0 0 20px ${accent}`,
              }}
            />
            AI NEWS
          </div>
          <div
            style={{
              fontSize: 26,
              fontWeight: 800,
              letterSpacing: 2,
              color: "rgba(255,255,255,0.62)",
            }}
          >
            {chapterLabel}
          </div>
        </div>

        <div style={{ display: "flex", gap: 10 }}>
          {timeline.scenes.map((span, index) => {
            const scene = toNewsScene(span.scene);
            const ratio = loc.phase === "cta" ? 1 : clamp((frame - span.startFrame) / span.durationInFrames, 0, 1);
            return (
              <div
                key={`${span.scene.id}-${index}`}
                style={{
                  flex: 1,
                  height: 8,
                  borderRadius: 4,
                  backgroundColor: "rgba(255,255,255,0.16)",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    width: `${ratio * 100}%`,
                    height: "100%",
                    borderRadius: 4,
                    backgroundColor: sceneAccent(scene, index),
                  }}
                />
              </div>
            );
          })}
        </div>
      </div>

      <AbsoluteFill style={{ backgroundColor: "#ffffff", opacity: flash, pointerEvents: "none" }} />
      <CaptionBar captions={captions} accent={accent} />
      <SafeZoneGuide visible={showSafeZones} />
    </AbsoluteFill>
  );
};
