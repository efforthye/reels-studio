import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Player, type PlayerRef } from "@remotion/player";
import { TEMPLATES, getTemplate } from "../src/templates/registry";
import { validateReelScript } from "../src/core/schema";
import type {
  PovMood,
  ReelScript,
  RendererKind,
  TtsProvider,
  VideoProvider,
} from "../src/core/schema";
import { resolveCaptions } from "../src/core/captions";
import { buildTimeline, locateFrame } from "../src/core/timeline";
import { exportRobloxPackage } from "../src/core/robloxExporter";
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
  { value: "edge-tts", label: "edge-tts · 무료" },
  { value: "fish-audio", label: "Fish Audio (로블록스 톤) · 유료" },
  { value: "typecast", label: "Typecast · 유료 (한국어 성우)" },
  { value: "elevenlabs", label: "ElevenLabs · 유료" },
  { value: "none", label: "끄기 (목소리 없음)" },
];

const TTS_LABEL: Record<TtsProvider, string> = {
  "edge-tts": "edge-tts (무료)",
  "fish-audio": "Fish Audio (로블록스 톤)",
  typecast: "Typecast (유료)",
  elevenlabs: "ElevenLabs (유료)",
  none: "끄기",
};

const CLIP_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "template", label: "기본 렌더 (템플릿 그대로)" },
  { value: "kling", label: "Kling · 유료 AI 영상" },
  { value: "runway", label: "Runway · 유료 AI 영상" },
  { value: "veo", label: "Veo · 유료 AI 영상" },
];

const POV_MOOD_OPTIONS: Array<{ value: PovMood; label: string }> = [
  { value: "night", label: "밤" },
  { value: "neon", label: "네온" },
  { value: "sunset", label: "노을" },
];

const SCENE_KIND_LABEL: Record<string, string> = {
  town: "3D 마을",
  news: "뉴스 카드",
  pov: "POV 스튜디오",
};

const RENDERER_LABEL: Record<RendererKind, string> = {
  three3d: "화사한 3D (무료)",
  "roblox-studio": "로블록스 스튜디오 내보내기",
  svg: "2D 아이소 (가볍게)",
};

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

async function copyToClipboard(text: string): Promise<void> {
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
}

