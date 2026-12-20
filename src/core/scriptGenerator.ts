/**
 * reels-studio — server-side AI script generator (v3)
 *
 * SERVER-ONLY (Node): reads API keys from process.env / repo-root .env,
 * calls the configured LLM, validates the output with validateReelScript
 * (with one repair retry), and falls back to the instant local draft when
 * no key is configured.
 *
 * NEVER import this file from browser code. Keys never leave this module.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { validateReelScript } from "./schema.ts";
import type { ReelScript } from "./schema.ts";
import {
  buildClaudeCodePrompt,
  buildPrompt,
  generateDraftFromPrompt,
  normalizeTemplateId,
} from "./promptBuilder.ts";
import type { GeneratorTemplateId } from "./promptBuilder.ts";

export type CloudProviderId = "openai" | "anthropic" | "gemini";
export type ProviderId = CloudProviderId | "local";
export type RequestedProvider = "auto" | ProviderId;

export interface ProviderStatus {
  openai: boolean;
  anthropic: boolean;
  gemini: boolean;
  /** First configured cloud provider in priority order, or "local". */
  active: CloudProviderId | "local";
  labels: Record<ProviderId, string>;
  models: Record<CloudProviderId, string>;
  activeLabel: string;
}

export interface GenerateScriptInput {
  topic: string;
  template?: string;
  provider?: RequestedProvider | string;
}

export interface GenerateScriptResult {
  ok: true;
  mode: "ai" | "local-draft";
  provider: ProviderId;
  model: string;
  script: ReelScript;
  warnings: string[];
  prompt: { system: string; user: string };
  claudePrompt: string;
  note?: string;
}

export class ScriptGenerationError extends Error {
  status: number;
  code: string;
  errors: string[];

  constructor(message: string, status = 500, code = "generation_error", errors: string[] = []) {
    super(message);
    this.name = "ScriptGenerationError";
    this.status = status;
    this.code = code;
    this.errors = errors;
  }
}

/* ------------------------------------------------------------------ */
/* .env loading (no dependency, never overrides existing env vars)     */
/* ------------------------------------------------------------------ */

/**
 * Load `<repoRoot>/.env` into process.env without overriding variables that
 * are already set in the shell. Returns the list of key NAMES loaded (never values).
 */
export function loadDotEnv(repoRoot: string): string[] {
  const file = join(repoRoot, ".env");
  if (!existsSync(file)) return [];
  const loaded: string[] = [];
  let content = "";
  try {
    content = readFileSync(file, "utf8");
  } catch {
    return [];
  }
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    const key = match[1];
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    } else {
      value = value.replace(/\s+#.*$/, "").trim();
    }
    if (value.length > 0 && process.env[key] === undefined) {
      process.env[key] = value;
      loaded.push(key);
    }
  }
  return loaded;
}

/* ------------------------------------------------------------------ */
/* Provider status                                                     */
/* ------------------------------------------------------------------ */

function hasEnv(name: string): boolean {
  const value = process.env[name];
  return typeof value === "string" && value.trim().length > 0;
}

function envOr(name: string, fallback: string): string {
  const value = process.env[name];
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : fallback;
}

export const PROVIDER_LABELS: Record<ProviderId, string> = {
  openai: "OpenAI 연결됨",
  anthropic: "Claude API 연결됨",
  gemini: "Gemini 연결됨",
  local: "키 없음 → 로컬 초안 모드",
};

export function getProviderStatus(): ProviderStatus {
  const openai = hasEnv("OPENAI_API_KEY");
  const anthropic = hasEnv("ANTHROPIC_API_KEY");
  const gemini = hasEnv("GEMINI_API_KEY");
  const active: CloudProviderId | "local" = openai
    ? "openai"
    : anthropic
      ? "anthropic"
      : gemini
        ? "gemini"
        : "local";
  return {
    openai,
    anthropic,
    gemini,
    active,
    labels: { ...PROVIDER_LABELS },
    models: {
      openai: envOr("OPENAI_MODEL", "gpt-4.1-mini"),
      anthropic: envOr("ANTHROPIC_MODEL", "claude-sonnet-4-5"),
      gemini: envOr("GEMINI_MODEL", "gemini-2.5-flash"),
    },
    activeLabel: PROVIDER_LABELS[active],
  };
}

const KEY_ENV: Record<CloudProviderId, string> = {
  openai: "OPENAI_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
  gemini: "GEMINI_API_KEY",
};

function isCloudProvider(value: unknown): value is CloudProviderId {
  return value === "openai" || value === "anthropic" || value === "gemini";
}

