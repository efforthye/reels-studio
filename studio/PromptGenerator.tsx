import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { validateReelScript } from "../src/core/schema";
import type { ReelScript } from "../src/core/schema";
import { buildTimeline } from "../src/core/timeline";
import {
  GENERATOR_TEMPLATES,
  buildClaudeCodePrompt,
  generateDraftFromPrompt,
  getGeneratorTemplate,
  type GeneratorTemplateId,
} from "../src/core/promptBuilder";

export interface GeneratedReelMeta {
  mode: "ai" | "local-draft";
  provider: string;
  model: string;
  modeLabel: string;
  topic: string;
  /** Suggested repo-relative path for the CLI command section. */
  file: string;
  note?: string;
}

interface ProviderFlags {
  openai: boolean;
  anthropic: boolean;
  gemini: boolean;
}

interface ProvidersResponse {
  ok?: boolean;
  providers?: Partial<ProviderFlags>;
  active?: string;
  activeLabel?: string;
  models?: Record<string, string>;
}

interface PromptGeneratorProps {
  onGenerated: (script: ReelScript, meta: GeneratedReelMeta) => void;
}

interface GenerationResult {
  kind: "ai" | "local-draft";
  label: string;
  detail: string;
  note?: string;
}

const PROVIDER_DISPLAY: Record<string, string> = {
  openai: "OpenAI",
  anthropic: "Claude",
  gemini: "Gemini",
  local: "로컬",
};

function providerDisplayName(provider: string, model?: string): string {
  const base = PROVIDER_DISPLAY[provider] ?? provider;
  return model ? `${base} (${model})` : base;
}

function describeScript(script: ReelScript): string {
  const timeline = buildTimeline(script);
  const seconds = (timeline.totalFrames / timeline.fps).toFixed(1);
  return `${timeline.scenes.length}장면 · ${timeline.totalFrames}F · ${seconds}s`;
}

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

