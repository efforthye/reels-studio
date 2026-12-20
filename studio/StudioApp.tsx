import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Player, type PlayerRef } from "@remotion/player";
import { TEMPLATES, getTemplate } from "../src/templates/registry";
import { validateReelScript } from "../src/core/schema";
import type {
  PovMood,
  ReelScript,
  Scene,
  TtsProvider,
  VideoProvider,
} from "../src/core/schema";
import { resolveCaptions } from "../src/core/captions";
import { buildTimeline, locateFrame } from "../src/core/timeline";
import { STUDIO_EXAMPLES, getExample, type StudioExample } from "./examples";
import { StudioTimeline } from "./StudioTimeline";
import { PromptGenerator, type GeneratedReelMeta } from "./PromptGenerator";

interface ValidationState {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

const pad = (value: number) => String(value).padStart(2, "0");

function formatSeconds(frames: number, fps: number): string {
  const seconds = frames / Math.max(1, fps);
  const mm = Math.floor(seconds / 60);
  const ss = seconds - mm * 60;
  return `${pad(mm)}:${ss.toFixed(2).padStart(5, "0")}`;
}

function cloneScript(script: ReelScript): ReelScript {
  return JSON.parse(JSON.stringify(script)) as ReelScript;
}

function assignOptional(target: object, key: string, value: string): void {
  const record = target as Record<string, unknown>;
  if (value === "") delete record[key];
  else record[key] = value;
}

const TTS_OPTIONS: Array<{ value: TtsProvider; label: string }> = [
  { value: "edge-tts", label: "edge-tts · 무료 CLI" },
  { value: "typecast", label: "Typecast · 유료 (한국어 성우)" },
  { value: "elevenlabs", label: "ElevenLabs · 유료" },
  { value: "none", label: "none · TTS 끄기" },
];

const CLIP_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "template", label: "template · 기본 렌더" },
  { value: "kling", label: "kling · 유료 AI 영상" },
  { value: "runway", label: "runway · 유료 AI 영상" },
  { value: "veo", label: "veo · 유료 AI 영상" },
];

const POV_MOOD_OPTIONS: PovMood[] = ["night", "neon", "sunset"];

const PlayIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <path d="M3.5 2.2 L13.4 8 L3.5 13.8 Z" fill="currentColor" />
  </svg>
);

const PauseIcon: React.FC = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
    <rect x="3" y="2.4" width="3.6" height="11.2" rx="1" fill="currentColor" />
    <rect x="9.4" y="2.4" width="3.6" height="11.2" rx="1" fill="currentColor" />
  </svg>
);

