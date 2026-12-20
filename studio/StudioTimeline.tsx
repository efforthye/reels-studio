import React, { useMemo, useRef, useState } from "react";
import type { ReelScript, TtsProvider } from "../src/core/schema";
import type { ResolvedCaption } from "../src/core/captions";
import type { Timeline } from "../src/core/timeline";

export interface StudioTimelineProps {
  script: ReelScript;
  timeline: Timeline;
  captions: ResolvedCaption[];
  frame: number;
  accent: string;
  onSeek: (frame: number) => void;
}

interface Block {
  id: string;
  label: string;
  startFrame: number;
  endFrame: number;
  color: string;
  seekFrame?: number;
  kind?: "scene" | "fx" | "caption" | "tts" | "bgm";
  text?: string;
  bars?: number;
  seed?: number;
}

const SCENE_COLORS = ["#7a5cff", "#22d3ee", "#a855f7", "#38bdf8", "#8b5cf6", "#06b6d4", "#c084fc"];

const PROVIDER_LABEL: Record<TtsProvider, string> = {
  "edge-tts": "edge-tts 무료",
  typecast: "Typecast 유료",
  elevenlabs: "ElevenLabs 유료",
  none: "TTS 없음",
};

const PROVIDER_CLASS: Record<TtsProvider, string> = {
  "edge-tts": "badge-free",
  typecast: "badge-paid",
  elevenlabs: "badge-paid",
  none: "badge-muted",
};

const pad = (value: number) => String(value).padStart(2, "0");

function formatTimecode(frame: number, fps: number): string {
  const safeFps = Math.max(1, fps);
  const totalSeconds = Math.floor(frame / safeFps);
  return `${pad(Math.floor(totalSeconds / 60))}:${pad(totalSeconds % 60)}:${pad(Math.floor(frame % safeFps))}`;
}

function formatSeconds(frame: number, fps: number): string {
  const seconds = frame / Math.max(1, fps);
  const mm = Math.floor(seconds / 60);
  const ss = seconds - mm * 60;
  return `${pad(mm)}:${ss.toFixed(2).padStart(5, "0")}`;
}

function truncate(text: string, max: number): string {
  const chars = Array.from(text.replace(/\s+/g, " ").trim());
  if (chars.length <= max) return chars.join("");
  return `${chars.slice(0, Math.max(1, max - 1)).join("")}…`;
}

const Waveform: React.FC<{ seed: number; bars: number; className?: string }> = ({
  seed,
  bars,
  className,
}) => (
  <div className={`waveform ${className ?? ""}`} aria-hidden="true">
    {Array.from({ length: Math.max(1, bars) }, (_, index) => {
      const base =
        0.24 +
        0.76 *
          Math.abs(
            Math.sin(index * 1.37 + seed * 2.1) * Math.cos(index * 0.61 + seed * 1.7 + 0.4),
          );
      const accent = Math.abs(Math.sin(index * 0.27 + seed)) * 0.35;
      const height = Math.min(98, Math.max(10, (base * 0.82 + accent) * 100));
      return <span key={index} style={{ height: `${height}%` }} />;
    })}
  </div>
);

