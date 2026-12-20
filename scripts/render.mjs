#!/usr/bin/env node
/**
 * Convenience wrapper around the Remotion CLI.
 *
 *   node scripts/render.mjs examples/in-this-town-mayor.json
 *   node scripts/render.mjs examples/ai-news-sample.json --still
 *   node scripts/render.mjs examples/ai-news-sample.json --still --frame=120 --out=out/ai-news.png
 *   node scripts/render.mjs examples/in-this-town-mayor.json --safe-zones
 *
 * Picks the composition id from the script's `template` field, writes a
 * temporary input-props file ({ script, showSafeZones }) into out/, runs
 * `remotion render` / `remotion still`, and removes the temp file.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { COMPOSITION_IDS } from "../src/templates/ids.ts";
import { loadScript, parseArgs, prettyPath, REPO_ROOT, slugFor } from "./lib/script-io.mjs";

const { flags, options, positionals } = parseArgs(process.argv.slice(2), ["frame", "out"]);

if (positionals.length === 0 || flags.has("help")) {
  console.log(
    [
      "사용법: node scripts/render.mjs <script.json> [옵션]",
      "",
      "옵션:",
      "  --still            MP4 대신 정지 프레임 PNG 렌더",
      "  --frame=<n>        --still 기본 프레임 (기본: 첫 장면 중간)",
      "  --out=<path>       출력 경로 (기본: out/<slug>.mp4 | out/<slug>.png)",
      "  --safe-zones       인스타그램 UI 세이프존 가이드 오버레이 포함",
      "",
      `등록된 템플릿: ${Object.keys(COMPOSITION_IDS).join(", ")}`,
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

const { script, timeline } = loaded;
const compositionId = COMPOSITION_IDS[script.template];
if (!compositionId) {
  console.error(
    `✗ 등록되지 않은 템플릿 "${script.template}" — src/templates/ids.ts 에 추가하세요. ` +
      `(등록됨: ${Object.keys(COMPOSITION_IDS).join(", ")})`,
  );
  process.exit(1);
}

const slug = slugFor(script, script.template);
const isStill = flags.has("still");
const outDir = join(REPO_ROOT, "out");
mkdirSync(outDir, { recursive: true });

let outPath;
if (options.out) {
  outPath = resolve(process.cwd(), options.out);
  mkdirSync(dirname(outPath), { recursive: true });
} else {
  outPath = join(outDir, `${slug}.${isStill ? "png" : "mp4"}`);
}

const defaultFrame =
  timeline.scenes.length > 0
    ? timeline.scenes[0].startFrame + Math.round(timeline.scenes[0].durationInFrames * 0.5)
    : Math.round(timeline.totalFrames * 0.3);
const frame = options.frame !== undefined ? Number.parseInt(options.frame, 10) : defaultFrame;
if (isStill && (!Number.isFinite(frame) || frame < 0)) {
  console.error("✗ --frame 은 0 이상의 정수여야 합니다.");
  process.exit(1);
}

const propsFile = join(outDir, `.props-${process.pid}.json`);
writeFileSync(
  propsFile,
  JSON.stringify({
    script,
    showSafeZones: flags.has("safe-zones"),
  }),
);

const npx = process.platform === "win32" ? "npx.cmd" : "npx";
const remotionArgs = isStill
  ? [
      "remotion",
      "still",
      "src/index.ts",
      compositionId,
      outPath,
      `--frame=${frame}`,
      `--props=${propsFile}`,
    ]
  : ["remotion", "render", "src/index.ts", compositionId, outPath, `--props=${propsFile}`];

console.log(
  `▶ ${compositionId} ← ${prettyPath(loaded.filePath)} (${timeline.totalFrames}프레임, ${(timeline.totalFrames / timeline.fps).toFixed(1)}s)`,
);
console.log(`  출력: ${prettyPath(outPath)}${isStill ? ` (frame ${frame})` : ""}`);

let status = 1;
try {
  const result = spawnSync(npx, remotionArgs, { cwd: REPO_ROOT, stdio: "inherit" });
  if (result.error) {
    console.error(`✗ Remotion 실행 실패: ${result.error.message}`);
  }
  status = result.status ?? 1;
} finally {
  try {
    rmSync(propsFile, { force: true });
  } catch {
    // ignore cleanup errors
  }
}
process.exit(status);
