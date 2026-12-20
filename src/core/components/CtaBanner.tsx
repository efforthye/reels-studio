import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { CtaBlock } from "../schema";
import { KOREAN_FONT_STACK } from "../theme";
import { splitLines } from "./text";

export interface CtaBannerProps {
  cta: CtaBlock;
  /** Global frame where the CTA phase starts. */
  startFrame: number;
  accent?: string;
  /** Show the pulsing "+ 팔로우" button (default true). */
  showFollowButton?: boolean;
  /** Optional small footnote under the button. */
  footnote?: string;
}

/**
 * End-screen call-to-action. Sits over a dark gradient so it reads well on
 * top of either template.
 */
export const CtaBanner: React.FC<CtaBannerProps> = ({
  cta,
  startFrame,
  accent = "#ffd447",
  showFollowButton = true,
  footnote,
}) => {
  const globalFrame = useCurrentFrame();
  const frame = Math.max(0, globalFrame - startFrame);
  const { fps } = useVideoConfig();

  const fadeIn = interpolate(frame, [0, 10], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const enter = spring({ frame, fps, config: { damping: 13, stiffness: 140 } });
  const buttonEnter = spring({
    frame: Math.max(0, frame - 10),
    fps,
    config: { damping: 11, stiffness: 170 },
  });
  const pulse = 1 + 0.04 * Math.sin(frame / 4.5);
  const arrowBounce = Math.abs(Math.sin(frame / 6)) * 18;

  const lines = splitLines(cta.text);
  const longestLine = Math.max(1, ...lines.map((line) => Array.from(line).length));
  const fontSize = longestLine <= 8 ? 104 : longestLine <= 11 ? 86 : 72;

  return (
    <AbsoluteFill
      style={{
        pointerEvents: "none",
        fontFamily: KOREAN_FONT_STACK,
        opacity: fadeIn,
        background:
          "linear-gradient(180deg, rgba(10,12,28,0.10) 0%, rgba(10,12,28,0.70) 42%, rgba(10,12,28,0.94) 100%)",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: 70,
          right: 130,
          top: 760,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
         textAlign: "center",
          transform: `translateY(${interpolate(enter, [0, 1], [70, 0])}px) scale(${interpolate(enter, [0, 1], [0.82, 1])})`,
          opacity: enter,
        }}
      >
        <div style={{ width: 120, height: 10, borderRadius: 5, backgroundColor: accent, marginBottom: 34 }} />

        {lines.map((line, index) => (
          <div
            key={`${line}-${index}`}
            style={{
              fontSize,
              fontWeight: 900,
              lineHeight: 1.14,
              letterSpacing: -2,
              color: "#ffffff",
              textShadow: "0 6px 0 rgba(0,0,0,0.35)",
              whiteSpace: "nowrap",
            }}
          >
            {line}
          </div>
        ))}

        {cta.subtext ? (
          <div
            style={{
              marginTop: 28,
              fontSize: 42,
              fontWeight: 700,
              lineHeight: 1.35,
              color: "rgba(255,255,255,0.82)",
              maxWidth: 780,
            }}
          >
            {cta.subtext}
          </div>
        ) : null}

        {showFollowButton ? (
          <div
            style={{
              marginTop: 46,
              display: "flex",
              alignItems: "center",
              gap: 20,
              padding: "26px 52px",
              borderRadius: 999,
              backgroundColor: accent,
              color: "#14162b",
              fontSize: 52,
              fontWeight: 900,
              boxShadow: "0 12px 0 rgba(0,0,0,0.32)",
              transform: `scale(${interpolate(buttonEnter, [0, 1], [0.5, 1]) * pulse})`,
              opacity: buttonEnter,
            }}
          >
            <span style={{ fontSize: 58, lineHeight: 1 }}>+</span>
            <span>팔로우</span>
            {cta.handle ? (
              <span style={{ fontSize: 34, fontWeight: 800, opacity: 0.72 }}>{cta.handle}</span>
            ) : null}
          </div>
        ) : null}

        <svg
          width="86"
          height="86"
          viewBox="0 0 86 86"
          style={{ marginTop: 30, transform: `translateY(${arrowBounce}px)` }}
        >
          <path
            d="M16 26 L43 54 L70 26"
            fill="none"
            stroke={accent}
            strokeWidth="12"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>

        {footnote ? (
          <div style={{ marginTop: 8, fontSize: 28, fontWeight: 600, color: "rgba(255,255,255,0.45)" }}>
            {footnote}
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};
