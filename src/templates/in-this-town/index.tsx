import React, { useMemo } from "react";
import {
  AbsoluteFill,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
  type CalculateMetadataFunction,
} from "remotion";
import type {
  ReelScript,
  RendererKind,
  Scene,
  TimeOfDay,
  TownProp,
  TownScene,
  TownSpeech,
} from "../../core/schema";
import { isNewsScene, isTownScene } from "../../core/schema";
import { resolveCaptions } from "../../core/captions";
import { buildTimeline, locateFrame } from "../../core/timeline";
import { CaptionBar } from "../../core/components/CaptionBar";
import { CtaBanner } from "../../core/components/CtaBanner";
import { HookBanner } from "../../core/components/HookBanner";
import { MediaClip, resolveClipSource } from "../../core/components/MediaClip";
import { SafeZoneGuide } from "../../core/components/SafeZoneGuide";
import { KOREAN_FONT_STACK, SAFE_ZONES } from "../../core/theme";
import type { TemplateProps } from "../types";
import { FloatingProps } from "./FloatingProps";
import { CAST_PRESETS, normalizeCharacter, project, withTownDefaults } from "./townLayout";
import { TownStage, applyCamera, computeCamera } from "./TownStage";
import { ThreeTownStage } from "./ThreeTownScene";
import { computeThreeCamera, projectTownPoint } from "./threeCamera";

export const calculateInThisTownMetadata: CalculateMetadataFunction<TemplateProps> = ({
  props,
}) => {
  const timeline = buildTimeline(props.script);
  return {
    durationInFrames: timeline.totalFrames,
    fps: timeline.fps,
    width: timeline.width,
    height: timeline.height,
    props,
  };
};

const TIME_LABEL: Record<TimeOfDay, string> = {
  day: "낮",
  sunset: "노을",
  night: "밤",
};

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

/** Convert any scene (even a news one) into something the town can render. */
function toTownScene(scene: Scene | undefined): TownScene {
  if (!scene) {
    return { id: "fallback", kind: "town", durationInFrames: 90 };
  }
  if (isTownScene(scene)) return scene;
  const headline = isNewsScene(scene)
    ? scene.headline.replace(/\n/g, " ").trim()
    : (scene.povText ?? scene.caption ?? scene.id).replace(/\n/g, " ").trim();
  return {
    id: scene.id,
    kind: "town",
    durationInFrames: scene.durationInFrames,
    caption: scene.caption ?? headline,
    narration: scene.narration,
    clip: scene.clip,
    mediaUrl: scene.mediaUrl,
    videoProvider: scene.videoProvider,
    speech: Array.from(headline).length <= 26 ? { text: headline } : undefined,
  };
}

/* ------------------------------------------------------------------ */
/* Overlay pieces                                                      */
/* ------------------------------------------------------------------ */

const LocationPill: React.FC<{ location: string; timeOfDay: TimeOfDay }> = ({
  location,
  timeOfDay,
}) => (
  <div
    style={{
      position: "absolute",
      left: 64,
      top: SAFE_ZONES.top + 24,
      display: "flex",
      alignItems: "center",
      gap: 14,
      padding: "14px 30px 14px 22px",
      borderRadius: 999,
      backgroundColor: "rgba(255,255,255,0.94)",
      border: "5px solid #171a2e",
      boxShadow: "0 8px 0 rgba(23,26,46,0.28)",
      color: "#171a2e",
      fontSize: 34,
      fontWeight: 900,
    }}
  >
    <svg width="40" height="40" viewBox="0 0 40 40">
      <rect x="5" y="4" width="30" height="14" rx="3" fill="#8ce99a" stroke="#2f9e44" strokeWidth="3" />
      <rect x="4" y="18" width="32" height="18" rx="3" fill="#5ecb6b" stroke="#2f9e44" strokeWidth="3" />
    </svg>
    <span>{location}</span>
    <span style={{ opacity: 0.4 }}>·</span>
    <span>{TIME_LABEL[timeOfDay]}</span>
  </div>
);

