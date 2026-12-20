#!/usr/bin/env node
/**
 * Pluggable narration generator — FREE defaults, OPTIONAL paid providers.
 *
 * Providers:
 *   edge-tts     FREE default (Microsoft Edge TTS CLI). No key required.
 *                Install once:  pip install edge-tts
 *   typecast     PAID, needs TYPECAST_API_KEY. Better Korean acting voices.
 *   elevenlabs   PAID, needs ELEVENLABS_API_KEY.
 *   fish-audio   PAID, needs FISH_AUDIO_API_KEY (+ optional FISH_AUDIO_REFERENCE_ID).
 *                "로블록스 톤" 바이럴 릴스 보이스 레시피: Fish Audio – In this town Roblox.
 *                모델: s3-pro-free ($0 테스트) / s3-pro (300자 한국어 릴스 약 $0.013).
 *   none         Skip TTS entirely.
 *
 * SAFE BY DEFAULT:
 *   - `--dry-run` (or no flag) only prints the request shape. No network calls, no keys needed.
 *   - `--execute` is required to actually call a provider. Paid providers additionally require
 *     their env key and only call out when --execute is explicitly passed.
 *
 * Usage:
 *   node scripts/generate-tts.mjs --dry-run examples/in-this-town-mayor.json
 *   node scripts/generate-tts.mjs --dry-run examples/in-this-town-mayor.json --provider=typecast
 *   node scripts/generate-tts.mjs --execute examples/in-this-town-mayor.json            # edge-tts (free CLI)
 *   TYPECAST_API_KEY=... node scripts/generate-tts.mjs --execute examples/ai-news-sample.json --provider=typecast
 *   FISH_AUDIO_API_KEY=... FISH_AUDIO_REFERENCE_ID=... node scripts/generate-tts.mjs --execute examples/in-this-town-mayor.json --provider=fish-audio
 *   node scripts/generate-tts.mjs --provider fish-audio --dry-run examples/in-this-town-mayor.json
 *
 * Provider priority: CLI --provider  >  script.tts.provider  >  "edge-tts".
 * Voice/speed/pitch come from script.tts (overridable with --voice / --speed / --pitch).
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import {
  defaultNarrationText,
  envStatus,
  loadScript,
  parseArgs,
  prettyPath,
  REPO_ROOT,
  slugFor,
} from "./lib/script-io.mjs";

/* ----------------------------- adapters ----------------------------- */

