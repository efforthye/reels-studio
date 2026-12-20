import React from "react";
import { AbsoluteFill, Img, OffthreadVideo, staticFile } from "remotion";
import type { Scene } from "../schema";

export interface ResolvedClip {
  type: "video_clip" | "image";
  src: string;
  fit: "cover" | "contain";
  loop: boolean;
}

/**
 * A scene can opt into an external cut via `scene.clip` (structured) or the
 * `mediaUrl` shorthand. Without one, the template renders the scene itself.
 */
export function resolveClipSource(scene: Scene): ResolvedClip | null {
  const clip = scene.clip;
  if (clip && clip.type !== "template" && clip.src) {
    return {
      type: clip.type,
      src: clip.src,
      fit: clip.fit ?? "cover",
      loop: clip.loop ?? false,
    };
  }
  if (scene.mediaUrl) {
    return { type: "video_clip", src: scene.mediaUrl, fit: "cover", loop: false };
  }
  return null;
}

export function toRemotionSrc(src: string): string {
  return /^https?:\/\//.test(src) ? src : staticFile(src);
}

export interface MediaClipProps {
  clip: ResolvedClip;
}

/**
 * Renders an optional AI-generated video cut or still image full-bleed.
 * Overlays (captions, hook, CTA) stay in the template and sit on top.
 */
export const MediaClip: React.FC<MediaClipProps> = ({ clip }) => {
  const resolved = toRemotionSrc(clip.src);
  return (
    <AbsoluteFill style={{ backgroundColor: "#000000" }}>
      {clip.type === "image" ? (
        <Img
          src={resolved}
          style={{ width: "100%", height: "100%", objectFit: clip.fit }}
        />
      ) : (
        <OffthreadVideo
          src={resolved}
          muted
          style={{ width: "100%", height: "100%", objectFit: clip.fit }}
        />
      )}
    </AbsoluteFill>
  );
};
