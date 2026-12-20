import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { HookBlock } from "../schema";
import { KOREAN_FONT_STACK } from "../theme";
import { splitLines, splitByHighlight } from "./text";

export interface HookBannerProps {
  hook: HookBlock;
  accent?: string;
  /** Small tag above the hook text, e.g. "IN THIS TOWN". */
  kicker?: string;
  /** Text outline color used for the chunky 3D look. */
  outline?: string;
  /** Vertical position of the banner block (top edge), in px. */
  top?: number;
}

/**
 * Animated opening hook. Renders only during the hook phase — the parent
 * decides when to mount it.
 */
export const HookBanner: React.FC<HookBannerProps> = ({
  hook,
  accent = "#ffd447",
  kicker,
  outline = "#171a2e",
  top = 360,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const duration = hook.durationInFrames ?? 60;

  const enter = spring({
    frame: Math.max(0, frame),
    fps,
    config: { damping: 12, stiffness: 130, mass: 0.7 },
  });
  const exit = interpolate(frame, [duration - 8, duration], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const scale = interpolate(enter, [0, 1], [0.55, 1]) * (0.985 + 0.015 * Math.sin(frame / 4));
  const wobble = Math.sin(frame / 5) * 1.8 * enter;
  const subEnter = spring({
    frame: Math.max(0, frame - 8),
    fps,
    config: { damping: 14, stiffness: 160 },
  });

  const lines = splitLines(hook.text);
  const longestLine = Math.max(1, ...lines.map((line) => Array.from(line).length));
  const fontSize = longestLine <= 5 ? 156 : longestLine <= 7 ? 132 : longestLine <= 9 ? 112 : 96;

  const outlineStyle = (size: number): React.CSSProperties => ({
    textShadow: [
      `${size}px 0 0 ${outline}`,
      `-${size}px 0 0 ${outline}`,
      `0 ${size}px 0 ${outline}`,
      `0 -${size}px 0 ${outline}`,
      `${size * 0.7}px ${size * 0.7}px 0 ${outline}`,
      `-${size * 0.7}px ${size * 0.7}px 0 ${outline}`,
      `${size * 0.7}px -${size * 0.7}px 0 ${outline}`,
      `-${size * 0.7}px -${size * 0.7}px 0 ${outline}`,
      `0 ${size * 1.8}px 0 rgba(10, 12, 28, 0.35)`,
    ].join(", "),
  });

  return (
    <AbsoluteFill
      style={{
        pointerEvents: "none",
        alignItems: "center",
        justifyContent: "flex-start",
        paddingTop: top,
        opacity: exit,
        fontFamily: KOREAN_FONT_STACK,
      }}
    >
      {kicker ? (
        <div
          style={{
            marginBottom: 28,
            padding: "12px 30px",
            borderRadius: 999,
            backgroundColor: accent,
            color: outline,
            fontSize: 32,
            fontWeight: 900,
            letterSpacing: 3,
            boxShadow: `0 8px 0 ${outline}`,
            transform: `scale(${interpolate(enter, [0, 1], [0.6, 1])})`,
          }}
        >
          {kicker}
        </div>
      ) : null}

      <div
        style={{
          transform: `scale(${scale}) rotate(${wobble}deg)`,
          textAlign: "center",
          padding: "0 80px",
        }}
      >
        {lines.map((line, lineIndex) => (
          <div
            key={`${line}-${lineIndex}`}
            style={{
              fontSize,
              fontWeight: 900,
              lineHeight: 1.08,
              letterSpacing: -3,
              color: "#ffffff",
              whiteSpace: "nowrap",
              ...outlineStyle(Math.round(fontSize * 0.055)),
            }}
          >
            {splitByHighlight(line, hook.highlight).map((segment, segIndex) =>
              segment.match ? (
                <span
                  key={`${segment.text}-${segIndex}`}
                  style={{
                    color: accent,
                    display: "inline-block",
                    transform: "rotate(-2.5deg) translateY(-4px)",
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

      {hook.subtext ? (
        <div
          style={{
            marginTop: 36,
            padding: "18px 42px",
            borderRadius: 999,
            backgroundColor: "#ffffff",
            border: `6px solid ${outline}`,
            color: outline,
            fontSize: 46,
            fontWeight: 900,
            boxShadow: `0 10px 0 ${outline}`,
            transform: `translateY(${interpolate(subEnter, [0, 1], [40, 0])}px) scale(${interpolate(subEnter, [0, 1], [0.7, 1])})`,
            opacity: subEnter,
            textAlign: "center",
          }}
        >
          {hook.subtext}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
