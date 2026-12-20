/**
 * reels-studio — universal ReelScript schema (v1)
 *
 * A single JSON document describes one 9:16 vertical Reel:
 * hook → scenes → CTA, plus narration, captions, audio hints and optional
 * provider settings. Templates read the same document, so a script can be
 * re-rendered with another template without editing a frame.
 *
 * This file is dependency-free and safe to import from plain Node (.mjs)
 * scripts — Node >= 24 strips the types natively.
 */

export const SCHEMA_VERSION = 1 as const;

export const DEFAULT_ASPECT = { width: 1080, height: 1920, fps: 30 } as const;

/* ------------------------------------------------------------------ */
/* Enumerations                                                        */
/* ------------------------------------------------------------------ */

export const TIME_OF_DAY = ["day", "sunset", "night"] as const;
export type TimeOfDay = (typeof TIME_OF_DAY)[number];

export const WEATHER = ["clear", "rain", "snow"] as const;
export type Weather = (typeof WEATHER)[number];

export const TOWN_FOCUS = ["wide", "hall", "bakery", "plaza", "tower"] as const;
export type TownFocus = (typeof TOWN_FOCUS)[number];

export const BUILDING_KINDS = [
  "hall",
  "bakery",
  "house",
  "shop",
  "tower",
  "tree",
  "pond",
  "stall",
  "lamp",
] as const;
export type BuildingKind = (typeof BUILDING_KINDS)[number];

export const CHARACTER_ROLES = ["mayor", "villager", "kid"] as const;
export type CharacterRole = (typeof CHARACTER_ROLES)[number];

export const CHARACTER_ACTIONS = ["idle", "wave", "jump", "talk", "cheer"] as const;
export type CharacterAction = (typeof CHARACTER_ACTIONS)[number];

export const HATS = ["none", "crown", "cap", "cat"] as const;
export type HatKind = (typeof HATS)[number];

export const TOWN_PROPS = ["sparkle", "bread", "heart", "note", "coin"] as const;
export type TownProp = (typeof TOWN_PROPS)[number];

export const NEWS_LAYOUTS = ["hero", "list", "stat", "quote"] as const;
export type NewsLayout = (typeof NEWS_LAYOUTS)[number];

/** Desk-room lighting moods for the `pov-studio` template. */
export const POV_MOODS = ["night", "sunset", "neon"] as const;
export type PovMood = (typeof POV_MOODS)[number];

/**
 * Renderer choice for the template preview / export.
 *   "three3d"       — real three.js bright pastel 3D diorama (v4 default for new town scripts)
 *   "svg"           — classic 2.5D isometric SVG (kept for backward compatibility)
 *   "roblox-studio" — same 3D preview + one-click Luau export for Roblox Studio (MCP)
 */
export const RENDERERS = ["three3d", "svg", "roblox-studio"] as const;
export type RendererKind = (typeof RENDERERS)[number];

/** Optional voice providers. None of them is required — "none" skips TTS. */
export const TTS_PROVIDERS = ["edge-tts", "typecast", "elevenlabs", "fish-audio", "none"] as const;
export type TtsProvider = (typeof TTS_PROVIDERS)[number];

/** Scene-level media mix: template render (default) or an optional external cut. */
export const CLIP_TYPES = ["template", "video_clip", "image"] as const;
export type ClipType = (typeof CLIP_TYPES)[number];

export const VIDEO_PROVIDERS = ["kling", "runway", "veo", "local"] as const;
export type VideoProvider = (typeof VIDEO_PROVIDERS)[number];

/* ------------------------------------------------------------------ */
/* Shared blocks                                                       */
/* ------------------------------------------------------------------ */

export interface Aspect {
  width: number;
  height: number;
  fps: number;
}

export interface HookBlock {
  text: string;
  /** Substring of `text` to emphasize with the template accent color. */
  highlight?: string;
  subtext?: string;
  durationInFrames?: number;
}

export interface CtaBlock {
  text: string;
  subtext?: string;
  /** Optional handle shown on the follow button (e.g. "@your_channel"). */
  handle?: string;
  durationInFrames?: number;
}

export interface NarrationCue {
  sceneId: string;
  text: string;
}

export interface NarrationBlock {
  /** Full narration text, used by scripts/generate-tts.mjs. */
  text: string;
  /** BCP-47 language tag, e.g. "ko-KR". */
  language?: string;
  /** Optional per-scene script pieces. */
  cues?: NarrationCue[];
}

export interface CaptionWord {
  text: string;
  startMs: number;
  endMs: number;
}

export interface CaptionCue {
  text: string;
  startMs: number;
  endMs: number;
  /** Optional word-level timing. When omitted, words are split evenly. */
  words?: CaptionWord[];
}

export interface BgmOptions {
  /** Path under public/, e.g. "audio/bgm.mp3". */
  src: string;
  volumeDb?: number;
  loop?: boolean;
  duckUnderNarration?: boolean;
}

export interface SfxCue {
  name: string;
  src?: string;
  atFrame?: number;
  volumeDb?: number;
}

