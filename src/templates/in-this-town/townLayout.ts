import type {
  BuildingKind,
  CharacterAction,
  CharacterRole,
  HatKind,
  TownBuilding,
  TownCharacter,
  TownFocus,
  TownPalette,
  TownScene,
} from "../../core/schema";
import { shadeHex } from "../../core/theme";

/* ------------------------------------------------------------------ */
/* Isometric projection constants                                      */
/* ------------------------------------------------------------------ */

export const TILE_W = 92;
export const TILE_H = 46;
export const UNIT_H = 62;
export const ORIGIN_X = 540;
export const ORIGIN_Y = 930;

export const ISLAND_SIZE = 12;

export interface Point {
  x: number;
  y: number;
}

export function project(x: number, y: number, z: number): Point {
  return {
    x: ORIGIN_X + ((x - y) * TILE_W) / 2,
    y: ORIGIN_Y + ((x + y) * TILE_H) / 2 - z * UNIT_H,
  };
}

/* ------------------------------------------------------------------ */
/* Palettes & building defaults                                        */
/* ------------------------------------------------------------------ */

export const DEFAULT_PALETTES: Record<BuildingKind, TownPalette> = {
  hall: { roof: "#e2574c", wall: "#fff4d9", door: "#6b3f2a", accent: "#ffd447" },
  bakery: { roof: "#f08a4b", wall: "#fff1dc", door: "#7a4a2b", accent: "#ffb347" },
  shop: { roof: "#7a5cff", wall: "#ffe9c7", door: "#4b2e83", accent: "#5ee7ff" },
  house: { roof: "#e2574c", wall: "#f7f1e3", door: "#6b3f2a", accent: "#ffd447" },
  tower: { roof: "#3d7bfd", wall: "#fff4d9", door: "#2b2f55", accent: "#ffd447" },
  tree: { roof: "#2f9e44", wall: "#8d5a2b", door: "#8d5a2b", accent: "#69db7c" },
  pond: { roof: "#4dabf7", wall: "#4dabf7", door: "#4dabf7", accent: "#d0ebff" },
  stall: { roof: "#ff6b9a", wall: "#fff4d9", door: "#7a4a2b", accent: "#ffd447" },
  lamp: { roof: "#ffd447", wall: "#39415f", door: "#39415f", accent: "#fff3bf" },
};

export function defaultDimsFor(kind: BuildingKind): { w: number; d: number; h: number } {
  switch (kind) {
    case "hall":
      return { w: 3.4, d: 2.3, h: 1.55 };
    case "tower":
      return { w: 1.3, d: 1.3, h: 2.9 };
    case "bakery":
      return { w: 2.0, d: 1.6, h: 1.05 };
    case "shop":
      return { w: 2.1, d: 1.6, h: 1.05 };
    case "house":
      return { w: 1.9, d: 1.6, h: 1.0 };
    case "tree":
      return { w: 0.9, d: 0.9, h: 1.5 };
    case "pond":
      return { w: 1.9, d: 1.5, h: 0.08 };
    case "stall":
      return { w: 1.5, d: 1.1, h: 0.85 };
    case "lamp":
    default:
      return { w: 0.3, d: 0.3, h: 1.15 };
  }
}

/* ------------------------------------------------------------------ */
/* Default village layout (can be overridden per scene)                */
/* ------------------------------------------------------------------ */

export const DEFAULT_TOWN_BUILDINGS: TownBuilding[] = [
  { kind: "hall", x: 3.5, y: 0.6, w: 3.4, d: 2.3, h: 1.55, label: "마을 회관" },
  { kind: "tower", x: 7.3, y: 0.9, w: 1.3, d: 1.3, h: 2.9, label: "시계탑" },
  { kind: "bakery", x: 0.9, y: 2.6, w: 2.0, d: 1.6, h: 1.05, label: "빵집" },
  {
    kind: "house",
    x: 7.6,
    y: 3.5,
    w: 2.0,
    d: 1.7,
    h: 1.0,
    palette: { roof: "#e2574c", wall: "#fff3d6", door: "#6b3f2a", accent: "#ffd447" },
  },
  {
    kind: "house",
    x: 1.0,
    y: 6.3,
    w: 1.9,
    d: 1.5,
    h: 0.95,
    palette: { roof: "#3d7bfd", wall: "#f7f1e3", door: "#5a3a22", accent: "#ffd447" },
  },
  {
    kind: "shop",
    x: 6.6,
    y: 6.3,
    w: 2.1,
    d: 1.6,
    h: 1.05,
    palette: { roof: "#7a5cff", wall: "#ffe9c7", door: "#4b2e83", accent: "#5ee7ff" },
    label: "잡화점",
  },
  { kind: "stall", x: 4.3, y: 7.9, w: 1.5, d: 1.1, h: 0.85 },
  { kind: "pond", x: 2.4, y: 8.6, w: 1.9, d: 1.5 },
  { kind: "tree", x: 0.4, y: 1.3, w: 0.9, d: 0.9 },
  { kind: "tree", x: 10.4, y: 2.2, w: 0.95, d: 0.95 },
  { kind: "tree", x: 10.3, y: 6.0, w: 0.9, d: 0.9 },
  { kind: "tree", x: 0.5, y: 9.7, w: 0.85, d: 0.85 },
  { kind: "lamp", x: 4.95, y: 5.05, w: 0.3, d: 0.3, h: 1.15 },
  { kind: "lamp", x: 6.75, y: 5.05, w: 0.3, d: 0.3, h: 1.15 },
];