const SpeechBubble: React.FC<{
  speech: TownSpeech;
  x: number;
  bottom: number;
  maxWidth: number;
  localFrame: number;
}> = ({ speech, x, bottom, maxWidth, localFrame }) => {
  const { fps } = useVideoConfig();
  const enter = spring({
    frame: Math.max(0, localFrame - 5),
    fps,
    config: { damping: 12, stiffness: 170, mass: 0.7 },
  });

  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: bottom,
        width: "max-content",
        transform: `translate(-50%, -100%) scale(${interpolate(enter, [0, 1], [0.6, 1])})`,
        transformOrigin: "50% 100%",
        opacity: enter,
        maxWidth,
        backgroundColor: "#ffffff",
        border: "6px solid #171a2e",
        borderRadius: 30,
        padding: "14px 30px 18px",
        boxShadow: "0 10px 0 rgba(23,26,46,0.28)",
        textAlign: "center",
        color: "#171a2e",
        fontWeight: 800,
        fontSize: 38,
        lineHeight: 1.3,
      }}
    >
      {speech.speaker ? (
        <div style={{ fontSize: 26, fontWeight: 900, color: "#ff5d8f", marginBottom: 2 }}>
          {speech.speaker}
        </div>
      ) : null}
      <div>{speech.text}</div>
      <div
        style={{
          position: "absolute",
          left: "50%",
          bottom: -23,
          width: 34,
          height: 34,
          backgroundColor: "#ffffff",
          borderRight: "6px solid #171a2e",
          borderBottom: "6px solid #171a2e",
          transform: "translateX(-50%) rotate(45deg)",
        }}
      />
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Scene scenery (town + hero overlays)                                */
/* ------------------------------------------------------------------ */

interface TownSceneryProps {
  town: ReturnType<typeof withTownDefaults>;
  speech?: TownSpeech;
  cameraOverride?: TownScene["camera"];
  localFrame: number;
  durationInFrames: number;
  showLocation?: boolean;
  showLabels?: boolean;
  /** true → real three.js pastel 3D diorama. false → classic SVG isometric. */
  use3d?: boolean;
}

const TownScenery: React.FC<TownSceneryProps> = ({
  town,
  speech,
  cameraOverride,
  localFrame,
  durationInFrames,
  showLocation = true,
  showLabels = true,
  use3d = false,
}) => {
  const mayor =
    town.characters.find((character) => character.role === "mayor") ?? town.characters[0];

  let anchor = { x: 540, y: 1200 };
  let bubbleBottom = 900;
  if (mayor) {
    if (use3d) {
      const cam3 = computeThreeCamera(town.focus, cameraOverride, localFrame, durationInFrames);
      // Chibi character height ≈ 2.2 world units at mayor scale (0.78).
      const headHeight = 2.2 * ((mayor.scale ?? 0.78) / 0.78) + 0.12;
      const head = projectTownPoint(cam3, mayor.x, mayor.y, headHeight);
      anchor = { x: head.x, y: head.y };
      // DOM `bottom` is measured from the bottom edge, screen projection from the top.
      bubbleBottom = 1920 - anchor.y + 12;
    } else {
      const cam = computeCamera(town.focus, cameraOverride, localFrame, durationInFrames);
      const feet = applyCamera(cam, project(mayor.x, mayor.y, 0));
      const scale = (mayor.scale ?? 0.86) * cam.zoom;
      anchor = { x: feet.x, y: feet.y - 334 * scale };
      bubbleBottom = anchor.y - 18;
    }
  }
  const bubbleX = clamp(anchor.x, use3d ? 250 : 300, use3d ? 830 : 780);
  const bubbleMaxWidth = Math.min(use3d ? 900 : 860, 2 * (Math.min(bubbleX, 1080 - bubbleX) - 40));

  const svgStage = (
    <TownStage
      timeOfDay={town.timeOfDay}
      weather={town.weather}
      focus={town.focus}
      buildings={town.buildings}
      characters={town.characters}
      cameraOverride={cameraOverride}
      localFrame={localFrame}
      durationInFrames={durationInFrames}
      showLabels={showLabels}
    />
  );

  return (
    <>
      {use3d ? (
        <ThreeTownStage
          timeOfDay={town.timeOfDay}
          weather={town.weather}
          focus={town.focus}
          buildings={town.buildings}
          characters={town.characters}
          cameraOverride={cameraOverride}
          localFrame={localFrame}
          durationInFrames={durationInFrames}
          showLabels={showLabels}
          propsForScene={town.props as TownProp[]}
          fallback={svgStage}
        />
      ) : (
        svgStage
      )}

      {showLocation ? <LocationPill location={town.location} timeOfDay={town.timeOfDay} /> : null}

      {!use3d && town.props.length > 0 ? (
        <FloatingProps
          items={town.props as TownProp[]}
          cx={bubbleX}
          cy={anchor.y - 40}
          frame={localFrame}
        />
      ) : null}

      {speech ? (
        <SpeechBubble
          speech={speech}
          x={bubbleX}
          bottom={bubbleBottom}
          maxWidth={bubbleMaxWidth}
          localFrame={localFrame}
        />
      ) : null}
    </>
  );
};

