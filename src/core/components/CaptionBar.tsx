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
  /**
   * "pill"    — dark rounded caption box (classic templates).
   * "outline" — bold white Korean text with a thick black stroke, centered in the
   *             lower third (the viral short-form / Roblox-reel caption look).
   */
  variant?: "pill" | "outline";
}

const OUTLINE_INK = "#111318";

/** Thick, crisp black outline + soft drop shadow built from layered text-shadows. */
function outlineShadow(radius: number): string {
  const ring: string[] = [];
  const steps = 12;
  for (let index = 0; index < steps; index += 1) {
    const angle = (Math.PI * 2 * index) / steps;
    const x = Math.round(Math.cos(angle) * radius);
    const y = Math.round(Math.sin(angle) * radius);
    ring.push(`${x}px ${y}px 0 ${OUTLINE_INK}`);
  }
  const inner: string[] = [];
  for (let index = 0; index < steps; index += 1) {
    const angle = (Math.PI * 2 * index) / steps;
    const x = Math.round(Math.cos(angle) * (radius * 0.55));
    const y = Math.round(Math.sin(angle) * (radius * 0.55));
    inner.push(`${x}px ${y}px 0 ${OUTLINE_INK}`);
  }
  return `${ring.join(", ")}, ${inner.join(", ")}, 0 ${Math.round(radius * 1.7)}px 10px rgba(0, 0, 0, 0.35)`;
}

/**
 * Bottom caption layer inside the Reels safe area.
 * Word-level highlight when timings exist (auto-split when omitted).
 */
export const CaptionBar: React.FC<CaptionBarProps> = ({
  captions,
  accent = "#ffd447",
  lift = 0,
  insetLeft = 70,
  insetRight = 130,
  variant = "pill",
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

  /* ------------------------------------------------------------------ */
  /* Outline variant — bold white text, thick black stroke               */
  /* ------------------------------------------------------------------ */
  if (variant === "outline") {
    const left = 48;
    const right = 48;
    const availableWidth = 1080 - left - right;
    const fullText = cue.words.map((word) => word.text).join(" ");
    const charCount = Array.from(fullText).length;
    const lines = Math.max(1, Math.ceil(charCount / 13));
    const perLine = Math.ceil(charCount / lines);
    const fontSize = Math.max(46, Math.min(94, Math.floor((availableWidth / Math.max(1, perLine)) / 1.02)));
    const strokeRadius = Math.max(6, Math.round(fontSize * 0.09));
    const strokeShadow = outlineShadow(strokeRadius);

    const renderWords = (layer: "outline" | "fill") =>
      cue.words.map((word, index) => {
        const isActive = index === activeWord;
        if (layer === "outline") {
          return (
            <span
              key={`o-${word.text}-${index}`}
              style={{
                display: "inline-block",
                margin: "0 0.14em",
                color: OUTLINE_INK,
                WebkitTextStroke: `${strokeRadius * 2}px ${OUTLINE_INK}`,
                transform: isActive ? "scale(1.1) translateY(-4px)" : "scale(1)",
              }}
            >
              {word.text}
            </span>
          );
        }
        return (
          <span
            key={`f-${word.text}-${index}`}
            style={{
              display: "inline-block",
              margin: "0 0.14em",
              color: isActive ? accent : "#ffffff",
              transform: isActive ? "scale(1.1) translateY(-4px)" : "scale(1)",
            }}
          >
            {word.text}
          </span>
        );
      });

    return (
      <div
        style={{
          position: "absolute",
          left,
          right,
          bottom: SAFE_ZONES.bottom + lift,
          display: "flex",
          justifyContent: "center",
          fontFamily: KOREAN_FONT_STACK,
          pointerEvents: "none",
        }}
      >
        <div
          style={{
            position: "relative",
            maxWidth: "100%",
            textAlign: "center",
            fontSize,
            fontWeight: 900,
            lineHeight: 1.16,
            letterSpacing: -2,
            wordBreak: "keep-all",
            transformOrigin: "center bottom",
            transform: `translateY(${interpolate(enter, [0, 1], [34, 0])}px) scale(${interpolate(enter, [0, 1], [0.84, 1])})`,
            opacity: interpolate(enter, [0, 1], [0.2, 1]),
          }}
        >
          {/* outline layer (painted behind the fill) */}
          <div
            aria-hidden="true"
            style={{
              position: "absolute",
              inset: 0,
              textShadow: strokeShadow,
              whiteSpace: "normal",
            }}
          >
            {renderWords("outline")}
          </div>
          {/* crisp white fill layer */}
          <div style={{ position: "relative", textShadow: `0 ${Math.round(strokeRadius * 0.4)}px 0 rgba(0,0,0,0.25)` }}>
            {renderWords("fill")}
          </div>
        </div>
      </div>
    );
  }

  /* ------------------------------------------------------------------ */
  /* Classic pill variant                                                */
  /* ------------------------------------------------------------------ */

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