export interface AudioOptions {
  bgm?: BgmOptions;
  sfx?: SfxCue[];
}

/* ------------------------------------------------------------------ */
/* Optional paid-provider config (all off by default)                  */
/* ------------------------------------------------------------------ */

export interface TtsConfig {
  provider: TtsProvider;
  /** Voice name/id for the selected provider. */
  voiceId?: string;
  /** Speaking speed multiplier (0.5 – 2.0). */
  speed?: number;
  /** Pitch in semitones (-12 – +12). */
  pitch?: number;
  /** Optional model override for providers that need one. */
  model?: string;
}

export interface SceneClip {
  type: ClipType;
  /** Path under public/ (or a public https URL) for video_clip / image. */
  src?: string;
  /** Which generator produced (or should produce) the cut. */
  provider?: VideoProvider;
  /** Prompt used by scripts/generate-clip.mjs when rendering this cut. */
  prompt?: string;
  durationSeconds?: number;
  loop?: boolean;
  fit?: "cover" | "contain";
}

/* ------------------------------------------------------------------ */
/* Scenes                                                              */
/* ------------------------------------------------------------------ */

export interface BaseScene {
  id: string;
  kind: "town" | "news" | "pov";
  durationInFrames: number;
  /** Short subtitle shown by CaptionBar. Also used for auto-captions. */
  caption?: string;
  /** Narration text for this scene. */
  narration?: string;
  /** Optional media-mix slot. Default is the template render. */
  clip?: SceneClip;
  /** Shorthand alias for clip.src (video_clip). */
  mediaUrl?: string;
  /** Shorthand alias for clip.provider. */
  videoProvider?: VideoProvider;
}

export interface TownPalette {
  roof: string;
  wall: string;
  door: string;
  accent: string;
}

export interface TownBuilding {
  kind: BuildingKind;
  /** Grid coordinates (0..12) of the building's min corner. */
  x: number;
  y: number;
  z?: number;
  w?: number;
  d?: number;
  h?: number;
  palette?: Partial<TownPalette>;
  label?: string;
}

export interface TownCharacter {
  id?: string;
  role?: CharacterRole;
  x: number;
  y: number;
  action?: CharacterAction;
  shirt?: string;
  pants?: string;
  skin?: string;
  hat?: HatKind;
  scale?: number;
  flip?: boolean;
}

export interface TownSpeech {
  text: string;
  speaker?: string;
}

export interface TownScene extends BaseScene {
  kind: "town";
  location?: string;
  timeOfDay?: TimeOfDay;
  weather?: Weather;
  focus?: TownFocus;
  camera?: { zoom?: number; x?: number; y?: number };
  buildings?: TownBuilding[];
  characters?: TownCharacter[];
  props?: TownProp[];
  speech?: TownSpeech;
}

export interface NewsStat {
  value: string;
  label: string;
}

export interface NewsScene extends BaseScene {
  kind: "news";
  kicker?: string;
  headline: string;
  highlight?: string;
  body?: string;
  bullets?: string[];
  stat?: NewsStat;
  accent?: string;
  layout?: NewsLayout;
}

export interface PovAvatarStyle {
  /** Hoodie color (HEX). */
  hoodie?: string;
  /** Hair color (HEX). */
  hair?: string;
  /** Skin color (HEX). */
  skin?: string;
  /** Draw chunky glasses. */
  glasses?: boolean;
}

export interface PovScene extends BaseScene {
  kind: "pov";
  /** Big center POV overlay text (supports \n line breaks). */
  povText?: string;
  /** Substring of `povText` emphasized with the accent color. */
  povHighlight?: string;
  /** Small chip below the POV text. */
  povSubtext?: string;
  /** Comment-funnel CTA pill, e.g. "댓글 'STUDIO' 남기면 세팅 공유". */
  ctaPill?: string;
  /** Desk-room lighting mood. Default "night". */
  mood?: PovMood;
  /** Accent color for highlights and floating neon blocks (HEX). */
  accent?: string;
  /** Blocky desk avatar customization. */
  avatar?: PovAvatarStyle;
}

export type Scene = TownScene | NewsScene | PovScene;

export interface ReelScript {
  version: typeof SCHEMA_VERSION;
  /** Registered template id, e.g. "in-this-town" or "ai-news". */
  template: string;
  /** Optional renderer override. Omitted/"svg" = classic 2.5D, "three3d" = real 3D, "roblox-studio" = 3D preview + Luau export. */
  renderer?: RendererKind;
  title: string;
  /** Optional output filename hint (kebab-case). */
  slug?: string;
  aspect: Aspect;
  hook: HookBlock;
  scenes: Scene[];
  cta: CtaBlock;
  narration?: NarrationBlock;
  captions?: CaptionCue[];
  audio?: AudioOptions;
  /** Optional TTS provider settings — skipped when omitted or "none". */
  tts?: TtsConfig;
  tags?: string[];
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  value?: ReelScript;
}

