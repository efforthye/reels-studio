import React, { useMemo } from "react";
import type { ReelScript, TtsProvider } from "../../core/schema";
import { resolveCaptions } from "../../core/captions";
import type { Timeline } from "../../core/timeline";
import { hexAlpha, KOREAN_FONT_STACK } from "../../core/theme";

export interface NleTimelineProps {
  script: ReelScript;
  timeline: Timeline;
  frame: number;
  accent: string;
}

interface Span {
  id: string;
  label: string;
  startFrame: number;
  endFrame: number;
  color: string;
}

const SCENE_COLORS = ["#7a5cff", "#22d3ee", "#a855f7", "#38bdf8", "#8b5cf6", "#06b6d4", "#c084fc"];

const PROVIDER_LABEL: Record<TtsProvider, string> = {
  "edge-tts": "edge-tts 무료",
  typecast: "Typecast 유료",
  elevenlabs: "ElevenLabs 유료",
  "fish-audio": "Fish Audio 유료",
  none: "TTS 없음",
};

const pad = (value: number) => String(value).padStart(2, "0");

function formatTimecode(frame: number, fps: number): string {
  const safeFps = Math.max(1, fps);
  const framePart = Math.floor(frame % safeFps);
  const totalSeconds = Math.floor(frame / safeFps);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60);
  return `00:${pad(minutes)}:${pad(seconds)}:${pad(framePart)}`;
}

function truncate(text: string, max: number): string {
  const chars = Array.from(text.replace(/\s+/g, " ").trim());
  if (chars.length <= max) return chars.join("");
  return `${chars.slice(0, Math.max(1, max - 1)).join("")}…`;
}

const Waveform: React.FC<{
  seed: number;
  bars: number;
  color: string;
  frame: number;
  opacity?: number;
}> = ({ seed, bars, color, frame, opacity = 0.9 }) => (
  <div
    style={{
      display: "flex",
      alignItems: "center",
      gap: 2,
      height: "100%",
      width: "100%",
      overflow: "hidden",
    }}
  >
    {Array.from({ length: Math.max(1, bars) }, (_, index) => {
      const base =
        0.28 +
        0.72 *
          Math.abs(
            Math.sin(index * 1.37 + seed * 2.1) * Math.cos(index * 0.61 + seed * 1.7 + 0.4),
          );
      const pulse = 0.86 + 0.14 * Math.sin(frame / 6 + index * 0.7 + seed);
      const height = Math.max(12, Math.min(94, base * pulse * 100));
      return (
        <div
          key={index}
          style={{
            flex: "0 0 3px",
            height: `${height}%`,
            borderRadius: 2,
            background: color,
            opacity,
          }}
        />
      );
    })}
  </div>
);

interface ClipBlockProps {
  span: Span;
  totalFrames: number;
  fps: number;
  active: boolean;
  accent: string;
  textColor?: string;
  children?: React.ReactNode;
  compact?: boolean;
}

const ClipBlock: React.FC<ClipBlockProps> = ({
  span,
  totalFrames,
  fps,
  active,
  accent,
  textColor = "#ffffff",
  children,
  compact = false,
}) => {
  const left = (span.startFrame / totalFrames) * 100;
  const width = Math.max(1.5, ((span.endFrame - span.startFrame) / totalFrames) * 100);
  return (
    <div
      style={{
        position: "absolute",
        left: `calc(${left}% + 2px)`,
        width: `calc(${width}% - 4px)`,
        top: compact ? 5 : 6,
        bottom: compact ? 5 : 6,
        borderRadius: 9,
        background: `linear-gradient(180deg, ${span.color} 0%, ${hexAlpha(span.color, 0.62)} 100%)`,
        border: active ? "2px solid #ffffff" : `1.5px solid ${hexAlpha("#ffffff", 0.24)}`,
        boxShadow: active
          ? `0 0 16px ${hexAlpha(span.color, 0.9)}, 0 0 34px ${hexAlpha(accent, 0.45)}`
          : "0 3px 10px rgba(0,0,0,0.35)",
        padding: compact ? "0 6px" : "0 9px",
        display: "flex",
        alignItems: "center",
        gap: 6,
        overflow: "hidden",
        boxSizing: "border-box",
      }}
    >
      {children ?? (
        <>
          <span
            style={{
              fontSize: compact ? 15 : 17,
              fontWeight: 900,
              letterSpacing: 0.2,
              color: textColor,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              textShadow: "0 2px 4px rgba(0,0,0,0.45)",
            }}
          >
            {span.label}
          </span>
          <span
            style={{
              marginLeft: "auto",
              fontSize: compact ? 12 : 13,
              fontWeight: 800,
              color: hexAlpha("#ffffff", 0.86),
              whiteSpace: "nowrap",
              flex: "0 0 auto",
            }}
          >
            {((span.endFrame - span.startFrame) / Math.max(1, totalFrames) > 0.16
              ? `${((span.endFrame - span.startFrame) / Math.max(1, fps)).toFixed(1)}s`
              : "")}
          </span>
        </>
      )}
    </div>
  );
};