export function resolveProvider(
  requested: string | undefined,
  status: ProviderStatus = getProviderStatus(),
): ProviderId {
  const normalized = (requested ?? "auto").trim().toLowerCase();
  if (normalized === "" || normalized === "auto") return status.active;
  if (normalized === "local") return "local";
  if (isCloudProvider(normalized)) {
    if (!status[normalized]) {
      throw new ScriptGenerationError(
        `${normalized} 프로바이더를 쓰려면 ${KEY_ENV[normalized]} 환경변수(또는 .env)가 필요합니다.`,
        400,
        "missing_key",
      );
    }
    return normalized;
  }
  throw new ScriptGenerationError(
    `알 수 없는 프로바이더입니다: "${requested}" (auto | openai | anthropic | gemini | local)`,
    400,
    "unknown_provider",
  );
}

/* ------------------------------------------------------------------ */
/* Provider HTTP calls                                                 */
/* ------------------------------------------------------------------ */

interface CallOptions {
  apiKey: string;
  model: string;
  system: string;
  user: string;
}

async function readErrorMessage(response: Response): Promise<string> {
  let body = "";
  try {
    body = await response.text();
  } catch {
    return response.statusText || "unknown error";
  }
  try {
    const parsed = JSON.parse(body) as Record<string, unknown>;
    const error = parsed.error;
    if (error && typeof error === "object" && "message" in error) {
      return String((error as { message?: unknown }).message ?? "").slice(0, 300);
    }
    if (typeof error === "string") return error.slice(0, 300);
  } catch {
    /* not JSON */
  }
  return body.replace(/\s+/g, " ").trim().slice(0, 300) || response.statusText || "unknown error";
}

async function postJson(url: string, headers: Record<string, string>, body: unknown, label: string): Promise<unknown> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 90_000);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!response.ok) {
      const message = await readErrorMessage(response);
      throw new ScriptGenerationError(`${label} API 오류 (${response.status}): ${message}`, 502, "provider_error");
    }
    return (await response.json()) as unknown;
  } catch (error) {
    if (error instanceof ScriptGenerationError) throw error;
    const reason = error instanceof Error ? error.message : String(error);
    throw new ScriptGenerationError(
      `${label} API 호출에 실패했습니다: ${reason.includes("abort") ? "시간 초과(90초)" : reason}`,
      502,
      "provider_unreachable",
    );
  } finally {
    clearTimeout(timeout);
  }
}

async function callProvider(provider: CloudProviderId, options: CallOptions): Promise<string> {
  const { apiKey, model, system, user } = options;

  if (provider === "openai") {
    const data = await postJson(
      "https://api.openai.com/v1/chat/completions",
      { authorization: `Bearer ${apiKey}` },
      {
        model,
        temperature: 0.9,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      },
      "OpenAI",
    );
    const record = data as { choices?: Array<{ message?: { content?: unknown } }> };
    const content = record.choices?.[0]?.message?.content;
    if (typeof content === "string" && content.trim()) return content;
    if (Array.isArray(content)) {
      const joined = content
        .map((part) => (part && typeof part === "object" && "text" in part ? String((part as { text?: unknown }).text ?? "") : ""))
        .join("");
      if (joined.trim()) return joined;
    }
    throw new ScriptGenerationError("OpenAI 응답에 텍스트가 없습니다.", 502, "empty_response");
  }

  if (provider === "anthropic") {
    const data = await postJson(
      "https://api.anthropic.com/v1/messages",
      { "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      {
        model,
        max_tokens: 4096,
        temperature: 0.9,
        system,
        messages: [{ role: "user", content: user }],
      },
      "Anthropic",
    );
    const record = data as { content?: Array<{ type?: string; text?: string }> };
    const text = (record.content ?? [])
      .filter((block) => block && block.type === "text" && typeof block.text === "string")
      .map((block) => block.text ?? "")
      .join("");
    if (text.trim()) return text;
    throw new ScriptGenerationError("Anthropic 응답에 텍스트가 없습니다.", 502, "empty_response");
  }

  // gemini
  const data = await postJson(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    { "x-goog-api-key": apiKey },
    {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: {
        temperature: 0.9,
        maxOutputTokens: 4096,
        responseMimeType: "application/json",
      },
    },
    "Gemini",
  );
  const record = data as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const parts = record.candidates?.[0]?.content?.parts ?? [];
  const text = parts.map((part) => (typeof part?.text === "string" ? part.text : "")).join("");
  if (text.trim()) return text;
  throw new ScriptGenerationError("Gemini 응답에 텍스트가 없습니다.", 502, "empty_response");
}

/* ------------------------------------------------------------------ */
/* Response parsing + normalization + validation                       */
/* ------------------------------------------------------------------ */

export function parseScriptJson(raw: string): unknown {
  const cleaned = raw.replace(/^\uFEFF/, "").trim();
  const candidates: string[] = [];
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(cleaned);
  if (fenced && fenced[1]) candidates.push(fenced[1].trim());
  candidates.push(cleaned);
  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(cleaned.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate) as unknown;
    } catch {
      /* try next */
    }
  }
  throw new ScriptGenerationError(
    `AI 응답을 JSON으로 파싱하지 못했습니다. 응답 앞부분: ${cleaned.replace(/\s+/g, " ").slice(0, 120)}`,
    502,
    "non_json",
  );
}

