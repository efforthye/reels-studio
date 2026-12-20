import type { CaptionWord, ReelScript } from "./schema";
import { framesToMs } from "./timeline";
import type { Timeline } from "./timeline";

export interface ResolvedCaption {
  text: string;
  startMs: number;
  endMs: number;
  words: CaptionWord[];
  source: "explicit" | "scene";
}

/**
 * Split a caption into word-level timings, weighted by character length so
 * longer Korean eojeol stay on screen a little longer.
 */
export function splitCaptionWords(
  text: string,
  startMs: number,
  endMs: number,
): CaptionWord[] {
  const tokens = text.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const total = Math.max(1, endMs - startMs);
  const weights = tokens.map((token) => Math.max(1, Array.from(token).length));
  const sum = weights.reduce((acc, value) => acc + value, 0);
  let cursor = startMs;
  return tokens.map((token, index) => {
    const duration = (total * weights[index]) / sum;
    const start = Math.round(cursor);
    const end =
      index === tokens.length - 1 ? endMs : Math.max(start + 1, Math.round(cursor + duration));
    cursor += duration;
    return { text: token, startMs: start, endMs: end };
  });
}

/**
 * Explicit `script.captions` win. Otherwise captions are derived from each
 * scene's `caption` field using the timeline, so writers can skip ms math.
 */
export function resolveCaptions(script: ReelScript, timeline: Timeline): ResolvedCaption[] {
  const explicit = script.captions ?? [];
  if (explicit.length > 0) {
    return explicit
      .map((cue): ResolvedCaption => ({
        text: cue.text,
        startMs: cue.startMs,
        endMs: cue.endMs,
        words:
          cue.words && cue.words.length > 0
            ? cue.words.map((word) => ({ ...word }))
            : splitCaptionWords(cue.text, cue.startMs, cue.endMs),
        source: "explicit",
      }))
      .sort((a, b) => a.startMs - b.startMs);
  }

  const derived: ResolvedCaption[] = [];
  for (const span of timeline.scenes) {
    const text = span.scene.caption?.trim();
    if (!text) continue;
    const startMs = Math.round(framesToMs(span.startFrame, timeline.fps));
    const endMs = Math.round(framesToMs(span.endFrame, timeline.fps));
    derived.push({
      text,
      startMs,
      endMs,
      words: splitCaptionWords(text, startMs, endMs),
      source: "scene",
    });
  }
  return derived;
}

export function getActiveCaption(
  captions: ResolvedCaption[],
  timeMs: number,
): ResolvedCaption | null {
  for (const cue of captions) {
    if (timeMs >= cue.startMs && timeMs < cue.endMs) return cue;
  }
  return null;
}

export function getActiveWordIndex(cue: ResolvedCaption, timeMs: number): number {
  for (let index = 0; index < cue.words.length; index += 1) {
    const word = cue.words[index];
    if (timeMs >= word.startMs && timeMs < word.endMs) return index;
  }
  return -1;
}