export const StudioApp: React.FC = () => {
  const initial = useRef<{ example: StudioExample; frame: number } | null>(null);
  if (!initial.current) {
    const params = new URLSearchParams(window.location.search);
    const example = getExample(params.get("example") ?? "") ?? STUDIO_EXAMPLES[0];
    const parsedFrame = Number.parseInt(params.get("frame") ?? "", 10);
    initial.current = {
      example,
      frame: Number.isFinite(parsedFrame) && parsedFrame > 0 ? parsedFrame : 0,
    };
  }

  const playerRef = useRef<PlayerRef>(null);
  const pendingSeekRef = useRef<number | null>(initial.current.frame);
  const [seekToken, setSeekToken] = useState(0);

  const [exampleId, setExampleId] = useState(initial.current.example.id);
  const [script, setScript] = useState<ReelScript>(() => cloneScript(initial.current!.example.script));
  const [jsonText, setJsonText] = useState(() =>
    JSON.stringify(initial.current!.example.script, null, 2),
  );
  const [validation, setValidation] = useState<ValidationState>({
    ok: true,
    errors: [],
    warnings: [],
  });
  const [frame, setFrame] = useState(initial.current.frame);
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [generatedMeta, setGeneratedMeta] = useState<GeneratedReelMeta | null>(null);
  const [autoplayToken, setAutoplayToken] = useState(0);

  const templateDef = getTemplate(script.template) ?? TEMPLATES[0];
  const timeline = useMemo(() => buildTimeline(script), [script]);
  const captions = useMemo(() => resolveCaptions(script, timeline), [script, timeline]);
  const inputProps = useMemo(() => ({ script, showSafeZones: false }), [script]);
  const loc = useMemo(() => locateFrame(timeline, frame), [timeline, frame]);
  const activeSceneIndex = loc.phase === "scene" ? loc.sceneIndex : -1;
  const activeSpan = activeSceneIndex >= 0 ? timeline.scenes[activeSceneIndex] : null;
  const activeScene = activeSpan?.scene ?? null;

  const accent = useMemo(() => {
    if (activeScene?.kind === "news") return activeScene.accent ?? "#5ee7ff";
    if (activeScene?.kind === "pov") return activeScene.accent ?? "#5ee7ff";
    return "#7a5cff";
  }, [activeScene]);

  /* ---------- Player events ---------- */
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    const onFrameUpdate = (event: { detail: { frame: number } }) => {
      setFrame(Math.round(event.detail.frame));
    };
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onEnded = () => setPlaying(false);
    player.addEventListener("frameupdate", onFrameUpdate);
    player.addEventListener("play", onPlay);
    player.addEventListener("pause", onPause);
    player.addEventListener("ended", onEnded);
    return () => {
      player.removeEventListener("frameupdate", onFrameUpdate);
      player.removeEventListener("play", onPlay);
      player.removeEventListener("pause", onPause);
      player.removeEventListener("ended", onEnded);
    };
  }, [templateDef.compositionId]);

  /* ---------- pending seek (initial URL frame / example switch) ---------- */
  useEffect(() => {
    if (pendingSeekRef.current === null) return;
    const target = pendingSeekRef.current;
    const timer = window.setTimeout(() => {
      const player = playerRef.current;
      if (!player) return;
      const clamped = Math.min(Math.max(0, target), Math.max(0, timeline.totalFrames - 1));
      player.seekTo(clamped);
      setFrame(clamped);
      pendingSeekRef.current = null;
    }, 90);
    return () => window.clearTimeout(timer);
  }, [exampleId, seekToken, timeline.totalFrames]);

  /* ---------- autoplay right after an AI / local generation is applied ---------- */
  useEffect(() => {
    if (autoplayToken === 0) return;
    const timer = window.setTimeout(() => {
      const player = playerRef.current;
      if (!player) return;
      player.seekTo(0);
      setFrame(0);
      player.play();
      setPlaying(true);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [autoplayToken, templateDef.compositionId]);

  /* ---------- keep frame in range when duration shrinks ---------- */
  useEffect(() => {
    if (frame > timeline.totalFrames - 1 && timeline.totalFrames > 0) {
      const clamped = timeline.totalFrames - 1;
      playerRef.current?.seekTo(clamped);
      setFrame(clamped);
    }
  }, [timeline.totalFrames, frame]);

  const seekTo = useCallback(
    (target: number) => {
      const max = Math.max(0, timeline.totalFrames - 1);
      const clamped = Math.min(Math.max(0, Math.round(target)), max);
      playerRef.current?.seekTo(clamped);
      setFrame(clamped);
    },
    [timeline.totalFrames],
  );

  const togglePlay = () => {
    const player = playerRef.current;
    if (!player) return;
    if (playing) {
      player.pause();
      setPlaying(false);
    } else {
      if (frame >= timeline.totalFrames - 1) player.seekTo(0);
      player.play();
      setPlaying(true);
    }
  };

  const loadExample = useCallback((example: StudioExample) => {
    playerRef.current?.pause();
    setPlaying(false);
    setGeneratedMeta(null);
    const clone = cloneScript(example.script);
    setExampleId(example.id);
    setScript(clone);
    setJsonText(JSON.stringify(clone, null, 2));
    setValidation({ ok: true, errors: [], warnings: [] });
    pendingSeekRef.current = 0;
    setFrame(0);
    setSeekToken((token) => token + 1);
  }, []);

  const handleGenerated = useCallback((nextScript: ReelScript, meta: GeneratedReelMeta) => {
    playerRef.current?.pause();
    setPlaying(false);
    const clone = cloneScript(nextScript);
    setExampleId("generated");
    setGeneratedMeta(meta);
    setScript(clone);
    setJsonText(JSON.stringify(clone, null, 2));
    setValidation({ ok: true, errors: [], warnings: [] });
    pendingSeekRef.current = 0;
    setFrame(0);
    setSeekToken((token) => token + 1);
    setAutoplayToken((token) => token + 1);
  }, []);

  const mutateScript = useCallback(
    (mutator: (draft: ReelScript) => void) => {
      const draft = cloneScript(script);
      mutator(draft);
      const result = validateReelScript(draft);
      setJsonText(JSON.stringify(draft, null, 2));
      setValidation({ ok: result.ok, errors: result.errors, warnings: result.warnings });
      if (result.ok && result.value) setScript(result.value);
    },
    [script],
  );

  const handleJsonChange = (text: string) => {
    setJsonText(text);
    try {
      const parsed = JSON.parse(text);
      const result = validateReelScript(parsed);
      if (result.ok && result.value) {
        setScript(result.value);
        setValidation({ ok: true, errors: [], warnings: result.warnings });
      } else {
        setValidation({ ok: false, errors: result.errors, warnings: result.warnings });
      }
    } catch (error) {
      setValidation({
        ok: false,
        errors: [`JSON 파싱 오류: ${(error as Error).message}`],
        warnings: [],
      });
    }
  };

  const formatJson = () => {
    try {
      setJsonText(JSON.stringify(JSON.parse(jsonText), null, 2));
    } catch {
      /* leave invalid text untouched */
    }
  };

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand("copy");
      } catch {
        /* ignore */
      }
      document.body.removeChild(area);
    }
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((current) => (current === id ? null : current)), 1600);
  };

  const activeExample = getExample(exampleId) ?? STUDIO_EXAMPLES[0];
  const scriptFile = generatedMeta ? `out/${script.slug ?? "generated"}.json` : activeExample.file;
  const commandTopic = (generatedMeta?.topic ?? script.title).replace(/"/g, '\\"');
  const commands = [
    { id: "render", label: "MP4 렌더", cmd: `node scripts/render.mjs ${scriptFile}` },
    {
      id: "generate",
      label: "AI 생성/재생성 CLI",
      cmd: `node scripts/generate-script.mjs --template ${script.template} --topic "${commandTopic}" --out ${scriptFile}`,
    },
    {
      id: "tts",
      label: "TTS 생성 (edge-tts 무료)",
      cmd: `node scripts/generate-tts.mjs --execute ${scriptFile}`,
    },
    {
      id: "trial",
      label: "Trial Reels dry-run",
      cmd: `node scripts/publish-trial-reel.mjs --dry-run ${scriptFile}`,
    },
  ];

  const revertJson = () => {
    if (generatedMeta) {
      setJsonText(JSON.stringify(script, null, 2));
      setValidation({ ok: true, errors: [], warnings: [] });
    } else {
      loadExample(activeExample);
    }
  };
  const topbarLabel = generatedMeta
    ? `✨ ${generatedMeta.modeLabel} — ${script.title}`
    : activeExample.label;

  const clipProvider =
    activeScene?.clip && activeScene.clip.type === "video_clip"
      ? activeScene.clip.provider ?? "kling"
      : "template";
  const clipType = activeScene?.clip && activeScene.clip.type !== "template" ? activeScene.clip.type : null;

  const ttsProvider: TtsProvider = script.tts?.provider ?? "edge-tts";
  const statusLabel = validation.ok
    ? `유효 · ${timeline.totalFrames}F · ${(timeline.totalFrames / timeline.fps).toFixed(1)}s`
    : `오류 ${validation.errors.length}건`;

  const sceneAcceptsPovHighlight = activeScene?.kind === "pov";

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">▶</span>
          <span className="brand-name">reels-studio</span>
          <span className="brand-version">v3 · AI Studio</span>
        </div>
        <div className="topbar-center">
          <span className="topbar-example">{topbarLabel}</span>
          <span className="topbar-chip">{templateDef.compositionId}</span>
          <span className="topbar-chip">9:16 · {timeline.width}×{timeline.height}@{timeline.fps}</span>
        </div>
        <div className="topbar-right">
          <span className={`status-pill ${validation.ok ? "ok" : "err"}`}>{statusLabel}</span>
          <span className="live-pill">
            <i /> @remotion/player 실시간
          </span>
        </div>
      </header>

      {/* ---------------- LEFT PANEL ---------------- */}
      <aside className="side left-panel">
        <PromptGenerator onGenerated={handleGenerated} />

        <section className="panel">
          <div className="panel-head">
            <span>템플릿</span>
            <span className="panel-tag">{TEMPLATES.length}종</span>
          </div>
          <div className="template-list">
            {TEMPLATES.map((template) => {
              const active = template.id === script.template;
              const templateExample =
                STUDIO_EXAMPLES.find((item) => item.templateId === template.id) ?? STUDIO_EXAMPLES[0];
              return (
                <button
                  key={template.id}
                  type="button"
                  className={`template-card${active ? " is-active" : ""}`}
                  onClick={() => loadExample(templateExample)}
                >
                  <div className="template-card-top">
                    <span className="template-card-name">{template.displayName}</span>
                  </div>
                  <div className="template-card-meta">
                    <span className="mono">{template.compositionId}</span>
                    <span className="template-card-id">{template.id}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <span>예시 스크립트</span>
            <span className="panel-tag">{STUDIO_EXAMPLES.length}개</span>
          </div>
          <div className="example-list">
            {STUDIO_EXAMPLES.map((example) => {
              const t = buildTimeline(cloneScript(example.script));
              const active = example.id === exampleId && !generatedMeta;
              return (
                <button
                  key={example.id}
                  type="button"
                  className={`example-card${active ? " is-active" : ""}`}
                  onClick={() => loadExample(example)}
                >
                  <div className="example-card-title">{example.label}</div>
                  <div className="example-card-blurb">{example.blurb}</div>
                  <div className="example-card-meta">
                    <span className="mono">{example.templateId}</span>
                    <span>
                      {t.scenes.length}장면 · {(t.totalFrames / t.fps).toFixed(1)}s
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <section className="panel panel-grow">
          <div className="panel-head">
            <span>스크립트 JSON</span>
            <div className="panel-head-actions">
              <button type="button" className="mini-btn" onClick={formatJson}>
                포맷
              </button>
              <button
                type="button"
                className="mini-btn"
                onClick={revertJson}
              >
                되돌리기
              </button>
            </div>
          </div>
          <textarea
            className={`json-editor${validation.ok ? "" : " has-error"}`}
            spellCheck={false}
            value={jsonText}
            onChange={(event) => handleJsonChange(event.target.value)}
            aria-label="ReelScript JSON editor"
          />
          <div className={`validation-box${validation.ok ? " ok" : " err"}`}>
            <div className="validation-line">
              <i />
              {validation.ok ? (
                <span>
                  스키마 통과 — 편집하면 라이브 플레이어에 바로 반영됩니다
                  {validation.warnings.length > 0 ? ` · 경고 ${validation.warnings.length}` : ""}
                </span>
              ) : (
                <span>스키마 오류 {validation.errors.length}건 — 수정 전까지 이전 유효 스크립트로 재생합니다</span>
              )}
            </div>
            {validation.errors.slice(0, 6).map((message, index) => (
              <div key={`err-${index}`} className="validation-item error">
                ✗ {message}
              </div>
            ))}
            {validation.warnings.slice(0, 4).map((message, index) => (
              <div key={`warn-${index}`} className="validation-item warning">
                ! {message}
              </div>
            ))}
          </div>
        </section>
      </aside>

      {/* ---------------- CENTER: PLAYER + TIMELINE ---------------- */}
      <main className="center">
        <div className="stage">
          <div className="stage-card info-card">
            <div className="eyebrow">COMPOSITION</div>
            <div className="info-comp-id">{templateDef.compositionId}</div>
            <div className="info-template-name">{templateDef.displayName}</div>
            <p className="info-desc">{templateDef.description}</p>
            <div className="info-meta">
              <div><span>템플릿 id</span><b className="mono">{templateDef.id}</b></div>
              <div><span>해상도</span><b>{timeline.width}×{timeline.height} (9:16)</b></div>
              <div><span>FPS</span><b>{timeline.fps} fps</b></div>
              <div><span>길이</span><b>{(timeline.totalFrames / timeline.fps).toFixed(1)}s · {timeline.totalFrames}F</b></div>
              <div><span>장면</span><b>{timeline.scenes.length}개 + hook + CTA</b></div>
            </div>
          </div>

          <div className="player-frame">
            <Player
              key={templateDef.compositionId}
              ref={playerRef}
              component={templateDef.component}
              inputProps={inputProps}
              durationInFrames={timeline.totalFrames}
              fps={timeline.fps}
              compositionWidth={timeline.width}
              compositionHeight={timeline.height}
              style={{ width: "100%", height: "100%" }}
              controls={false}
              loop={loop}
              autoPlay={false}
              clickToPlay={false}
              spaceKeyToPlayOrPause
            />
          </div>

          <div className="stage-card live-card">
            <div className="eyebrow">LIVE INSPECT</div>
            <div className="live-phase-row">
              <span className={`phase-pill phase-${loc.phase}`}>{loc.phase.toUpperCase()}</span>
              <span className="live-frame">F {String(frame).padStart(3, "0")}</span>
            </div>
            {activeScene ? (
              <>
                <div className="live-scene-id">{activeScene.id}</div>
                <div className="live-scene-kind">{activeScene.kind} scene · {activeSpan?.durationInFrames}F</div>
                {activeScene.caption ? (
                  <div className="live-caption">“{activeScene.caption}”</div>
                ) : null}
              </>
            ) : (
              <div className="live-scene-id">{loc.phase === "hook" ? "HOOK" : "CTA"}</div>
            )}
            <div className="live-divider" />
            <div className="live-kv"><span>나레이션</span><b>{script.narration?.cues?.length ?? (script.narration?.text ? 1 : 0)} cues</b></div>
            <div className="live-kv"><span>자막</span><b>{captions.length} cues</b></div>
            <div className="live-kv"><span>TTS</span><b>{ttsProvider}</b></div>
            <div className="live-kv"><span>BGM</span><b>{script.audio?.bgm ? "ON" : "OFF"}</b></div>
            <div className="live-kv"><span>현재 시간</span><b className="mono">{formatSeconds(frame, timeline.fps)}</b></div>
          </div>
        </div>

        <div className="transport">
          <button type="button" className="play-btn" onClick={togglePlay} aria-label={playing ? "일시정지" : "재생"}>
            {playing ? <PauseIcon /> : <PlayIcon />}
          </button>
          <button
            type="button"
            className="mini-btn"
            onClick={() => seekTo(0)}
            aria-label="처음으로"
          >
            ⏮ 처음으로
          </button>
          <div className="scrubber-wrap">
            <input
              className="scrubber"
              type="range"
              min={0}
              max={Math.max(0, timeline.totalFrames - 1)}
              step={1}
              value={Math.min(frame, Math.max(0, timeline.totalFrames - 1))}
              style={{ ["--accent" as string]: accent }}
              onChange={(event) => seekTo(Number(event.target.value))}
              aria-label="프레임 스크러버"
            />
            <div className="scrubber-meta">
              <span className="mono">{formatSeconds(frame, timeline.fps)}</span>
              <span> / </span>
              <span className="mono">{formatSeconds(timeline.totalFrames, timeline.fps)}</span>
              <span className="sep">·</span>
              <span>frame <b className="mono">{frame}</b> / {timeline.totalFrames - 1}</span>
              <span className="sep">·</span>
              <span><b className="mono">{timeline.fps}</b> FPS</span>
              <span className="sep">·</span>
              <span>{playing ? "재생 중" : "일시정지"}</span>
            </div>
          </div>
          <label className="loop-toggle">
            <input type="checkbox" checked={loop} onChange={(event) => setLoop(event.target.checked)} />
            <span>루프</span>
          </label>
        </div>

        <div className="timeline-wrap">
          <StudioTimeline
            script={script}
            timeline={timeline}
            captions={captions}
            frame={frame}
            accent={accent}
            onSeek={seekTo}
          />
        </div>
      </main>

      {/* ---------------- RIGHT PANEL ---------------- */}
      <aside className="side right-panel">
        <section className="panel">
          <div className="panel-head">
            <span>인스펙터</span>
            <span className="panel-tag">{loc.phase === "scene" ? `SCENE ${activeSceneIndex + 1}` : loc.phase.toUpperCase()}</span>
          </div>

          <div className="inspector-group">
            <div className="inspector-group-title">HOOK</div>
            <div className="field">
              <label>훅 텍스트</label>
              <textarea
                rows={2}
                value={script.hook.text}
                onChange={(event) =>
                  mutateScript((draft) => {
                    draft.hook.text = event.target.value;
                  })
                }
              />
            </div>
            <div className="field-row">
              <div className="field">
                <label>하이라이트</label>
                <input
                  value={script.hook.highlight ?? ""}
                  onChange={(event) =>
                    mutateScript((draft) => {
                      assignOptional(draft.hook, "highlight", event.target.value);
                    })
                  }
                />
              </div>
              <div className="field">
                <label>서브텍스트</label>
                <input
                  value={script.hook.subtext ?? ""}
                  onChange={(event) =>
                    mutateScript((draft) => {
                      assignOptional(draft.hook, "subtext", event.target.value);
                    })
                  }
                />
              </div>
            </div>
          </div>

          <div className="inspector-group">
            <div className="inspector-group-title">
              선택된 장면
              {activeScene ? <span className="inspector-kind">{activeScene.kind}</span> : null}
            </div>
            {activeScene ? (
              <>
                <div className="field-row">
                  <div className="field">
                    <label>장면 id</label>
                    <input value={activeScene.id} readOnly />
                  </div>
                  <div className="field field-sm">
                    <label>길이(프레임)</label>
                    <input
                      type="number"
                      min={1}
                      value={activeScene.durationInFrames}
                      onChange={(event) => {
                        const next = Math.max(1, Math.round(Number(event.target.value) || 1));
                        mutateScript((draft) => {
                          draft.scenes[activeSceneIndex].durationInFrames = next;
                        });
                      }}
                    />
                  </div>
                </div>
                <div className="field">
                  <label>캡션</label>
                  <input
                    value={activeScene.caption ?? ""}
                    onChange={(event) =>
                      mutateScript((draft) => {
                        assignOptional(draft.scenes[activeSceneIndex], "caption", event.target.value);
                      })
                    }
                  />
                </div>
                <div className="field">
                  <label>나레이션</label>
                  <textarea
                    rows={2}
                    value={activeScene.narration ?? ""}
                    onChange={(event) =>
                      mutateScript((draft) => {
                        assignOptional(draft.scenes[activeSceneIndex], "narration", event.target.value);
                      })
                    }
                  />
                </div>

                {activeScene.kind === "news" ? (
                  <>
                    <div className="field">
                      <label>헤드라인</label>
                      <textarea
                        rows={2}
                        value={activeScene.headline}
                        onChange={(event) =>
                          mutateScript((draft) => {
                            const scene = draft.scenes[activeSceneIndex];
                            if (scene.kind === "news") scene.headline = event.target.value;
                          })
                        }
                      />
                    </div>
                    <div className="field">
                      <label>헤드라인 하이라이트</label>
                      <input
                        value={activeScene.highlight ?? ""}
                        onChange={(event) =>
                          mutateScript((draft) => {
                            const scene = draft.scenes[activeSceneIndex];
                            if (scene.kind === "news") assignOptional(scene, "highlight", event.target.value);
                          })
                        }
                      />
                    </div>
                  </>
                ) : null}

                {sceneAcceptsPovHighlight && activeScene.kind === "pov" ? (
                  <>
                    <div className="field">
                      <label>POV 오버레이 텍스트</label>
                      <textarea
                        rows={3}
                        value={activeScene.povText ?? ""}
                        onChange={(event) =>
                          mutateScript((draft) => {
                            const scene = draft.scenes[activeSceneIndex];
                            if (scene.kind === "pov") assignOptional(scene, "povText", event.target.value);
                          })
                        }
                      />
                    </div>
                    <div className="field">
                      <label>POV 하이라이트</label>
                      <input
                        value={activeScene.povHighlight ?? ""}
                        onChange={(event) =>
                          mutateScript((draft) => {
                            const scene = draft.scenes[activeSceneIndex];
                            if (scene.kind === "pov") assignOptional(scene, "povHighlight", event.target.value);
                          })
                        }
                      />
                    </div>
                    <div className="field-row">
                      <div className="field">
                        <label>서브 칩</label>
                        <input
                          value={activeScene.povSubtext ?? ""}
                          onChange={(event) =>
                            mutateScript((draft) => {
                              const scene = draft.scenes[activeSceneIndex];
                              if (scene.kind === "pov") assignOptional(scene, "povSubtext", event.target.value);
                            })
                          }
                        />
                      </div>
                      <div className="field field-sm">
                        <label>무드</label>
                        <select
                          value={activeScene.mood ?? "night"}
                          onChange={(event) =>
                            mutateScript((draft) => {
                              const scene = draft.scenes[activeSceneIndex];
                              if (scene.kind === "pov") scene.mood = event.target.value as PovMood;
                            })
                          }
                        >
                          {POV_MOOD_OPTIONS.map((mood) => (
                            <option key={mood} value={mood}>
                              {mood}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="field">
                      <label>댓글 유도 CTA 필</label>
                      <input
                        value={activeScene.ctaPill ?? ""}
                        placeholder="예: 댓글 'STUDIO' 남기면 세팅 공유"
                        onChange={(event) =>
                          mutateScript((draft) => {
                            const scene = draft.scenes[activeSceneIndex];
                            if (scene.kind === "pov") assignOptional(scene, "ctaPill", event.target.value);
                          })
                        }
                      />
                    </div>
                  </>
                ) : null}

                {activeScene.kind === "town" ? (
                  <div className="field">
                    <label>말풍선 텍스트</label>
                    <input
                      value={activeScene.speech?.text ?? ""}
                      placeholder="(비워 두면 말풍선 없음)"
                      onChange={(event) =>
                        mutateScript((draft) => {
                          const scene = draft.scenes[activeSceneIndex];
                          if (scene.kind !== "town") return;
                          if (event.target.value.trim() === "") {
                            delete scene.speech;
                          } else {
                            scene.speech = {
                              speaker: scene.speech?.speaker,
                              text: event.target.value,
                            };
                          }
                        })
                      }
                    />
                  </div>
                ) : null}

                <div className="field">
                  <label>AI 영상 컷 슬롯</label>
                  <select
                    value={clipProvider}
                    onChange={(event) =>
                      mutateScript((draft) => {
                        const scene = draft.scenes[activeSceneIndex];
                        const value = event.target.value;
                        if (value === "template") {
                          delete scene.clip;
                        } else {
                          scene.clip = {
                            type: "video_clip",
                            provider: value as VideoProvider,
                            prompt: scene.clip?.prompt ?? "",
                          };
                        }
                      })
                    }
                  >
                    {CLIP_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  {clipProvider !== "template" ? (
                    <input
                      className="mt-6"
                      placeholder="clip prompt (generate-clip.mjs 에서 사용)"
                      value={activeScene.clip?.prompt ?? ""}
                      onChange={(event) =>
                        mutateScript((draft) => {
                          const scene = draft.scenes[activeSceneIndex];
                          if (scene.clip) scene.clip.prompt = event.target.value;
                        })
                      }
                    />
                  ) : null}
                  <span className="hint">
                    {clipType === "video_clip" || clipProvider !== "template"
                      ? "clip.src 가 비어 있으면 지금은 템플릿 장면으로 대체 렌더됩니다. 유료 컷은 --execute 없이는 호출되지 않아요."
                      : "기본은 템플릿 렌더. kling/runway/veo 를 고르면 유료 AI 컷 슬롯이 생깁니다."}
                  </span>
                </div>
              </>
            ) : (
              <div className="empty-state">
                {loc.phase === "hook"
                  ? "HOOK 구간입니다. 타임라인에서 장면 클립을 클릭하면 장면별로 편집할 수 있어요."
                  : "CTA 구간입니다. 타임라인에서 장면 클립을 클릭하면 장면별로 편집할 수 있어요."}
              </div>
            )}
          </div>

          <div className="inspector-group">
            <div className="inspector-group-title">TTS 보이스</div>
            <div className="field-row">
              <div className="field">
                <label>프로바이더</label>
                <select
                  value={ttsProvider}
                  onChange={(event) => {
                    const provider = event.target.value as TtsProvider;
                    mutateScript((draft) => {
                      const current = draft.tts ?? { provider };
                      if (provider === "none") {
                        draft.tts = { ...current, provider };
                        return;
                      }
                      let voiceId = current.voiceId ?? "";
                      if (
                        (provider === "typecast" || provider === "elevenlabs") &&
                        (voiceId === "" || voiceId.startsWith("ko-KR"))
                      ) {
                        voiceId = "";
                      }
                      if (provider === "edge-tts" && voiceId === "") {
                        voiceId = "ko-KR-SunHiNeural";
                      }
                      draft.tts = { ...current, provider, voiceId };
                    });
                  }}
                >
                  {TTS_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field field-sm">
                <label>속도</label>
                <input
                  type="number"
                  step={0.05}
                  min={0.5}
                  max={2}
                  value={script.tts?.speed ?? 1}
                  onChange={(event) => {
                    const raw = Number(event.target.value);
                    const speed = Number.isFinite(raw) ? Math.min(2, Math.max(0.5, raw)) : 1;
                    mutateScript((draft) => {
                      draft.tts = { ...(draft.tts ?? { provider: "edge-tts" }), speed };
                    });
                  }}
                />
              </div>
            </div>
            <div className="field">
              <label>보이스 ID</label>
              <input
                value={script.tts?.voiceId ?? ""}
                placeholder={ttsProvider === "edge-tts" ? "ko-KR-SunHiNeural" : "provider voice id"}
                onChange={(event) =>
                  mutateScript((draft) => {
                    draft.tts = {
                      ...(draft.tts ?? { provider: ttsProvider }),
                      voiceId: event.target.value,
                    };
                  })
                }
              />
              <span className="hint">
                edge-tts는 무료 CLI(API 키 없음). Typecast·ElevenLabs는 유료이며 --execute 시에만 호출됩니다.
              </span>
            </div>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <span>로컬 명령어</span>
            <span className="panel-tag">원클릭 복사</span>
          </div>
          <div className="command-list">
            {commands.map((command) => (
              <div key={command.id} className="command-row">
                <div className="command-info">
                  <span className="command-label">{command.label}</span>
                  <code className="command-code">{command.cmd}</code>
                </div>
                <button
                  type="button"
                  className={`copy-btn${copiedId === command.id ? " is-copied" : ""}`}
                  onClick={() => copyText(command.id, command.cmd)}
                >
                  {copiedId === command.id ? "복사됨 ✓" : "복사"}
                </button>
              </div>
            ))}
          </div>
          <span className="hint">
            {generatedMeta
              ? `지금 스크립트는 아직 파일로 저장되지 않았어요. \`${scriptFile}\`로 저장하거나 AI CLI 명령을 실행하면 이 slug/topic 기준으로 생성됩니다. dry-run은 네트워크 호출·과금이 없습니다.`
              : "인스펙터에서 편집한 내용을 실행하려면 먼저 JSON을 examples/ 파일에 저장하세요. dry-run은 네트워크 호출·과금이 없습니다."}
          </span>
        </section>
      </aside>
    </div>
  );
};
