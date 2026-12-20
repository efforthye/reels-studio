import React from "react";
import { interpolate, spring, useVideoConfig } from "remotion";
import type { NewsScene } from "../../core/schema";
import { splitByHighlight, splitLines } from "../../core/components/text";
import { KOREAN_FONT_STACK, hexAlpha } from "../../core/theme";

const KineticWord: React.FC<{
  text: string;
  delay: number;
  frame: number;
  fps: number;
  accent?: string;
}> = ({ text, delay, frame, fps, accent }) => {
  const enter = spring({
    frame: Math.max(0, frame - delay),
    fps,
    config: { damping: 14, stiffness: 170, mass: 0.7 },
  });
  return (
    <span
      style={{
        display: "inline-block",
        color: accent ?? "#ffffff",
        borderBottom: accent ? `8px solid ${accent}` : undefined,
        paddingBottom: accent ? 4 : undefined,
        marginBottom: accent ? 8 : 0,
        transform: `translateY(${interpolate(enter, [0, 1], [64, 0])}px) rotate(${interpolate(enter, [0, 1], [4, 0])}deg)`,
        opacity: enter,
      }}
    >
      {text}
    </span>
  );
};

const KineticLine: React.FC<{
  line: string;
  highlight?: string;
  accent: string;
  frame: number;
  fps: number;
  baseDelay: number;
}> = ({ line, highlight, accent, frame, fps, baseDelay }) => {
  const segments = splitByHighlight(line, highlight);
  let wordIndex = 0;
  const nodes: React.ReactNode[] = [];

  segments.forEach((segment, segmentIndex) => {
    segment.text.split(/(\s+)/).forEach((token, tokenIndex) => {
      if (token === "") return;
      const key = `${segmentIndex}-${tokenIndex}`;
      if (/^\s+$/.test(token)) {
        nodes.push(
          <span key={key} style={{ display: "inline-block", width: "0.28em" }} />,
        );
        return;
      }
      const delay = baseDelay + wordIndex * 2.2;
      wordIndex += 1;
      nodes.push(
        <KineticWord
          key={key}
          text={token}
          delay={delay}
          frame={frame}
          fps={fps}
          accent={segment.match ? accent : undefined}
        />,
      );
    });
  });

  return <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline" }}>{nodes}</div>;
};

const BulletCard: React.FC<{
  text: string;
  index: number;
  delay: number;
  frame: number;
  fps: number;
  accent: string;
}> = ({ text, index, delay, frame, fps, accent }) => {
  const enter = spring({
    frame: Math.max(0, frame - delay),
    fps,
    config: { damping: 15, stiffness: 150, mass: 0.8 },
  });
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 22,
        padding: "24px 28px",
        marginBottom: 18,
        borderRadius: 26,
        backgroundColor: "rgba(255,255,255,0.075)",
        border: "2px solid rgba(255,255,255,0.13)",
        borderLeft: `10px solid ${accent}`,
        transform: `translateX(${interpolate(enter, [0, 1], [90, 0])}px)`,
        opacity: enter,
      }}
    >
      <div
        style={{
          flex: "0 0 auto",
          width: 56,
          height: 56,
          borderRadius: 28,
          backgroundColor: accent,
          color: "#05081a",
          fontSize: 30,
          fontWeight: 900,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {index + 1}
      </div>
      <div style={{ fontSize: 39, fontWeight: 700, lineHeight: 1.32, color: "#ffffff", letterSpacing: -0.5 }}>
        {text}
      </div>
    </div>
  );
};

const StatBlock: React.FC<{
  value: string;
  label: string;
  accent: string;
  delay: number;
  frame: number;
  fps: number;
}> = ({ value, label, accent, delay, frame, fps }) => {
  const enter = spring({
    frame: Math.max(0, frame - delay),
    fps,
    config: { damping: 11, stiffness: 160, mass: 0.8 },
  });
  const pulse = 1 + 0.035 * Math.sin(frame / 6);
  return (
    <div
      style={{
        display: "flex",
        alignItems: "baseline",
        gap: 26,
        marginTop: 8,
        marginBottom: 24,
        transform: `scale(${interpolate(enter, [0, 1], [0.6, 1]) * pulse})`,
        transformOrigin: "left center",
        opacity: enter,
      }}
    >
      <div
        style={{
          fontSize: 176,
          fontWeight: 900,
          lineHeight: 0.95,
          letterSpacing: -6,
          color: accent,
          textShadow: `0 0 42px ${hexAlpha(accent, 0.55)}`,
        }}
      >
        {value}
      </div>
      <div style={{ fontSize: 36, fontWeight: 700, color: "rgba(255,255,255,0.8)", lineHeight: 1.3 }}>
        {label}
      </div>
    </div>
  );
};

export interface NewsSceneViewProps {
  scene: NewsScene;
  localFrame: number;
  index: number;
  accent: string;
}