/* ------------------------------------------------------------------ */
/* Runtime validator (lightweight, zero dependencies)                  */
/* ------------------------------------------------------------------ */

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isPositiveInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

export function isHexColor(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value.trim())
  );
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => isNonEmptyString(item));
}

const TOP_LEVEL_KEYS = new Set([
  "version",
  "template",
  "renderer",
  "title",
  "slug",
  "aspect",
  "hook",
  "scenes",
  "cta",
  "narration",
  "captions",
  "audio",
  "tts",
  "tags",
]);

const SCENE_BASE_KEYS = [
  "id",
  "kind",
  "durationInFrames",
  "caption",
  "narration",
  "clip",
  "mediaUrl",
  "videoProvider",
];

const TOWN_SCENE_KEYS = new Set([
  ...SCENE_BASE_KEYS,
  "location",
  "timeOfDay",
  "weather",
  "focus",
  "camera",
  "buildings",
  "characters",
  "props",
  "speech",
]);

const NEWS_SCENE_KEYS = new Set([
  ...SCENE_BASE_KEYS,
  "kicker",
  "headline",
  "highlight",
  "body",
  "bullets",
  "stat",
  "accent",
  "layout",
]);

const POV_SCENE_KEYS = new Set([
  ...SCENE_BASE_KEYS,
  "povText",
  "povHighlight",
  "povSubtext",
  "ctaPill",
  "mood",
  "accent",
  "avatar",
]);