const ADAPTERS = {
  "edge-tts": {
    label: "Edge TTS (무료 CLI, API 키 없음)",
    free: true,
    requiredEnv: [],
    defaultVoice: "ko-KR-SunHiNeural",
    costNote: "",
    buildRequest({ text, voiceId, speed, pitch, outFile }) {
      return {
        kind: "cli",
        command: "edge-tts",
        args: [
          "--voice",
          voiceId || this.defaultVoice,
          `--rate=${edgeRate(speed)}`,
          `--pitch=${edgePitch(pitch)}`,
          "--text",
          text,
          "--write-media",
          outFile,
        ],
      };
    },
  },

  typecast: {
    label: "Typecast (유료 한국어 성우 API)",
    free: false,
    requiredEnv: ["TYPECAST_API_KEY"],
    defaultVoice: "<Typecast voice_id — GET /v3/voices 로 조회, 예: tc_...>",
    costNote: "문자 수(크레딧)에 따라 과금됩니다.",
    buildRequest({ text, voiceId, speed, pitch, model, outFile, script }) {
      return {
        kind: "http",
        method: "POST",
        url: "https://api.typecast.ai/v1/text-to-speech",
        headers: {
          "X-API-KEY": "$TYPECAST_API_KEY",
          "Content-Type": "application/json",
        },
        body: {
          voice_id: voiceId,
          text,
          model: model ?? "ssfm-v31",
          language: languageForTypecast(script.narration?.language),
          output: {
            audio_format: "mp3",
            audio_tempo: speed,
            audio_pitch: pitch,
          },
        },
        outFile,
      };
    },
  },

  elevenlabs: {
    label: "ElevenLabs (유료 멀티링구얼 TTS)",
    free: false,
    requiredEnv: ["ELEVENLABS_API_KEY"],
    defaultVoice: "<ElevenLabs voice_id>",
    costNote: "구독 크레딧(문자 수)을 소모합니다.",
    buildRequest({ text, voiceId, speed, model, outFile }) {
      return {
        kind: "http",
        method: "POST",
        url: `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId || this.defaultVoice)}`,
        query: { output_format: "mp3_44100_128" },
        headers: {
          "xi-api-key": "$ELEVENLABS_API_KEY",
          "Content-Type": "application/json",
          Accept: "audio/mpeg",
        },
        body: {
          text,
          model_id: model ?? "eleven_multilingual_v2",
          voice_settings: { speed },
        },
        outFile,
      };
    },
  },

  "fish-audio": {
    label: "Fish Audio (로블록스 톤 · 유료 API)",
    free: false,
    requiredEnv: ["FISH_AUDIO_API_KEY"],
    optionalEnv: ["FISH_AUDIO_REFERENCE_ID"],
    defaultVoice: "<Fish Audio reference_id — FISH_AUDIO_REFERENCE_ID 또는 --voice>",
    costNote: "s3-pro-free 모델은 $0 테스트 / s3-pro 는 300자 한국어 릴스 약 $0.013 (레시피: Fish Audio – In this town Roblox)",
    buildRequest({ text, voiceId, speed, model, outFile }) {
      const fishModel = model ?? "s3-pro-free";
      return {
        kind: "http",
        method: "POST",
        url: "https://api.fish.audio/v1/tts",
        headers: {
          Authorization: "Bearer $FISH_AUDIO_API_KEY",
          "Content-Type": "application/json",
          model: fishModel,
        },
        body: {
          text,
          reference_id: voiceId,
          format: "mp3",
          mp3_bitrate: 128,
          normalize: true,
          latency: "normal",
          model: fishModel,
          prosody: { speed, volume: 0 },
        },
        outFile,
      };
    },
  },
};

function languageForTypecast(tag) {
  if (!tag) return "kor";
  const base = String(tag).toLowerCase().split("-")[0];
  return { ko: "kor", en: "eng", ja: "jpn", zh: "zho" }[base] ?? base;
}

function edgeRate(speed) {
  const percent = Math.round((speed - 1) * 100);
  return `${percent >= 0 ? "+" : ""}${percent}%`;
}

function edgePitch(pitch) {
  const hz = Math.round(pitch * 10);
  return `${hz >= 0 ? "+" : ""}${hz}Hz`;
}