/**
 * One kinetic breakdown card: kicker chip → headline (word-by-word) →
 * stat / body / bullets. Layout is driven by `scene.layout`.
 */
export const NewsSceneView: React.FC<NewsSceneViewProps> = ({
  scene,
  localFrame,
  index,
  accent,
}) => {
  const { fps } = useVideoConfig();
  const layout = scene.layout ?? (scene.stat ? "stat" : scene.bullets ? "list" : "hero");

  const kickerEnter = spring({
    frame: Math.max(0, localFrame),
    fps,
    config: { damping: 14, stiffness: 180 },
  });

  const lines = splitLines(scene.headline);
  const longest = Math.max(1, ...lines.map((line) => Array.from(line).length));
  const baseSize = layout === "hero" ? 108 : layout === "quote" ? 100 : 94;
  const fontSize = longest > 14 ? baseSize * 0.72 : longest > 11 ? baseSize * 0.84 : baseSize;

  const headlineDoneDelay = 8 + lines.length * 4 + scene.headline.replace(/\s+/g, "").length * 0.9;
  const bodyDelay = Math.min(52, headlineDoneDelay);
  const bodyEnter = spring({
    frame: Math.max(0, localFrame - bodyDelay),
    fps,
    config: { damping: 16, stiffness: 140 },
  });

  const statFirst = layout === "stat" && scene.stat;

  return (
    <div
      style={{
        position: "absolute",
        left: 78,
        right: 128,
        top: 420,
        bottom: 450,
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        fontFamily: KOREAN_FONT_STACK,
      }}
    >
      {layout === "quote" ? (
        <div
          style={{
            position: "absolute",
            left: -22,
            top: -10,
            fontSize: 280,
            lineHeight: 1,
            fontWeight: 900,
            color: hexAlpha(accent, 0.16),
            opacity: kickerEnter,
          }}
        >
          “
        </div>
      ) : null}

      {scene.kicker ? (
        <div
          style={{
            alignSelf: "flex-start",
            marginBottom: 26,
            padding: "12px 26px",
            borderRadius: 999,
            backgroundColor: accent,
            color: "#05081a",
            fontSize: 30,
            fontWeight: 900,
            letterSpacing: 2.5,
            transform: `translateX(${interpolate(kickerEnter, [0, 1], [-60, 0])}px)`,
            opacity: kickerEnter,
          }}
        >
          {scene.kicker}
        </div>
      ) : null}

      <div
        style={{
          fontSize,
          fontWeight: 900,
          lineHeight: 1.08,
          letterSpacing: -3,
          color: "#ffffff",
          marginBottom: 30,
        }}
      >
        {lines.map((line, lineIndex) => (
          <KineticLine
            key={`${line}-${lineIndex}`}
            line={line}
            highlight={scene.highlight}
            accent={accent}
            frame={localFrame}
            fps={fps}
            baseDelay={6 + lineIndex * 5}
          />
        ))}
      </div>

      {statFirst && scene.stat ? (
        <StatBlock
          value={scene.stat.value}
          label={scene.stat.label}
          accent={accent}
          delay={bodyDelay}
          frame={localFrame}
          fps={fps}
        />
      ) : null}

      {scene.body ? (
        <div
          style={{
            fontSize: 40,
            fontWeight: 500,
            lineHeight: 1.42,
            color: "rgba(255,255,255,0.78)",
            wordBreak: "keep-all",
            marginBottom: 24,
            maxWidth: 860,
            transform: `translateY(${interpolate(bodyEnter, [0, 1], [24, 0])}px)`,
            opacity: bodyEnter,
          }}
        >
          {scene.body}
        </div>
      ) : null}

      {scene.bullets && scene.bullets.length > 0 ? (
        <div style={{ marginTop: 4 }}>
          {scene.bullets.map((bullet, bulletIndex) => (
            <BulletCard
              key={`${bullet}-${bulletIndex}`}
              text={bullet}
              index={bulletIndex}
              delay={bodyDelay + 4 + bulletIndex * 6}
              frame={localFrame}
              fps={fps}
              accent={accent}
            />
          ))}
        </div>
      ) : null}

      {!statFirst && scene.stat ? (
        <StatBlock
          value={scene.stat.value}
          label={scene.stat.label}
          accent={accent}
          delay={bodyDelay}
          frame={localFrame}
          fps={fps}
        />
      ) : null}

      <div
        style={{
          marginTop: 18,
          display: "flex",
          alignItems: "center",
          gap: 12,
          fontSize: 26,
          fontWeight: 700,
          letterSpacing: 2,
          color: "rgba(255,255,255,0.4)",
        }}
      >
        <span style={{ width: 26, height: 4, borderRadius: 2, backgroundColor: accent }} />
        <span>{String(index + 1).padStart(2, "0")}</span>
      </div>
    </div>
  );
};