/* ------------------------------------------------------------------ */
/* Camera focus presets                                                */
/* ------------------------------------------------------------------ */

export interface FocusPreset {
  zoom: number;
  /** World point (x, y, z) the camera centers on. */
  x: number;
  y: number;
  z: number;
  /** Screen Y where the focus point lands. */
  screenY: number;
}

export const FOCUS_PRESETS: Record<TownFocus, FocusPreset> = {
  wide: { zoom: 1.0, x: 6, y: 6, z: 0.6, screenY: 1120 },
  hall: { zoom: 1.5, x: 5.2, y: 2.0, z: 1.1, screenY: 980 },
  bakery: { zoom: 1.62, x: 2.1, y: 3.9, z: 0.9, screenY: 960 },
  plaza: { zoom: 1.25, x: 5.6, y: 6.6, z: 0.4, screenY: 1060 },
  tower: { zoom: 1.45, x: 7.9, y: 1.9, z: 1.9, screenY: 980 },
};

/* ------------------------------------------------------------------ */
/* Cast presets                                                        */
/* ------------------------------------------------------------------ */

const SHIRT_PALETTE = ["#3d7bfd", "#ff6b9a", "#ff9f43", "#51cf66", "#b48cff"] as const;

export const CAST_PRESETS: Record<TownFocus, TownCharacter[]> = {
  wide: [
    { id: "mayor", role: "mayor", x: 8.5, y: 8.3, action: "wave", hat: "crown", shirt: "#3d7bfd" },
    { id: "v1", role: "villager", x: 5.5, y: 9.3, action: "idle", shirt: "#ff6b9a" },
    { id: "v2", role: "villager", x: 10.6, y: 6.6, action: "idle", shirt: "#ff9f43", flip: true },
    { id: "kid", role: "kid", x: 7.0, y: 9.9, action: "idle", shirt: "#51cf66" },
  ],
  bakery: [
    { id: "mayor", role: "mayor", x: 3.4, y: 5.9, action: "talk", hat: "crown", shirt: "#3d7bfd" },
    { id: "v1", role: "villager", x: 4.9, y: 5.3, action: "idle", shirt: "#ff9f43" },
  ],
  hall: [
    { id: "mayor", role: "mayor", x: 5.2, y: 4.0, action: "talk", hat: "crown", shirt: "#3d7bfd" },
    { id: "v1", role: "villager", x: 3.7, y: 4.3, action: "cheer", shirt: "#ff6b9a" },
    { id: "v2", role: "villager", x: 6.7, y: 3.9, action: "cheer", shirt: "#ff9f43" },
    { id: "kid", role: "kid", x: 5.7, y: 4.7, action: "idle", shirt: "#51cf66" },
  ],
  plaza: [
    { id: "mayor", role: "mayor", x: 7.2, y: 7.6, action: "wave", hat: "crown", shirt: "#3d7bfd" },
    { id: "v1", role: "villager", x: 5.4, y: 7.4, action: "cheer", shirt: "#ff6b9a" },
    { id: "v2", role: "villager", x: 8.9, y: 6.6, action: "cheer", shirt: "#ff9f43" },
  ],
  tower: [
    { id: "mayor", role: "mayor", x: 8.4, y: 5.4, action: "wave", hat: "crown", shirt: "#3d7bfd" },
    { id: "v1", role: "villager", x: 6.9, y: 5.0, action: "idle", shirt: "#ff6b9a" },
  ],
};

