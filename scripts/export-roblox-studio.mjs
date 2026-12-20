#!/usr/bin/env node
/**
 * reels-studio v4 — ReelScript JSON → Roblox Studio Luau (+ Claude Code MCP prompt)
 *
 *   node scripts/export-roblox-studio.mjs examples/in-this-town-mayor.json
 *   node scripts/export-roblox-studio.mjs examples/in-this-town-mayor.json --out out/test-mayor.roblox.luau
 *   node scripts/export-roblox-studio.mjs examples/in-this-town-mayor.json --prompt-out out/test-mayor.prompt.md
 *   node scripts/export-roblox-studio.mjs examples/in-this-town-mayor.json --check-only
 *
 * Options:
 *   --out=<path>         Luau 출력 경로 (기본: out/<slug>.roblox.luau)
 *   --prompt-out=<path>  Claude Code + Roblox Studio MCP 프롬프트 저장 (기본: 쓰지 않음)
 *   --print-luau         Luau 전체를 표준출력으로 출력
 *   --print-prompt       프롬프트만 표준출력으로 출력
 *   --check-only         파일을 쓰지 않고 구조 검증만 수행
 *
 * Nothing is sent over the network — pure local conversion.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseArgs, prettyPath, REPO_ROOT } from "./lib/script-io.mjs";
import { loadScript } from "./lib/script-io.mjs";
import { exportRobloxPackage } from "../src/core/robloxExporter.ts";

const VALUE_OPTIONS = ["out", "prompt-out"];
const { flags, options, positionals } = parseArgs(process.argv.slice(2), VALUE_OPTIONS);

if (positionals.length === 0 || flags.has("help")) {
  console.log(
    [
      "사용법: node scripts/export-roblox-studio.mjs <script.json> [옵션]",
      "",
      "옵션:",
      "  --out=<path>         Luau 출력 경로 (기본: out/<slug>.roblox.luau)",
      "  --prompt-out=<path>  Claude Code + Roblox Studio MCP 프롬프트 저장",
      "  --print-luau         Luau 전체를 표준출력으로 출력",
      "  --print-prompt       프롬프트만 표준출력으로 출력",
      "  --check-only         파일을 쓰지 않고 구조 검증만 수행",
    ].join("\n"),
  );
  process.exit(positionals.length === 0 ? 1 : 0);
}

let loaded;
try {
  loaded = loadScript(positionals[0]);
} catch (error) {
  console.error(`✗ ${error.message}`);
  process.exit(1);
}

const { script } = loaded;
const pkg = exportRobloxPackage(script);

/** Strip comments/strings and count Luau block openers vs `end`. */
export function checkLuauStructure(code) {
  let stripped = "";
  let index = 0;
  const length = code.length;
  while (index < length) {
    const ch = code[index];
    const next = code[index + 1];
    if (ch === "-" && next === "-") {
      // block comment --[[ ... ]] or line comment
      if (code.startsWith("--[[", index)) {
        const end = code.indexOf("]]", index + 4);
        index = end === -1 ? length : end + 2;
      } else {
        const end = code.indexOf("\n", index);
        index = end === -1 ? length : end + 1;
      }
      stripped += " ";
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      index += 1;
      while (index < length) {
        if (code[index] === "\\") {
          index += 2;
          continue;
        }
        if (code[index] === quote) {
          index += 1;
          break;
        }
        index += 1;
      }
      stripped += ' "" ';
      continue;
    }
    stripped += ch;
    index += 1;
  }

  const tokens = stripped.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? [];
  const openers = new Set(["function", "if", "for", "while", "repeat"]);
  let open = 0;
  let close = 0;
  for (const token of tokens) {
    if (openers.has(token)) open += 1;
    if (token === "end" || token === "until") close += 1;
  }
  // `local function f()` counts once; anonymous `function(...)` also needs an `end`.
  const required = ["--!strict", "makeCharacter", "buildBooth", "buildGround", "addSpeechBubble", "TweenService", "CFrame.lookAt", "SCENE_SPECS", "playReel"];
  const missing = required.filter((keyword) => !code.includes(keyword));
  const sceneComments = (code.match(/-- SCENE \d+:/g) ?? []).length;
  const ok = code.trim().length > 0 && open === close && missing.length === 0 && code.includes("Instance.new(\"Part\")");
  return { ok, open, close, missing, sceneComments, lines: code.split("\n").length, bytes: Buffer.byteLength(code, "utf8") };
}

const check = checkLuauStructure(pkg.luau);
console.log("=== Roblox Studio Luau 내보내기 ===");
console.log(`스크립트 : ${prettyPath(loaded.filePath)} — "${script.title}"`);
console.log(`장면     : ${pkg.stats.scenes}개 · 캐릭터 ${pkg.stats.characters}명 · 파트 ≈ ${pkg.stats.parts}개`);
console.log(`Luau     : ${pkg.stats.lines}줄 · ${(Buffer.byteLength(pkg.luau, "utf8") / 1024).toFixed(1)} KB`);
console.log(`프롬프트 : ${pkg.prompt.split("\n").length}줄 · ${(Buffer.byteLength(pkg.prompt, "utf8") / 1024).toFixed(1)} KB`);
console.log(
  `구조검증 : ${check.ok ? "✓ 통과" : "✗ 실패"} — 블록 열림 ${check.open} / 닫힘 ${check.close} · 장면 주석 ${check.sceneComments}개` +
    (check.missing.length > 0 ? ` · 누락: ${check.missing.join(", ")}` : ""),
);

if (flags.has("check-only")) {
  process.exit(check.ok ? 0 : 1);
}

const outPath = options.out
  ? resolve(process.cwd(), options.out)
  : join(REPO_ROOT, "out", pkg.fileName);
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, pkg.luau, "utf8");
console.log(`✓ Luau 저장: ${prettyPath(outPath)}`);

if (options["prompt-out"]) {
  const promptPath = resolve(process.cwd(), options["prompt-out"]);
  mkdirSync(dirname(promptPath), { recursive: true });
  writeFileSync(promptPath, pkg.prompt, "utf8");
  console.log(`✓ 프롬프트 저장: ${prettyPath(promptPath)}`);
}

if (flags.has("print-luau")) {
  console.log("\n----- LUAU -----\n");
  console.log(pkg.luau);
}
if (flags.has("print-prompt")) {
  console.log("\n----- PROMPT -----\n");
  console.log(pkg.prompt);
}

if (!check.ok) {
  console.error("✗ 생성된 Luau 구조 검증에 실패했습니다.");
  process.exit(1);
}
process.exit(0);
