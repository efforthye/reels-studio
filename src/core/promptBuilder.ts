/**
 * reels-studio — AI prompt builder + instant local draft generator (v3)
 *
 * PURE TypeScript with type-only imports — zero secrets, zero Node APIs.
 * Shared by:
 *   - the Studio UI (client-side local draft + Claude Code prompt copy)
 *   - the Vite dev API (studio/apiPlugin.ts → POST /api/generate-script)
 *   - the CLI (scripts/generate-script.mjs)
 *
 * A user types ONE line (e.g. "이 마을 이장님이 헬창임") and we either:
 *   1. build a strong template-aware prompt for an LLM, or
 *   2. turn it into a schema-valid, multi-scene ReelScript right now (offline).
 */
import type {
  CharacterAction,
  HatKind,
  NewsLayout,
  NewsScene,
  PovMood,
  PovScene,
  ReelScript,
  TimeOfDay,
  TownCharacter,
  TownFocus,
  TownProp,
  TownScene,
  TownSpeech,
} from "./schema";

/* ------------------------------------------------------------------ */
/* Template metadata                                                   */
/* ------------------------------------------------------------------ */

export type GeneratorTemplateId = "in-this-town" | "ai-news" | "pov-studio";

export interface GeneratorTemplateInfo {
  id: GeneratorTemplateId;
  /** Short pill label in the Studio UI. */
  pillLabel: string;
  /** Longer human label. */
  label: string;
  description: string;
  /** One-line example topic that fits this template. */
  exampleTopic: string;
}

export const GENERATOR_TEMPLATES: GeneratorTemplateInfo[] = [
  {
    id: "in-this-town",
    pillLabel: "이장님 밈",
    label: "In This Town · 이장님 밈",
    description: "이장님 임명 → 버릇이 마을 규칙 → 이장님만 예외 반전 (5장면 타운)",
    exampleTopic: "이 마을 이장님이 헬창임",
  },
  {
    id: "ai-news",
    pillLabel: "AI 뉴스",
    label: "AI News Breakdown · 키네틱 카드",
    description: "훅 → 스탯 → 팩트/불릿 → 요약 → CTA (5장면 뉴스 카드)",
    exampleTopic: "GPT-6.3 Astra 가려진 글씨 맞히기 팩트체크",
  },
  {
    id: "pov-studio",
    pillLabel: "POV 스튜디오",
    label: "POV Studio · 책상룸 NLE",
    description: "POV 훅 → 책상룸 비트 → 댓글 유도 CTA (5장면 POV)",
    exampleTopic: "POV: AI로 매일 릴스 공장 돌리기",
  },
];

export function isGeneratorTemplateId(value: unknown): value is GeneratorTemplateId {
  return value === "in-this-town" || value === "ai-news" || value === "pov-studio";
}

export function normalizeTemplateId(value: unknown): GeneratorTemplateId {
  return isGeneratorTemplateId(value) ? value : "in-this-town";
}

export function getGeneratorTemplate(id: unknown): GeneratorTemplateInfo {
  const normalized = normalizeTemplateId(id);
  return GENERATOR_TEMPLATES.find((item) => item.id === normalized) ?? GENERATOR_TEMPLATES[0];
}

/* ------------------------------------------------------------------ */
/* Small pure helpers                                                  */
/* ------------------------------------------------------------------ */

const cleanText = (value: string): string => value.replace(/\s+/g, " ").trim();

const chars = (value: string): string[] => Array.from(value);

function truncateChars(value: string, max: number): string {
  const list = chars(value);
  if (list.length <= max) return value;
  return `${list.slice(0, Math.max(1, max - 1)).join("").trimEnd()}…`;
}

function shortHash(input: string): string {
  let hash = 2166136261;
  for (const ch of input) {
    hash ^= ch.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36).padStart(6, "0").slice(0, 6);
}

function sanitizeTag(value: string, fallback: string): string {
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9가-힣-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 24);
  return cleaned.length > 0 ? cleaned : fallback;
}

/** Wrap text into at most `maxLines` lines of `maxChars` characters. */
function wrapIntoLines(value: string, maxChars: number, maxLines: number): string {
  const clean = cleanText(value);
  if (clean.length === 0) return "";
  const words = clean.split(" ").filter(Boolean);
  const rawLines: string[] = [];
  let current = "";
  for (const word of words) {
    if (current.length === 0) {
      current = word;
    } else if (chars(`${current} ${word}`).length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      rawLines.push(current);
      current = word;
    }
  }
  if (current.length > 0) rawLines.push(current);

  const lines: string[] = [];
  for (const line of rawLines) {
    const list = chars(line);
    if (list.length <= maxChars) {
      lines.push(line);
    } else {
      for (let index = 0; index < list.length; index += maxChars) {
        lines.push(list.slice(index, index + maxChars).join(""));
      }
    }
  }

  if (lines.length <= maxLines) return lines.join("\n");
  const kept = lines.slice(0, maxLines);
  const last = chars(kept[maxLines - 1]);
  kept[maxLines - 1] = `${last.slice(0, Math.max(1, maxChars - 1)).join("").trimEnd()}…`;
  return kept.join("\n");
}