export function normalizeCharacter(
  character: TownCharacter,
  index: number,
): Required<Pick<TownCharacter, "role" | "action" | "hat" | "shirt" | "pants" | "skin" | "scale" | "flip">> &
  TownCharacter {
  const role: CharacterRole = character.role ?? (index === 0 ? "mayor" : "villager");
  const defaultAction: CharacterAction = role === "mayor" ? "wave" : "idle";
  const defaultHat: HatKind = role === "mayor" ? "crown" : role === "villager" ? "cap" : "none";
  const defaultScale = role === "kid" ? 0.56 : role === "villager" ? 0.66 : 0.78;
  return {
    ...character,
    id: character.id ?? `${role}-${index}`,
    role,
    action: character.action ?? defaultAction,
    hat: character.hat ?? defaultHat,
    shirt: character.shirt ?? SHIRT_PALETTE[index % SHIRT_PALETTE.length],
    pants: character.pants ?? "#2b3a67",
    skin: character.skin ?? "#ffd93d",
    scale: character.scale ?? defaultScale,
    flip: character.flip ?? false,
  };
}

export interface NormalizedTownScene {
  location: string;
  timeOfDay: NonNullable<TownScene["timeOfDay"]>;
  weather: NonNullable<TownScene["weather"]>;
  focus: TownFocus;
  buildings: TownBuilding[];
  characters: Array<ReturnType<typeof normalizeCharacter>>;
  props: NonNullable<TownScene["props"]>;
}

export function withTownDefaults(scene: TownScene): NormalizedTownScene {
  const focus: TownFocus = scene.focus ?? "wide";
  const castSource =
    scene.characters && scene.characters.length > 0
      ? scene.characters
      : CAST_PRESETS[focus];
  return {
    location: scene.location ?? "이 마을",
    timeOfDay: scene.timeOfDay ?? "day",
    weather: scene.weather ?? "clear",
    focus,
    buildings:
      scene.buildings && scene.buildings.length > 0 ? scene.buildings : DEFAULT_TOWN_BUILDINGS,
    characters: castSource.map((character, charIndex) => normalizeCharacter(character, charIndex)),
    props: scene.props ?? [],
  };
}

/* ------------------------------------------------------------------ */
/* Box generation (isometric voxel list)                               */
/* ------------------------------------------------------------------ */

export interface TownBox {
  x: number;
  y: number;
  z: number;
  w: number;
  d: number;
  h: number;
  color: string;
}

function makeBox(
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  h: number,
  color: string,
): TownBox {
  return { x, y, z, w, d, h, color };
}

function houseBoxes(
  x: number,
  y: number,
  w: number,
  d: number,
  h: number,
  p: TownPalette,
  extras: TownBox[] = [],
): TownBox[] {
  return [
    makeBox(x, y, 0, w, d, h, p.wall),
    makeBox(x - 0.08, y - 0.08, h, w + 0.16, d + 0.16, 0.26, p.roof),
    makeBox(x + 0.14, y + 0.14, h + 0.26, w - 0.28, d - 0.28, 0.22, shadeHex(p.roof, -0.12)),
    makeBox(x + w, y + d * 0.34, 0, 0.08, d * 0.3, h * 0.6, p.door),
    makeBox(x + w * 0.18, y + d, h * 0.42, w * 0.24, 0.08, h * 0.26, "#c9efff"),
    ...extras,
  ];
}