const trackLabelStyle: React.CSSProperties = {
  fontSize: 15,
  fontWeight: 900,
  letterSpacing: 1.1,
  color: "#b8c2df",
  lineHeight: 1.15,
  textTransform: "uppercase",
};

const trackSubStyle: React.CSSProperties = {
  marginTop: 4,
  fontSize: 12,
  fontWeight: 700,
  color: "#7b86a6",
  letterSpacing: 0.2,
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
};

const trackDot = (color: string): React.CSSProperties => ({
  width: 9,
  height: 9,
  borderRadius: 9,
  background: color,
  boxShadow: `0 0 10px ${color}`,
  flex: "0 0 auto",
});

/**
 * In-composition NLE timeline. The glowing playhead sweeps smoothly across
 * five colored tracks in sync with the video frame.
 */
export const NleTimeline: React.FC<NleTimelineProps> = ({ script, timeline, frame, accent }) => {
  const fps = Math.max(1, timeline.fps);
  const total = Math.max(1, timeline.totalFrames);
  const playPct = Math.min(100, Math.max(0, (frame / total) * 100));
  const totalSeconds = total / fps;

  const captions = useMemo(() => resolveCaptions(script, timeline), [script, timeline]);

  const videoSpans: Span[] = useMemo(() => {
    const list: Span[] = [{ id: "hook", label: "HOOK", startFrame: timeline.hook.startFrame, endFrame: timeline.hook.endFrame, color: "#7a5cff" }];
    timeline.scenes.forEach((span, index) => {
      list.push({
        id: `scene-${span.scene.id}`,
        label: span.scene.id.toUpperCase(),
        startFrame: span.startFrame,
        endFrame: span.endFrame,
        color: SCENE_COLORS[index % SCENE_COLORS.length],
      });
    });
    list.push({ id: "cta", label: "CTA", startFrame: timeline.cta.startFrame, endFrame: timeline.cta.endFrame, color: "#a855f7" });
    return list;
  }, [timeline]);

  const fxSpans: Span[] = useMemo(() => {
    const fxName = (kind: string) => {
      if (kind === "pov") return "desk · neon";
      if (kind === "news") return "kinetic · grid";
      return "avatar · props";
    };
    const list: Span[] = [
      { id: "hook-fx", label: fxName(timeline.scenes[0]?.scene.kind ?? "town"), startFrame: timeline.hook.startFrame, endFrame: timeline.hook.endFrame, color: "#10b981" },
    ];
    timeline.scenes.forEach((span) => {
      list.push({
        id: `fx-${span.scene.id}`,
        label: fxName(span.scene.kind),
        startFrame: span.startFrame,
        endFrame: span.endFrame,
        color: "#10b981",
      });
    });
    list.push({ id: "cta-fx", label: "CTA overlay", startFrame: timeline.cta.startFrame, endFrame: timeline.cta.endFrame, color: "#10b981" });
    return list;
  }, [timeline]);

  const captionSpans: Span[] = useMemo(
    () =>
      captions
        .map((cue, index) => ({
          id: `cap-${index}`,
          label: cue.text,
          startFrame: (cue.startMs / 1000) * fps,
          endFrame: (cue.endMs / 1000) * fps,
          color: "#f59e0b",
        }))
        .filter((span) => span.endFrame > 0 && span.startFrame < total),
    [captions, fps, total],
  );

  const ttsSpans: Span[] = useMemo(() => {
    const provider = script.tts?.provider ?? "edge-tts";
    if (provider === "none") return [];
    const color = "#ff5d8f";
    const cues = script.narration?.cues ?? [];
    const list: Span[] = [];
    cues.forEach((cue, index) => {
      const span = timeline.scenes.find((item) => item.scene.id === cue.sceneId);
      if (!span) return;
      list.push({
        id: `tts-${cue.sceneId}-${index}`,
        label: cue.text,
        startFrame: span.startFrame,
        endFrame: span.endFrame,
        color,
      });
    });
    if (list.length === 0) {
      if (script.narration?.text) {
        list.push({
          id: "tts-all",
          label: script.narration.text,
          startFrame: timeline.hook.endFrame,
          endFrame: timeline.cta.startFrame,
          color,
        });
      } else {
        timeline.scenes.forEach((span) => {
          if (!span.scene.caption) return;
          list.push({
            id: `tts-${span.scene.id}`,
            label: span.scene.caption,
            startFrame: span.startFrame,
            endFrame: span.endFrame,
            color,
          });
        });
      }
    }
    return list;
  }, [script, timeline]);

  const bgm = script.audio?.bgm;
  const ttsProvider = script.tts?.provider ?? "edge-tts";
  const ttsBadge = PROVIDER_LABEL[ttsProvider];
  const ttsBadgeColor =
    ttsProvider === "edge-tts" ? "#51cf66" : ttsProvider === "none" ? "#7b86a6" : "#ffd447";

  const labelWidth = 164;
  const rowHeight = 82;
  const rowGap = 8;

  const tickStep = totalSeconds <= 15 ? 2 : totalSeconds <= 32 ? 5 : 10;
  const rulerLabels: number[] = [];
  for (let second = 0; second <= Math.floor(totalSeconds); second += tickStep) {
    rulerLabels.push(second);
  }

  const isActive = (span: Span) => frame >= span.startFrame && frame < span.endFrame;

  return (
    <div
      style={{
        position: "absolute",
        left: 36,
        right: 36,
        top: 1292,
        height: 580,
        borderRadius: 22,
        backgroundColor: "rgba(12, 15, 23, 0.97)",
        border: "1.5px solid #262d44",
        boxShadow: "0 24px 60px rgba(0,0,0,0.5)",
        fontFamily: KOREAN_FONT_STACK,
        padding: "18px 22px 16px",
        boxSizing: "border-box",
        overflow: "hidden",
      }}
    >
      {/* panel header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: 10,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 10, height: 10, borderRadius: 3, background: accent, boxShadow: `0 0 12px ${accent}` }} />
          <span style={{ fontSize: 19, fontWeight: 900, letterSpacing: 2, color: "#e6ebff" }}>
            TIMELINE
          </span>
          <span
            style={{
              fontSize: 13,
              fontWeight: 800,
              color: "#8e99ba",
              padding: "3px 10px",
              borderRadius: 999,
              border: "1px solid #2b3350",
              backgroundColor: "rgba(255,255,255,0.04)",
            }}
          >
            5 TRACKS · {total}F
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span style={{ fontSize: 14, fontWeight: 800, color: "#8e99ba", letterSpacing: 1 }}>
            {script.slug ?? script.template}.reel
          </span>
          <span
            style={{
              fontFamily: '"SFMono-Regular", "Menlo", "Consolas", monospace',
              fontSize: 19,
              fontWeight: 800,
              color: accent,
              padding: "4px 12px",
              borderRadius: 8,
              backgroundColor: hexAlpha(accent, 0.12),
              border: `1px solid ${hexAlpha(accent, 0.4)}`,
            }}
          >
            {formatTimecode(frame, fps)}
          </span>
        </div>
      </div>

      {/* time ruler */}
      <div style={{ display: "flex", height: 28, alignItems: "flex-end" }}>
        <div style={{ width: labelWidth, flex: "0 0 auto", fontSize: 12, fontWeight: 800, color: "#5f6b8c", letterSpacing: 1 }}>
          TIME
        </div>
        <div style={{ position: "relative", flex: 1, height: 28 }}>
          {Array.from({ length: Math.floor(totalSeconds) + 1 }, (_, second) => (
            <div
              key={`minor-${second}`}
              style={{
                position: "absolute",
                left: `${(second / totalSeconds) * 100}%`,
                bottom: 0,
                width: 1.5,
                height: second % tickStep === 0 ? 12 : 6,
                background: second % tickStep === 0 ? "rgba(255,255,255,0.3)" : "rgba(255,255,255,0.12)",
              }}
            />
          ))}
          {rulerLabels.map((second) => (
            <div
              key={`label-${second}`}
              style={{
                position: "absolute",
                left: `${(second / totalSeconds) * 100}%`,
                bottom: 12,
                transform: "translateX(-50%)",
                fontSize: 12,
                fontWeight: 800,
                color: "#6f7b9d",
                whiteSpace: "nowrap",
              }}
            >
              {second}s
            </div>
          ))}
        </div>
      </div>

      {/* tracks + playhead */}
      <div style={{ position: "relative", marginTop: 2 }}>
        {/* ROW 1: VIDEO / SCENES */}
        <div style={{ display: "flex", height: rowHeight, marginBottom: rowGap, alignItems: "stretch" }}>
          <div style={{ width: labelWidth, flex: "0 0 auto", paddingRight: 10, boxSizing: "border-box" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={trackDot("#7a5cff")} />
              <span style={trackLabelStyle}>VIDEO / SCENES</span>
            </div>
            <div style={trackSubStyle}>{timeline.scenes.length} scenes + hook + CTA</div>
          </div>
          <div
            style={{
              position: "relative",
              flex: 1,
              backgroundColor: "rgba(255,255,255,0.035)",
              borderRadius: 10,
              border: "1px solid rgba(255,255,255,0.06)",
            }}
          >
            {videoSpans.map((span) => (
              <ClipBlock key={span.id} span={span} totalFrames={total} fps={fps} active={isActive(span)} accent={accent} />
            ))}
          </div>
        </div>

        {/* ROW 2: AVATAR / FX */}
        <div style={{ display: "flex", height: rowHeight, marginBottom: rowGap, alignItems: "stretch" }}>
          <div style={{ width: labelWidth, flex: "0 0 auto", paddingRight: 10, boxSizing: "border-box" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={trackDot("#10b981")} />
              <span style={trackLabelStyle}>AVATAR / FX</span>
            </div>
            <div style={trackSubStyle}>avatar · props · neon</div>
          </div>
          <div
            style={{
              position: "relative",
              flex: 1,
              backgroundColor: "rgba(255,255,255,0.035)",
              borderRadius: 10,
              border: "1px solid rgba(255,255,255,0.06)",
            }}
          >
            {fxSpans.map((span) => (
              <ClipBlock key={span.id} span={span} totalFrames={total} fps={fps} active={isActive(span)} accent={accent} compact />
            ))}
          </div>
        </div>

        {/* ROW 3: CAPTIONS */}
        <div style={{ display: "flex", height: rowHeight, marginBottom: rowGap, alignItems: "stretch" }}>
          <div style={{ width: labelWidth, flex: "0 0 auto", paddingRight: 10, boxSizing: "border-box" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={trackDot("#f59e0b")} />
              <span style={trackLabelStyle}>CAPTIONS</span>
            </div>
            <div style={trackSubStyle}>{captionSpans.length} cues · auto word timing</div>
          </div>
          <div
            style={{
              position: "relative",
              flex: 1,
              backgroundColor: "rgba(255,255,255,0.035)",
              borderRadius: 10,
              border: "1px solid rgba(255,255,255,0.06)",
            }}
          >
            {captionSpans.map((span) => (
              <ClipBlock
                key={span.id}
                span={{ ...span, label: truncate(span.label, 26) }}
                totalFrames={total} fps={fps}
                active={isActive(span)}
                accent={accent}
                textColor="#1b1405"
                compact
              />
            ))}
            {captionSpans.length === 0 ? (
              <div style={{ position: "absolute", left: 12, top: 26, fontSize: 14, fontWeight: 700, color: "#5f6b8c" }}>
                자막 없음 — 장면 caption을 추가하면 자동 생성
              </div>
            ) : null}
          </div>
        </div>

        {/* ROW 4: TTS VOICE */}
        <div style={{ display: "flex", height: rowHeight, marginBottom: rowGap, alignItems: "stretch" }}>
          <div style={{ width: labelWidth, flex: "0 0 auto", paddingRight: 10, boxSizing: "border-box" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={trackDot("#ff5d8f")} />
              <span style={trackLabelStyle}>TTS VOICE</span>
            </div>
            <div style={{ ...trackSubStyle, display: "flex", alignItems: "center", gap: 5 }}>
              <span
                style={{
                  display: "inline-block",
                  padding: "2px 8px",
                  borderRadius: 999,
                  fontSize: 11.5,
                  fontWeight: 900,
                  color: "#0b0d12",
                  backgroundColor: ttsBadgeColor,
                }}
              >
                {ttsBadge}
              </span>
            </div>
          </div>
          <div
            style={{
              position: "relative",
              flex: 1,
              backgroundColor: "rgba(255,255,255,0.035)",
              borderRadius: 10,
              border: "1px solid rgba(255,255,255,0.06)",
            }}
          >
            {ttsSpans.map((span) => (
              <ClipBlock key={span.id} span={span} totalFrames={total} fps={fps} active={isActive(span)} accent={accent} compact>
                <div style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", height: "100%" }}>
                  <span
                    style={{
                      fontSize: 14,
                      fontWeight: 900,
                      color: "#fff",
                      whiteSpace: "nowrap",
                      textShadow: "0 2px 4px rgba(0,0,0,0.45)",
                      flex: "0 0 auto",
                    }}
                  >
                    {truncate(span.label, 18)}
                  </span>
                  <div style={{ flex: 1, height: "70%", minWidth: 0 }}>
                    <Waveform
                      seed={span.startFrame / 30 + 1.4}
                      bars={Math.max(5, Math.min(34, Math.round((span.endFrame - span.startFrame) / 12)))}
                      color="rgba(255,255,255,0.9)"
                      frame={frame}
                    />
                  </div>
                </div>
              </ClipBlock>
            ))}
            {ttsSpans.length === 0 ? (
              <div style={{ position: "absolute", left: 12, top: 26, fontSize: 14, fontWeight: 700, color: "#5f6b8c" }}>
                TTS 꺼짐 (provider: none)
              </div>
            ) : null}
          </div>
        </div>

        {/* ROW 5: BGM */}
        <div style={{ display: "flex", height: rowHeight, alignItems: "stretch" }}>
          <div style={{ width: labelWidth, flex: "0 0 auto", paddingRight: 10, boxSizing: "border-box" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={trackDot("#3b82f6")} />
              <span style={trackLabelStyle}>BGM</span>
            </div>
            <div style={trackSubStyle}>
              {bgm ? `${bgm.loop === false ? "1회" : "loop"} · ${bgm.volumeDb ?? 0}dB` : "bgm 없음"}
            </div>
          </div>
          <div
            style={{
              position: "relative",
              flex: 1,
              backgroundColor: "rgba(255,255,255,0.035)",
              borderRadius: 10,
              border: "1px solid rgba(255,255,255,0.06)",
            }}
          >
            {bgm ? (
              <ClipBlock
                span={{ id: "bgm", label: `BGM · ${bgm.src}`, startFrame: 0, endFrame: total, color: "#3b82f6" }}
                totalFrames={total} fps={fps}
                active={frame >= 0}
                accent={accent}
                compact
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", height: "100%" }}>
                  <span
                    style={{
                      fontSize: 15,
                      fontWeight: 900,
                      color: "#fff",
                      whiteSpace: "nowrap",
                      textShadow: "0 2px 4px rgba(0,0,0,0.45)",
                      flex: "0 0 auto",
                    }}
                  >
                    BGM · {truncate(bgm.src, 26)}
                  </span>
                  <div style={{ flex: 1, height: "72%", minWidth: 0 }}>
                    <Waveform seed={7.3} bars={64} color="rgba(219,234,254,0.9)" frame={frame} opacity={0.85} />
                  </div>
                </div>
              </ClipBlock>
            ) : (
              <div style={{ position: "absolute", left: 12, top: 26, fontSize: 14, fontWeight: 700, color: "#5f6b8c" }}>
                BGM 트랙 비어 있음 — script.audio.bgm 추가
              </div>
            )}
          </div>
        </div>

        {/* glowing playhead sweeping across every track */}
        <div
          style={{
            position: "absolute",
            top: -28,
            bottom: 0,
            left: labelWidth,
            right: 0,
            pointerEvents: "none",
          }}
        >
          <div style={{ position: "absolute", top: 0, bottom: 0, left: `${playPct}%`, width: 0 }}>
            <div
              style={{
                position: "absolute",
                left: -1.5,
                top: 0,
                bottom: 0,
                width: 3,
                borderRadius: 2,
                background: "#ffffff",
                boxShadow: `0 0 10px #ffffff, 0 0 22px ${accent}, 0 0 46px ${accent}`,
              }}
            />
            <div
              style={{
                position: "absolute",
                left: -9,
                top: -2,
                width: 18,
                height: 18,
                borderRadius: 6,
                background: accent,
                border: "2px solid #ffffff",
                boxShadow: `0 0 16px ${accent}`,
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