export function validateReelScript(input: unknown): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const err = (path: string, message: string) => {
    errors.push(`${path}: ${message}`);
  };
  const warn = (path: string, message: string) => {
    warnings.push(`${path}: ${message}`);
  };

  if (!isRecord(input)) {
    return {
      ok: false,
      errors: ["root: 스크립트는 JSON 객체여야 합니다."],
      warnings,
    };
  }

  const root = input;

  for (const key of Object.keys(root)) {
    if (!TOP_LEVEL_KEYS.has(key)) {
      warn(key, "스키마에 없는 top-level 필드입니다 (무시됩니다).");
    }
  }

  if (root.version !== SCHEMA_VERSION) {
    err("version", `값이 ${SCHEMA_VERSION}이어야 합니다.`);
  }
  if (!isNonEmptyString(root.template)) {
    err("template", "비어 있지 않은 문자열이어야 합니다.");
  } else if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(root.template)) {
    err("template", "소문자·숫자·하이픈 슬러그 형식이어야 합니다 (예: in-this-town).");
  }
  if (root.renderer !== undefined) {
    if (typeof root.renderer !== "string" || !RENDERERS.includes(root.renderer as RendererKind)) {
      err("renderer", `${RENDERERS.join(" | ")} 중 하나여야 합니다.`);
    } else if (root.renderer === "three3d" || root.renderer === "roblox-studio") {
      if (root.template !== "in-this-town") {
        warn("renderer", `"${root.renderer}" 렌더러는 in-this-town 템플릿에서 3D로 동작합니다. 지금 템플릿은 기본 렌더로 표시됩니다.`);
      }
    }
  }
  if (!isNonEmptyString(root.title)) {
    err("title", "비어 있지 않은 문자열이어야 합니다.");
  }
  if (root.slug !== undefined) {
    if (!isNonEmptyString(root.slug)) {
      err("slug", "비어 있지 않은 문자열이어야 합니다.");
    } else if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(root.slug)) {
      warn("slug", "소문자·숫자·하이픈 형식을 권장합니다.");
    }
  }

  /* ---------- aspect ---------- */
  if (!isRecord(root.aspect)) {
    err("aspect", "객체여야 합니다.");
  } else {
    const aspect = root.aspect;
    for (const key of ["width", "height", "fps"] as const) {
      if (!isPositiveInt(aspect[key])) {
        err(`aspect.${key}`, "양의 정수여야 합니다.");
      }
    }
    if (isPositiveInt(aspect.width) && aspect.width !== DEFAULT_ASPECT.width) {
      warn("aspect.width", `릴스 기본 규격은 ${DEFAULT_ASPECT.width}입니다.`);
    }
    if (isPositiveInt(aspect.height) && aspect.height !== DEFAULT_ASPECT.height) {
      warn("aspect.height", `릴스 기본 규격은 ${DEFAULT_ASPECT.height}입니다.`);
    }
    if (isPositiveInt(aspect.fps) && aspect.fps !== DEFAULT_ASPECT.fps) {
      warn("aspect.fps", `릴스 기본 규격은 ${DEFAULT_ASPECT.fps}fps입니다.`);
    }
  }

  /* ---------- hook ---------- */
  if (!isRecord(root.hook)) {
    err("hook", "객체여야 합니다.");
  } else {
    const hook = root.hook;
    if (!isNonEmptyString(hook.text)) err("hook.text", "비어 있지 않은 문자열이어야 합니다.");
    if (hook.highlight !== undefined) {
      if (!isNonEmptyString(hook.highlight)) {
        err("hook.highlight", "비어 있지 않은 문자열이어야 합니다.");
      } else if (isNonEmptyString(hook.text) && !hook.text.includes(hook.highlight)) {
        warn("hook.highlight", "hook.text 안에 포함되지 않은 문자열입니다.");
      }
    }
    if (hook.subtext !== undefined && typeof hook.subtext !== "string") {
      err("hook.subtext", "문자열이어야 합니다.");
    }
    if (hook.durationInFrames !== undefined && !isPositiveInt(hook.durationInFrames)) {
      err("hook.durationInFrames", "양의 정수여야 합니다.");
    }
  }

  /* ---------- scenes ---------- */
  const sceneIds = new Set<string>();
  if (!Array.isArray(root.scenes) || root.scenes.length === 0) {
    err("scenes", "장면이 하나 이상 있는 배열이어야 합니다.");
  } else {
    root.scenes.forEach((rawScene, index) => {
      const path = `scenes[${index}]`;
      if (!isRecord(rawScene)) {
        err(path, "객체여야 합니다.");
        return;
      }
      const scene = rawScene;

      if (!isNonEmptyString(scene.id)) {
        err(`${path}.id`, "비어 있지 않은 문자열이어야 합니다.");
      } else if (sceneIds.has(scene.id)) {
        err(`${path}.id`, `중복된 장면 id입니다: "${scene.id}".`);
      } else {
        sceneIds.add(scene.id);
      }

      if (!isPositiveInt(scene.durationInFrames)) {
        err(`${path}.durationInFrames`, "양의 정수여야 합니다.");
      }
      if (scene.caption !== undefined && typeof scene.caption !== "string") {
        err(`${path}.caption`, "문자열이어야 합니다.");
      }
      if (scene.narration !== undefined && typeof scene.narration !== "string") {
        err(`${path}.narration`, "문자열이어야 합니다.");
      }

      /* optional media-mix slot */
      if (scene.clip !== undefined) {
        if (!isRecord(scene.clip)) {
          err(`${path}.clip`, "객체여야 합니다.");
        } else {
          const clip = scene.clip;
          if (typeof clip.type !== "string" || !CLIP_TYPES.includes(clip.type as ClipType)) {
            err(`${path}.clip.type`, `${CLIP_TYPES.join(" | ")} 중 하나여야 합니다.`);
          }
          if (clip.src !== undefined && !isNonEmptyString(clip.src)) {
            err(`${path}.clip.src`, "비어 있지 않은 문자열이어야 합니다.");
          }
          if (clip.provider !== undefined) {
            if (
              typeof clip.provider !== "string" ||
              !VIDEO_PROVIDERS.includes(clip.provider as VideoProvider)
            ) {
              err(`${path}.clip.provider`, `${VIDEO_PROVIDERS.join(" | ")} 중 하나여야 합니다.`);
            }
          }
          if (clip.prompt !== undefined && typeof clip.prompt !== "string") {
            err(`${path}.clip.prompt`, "문자열이어야 합니다.");
          }
          if (clip.durationSeconds !== undefined) {
            if (!isFiniteNumber(clip.durationSeconds) || clip.durationSeconds <= 0) {
              err(`${path}.clip.durationSeconds`, "0보다 큰 숫자여야 합니다.");
            }
          }
          if (clip.loop !== undefined && typeof clip.loop !== "boolean") {
            err(`${path}.clip.loop`, "boolean이어야 합니다.");
          }
          if (clip.fit !== undefined && clip.fit !== "cover" && clip.fit !== "contain") {
            err(`${path}.clip.fit`, '"cover" 또는 "contain"이어야 합니다.');
          }
          if ((clip.type === "video_clip" || clip.type === "image") && !isNonEmptyString(clip.src)) {
            warn(`${path}.clip.src`, `${String(clip.type)} 타입인데 src가 없어 템플릿 장면으로 대체 렌더됩니다.`);
          }
        }
      }
      if (scene.mediaUrl !== undefined && !isNonEmptyString(scene.mediaUrl)) {
        err(`${path}.mediaUrl`, "비어 있지 않은 문자열이어야 합니다.");
      }
      if (scene.videoProvider !== undefined) {
        if (
          typeof scene.videoProvider !== "string" ||
          !VIDEO_PROVIDERS.includes(scene.videoProvider as VideoProvider)
        ) {
          err(`${path}.videoProvider`, `${VIDEO_PROVIDERS.join(" | ")} 중 하나여야 합니다.`);
        }
      }

      if (scene.kind === "town") {
        for (const key of Object.keys(scene)) {
          if (!TOWN_SCENE_KEYS.has(key)) {
            warn(`${path}.${key}`, "town 장면에 없는 필드입니다 (무시됩니다).");
          }
        }
        if (scene.timeOfDay !== undefined && !TIME_OF_DAY.includes(scene.timeOfDay as TimeOfDay)) {
          err(`${path}.timeOfDay`, `${TIME_OF_DAY.join(" | ")} 중 하나여야 합니다.`);
        }
        if (scene.weather !== undefined && !WEATHER.includes(scene.weather as Weather)) {
          err(`${path}.weather`, `${WEATHER.join(" | ")} 중 하나여야 합니다.`);
        }
        if (scene.focus !== undefined && !TOWN_FOCUS.includes(scene.focus as TownFocus)) {
          err(`${path}.focus`, `${TOWN_FOCUS.join(" | ")} 중 하나여야 합니다.`);
        }
        if (scene.location !== undefined && typeof scene.location !== "string") {
          err(`${path}.location`, "문자열이어야 합니다.");
        }
        if (scene.camera !== undefined) {
          if (!isRecord(scene.camera)) {
            err(`${path}.camera`, "객체여야 합니다.");
          } else {
            for (const key of ["zoom", "x", "y"] as const) {
              if (scene.camera[key] !== undefined && !isFiniteNumber(scene.camera[key])) {
                err(`${path}.camera.${key}`, "숫자여야 합니다.");
              }
            }
          }
        }
        if (scene.buildings !== undefined) {
          if (!Array.isArray(scene.buildings)) {
            err(`${path}.buildings`, "배열이어야 합니다.");
          } else {
            scene.buildings.forEach((rawBuilding, bIndex) => {
              const bPath = `${path}.buildings[${bIndex}]`;
              if (!isRecord(rawBuilding)) {
                err(bPath, "객체여야 합니다.");
                return;
              }
              if (
                typeof rawBuilding.kind !== "string" ||
                !BUILDING_KINDS.includes(rawBuilding.kind as BuildingKind)
              ) {
                err(`${bPath}.kind`, `${BUILDING_KINDS.join(" | ")} 중 하나여야 합니다.`);
              }
              for (const key of ["x", "y", "z"] as const) {
                if (key === "z") {
                  if (rawBuilding.z !== undefined && !isFiniteNumber(rawBuilding.z)) {
                    err(`${bPath}.z`, "숫자여야 합니다.");
                  }
                } else if (!isFiniteNumber(rawBuilding[key])) {
                  err(`${bPath}.${key}`, "숫자여야 합니다.");
                }
              }
              for (const key of ["w", "d", "h"] as const) {
                if (rawBuilding[key] !== undefined) {
                  if (!isFiniteNumber(rawBuilding[key]) || (rawBuilding[key] as number) <= 0) {
                    err(`${bPath}.${key}`, "0보다 큰 숫자여야 합니다.");
                  }
                }
              }
              if (rawBuilding.label !== undefined && typeof rawBuilding.label !== "string") {
                err(`${bPath}.label`, "문자열이어야 합니다.");
              }
              if (rawBuilding.palette !== undefined) {
                if (!isRecord(rawBuilding.palette)) {
                  err(`${bPath}.palette`, "객체여야 합니다.");
                } else {
                  for (const key of ["roof", "wall", "door", "accent"] as const) {
                    if (
                      rawBuilding.palette[key] !== undefined &&
                      !isHexColor(rawBuilding.palette[key])
                    ) {
                      err(`${bPath}.palette.${key}`, "HEX 색상(#rrggbb)이어야 합니다.");
                    }
                  }
                }
              }
            });
          }
        }
        if (scene.characters !== undefined) {
          if (!Array.isArray(scene.characters)) {
            err(`${path}.characters`, "배열이어야 합니다.");
          } else {
            scene.characters.forEach((rawChar, cIndex) => {
              const cPath = `${path}.characters[${cIndex}]`;
              if (!isRecord(rawChar)) {
                err(cPath, "객체여야 합니다.");
                return;
              }
              for (const key of ["x", "y"] as const) {
                if (!isFiniteNumber(rawChar[key])) err(`${cPath}.${key}`, "숫자여야 합니다.");
              }
              if (
                rawChar.role !== undefined &&
                (typeof rawChar.role !== "string" ||
                  !CHARACTER_ROLES.includes(rawChar.role as CharacterRole))
              ) {
                err(`${cPath}.role`, `${CHARACTER_ROLES.join(" | ")} 중 하나여야 합니다.`);
              }
              if (
                rawChar.action !== undefined &&
                (typeof rawChar.action !== "string" ||
                  !CHARACTER_ACTIONS.includes(rawChar.action as CharacterAction))
              ) {
                err(`${cPath}.action`, `${CHARACTER_ACTIONS.join(" | ")} 중 하나여야 합니다.`);
              }
              if (
                rawChar.hat !== undefined &&
                (typeof rawChar.hat !== "string" || !HATS.includes(rawChar.hat as HatKind))
              ) {
                err(`${cPath}.hat`, `${HATS.join(" | ")} 중 하나여야 합니다.`);
              }
              for (const key of ["shirt", "pants", "skin"] as const) {
                if (rawChar[key] !== undefined && !isHexColor(rawChar[key])) {
                  err(`${cPath}.${key}`, "HEX 색상(#rrggbb)이어야 합니다.");
                }
              }
              if (rawChar.scale !== undefined) {
                if (!isFiniteNumber(rawChar.scale) || rawChar.scale <= 0) {
                  err(`${cPath}.scale`, "0보다 큰 숫자여야 합니다.");
                }
              }
              if (rawChar.flip !== undefined && typeof rawChar.flip !== "boolean") {
                err(`${cPath}.flip`, "boolean이어야 합니다.");
              }
            });
          }
        }
        if (scene.props !== undefined) {
          if (!Array.isArray(scene.props)) {
            err(`${path}.props`, "배열이어야 합니다.");
          } else {
            scene.props.forEach((prop, pIndex) => {
              if (typeof prop !== "string" || !TOWN_PROPS.includes(prop as TownProp)) {
                err(`${path}.props[${pIndex}]`, `${TOWN_PROPS.join(" | ")} 중 하나여야 합니다.`);
              }
            });
          }
        }
        if (scene.speech !== undefined) {
          if (!isRecord(scene.speech) || !isNonEmptyString(scene.speech.text)) {
            err(`${path}.speech`, "{ text: string } 객체여야 합니다.");
          } else if (
            scene.speech.speaker !== undefined &&
            typeof scene.speech.speaker !== "string"
          ) {
            err(`${path}.speech.speaker`, "문자열이어야 합니다.");
          }
        }
      } else if (scene.kind === "news") {
        for (const key of Object.keys(scene)) {
          if (!NEWS_SCENE_KEYS.has(key)) {
            warn(`${path}.${key}`, "news 장면에 없는 필드입니다 (무시됩니다).");
          }
        }
        if (!isNonEmptyString(scene.headline)) {
          err(`${path}.headline`, "비어 있지 않은 문자열이어야 합니다.");
        }
        if (scene.highlight !== undefined) {
          if (!isNonEmptyString(scene.highlight)) {
            err(`${path}.highlight`, "비어 있지 않은 문자열이어야 합니다.");
          } else if (
            isNonEmptyString(scene.headline) &&
            !scene.headline.includes(scene.highlight)
          ) {
            warn(`${path}.highlight`, "headline 안에 포함되지 않은 문자열입니다.");
          }
        }
        for (const key of ["kicker", "body"] as const) {
          if (scene[key] !== undefined && typeof scene[key] !== "string") {
            err(`${path}.${key}`, "문자열이어야 합니다.");
          }
        }
        if (scene.bullets !== undefined && !isStringArray(scene.bullets)) {
          err(`${path}.bullets`, "비어 있지 않은 문자열 배열이어야 합니다.");
        }
        if (scene.stat !== undefined) {
          if (
            !isRecord(scene.stat) ||
            !isNonEmptyString(scene.stat.value) ||
            !isNonEmptyString(scene.stat.label)
          ) {
            err(`${path}.stat`, "{ value: string, label: string } 객체여야 합니다.");
          }
        }
        if (scene.accent !== undefined && !isHexColor(scene.accent)) {
          err(`${path}.accent`, "HEX 색상(#rrggbb)이어야 합니다.");
        }
        if (
          scene.layout !== undefined &&
          (typeof scene.layout !== "string" || !NEWS_LAYOUTS.includes(scene.layout as NewsLayout))
        ) {
          err(`${path}.layout`, `${NEWS_LAYOUTS.join(" | ")} 중 하나여야 합니다.`);
        }
      } else if (scene.kind === "pov") {
        for (const key of Object.keys(scene)) {
          if (!POV_SCENE_KEYS.has(key)) {
            warn(`${path}.${key}`, "pov 장면에 없는 필드입니다 (무시됩니다).");
          }
        }
        for (const key of ["povText", "povSubtext", "ctaPill"] as const) {
          if (scene[key] !== undefined && typeof scene[key] !== "string") {
            err(`${path}.${key}`, "문자열이어야 합니다.");
          }
        }
        if (scene.povHighlight !== undefined) {
          if (!isNonEmptyString(scene.povHighlight)) {
            err(`${path}.povHighlight`, "비어 있지 않은 문자열이어야 합니다.");
          } else if (
            isNonEmptyString(scene.povText) &&
            !scene.povText.includes(scene.povHighlight)
          ) {
            warn(`${path}.povHighlight`, "povText 안에 포함되지 않은 문자열입니다.");
          }
        }
        if (
          scene.mood !== undefined &&
          (typeof scene.mood !== "string" || !POV_MOODS.includes(scene.mood as PovMood))
        ) {
          err(`${path}.mood`, `${POV_MOODS.join(" | ")} 중 하나여야 합니다.`);
        }
        if (scene.accent !== undefined && !isHexColor(scene.accent)) {
          err(`${path}.accent`, "HEX 색상(#rrggbb)이어야 합니다.");
        }
        if (scene.avatar !== undefined) {
          if (!isRecord(scene.avatar)) {
            err(`${path}.avatar`, "객체여야 합니다.");
          } else {
            for (const key of ["hoodie", "hair", "skin"] as const) {
              if (scene.avatar[key] !== undefined && !isHexColor(scene.avatar[key])) {
                err(`${path}.avatar.${key}`, "HEX 색상(#rrggbb)이어야 합니다.");
              }
            }
            if (scene.avatar.glasses !== undefined && typeof scene.avatar.glasses !== "boolean") {
              err(`${path}.avatar.glasses`, "boolean이어야 합니다.");
            }
          }
        }
      } else {
        err(`${path}.kind`, '"town" 또는 "news" 또는 "pov"여야 합니다.');
      }
    });
  }

  /* ---------- cta ---------- */
  if (!isRecord(root.cta)) {
    err("cta", "객체여야 합니다.");
  } else {
    const cta = root.cta;
    if (!isNonEmptyString(cta.text)) err("cta.text", "비어 있지 않은 문자열이어야 합니다.");
    for (const key of ["subtext", "handle"] as const) {
      if (cta[key] !== undefined && typeof cta[key] !== "string") {
        err(`cta.${key}`, "문자열이어야 합니다.");
      }
    }
    if (cta.durationInFrames !== undefined && !isPositiveInt(cta.durationInFrames)) {
      err("cta.durationInFrames", "양의 정수여야 합니다.");
    }
  }

  /* ---------- narration ---------- */
  if (root.narration !== undefined) {
    if (!isRecord(root.narration)) {
      err("narration", "객체여야 합니다.");
    } else {
      const narration = root.narration;
      if (!isNonEmptyString(narration.text)) {
        err("narration.text", "비어 있지 않은 문자열이어야 합니다.");
      }
      for (const key of ["language"] as const) {
        if (narration[key] !== undefined && typeof narration[key] !== "string") {
          err(`narration.${key}`, "문자열이어야 합니다.");
        }
      }
      if (narration.cues !== undefined) {
        if (!Array.isArray(narration.cues)) {
          err("narration.cues", "배열이어야 합니다.");
        } else {
          narration.cues.forEach((rawCue, index) => {
            const cPath = `narration.cues[${index}]`;
            if (!isRecord(rawCue) || !isNonEmptyString(rawCue.sceneId) || !isNonEmptyString(rawCue.text)) {
              err(cPath, "{ sceneId, text } 비어 있지 않은 문자열 객체여야 합니다.");
            } else if (!sceneIds.has(rawCue.sceneId)) {
              warn(`${cPath}.sceneId`, `알 수 없는 장면 id입니다: "${rawCue.sceneId}".`);
            }
          });
        }
      }
    }
  }

  /* ---------- captions ---------- */
  if (root.captions !== undefined) {
    if (!Array.isArray(root.captions)) {
      err("captions", "배열이어야 합니다.");
    } else {
      let previousEnd = -1;
      root.captions.forEach((rawCue, index) => {
        const cPath = `captions[${index}]`;
        if (!isRecord(rawCue)) {
          err(cPath, "객체여야 합니다.");
          return;
        }
        if (!isNonEmptyString(rawCue.text)) err(`${cPath}.text`, "비어 있지 않은 문자열이어야 합니다.");
        if (!isFiniteNumber(rawCue.startMs) || rawCue.startMs < 0) {
          err(`${cPath}.startMs`, "0 이상의 숫자여야 합니다.");
        }
        if (!isFiniteNumber(rawCue.endMs)) {
          err(`${cPath}.endMs`, "숫자여야 합니다.");
        }
        if (
          isFiniteNumber(rawCue.startMs) &&
          isFiniteNumber(rawCue.endMs) &&
          rawCue.endMs <= rawCue.startMs
        ) {
          err(`${cPath}.endMs`, "startMs보다 커야 합니다.");
        }
        if (isFiniteNumber(rawCue.startMs) && isFiniteNumber(rawCue.endMs)) {
          if (rawCue.startMs < previousEnd) {
            warn(cPath, "앞 캡션과 시간이 겹칩니다.");
          }
          previousEnd = Math.max(previousEnd, rawCue.endMs);
        }
        if (rawCue.words !== undefined) {
          if (!Array.isArray(rawCue.words)) {
            err(`${cPath}.words`, "배열이어야 합니다.");
          } else {
            let prevWordEnd = -1;
            rawCue.words.forEach((rawWord, wIndex) => {
              const wPath = `${cPath}.words[${wIndex}]`;
              if (!isRecord(rawWord) || !isNonEmptyString(rawWord.text)) {
                err(wPath, "{ text, startMs, endMs } 객체여야 합니다.");
                return;
              }
              if (!isFiniteNumber(rawWord.startMs) || !isFiniteNumber(rawWord.endMs)) {
                err(wPath, "startMs/endMs는 숫자여야 합니다.");
                return;
              }
              if (rawWord.endMs <= rawWord.startMs) {
                err(wPath, "endMs는 startMs보다 커야 합니다.");
              }
              if (
                isFiniteNumber(rawCue.startMs) &&
                isFiniteNumber(rawCue.endMs) &&
                (rawWord.startMs < rawCue.startMs || rawWord.endMs > rawCue.endMs)
              ) {
                warn(wPath, "단어 시간이 캡션 시간 범위를 벗어납니다.");
              }
              if (rawWord.startMs < prevWordEnd) {
                warn(wPath, "앞 단어와 시간이 겹칩니다.");
              }
              prevWordEnd = rawWord.endMs;
            });
          }
        }
      });
    }
  }

  /* ---------- audio ---------- */
  if (root.audio !== undefined) {
    if (!isRecord(root.audio)) {
      err("audio", "객체여야 합니다.");
    } else {
      const audio = root.audio;
      if (audio.bgm !== undefined) {
        if (!isRecord(audio.bgm) || !isNonEmptyString(audio.bgm.src)) {
          err("audio.bgm", "{ src: string } 객체여야 합니다.");
        } else {
          if (audio.bgm.volumeDb !== undefined && !isFiniteNumber(audio.bgm.volumeDb)) {
            err("audio.bgm.volumeDb", "숫자여야 합니다.");
          }
          if (audio.bgm.loop !== undefined && typeof audio.bgm.loop !== "boolean") {
            err("audio.bgm.loop", "boolean이어야 합니다.");
          }
          if (
            audio.bgm.duckUnderNarration !== undefined &&
            typeof audio.bgm.duckUnderNarration !== "boolean"
          ) {
            err("audio.bgm.duckUnderNarration", "boolean이어야 합니다.");
          }
        }
      }
      if (audio.sfx !== undefined) {
        if (!Array.isArray(audio.sfx)) {
          err("audio.sfx", "배열이어야 합니다.");
        } else {
          audio.sfx.forEach((rawSfx, index) => {
            const sPath = `audio.sfx[${index}]`;
            if (!isRecord(rawSfx) || !isNonEmptyString(rawSfx.name)) {
              err(sPath, "{ name: string } 객체여야 합니다.");
            } else {
              if (rawSfx.src !== undefined && !isNonEmptyString(rawSfx.src)) {
                err(`${sPath}.src`, "비어 있지 않은 문자열이어야 합니다.");
              }
              if (rawSfx.atFrame !== undefined && (!Number.isInteger(rawSfx.atFrame) || (rawSfx.atFrame as number) < 0)) {
                err(`${sPath}.atFrame`, "0 이상의 정수여야 합니다.");
              }
              if (rawSfx.volumeDb !== undefined && !isFiniteNumber(rawSfx.volumeDb)) {
                err(`${sPath}.volumeDb`, "숫자여야 합니다.");
              }
            }
          });
        }
      }
    }
  }

  /* ---------- tts (optional paid provider) ---------- */
  if (root.tts !== undefined) {
    if (!isRecord(root.tts)) {
      err("tts", "객체여야 합니다.");
    } else {
      const tts = root.tts;
      if (typeof tts.provider !== "string" || !TTS_PROVIDERS.includes(tts.provider as TtsProvider)) {
        err("tts.provider", `${TTS_PROVIDERS.join(" | ")} 중 하나여야 합니다.`);
      }
      if (tts.voiceId !== undefined && typeof tts.voiceId !== "string") {
        err("tts.voiceId", "문자열이어야 합니다.");
      }
      if (tts.model !== undefined && typeof tts.model !== "string") {
        err("tts.model", "문자열이어야 합니다.");
      }
      if (tts.speed !== undefined) {
        if (!isFiniteNumber(tts.speed) || tts.speed < 0.5 || tts.speed > 2) {
          err("tts.speed", "0.5 ~ 2.0 사이의 숫자여야 합니다.");
        }
      }
      if (tts.pitch !== undefined) {
        if (!isFiniteNumber(tts.pitch) || tts.pitch < -12 || tts.pitch > 12) {
          err("tts.pitch", "-12 ~ +12(반음) 사이의 숫자여야 합니다.");
        }
      }
      if (tts.provider === "typecast" || tts.provider === "elevenlabs" || tts.provider === "fish-audio") {
        if (!isNonEmptyString(tts.voiceId)) {
          warn(
            "tts.voiceId",
            tts.provider === "fish-audio"
              ? "fish-audio 사용 시 reference_id(voiceId 또는 FISH_AUDIO_REFERENCE_ID 환경변수)가 필요합니다."
              : `${String(tts.provider)} 사용 시 voiceId가 필요합니다.`,
          );
        }
      }
    }
  }

  if (root.tags !== undefined && !isStringArray(root.tags)) {
    err("tags", "비어 있지 않은 문자열 배열이어야 합니다.");
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    value: errors.length === 0 ? (input as unknown as ReelScript) : undefined,
  };
}

/* ------------------------------------------------------------------ */
/* Type guards                                                         */
/* ------------------------------------------------------------------ */

export function isTownScene(scene: Scene): scene is TownScene {
  return scene.kind === "town";
}

export function isNewsScene(scene: Scene): scene is NewsScene {
  return scene.kind === "news";
}

export function isPovScene(scene: Scene): scene is PovScene {
  return scene.kind === "pov";
}