/** Pick a token that is guaranteed to be a substring of `text`. */
function pickHighlightWord(text: string): string {
  const tokens = text
    .split(/[\s\n]+/)
    .map((token) => token.replace(/["'“”‘’.,!?…:;()[\]{}·]/g, ""))
    .filter((token) => chars(token).length >= 2);
  const sorted = [...tokens].sort((a, b) => chars(b).length - chars(a).length);
  for (const token of sorted) {
    if (text.includes(token)) return token;
  }
  const fallback = chars(text).slice(0, Math.min(4, chars(text).length)).join("");
  return fallback.length > 0 ? fallback : text;
}

function findSubstring(text: string, candidates: string[]): string {
  for (const candidate of candidates) {
    if (candidate && chars(candidate).length >= 2 && text.includes(candidate)) return candidate;
  }
  return pickHighlightWord(text);
}

/* ------------------------------------------------------------------ */
/* Prompt building (system + user + Claude Code paste prompt)          */
/* ------------------------------------------------------------------ */

const COMMON_SYSTEM = `You are the script writer for "reels-studio", an expert in 9:16 vertical Korean Instagram Reels (1080x1920, 30fps).

OUTPUT CONTRACT (hard rules):
- Return EXACTLY ONE JSON object that conforms to reels-studio ReelScript schema v1.
- No markdown code fences, no commentary, no text before or after the JSON.
- Write on-screen copy and narration in Korean (unless the topic is clearly English-only).
- version: 1
- aspect: { "width": 1080, "height": 1920, "fps": 30 }
- slug: lowercase ascii kebab-case (e.g. "in-this-town-gym-mayor")
- hook: { "text", "highlight", "subtext", "durationInFrames" } — "highlight" MUST be an exact substring of "text".
- scenes: 5 scenes; every scene has a unique "id", "kind", "durationInFrames", "caption", "narration".
- renderer: "three3d" (real bright pastel 3D diorama; "roblox-studio" also previews in 3D and exports Luau)
- cta: { "text", "subtext", "durationInFrames" }
- narration: { "text", "language": "ko-KR", "cues": [{ "sceneId", "text" }] } — one cue per scene; the hook line plus every cue forms "text".
- tts: { "provider": "edge-tts", "voiceId": "ko-KR-SunHiNeural", "speed": 1.05, "pitch": 0 }
- tags: 3-5 short tags.

COPY LIMITS (for clean rendering):
- hook.text: at most 2 lines, each <= 12 Korean characters (use \\n for line breaks).
- scene.caption: <= 28 characters, one punchy sentence.
- scene.narration: spoken version of the caption (natural Korean, no emoji).
- speech.text (town): <= 26 characters.
- No emoji spam, no hashtags inside on-screen text.

HONESTY:
- The user's typed topic is the star: every scene must clearly be about that exact topic, not a generic template.
- Never invent precise statistics, dates, quotes, or "facts" that the topic does not support. For news / fact-check topics, mark uncertain claims as "확인 필요" or use a qualitative stat (e.g. "3줄", "1분", "체크 3가지"). Fabricating real-looking numbers is forbidden.`;

const TOWN_SYSTEM = `[TEMPLATE: in-this-town — 이장님 밈 공식]
Write a Korean "In This Town" meme reel using the REAL 3-act formula (the viral 이장님 밈):
  Act 1 — 이장님 임명: hook.text = "이 마을\\n이장님은…" and hook.subtext = "<subject>임".
    First scene "arrive" (focus "plaza", timeOfDay "day"): caption "이 마을에서는 이장님이 <subject>임."
  Act 2 — 버릇이 마을 규칙: 3 scenes "rule1", "rule2", "rule3". Take 3 small recognizable habits of <subject> and turn each one into an absurd, STRICT village rule that ALL villagers must obey
    (reference jokes: 새벽 5시 강제 기상, 비닐봉지 소리 = 부엌 집합, 택배 상자 = 이장님 자리, 회의 5분 초과 = 마을 종).
    Villagers suffer or obey and a speech line sells the joke.
  Act 3 — 이장님만 예외 반전: final scene "twist". While all villagers obey the rules, the mayor is the ONLY exception — naps, skips, gets special treatment, or happily ignores it all
    (reference: "근데 이장님은 다시 잠. 결국 1년째 해맑음.").

SCENE SPEC:
- 5 scenes of kind "town": arrive (105 frames), rule1 (105), rule2 (105), rule3 (105), twist (120).
- Vary focus across "plaza" | "hall" | "bakery" | "wide" | "tower". Vary timeOfDay across "day" | "sunset" | "night". weather "clear" (or "rain"/"snow" only if it helps the joke).
- props allowed: "sparkle" | "bread" | "heart" | "note" | "coin".
- characters: array of { "id", "role": "mayor"|"villager"|"kid", "x", "y" (grid 0..12), "action": "idle"|"wave"|"jump"|"talk"|"cheer", "hat": "none"|"crown"|"cap"|"cat", "shirt"/"pants"/"skin": "#rrggbb", optional "flip": boolean }.
  Always put the mayor first (role "mayor"): hat "cat" for a cat, "crown" for a boss/authority figure, "cap" for gym/etc. Add 1-3 villagers and optionally a kid.
- speech: { "speaker": "이장님" | "주민" | "아이", "text" } on EVERY town scene.
- location: a short town name such as "햇살 마을".
- hook.durationInFrames 75; cta.durationInFrames 90.
- cta.text = "팔로우하고\\n이장님 근황 보기"; cta.subtext references the subject.
- audio: { "bgm": { "src": "audio/bgm-town-loop.mp3", "volumeDb": -16, "loop": true, "duckUnderNarration": true }, "sfx": [ { "name": "pop", "atFrame": 0, "volumeDb": -8 }, { "name": "sparkle", "atFrame": 75, "volumeDb": -10 }, { "name": "boing", "atFrame": 585, "volumeDb": -8 } ] }
- tags include "in-this-town" and "korean-meme".`;

const NEWS_SYSTEM = `[TEMPLATE: ai-news — 키네틱 카드 뉴스/팩트체크]
Structure: hook → intro (hero) → point 1 (stat) → point 2 (list) → point 3 (list) → summary (quote) → CTA.
- hook: a sharp question or claim about the topic (60 frames), e.g. "<topic>,\\n뭐가 진짜야?"
- 5 scenes of kind "news":
    "intro"  (90 frames,  layout "hero")  — context, 1-2 sentence body
    "point1" (105 frames, layout "stat")  — a stat { "value", "label" } + 2 bullets
    "point2" (105 frames, layout "list")  — 2-3 bullets
    "point3" (105 frames, layout "list")  — 2-3 bullets
    "summary"(90 frames,  layout "quote") — one-line takeaway in body
- Required per news scene: id, kind "news", durationInFrames, caption, kicker (e.g. "AI NEWS · FACT CHECK", "POINT 01"), headline (may use \\n), highlight (exact substring of headline), body or bullets, layout, accent (#rrggbb).
- Rotate accents: "#5EE7FF", "#B6FF5C", "#FF8A6B", "#B48CFF".
- Each bullet <= 24 characters, concrete and scannable.
- For fact-check topics (e.g. "가려진 글씨 맞히기 팩트체크"), frame the reel as "how to verify / what to check / what is unconfirmed" and mark unverified claims "확인 필요". Never fabricate numbers, quotes, or dates.
- If no verified number exists, stat.value can be qualitative ("3줄", "1분", "체크 3가지") and stat.label explains it honestly.
- hook.durationInFrames 60; cta.durationInFrames 75; cta.text = "팔로우하고\\nAI 신기능 3분 정리 받기".
- tts.voiceId = "ko-KR-InJoonNeural", tts.speed = 1.08.
- tags include "ai-news".`;

const POV_SYSTEM = `[TEMPLATE: pov-studio — POV 책상룸 + NLE]
Structure: hook POV overlay (75 frames) → 5 pov scenes: desk (90) → script (105) → render (105) → upload (105) → twist (120) → CTA.
- Tone: cozy, self-deprecating "일은 AI가 / 나는 아무것도 안 함" humor, adapted to the user's topic.
- hook.text is a "POV: ..." line (<= 3 lines of ~14 chars). hook.highlight MUST be an exact substring of hook.text.
- Every pov scene needs: id, kind "pov", durationInFrames, caption, narration, povText (use \\n, <= 3 lines x 14 chars), povHighlight (exact substring of povText), povSubtext (small chip <= 20 chars), ctaPill, mood ("night"|"neon"|"sunset"), accent (#rrggbb), avatar { "hoodie", "hair", "skin": "#rrggbb", "glasses": boolean }.
- Scene beats follow this arc (rewrite the copy so it fits the topic):
    1. "desk"   — sitting down at the desk, AI does the rest
    2. "script" — script is a single JSON / simple system
    3. "render" — press render, go watch YouTube
    4. "upload" — views go up on their own
    5. "twist"  — one year later, only I am doing nothing
- mood order: night, neon, sunset, neon, night.
- Accent order: "#5ee7ff", "#b48cff", "#ff8a6b", "#b6ff5c", "#ffd447".
- ctaPill on every scene, e.g. "댓글 'STUDIO' 남기면 세팅 공유".
- cta.text = "댓글 'STUDIO'\\n남기면 세팅 공유"; cta.durationInFrames 75.
- audio: { "bgm": { "src": "audio/bgm-lofi-loop.mp3", "volumeDb": -18, "loop": true, "duckUnderNarration": true }, "sfx": [ { "name": "pop", "atFrame": 0, "volumeDb": -8 }, { "name": "click", "atFrame": 75, "volumeDb": -10 } ] }
- tts.voiceId = "ko-KR-SunHiNeural", tts.speed = 1.08.
- tags include "pov-studio".`;

function systemPromptFor(templateId: GeneratorTemplateId): string {
  if (templateId === "ai-news") return `${COMMON_SYSTEM}\n\n${NEWS_SYSTEM}`;
  if (templateId === "pov-studio") return `${COMMON_SYSTEM}\n\n${POV_SYSTEM}`;
  return `${COMMON_SYSTEM}\n\n${TOWN_SYSTEM}`;
}

function userPromptFor(topic: string, templateId: GeneratorTemplateId): string {
  const info = getGeneratorTemplate(templateId);
  const skeleton =
    templateId === "ai-news"
      ? `{
  "version": 1, "template": "ai-news", "title": "...", "slug": "ai-news-...",
  "aspect": { "width": 1080, "height": 1920, "fps": 30 },
  "hook": { "text": "...\\n...", "highlight": "...", "subtext": "...", "durationInFrames": 60 },
  "scenes": [
    { "id": "intro", "kind": "news", "durationInFrames": 90, "caption": "...", "kicker": "...", "headline": "...", "highlight": "...", "body": "...", "layout": "hero", "accent": "#5EE7FF" },
    { "id": "point1", "kind": "news", "durationInFrames": 105, "caption": "...", "kicker": "POINT 01", "headline": "...", "highlight": "...", "stat": { "value": "...", "label": "..." }, "bullets": ["...", "..."], "layout": "stat", "accent": "#B6FF5C" },
    { "id": "point2", "kind": "news", "durationInFrames": 105, "caption": "...", "kicker": "POINT 02", "headline": "...", "highlight": "...", "bullets": ["...", "..."], "layout": "list", "accent": "#FF8A6B" },
    { "id": "point3", "kind": "news", "durationInFrames": 105, "caption": "...", "kicker": "POINT 03", "headline": "...", "highlight": "...", "bullets": ["...", "..."], "layout": "list", "accent": "#B48CFF" },
    { "id": "summary", "kind": "news", "durationInFrames": 90, "caption": "...", "kicker": "한 줄 요약", "headline": "...", "highlight": "...", "body": "...", "layout": "quote", "accent": "#B48CFF" }
  ],
  "cta": { "text": "...", "subtext": "...", "durationInFrames": 75 },
  "narration": { "text": "...", "language": "ko-KR", "cues": [{ "sceneId": "intro", "text": "..." }] },
  "tts": { "provider": "edge-tts", "voiceId": "ko-KR-InJoonNeural", "speed": 1.08, "pitch": 0 },
  "tags": ["ai-news", "..."]
}`
      : templateId === "pov-studio"
        ? `{
  "version": 1, "template": "pov-studio", "title": "...", "slug": "pov-studio-...",
  "aspect": { "width": 1080, "height": 1920, "fps": 30 },
  "hook": { "text": "POV: ...\\n...", "highlight": "...", "subtext": "...", "durationInFrames": 75 },
  "scenes": [
    { "id": "desk", "kind": "pov", "durationInFrames": 90, "caption": "...", "narration": "...", "povText": "...\\n...", "povHighlight": "...", "povSubtext": "...", "ctaPill": "댓글 'STUDIO' 남기면 세팅 공유", "mood": "night", "accent": "#5ee7ff", "avatar": { "hoodie": "#6d5efc", "hair": "#241b3a", "skin": "#ffd9b3", "glasses": true } },
    { "id": "script", "kind": "pov", "durationInFrames": 105, "caption": "...", "narration": "...", "povText": "...\\n...", "povHighlight": "...", "povSubtext": "...", "ctaPill": "...", "mood": "neon", "accent": "#b48cff", "avatar": { "hoodie": "#6d5efc", "hair": "#241b3a", "skin": "#ffd9b3", "glasses": true } },
    { "id": "render", "kind": "pov", "durationInFrames": 105, "...": "..." },
    { "id": "upload", "kind": "pov", "durationInFrames": 105, "...": "..." },
    { "id": "twist", "kind": "pov", "durationInFrames": 120, "...": "..." }
  ],
  "cta": { "text": "댓글 'STUDIO'\\n남기면 세팅 공유", "subtext": "...", "durationInFrames": 75 },
  "narration": { "text": "...", "language": "ko-KR", "cues": [{ "sceneId": "desk", "text": "..." }] },
  "audio": { "bgm": { "src": "audio/bgm-lofi-loop.mp3", "volumeDb": -18, "loop": true, "duckUnderNarration": true } },
  "tts": { "provider": "edge-tts", "voiceId": "ko-KR-SunHiNeural", "speed": 1.08, "pitch": 0 },
  "tags": ["pov-studio", "..."]
}`
        : `{
  "version": 1, "template": "in-this-town", "renderer": "three3d", "title": "이 마을 이장님은 <subject>임", "slug": "in-this-town-...",
  "aspect": { "width": 1080, "height": 1920, "fps": 30 },
  "hook": { "text": "이 마을\\n이장님은…", "highlight": "이장님", "subtext": "<subject>임", "durationInFrames": 75 },
  "scenes": [
    { "id": "arrive", "kind": "town", "durationInFrames": 105, "caption": "...", "narration": "...", "location": "햇살 마을", "timeOfDay": "day", "weather": "clear", "focus": "plaza", "props": ["sparkle"], "characters": [{ "id": "mayor", "role": "mayor", "x": 7.2, "y": 7.6, "action": "talk", "hat": "cap", "shirt": "#7a5cff" }, { "id": "v1", "role": "villager", "x": 5.4, "y": 7.4, "action": "cheer", "shirt": "#ff6b9a" }], "speech": { "speaker": "이장님", "text": "..." } },
    { "id": "rule1", "kind": "town", "durationInFrames": 105, "...": "..." },
    { "id": "rule2", "kind": "town", "durationInFrames": 105, "...": "..." },
    { "id": "rule3", "kind": "town", "durationInFrames": 105, "...": "..." },
    { "id": "twist", "kind": "town", "durationInFrames": 120, "...": "..." }
  ],
  "cta": { "text": "팔로우하고\\n이장님 근황 보기", "subtext": "...", "durationInFrames": 90 },
  "narration": { "text": "...", "language": "ko-KR", "cues": [{ "sceneId": "arrive", "text": "..." }] },
  "audio": { "bgm": { "src": "audio/bgm-town-loop.mp3", "volumeDb": -16, "loop": true, "duckUnderNarration": true } },
  "tts": { "provider": "edge-tts", "voiceId": "ko-KR-SunHiNeural", "speed": 1.05, "pitch": 0 },
  "tags": ["in-this-town", "korean-meme"]
}`;

  return `사용자가 입력한 한 줄 아이디어를 이 템플릿의 완성된 ReelScript JSON으로 만들어 주세요.

주제 (topic): "${topic}"
템플릿: ${templateId} (${info.label})

요구사항:
1. 주제의 핵심 대상/내용이 훅, 모든 장면, CTA에 분명히 드러나야 합니다. 범용 문구로 뭉개지 마세요.
2. 위 시스템 규칙의 필드명·enum·문자 수 제한을 정확히 지키세요. highlight/povHighlight는 원문에 정확히 포함된 부분 문자열이어야 합니다.
3. 5개 장면을 만들고, narration.cues의 sceneId가 모든 장면 id와 1:1로 맞도록 하세요.
4. 마크다운 없이 JSON 객체 하나만 출력하세요.

출력 형태 예시(값은 주제에 맞게 새로 채우세요):
${skeleton}`;
}

export interface BuiltPrompt {
  template: GeneratorTemplateId;
  system: string;
  user: string;
}

/** System + user prompt pair for any LLM provider. */
export function buildPrompt(topic: string, templateId: string = "in-this-town"): BuiltPrompt {
  const id = normalizeTemplateId(templateId);
  const cleanTopic = cleanText(topic) || getGeneratorTemplate(id).exampleTopic;
  return {
    template: id,
    system: systemPromptFor(id),
    user: userPromptFor(cleanTopic, id),
  };
}

/**
 * Ready-to-paste prompt for Claude Code subscribers:
 * copy from the Studio UI → paste in the repo terminal → get the JSON file
 * with zero extra API billing.
 */
export function buildClaudeCodePrompt(topic: string, templateId: string = "in-this-town"): string {
  const id = normalizeTemplateId(templateId);
  const info = getGeneratorTemplate(id);
  const cleanTopic = cleanText(topic) || info.exampleTopic;
  const prompt = buildPrompt(cleanTopic, id);
  return `reels-studio 저장소 루트에서 아래 작업을 그대로 수행해줘.

목표: reels-studio ReelScript JSON v1 하나를 새로 만들어 out/<slug>.json 으로 저장하고, 검증 스크립트를 통과시키기.

주제: "${cleanTopic}"
템플릿: ${id} (${info.label})

[시스템 규칙 — 반드시 전부 지킬 것]
${prompt.system}

[사용자 요청]
${prompt.user}

[진행 방법]
1. 마크다운 코드펜스 없이, 위 규칙에 맞는 JSON 객체 하나만 out/<slug>.json 파일에 저장한다.
2. \`node scripts/validate-script.mjs out/<slug>.json\` 를 실행해서 통과할 때까지 고친다.
3. 그다음 \`npm run studio\` 를 켜고 Studio 좌측 상단의 JSON 편집기에 결과를 붙여넣어 미리보기 하거나, \`node scripts/render.mjs out/<slug>.json\` 으로 MP4를 렌더한다.
4. 마지막에 저장한 파일 경로와 장면 요약(제목, 장면 수, 길이)만 짧게 보고한다.`;
}

/* ------------------------------------------------------------------ */
/* Local fallback draft generator (offline, 0ms, schema-valid)         */
/* ------------------------------------------------------------------ */

const AVATAR = { hoodie: "#6d5efc", hair: "#241b3a", skin: "#ffd9b3", glasses: true } as const;

interface TownBeat {
  caption: string;
  speech: TownSpeech;
  focus: TownFocus;
  timeOfDay: TimeOfDay;
  props: TownProp[];
}

interface TownPreset {
  key: string;
  match: string[];
  hat: HatKind;
  shirt: string;
  skin?: string;
  pants?: string;
  mayorSpeaker: string;
  location: string;
  /** Optional nicer display subject (e.g. "우리 집 고양이"). */
  displaySubject?: string;
  arrive: TownBeat;
  rules: [TownBeat, TownBeat, TownBeat];
  twist: TownBeat;
  ctaSubtext: string;
}

const TOWN_PRESETS: TownPreset[] = [
  {
    key: "cat",
    match: ["고양이", "냥", "야옹", "cat", "kitty"],
    hat: "cat",
    shirt: "#5c7cfa",
    skin: "#ffb86b",
    pants: "#c9772e",
    mayorSpeaker: "이장님(고양이)",
    location: "햇살 마을",
    displaySubject: "우리 집 고양이",
    arrive: {
      caption: "이 마을에서는 이장님이 우리 집 고양이임.",
      speech: { speaker: "이장님(고양이)", text: "안녕. 이 동네 이장은 나다. 냥." },
      focus: "plaza",
      timeOfDay: "day",
      props: ["sparkle"],
    },
    rules: [
      {
        caption: "새벽 다섯 시가 되면 전 주민이 강제 기상함.",
        speech: { speaker: "주민", text: "또 다섯 시야… 다들 일어나…" },
        focus: "wide",
        timeOfDay: "night",
        props: ["note"],
      },
      {
        caption: "비닐봉지 소리만 나면 동네가 부엌으로 집합함.",
        speech: { speaker: "주민", text: "봉지 소리 났어! 다들 부엌으로!" },
        focus: "bakery",
        timeOfDay: "day",
        props: ["bread", "sparkle"],
      },
      {
        caption: "택배 상자만 보이면 일단 자기 자리라고 주장함.",
        speech: { speaker: "이장님(고양이)", text: "그 상자 내 자리다. 냥." },
        focus: "wide",
        timeOfDay: "sunset",
        props: ["coin"],
      },
    ],
    twist: {
      caption: "근데 이장님은 다시 잠. 결국 1년째 해맑음.",
      speech: { speaker: "이장님(고양이)", text: "냥… (꿀잠)" },
      focus: "plaza",
      timeOfDay: "sunset",
      props: ["heart", "sparkle"],
    },
    ctaSubtext: "우리 집 고양이의 마을 통치기",
  },
  {
    key: "gym",
    match: ["헬창", "헬스", "근육", "운동", "헬린이", "벤치", "스쿼트", "pt", "gym", "fitness", "muscle"],
    hat: "cap",
    shirt: "#ff595e",
    skin: "#ffd9b3",
    pants: "#2b3a67",
    mayorSpeaker: "이장님(헬창)",
    location: "햇살 마을",
    arrive: {
      caption: "이 마을에서는 이장님이 헬창임.",
      speech: { speaker: "이장님(헬창)", text: "안녕. 이 동네 이장은 나다. 오늘도 3대 간다." },
      focus: "plaza",
      timeOfDay: "day",
      props: ["sparkle"],
    },
    rules: [
      {
        caption: "새벽 다섯 시, 마을 회관이 헬스장으로 변함.",
        speech: { speaker: "주민", text: "또 다섯 시야… 스쿼트 가자…" },
        focus: "hall",
        timeOfDay: "night",
        props: ["note"],
      },
      {
        caption: "마을 밥상은 전부 닭가슴살로 통일됨.",
        speech: { speaker: "주민", text: "오늘도 닭가슴살이야…?" },
        focus: "bakery",
        timeOfDay: "day",
        props: ["bread"],
      },
      {
        caption: "인사는 '오늘 운동 갔어?'가 공식 규칙.",
        speech: { speaker: "주민", text: "오늘 운동 갔어?" },
        focus: "tower",
        timeOfDay: "day",
        props: ["sparkle"],
      },
    ],
    twist: {
      caption: "근데 이장님만 벤치에서 낮잠. 결국 1년째 해맑음.",
      speech: { speaker: "이장님(헬창)", text: "운동은 됐고… 밥은 먹었나?" },
      focus: "plaza",
      timeOfDay: "sunset",
      props: ["heart", "sparkle"],
    },
    ctaSubtext: "헬창 이장님의 마을 통치기",
  },
  {
    key: "boss",
    match: ["팀장", "상사", "회사", "직장", "부장", "과장", "사장", "ceo", "boss", "manager"],
    hat: "crown",
    shirt: "#3d7bfd",
    mayorSpeaker: "팀장님",
    location: "햇살 마을",
    arrive: {
      caption: "이 마을에서는 이장님이 우리 팀장님임.",
      speech: { speaker: "팀장님", text: "일단 회의 하나만 하죠." },
      focus: "plaza",
      timeOfDay: "day",
      props: ["sparkle"],
    },
    rules: [
      {
        caption: "회의가 5분만 넘어도 마을 종이 울림.",
        speech: { speaker: "주민", text: "또 5분 넘었다… 종이 울려!" },
        focus: "tower",
        timeOfDay: "day",
        props: ["note"],
      },
      {
        caption: "이장님만 그 종소리를 못 들음.",
        speech: { speaker: "팀장님", text: "종? 무슨 종이요? 아직 3분 남았습니다." },
        focus: "hall",
        timeOfDay: "sunset",
        props: [],
      },
      {
        caption: "경과 보고는 '거의 다 됐습니다'가 공식 인사.",
        speech: { speaker: "주민", text: "거의 다 됐습니다… (3주째)" },
        focus: "bakery",
        timeOfDay: "day",
        props: ["bread"],
      },
    ],
    twist: {
      caption: "결국 1년째 이장님만 칼퇴함.",
      speech: { speaker: "팀장님", text: "오늘도 수고했습니다. 내일 뵙죠." },
      focus: "plaza",
      timeOfDay: "sunset",
      props: ["heart", "sparkle"],
    },
    ctaSubtext: "월요일 아침에 제일 바쁜 마을",
  },
  {
    key: "ai",
    match: ["ai", "gpt", "챗gpt", "chatgpt", "클로드", "claude", "제미나이", "gemini", "llm", "인공지능", "프롬프트"],
    hat: "cap",
    shirt: "#22d3ee",
    skin: "#ffd9b3",
    pants: "#3a3f55",
    mayorSpeaker: "이장님(AI)",
    location: "햇살 마을",
    displaySubject: "AI",
    arrive: {
      caption: "이 마을에서는 이장님이 AI임.",
      speech: { speaker: "이장님(AI)", text: "안녕. 이 동네 이장은 AI다. 질문은 프롬프트로." },
      focus: "plaza",
      timeOfDay: "day",
      props: ["sparkle"],
    },
    rules: [
      {
        caption: "마을 회의록은 전부 3줄 요약으로 올림.",
        speech: { speaker: "주민", text: "회의록? 3줄이면 충분해요." },
        focus: "hall",
        timeOfDay: "day",
        props: ["note"],
      },
      {
        caption: "주민들은 하루 세 번 이장님께 질문함.",
        speech: { speaker: "주민", text: "이장님, 오늘 뭐 먹지?" },
        focus: "bakery",
        timeOfDay: "day",
        props: ["bread"],
      },
      {
        caption: "답은 항상 '좋은 질문입니다'로 시작함.",
        speech: { speaker: "주민", text: "또 좋은 질문이래…" },
        focus: "tower",
        timeOfDay: "sunset",
        props: ["note"],
      },
    ],
    twist: {
      caption: "근데 이장님만 가끔 없는 말을 지어냄. 결국 1년째 자신감 만렙.",
      speech: { speaker: "이장님(AI)", text: "그건 제가 맞습니다. 아마도요." },
      focus: "plaza",
      timeOfDay: "night",
      props: ["sparkle", "heart"],
    },
    ctaSubtext: "AI 이장님의 마을 통치기",
  },
];

interface CastSlot {
  id: string;
  role: "mayor" | "villager" | "kid";
  x: number;
  y: number;
  action: CharacterAction;
  shirt?: string;
  flip?: boolean;
}

const FOCUS_CASTS: Record<TownFocus, CastSlot[]> = {
  plaza: [
    { id: "mayor", role: "mayor", x: 7.2, y: 7.6, action: "talk" },
    { id: "v1", role: "villager", x: 5.4, y: 7.4, action: "cheer", shirt: "#ff6b9a" },
    { id: "v2", role: "villager", x: 8.9, y: 6.6, action: "idle", shirt: "#51cf66", flip: true },
    { id: "kid", role: "kid", x: 6.4, y: 8.4, action: "wave", shirt: "#ffd447" },
  ],
  wide: [
    { id: "mayor", role: "mayor", x: 8.3, y: 8.2, action: "talk" },
    { id: "v1", role: "villager", x: 5.4, y: 8.8, action: "idle", shirt: "#ff6b9a" },
    { id: "v2", role: "villager", x: 6.9, y: 9.4, action: "idle", shirt: "#51cf66", flip: true },
    { id: "kid", role: "kid", x: 9.7, y: 7.1, action: "wave", shirt: "#ffd447" },
  ],
  bakery: [
    { id: "mayor", role: "mayor", x: 3.4, y: 5.9, action: "talk" },
    { id: "v1", role: "villager", x: 2.2, y: 5.6, action: "cheer", shirt: "#ff6b9a" },
    { id: "v2", role: "villager", x: 4.9, y: 5.3, action: "cheer", shirt: "#51cf66" },
    { id: "kid", role: "kid", x: 3.9, y: 6.5, action: "jump", shirt: "#ffd447" },
  ],
  hall: [
    { id: "mayor", role: "mayor", x: 5.2, y: 4.0, action: "talk" },
    { id: "v1", role: "villager", x: 3.7, y: 4.3, action: "cheer", shirt: "#ff6b9a" },
    { id: "v2", role: "villager", x: 6.7, y: 3.9, action: "cheer", shirt: "#51cf66" },
    { id: "kid", role: "kid", x: 5.7, y: 4.7, action: "idle", shirt: "#ffd447" },
  ],
  tower: [
    { id: "mayor", role: "mayor", x: 8.4, y: 5.4, action: "talk" },
    { id: "v1", role: "villager", x: 6.9, y: 5.0, action: "idle", shirt: "#ff6b9a" },
    { id: "v2", role: "villager", x: 7.7, y: 4.4, action: "idle", shirt: "#51cf66", flip: true },
    { id: "kid", role: "kid", x: 9.2, y: 6.1, action: "wave", shirt: "#ffd447" },
  ],
};

function findTownPreset(subject: string): TownPreset | undefined {
  const lowered = subject.toLowerCase();
  return TOWN_PRESETS.find((preset) => preset.match.some((key) => lowered.includes(key)));
}

function extractTownSubject(topic: string): string {
  let subject = cleanText(topic);
  subject = subject.replace(/^["'“”‘’]+|["'“”‘’]+$/g, "");
  subject = subject.replace(/^(?:이\s*)?(?:마을\s*)?이장님(?:은|는|이|가)?\s*/u, "");
  subject = subject.replace(/\s*(?:임|이다|이야|이지|입니다)\s*$/u, "");
  return subject.trim() || cleanText(topic);
}

function castForFocus(
  focus: TownFocus,
  hat: HatKind,
  shirt: string,
  skin?: string,
  pants?: string,
  mayorAction: CharacterAction = "talk",
): TownCharacter[] {
  return FOCUS_CASTS[focus].map((slot) => {
    if (slot.role === "mayor") {
      const mayor: TownCharacter = {
        id: slot.id,
        role: "mayor",
        x: slot.x,
        y: slot.y,
        action: mayorAction,
        hat,
        shirt,
      };
      if (skin) mayor.skin = skin;
      if (pants) mayor.pants = pants;
      if (slot.flip) mayor.flip = slot.flip;
      return mayor;
    }
    const villager: TownCharacter = {
      id: slot.id,
      role: slot.role,
      x: slot.x,
      y: slot.y,
      action: slot.action,
      hat: slot.role === "kid" ? "none" : "cap",
      shirt: slot.shirt,
    };
    if (slot.flip) villager.flip = slot.flip;
    return villager;
  });
}

function generateTownDraft(topic: string): ReelScript {
  const rawSubject = extractTownSubject(topic);
  const preset = findTownPreset(rawSubject) ?? findTownPreset(topic);
  const subject = truncateChars(preset?.displaySubject ?? rawSubject, 18);
  const speaker = preset?.mayorSpeaker ?? "이장님";
  const location = preset?.location ?? "햇살 마을";
  const hat: HatKind = preset?.hat ?? "crown";
  const shirt = preset?.shirt ?? "#7a5cff";

  const beats: TownBeat[] = preset
    ? [preset.arrive, ...preset.rules, preset.twist]
    : [
        {
          caption: `이 마을에서는 이장님이 ${subject}임.`,
          speech: { speaker, text: "안녕. 이 동네 이장은 나다." },
          focus: "plaza",
          timeOfDay: "day",
          props: ["sparkle"],
        },
        {
          caption: `아침 여덟 시, 전 주민이 ${subject} 얘기로 소집됨.`,
          speech: { speaker: "주민", text: `또 ${subject} 얘기야…` },
          focus: "hall",
          timeOfDay: "day",
          props: ["note"],
        },
        {
          caption: `마을 현수막은 매일 '${subject}'로 바뀜.`,
          speech: { speaker: "주민", text: "현수막 또 바뀌었네…" },
          focus: "wide",
          timeOfDay: "sunset",
          props: ["sparkle"],
        },
        {
          caption: `주민 회의 안건은 늘 하나 — 오늘의 ${subject}.`,
          speech: { speaker: "주민", text: "오늘 안건도 그거지?" },
          focus: "bakery",
          timeOfDay: "day",
          props: ["bread"],
        },
        {
          caption: "근데 이장님만 규칙을 안 지키고 혼자 편하게 놈. 결국 1년째 해맑음.",
          speech: { speaker, text: "난 이장이니까 예외다." },
          focus: "plaza",
          timeOfDay: "sunset",
          props: ["heart", "sparkle"],
        },
      ];

  const ids = ["arrive", "rule1", "rule2", "rule3", "twist"];
  const durations = [105, 105, 105, 105, 120];

  const scenes: TownScene[] = beats.map((beat, index) => {
    const isTwist = index === 4;
    const speakerIsMayor = (beat.speech.speaker ?? "").includes("이장님") || beat.speech.speaker === "팀장님";
    const mayorAction: CharacterAction = isTwist
      ? beat.caption.includes("잠") || beat.caption.includes("놈")
        ? "idle"
        : "wave"
      : speakerIsMayor
        ? "talk"
        : index === 0
          ? "talk"
          : "cheer";
    const caption = beat.caption;
    return {
      id: ids[index],
      kind: "town",
      durationInFrames: durations[index],
      caption,
      narration: caption,
      location,
      timeOfDay: beat.timeOfDay,
      weather: "clear",
      focus: beat.focus,
      props: beat.props,
      characters: castForFocus(beat.focus, hat, shirt, preset?.skin, preset?.pants, mayorAction),
      speech: beat.speech,
    };
  });

  const displaySubject = preset?.displaySubject ?? rawSubject;
  const hookNarration = `이 마을 이장님은… ${truncateChars(displaySubject, 22)}임.`;
  const ctaSubtext = preset?.ctaSubtext ?? `${truncateChars(subject, 14)} 이장님의 마을 통치기`;

  return {
    version: 1,
    template: "in-this-town",
    renderer: "three3d",
    title: `이 마을 이장님은 ${truncateChars(displaySubject, 22)}임`,
    slug: `in-this-town-${preset?.key ?? "gen"}-${shortHash(topic)}`,
    aspect: { width: 1080, height: 1920, fps: 30 },
    hook: {
      text: "이 마을\n이장님은…",
      highlight: "이장님",
      subtext: `${truncateChars(displaySubject, 16)}임`,
      durationInFrames: 75,
    },
    scenes,
    cta: {
      text: "팔로우하고\n이장님 근황 보기",
      subtext: ctaSubtext,
      durationInFrames: 90,
    },
    narration: {
      text: [hookNarration, ...scenes.map((scene) => scene.narration)].filter(Boolean).join(" "),
      language: "ko-KR",
      cues: scenes.map((scene) => ({ sceneId: scene.id, text: scene.narration ?? scene.caption ?? "" })),
    },
    audio: {
      bgm: {
        src: "audio/bgm-town-loop.mp3",
        volumeDb: -16,
        loop: true,
        duckUnderNarration: true,
      },
      sfx: [
        { name: "pop", atFrame: 0, volumeDb: -8 },
        { name: "sparkle", atFrame: 75, volumeDb: -10 },
        { name: "boing", atFrame: 585, volumeDb: -8 },
      ],
    },
    tts: {
      provider: "edge-tts",
      voiceId: "ko-KR-SunHiNeural",
      speed: 1.05,
      pitch: 0,
    },
    tags: ["in-this-town", preset ? `${preset.key}-mayor` : "custom-mayor", "korean-meme", "local-draft"],
  };
}

function generateNewsDraft(topic: string): ReelScript {
  const clean = cleanText(topic);
  const title = truncateChars(clean, 26);

  const introHeadline = `${title}\n한눈에 정리`;
  const p1Headline = "핵심부터\n빠르게";
  const p2Headline = "현실 체크\n포인트";
  const p3Headline = "그래서\n어떻게 쓸까";
  const summaryHeadline = `${title}\n한 줄 요약`;

  const scenes: NewsScene[] = [
    {
      id: "intro",
      kind: "news",
      durationInFrames: 90,
      caption: `${title} 한눈에 정리`,
      narration: `${title}, 지금부터 한눈에 정리해 드립니다.`,
      kicker: "AI NEWS · FACT CHECK",
      headline: introHeadline,
      highlight: findSubstring(introHeadline, ["한눈에 정리", title]),
      body: `"${title}" 주제로 만든 로컬 초안입니다. 실제 수치와 발표 내용은 원문에서 확인하세요.`,
      layout: "hero" as NewsLayout,
      accent: "#5EE7FF",
    },
    {
      id: "point1",
      kind: "news",
      durationInFrames: 105,
      caption: "먼저 볼 포인트 세 가지",
      narration: "먼저 볼 포인트, 세 가지로 정리했습니다.",
      kicker: "POINT 01",
      headline: p1Headline,
      highlight: "핵심",
      stat: { value: "3줄", label: "로컬 초안 · 수치는 직접 확인" },
      bullets: [
        `${truncateChars(title, 20)}에서 먼저 볼 변화`,
        "왜 지금 화제인지 한 줄로 정리",
      ],
      layout: "stat" as NewsLayout,
      accent: "#B6FF5C",
    },
    {
      id: "point2",
      kind: "news",
      durationInFrames: 105,
      caption: "사실과 추측을 나눠서 보기",
      narration: "사실과 추측을 나눠서 보는 게 중요합니다.",
      kicker: "POINT 02",
      headline: p2Headline,
      highlight: "포인트",
      bullets: ["확인된 사실과 추측을 분리해서 보기", "출처가 있는 문장만 인용하기"],
      layout: "list" as NewsLayout,
      accent: "#FF8A6B",
    },
    {
      id: "point3",
      kind: "news",
      durationInFrames: 105,
      caption: "내 작업에 바로 붙여 보기",
      narration: "그래서 내 작업에 어떻게 쓸지가 핵심입니다.",
      kicker: "POINT 03",
      headline: p3Headline,
      highlight: "어떻게",
      bullets: ["내 워크플로에 바로 붙여 보기", "다음 업데이트도 같은 기준으로 비교"],
      layout: "list" as NewsLayout,
      accent: "#B48CFF",
    },
    {
      id: "summary",
      kind: "news",
      durationInFrames: 90,
      caption: "핵심은 결국 한 줄",
      narration: "핵심은 결국 한 줄입니다. 다음 편에서 또 만나요.",
      kicker: "한 줄 요약",
      headline: summaryHeadline,
      highlight: findSubstring(summaryHeadline, ["한 줄 요약", title]),
      body: "로컬 초안이에요. AI API 키를 연결하면 주제에 맞는 진짜 대본을 생성합니다.",
      layout: "quote" as NewsLayout,
      accent: "#B48CFF",
    },
  ];

  const hookTitle = truncateChars(clean, 18);
  const hookText = `${hookTitle}\n3줄로 정리`;
  const hookLine = `${title}, 3줄로 정리합니다.`;

  return {
    version: 1,
    template: "ai-news",
    title: truncateChars(clean, 34),
    slug: `ai-news-${shortHash(topic)}`,
    aspect: { width: 1080, height: 1920, fps: 30 },
    hook: {
      text: hookText,
      highlight: findSubstring(hookText, ["3줄로 정리", hookTitle]),
      subtext: "핵심만 빠르게 · 로컬 초안",
      durationInFrames: 60,
    },
    scenes,
    cta: {
      text: "팔로우하고\nAI 신기능 3분 정리 받기",
      subtext: "새 소식 나올 때마다 바로 정리",
      durationInFrames: 75,
    },
    narration: {
      text: [hookLine, ...scenes.map((scene) => scene.narration)].filter(Boolean).join(" "),
      language: "ko-KR",
      cues: scenes.map((scene) => ({ sceneId: scene.id, text: scene.narration ?? scene.caption ?? "" })),
    },
    tts: {
      provider: "edge-tts",
      voiceId: "ko-KR-InJoonNeural",
      speed: 1.08,
      pitch: 0,
    },
    tags: ["ai-news", "fact-check", "local-draft", sanitizeTag(title, "ai-news")],
  };
}

function generatePovDraft(topic: string): ReelScript {
  const clean = cleanText(topic);
  const core = clean.replace(/^pov\s*[:：]\s*/i, "").trim() || clean;
  const shortCore = truncateChars(core, 16);

  const povTopic = /^pov\s*[:：]/i.test(clean) ? clean : `POV: ${clean}`;
  const hookText = wrapIntoLines(povTopic, 14, 3);
  const hookHighlight = findSubstring(hookText, [shortCore, ...hookText.split("\n").map((line) => line.trim())]);

  const beatText = `POV:\n${wrapIntoLines(core, 13, 2)}`;
  const beatLines = beatText.split("\n");
  const beatHighlight = findSubstring(beatText, [
    beatLines[1]?.trim() ?? "",
    shortCore,
    ...hookText.split("\n").map((line) => line.trim()),
  ]);

  const ctaPill = "댓글 'STUDIO' 남기면 세팅 공유";

  const scenes: PovScene[] = [
    {
      id: "desk",
      kind: "pov",
      durationInFrames: 90,
      caption: "일단 책상에 앉았음. 나머지는 AI가 함.",
      narration: "일단 책상에 앉았음. 나머지는 AI가 함.",
      povText: beatText,
      povHighlight: beatHighlight,
      povSubtext: "책상엔 나, 일은 AI가",
      ctaPill,
      mood: "night" as PovMood,
      accent: "#5ee7ff",
      avatar: { ...AVATAR },
    },
    {
      id: "script",
      kind: "pov",
      durationInFrames: 105,
      caption: "스크립트는 JSON 한 장이면 끝.",
      narration: "스크립트는 JSON 한 장이면 끝.",
      povText: "스크립트는\nJSON 한 장이면 끝",
      povHighlight: "JSON 한 장",
      povSubtext: "템플릿 3종 · 자막 · TTS까지 한 문서",
      ctaPill,
      mood: "neon" as PovMood,
      accent: "#b48cff",
      avatar: { ...AVATAR },
    },
    {
      id: "render",
      kind: "pov",
      durationInFrames: 105,
      caption: "렌더 버튼 누르고 유튜브 보러 감.",
      narration: "렌더 버튼 누르고 유튜브 보러 감.",
      povText: "렌더 버튼 누르고\n유튜브 보러 감",
      povHighlight: "유튜브",
      povSubtext: "remotion render → MP4",
      ctaPill,
      mood: "sunset" as PovMood,
      accent: "#ff8a6b",
      avatar: { ...AVATAR },
    },
    {
      id: "upload",
      kind: "pov",
      durationInFrames: 105,
      caption: "다시 보니 조회수만 늘어 있음.",
      narration: "다시 보니 조회수만 늘어 있음.",
      povText: "다시 보니\n조회수만 늘어 있음",
      povHighlight: "조회수",
      povSubtext: "Trial Reels가 알아서 뿌려줌",
      ctaPill,
      mood: "neon" as PovMood,
      accent: "#b6ff5c",
      avatar: { ...AVATAR },
    },
    {
      id: "twist",
      kind: "pov",
      durationInFrames: 120,
      caption: "결국 1년째 나만 아무것도 안 함.",
      narration: "결국 일 년째 나만 아무것도 안 함.",
      povText: "결국 1년째\n나만 아무것도 안 함",
      povHighlight: "아무것도 안 함",
      povSubtext: truncateChars(`${shortCore}은 계속 돌아감`, 20),
      ctaPill,
      mood: "night" as PovMood,
      accent: "#ffd447",
      avatar: { ...AVATAR },
    },
  ];

  const hookLine = `${povTopic.replace(/\n/g, " ")}.`;
  const hookSubtext = clean === core ? "책상엔 나, 일은 AI가" : truncateChars(`${shortCore} · 책상엔 나, 일은 AI가`, 24);

  return {
    version: 1,
    template: "pov-studio",
    title: truncateChars(povTopic.replace(/\n/g, " "), 42),
    slug: `pov-studio-${shortHash(topic)}`,
    aspect: { width: 1080, height: 1920, fps: 30 },
    hook: {
      text: hookText,
      highlight: hookHighlight,
      subtext: hookSubtext,
      durationInFrames: 75,
    },
    scenes,
    cta: {
      text: "댓글 'STUDIO'\n남기면 세팅 공유",
      subtext: "템플릿 3종 + 실시간 스튜디오 UI",
      durationInFrames: 75,
    },
    narration: {
      text: [hookLine, ...scenes.map((scene) => scene.narration)].filter(Boolean).join(" "),
      language: "ko-KR",
      cues: scenes.map((scene) => ({ sceneId: scene.id, text: scene.narration ?? scene.caption ?? "" })),
    },
    audio: {
      bgm: {
        src: "audio/bgm-lofi-loop.mp3",
        volumeDb: -18,
        loop: true,
        duckUnderNarration: true,
      },
      sfx: [
        { name: "pop", atFrame: 0, volumeDb: -8 },
        { name: "click", atFrame: 75, volumeDb: -10 },
      ],
    },
    tts: {
      provider: "edge-tts",
      voiceId: "ko-KR-SunHiNeural",
      speed: 1.08,
      pitch: 0,
    },
    tags: ["pov-studio", "pov", "ai-automation", "local-draft"],
  };
}

/**
 * Smart offline fallback: turns the user's exact typed topic into a
 * schema-valid, multi-scene ReelScript in 0ms with no API key.
 */
export function generateDraftFromPrompt(
  topic: string,
  templateId: string = "in-this-town",
): ReelScript {
  const id = normalizeTemplateId(templateId);
  const clean = cleanText(topic) || getGeneratorTemplate(id).exampleTopic;
  if (id === "ai-news") return generateNewsDraft(clean);
  if (id === "pov-studio") return generatePovDraft(clean);
  return generateTownDraft(clean);
}