/* ------------------------------------------------------------------ */
/* Composition                                                         */
/* ------------------------------------------------------------------ */

export const InThisTown: React.FC<TemplateProps> = ({ script, showSafeZones }) => {
  const frame = useCurrentFrame();
  const rendererKind: RendererKind = script.renderer ?? "svg";
  const use3d = rendererKind === "three3d" || rendererKind === "roblox-studio";
  const timeline = useMemo(() => buildTimeline(script), [script]);
  const captions = useMemo(
    () => resolveCaptions(script as ReelScript, timeline),
    [script, timeline],
  );
  const loc = locateFrame(timeline, frame);

  const firstTown = toTownScene(timeline.scenes[0]?.scene);
  const lastSpan = timeline.scenes[timeline.scenes.length - 1];
  const lastTown = toTownScene(lastSpan?.scene);

  let scenery: React.ReactNode;
  let flash = 0;

  if (loc.phase === "hook") {
    const opening = withTownDefaults(firstTown);
    const openingTown = {
      ...opening,
      focus: "wide" as const,
      characters: CAST_PRESETS.wide.map((character, index) => normalizeCharacter(character, index)),
      props: [] as TownProp[],
    };
    scenery = (
      <>
        <TownScenery
          town={openingTown}
          localFrame={loc.localFrame}
          durationInFrames={loc.durationInFrames}
          showLocation={false}
          showLabels={false}
          use3d={use3d}
        />
        <HookBanner
          hook={script.hook}
          accent="#ffd447"
          kicker="IN THIS TOWN"
          top={300}
        />
      </>
    );
  } else if (loc.phase === "scene") {
    const span = timeline.scenes[loc.sceneIndex];
    const rawScene = span.scene;
    const clip = resolveClipSource(rawScene);

    const inFlash = interpolate(loc.localFrame, [0, 6], [0.55, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const isLast = loc.sceneIndex === timeline.scenes.length - 1;
    const outFlash = isLast
      ? 0
      : interpolate(loc.localFrame, [loc.durationInFrames - 3, loc.durationInFrames], [0, 0.3], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        });
    flash = Math.max(inFlash, outFlash);

    if (clip) {
      // Optional provider clip (AI video cut or still) replaces the template stage.
      scenery = <MediaClip clip={clip} />;
    } else {
      const townScene = toTownScene(rawScene);
      const town = withTownDefaults(townScene);
      scenery = (
        <TownScenery
          town={town}
          speech={townScene.speech}
          cameraOverride={townScene.camera}
          localFrame={loc.localFrame}
          durationInFrames={loc.durationInFrames}
          use3d={use3d}
        />
      );
    }
  } else {
    const ending = withTownDefaults(lastTown);
    scenery = (
      <>
        <TownScenery
          town={ending}
          localFrame={loc.localFrame}
          durationInFrames={loc.durationInFrames}
          showLocation={false}
          showLabels={false}
          use3d={use3d}
        />
        <CtaBanner
          cta={script.cta}
          startFrame={timeline.cta.startFrame}
          accent="#ffd447"
        />
      </>
    );
  }

  return (
    <AbsoluteFill style={{ backgroundColor: "#14162b", fontFamily: KOREAN_FONT_STACK }}>
      {scenery}
      <AbsoluteFill style={{ backgroundColor: "#ffffff", opacity: flash, pointerEvents: "none" }} />
      <CaptionBar
        captions={captions}
        accent={use3d ? "#ffe066" : "#ffd447"}
        variant={use3d ? "outline" : "pill"}
        lift={use3d ? 24 : 0}
      />
      <SafeZoneGuide visible={showSafeZones} />
    </AbsoluteFill>
  );
};
