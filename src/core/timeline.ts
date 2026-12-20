/**
 * Timeline helpers — turn a ReelScript into frame-accurate spans.
 * Pure TypeScript with type-only imports, so Node can run it directly.
 */
import type { ReelScript, Scene } from "./schema";

export const DEFAULT_HOOK_FRAMES = 60;
export const DEFAULT_CTA_FRAMES = 75;

export interface PhaseSpan {
  startFrame: number;
  endFrame: number;
  durationInFrames: number;
}

export interface SceneSpan {
  scene: Scene;
  index: number;
  startFrame: number;
  endFrame: number;
  durationInFrames: number;
}

export interface Timeline {
  fps: number;
  width: number;
  height: number;
  hook: PhaseSpan;
  scenes: SceneSpan[];
  cta: PhaseSpan;
  totalFrames: number;
}

export type PhaseName = "hook" | "scene" | "cta";

export interface FrameLocation {
  phase: PhaseName;
  /** Index inside timeline.scenes, or -1 for hook/cta. */
  sceneIndex: number;
  /** Frame relative to the start of the current phase/scene. */
  localFrame: number;
  durationInFrames: number;
}

export function buildTimeline(script: ReelScript): Timeline {
  const fps = Math.max(1, Math.round(script.aspect?.fps ?? 30));
  const width = Math.max(1, Math.round(script.aspect?.width ?? 1080));
  const height = Math.max(1, Math.round(script.aspect?.height ?? 1920));

  const hookLen = Math.max(1, Math.round(script.hook?.durationInFrames ?? DEFAULT_HOOK_FRAMES));
  const ctaLen = Math.max(1, Math.round(script.cta?.durationInFrames ?? DEFAULT_CTA_FRAMES));

  const hook: PhaseSpan = { startFrame: 0, endFrame: hookLen, durationInFrames: hookLen };
  let cursor = hookLen;

  const scenes: SceneSpan[] = [];
  (script.scenes ?? []).forEach((scene, index) => {
    const durationInFrames = Math.max(1, Math.round(scene.durationInFrames));
    scenes.push({
      scene,
      index,
      startFrame: cursor,
      endFrame: cursor + durationInFrames,
      durationInFrames,
    });
    cursor += durationInFrames;
  });

  const cta: PhaseSpan = {
    startFrame: cursor,
    endFrame: cursor + ctaLen,
    durationInFrames: ctaLen,
  };
  cursor += ctaLen;

  return { fps, width, height, hook, scenes, cta, totalFrames: Math.max(1, cursor) };
}

export function getTotalDurationInFrames(script: ReelScript): number {
  return buildTimeline(script).totalFrames;
}

export function locateFrame(timeline: Timeline, frame: number): FrameLocation {
  if (frame < timeline.hook.endFrame) {
    return {
      phase: "hook",
      sceneIndex: -1,
      localFrame: Math.max(0, frame - timeline.hook.startFrame),
      durationInFrames: timeline.hook.durationInFrames,
    };
  }
  for (const span of timeline.scenes) {
    if (frame >= span.startFrame && frame < span.endFrame) {
      return {
        phase: "scene",
        sceneIndex: span.index,
        localFrame: frame - span.startFrame,
        durationInFrames: span.durationInFrames,
      };
    }
  }
  return {
    phase: "cta",
    sceneIndex: -1,
    localFrame: Math.max(0, frame - timeline.cta.startFrame),
    durationInFrames: timeline.cta.durationInFrames,
  };
}

export function framesToMs(frames: number, fps: number): number {
  return (frames / fps) * 1000;
}

export function msToFrames(ms: number, fps: number): number {
  return (ms / 1000) * fps;
}

export function secondsToFrames(seconds: number, fps: number): number {
  return Math.round(seconds * fps);
}
