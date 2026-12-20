#!/usr/bin/env node
/**
 * Optional AI video-cut adapter — MIX paid AI clips into template scenes.
 *
 * Providers:
 *   mock     FREE local placeholder (writes public/clips/<scene>.svg). Great for testing the mix.
 *   kling    PAID, needs KLING_API_KEY
 *   runway   PAID, needs RUNWAY_API_KEY (or RUNWAYML_API_SECRET)
 *   veo      PAID, needs GEMINI_API_KEY
 *
 * SAFE BY DEFAULT:
 *   - `--dry-run` (or no flag) prints the exact prompt/duration/aspect payload without network calls.
 *   - `--execute` is required to write/call anything. For paid providers in this starter, --execute
 *     intentionally stops with an explanation — endpoints/auth evolve fast and we never auto-charge.
 *     Use the printed payload with the provider's SDK/docs to wire the live call.
 *
 * Usage:
 *   node scripts/generate-clip.mjs --dry-run examples/in-this-town-mayor.json --scene=arrive --provider=kling
 *   node scripts/generate-clip.mjs --dry-run examples/ai-news-sample.json --scene=context --provider=veo --prompt="..."
 *   node scripts/generate-clip.mjs --execute examples/ai-news-sample.json --scene=context --provider=mock
 *
 * After generating a clip, put the file under public/ and reference it from the scene:
 *   "clip": { "type": "video_clip", "src": "clips/<scene>.mp4", "provider": "kling" }
 *   (or shorthand: "mediaUrl": "clips/<scene>.mp4", "videoProvider": "kling")
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { envStatus, loadScript, parseArgs, prettyPath, REPO_ROOT } from "./lib/script-io.mjs";

/* ----------------------------- adapters ----------------------------- */

