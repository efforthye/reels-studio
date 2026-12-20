#!/usr/bin/env node
/**
 * Validates ReelScript JSON files against src/core/schema.ts.
 *
 *   node scripts/validate-script.mjs                 # everything under examples/
 *   node scripts/validate-script.mjs examples/x.json # specific files
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { validateReelScript } from "../src/core/schema.ts";
import { buildTimeline } from "../src/core/timeline.ts";
import { prettyPath, REPO_ROOT } from "./lib/script-io.mjs";

const args = process.argv.slice(2);
const targets = args.length > 0 ? args : [join(REPO_ROOT, "examples")];

const files = [];
for (const target of targets) {
  const absolute = resolve(process.cwd(), target);
  if (!existsSync(absolute)) {
    console.error(`✗ 경로를 찾을 수 없습니다: ${target}`);
    process.exitCode = 1;
    continue;
  }
  if (statSync(absolute).isDirectory()) {
    for (const name of readdirSync(absolute).filter((item) => extname(item) === ".json").sort()) {
      files.push(join(absolute, name));
    }
  } else {
    files.push(absolute);
  }
}

if (files.length === 0) {
  console.error("검증할 JSON 스크립트가 없습니다.");
  process.exitCode = 1;
} else {
  let failed = 0;
  for (const file of files) {
    const display = prettyPath(file);
    let json;
    try {
      json = JSON.parse(readFileSync(file, "utf8"));
    } catch (error) {
      console.error(`✗ ${display} — JSON 파싱 실패: ${error.message}`);
      failed += 1;
      continue;
    }

    const result = validateReelScript(json);
    if (!result.ok) {
      console.error(`✗ ${display}`);
      for (const item of result.errors) console.error(`   - ${item}`);
      failed += 1;
      continue;
    }

    for (const warning of result.warnings) {
      console.warn(`   ! ${display}: ${warning}`);
    }

    const timeline = buildTimeline(result.value);
    const seconds = (timeline.totalFrames / timeline.fps).toFixed(1);
    const sceneSummary = timeline.scenes
      .map((span) => span.scene.id)
      .join(" → ");
    console.log(
      `✓ ${display} — "${result.value.title}" [${result.value.template}] ` +
        `${timeline.scenes.length}장면 · ${timeline.totalFrames}프레임(${seconds}s) · ` +
        `${timeline.width}×${timeline.height}@${timeline.fps} · ${sceneSummary}`,
    );
  }

  if (failed > 0) {
    console.error(`\n${failed}/${files.length}개 스크립트에서 오류가 발견됐습니다.`);
    process.exitCode = 1;
  } else {
    console.log(`\n모두 통과: ${files.length}개 스크립트`);
  }
}
