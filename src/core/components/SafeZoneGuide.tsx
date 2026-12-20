import React from "react";
import { AbsoluteFill } from "remotion";
import { KOREAN_FONT_STACK, SAFE_ZONES } from "../theme";

export interface SafeZoneGuideProps {
  visible?: boolean;
}

const labelStyle: React.CSSProperties = {
  position: "absolute",
  padding: "6px 14px",
  borderRadius: 8,
  backgroundColor: "rgba(0,0,0,0.55)",
  color: "#ffffff",
  fontSize: 24,
  fontWeight: 700,
  letterSpacing: 0.5,
  whiteSpace: "nowrap",
};

/**
 * Toggleable debug overlay showing where Instagram's UI sits on a Reel.
 * Pass `showSafeZones: true` via input props, or flip the default in Root.tsx.
 */
export const SafeZoneGuide: React.FC<SafeZoneGuideProps> = ({ visible }) => {
  if (!visible) return null;

  return (
    <AbsoluteFill style={{ pointerEvents: "none", fontFamily: KOREAN_FONT_STACK }}>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 0,
          height: SAFE_ZONES.top,
          backgroundColor: "rgba(255, 60, 110, 0.16)",
          borderBottom: "3px dashed rgba(255,255,255,0.75)",
        }}
      >
        <span style={{ ...labelStyle, left: 24, bottom: 14 }}>TOP {SAFE_ZONES.top}px</span>
      </div>

      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: SAFE_ZONES.bottom,
          backgroundColor: "rgba(255, 60, 110, 0.16)",
          borderTop: "3px dashed rgba(255,255,255,0.75)",
        }}
      >
        <span style={{ ...labelStyle, left: 24, top: 14 }}>BOTTOM {SAFE_ZONES.bottom}px</span>
      </div>

      <div
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          right: 0,
          width: SAFE_ZONES.right,
          backgroundColor: "rgba(255, 60, 110, 0.16)",
          borderLeft: "3px dashed rgba(255,255,255,0.75)",
        }}
      >
        <span
          style={{
            ...labelStyle,
            right: 8,
            top: "46%",
            writingMode: "vertical-rl",
          }}
        >
          RIGHT {SAFE_ZONES.right}px
        </span>
      </div>

      <div
        style={{
          position: "absolute",
          left: SAFE_ZONES.left,
          right: SAFE_ZONES.right,
          top: SAFE_ZONES.top,
          bottom: SAFE_ZONES.bottom,
          border: "4px dashed rgba(0, 255, 200, 0.85)",
          borderRadius: 18,
        }}
      >
        <span style={{ ...labelStyle, left: 16, top: 16, backgroundColor: "rgba(0,80,64,0.75)" }}>
          SAFE AREA 1080×1920
        </span>
      </div>
    </AbsoluteFill>
  );
};
