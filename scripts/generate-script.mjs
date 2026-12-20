#!/usr/bin/env node
/**
 * reels-studio — one-line topic → ReelScript JSON (v3)
 *
 * Usage:
 *   node scripts/generate-script.mjs --template in-this-town --topic "이 마을 이장님이 헬창임"
 *   node scripts/generate-script.mjs --topic "..." --out examples/custom.json
 *   node scripts/generate-script.mjs --topic "..." --provider local --dry-run
 *   node scripts/generate-script.mjs --topic "..." --print-prompt
 *
 * Providers (--provider auto|openai|anthropic|gemini|local):
 *   auto       use whichever key exists (OPENAI_API_KEY → ANTHROPIC_API_KEY → GEMINI_API_KEY), else local draft
 *   openai     needs OPENAI_API_KEY   (model: OPENAI_MODEL or gpt-4.1-mini)
 *   anthropic  needs ANTHROPIC_API_KEY (model: ANTHROPIC_MODEL or claude-sonnet-4-5)
 *   gemini     needs GEMINI_API_KEY   (model: GEMINI_MODEL or gemini-2.5-flash)
 *   local      offline template-aware draft, 0ms, no API key (mode: "local-draft")
 *
 * Keys are read from the shell environment or repo-root .env — never hardcoded,
 * never printed, never written into the generated JSON.
 *
 * --dry-run     no network calls and no file writes; prints provider status + prompt/draft summary.
 * --print-prompt also print the ready-to-paste Claude Code prompt.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { parseArgs, prettyPath, REPO_ROOT } from "./lib/script-io.mjs";
import { validateReelScript } from "../src/core/schema.ts";
import { buildTimeline } from "../src/core/timeline.ts";
import {
  GENERATOR_TEMPLATES,
  buildClaudeCodePrompt,
  buildPrompt,
  generateDraftFromPrompt,
  getGeneratorTemplate,
  isGeneratorTemplateId,
} from "../src/core/promptBuilder.ts";
import {
  ScriptGenerationError,
  generateScript,
  getProviderStatus,
  loadDotEnv,
  resolveProvider,
} from "../src/core/scriptGenerator.ts";

const USAGE = `
reels-studio · generate-script
  한 줄 아이디어를 스키마 검증된 ReelScript JSON으로 만듭니다.

  --topic "<문장>"          필수. 예: "이 마을 이장님이 헬창임"
  --template <id>           ${GENERATOR_TEMPLATES.map((t) => t.id).join(" | ")} (기본 in-this-town)
  --out <file.json>         저장 경로 (예: examples/custom.json). 생략 시 JSON을 stdout으로 출력
  --provider <name>         auto | openai | anthropic | gemini | local (기본 auto)
  --dry-run                 네트워크 호출·파일 쓰기 없이 상태/프롬프트/로컬 초안 요약만 출력
  --print-prompt            Claude Code에 붙여넣을 프롬프트 전체 출력
  --help                    이 도움말

  환경변수(모두 선택): OPENAI_API_KEY, ANTHROPIC_API_KEY, GEMINI_API_KEY,
                        OPENAI_MODEL, ANTHROPIC_MODEL, GEMINI_MODEL
  키가 없으면 0ms 로컬 초안 모드(mode: "local-draft")로 즉시 생성합니다.
`;

function formatSummary(script, prefix = "") {
  const timeline = buildTimeline(script);
  const seconds = (timeline.totalFrames / timeline.fps).toFixed(1);
  return [
    `${prefix}제목    : ${script.title}`,
    `${prefix}slug    : ${script.slug ?? "(none)"}`,
    `${prefix}템플릿  : ${script.template}`,
    `${prefix}장면    : ${timeline.scenes.length}개 (${timeline.scenes.map((s) => s.scene.id).join(" → ")})`,
    `${prefix}길이    : ${timeline.totalFrames}프레임 · ${seconds}s · ${timeline.width}×${timeline.height}@${timeline.fps}`,
  ].join("\n");
}

function printProviders(status) {
  console.log("프로바이더 상태 (값이 아닌 설정 여부만 표시):");
  console.log(`  OPENAI_API_KEY    : ${status.openai ? `설정됨 (${status.models.openai})` : "미설정"}`);
  console.log(`  ANTHROPIC_API_KEY : ${status.anthropic ? `설정됨 (${status.models.anthropic})` : "미설정"}`);
  console.log(`  GEMINI_API_KEY    : ${status.gemini ? `설정됨 (${status.models.gemini})` : "미설정"}`);
}

const { flags, options } = parseArgs(process.argv.slice(2), [
  "template",
  "topic",
  "out",
  "provider",
]);

if (flags.has("help") || flags.has("h")) {
  console.log(USAGE.trim());
  process.exit(0);
}

const topic = typeof options.topic === "string" ? options.topic.trim() : "";
if (!topic) {
  console.error("✗ --topic 이 필요합니다. 예: --topic \"이 마을 이장님이 헬창임\"");
  console.error(USAGE.trim());
  process.exit(1);
}

const templateArg = typeof options.template === "string" ? options.template : "in-this-town";
if (!isGeneratorTemplateId(templateArg)) {
  console.error(
    `✗ 알 수 없는 템플릿입니다: "${templateArg}" (가능: ${GENERATOR_TEMPLATES.map((t) => t.id).join(" | ")})`,
  );
  process.exit(1);
}
const templateInfo = getGeneratorTemplate(templateArg);

const loadedEnv = loadDotEnv(REPO_ROOT);
const status = getProviderStatus();
const dryRun = flags.has("dry-run");
const printPrompt = flags.has("print-prompt");
const providerArg = typeof options.provider === "string" ? options.provider : "auto";

let resolvedProvider;
try {
  resolvedProvider = resolveProvider(providerArg, status);
} catch (error) {
  if (error instanceof ScriptGenerationError) {
    console.error(`✗ ${error.message}`);
    process.exit(1);
  }
  throw error;
}

if (dryRun) {
  console.log("reels-studio · generate-script (dry-run — 네트워크 호출·파일 쓰기 없음)");
  console.log(`템플릿   : ${templateArg} (${templateInfo.label})`);
  console.log(`주제     : "${topic}"`);
  if (loadedEnv.length > 0) console.log(`.env 로드: ${loadedEnv.join(", ")}`);
  printProviders(status);
  console.log(
    `요청 모드: ${providerArg} → ${resolvedProvider}${resolvedProvider === "local" ? " (로컬 초안 모드, API 호출 없음)" : " (실제 실행 시 LLM 호출)"}`,
  );

  const prompt = buildPrompt(topic, templateArg);
  console.log(`프롬프트 : system ${prompt.system.length}자 / user ${prompt.user.length}자`);

  if (resolvedProvider === "local") {
    const draft = generateDraftFromPrompt(topic, templateArg);
    const validation = validateReelScript(draft);
    if (!validation.ok) {
      console.error("✗ 로컬 초안이 스키마 검증을 통과하지 못했습니다:");
      for (const item of validation.errors) console.error(`   - ${item}`);
      process.exit(1);
    }
    console.log("\n[로컬 초안 미리보기]");
    console.log(formatSummary(validation.value));
    console.log(`검증     : 스키마 통과 (경고 ${validation.warnings.length})`);
  } else {
    console.log("\n[dry-run] LLM 호출은 --dry-run 이 아니면 실행됩니다. JSON 초안은 --provider local 로 즉시 확인할 수 있어요.");
  }
  if (printPrompt) {
    console.log("\n----- Claude Code 프롬프트 -----\n");
    console.log(buildClaudeCodePrompt(topic, templateArg));
  }
  process.exit(0);
}

try {
  const result = await generateScript({ topic, template: templateArg, provider: providerArg });
  const validation = validateReelScript(result.script);
  if (!validation.ok) {
    throw new ScriptGenerationError("생성된 스크립트가 검증을 통과하지 못했습니다.", 500, "invalid", validation.errors);
  }

  if (options.out) {
    const outPath = resolve(process.cwd(), options.out);
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, `${JSON.stringify(result.script, null, 2)}\n`, "utf8");
    const modeLabel =
      result.mode === "ai"
        ? `AI 생성 (${result.provider} · ${result.model})`
        : `로컬 초안 (${result.model})`;
    console.log(`✓ 생성 완료 — ${modeLabel}`);
    console.log(formatSummary(result.script));
    console.log(`검증     : 스키마 통과 (경고 ${result.warnings.length})`);
    console.log(`저장     : ${prettyPath(outPath)}`);
    console.log(`다음     : node scripts/validate-script.mjs ${options.out}`);
    if (result.note) console.log(`참고     : ${result.note}`);
    if (printPrompt) {
      console.log("\n----- Claude Code 프롬프트 -----\n");
      console.log(result.claudePrompt);
    }
  } else {
    // Pipe-friendly: JSON on stdout, summary on stderr.
    const modeLabel =
      result.mode === "ai"
        ? `AI 생성 (${result.provider} · ${result.model})`
        : `로컬 초안 (${result.model})`;
    console.error(`✓ 생성 완료 — ${modeLabel}`);
    console.error(formatSummary(result.script));
    console.error(`검증     : 스키마 통과 (경고 ${result.warnings.length})`);
    if (result.note) console.error(`참고     : ${result.note}`);
    if (printPrompt) {
      console.error("\n----- Claude Code 프롬프트 -----\n");
      console.error(result.claudePrompt);
    }
    process.stdout.write(`${JSON.stringify(result.script, null, 2)}\n`);
  }
} catch (error) {
  if (error instanceof ScriptGenerationError) {
    console.error(`✗ ${error.message}`);
    for (const item of error.errors.slice(0, 10)) console.error(`   - ${item}`);
    if (error.code === "missing_key" || error.code === "provider_error") {
      console.error("\n키 없이도 생성하려면: --provider local");
    }
    process.exit(1);
  }
  throw error;
}