function numberOrUndefined(value) {
  if (value === undefined) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function shellQuote(value) {
  return /^[-\w.=:/+%,]+$/.test(value) ? value : JSON.stringify(value);
}

/* ------------------------------- main ------------------------------- */

const VALUE_OPTIONS = ["provider", "voice", "out", "text", "speed", "pitch", "model"];
const { flags, options, positionals } = parseArgs(process.argv.slice(2), VALUE_OPTIONS);

if (positionals.length === 0 || flags.has("help")) {
  console.log(
    [
      "사용법: node scripts/generate-tts.mjs [--dry-run | --execute] <script.json> [옵션]",
      "",
      "옵션:",
      "  --provider=edge-tts|typecast|elevenlabs|fish-audio|none   (기본: script.tts.provider, 없으면 edge-tts)",
      "  --voice=<voiceId>     보이스 ID 덮어쓰기",
      "  --speed=<0.5~2>       말하기 속도 덮어쓰기",
      "  --pitch=<-12~12>      피치(반음) 덮어쓰기",
      "  --text=<문장>         낭독 텍스트 덮어쓰기 (기본: script.narration)",
      "  --out=<path>          출력 파일 (기본: public/audio/<slug>-narration.mp3)",
      "  --dry-run             요청 형태만 출력 (기본값, 비용 없음)",
      "  --execute             실제로 생성 호출 (무료 edge-tts는 CLI 실행, 유료는 env 키 필요)",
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

const provider = (options.provider ?? script.tts?.provider ?? "edge-tts").toLowerCase();
const execute = flags.has("execute") && !flags.has("dry-run");

if (provider === "none") {
  console.log("TTS 비활성화 상태입니다 (provider=none). 나레이션 없이 렌더합니다.");
  process.exit(0);
}

const adapter = ADAPTERS[provider];
if (!adapter) {
  console.error(
    `✗ 알 수 없는 TTS provider: "${provider}" — 가능한 값: ${Object.keys(ADAPTERS).join(", ")}, none`,
  );
  process.exit(1);
}

const text = (options.text ?? defaultNarrationText(script) ?? "").trim();
if (!text) {
  console.error("✗ 낭독할 텍스트가 없습니다. script.narration.text 를 추가하거나 --text 로 지정하세요.");
  process.exit(1);
}

const slug = slugFor(script, script.template);
const outPath = options.out
  ? resolve(process.cwd(), options.out)
  : join(REPO_ROOT, "public", "audio", `${slug}-narration.mp3`);
const scriptVoiceMatchesProvider = (script.tts?.provider ?? "edge-tts") === provider;
const voiceId =
  options.voice ??
  (provider === "fish-audio" && !scriptVoiceMatchesProvider ? undefined : script.tts?.voiceId) ??
  (provider === "fish-audio" ? process.env.FISH_AUDIO_REFERENCE_ID : undefined) ??
  adapter.defaultVoice;
const speed = numberOrUndefined(options.speed) ?? script.tts?.speed ?? 1;
const pitch = numberOrUndefined(options.pitch) ?? script.tts?.pitch ?? 0;
const model = options.model ?? script.tts?.model;

if (speed < 0.5 || speed > 2) {
  console.error("✗ speed 는 0.5 ~ 2.0 사이여야 합니다.");
  process.exit(1);
}
if (pitch < -12 || pitch > 12) {
  console.error("✗ pitch 는 -12 ~ +12 (반음) 사이여야 합니다.");
  process.exit(1);
}

const request = adapter.buildRequest({
  text,
  voiceId,
  speed,
  pitch,
  model,
  outFile: prettyPath(outPath),
  script,
});

if (!execute) {
  printDryRun();
  process.exit(0);
}

/* ----------------------------- execute ----------------------------- */

if (request.kind === "cli") {
  mkdirSync(dirname(outPath), { recursive: true });
  const probe = spawnSync(request.command, ["--version"], { stdio: "ignore" });
  if (probe.error) {
    console.error(`✗ "${request.command}" CLI를 찾을 수 없습니다. 설치: pip install edge-tts`);
    process.exit(1);
  }
  console.log(`▶ ${adapter.label} 실행 중...`);
  const result = spawnSync(request.command, request.args, { stdio: "inherit" });
  if (result.status !== 0) {
    console.error(`✗ ${request.command} 실패 (exit ${result.status})`);
    process.exit(result.status ?? 1);
  }
  console.log(`✓ 저장됨: ${prettyPath(outPath)}`);
  process.exit(0);
}

// HTTP providers (paid). Only reached with explicit --execute.
const envName = adapter.requiredEnv[0];
const apiKey = process.env[envName];
if (!apiKey) {
  console.error(`✗ ${adapter.label} 실행에는 ${envName} 환경변수가 필요합니다.`);
  process.exit(1);
}

const url = new URL(request.url);
for (const [key, value] of Object.entries(request.query ?? {})) {
  url.searchParams.set(key, String(value));
}
const headers = {};
for (const [key, value] of Object.entries(request.headers)) {
  // Replace $ENV_NAME placeholders anywhere in a header value (e.g. "Bearer $FISH_AUDIO_API_KEY").
  headers[key] =
    typeof value === "string"
      ? value.replace(/\$([A-Z0-9_]+)/g, (match, name) => {
          if (name === envName) return apiKey;
          return process.env[name] ?? match;
        })
      : value;
}

console.log(`▶ ${adapter.label} 호출 중... (${adapter.costNote})`);
const response = await fetch(url, {
  method: request.method,
  headers,
  body: JSON.stringify(request.body),
});
if (!response.ok) {
  const errorText = (await response.text()).slice(0, 600);
  console.error(`✗ TTS 요청 실패 (HTTP ${response.status}): ${errorText}`);
  process.exit(1);
}
const buffer = Buffer.from(await response.arrayBuffer());
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, buffer);
console.log(`✓ 저장됨: ${prettyPath(outPath)} (${(buffer.length / 1024).toFixed(1)} KB)`);

/* ----------------------------- output ----------------------------- */

function printDryRun() {
  const env = envStatus(adapter.requiredEnv);
  console.log("=== TTS — DRY RUN (네트워크 요청 없음) ===");
  console.log(`스크립트   : ${prettyPath(loaded.filePath)}`);
  console.log(`제목       : ${script.title}`);
  console.log(`프로바이더 : ${provider} — ${adapter.label}`);
  console.log(`비용       : ${adapter.free ? "무료 (API 키 불필요)" : `유료 — ${adapter.costNote}`}`);
  if (adapter.requiredEnv.length > 0) {
    console.log(
      `필요 env   : ${env.map((item) => `${item.name}(${item.set ? "설정됨" : "미설정"})`).join(", ")}`,
    );
  }
  if (adapter.optionalEnv && adapter.optionalEnv.length > 0) {
    const optional = envStatus(adapter.optionalEnv);
    console.log(
      `선택 env   : ${optional.map((item) => `${item.name}(${item.set ? "설정됨" : "미설정"})`).join(", ")}`,
    );
  }
  console.log(`보이스     : ${voiceId}`);
  if (voiceId.startsWith("<") || (options.voice === undefined && script.tts?.voiceId && provider !== (script.tts?.provider ?? "edge-tts"))) {
    console.log(`  ! 보이스 ID가 ${provider} 용으로 지정되지 않았습니다. --voice=<voiceId> 로 지정하거나 스크립트의 tts.voiceId를 바꾸세요.`);
  }
  console.log(`속도/피치  : speed=${speed}, pitch=${pitch}${model ? `, model=${model}` : ""}`);
  console.log(`출력       : ${prettyPath(outPath)}`);
  console.log(`텍스트     : ${text.length}자, 영상 길이 ${(timeline.totalFrames / timeline.fps).toFixed(1)}초`);
  console.log(`  "${text.length > 90 ? `${text.slice(0, 90)}…` : text}"`);
  console.log("");
  if (request.kind === "cli") {
    console.log("[요청 형태 — 로컬 CLI]");
    console.log(`${request.command} ${request.args.map(shellQuote).join(" ")}`);
  } else {
    console.log("[요청 형태 — HTTP]");
    console.log(
      `${request.method} ${request.url}${request.query ? `?${new URLSearchParams(request.query).toString()}` : ""}`,
    );
    for (const [key, value] of Object.entries(request.headers)) {
      console.log(`${key}: ${value}`);
    }
    console.log("");
    console.log(JSON.stringify(request.body, null, 2));
  }
  console.log("");
  console.log("참고:");
  console.log("- 이 출력은 미리보기입니다. 비용이 발생하는 호출은 --execute 를 명시해야만 일어납니다.");
  console.log("- 유료 프로바이더는 해당 env 키가 없으면 --execute 에서도 즉시 중단합니다.");
  console.log("- 옵션을 스크립트에 저장하려면 JSON에 \"tts\": { \"provider\", \"voiceId\", \"speed\", \"pitch\" } 를 추가하세요.");
  console.log("- 생성된 오디오 믹싱은 README 로드맵을 참고하세요.");
}