export const StudioTimeline: React.FC<StudioTimelineProps> = ({
  script,
  timeline,
  captions,
  frame,
  accent,
  onSeek,
}) => {
  const fps = Math.max(1, timeline.fps);
  const total = Math.max(1, timeline.totalFrames);
  const totalSeconds = total / fps;
  const playPct = Math.min(100, Math.max(0, (frame / total) * 100));

  const lanesRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const [dragging, setDragging] = useState(false);

  const seekFromClientX = (clientX: number) => {
    const rect = lanesRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    onSeek(Math.min(total - 1, Math.max(0, Math.round(ratio * (total - 1)))));
  };

  const handleBodyPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (target.closest("[data-clip]")) return;
    draggingRef.current = true;
    setDragging(true);
    seekFromClientX(event.clientX);
    const onMove = (moveEvent: PointerEvent) => {
      if (draggingRef.current) seekFromClientX(moveEvent.clientX);
    };
    const onUp = () => {
      draggingRef.current = false;
      setDragging(false);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const { videoBlocks, fxBlocks, captionBlocks, ttsBlocks, bgmBlock } = useMemo(() => {
    const video: Block[] = [];
    const fx: Block[] = [];

    const fxName = (kind: string) => {
      if (kind === "pov") return "desk · neon";
      if (kind === "news") return "kinetic · grid";
      return "avatar · props";
    };

    video.push({
      id: "hook",
      label: "HOOK",
      startFrame: timeline.hook.startFrame,
      endFrame: timeline.hook.endFrame,
      color: "#7a5cff",
      seekFrame: timeline.hook.startFrame,
      kind: "scene",
    });
    fx.push({
      id: "hook-fx",
      label: fxName(timeline.scenes[0]?.scene.kind ?? "town"),
      startFrame: timeline.hook.startFrame,
      endFrame: timeline.hook.endFrame,
      color: "#10b981",
      seekFrame: timeline.hook.startFrame,
      kind: "fx",
    });

    timeline.scenes.forEach((span, index) => {
      video.push({
        id: `scene-${span.scene.id}`,
        label: span.scene.id,
        startFrame: span.startFrame,
        endFrame: span.endFrame,
        color: SCENE_COLORS[index % SCENE_COLORS.length],
        seekFrame: span.startFrame,
        kind: "scene",
      });
      fx.push({
        id: `fx-${span.scene.id}`,
        label: fxName(span.scene.kind),
        startFrame: span.startFrame,
        endFrame: span.endFrame,
        color: "#10b981",
        seekFrame: span.startFrame,
        kind: "fx",
      });
    });

    video.push({
      id: "cta",
      label: "CTA",
      startFrame: timeline.cta.startFrame,
      endFrame: timeline.cta.endFrame,
      color: "#a855f7",
      seekFrame: timeline.cta.startFrame,
      kind: "scene",
    });
    fx.push({
      id: "cta-fx",
      label: "CTA overlay",
      startFrame: timeline.cta.startFrame,
      endFrame: timeline.cta.endFrame,
      color: "#10b981",
      seekFrame: timeline.cta.startFrame,
      kind: "fx",
    });

    const caps: Block[] = captions
      .map((cue, index) => ({
        id: `cap-${index}`,
        label: cue.text,
        text: cue.text,
        startFrame: (cue.startMs / 1000) * fps,
        endFrame: (cue.endMs / 1000) * fps,
        color: "#f59e0b",
        seekFrame: Math.round((cue.startMs / 1000) * fps),
        kind: "caption" as const,
      }))
      .filter((block) => block.endFrame > 0 && block.startFrame < total);

    const tts: Block[] = [];
    const provider = script.tts?.provider ?? "edge-tts";
    if (provider !== "none") {
      const cues = script.narration?.cues ?? [];
      cues.forEach((cue, index) => {
        const span = timeline.scenes.find((item) => item.scene.id === cue.sceneId);
        if (!span) return;
        tts.push({
          id: `tts-${cue.sceneId}-${index}`,
          label: cue.text,
          text: cue.text,
          startFrame: span.startFrame,
          endFrame: span.endFrame,
          color: "#ff5d8f",
          seekFrame: span.startFrame,
          kind: "tts",
          bars: Math.max(6, Math.min(36, Math.round((span.endFrame - span.startFrame) / 8))),
          seed: span.startFrame / 30 + 1.4,
        });
      });
      if (tts.length === 0) {
        if (script.narration?.text) {
          tts.push({
            id: "tts-all",
            label: script.narration.text,
            text: script.narration.text,
            startFrame: timeline.hook.endFrame,
            endFrame: timeline.cta.startFrame,
            color: "#ff5d8f",
            seekFrame: timeline.hook.endFrame,
            kind: "tts",
            bars: 40,
            seed: 2.6,
          });
        } else {
          timeline.scenes.forEach((span) => {
            if (!span.scene.caption) return;
            tts.push({
              id: `tts-${span.scene.id}`,
              label: span.scene.caption,
              text: span.scene.caption,
              startFrame: span.startFrame,
              endFrame: span.endFrame,
              color: "#ff5d8f",
              seekFrame: span.startFrame,
              kind: "tts",
              bars: Math.max(6, Math.min(36, Math.round((span.endFrame - span.startFrame) / 8))),
              seed: span.startFrame / 30 + 2.2,
            });
          });
        }
      }
    }

    const bgm = script.audio?.bgm;
    const bgmBlocks: Block[] = bgm
      ? [
          {
            id: "bgm",
            label: `BGM · ${bgm.src}`,
            startFrame: 0,
            endFrame: total,
            color: "#3b82f6",
            kind: "bgm",
            bars: 96,
            seed: 7.3,
          },
        ]
      : [];

    return {
      videoBlocks: video,
      fxBlocks: fx,
      captionBlocks: caps,
      ttsBlocks: tts,
      bgmBlock: bgmBlocks[0],
    };
  }, [script, timeline, captions, fps, total]);

  const tickStep = totalSeconds <= 15 ? 2 : totalSeconds <= 32 ? 5 : 10;
  const rulerLabels: number[] = [];
  for (let second = 0; second <= Math.floor(totalSeconds); second += tickStep) {
    rulerLabels.push(second);
  }

  const renderBlock = (block: Block) => {
    const active = frame >= block.startFrame && frame < block.endFrame;
    const left = (block.startFrame / total) * 100;
    const width = Math.max(1.4, ((block.endFrame - block.startFrame) / total) * 100);
    const isTts = block.kind === "tts";
    const isBgm = block.kind === "bgm";
    const isCaption = block.kind === "caption";
    return (
      <div
        key={block.id}
        data-clip={block.kind}
        className={`tl-clip tl-${block.kind ?? "scene"}${active ? " is-active" : ""}${
          block.kind === "caption" ? " tl-caption" : ""
        }`}
        style={{
          left: `calc(${left}% + 2px)`,
          width: `calc(${width}% - 4px)`,
          ["--clip-color" as string]: block.color,
        }}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={() => {
          if (block.seekFrame !== undefined) onSeek(block.seekFrame);
        }}
        title={block.text ?? block.label}
      >
        {isTts ? (
          <div className="tl-tts-inner">
            <span className="tl-clip-label">{truncate(block.label, 14)}</span>
            <Waveform seed={block.seed ?? 1} bars={block.bars ?? 12} className="waveform-tts" />
          </div>
        ) : isBgm ? (
          <div className="tl-tts-inner">
            <span className="tl-clip-label">BGM · {truncate(block.label.replace(/^BGM · /, ""), 22)}</span>
            <Waveform seed={block.seed ?? 7} bars={block.bars ?? 64} className="waveform-bgm" />
          </div>
        ) : isCaption ? (
          <span className="tl-clip-label tl-caption-label">{truncate(block.label, 20)}</span>
        ) : (
          <>
            <span className="tl-clip-label">{block.label}</span>
            {width > 11 ? (
              <span className="tl-clip-dur">{((block.endFrame - block.startFrame) / fps).toFixed(1)}s</span>
            ) : null}
          </>
        )}
      </div>
    );
  };

  const ttsProvider = script.tts?.provider ?? "edge-tts";

  return (
    <div className="tl-panel">
      <div className="tl-head">
        <div className="tl-head-left">
          <span className="tl-head-dot" style={{ background: accent, boxShadow: `0 0 10px ${accent}` }} />
          <span className="tl-head-title">MULTI-TRACK TIMELINE</span>
          <span className="tl-chip">5 TRACKS · {total}F</span>
        </div>
        <div className="tl-head-right">
          <span className="tl-filename">{script.slug ?? script.template}.reel</span>
          <span className="tl-timecode" style={{ color: accent, borderColor: `${accent}66`, background: `${accent}1f` }}>
            {formatTimecode(frame, fps)}
          </span>
        </div>
      </div>

      <div
        className={`tl-body${dragging ? " is-dragging" : ""}`}
        onPointerDown={handleBodyPointerDown}
      >
        <div className="tl-ruler-row">
          <div className="tl-label tl-ruler-label">TIME</div>
          <div className="tl-ruler">
            {Array.from({ length: Math.floor(totalSeconds) + 1 }, (_, second) => (
              <span
                key={`tick-${second}`}
                className={`tl-tick${second % tickStep === 0 ? " major" : ""}`}
                style={{ left: `${(second / totalSeconds) * 100}%` }}
              />
            ))}
            {rulerLabels.map((second) => (
              <span key={`lbl-${second}`} className="tl-tick-label" style={{ left: `${(second / totalSeconds) * 100}%` }}>
                {second}s
              </span>
            ))}
          </div>
        </div>

        <div className="tl-row">
          <div className="tl-label">
            <span className="tl-row-name"><i className="dot" style={{ background: "#7a5cff" }} />VIDEO / SCENES</span>
            <span className="tl-row-sub">{timeline.scenes.length} scenes + hook + CTA</span>
          </div>
          <div className="tl-lane tl-lane-video">{videoBlocks.map(renderBlock)}</div>
        </div>

        <div className="tl-row">
          <div className="tl-label">
            <span className="tl-row-name"><i className="dot" style={{ background: "#10b981" }} />AVATAR / FX</span>
            <span className="tl-row-sub">avatar · props · neon</span>
          </div>
          <div className="tl-lane tl-lane-fx">{fxBlocks.map(renderBlock)}</div>
        </div>

        <div className="tl-row">
          <div className="tl-label">
            <span className="tl-row-name"><i className="dot" style={{ background: "#f59e0b" }} />CAPTIONS</span>
            <span className="tl-row-sub">{captionBlocks.length} cues · auto timing</span>
          </div>
          <div className="tl-lane tl-lane-captions">
            {captionBlocks.map(renderBlock)}
            {captionBlocks.length === 0 ? <span className="tl-empty">자막 없음 — 장면 caption 추가</span> : null}
          </div>
        </div>

        <div className="tl-row">
          <div className="tl-label">
            <span className="tl-row-name"><i className="dot" style={{ background: "#ff5d8f" }} />TTS VOICE</span>
            <span className="tl-row-sub">
              <span className={`badge ${PROVIDER_CLASS[ttsProvider]}`}>{PROVIDER_LABEL[ttsProvider]}</span>
            </span>
          </div>
          <div className="tl-lane tl-lane-tts">
            {ttsBlocks.map(renderBlock)}
            {ttsBlocks.length === 0 ? <span className="tl-empty">TTS 꺼짐 (provider: none)</span> : null}
          </div>
        </div>

        <div className="tl-row">
          <div className="tl-label">
            <span className="tl-row-name"><i className="dot" style={{ background: "#3b82f6" }} />BGM</span>
            <span className="tl-row-sub">
              {script.audio?.bgm
                ? `${script.audio.bgm.loop === false ? "1회" : "loop"} · ${script.audio.bgm.volumeDb ?? 0}dB`
                : "bgm 없음"}
            </span>
          </div>
          <div className="tl-lane tl-lane-bgm">
            {bgmBlock ? renderBlock(bgmBlock) : <span className="tl-empty">BGM 트랙 비어 있음 — script.audio.bgm 추가</span>}
          </div>
        </div>

        <div className="tl-playhead-layer" ref={lanesRef}>
          <div className="tl-playhead" style={{ left: `${playPct}%` }}>
            <div className="tl-playhead-cap" style={{ background: accent, boxShadow: `0 0 14px ${accent}` }} />
            <div className="tl-playhead-line" style={{ boxShadow: `0 0 10px #ffffff, 0 0 22px ${accent}, 0 0 44px ${accent}` }} />
          </div>
        </div>
      </div>

      <div className="tl-foot">
        <span>현재 {formatSeconds(frame, fps)} / {formatSeconds(total, fps)}</span>
        <span>·</span>
        <span>frame {frame} / {total - 1}</span>
        <span>·</span>
        <span>{timeline.fps} fps</span>
        <span className="tl-foot-hint">타임라인을 클릭하거나 드래그해서 원하는 프레임으로 이동</span>
      </div>
    </div>
  );
};
