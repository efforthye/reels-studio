import React from "react";
import { spring, useVideoConfig } from "remotion";
import type { TownProp } from "../../core/schema";

export interface FloatingPropsProps {
  items: TownProp[];
  /** Screen anchor (usually above the mayor's head). */
  cx: number;
  cy: number;
  frame: number;
}

const OFFSETS: Array<[number, number]> = [
  [340, -150],
  [-320, -110],
  [260, -320],
  [-270, -310],
  [400, -300],
];

const PropIcon: React.FC<{ kind: TownProp; frame: number; delay: number }> = ({
  kind,
  frame,
  delay,
}) => {
  const { fps } = useVideoConfig();
  const pop = spring({
    frame: Math.max(0, frame - delay),
    fps,
    config: { damping: 10, stiffness: 180, mass: 0.6 },
  });

  switch (kind) {
    case "sparkle":
      return (
        <g transform={`scale(${pop})`}>
          <path
            d="M0 -32 Q5 -5 32 0 Q5 5 0 32 Q-5 5 -32 0 Q-5 -5 0 -32 Z"
            fill="#fff3a3"
            stroke="#f5b400"
            strokeWidth={4}
            strokeLinejoin="round"
          />
          <path
            d="M26 -30 Q28 -20 38 -18 Q28 -16 26 -6 Q24 -16 14 -18 Q24 -20 26 -30 Z"
            fill="#ffffff"
          />
        </g>
      );
    case "heart":
      return (
        <g transform={`scale(${pop})`}>
          <path
            d="M0 26 C -38 -6 -32 -38 -11 -33 C -3 -31 0 -24 0 -18 C 0 -24 3 -31 11 -33 C 32 -38 38 -6 0 26 Z"
            fill="#ff5d8f"
            stroke="#c2255c"
            strokeWidth={5}
            strokeLinejoin="round"
          />
        </g>
      );
    case "bread":
      return (
        <g transform={`scale(${pop})`}>
          <ellipse cx={0} cy={0} rx={36} ry={25} fill="#f6b26b" stroke="#b86b1f" strokeWidth={5} />
          <path d="M -18 -12 L -8 8" stroke="#fff1d6" strokeWidth={6} strokeLinecap="round" />
          <path d="M 0 -14 L 10 6" stroke="#fff1d6" strokeWidth={6} strokeLinecap="round" />
          <path d="M 18 -10 L 24 2" stroke="#fff1d6" strokeWidth={6} strokeLinecap="round" />
        </g>
      );
    case "note":
      return (
        <g transform={`scale(${pop})`}>
          <circle cx={-12} cy={16} r={13} fill="#5ee7ff" stroke="#1c7ed6" strokeWidth={5} />
          <rect x={0} y={-32} width={8} height={48} fill="#5ee7ff" stroke="#1c7ed6" strokeWidth={4} />
          <path
            d="M 8 -32 Q 32 -28 30 -6 Q 22 -18 8 -16 Z"
            fill="#5ee7ff"
            stroke="#1c7ed6"
            strokeWidth={4}
            strokeLinejoin="round"
          />
        </g>
      );
    case "coin":
    default:
      return (
        <g transform={`scale(${pop})`}>
          <circle r={28} fill="#ffd447" stroke="#c99a1e" strokeWidth={5} />
          <circle r={18} fill="none" stroke="#c99a1e" strokeWidth={3} />
          <text
            x={0}
            y={11}
            textAnchor="middle"
            fontSize={30}
            fontWeight={900}
            fill="#7a5a00"
            fontFamily="sans-serif"
          >
            ₩
          </text>
        </g>
      );
  }
};

/**
 * Decorative floating icons around the hero. Pure SVG — no emoji fonts needed.
 */
export const FloatingProps: React.FC<FloatingPropsProps> = ({ items, cx, cy, frame }) => {
  if (items.length === 0) return null;
  return (
    <svg
      width={1080}
      height={1920}
      viewBox="0 0 1080 1920"
      style={{ position: "absolute", left: 0, top: 0, overflow: "visible", pointerEvents: "none" }}
    >
      {items.slice(0, OFFSETS.length).map((kind, index) => {
        const [dx, dy] = OFFSETS[index];
        const float = Math.sin(frame / 11 + index * 1.3) * 14;
        return (
          <g
            key={`${kind}-${index}`}
            transform={`translate(${cx + dx}, ${cy + dy + float}) rotate(${Math.sin(frame / 14 + index) * 9})`}
          >
            <PropIcon kind={kind} frame={frame} delay={4 + index * 4} />
          </g>
        );
      })}
    </svg>
  );
};
