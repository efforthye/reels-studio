#!/usr/bin/env node
/**
 * Instagram Trial Reels publisher helper (Meta Graph API, Instagram Login host).
 *
 * SAFE BY DEFAULT:
 *   - `--dry-run` (or no flag) only prints the request payload. No network calls, no env needed.
 *   - `--execute` makes live calls to graph.instagram.com and is the ONLY way a Reel is posted.
 *
 * Usage:
 *   node scripts/publish-trial-reel.mjs --dry-run examples/in-this-town-mayor.json
 *   node scripts/publish-trial-reel.mjs --dry-run examples/ai-news-sample.json \
 *       --graduation=SS_PERFORMANCE --caption="테스트 캡션"
 *   IG_USER_ID=... IG_ACCESS_TOKEN=... node scripts/publish-trial-reel.mjs --execute \
 *       examples/in-this-town-mayor.json --video-url=https://cdn.example.com/reel.mp4
 *
 * Env (only for --execute):
 *   IG_USER_ID            Instagram professional account's app-scoped user id
 *   IG_ACCESS_TOKEN       User access token (instagram_business_basic + instagram_business_content_publish)
 *   IG_API_VERSION        Optional, default "v27.0"
 *   IG_POLL_INTERVAL_MS   Optional, default 5000
 *   IG_POLL_ATTEMPTS      Optional, default 60
 *
 * Flow (Meta docs):
 *   1. POST /<IG_ID>/media   { media_type:"REELS", video_url, caption, trial_params:{ graduation_strategy } }
 *   2. GET  /<CONTAINER_ID>?fields=status_code   until FINISHED
 *   3. POST /<IG_ID>/media_publish   { creation_id }
 *   4. GET  /<MEDIA_ID>?fields=permalink
 *
 * graduation_strategy:
 *   MANUAL          — 비팔로워에게만 노출, 앱에서 직접 '전체 공개' 승격
 *   SS_PERFORMANCE  — 성과가 좋으면 자동으로 팔로워에게 공개
 */
import { createHash } from "node:crypto";
import { loadScript, parseArgs, prettyPath } from "./lib/script-io.mjs";

const HOST = "https://graph.instagram.com";
const VALUE_OPTIONS = ["video-url", "caption", "graduation", "api-version", "script", "hashtags"];
const { flags, options, positionals } = parseArgs(process.argv.slice(2), VALUE_OPTIONS);

const scriptPath = positionals[0] ?? options.script;
if (!scriptPath || flags.has("help")) {
  console.log(
    [
      "사용법: node scripts/publish-trial-reel.mjs [--dry-run | --execute] <script.json> [옵션]",
      "",
      "옵션:",
      "  --dry-run                  요청 형태만 출력 (기본값, 네트워크 호출 없음)",
      "  --execute                  실제로 Meta Graph API에 게시 (env 필요)",
      "  --graduation=MANUAL|SS_PERFORMANCE  (기본 MANUAL)",
      "  --video-url=<https URL>    공개 접근 가능한 MP4 URL (execute 시 필수)",
      "  --caption=<문장>           캡션 직접 지정 (미지정 시 title + CTA + 해시태그)",
      "  --api-version=v27.0        Graph API 버전",
    ].join("\n"),
  );
  process.exit(scriptPath ? 0 : 1);
}

let loaded;
try {
  loaded = loadScript(scriptPath);
} catch (error) {
  console.error(`✗ ${error.message}`);
  process.exit(1);
}
const { script, timeline } = loaded;

const execute = flags.has("execute");
const dryRun = flags.has("dry-run") || !execute;
const graduation = (options.graduation ?? "MANUAL").toUpperCase();
if (!["MANUAL", "SS_PERFORMANCE"].includes(graduation)) {
  console.error("✗ --graduation 은 MANUAL 또는 SS_PERFORMANCE 여야 합니다.");
  process.exit(1);
}

