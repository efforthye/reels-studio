import { readFileSync } from "node:fs";
import { dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { validateReelScript } from "../../src/core/schema.ts";
import { buildTimeline } from "../../src/core/timeline.ts";

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

/**
 * Minimal argv parser.
 * - boolean flags: --dry-run
 * - value options: --provider=edge-tts  OR  --provider edge-tts (for listed names)
 */
export function parseArgs(argv, valueOptions = []) {
  const flags = new Set();
  const options = {};
  const positionals = [];

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--") {
      positionals.push(...argv.slice(index + 1));
      break;
    }
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      if (eq !== -1) {
        options[arg.slice(2, eq)] = arg.slice(eq + 1);
      } else {
        const key = arg.slice(2);
        if (
          valueOptions.includes(key) &&
          index + 1 < argv.length &&
          !argv[index + 1].startsWith("--")
        ) {
          options[key] = argv[index + 1];
          index += 1;
        } else {
          flags.add(key);
        }
      }
    } else {
      positionals.push(arg);
    }
  }
  return { flags, options, positionals };
}

export function prettyPath(absolutePath) {
  const rel = relative(REPO_ROOT, absolutePath);
  if (rel && !rel.startsWith("..") && !rel.startsWith(sep)) return rel;
  return absolutePath;
}

/** Load + validate a ReelScript JSON. Throws with a readable message on failure. */
export function loadScript(path) {
  const absolutePath = resolve(process.cwd(), path);
  let json;
  try {
    json = JSON.parse(readFileSync(absolutePath, "utf8"));
  } catch (error) {
    throw new Error(`스크립트를 읽지 못했습니다 (${path}): ${error.message}`);
  }
  const result = validateReelScript(json);
  if (!result.ok) {
    const lines = result.errors.map((item) => `  - ${item}`).join("\n");
    throw new Error(`스크립트 검증 실패 (${path}):\n${lines}`);
  }
  return {
    script: result.value,
    warnings: result.warnings,
    filePath: absolutePath,
    timeline: buildTimeline(result.value),
  };
}

export function defaultNarrationText(script) {
  if (script.narration?.text) return script.narration.text;
  if (script.narration?.cues?.length) {
    return script.narration.cues.map((cue) => cue.text).join(" ");
  }
  const sceneNarration = script.scenes
    .map((scene) => scene.narration)
    .filter((text) => typeof text === "string" && text.trim().length > 0);
  if (sceneNarration.length > 0) return sceneNarration.join(" ");
  return script.scenes
    .map((scene) => scene.caption)
    .filter((text) => typeof text === "string" && text.trim().length > 0)
    .join(" ");
}

export function slugFor(script, fallback = "reel") {
  return script.slug ?? fallback;
}

export function envStatus(names) {
  return names.map((name) => ({
    name,
    set: Boolean(process.env[name] && process.env[name].length > 0),
  }));
}