function slugifyAscii(value: string, fallback: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return slug.length > 0 ? slug : fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Lightly coerce common LLM slips so the validator only has to catch real errors. */
export function normalizeGeneratedScript(
  parsed: unknown,
  templateId: GeneratorTemplateId,
  topic: string,
): unknown {
  let root: unknown = parsed;
  if (isRecord(root) && !("version" in root) && isRecord(root.script)) {
    root = root.script;
  }
  if (!isRecord(root)) return root;

  const draft: Record<string, unknown> = { ...root };
  if (draft.version === undefined) draft.version = 1;
  draft.template = templateId;
  if (typeof draft.title !== "string" || draft.title.trim() === "") {
    draft.title = topic.slice(0, 40);
  }

  const existingSlug = typeof draft.slug === "string" ? draft.slug : "";
  const hasAscii = /[a-z0-9]/i.test(existingSlug);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(existingSlug)) {
    draft.slug = slugifyAscii(existingSlug, `${templateId}-${hasAscii ? "generated" : "ai"}`);
    if (draft.slug === `${templateId}-ai` && hasAscii) draft.slug = `${templateId}-generated`;
  }

  if (!isRecord(draft.aspect)) {
    draft.aspect = { width: 1080, height: 1920, fps: 30 };
  } else {
    const aspect = draft.aspect;
    const width = aspect.width;
    const height = aspect.height;
    const fps = aspect.fps;
    draft.aspect = {
      width: typeof width === "number" && Number.isInteger(width) && width > 0 ? width : 1080,
      height: typeof height === "number" && Number.isInteger(height) && height > 0 ? height : 1920,
      fps: typeof fps === "number" && Number.isInteger(fps) && fps > 0 ? fps : 30,
    };
  }

  return draft;
}

/* ------------------------------------------------------------------ */
/* Public entry point                                                  */
/* ------------------------------------------------------------------ */

export async function generateScript(input: GenerateScriptInput): Promise<GenerateScriptResult> {
  const templateId = normalizeTemplateId(input.template);
  const topic = (input.topic ?? "").replace(/\s+/g, " ").trim();
  if (topic.length === 0) {
    throw new ScriptGenerationError("주제(topic)를 한 줄 이상 입력해 주세요.", 400, "empty_topic");
  }
  if (topic.length > 400) {
    throw new ScriptGenerationError("주제는 400자 이하로 입력해 주세요.", 400, "topic_too_long");
  }

  const prompt = buildPrompt(topic, templateId);
  const claudePrompt = buildClaudeCodePrompt(topic, templateId);
  const status = getProviderStatus();
  const provider = resolveProvider(input.provider, status);

  if (provider === "local") {
    const draft = generateDraftFromPrompt(topic, templateId);
    const validation = validateReelScript(draft);
    if (!validation.ok || !validation.value) {
      throw new ScriptGenerationError(
        "로컬 초안이 스키마 검증을 통과하지 못했습니다.",
        500,
        "local_invalid",
        validation.errors,
      );
    }
    return {
      ok: true,
      mode: "local-draft",
      provider: "local",
      model: "local-draft-engine",
      script: validation.value,
      warnings: validation.warnings,
      prompt: { system: prompt.system, user: prompt.user },
      claudePrompt,
      note: "API 키가 없어 0ms 로컬 초안으로 생성했습니다. '클로드 프롬프트 복사'로 Claude Code에서 진짜 AI 대본을 받을 수 있어요.",
    };
  }

  const apiKey = process.env[KEY_ENV[provider]] ?? "";
  const model = status.models[provider];

  let raw = await callProvider(provider, { apiKey, model, system: prompt.system, user: prompt.user });
  let parsed = parseScriptJson(raw);
  let validation = validateReelScript(normalizeGeneratedScript(parsed, templateId, topic));

  if (!validation.ok) {
    const repairUser = `${prompt.user}\n\n[이전 출력이 reels-studio 스키마 검증을 통과하지 못했습니다]\n아래 오류를 모두 고쳐서, JSON 객체 하나만 다시 출력하세요 (코드펜스·설명 금지):\n${validation.errors
      .slice(0, 12)
      .map((item) => `- ${item}`)
      .join("\n")}`;
    raw = await callProvider(provider, { apiKey, model, system: prompt.system, user: repairUser });
    parsed = parseScriptJson(raw);
    validation = validateReelScript(normalizeGeneratedScript(parsed, templateId, topic));
  }

  if (!validation.ok || !validation.value) {
    throw new ScriptGenerationError(
      `AI가 생성한 스크립트가 스키마 검증을 통과하지 못했습니다 (재시도 1회 후 실패): ${validation.errors.slice(0, 3).join(" / ")}`,
      502,
      "invalid_ai_output",
      validation.errors,
    );
  }

  return {
    ok: true,
    mode: "ai",
    provider,
    model,
    script: validation.value,
    warnings: validation.warnings,
    prompt: { system: prompt.system, user: prompt.user },
    claudePrompt,
  };
}