const apiVersion = options["api-version"] ?? process.env.IG_API_VERSION ?? "v27.0";
const slug = script.slug ?? script.template;
const videoUrl =
  options["video-url"] ?? `https://example.com/reels/${slug}.mp4`;
const caption = options.caption ?? buildDefaultCaption(script);

const createPayload = {
  media_type: "REELS",
  video_url: videoUrl,
  caption,
  trial_params: { graduation_strategy: graduation },
};

if (dryRun) {
  printDryRun();
  process.exit(0);
}

/* ----------------------------- execute ----------------------------- */

const igUserId = process.env.IG_USER_ID;
const accessToken = process.env.IG_ACCESS_TOKEN;
if (!igUserId || !accessToken) {
  console.error("✗ --execute 에는 IG_USER_ID 와 IG_ACCESS_TOKEN 환경변수가 필요합니다.");
  process.exit(1);
}
if (!options["video-url"] || !/^https:\/\//.test(options["video-url"])) {
  console.error("✗ --execute 에는 공개 HTTPS --video-url 이 필요합니다 (Meta가 직접 다운로드합니다).");
  process.exit(1);
}

const waitMs = Math.max(1000, Number.parseInt(process.env.IG_POLL_INTERVAL_MS ?? "5000", 10));
const maxAttempts = Math.max(1, Number.parseInt(process.env.IG_POLL_ATTEMPTS ?? "60", 10));

try {
  // 1. Create container
  const createRes = await fetch(`${HOST}/${apiVersion}/${igUserId}/media`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(createPayload),
  });
  const createJson = await safeJson(createRes);
  if (!createRes.ok || !createJson.id) {
    throw new Error(`컨테이너 생성 실패 (HTTP ${createRes.status}): ${JSON.stringify(createJson)}`);
  }
  const containerId = createJson.id;
  console.log(`[1/3] 컨테이너 생성됨: ${containerId}`);

  // 2. Poll status
  let statusCode = "IN_PROGRESS";
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    await sleep(waitMs);
    const statusRes = await fetch(
      `${HOST}/${apiVersion}/${containerId}?fields=status_code,status`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    const statusJson = await safeJson(statusRes);
    statusCode = statusJson.status_code ?? "UNKNOWN";
    console.log(`[2/3] 상태 확인 ${attempt}/${maxAttempts}: ${statusCode}`);
    if (statusCode === "FINISHED") break;
    if (statusCode === "ERROR" || statusCode === "EXPIRED") {
      throw new Error(`컨테이너 처리 실패: ${JSON.stringify(statusJson)}`);
    }
  }
  if (statusCode !== "FINISHED") {
    throw new Error(`업로드가 제한 시간 안에 끝나지 않았습니다 (마지막 상태: ${statusCode}).`);
  }

  // 3. Publish
  const publishRes = await fetch(`${HOST}/${apiVersion}/${igUserId}/media_publish`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ creation_id: containerId }),
  });
  const publishJson = await safeJson(publishRes);
  if (!publishRes.ok || !publishJson.id) {
    throw new Error(`게시 실패 (HTTP ${publishRes.status}): ${JSON.stringify(publishJson)}`);
  }
  console.log(`[3/3] 게시 완료 — media id: ${publishJson.id}`);

  const permalinkRes = await fetch(
    `${HOST}/${apiVersion}/${publishJson.id}?fields=permalink`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  const permalinkJson = await safeJson(permalinkRes);
  if (permalinkJson.permalink) {
    console.log(`      permalink: ${permalinkJson.permalink}`);
  }
  console.log(
    `      graduation_strategy=${graduation}` +
      (graduation === "MANUAL"
        ? " — 앱의 인사이트 화면에서 직접 '전체 공개'로 승격하세요."
        : " — 성과가 좋으면 자동으로 팔로워에게 공개됩니다."),
  );
} catch (error) {
  console.error(`✗ ${error.message}`);
  process.exit(1);
}