export const PromptGenerator: React.FC<PromptGeneratorProps> = ({ onGenerated }) => {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [topic, setTopic] = useState("");
  const [templateId, setTemplateId] = useState<GeneratorTemplateId>("in-this-town");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<GenerationResult | null>(null);
  const [copied, setCopied] = useState(false);

  /** null = checking, false = API server unreachable (offline local draft). */
  const [apiAvailable, setApiAvailable] = useState<boolean | null>(null);
  const [providers, setProviders] = useState<ProviderFlags | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/providers", { headers: { accept: "application/json" } })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<ProvidersResponse>;
      })
      .then((data) => {
        if (cancelled) return;
        setProviders({
          openai: Boolean(data.providers?.openai),
          anthropic: Boolean(data.providers?.anthropic),
          gemini: Boolean(data.providers?.gemini),
        });
        setApiAvailable(true);
      })
      .catch(() => {
        if (cancelled) return;
        setProviders({ openai: false, anthropic: false, gemini: false });
        setApiAvailable(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const configuredList = useMemo(() => {
    if (!providers) return [] as string[];
    const list: string[] = [];
    if (providers.openai) list.push("OpenAI");
    if (providers.anthropic) list.push("Claude API");
    if (providers.gemini) list.push("Gemini");
    return list;
  }, [providers]);

  const badgeText = useMemo(() => {
    if (apiAvailable === false) return "로컬 초안 모드 (오프라인)";
    if (!providers) return "상태 확인 중…";
    if (providers.openai) return "OpenAI 연결됨";
    if (providers.anthropic) return "Claude API 연결됨";
    if (providers.gemini) return "Gemini 연결됨";
    return "키 없음 → 로컬 초안 모드";
  }, [apiAvailable, providers]);

  const badgeTone = apiAvailable === true && configuredList.length > 0 ? "is-ai" : "is-local";
  const badgeTitle =
    configuredList.length > 0
      ? `${configuredList.join(" · ")} API 키가 서버에 설정되어 있어요. /api/generate-script 로 실제 AI 대본을 생성합니다.`
      : "API 키가 없어 0ms 로컬 초안으로 생성합니다. '클로드 프롬프트 복사'로 Claude Code 구독을 쓸 수도 있어요.";

  const claudePrompt = useMemo(() => {
    const clean = topic.replace(/\s+/g, " ").trim();
    return buildClaudeCodePrompt(clean || getGeneratorTemplate(templateId).exampleTopic, templateId);
  }, [topic, templateId]);

  const handleGenerate = useCallback(async () => {
    const clean = topic.replace(/\s+/g, " ").trim();
    if (!clean) {
      setError("주제를 한 줄 입력해 주세요. 예: 이 마을 이장님이 헬창임");
      inputRef.current?.focus();
      return;
    }
    if (loading) return;

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      if (apiAvailable !== false) {
        let response: Response | null = null;
        try {
          response = await fetch("/api/generate-script", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ topic: clean, template: templateId }),
          });
        } catch {
          response = null;
        }

        if (response) {
          const data = (await response.json().catch(() => null)) as
            | {
                ok?: boolean;
                mode?: string;
                provider?: string;
                model?: string;
                script?: unknown;
                note?: string;
                error?: string;
              }
            | null;
          if (response.ok && data && data.ok && data.script) {
            const validation = validateReelScript(data.script);
            if (!validation.ok || !validation.value) {
              setError(`생성된 스크립트가 검증을 통과하지 못했어요: ${validation.errors[0] ?? "알 수 없는 오류"}`);
              return;
            }
            const mode: "ai" | "local-draft" = data.mode === "ai" ? "ai" : "local-draft";
            const provider = typeof data.provider === "string" ? data.provider : "local";
            const model = typeof data.model === "string" ? data.model : undefined;
            const modeLabel =
              mode === "ai"
                ? `${providerDisplayName(provider, model)} AI 생성`
                : "로컬 초안 모드";
            const script = validation.value;
            if (script.template === "in-this-town" && !script.renderer) script.renderer = "three3d";
            const meta: GeneratedReelMeta = {
              mode,
              provider,
              model: model ?? "",
              modeLabel,
              topic: clean,
              file: `out/${script.slug ?? "generated"}.json`,
              note: typeof data.note === "string" ? data.note : undefined,
            };
            setResult({
              kind: mode,
              label: mode === "ai" ? `${modeLabel} 완료` : "로컬 초안 모드 완료",
              detail: describeScript(script),
              note: meta.note,
            });
            onGenerated(script, meta);
            return;
          }
          const message =
            data && typeof data.error === "string"
              ? data.error
              : `생성 요청에 실패했습니다 (HTTP ${response.status}).`;
          setError(message);
          return;
        }
      }

      // API server unreachable → instant client-side local draft (still schema-valid).
      const draft = generateDraftFromPrompt(clean, templateId);
      const validation = validateReelScript(draft);
      if (!validation.ok || !validation.value) {
        setError(`로컬 초안 검증 실패: ${validation.errors[0] ?? "알 수 없는 오류"}`);
        return;
      }
      const script = validation.value;
      if (script.template === "in-this-town" && !script.renderer) script.renderer = "three3d";
      const meta: GeneratedReelMeta = {
        mode: "local-draft",
        provider: "local",
        model: "local-draft-engine",
        modeLabel: "로컬 초안 모드 (오프라인)",
        topic: clean,
        file: `out/${script.slug ?? "generated"}.json`,
        note: "스튜디오 API 서버에 연결되지 않아 브라우저에서 0ms 로컬 초안을 만들었어요.",
      };
      setResult({
        kind: "local-draft",
        label: "로컬 초안 모드 완료 (오프라인)",
        detail: describeScript(script),
        note: meta.note,
      });
      onGenerated(script, meta);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setLoading(false);
    }
  }, [topic, templateId, loading, apiAvailable, onGenerated]);

  const handleCopyClaude = useCallback(async () => {
    await copyToClipboard(claudePrompt);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }, [claudePrompt]);

  const applyExample = (item: (typeof GENERATOR_TEMPLATES)[number]) => {
    setTemplateId(item.id);
    setTopic(item.exampleTopic);
    setError(null);
  };

  return (
    <section className="panel prompt-panel">
      <div className="panel-head">
        <span className="prompt-title">1. 아이디어 입력</span>
        <span className={`gen-mode-badge ${badgeTone}`} title={badgeTitle}>
          {badgeText}
        </span>
      </div>

      <div className="gen-field">
        <label htmlFor="ai-topic-input">한 줄 아이디어</label>
        <textarea
          id="ai-topic-input"
          ref={inputRef}
          className="gen-topic"
          rows={2}
          placeholder="예: 이 마을 이장님이 헬창임 / GPT-6.3 Astra 가려진 글씨 팩트체크"
          value={topic}
          onChange={(event) => setTopic(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void handleGenerate();
            }
          }}
          aria-label="릴스 주제 입력"
          spellCheck={false}
        />
      </div>

      <div className="gen-pills" role="tablist" aria-label="템플릿 선택">
        {GENERATOR_TEMPLATES.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={templateId === item.id}
            className={`gen-pill${templateId === item.id ? " is-active" : ""}`}
            onClick={() => setTemplateId(item.id)}
            title={item.description}
          >
            {item.pillLabel}
          </button>
        ))}
      </div>

      <div className="gen-examples" aria-label="예시 주제">
        {GENERATOR_TEMPLATES.map((item) => (
          <button
            key={item.id}
            type="button"
            className="gen-example"
            onClick={() => applyExample(item)}
            title={`예시로 채우기: ${item.exampleTopic}`}
          >
            {item.exampleTopic}
          </button>
        ))}
      </div>

      <div className="gen-actions">
        <button
          type="button"
          className="gen-primary"
          onClick={() => void handleGenerate()}
          disabled={loading || topic.trim().length === 0}
        >
          {loading ? (
            <>
              <span className="gen-spinner" aria-hidden="true" />
              생성 중…
            </>
          ) : (
            "✦ 2. 생성해서 보기"
          )}
        </button>
        <button
          type="button"
          className={`gen-secondary${copied ? " is-copied" : ""}`}
          onClick={() => void handleCopyClaude()}
          title="Claude Code 구독자는 터미널에 그대로 붙여넣어 추가 API 비용 없이 대본을 받을 수 있어요"
        >
          {copied ? "복사됨 ✓" : "클로드 프롬프트 복사"}
        </button>
      </div>

      {error ? (
        <div className="gen-error" role="alert">
          ✗ {error}
        </div>
      ) : null}

      {result ? (
        <div className={`gen-result ${result.kind === "ai" ? "is-ai" : "is-local"}`}>
          <div className="gen-result-head">✓ {result.label}</div>
          <div className="gen-result-detail">
            {result.detail} · JSON·플레이어·타임라인에 바로 반영
          </div>
          {result.kind === "local-draft" ? (
            <div className="gen-result-note">
              {result.note ??
                "API 키가 없어 규칙 기반 초안을 만들었어요. '클로드 프롬프트 복사'로 Claude Code에서 진짜 AI 대본을 받을 수 있어요."}
            </div>
          ) : null}
        </div>
      ) : null}

      <span className="hint">
        한 줄만 적고 Enter를 눌러도 돼요. 예시를 누르면 입력창이 채워져요. 검증을 통과한 대본만 미리보기에 적용돼요.
      </span>
    </section>
  );
};
