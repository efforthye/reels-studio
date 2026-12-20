import React from "react";
import { AbsoluteFill } from "remotion";
import { hexAlpha } from "../../core/theme";

export interface NewsBackdropProps {
  accent: string;
  frame: number;
}

const SHAPES = [
  { x: 80, y: 620, size: 120, color: "#ffffff", opacity: 0.05, speed: 0.4, phase: 0 },
  { x: 840, y: 380, size: 86, color: "#5ee7ff", opacity: 0.16, speed: -0.5, phase: 1.2 },
  { x: 760, y: 1180, size: 150, color: "#b48cff", opacity: 0.12, speed: 0.32, phase: 2.4 },
  { x: 120, y: 1360, size: 96, color: "#b6ff5c", opacity: 0.1, speed: -0.36, phase: 3.1 },
  { x: 480, y: 1630, size: 84, color: "#ff8a6b", opacity: 0.16, speed: 0.6, phase: 4.2 },
  { x: 920, y: 820, size: 70, color: "#ffffff", opacity: 0.07, speed: -0.45, phase: 5.0 },
];

/**
 * Kinetic news-style backdrop: deep gradient, grid, breathing glows and
 * slowly rotating blocks. Everything is procedural — no image assets.
 */
export const NewsBackdrop: React.FC<NewsBackdropProps> = ({ accent, frame }) => {
  return (
    <AbsoluteFill
      style={{
        background: "linear-gradient(160deg, #05081a 0%, #0a1130 48%, #121c4a 100%)",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "absolute",
          width: 960,
          height: 960,
          borderRadius: "50%",
          left: -260 + Math.sin(frame / 60) * 70,
          top: -220 + Math.cos(frame / 70) * 50,
          background: `radial-gradient(circle, ${hexAlpha(accent, 0.34)} 0%, ${hexAlpha(accent, 0)} 66%)`,
        }}
      />
      <div
        style={{
          position: "absolute",
          width: 820,
          height: 820,
          borderRadius: "50%",
          right: -280 + Math.cos(frame / 55) * 60,
          bottom: 120,
          background: `radial-gradient(circle, ${hexAlpha("#7a5cff", 0.3)} 0%, rgba(122,92,255,0) 66%)`,
        }}
      />

      <svg
        width={1080}
        height={1920}
        viewBox="0 0 1080 1920"
        style={{ position: "absolute", left: 0, top: 0 }}
      >
        <defs>
          <pattern id="news-grid" width="90" height="90" patternUnits="userSpaceOnUse">
            <path
              d="M 90 0 L 0 0 0 90"
              fill="none"
              stroke="rgba(255,255,255,0.055)"
              strokeWidth={2}
            />
          </pattern>
        </defs>
        <rect width={1080} height={1920} fill="url(#news-grid)" />

        {SHAPES.map((shape, index) => {
          const drift = Math.sin(frame / 70 + shape.phase) * 16;
          const rotation = frame * shape.speed + index * 17;
          return (
            <rect
              key={index}
              x={shape.x + drift}
              y={shape.y + Math.cos(frame / 80 + shape.phase) * 12}
              width={shape.size}
              height={shape.size}
              rx={20}
              fill={hexAlpha(shape.color, shape.opacity)}
              stroke={hexAlpha(shape.color, Math.min(1, shape.opacity * 2.2))}
              strokeWidth={3}
              transform={`rotate(${rotation} ${shape.x + drift + shape.size / 2} ${shape.y + shape.size / 2})`}
            />
          );
        })}
      </svg>

      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 640,
          background: "linear-gradient(180deg, rgba(3,5,16,0) 0%, rgba(3,5,16,0.86) 100%)",
        }}
      />
    </AbsoluteFill>
  );
};