/* ----------------------------- helpers ----------------------------- */

function buildDefaultCaption(input) {
  const cta = input.cta.text.replace(/\n/g, " ").trim();
  const rawTags = [...(input.tags ?? []), "reels", "릴스"];
  const tags = rawTags
    .map((tag) => `#${String(tag).replace(/[^0-9a-zA-Z가-힣_]/g, "")}`)
    .filter((tag) => tag.length > 1);
  return [input.title, "", cta, "", tags.join(" ")].join("\n").trim();
}

function printDryRun() {
  const env = {
    IG_USER_ID: Boolean(process.env.IG_USER_ID),
    IG_ACCESS_TOKEN: Boolean(process.env.IG_ACCESS_TOKEN),
  };
  const seconds = (timeline.totalFrames / timeline.fps).toFixed(1);
  const usingExampleUrl = !options["video-url"];

  console.log("=== Instagram Trial Reel — DRY RUN (네트워크 요청 없음) ===");
  console.log(`스크립트      : ${prettyPath(loaded.filePath)}`);
  console.log(`제목          : ${script.title}`);
  console.log(`템플릿        : ${script.template}`);
  console.log(`영상 길이     : ${timeline.totalFrames}프레임 / ${seconds}초 (예상 파일: out/${slug}.mp4)`);
  console.log(`API 버전      : ${apiVersion}  (IG_API_VERSION 으로 변경 가능)`);
  console.log(`필요 env      : IG_USER_ID(${env.IG_USER_ID ? "설정됨" : "미설정"}), IG_ACCESS_TOKEN(${env.IG_ACCESS_TOKEN ? "설정됨" : "미설정"})`);
  console.log("");
  console.log("[1/3] 컨테이너 생성");
  console.log(`POST ${HOST}/${apiVersion}/<IG_USER_ID>/media`);
  console.log("Authorization: Bearer <IG_ACCESS_TOKEN>");
  console.log("Content-Type: application/json");
  console.log("");
  console.log(
    JSON.stringify(
      {
        ...createPayload,
      },
      null,
      2,
    ),
  );
  if (usingExampleUrl) {
    console.log("  ↑ video_url 은 예시값입니다. --video-url <공개 HTTPS URL> 로 실제 주소를 지정하세요.");
  }
  console.log("");
  console.log("[2/3] 업로드 상태 확인 (status_code 가 FINISHED 가 될 때까지 폴링)");
  console.log(`GET ${HOST}/${apiVersion}/<CONTAINER_ID>?fields=status_code,status`);
  console.log("");
  console.log("[3/3] 게시");
  console.log(`POST ${HOST}/${apiVersion}/<IG_USER_ID>/media_publish`);
  console.log(JSON.stringify({ creation_id: "<CONTAINER_ID>" }, null, 2));
  console.log("");
  console.log("참고:");
  console.log("- video_url 은 외부에서 공개 접근 가능한 HTTPS URL 이어야 합니다 (Meta가 직접 다운로드).");
  console.log("- Instagram 프로페셔널 계정 + instagram_business_basic / instagram_business_content_publish 권한 필요.");
  console.log("- graduation_strategy: MANUAL(앱에서 직접 공개) | SS_PERFORMANCE(성과 좋으면 자동 공개)");
  console.log("- 값은 환경변수 또는 CLI 옵션으로만 전달하세요. 토큰을 파일에 커밋하지 마세요.");
  console.log("- 실제 게시하려면: --execute --video-url <공개 HTTPS URL> 과 IG_USER_ID / IG_ACCESS_TOKEN 설정.");
  // Keep output deterministic and dependency-free; expose a short fingerprint instead of hashing tokens.
  const outFingerprint = createHash("sha256")
    .update(JSON.stringify(createPayload))
    .digest("hex")
    .slice(0, 12);
  console.log(`- payload fingerprint: ${outFingerprint}`);
}

async function safeJson(response) {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text.slice(0, 500) };
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