export function boxesForBuilding(b: TownBuilding): TownBox[] {
  const dims = defaultDimsFor(b.kind);
  const w = b.w ?? dims.w;
  const d = b.d ?? dims.d;
  const h = b.h ?? dims.h;
  const x = b.x;
  const y = b.y;
  const z = b.z ?? 0;
  const palette: TownPalette = { ...DEFAULT_PALETTES[b.kind], ...(b.palette ?? {}) };
  const p = palette;

  let boxes: TownBox[];

  switch (b.kind) {
    case "hall":
      boxes = [
        makeBox(x, y, z, w, d, h, p.wall),
        makeBox(x - 0.15, y - 0.15, z + h, w + 0.3, d + 0.3, 0.36, p.roof),
        makeBox(x + 0.22, y + 0.22, z + h + 0.36, w - 0.44, d - 0.44, 0.28, shadeHex(p.roof, -0.14)),
        makeBox(x + w, y + d * 0.42, z, 0.09, d * 0.2, h * 0.55, p.door),
        ...[0.1, 0.45, 0.8].map((t) =>
          makeBox(x + (w - 0.16) * t, y + d, z, 0.16, 0.12, h * 0.92, "#ffffff"),
        ),
        makeBox(x + w, y + d * 0.14, z + h * 0.52, 0.07, d * 0.24, 0.24, "#ffffff"),
        makeBox(x + w / 2 - 0.035, y + d / 2 - 0.25, z + h + 0.64, 0.07, 0.07, 0.5, "#39415f"),
        makeBox(x + w / 2 + 0.04, y + d / 2 - 0.25, z + h + 0.92, 0.5, 0.07, 0.26, p.accent),
      ];
      break;

    case "tower":
      boxes = [
        makeBox(x, y, z, w, d, h, p.wall),
        makeBox(x + 0.06, y + 0.06, z + h, w - 0.12, d - 0.12, 0.22, p.roof),
        makeBox(x + w, y + d * 0.18, z + h * 0.72, 0.07, d * 0.26, 0.26, "#ffffff"),
        makeBox(x + w * 0.18, y + d, z + h * 0.52, w * 0.26, 0.07, h * 0.12, "#c9efff"),
        makeBox(x - 0.12, y - 0.12, z + h + 0.22, w + 0.24, d + 0.24, 0.3, shadeHex(p.roof, 0.08)),
        makeBox(x + 0.14, y + 0.14, z + h + 0.52, w - 0.28, d - 0.28, 0.24, shadeHex(p.roof, -0.15)),
        makeBox(x + w / 2 - 0.03, y + d / 2 - 0.03, z + h + 0.76, 0.06, 0.06, 0.42, "#39415f"),
        makeBox(x + w / 2 + 0.03, y + d / 2 - 0.03, z + h + 0.98, 0.38, 0.06, 0.22, p.accent),
      ];
      break;

    case "bakery": {
      const awning: TownBox[] = [0, 1, 2, 3].map((i) =>
        makeBox(
          x + w,
          y + d * 0.1 + i * d * 0.2,
          z + h * 0.72,
          0.18,
          d * 0.2,
          0.14,
          i % 2 === 0 ? p.accent : "#ffffff",
        ),
      );
      const breadSign = makeBox(x + w, y + d * 0.4, z + h * 0.42, 0.06, d * 0.22, 0.2, "#f6b26b");
      boxes = houseBoxes(x, y, w, d, h, p, [...awning, breadSign]).map((box) => ({
        ...box,
        z: box.z + z,
      }));
      break;
    }

    case "shop": {
      const sign = makeBox(x + w * 0.25, y + d, z + h * 0.62, w * 0.5, 0.09, 0.18, p.accent);
      boxes = houseBoxes(x, y, w, d, h, p, [sign]).map((box) => ({ ...box, z: box.z + z }));
      break;
    }

    case "stall": {
      const roofZ = z + h * 0.62;
      boxes = [
        makeBox(x, y, z, w, d, h * 0.62, p.wall),
        makeBox(x + w, y + d * 0.2, z, 0.1, d * 0.55, h * 0.55, p.door),
        makeBox(x - 0.1, y - 0.1, roofZ, w + 0.2, d + 0.2, 0.14, p.roof),
        makeBox(x + w * 0.18, y - 0.1, roofZ + 0.14, w * 0.14, d + 0.2, 0.02, "#ffffff"),
        makeBox(x + w * 0.62, y - 0.1, roofZ + 0.14, w * 0.14, d + 0.2, 0.02, "#ffffff"),
      ];
      break;
    }

    case "tree":
      boxes = [
        makeBox(x + w * 0.38, y + d * 0.38, z, w * 0.24, d * 0.24, 0.7, p.wall),
        makeBox(x, y, z + 0.62, w, d, 0.62, p.roof),
        makeBox(x + 0.13, y + 0.13, z + 1.2, w - 0.26, d - 0.26, 0.32, p.accent),
      ];
      break;

    case "pond":
      boxes = [
        makeBox(x, y, z + 0.02, w, d, 0.05, p.roof),
        makeBox(x + 0.22, y + 0.25, z + 0.075, w - 0.44, d - 0.5, 0.015, p.accent),
      ];
      break;

    case "lamp":
      boxes = [
        makeBox(x, y, z, 0.12, 0.12, h, "#39415f"),
        makeBox(x - 0.09, y - 0.09, z + h, 0.3, 0.3, 0.28, p.roof),
        makeBox(x - 0.02, y - 0.02, z + h + 0.06, 0.16, 0.16, 0.16, "#fff8d6"),
      ];
      break;

    case "house":
    default:
      boxes = houseBoxes(x, y, w, d, h, p).map((box) => ({ ...box, z: box.z + z }));
      break;
  }

  return boxes;
}

export function buildObjectBoxes(buildings: TownBuilding[]): TownBox[] {
  const boxes = buildings.flatMap((building) => boxesForBuilding(building));
  return boxes.sort((a, b) => {
    const depthA = a.x + a.w / 2 + (a.y + a.d / 2);
    const depthB = b.x + b.w / 2 + (b.y + b.d / 2);
    if (Math.abs(depthA - depthB) > 0.0005) return depthA - depthB;
    return a.z - b.z;
  });
}

export function buildingTopZ(building: TownBuilding, boxes: TownBox[]): number {
  let top = (building.z ?? 0) + defaultDimsFor(building.kind).h;
  for (const box of boxes) {
    top = Math.max(top, box.z + box.h);
  }
  return top;
}
