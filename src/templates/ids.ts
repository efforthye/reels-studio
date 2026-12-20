/**
 * Template id → Remotion composition id map.
 * Kept JSX-free so plain Node scripts (scripts/render.mjs) can import it.
 */
export const COMPOSITION_IDS = {
  "in-this-town": "ReelsInThisTown",
  "ai-news": "ReelsAiNews",
  "pov-studio": "ReelsPovStudio",
} as const;

export type KnownTemplateId = keyof typeof COMPOSITION_IDS;