function downloadTextFile(fileName: string, text: string, mime = "text/plain;charset=utf-8"): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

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
  const [jsonOpen, setJsonOpen] = useState(false);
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
    if (clone.template === "in-this-town" && !clone.renderer) clone.renderer = "three3d";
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
    await copyToClipboard(text);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((current) => (current === id ? null : current)), 1600);
  };

  const activeExample = getExample(exampleId) ?? STUDIO_EXAMPLES[0];
  const scriptFile = generatedMeta ? `out/${script.slug ?? "generated"}.json` : activeExample.file;
  const commandTopic = (generatedMeta?.topic ?? script.title).replace(/"/g, '\\"');
  const commands = [
    { id: "render", label: "영상 저장 (MP4)", cmd: `node scripts/render.mjs ${scriptFile}` },
    {
      id: "roblox",
      label: "로블록스 스튜디오 스크립트 내보내기",
      cmd: `node scripts/export-roblox-studio.mjs ${scriptFile} --out out/${script.slug ?? "reel"}.roblox.luau`,
    },
    {
      id: "tts-dry",
      label: "Fish Audio 목소리 미리보기 (무과금 dry-run)",
      cmd: `node scripts/generate-tts.mjs --provider fish-audio --dry-run ${scriptFile}`,
    },
    {
      id: "tts",
      label: "목소리 만들기 (edge-tts 무료)",
      cmd: `node scripts/generate-tts.mjs --execute ${scriptFile}`,
    },
    {
      id: "generate",
      label: "AI 대본 다시 만들기 (CLI)",
      cmd: `node scripts/generate-script.mjs --template ${script.template} --topic "${commandTopic}" --out ${scriptFile}`,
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
    ? `정상 · ${timeline.totalFrames}프레임 · ${(timeline.totalFrames / timeline.fps).toFixed(1)}초`
    : `오류 ${validation.errors.length}건`;

  const sceneAcceptsPovHighlight = activeScene?.kind === "pov";

  /* ---------- renderer switch (A: 3D / B: Roblox Studio export) ---------- */
  const rendererValue: RendererKind = script.renderer ?? "svg";
  const isTownTemplate = script.template === "in-this-town";

  const applyRenderer = (next: RendererKind) => {
    if (next !== "svg" && !isTownTemplate) {
      // 3D / Roblox는 3D 마을 템플릿에서 동작 → 3D 마을 예시로 바꿔 바로 보여 준다.
      const townExample =
        STUDIO_EXAMPLES.find((item) => item.id === "in-this-town-mayor") ??
        STUDIO_EXAMPLES.find((item) => item.templateId === "in-this-town") ??
        STUDIO_EXAMPLES[0];
      playerRef.current?.pause();
      setPlaying(false);
      setGeneratedMeta(null);
      const clone = cloneScript(townExample.script);
      clone.renderer = next;
      setExampleId(townExample.id);
      setScript(clone);
      setJsonText(JSON.stringify(clone, null, 2));
      setValidation({ ok: true, errors: [], warnings: [] });
      pendingSeekRef.current = 0;
      setFrame(0);
      setSeekToken((token) => token + 1);
      return;
    }
    mutateScript((draft) => {
      draft.renderer = next;
    });
  };

  /* ---------- Roblox Studio export (client-side, instant, offline) ---------- */
  const robloxPackage = useMemo(() => exportRobloxPackage(script), [script]);

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">▶</span>
          <span className="brand-name">reels-studio</span>
          <span className="brand-version">v4 · 한국어</span>
        </div>
        <nav className="step-strip" aria-label="진행 순서">
          <span className="step-chip">1. 아이디어 입력</span>
          <span className="step-arrow">→</span>
          <span className="step-chip is-active">2. 생성해서 보기</span>
          <span className="step-arrow">→</span>
          <span className="step-chip">3. 영상 저장 / 로블록스 내보내기</span>
        </nav>
        <div className="topbar-right">
          <span className={`status-pill ${validation.ok ? "ok" : "err"}`}>{statusLabel}</span>
          <span className="live-pill">
            <i /> 실시간 미리보기
          </span>
        </div>
      </header>

      {/* ---------------- LEFT PANEL: STEP 1 ---------------- */}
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
                    <span>{SCENE_KIND_LABEL[template.id] ?? template.id}</span>
                    <span>9:16 세로 릴스</span>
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
                      {t.scenes.length}장면 · {(t.totalFrames / t.fps).toFixed(1)}초
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* collapsible advanced JSON editor */}
        <section className={`panel json-panel${jsonOpen ? " is-open" : ""}`}>
          <button
            type="button"
            className="collapsible-head"
            aria-expanded={jsonOpen}
            onClick={() => setJsonOpen((open) => !open)}
          >
            <span>
              <span className="collapsible-caret">{jsonOpen ? "▾" : "▸"}</span> 고급 설정 (대본 코드)
            </span>
            <span className="panel-tag">{jsonOpen ? "닫기" : "필요할 때만"}</span>
          </button>
          {jsonOpen ? (
            <>
              <div className="collapsible-actions">
                <span className="hint-inline">JSON을 직접 고쳐도 돼요. 저장하면 바로 미리보기에 반영돼요.</span>
                <div className="panel-head-actions">
                  <button type="button" className="mini-btn" onClick={formatJson}>
                    정리
                  </button>
                  <button type="button" className="mini-btn" onClick={revertJson}>
                    되돌리기
                  </button>
                </div>
              </div>
              <textarea
                className={`json-editor${validation.ok ? "" : " has-error"}`}
                spellCheck={false}
                value={jsonText}
                onChange={(event) => handleJsonChange(event.target.value)}
                aria-label="대본 코드(JSON) 편집기"
              />
              <div className={`validation-box${validation.ok ? " ok" : " err"}`}>
                <div className="validation-line">
                  <i />
                  {validation.ok ? (
                    <span>
                      대본 코드 정상 — 고치면 미리보기에 바로 반영돼요
                      {validation.warnings.length > 0 ? ` · 주의 ${validation.warnings.length}` : ""}
                    </span>
                  ) : (
                    <span>대본 코드 오류 {validation.errors.length}건 — 고치기 전까지 이전 대본으로 재생해요</span>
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
            </>
          ) : (
            <div className="collapsible-preview">
              처음 쓰는 분은 안 열어도 돼요. 대본 제목·장면·문구를 숫자까지 직접 바꾸고 싶을 때만 열면 돼요.
            </div>
          )}
        </section>
      </aside>

      {/* ---------------- CENTER: STEP 2 (preview + timeline) ---------------- */}
      <main className="center">
        <div className="stage">
          <div className="stage-card info-card">
            <div className="eyebrow">영상 정보</div>
            <div className="info-comp-id">{templateDef.displayName}</div>
            <div className="info-template-name">{topbarLabel}</div>
            <p className="info-desc">{templateDef.description}</p>
            <div className="info-meta">
              <div><span>렌더러</span><b>{RENDERER_LABEL[rendererValue]}</b></div>
              <div><span>화면</span><b>{timeline.width}×{timeline.height} (9:16)</b></div>
              <div><span>초당 장수</span><b>{timeline.fps}장</b></div>
              <div><span>길이</span><b>{(timeline.totalFrames / timeline.fps).toFixed(1)}초 · {timeline.totalFrames}프레임</b></div>
              <div><span>장면</span><b>{timeline.scenes.length}개 + 인트로 + 엔딩</b></div>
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
            <div className="eyebrow">지금 이 장면</div>
            <div className="live-phase-row">
              <span className={`phase-pill phase-${loc.phase}`}>
                {loc.phase === "hook" ? "인트로" : loc.phase === "scene" ? `장면 ${activeSceneIndex + 1}` : "엔딩"}
              </span>
              <span className="live-frame">프레임 {String(frame).padStart(3, "0")}</span>
            </div>
            {activeScene ? (
              <>
                <div className="live-scene-id">{activeScene.caption || activeScene.id}</div>
                <div className="live-scene-kind">
                  {SCENE_KIND_LABEL[activeScene.kind] ?? activeScene.kind} · {activeSpan?.durationInFrames}프레임
                </div>
              </>
            ) : (
              <div className="live-scene-id">{loc.phase === "hook" ? "인트로 (훅)" : "엔딩 (CTA)"}</div>
            )}
            <div className="live-divider" />
            <div className="live-kv"><span>나레이션</span><b>{script.narration?.cues?.length ?? (script.narration?.text ? 1 : 0)}개</b></div>
            <div className="live-kv"><span>자막</span><b>{captions.length}개</b></div>
            <div className="live-kv"><span>목소리</span><b>{TTS_LABEL[ttsProvider]}</b></div>
            <div className="live-kv"><span>배경음악</span><b>{script.audio?.bgm ? "켜짐" : "꺼짐"}</b></div>
            <div className="live-kv"><span>렌더러</span><b>{RENDERER_LABEL[rendererValue]}</b></div>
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
              aria-label="프레임 위치"
            />
            <div className="scrubber-meta">
              <span className="mono">{formatSeconds(frame, timeline.fps)}</span>
              <span> / </span>
              <span className="mono">{formatSeconds(timeline.totalFrames, timeline.fps)}</span>
              <span className="sep">·</span>
              <span>프레임 <b className="mono">{frame}</b> / {timeline.totalFrames - 1}</span>
              <span className="sep">·</span>
              <span><b className="mono">{timeline.fps}</b>장/초</span>
              <span className="sep">·</span>
              <span>{playing ? "재생 중" : "일시정지"}</span>
            </div>
          </div>
          <label className="loop-toggle">
            <input type="checkbox" checked={loop} onChange={(event) => setLoop(event.target.checked)} />
            <span>반복 재생</span>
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

      {/* ---------------- RIGHT PANEL: STEP 3 + inspector ---------------- */}
      <aside className="side right-panel">
        <section className="panel step3-panel">
          <div className="panel-head">
            <span>3. 영상 저장 / 로블록스 내보내기</span>
            <span className="panel-tag">렌더러 선택</span>
          </div>

          <div className="renderer-switch" role="radiogroup" aria-label="렌더러 선택">
            <button
              type="button"
              role="radio"
              aria-checked={rendererValue === "three3d"}
              className={`renderer-btn${rendererValue === "three3d" ? " is-active" : ""}`}
              onClick={() => applyRenderer("three3d")}
            >
              <span className="renderer-btn-title">화사한 3D (무료)</span>
              <span className="renderer-btn-sub">파스텔 3D 디오라마 · three.js</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={rendererValue === "roblox-studio"}
              className={`renderer-btn${rendererValue === "roblox-studio" ? " is-active" : ""}`}
              onClick={() => applyRenderer("roblox-studio")}
            >
              <span className="renderer-btn-title">로블록스 스튜디오 내보내기</span>
              <span className="renderer-btn-sub">Luau 스크립트 + MCP 프롬프트</span>
            </button>
          </div>
          {!isTownTemplate ? (
            <span className="hint">
              3D·로블록스는 3D 마을 템플릿용이에요. 위 버튼을 누르면 3D 마을 예시로 바꿔서 바로 보여 줄게요.
            </span>
          ) : (
            <button
              type="button"
              className="ghost-link"
              onClick={() => applyRenderer(rendererValue === "svg" ? "three3d" : "svg")}
            >
              {rendererValue === "svg" ? "화사한 3D로 보기" : "가벼운 2D(SVG)로 보기"}
            </button>
          )}

          {rendererValue === "roblox-studio" ? (
            <div className="export-card">
              <div className="export-card-head">
                <span className="export-card-title">로블록스 스튜디오로 보내기</span>
                <span className="export-stats">
                  장면 {robloxPackage.stats.scenes} · 캐릭터 {robloxPackage.stats.characters}명 · Luau {robloxPackage.stats.lines}줄
                </span>
              </div>
              <div className="export-actions">
                <button
                  type="button"
                  className="export-btn primary"
                  onClick={() => downloadTextFile(robloxPackage.fileName, robloxPackage.luau, "text/x-lua;charset=utf-8")}
                >
                  ⬇ 로블록스 스크립트 다운로드 (.luau)
                </button>
                <button
                  type="button"
                  className={`export-btn${copiedId === "roblox-luau" ? " is-copied" : ""}`}
                  onClick={() => void copyText("roblox-luau", robloxPackage.luau)}
                >
                  {copiedId === "roblox-luau" ? "복사됨 ✓" : "📋 스크립트 복사"}
                </button>
                <button
                  type="button"
                  className={`export-btn${copiedId === "roblox-prompt" ? " is-copied" : ""}`}
                  onClick={() => void copyText("roblox-prompt", robloxPackage.prompt)}
                >
                  {copiedId === "roblox-prompt" ? "복사됨 ✓" : "🤖 Claude Code + Roblox Studio MCP 프롬프트 복사"}
                </button>
              </div>
              <span className="hint">
                Roblox Studio → ServerScriptService에 Script로 붙여넣고 ▶ Play하면 카메라·조명까지 자동으로 움직여요.
                MCP 프롬프트는 Claude Code에 통째로 붙여넣으면 AI가 대신 만들어 줘요.
              </span>
            </div>
          ) : (
            <div className="export-card export-card-quiet">
              <div className="export-card-head">
                <span className="export-card-title">영상 저장 준비 완료</span>
                <span className="export-stats">{rendererValue === "three3d" ? "화사한 3D" : "2D 아이소"} · {timeline.width}×{timeline.height}</span>
              </div>
              <button
                type="button"
                className={`export-btn${copiedId === "render-cmd" ? " is-copied" : ""}`}
                onClick={() => void copyText("render-cmd", `node scripts/render.mjs ${scriptFile}`)}
              >
                {copiedId === "render-cmd" ? "복사됨 ✓" : "📋 MP4 저장 명령 복사"}
              </button>
              <span className="hint">
                아래 '영상 저장 (MP4)' 명령을 터미널에 붙여넣으면 파일이 만들어져요. 로블록스로도 내보내려면 위에서
                '로블록스 스튜디오 내보내기'를 눌러 주세요.
              </span>
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel-head">
            <span>장면 편집</span>
            <span className="panel-tag">
              {loc.phase === "scene" ? `장면 ${activeSceneIndex + 1}` : loc.phase === "hook" ? "인트로" : "엔딩"}
            </span>
          </div>

          <div className="inspector-group">
            <div className="inspector-group-title">인트로 (첫 장면)</div>
            <div className="field">
              <label>훅 문구</label>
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
                <label>강조 단어</label>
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
                <label>작은 부제</label>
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
              {activeScene ? <span className="inspector-kind">{SCENE_KIND_LABEL[activeScene.kind] ?? activeScene.kind}</span> : null}
            </div>
            {activeScene ? (
              <>
                <div className="field-row">
                  <div className="field">
                    <label>장면 이름</label>
                    <input value={activeScene.id} readOnly />
                  </div>
                  <div className="field field-sm">
                    <label>길이 (프레임)</label>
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
                  <label>자막</label>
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
                  <label>나레이션 (읽어 줄 말)</label>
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
                      <label>헤드라인 강조 단어</label>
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
                      <label>화면 가운데 문구 (POV)</label>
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
                      <label>POV 강조 단어</label>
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
                        <label>작은 칩 문구</label>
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
                        <label>분위기</label>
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
                            <option key={mood.value} value={mood.value}>
                              {mood.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="field">
                      <label>댓글 유도 문구</label>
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
                    <label>말풍선 문구</label>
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
                  <label>AI 영상 컷 (선택 · 비워 두면 템플릿으로 렌더)</label>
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
                      placeholder="이 컷에 대한 설명 (AI 영상 생성용)"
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
                      ? "영상 파일이 아직 없으면 템플릿 장면으로 대신 그려요. 유료 컷은 --execute 없이는 돈이 나가지 않아요."
                      : "기본은 템플릿 그대로 그려요. Kling·Runway·Veo를 고르면 유료 AI 컷 자리를 만들 수 있어요."}
                  </span>
                </div>
              </>
            ) : (
              <div className="empty-state">
                {loc.phase === "hook"
                  ? "인트로 구간이에요. 타임라인에서 장면 막대를 누르면 장면별로 고칠 수 있어요."
                  : "엔딩 구간이에요. 타임라인에서 장면 막대를 누르면 장면별로 고칠 수 있어요."}
              </div>
            )}
          </div>

          <div className="inspector-group">
            <div className="inspector-group-title">목소리 (TTS)</div>
            <div className="field-row">
              <div className="field">
                <label>목소리 종류</label>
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
                        (provider === "typecast" || provider === "elevenlabs" || provider === "fish-audio") &&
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
                <label>말하기 속도</label>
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
              <label>{ttsProvider === "fish-audio" ? "레퍼런스 보이스 ID (선택)" : "보이스 ID"}</label>
              <input
                value={script.tts?.voiceId ?? ""}
                placeholder={
                  ttsProvider === "edge-tts"
                    ? "ko-KR-SunHiNeural"
                    : ttsProvider === "fish-audio"
                      ? "FISH_AUDIO_REFERENCE_ID 또는 reference_id"
                      : "보이스 ID"
                }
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
                {ttsProvider === "edge-tts"
                  ? "edge-tts는 무료 CLI예요(API 키 없음). 터미널에 pip install edge-tts 한 번만 하면 돼요."
                  : ttsProvider === "fish-audio"
                    ? "Fish Audio (로블록스 톤)는 유료예요 — FISH_AUDIO_API_KEY와 레퍼런스 ID가 있을 때만 --execute로 호출돼요. s3-pro-free는 $0 테스트, s3-pro는 300자 한국어 릴스 약 $0.013이에요. dry-run은 돈이 안 나가요."
                    : ttsProvider === "none"
                      ? "목소리를 끄고 자막만으로 보여 줘요."
                      : "유료 목소리예요. --execute를 줄 때만 호출되고 API 키가 없으면 바로 멈춰요."}
              </span>
            </div>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <span>터미널 명령 (복사해서 쓰기)</span>
            <span className="panel-tag">한 번에 복사</span>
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
                  onClick={() => void copyText(command.id, command.cmd)}
                >
                  {copiedId === command.id ? "복사됨 ✓" : "복사"}
                </button>
              </div>
            ))}
          </div>
          <span className="hint">
            {generatedMeta
              ? `지금 대본은 아직 파일로 저장되지 않았어요. \`${scriptFile}\`로 저장하거나 AI 명령을 실행하면 이 이름으로 만들어져요. dry-run은 인터넷 호출·과금이 없어요.`
              : "편집한 내용을 터미널에서 실행하려면 먼저 예시 파일에 저장돼 있어야 해요. dry-run은 인터넷 호출·과금이 없어요."}
          </span>
        </section>
      </aside>
    </div>
  );
};
