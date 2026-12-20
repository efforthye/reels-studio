import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import {
  getActiveCaption,
  getActiveWordIndex,
  type ResolvedCaption,
} from "../captions";
import { KOREAN_FONT_STACK, SAFE_ZONES } from "../theme";

export interface CaptionBarProps {
  captions: ResolvedCaption[];
  accent?: string;
  /** Extra pixels above the bottom safe-zone line. */
  lift?: number;
  /** Override horizontal insets if a template needs it. */
  insetLeft?: number;
  insetRight?: number;
}

/**
 * Bottom caption pill inside the Reels safe area.
 * Word-level highlight when timings exist (auto-split when omitted).
 */
export const CaptionBar: React.FC<CaptionBarProps> = ({
  captions,
  accent = "#ffd447",
  lift = 0,
  insetLeft = 70,
  insetRight = 130,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const timeMs = (frame / fps) * 1000;
  const cue = getActiveCaption(captions, timeMs);

  if (!cue) return null;

  const activeWord = getActiveWordIndex(cue, timeMs);
  const cueStartFrame = (cue.startMs / 1000) * fps;
  const enter = spring({
    frame: Math.max(0, frame - cueStartFrame),
    fps,
    config: { damping: 15, stiffness: 190, mass: 0.6 },
  });

  // Fit the caption on one line when possible: estimate width in em and shrink.
  const availableWidth = 1080 - insetLeft - insetRight - 68;
  const wordCount = Math.max(1, cue.words.length);
  const charCount = Array.from(cue.words.map((word) => word.text).join("")).length;
  const estimatedEm = charCount + wordCount * 0.36 + 0.5;
  const fontSize = Math.max(
    34,
    Math.min(60, Math.floor(availableWidth / estimatedEm / 2) * 2),
  );

  return (
    <div
      style={{
        position: "absolute",
        left: insetLeft,
        right: insetRight,
        bottom: SAFE_ZONES.bottom + lift,
        display: "flex",
        justifyContent: "center",
        fontFamily: KOREAN_FONT_STACK,
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          maxWidth: "100%",
          padding: "20px 34px",
          borderRadius: 26,
          backgroundColor: "rgba(16, 18, 36, 0.82)",
          border: "3px solid rgba(255, 255, 255, 0.16)",
          boxShadow: "0 10px 26px rgba(0, 0, 0, 0.28)",
          textAlign: "center",
          lineHeight: 1.28,
          fontSize,
          fontWeight: 900,
          color: "#ffffff",
          letterSpacing: -1,
          transformOrigin: "center bottom",
          transform: `translateY(${interpolate(enter, [0, 1], [26, 0])}px) scale(${interpolate(enter, [0, 1], [0.86, 1])})`,
          opacity: interpolate(enter, [0, 1], [0.3, 1]),
        }}
      >
        {cue.words.map((word, index) => {
          const isActive = index === activeWord;
          return (
            <span
              key={`${word.text}-${index}`}
              style={{
                display: "inline-block",
                margin: "0 0.16em",
                color: isActive ? accent : "#ffffff",
                transform: isActive ? "scale(1.12) translateY(-3px)" : "scale(1)",
                textShadow: isActive ? "0 4px 0 rgba(0,0,0,0.35)" : "none",
              }}
            >
              {word.text}
            </span>
          );
        })}
      </div>
    </div>
  );
};