const ADAPTERS = {
  mock: {
    label: "Mock (로컬 SVG 플레이스홀더)",
    free: true,
    requiredEnv: [],
    costNote: "",
    defaultModel() {
      return "local-placeholder";
    },
    buildRequest({ prompt, outFile }) {
      return { kind: "local", outFile, prompt };
    },
  },

  kling: {
    label: "Kling (유료 영상 생성)",
    free: false,
    requiredEnv: ["KLING_API_KEY"],
    costNote: "길이·해상도·모델에 따라 크레딧이 차감됩니다.",
    defaultModel() {
      return "kling-v2-master";
    },
    buildRequest({ prompt, duration, model, aspect }) {
      return {
        kind: "http",
        method: "POST",
        url: "https://api.klingai.com/v1/videos/text2video",
        headers: {
          Authorization: "Bearer $KLING_API_KEY",
          "Content-Type": "application/json",
        },
        body: {
          model_name: model,
          prompt,
          negative_prompt: "blurry, low quality, watermark, text",
          aspect_ratio: aspect.ratio,
          duration: String(Math.round(duration)),
          mode: "pro",
        },
      };
    },
  },

  runway: {
    label: "Runway (유료 영상 생성)",
    free: false,
    requiredEnv: ["RUNWAY_API_KEY", "RUNWAYML_API_SECRET"],
    costNote: "크레딧이 차감됩니다.",
    defaultModel() {
      return "gen4_turbo";
    },
    buildRequest({ prompt, duration, model, aspect }) {
      return {
        kind: "http",
        method: "POST",
        url: "https://api.dev.runwayml.com/v1/text_to_video",
        headers: {
          Authorization: "Bearer $RUNWAY_API_KEY",
          "X-Runway-Version": "2024-11-06",
          "Content-Type": "application/json",
        },
        body: {
          model,
          promptText: prompt,
          ratio: `${aspect.width}:${aspect.height}`,
          duration: Math.round(duration),
        },
      };
    },
  },

  veo: {
    label: "Veo / Gemini API (유료 영상 생성)",
    free: false,
    requiredEnv: ["GEMINI_API_KEY"],
    costNote: "영상 생성 요금이 발생합니다.",
    defaultModel() {
      return process.env.VEO_MODEL ?? "veo-3.1-generate-preview";
    },
    buildRequest({ prompt, duration, model, aspect }) {
      return {
        kind: "http",
        method: "POST",
        url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:predictLongRunning`,
        headers: {
          "x-goog-api-key": "$GEMINI_API_KEY",
          "Content-Type": "application/json",
        },
        body: {
          instances: [{ prompt }],
          parameters: {
            aspectRatio: aspect.ratio,
            durationSeconds: Math.round(duration),
            resolution: "720p",
            personGeneration: "allow_adult",
          },
        },
      };
    },
  },
};

function buildPlaceholderSvg({ prompt, sceneId, title, width, height }) {
  const escaped = (value) =>
    String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  const lines = [];
  const words = String(prompt).split(/\s+/);
  let current = "";
  for (const word of words) {
    if ((current + " " + word).trim().length > 26) {
      lines.push(current.trim());
      current = word;
    } else {
      current = (current + " " + word).trim();
    }
  }
  if (current) lines.push(current.trim());
  const textLines = lines
    .slice(0, 4)
    .map(
      (line, index) =>
        `<text x="${width / 2}" y="${940 + index * 64}" text-anchor="middle" font-size="52" font-weight="800" fill="rgba(255,255,255,0.92)" font-family="'Noto Sans KR','Noto Sans CJK KR',sans-serif">${escaped(line)}</text>`,
    )
    .join("\n  ");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0b1030"/>
      <stop offset="50%" stop-color="#2b1e66"/>
      <stop offset="100%" stop-color="#0b1030"/>
    </linearGradient>
  </defs>
  <rect width="${width}" height="${height}" fill="url(#bg)"/>
  <circle cx="${width * 0.8}" cy="${height * 0.22}" r="260" fill="rgba(94,231,255,0.18)"/>
  <circle cx="${width * 0.15}" cy="${height * 0.78}" r="300" fill="rgba(180,140,255,0.18)"/>
  <text x="${width / 2}" y="780" text-anchor="middle" font-size="34" font-weight="800" letter-spacing="6" fill="#5ee7ff" font-family="sans-serif">AI CLIP PLACEHOLDER</text>
  <text x="${width / 2}" y="850" text-anchor="middle" font-size="44" font-weight="900" fill="#ffffff" font-family="'Noto Sans KR','Noto Sans CJK KR',sans-serif">${escaped(sceneId)} · ${escaped(title)}</text>
  ${textLines}
  <text x="${width / 2}" y="${height - 520}" text-anchor="middle" font-size="30" fill="rgba(255,255,255,0.55)" font-family="sans-serif">mock placeholder — replace with a real clip</text>
</svg>
`;
}

/* ------------------------------- main ------------------------------- */

const VALUE_OPTIONS = ["scene", "provider", "prompt", "duration", "model", "out"];
const { flags, options, positionals } = parseArgs(process.argv.slice(2), VALUE_OPTIONS);

if (positionals.length === 0 || flags.has("help")) {
  console.log(
    [
      "사용법: node scripts/generate-clip.mjs [--dry-run | --execute] <script.json> [옵션]",
      "",
      "옵션:",
      "  --scene=<sceneId>                       대상 장면 (기본: clip.prompt 가 있는 첫 장면)",
      "  --provider=mock|kling|runway|veo        (기본: scene.clip.provider, 없으면 mock)",
      "  --prompt=<문장>                         프롬프트 덮어쓰기 (기본: clip.prompt / narration / caption)",
      "  --duration=<초>                         길이 (기본: clip.durationSeconds ?? 5)",
      "  --model=<modelId>                       프로바이더 모델명 덮어쓰기",
      "  --out=<path>                            결과 파일 경로 (기본: public/clips/<scene>.mp4|svg)",
      "  --dry-run                               요청 페이로드만 출력 (기본값, 비용 없음)",
      "  --execute                               mock은 플레이스홀더 생성, 유료 프로바이더는 안내 후 중단",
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

let scene = null;
if (options.scene) {
  scene = script.scenes.find((item) => item.id === options.scene);
  if (!scene) {
    console.error(
      `✗ 장면 "${options.scene}" 을(를) 찾을 수 없습니다. 가능한 id: ${script.scenes.map((item) => item.id).join(", ")}`,
    );
    process.exit(1);
  }
} else {
  scene = script.scenes.find((item) => item.clip?.prompt) ?? script.scenes[0];
}

const provider = (options.provider ?? scene.clip?.provider ?? "mock").toLowerCase();
const adapter = ADAPTERS[provider];
if (!adapter) {
  console.error(`✗ 알 수 없는 provider: "${provider}" — 가능한 값: ${Object.keys(ADAPTERS).join(", ")}`);
  process.exit(1);
}

const prompt = (
  options.prompt ??
  scene.clip?.prompt ??
  scene.narration ??
  scene.caption ??
  (scene.kind === "news" ? scene.headline.replace(/\n/g, " ") : "")
).trim();
if (!prompt) {
  console.error("✗ 프롬프트가 비어 있습니다. --prompt 로 지정하거나 scene.clip.prompt 를 추가하세요.");
  process.exit(1);
}

const duration = Number(options.duration ?? scene.clip?.durationSeconds ?? 5);
if (!Number.isFinite(duration) || duration <= 0) {
  console.error("✗ --duration 은 0보다 큰 숫자여야 합니다.");
  process.exit(1);
}

const publicDir = join(REPO_ROOT, "public");
const outPath = options.out
  ? resolve(process.cwd(), options.out)
  : join(publicDir, "clips", `${scene.id}.${provider === "mock" ? "svg" : "mp4"}`);
const model = options.model ?? adapter.defaultModel();
const aspect = {
  ratio: "9:16",
  width: script.aspect.width,
  height: script.aspect.height,
  fps: script.aspect.fps,
};

const request = adapter.buildRequest({ prompt, duration, model, aspect, outFile: prettyPath(outPath) });
const relativeSrc = outPath.startsWith(publicDir)
  ? outPath.slice(publicDir.length + 1).split("\\").join("/")
  : `clips/${scene.id}.${provider === "mock" ? "svg" : "mp4"}`;
const snippet = {
  clip: {
    type: provider === "mock" ? "image" : "video_clip",
    src: relativeSrc,
    provider: provider === "mock" ? "local" : provider,
    prompt,
    durationSeconds: duration,
  },
};

const execute = flags.has("execute") && !flags.has("dry-run");

if (!execute) {
  printDryRun();
  process.exit(0);
}

/* ----------------------------- execute ----------------------------- */

if (provider === "mock") {
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(
    outPath,
    buildPlaceholderSvg({
      prompt,
      sceneId: scene.id,
      title: script.title,
      width: aspect.width,
      height: aspect.height,
    }),
  );
  console.log(`✓ mock 플레이스홀더 생성: ${prettyPath(outPath)}`);
  if (!outPath.startsWith(publicDir)) {
    console.log("  ! public/ 밖에 생성됐습니다. Remotion에서 렌더하려면 public/ 아래로 옮기세요.");
  }
  console.log("  장면에 아래를 붙여 넣으면 템플릿 대신 이 컷이 렌더됩니다:");
  console.log(JSON.stringify(snippet, null, 2));
  process.exit(0);
}

console.error(
  [
    `✗ ${adapter.label} 유료 영상 생성 호출은 이 스타터에서 의도적으로 연결되어 있지 않습니다 (자동 과금 방지).`,
    "  위 --dry-run 페이로드를 참고해 프로바이더 공식 SDK/콘솔에서 생성한 뒤,",
    `  결과 MP4를 public/clips/${scene.id}.mp4 에 넣고 장면에 아래 clip 을 추가하세요:`,
    JSON.stringify(snippet, null, 2),
  ].join("\n"),
);
process.exit(2);

/* ----------------------------- output ----------------------------- */

function printDryRun() {
  const env = envStatus(adapter.requiredEnv);
  console.log("=== AI CLIP — DRY RUN (네트워크 요청 없음) ===");
  console.log(`스크립트   : ${prettyPath(loaded.filePath)}`);
  console.log(`제목       : ${script.title}`);
  console.log(`장면       : ${scene.id} (${scene.kind})`);
  console.log(`프로바이더 : ${provider} — ${adapter.label}`);
  console.log(`비용       : ${adapter.free ? "무료 (로컬 플레이스홀더)" : `유료 — ${adapter.costNote}`}`);
  if (adapter.requiredEnv.length > 0) {
    console.log(
      `필요 env   : ${env.map((item) => `${item.name}(${item.set ? "설정됨" : "미설정"})`).join(" / ")}`,
    );
  }
  console.log(`프롬프트   : "${prompt}"`);
  console.log(`길이/비율  : ${duration}초 · ${aspect.ratio} (${aspect.width}×${aspect.height} @ ${aspect.fps}fps)`);
  console.log(`모델       : ${model}`);
  console.log(`저장 경로  : ${prettyPath(outPath)}`);
  console.log("");

  if (request.kind === "local") {
    console.log("[요청 형태 — 로컬 mock]");
    console.log(`SVG 플레이스홀더 생성 → ${request.outFile}`);
  } else {
    console.log("[요청 형태 — HTTP (예시)]");
    console.log(`${request.method} ${request.url}`);
    for (const [key, value] of Object.entries(request.headers)) {
      console.log(`${key}: ${value}`);
    }
    console.log("");
    console.log(JSON.stringify(request.body, null, 2));
  }

  console.log("");
  console.log("[장면에 붙여 넣을 clip 예시]");
  console.log(JSON.stringify(snippet, null, 2));
  console.log("");
  console.log("참고:");
  console.log("- 이 출력은 미리보기입니다. 유료 호출은 일어나지 않습니다.");
  console.log("- 실제 연결 시 엔드포인트/인증/모델명은 각 프로바이더 공식 문서를 확인하세요 (수시로 바뀝니다).");
  console.log("- mock 은 언제든 무료로 실행 가능: --execute --provider=mock");
}
