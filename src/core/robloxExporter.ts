/**
 * reels-studio v4 — Roblox Studio Luau exporter (pure TypeScript, zero deps).
 *
 * Converts ANY ReelScript JSON (examples or AI-generated) into:
 *   1. a ready-to-run Roblox Studio Luau script (`out/{slug}.roblox.luau`) that
 *      builds the baseplate, sky/lighting presets, pastel street + striped
 *      red/white market booths, blocky village chief + residents (hats/colors
 *      from the script), speech bubbles, floating props, and per-scene camera
 *      keyframes (CFrame tweens),
 *   2. a copyable "Claude Code + Roblox Studio MCP" prompt so the user can
 *      paste one block into Claude Code and let AI build & shoot the scene.
 *
 * No Node APIs — safe to import from the Studio UI bundle, the Vite API
 * plugin and Node CLI scripts (Node >= 24 strips the types).
 */
import type {
  BuildingKind,
  CharacterAction,
  CharacterRole,
  HatKind,
  ReelScript,
  Scene,
  TimeOfDay,
  TownBuilding,
  TownCharacter,
  TownFocus,
  TownScene,
} from "./schema.ts";
import { buildTimeline } from "./timeline.ts";

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

const num = (value: number, digits = 3): string => {
  const rounded = Number(value.toFixed(digits));
  return Object.is(rounded, -0) ? "0" : String(rounded);
};

function normalizeHex(value: string, fallback = "#ffffff"): string {
  const raw = (value ?? "").trim();
  if (/^#[0-9a-fA-F]{6}$/.test(raw)) return raw.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(raw)) {
    const r = raw[1];
    const g = raw[2];
    const b = raw[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

/** Luau string literal with escapes. */
function luaString(value: string): string {
  return `"${String(value)
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r/g, "")
    .replace(/\n/g, "\\n")
    .replace(/\t/g, " ")}"`;
}

/** One-line comment-safe text. */
function commentText(value: string): string {
  return value.replace(/\r?\n/g, " / ").replace(/\s+/g, " ").trim();
}

/* ------------------------------------------------------------------ */
/* Town data (kept local so Node/UI share one dependency-free module)  */
/* ------------------------------------------------------------------ */

const BUILDING_PALETTES: Record<BuildingKind, { roof: string; wall: string; door: string; accent: string }> = {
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

const BUILDING_DIMS: Record<BuildingKind, { w: number; d: number; h: number }> = {
  hall: { w: 3.4, d: 2.3, h: 1.55 },
  tower: { w: 1.3, d: 1.3, h: 2.9 },
  bakery: { w: 2.0, d: 1.6, h: 1.05 },
  shop: { w: 2.1, d: 1.6, h: 1.05 },
  house: { w: 1.9, d: 1.6, h: 1.0 },
  tree: { w: 0.9, d: 0.9, h: 1.5 },
  pond: { w: 1.9, d: 1.5, h: 0.08 },
  stall: { w: 1.5, d: 1.1, h: 0.85 },
  lamp: { w: 0.3, d: 0.3, h: 1.15 },
};

/** Camera focus presets (grid coords) — mirrors threeCamera.ts. */
const FOCUS: Record<TownFocus, { x: number; y: number; zoom: number }> = {
  wide: { x: 6.0, y: 5.7, zoom: 1.0 },
  hall: { x: 5.3, y: 2.4, zoom: 1.26 },
  bakery: { x: 2.5, y: 4.2, zoom: 1.36 },
  plaza: { x: 5.9, y: 6.2, zoom: 1.04 },
  tower: { x: 7.7, y: 2.3, zoom: 1.24 },
};

const DEFAULT_BUILDINGS: TownBuilding[] = [
  { kind: "hall", x: 3.5, y: 0.6, w: 3.4, d: 2.3, h: 1.55, label: "마을 회관" },
  { kind: "tower", x: 7.3, y: 0.9, w: 1.3, d: 1.3, h: 2.9, label: "시계탑" },
  { kind: "bakery", x: 0.9, y: 2.6, w: 2.0, d: 1.6, h: 1.05, label: "빵집" },
  { kind: "house", x: 7.6, y: 3.5, w: 2.0, d: 1.7, h: 1.0 },
  { kind: "house", x: 1.0, y: 6.3, w: 1.9, d: 1.5, h: 0.95, palette: { roof: "#3d7bfd" } },
  { kind: "shop", x: 6.6, y: 6.3, w: 2.1, d: 1.6, h: 1.05, label: "잡화점" },
  { kind: "stall", x: 4.3, y: 7.9, w: 1.5, d: 1.1, h: 0.85 },
  { kind: "pond", x: 2.4, y: 8.6, w: 1.9, d: 1.5 },
  { kind: "tree", x: 0.4, y: 1.3, w: 0.9, d: 0.9 },
  { kind: "tree", x: 10.4, y: 2.2, w: 0.95, d: 0.95 },
  { kind: "tree", x: 10.3, y: 6.0, w: 0.9, d: 0.9 },
  { kind: "tree", x: 0.5, y: 9.7, w: 0.85, d: 0.85 },
  { kind: "lamp", x: 4.95, y: 5.05, w: 0.3, d: 0.3, h: 1.15 },
  { kind: "lamp", x: 6.75, y: 5.05, w: 0.3, d: 0.3, h: 1.15 },
];

const CAST_PRESETS: Record<TownFocus, TownCharacter[]> = {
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
  ],
  plaza: [
    { id: "mayor", role: "mayor", x: 7.2, y: 7.6, action: "wave", hat: "crown", shirt: "#3d7bfd" },
    { id: "v1", role: "villager", x: 5.4, y: 7.4, action: "cheer", shirt: "#ff6b9a" },
  ],
  tower: [
    { id: "mayor", role: "mayor", x: 8.4, y: 5.4, action: "wave", hat: "crown", shirt: "#3d7bfd" },
    { id: "v1", role: "villager", x: 6.9, y: 5.0, action: "idle", shirt: "#ff6b9a" },
  ],
};

const SHIRT_FALLBACK = ["#3d7bfd", "#ff6b9a", "#ff9f43", "#51cf66", "#b48cff"];

interface BoxSpec {
  name: string;
  x: number; // center grid x
  y: number; // center grid y (depth)
  z: number; // center height (grid)
  w: number;
  h: number;
  d: number;
  color: string;
  neon?: boolean;
}

function toTownScene(scene: Scene | undefined): TownScene | undefined {
  if (!scene) return undefined;
  if (scene.kind === "town") return scene;
  return undefined;
}

function boxesFor(b: TownBuilding): BoxSpec[] {
  const dims = BUILDING_DIMS[b.kind];
  const w = b.w ?? dims.w;
  const d = b.d ?? dims.d;
  const h = b.h ?? dims.h;
  const z0 = b.z ?? 0;
  const p = { ...BUILDING_PALETTES[b.kind], ...(b.palette ?? {}) };
  const cx = b.x + w / 2;
  const cy = b.y + d / 2;
  const boxes: BoxSpec[] = [];
  const push = (name: string, gx: number, gy: number, gz: number, sw: number, sh: number, sd: number, color: string, neon = false) => {
    boxes.push({ name, x: gx, y: gy, z: gz, w: sw, h: sh, d: sd, color: normalizeHex(color), neon });
  };

  if (b.kind === "tower") {
    push("wall", cx, cy, z0 + h / 2, w, h, d, p.wall);
    push("roof", cx, cy, z0 + h + 0.11, w + 0.24, 0.22, d + 0.24, p.roof);
    push("roof_cap", cx, cy, z0 + h + 0.34, w - 0.28, 0.24, d - 0.28, p.roof);
    push("spire", cx, cy, z0 + h + 0.58, 0.1, 0.42, 0.1, "#39415f");
    push("flag", cx + 0.2, cy, z0 + h + 0.8, 0.42, 0.24, 0.06, p.accent);
    push("window", b.x + w + 0.02, cy, z0 + h * 0.72, 0.06, 0.26, d * 0.26, "#cdefff");
    push("window", b.x + w + 0.02, cy, z0 + h * 0.45, 0.06, 0.26, d * 0.26, "#cdefff");
    push("window", cx, b.y + d + 0.02, z0 + h * 0.72, w * 0.26, 0.26, 0.06, "#cdefff");
    return boxes;
  }

  // house-like block (hall / bakery / shop / house)
  push("wall", cx, cy, z0 + h / 2, w, h, d, p.wall);
  push("roof", cx, cy, z0 + h + 0.13, w + 0.16, 0.26, d + 0.16, p.roof);
  push("roof_cap", cx, cy, z0 + h + 0.39, w - 0.28, 0.22, d - 0.28, p.roof);
  push("door", b.x + w + 0.04, b.y + d * 0.49, z0 + h * 0.3, 0.08, h * 0.6, d * 0.3, p.door);
  // front (+x) & side (+z) windows
  push("window", b.x + w + 0.03, b.y + d * 0.15, z0 + h * 0.55, 0.06, h * 0.34, d * 0.24, "#cdefff");
  push("window", b.x + w + 0.03, b.y + d * 0.85, z0 + h * 0.55, 0.06, h * 0.34, d * 0.24, "#cdefff");
  push("window", b.x + w * 0.3, b.y + d + 0.03, z0 + h * 0.55, w * 0.22, h * 0.34, 0.06, "#cdefff");
  if (b.kind === "hall") {
    push("door_frame", b.x + w + 0.02, b.y + d * 0.49, z0 + h * 0.3, 0.06, h * 0.66, d * 0.36, "#ffffff");
    push("sign", b.x + w + 0.05, b.y + d * 0.5, z0 + h * 0.82, 0.08, 0.24, d * 0.42, p.accent);
    push("pole", cx, cy, z0 + h + 0.95, 0.07, 0.9, 0.07, "#39415f");
    push("flag", cx + 0.25, cy, z0 + h + 1.25, 0.5, 0.26, 0.07, p.accent);
  } else if (b.kind === "bakery" || b.kind === "shop") {
    push("sign", b.x + w * 0.5 - 6 * 0, b.y + d + 0.04, z0 + h * 0.72, w * 0.5, 0.18, 0.08, p.accent);
    // red/white striped awning over the +x face
    const stripes = 6;
    const stripeD = d / stripes;
    for (let index = 0; index < stripes; index += 1) {
      push(
        `awning_${index + 1}`,
        b.x + w + 0.2,
        b.y + stripeD * (index + 0.5),
        z0 + h * 0.7,
        0.56,
        0.09,
        stripeD * 0.97,
        index % 2 === 0 ? "#ff5a5f" : "#fffaf2",
      );
    }
  }
  return boxes;
}

/* ------------------------------------------------------------------ */
/* Static Luau runtime (helpers + builders)                            */
/* ------------------------------------------------------------------ */

const LUAU_RUNTIME = `local TweenService = game:GetService("TweenService")
local Lighting = game:GetService("Lighting")
local Workspace = game:GetService("Workspace")

-- 1 grid unit (the ReelScript town grid 0..12) = 4 Roblox studs.
local U = 4

local SCENE_ROOT = Instance.new("Folder")
SCENE_ROOT.Name = "ReelsStudioTown"
SCENE_ROOT.Parent = Workspace

local function grid(gx, gy, gz)
	return Vector3.new(gx * U, (gz or 0) * U, gy * U)
end

local function gsize(w, h, d)
	return Vector3.new(w * U, h * U, d * U)
end

local function shadeHex(hex, amount)
	hex = string.gsub(hex, "#", "")
	local r = tonumber(string.sub(hex, 1, 2), 16) or 128
	local g = tonumber(string.sub(hex, 3, 4), 16) or 128
	local b = tonumber(string.sub(hex, 5, 6), 16) or 128
	local function mix(channel)
		local nextValue = channel
		if amount >= 0 then
			nextValue = channel + (255 - channel) * amount
		else
			nextValue = channel * (1 + amount)
		end
		return math.floor(math.clamp(nextValue, 0, 255) + 0.5)
	end
	return string.format("#%02x%02x%02x", mix(r), mix(g), mix(b))
end

local function makePart(props)
	props = props or {}
	local part = Instance.new("Part")
	part.Anchored = true
	part.CanCollide = props.collide == true
	part.Material = Enum.Material.SmoothPlastic
	part.TopSurface = Enum.SurfaceType.Smooth
	part.BottomSurface = Enum.SurfaceType.Smooth
	part.Color = Color3.fromHex(props.color or "#ffffff")
	part.Size = props.size or Vector3.new(1, 1, 1)
	local cframe = CFrame.new(props.position or Vector3.new(0, 0, 0))
	if props.rotation then
		cframe = cframe * CFrame.Angles(props.rotation[1] or 0, props.rotation[2] or 0, props.rotation[3] or 0)
	end
	part.CFrame = cframe
	if props.shape == "Ball" then
		part.Shape = Enum.PartType.Ball
	elseif props.shape == "Cylinder" then
		part.Shape = Enum.PartType.Cylinder
	end
	if props.neon then
		part.Material = Enum.Material.Neon
	end
	if props.transparency then
		part.Transparency = props.transparency
	end
	part.Name = props.name or "Block"
	part.Parent = props.parent or SCENE_ROOT
	return part
end

-- ------------------------------------------------------------------
-- Town helpers (pastel diorama, striped booths, blocky characters)
-- ------------------------------------------------------------------

local function buildGround(parent)
	-- pastel diorama slab + grass top
	makePart({ name = "DioramaBase", parent = parent, size = gsize(13.7, 1.0, 13.7), position = grid(6, 6, -1.0), color = "#f0bf96" })
	makePart({ name = "GrassTop", parent = parent, size = gsize(13.0, 0.56, 13.0), position = grid(6, 6, -0.28), color = "#8be39c", collide = true })
	-- cream streets + plaza
	makePart({ name = "RoadEastWest", parent = parent, size = gsize(12.0, 0.08, 0.8), position = grid(6, 5.54, 0.0), color = "#f8e7b8" })
	makePart({ name = "RoadNorthSouth", parent = parent, size = gsize(0.8, 0.08, 12.0), position = grid(5.54, 6, 0.0), color = "#f8e7b8" })
	makePart({ name = "Plaza", parent = parent, size = gsize(1.7, 0.09, 1.9), position = grid(4.3, 4.2, 0.0), color = "#fbeecb" })
	-- stepping stones
	for index = 0, 8 do
		local gx = index * 1.45 + 0.5
		if math.abs(gx - 5.5) >= 1.0 then
			makePart({ name = "StoneA", parent = parent, size = gsize(0.56, 0.05, 0.5), position = grid(gx, 5.54, 0.04), color = (index % 2 == 0) and "#f2daa0" or "#fff3d2" })
			makePart({ name = "StoneB", parent = parent, size = gsize(0.5, 0.05, 0.56), position = grid(5.54, gx, 0.04), color = (index % 2 == 0) and "#fff3d2" or "#f2daa0" })
		end
	end
	-- pastel flowers
	local flowerColors = { "#ff8fab", "#ffd447", "#ffffff", "#b48cff", "#ff9f43" }
	for index = 0, 23 do
		local gx = 0.125 + ((index * 37) % 88) / 100 * 11.0
		local gy = 0.125 + ((index * 61) % 88) / 100 * 11.0
		if math.abs(gx - 5.5) > 1.1 and math.abs(gy - 5.5) > 1.1 then
			makePart({ name = "FlowerStem", parent = parent, size = gsize(0.05, 0.2, 0.05), position = grid(gx, gy, 0.1), color = "#4fae68" })
			makePart({ name = "Flower", parent = parent, size = gsize(0.18, 0.16, 0.18), position = grid(gx, gy, 0.26), color = flowerColors[(index % #flowerColors) + 1], shape = "Ball" })
		end
	end
end

-- Red/white striped market booth (stall)
local function buildBooth(parent, x, y, w, d, h)
	w = w or 1.5
	d = d or 1.1
	h = h or 0.85
	local cx = x + w / 2
	local cy = y + d / 2
	local counterH = math.max(0.52, h * 0.62)
	local canopyY = math.max(counterH + 0.62, h)

	makePart({ name = "BoothCounter", parent = parent, size = gsize(w * 0.95, counterH, d * 0.82), position = grid(cx, cy, counterH / 2), color = "#fff1d6", collide = true })
	for index = 0, 4 do
		local sx = cx - (w * 0.95) / 2 + (w * 0.95 / 5) * (index + 0.5)
		makePart({
			name = "BoothStripe",
			parent = parent,
			size = gsize((w * 0.95 / 5) * 0.86, counterH * 0.74, 0.06),
			position = grid(sx, cy + d * 0.43, counterH * 0.46),
			color = (index % 2 == 0) and "#ff5a5f" or "#fffaf2",
		})
	end
	for _, sx in ipairs({ -1, 1 }) do
		for _, sy in ipairs({ -1, 1 }) do
			makePart({ name = "BoothPole", parent = parent, size = gsize(0.08, canopyY + 0.2, 0.08), position = grid(cx + sx * w * 0.43, cy + sy * d * 0.39, (canopyY + 0.2) / 2), color = "#fffaf2" })
		end
	end
	for index = 0, 5 do
		local zc = cy - (d * 1.08) / 2 + (d * 1.08 / 6) * (index + 0.5)
		local color = (index % 2 == 0) and "#ff5a5f" or "#fffaf2"
		makePart({ name = "BoothCanopy", parent = parent, size = gsize(w * 1.16, 0.12, (d * 1.08 / 6) * 0.97), position = grid(cx, zc, canopyY + 0.26), color = color })
		makePart({ name = "BoothValance", parent = parent, size = gsize(w * 1.16, 0.16, 0.06), position = grid(cx, cy + d * 0.55, canopyY + 0.15), color = color })
	end
	local fruitColors = { "#ff9f43", "#ff6b6b", "#8ce99a", "#ffd447" }
	for crate = 0, 1 do
		local crateX = cx + ((crate == 0) and -w * 0.22 or w * 0.22)
		local crateY = cy + d * 0.08
		makePart({ name = "BoothCrate", parent = parent, size = gsize(0.4, 0.17, 0.3), position = grid(crateX, crateY, counterH + 0.085), color = "#e2b06e" })
		for fruit = 0, 2 do
			makePart({
				name = "Fruit",
				parent = parent,
				size = gsize(0.15, 0.15, 0.15),
				position = grid(crateX + (fruit - 1) * 0.115, crateY, counterH + 0.2),
				color = fruitColors[((crate * 2 + fruit) % #fruitColors) + 1],
				shape = "Ball",
			})
		end
	end
end

local function buildTree(parent, x, y, w, d)
	w = w or 0.9
	d = d or 0.9
	local cx = x + w / 2
	local cy = y + d / 2
	local s = math.clamp((w + d) / 1.85, 0.8, 1.35)
	makePart({ name = "Trunk", parent = parent, size = gsize(0.26 * s, 0.6, 0.26 * s), position = grid(cx, cy, 0.3), color = "#b0764a" })
	makePart({ name = "Leaves1", parent = parent, size = gsize(0.95 * s, 0.5 * s, 0.95 * s), position = grid(cx, cy, 0.78 * s), color = "#6fd18a" })
	makePart({ name = "Leaves2", parent = parent, size = gsize(0.74 * s, 0.42 * s, 0.74 * s), position = grid(cx, cy, 1.16 * s), color = "#8ae29e" })
	makePart({ name = "Leaves3", parent = parent, size = gsize(0.5 * s, 0.36 * s, 0.5 * s), position = grid(cx, cy, 1.5 * s), color = "#aaf0ba" })
	local fruitColors = { "#ff7b8a", "#ffd447", "#ff9f68" }
	for index = 0, 2 do
		local angle = index * 2.1 + (x * 3.1 + y * 1.7)
		makePart({ name = "Fruit", parent = parent, size = gsize(0.17 * s, 0.17 * s, 0.17 * s), position = grid(cx + math.cos(angle) * 0.36 * s, cy + math.sin(angle) * 0.36 * s, (1.14 + (index % 2) * 0.14) * s), color = fruitColors[index + 1], shape = "Ball" })
	end
end

local function buildPond(parent, x, y, w, d)
	w = w or 1.9
	d = d or 1.5
	local cx = x + w / 2
	local cy = y + d / 2
	makePart({ name = "PondRim", parent = parent, size = gsize(w + 0.24, 0.15, d + 0.24), position = grid(cx, cy, 0.05), color = "#efe2c4" })
	makePart({ name = "PondWater", parent = parent, size = gsize(w, 0.12, d), position = grid(cx, cy, 0.09), color = "#6ec6f5" })
	makePart({ name = "PondShine", parent = parent, size = gsize(w * 0.55, 0.03, d * 0.45), position = grid(cx - w * 0.12, cy - d * 0.1, 0.16), color = "#d4f0ff", neon = true })
	for index = 0, 1 do
		local px = cx + ((index == 0) and 0.36 or -0.42)
		local py = cy + ((index == 0) and 0.24 or -0.26)
		makePart({ name = "LilyPad", parent = parent, size = gsize(0.3, 0.03, 0.3), position = grid(px, py, 0.165), color = "#7bd88f" })
	end
end

local function buildLamp(parent, x, y, h, timeOfDay)
	h = h or 1.15
	local cx = x + 0.15
	local cy = y + 0.15
	makePart({ name = "LampPole", parent = parent, size = gsize(0.12, h, 0.12), position = grid(cx, cy, h / 2), color = "#3b4468" })
	local bulbColor = (timeOfDay == "night") and "#fff3a8" or "#fff8d6"
	makePart({ name = "LampBulb", parent = parent, size = gsize(0.32, 0.32, 0.32), position = grid(cx, cy, h + 0.16), color = bulbColor, shape = "Ball", neon = (timeOfDay ~= "day") })
	makePart({ name = "LampCap", parent = parent, size = gsize(0.42, 0.16, 0.42), position = grid(cx, cy, h + 0.35), color = "#3b4468" })
	if timeOfDay == "night" then
		local light = Instance.new("PointLight")
		light.Color = Color3.fromHex("#ffdf8a")
		light.Brightness = 2.4
		light.Range = 18
		light.Parent = parent:FindFirstChild("LampBulb") or parent
	end
end

local function buildProp(parent, kind, gx, gy, gz)
	local color = "#ffe066"
	local shape = "Ball"
	if kind == "sparkle" then
		color = "#ffe066"
		shape = "Block"
	elseif kind == "heart" then
		color = "#ff6b9a"
	elseif kind == "bread" then
		color = "#f6b26b"
	elseif kind == "note" then
		color = "#ffffff"
	elseif kind == "coin" then
		color = "#ffd447"
		shape = "Cylinder"
	end
	makePart({ name = "Prop_" .. tostring(kind), parent = parent, size = gsize(0.3, 0.3, 0.3), position = grid(gx, gy, gz), color = color, shape = shape, neon = true, rotation = { 0.5, 0.4, 0.3 } })
end

-- Blocky village chief / resident (R6-style chibi proportions, original design)
local function makeCharacter(cfg, parent)
	cfg = cfg or {}
	local model = Instance.new("Model")
	model.Name = "Char_" .. tostring(cfg.id or cfg.role or "villager")
	model.Parent = parent

	local shirt = cfg.shirt or "#ff6b9a"
	local pants = cfg.pants or "#2b3a67"
	local skin = cfg.skin or "#ffd93d"
	local hair = cfg.hair or "#4a3527"
	local action = cfg.action or "idle"

	makePart({ name = "LegL", parent = model, size = Vector3.new(1, 2, 1), position = Vector3.new(-0.5, 1, 0), color = pants })
	makePart({ name = "LegR", parent = model, size = Vector3.new(1, 2, 1), position = Vector3.new(0.5, 1, 0), color = pants })
	makePart({ name = "ShoeL", parent = model, size = Vector3.new(1.05, 0.4, 1.2), position = Vector3.new(-0.5, 0.2, 0.1), color = shadeHex(pants, -0.3) })
	makePart({ name = "ShoeR", parent = model, size = Vector3.new(1.05, 0.4, 1.2), position = Vector3.new(0.5, 0.2, 0.1), color = shadeHex(pants, -0.3) })
	local torso = makePart({ name = "Torso", parent = model, size = Vector3.new(2, 2, 1), position = Vector3.new(0, 3, 0), color = shirt })
	makePart({ name = "Emblem", parent = model, size = Vector3.new(0.7, 0.55, 0.08), position = Vector3.new(0, 2.95, 0.54), color = "#ffffff" })
	makePart({ name = "EmblemInner", parent = model, size = Vector3.new(0.34, 0.28, 0.08), position = Vector3.new(0, 2.95, 0.58), color = shadeHex(shirt, -0.1) })

	-- arms: pose depends on the scene action (wave / cheer / jump / talk)
	local armL = Vector3.new(-1.5, 3, 0)
	local armR = Vector3.new(1.5, 3, 0)
	local armRotL = { 0, 0, 0 }
	local armRotR = { 0, 0, 0 }
	if action == "wave" then
		armR = Vector3.new(1.75, 4.3, 0.1)
		armRotR = { 0, 0, -0.35 }
	elseif action == "cheer" or action == "jump" then
		armL = Vector3.new(-1.75, 4.3, 0)
		armR = Vector3.new(1.75, 4.3, 0)
		armRotL = { 0, 0, 0.35 }
		armRotR = { 0, 0, -0.35 }
	elseif action == "talk" then
		armR = Vector3.new(1.55, 3.3, 0.7)
		armRotR = { -0.5, 0, 0 }
	end
	makePart({ name = "ArmL", parent = model, size = Vector3.new(1, 2, 1), position = armL, rotation = armRotL, color = shirt })
	makePart({ name = "ArmR", parent = model, size = Vector3.new(1, 2, 1), position = armR, rotation = armRotR, color = shirt })
	makePart({ name = "HandL", parent = model, size = Vector3.new(0.9, 0.45, 0.9), position = armL + Vector3.new(0, -1.1, 0), color = skin })
	makePart({ name = "HandR", parent = model, size = Vector3.new(0.9, 0.45, 0.9), position = armR + Vector3.new(0, -1.1, 0), color = skin })

	-- head + hair
	local head = makePart({ name = "Head", parent = model, size = Vector3.new(1.8, 1.5, 1.6), position = Vector3.new(0, 4.75, 0), color = skin })
	makePart({ name = "HairTop", parent = model, size = Vector3.new(1.9, 0.45, 1.7), position = Vector3.new(0, 5.42, -0.02), color = hair })
	makePart({ name = "HairBack", parent = model, size = Vector3.new(1.9, 0.95, 0.35), position = Vector3.new(0, 4.9, -0.75), color = hair })

	-- face (front = +z, toward the camera)
	makePart({ name = "EyeL", parent = model, size = Vector3.new(0.32, 0.4, 0.08), position = Vector3.new(-0.42, 4.86, 0.82), color = "#1c1b2e" })
	makePart({ name = "EyeR", parent = model, size = Vector3.new(0.32, 0.4, 0.08), position = Vector3.new(0.42, 4.86, 0.82), color = "#1c1b2e" })
	makePart({ name = "ShineL", parent = model, size = Vector3.new(0.12, 0.14, 0.06), position = Vector3.new(-0.48, 4.94, 0.86), color = "#ffffff" })
	makePart({ name = "ShineR", parent = model, size = Vector3.new(0.12, 0.14, 0.06), position = Vector3.new(0.36, 4.94, 0.86), color = "#ffffff" })
	makePart({ name = "BlushL", parent = model, size = Vector3.new(0.34, 0.2, 0.06), position = Vector3.new(-0.68, 4.5, 0.8), color = "#ff9bb3", transparency = 0.2 })
	makePart({ name = "BlushR", parent = model, size = Vector3.new(0.34, 0.2, 0.06), position = Vector3.new(0.68, 4.5, 0.8), color = "#ff9bb3", transparency = 0.2 })
	if action == "talk" then
		makePart({ name = "MouthOpen", parent = model, size = Vector3.new(0.4, 0.34, 0.08), position = Vector3.new(0, 4.42, 0.82), color = "#1c1b2e" })
	else
		makePart({ name = "Mouth", parent = model, size = Vector3.new(0.5, 0.1, 0.08), position = Vector3.new(0, 4.46, 0.82), color = "#1c1b2e" })
	end

	-- hats
	if cfg.hat == "crown" then
		makePart({ name = "CrownBand", parent = model, size = Vector3.new(1.4, 0.34, 1.3), position = Vector3.new(0, 5.72, 0), color = "#ffd447" })
		for _, offset in ipairs({ -0.55, 0, 0.55 }) do
			makePart({ name = "CrownSpike", parent = model, size = Vector3.new(0.34, 0.34, 0.34), position = Vector3.new(offset, 6.02, 0), color = "#ffd447", rotation = { 0, math.pi / 4, math.pi / 4 } })
		end
		makePart({ name = "CrownGem", parent = model, size = Vector3.new(0.22, 0.22, 0.22), position = Vector3.new(0, 5.78, 0.7), color = "#ff5d8f", shape = "Ball" })
	elseif cfg.hat == "cap" then
		local capColor = shadeHex(shirt, -0.28)
		makePart({ name = "CapTop", parent = model, size = Vector3.new(1.9, 0.4, 1.75), position = Vector3.new(0, 5.56, 0), color = capColor })
		makePart({ name = "CapBrim", parent = model, size = Vector3.new(1.8, 0.14, 0.62), position = Vector3.new(0, 5.44, 0.92), color = capColor })
	elseif cfg.hat == "cat" then
		local earPositions = { -0.6, 0.6 }
		for _, ex in ipairs(earPositions) do
			makePart({ name = "CatEar", parent = model, size = Vector3.new(0.55, 0.55, 0.35), position = Vector3.new(ex, 5.72, 0.05), color = skin, rotation = { 0, 0, math.pi / 4 } })
			makePart({ name = "CatEarInner", parent = model, size = Vector3.new(0.28, 0.28, 0.1), position = Vector3.new(ex, 5.68, 0.24), color = "#ffb3c7", rotation = { 0, 0, math.pi / 4 } })
		end
		makePart({ name = "MiniCrown", parent = model, size = Vector3.new(0.7, 0.24, 0.6), position = Vector3.new(0, 5.76, 0.45), color = "#ffd447" })
		makePart({ name = "MiniCrownSpike", parent = model, size = Vector3.new(0.26, 0.26, 0.26), position = Vector3.new(0, 5.96, 0.45), color = "#ffd447", rotation = { 0, 0, math.pi / 4 } })
		for index = 0, 2 do
			makePart({ name = "WhiskerL", parent = model, size = Vector3.new(0.8, 0.05, 0.05), position = Vector3.new(-1.05, 4.58 - index * 0.15, 0.82), color = "#ffffff", rotation = { 0, 0, (index - 1) * 0.16 } })
			makePart({ name = "WhiskerR", parent = model, size = Vector3.new(0.8, 0.05, 0.05), position = Vector3.new(1.05, 4.58 - index * 0.15, 0.82), color = "#ffffff", rotation = { 0, 0, -(index - 1) * 0.16 } })
		end
		makePart({ name = "CatNose", parent = model, size = Vector3.new(0.2, 0.16, 0.1), position = Vector3.new(0, 4.55, 0.86), color = "#ff8fa3" })
		makePart({ name = "Tail1", parent = model, size = Vector3.new(0.35, 0.9, 0.35), position = Vector3.new(0, 2.2, -0.78), color = skin, rotation = { -0.5, 0, 0 } })
	end

	model.PrimaryPart = torso
	local jumpOffset = (action == "jump") and 0.8 or 0
	model:PivotTo(CFrame.new(cfg.x * U, jumpOffset, cfg.y * U) * CFrame.Angles(0, cfg.flip and math.pi or 0, 0))
	return { model = model, head = head, torso = torso }
end

local function addSpeechBubble(headPart, speaker, text)
	local gui = Instance.new("BillboardGui")
	gui.Name = "SpeechBubble"
	gui.Adornee = headPart
	gui.Size = UDim2.fromOffset(560, 150)
	gui.StudsOffset = Vector3.new(0, 3.2, 0)
	gui.AlwaysOnTop = true
	gui.MaxDistance = 600
	gui.Parent = headPart

	local frame = Instance.new("Frame")
	frame.Size = UDim2.fromScale(1, 1)
	frame.BackgroundColor3 = Color3.fromHex("#ffffff")
	frame.BorderSizePixel = 0
	frame.Parent = gui
	local corner = Instance.new("UICorner")
	corner.CornerRadius = UDim.new(0, 26)
	corner.Parent = frame
	local stroke = Instance.new("UIStroke")
	stroke.Color = Color3.fromHex("#171a2e")
	stroke.Thickness = 4
	stroke.Parent = frame

	if speaker and speaker ~= "" then
		local title = Instance.new("TextLabel")
		title.BackgroundTransparency = 1
		title.Size = UDim2.new(1, 0, 0, 34)
		title.Position = UDim2.new(0, 0, 0, 8)
		title.Font = Enum.Font.GothamBold
		title.TextSize = 22
		title.TextColor3 = Color3.fromHex("#ff5d8f")
		title.Text = speaker
		title.Parent = frame
	end
	local body = Instance.new("TextLabel")
	body.BackgroundTransparency = 1
	body.Size = UDim2.new(1, -24, 1, -46)
	body.Position = UDim2.new(0, 12, 0, 40)
	body.Font = Enum.Font.GothamBold
	body.TextSize = 26
	body.TextWrapped = true
	body.TextColor3 = Color3.fromHex("#171a2e")
	body.Text = text or ""
	body.Parent = frame
	return gui
end

-- ------------------------------------------------------------------
-- Lighting & camera (pastel day / sunset / night)
-- ------------------------------------------------------------------

local LIGHTING = {
	day = {
		clockTime = 14.2,
		brightness = 2.4,
		ambient = Color3.fromRGB(168, 194, 228),
		outdoorAmbient = Color3.fromRGB(196, 216, 240),
		fogColor = Color3.fromRGB(196, 228, 255),
		fogEnd = 900,
	},
	sunset = {
		clockTime = 17.9,
		brightness = 2.0,
		ambient = Color3.fromRGB(190, 150, 170),
		outdoorAmbient = Color3.fromRGB(220, 176, 160),
		fogColor = Color3.fromRGB(255, 176, 150),
		fogEnd = 800,
	},
	night = {
		clockTime = 0.2,
		brightness = 1.1,
		ambient = Color3.fromRGB(70, 86, 150),
		outdoorAmbient = Color3.fromRGB(86, 102, 168),
		fogColor = Color3.fromRGB(28, 40, 96),
		fogEnd = 700,
	},
}

local function applyLighting(preset)
	local data = LIGHTING[preset] or LIGHTING.day
	Lighting.ClockTime = data.clockTime
	Lighting.Brightness = data.brightness
	Lighting.Ambient = data.ambient
	Lighting.OutdoorAmbient = data.outdoorAmbient
	Lighting.GlobalShadows = true
	Lighting.FogColor = data.fogColor
	Lighting.FogEnd = data.fogEnd
end

local function focusCamera(focus, phase)
	focus = focus or {}
	local fx = focus.x or 6.0
	local fy = focus.y or 5.7
	local zoom = focus.zoom or 1.0
	local progress = math.clamp(phase, 0, 1)
	local ease = progress * progress * (3 - 2 * progress)
	local distance = (30.5 / zoom) * (1.07 - 0.13 * ease)
	local azimuth = 0.52 + math.sin(ease * math.pi) * 0.055
	local elevation = 0.72 * (1 - 0.03 * ease)
	local aimLift = 0.07 * distance
	local target = Vector3.new(fx * U, (0.75 + aimLift) * U, fy * U)
	local horizontal = distance * math.cos(elevation)
	local position = target + Vector3.new(math.sin(azimuth) * horizontal * U, math.sin(elevation) * distance * U, math.cos(azimuth) * horizontal * U)
	return CFrame.lookAt(position, target)
end
`;

/* ------------------------------------------------------------------ */
/* Scene emission                                                      */
/* ------------------------------------------------------------------ */

function emitBuildingLines(b: TownBuilding, indent: string): string[] {
  const lines: string[] = [];
  const dims = BUILDING_DIMS[b.kind];
  const w = b.w ?? dims.w;
  const d = b.d ?? dims.d;
  const h = b.h ?? dims.h;
  const label = b.label ? ` (${commentText(b.label)})` : "";
  lines.push(`${indent}-- ${b.kind}${label} @ grid(${num(b.x, 2)}, ${num(b.y, 2)})`);

  if (b.kind === "stall") {
    lines.push(`${indent}buildBooth(folder, ${num(b.x)}, ${num(b.y)}, ${num(w)}, ${num(d)}, ${num(h)})`);
    return lines;
  }
  if (b.kind === "tree") {
    lines.push(`${indent}buildTree(folder, ${num(b.x)}, ${num(b.y)}, ${num(w)}, ${num(d)})`);
    return lines;
  }
  if (b.kind === "pond") {
    lines.push(`${indent}buildPond(folder, ${num(b.x)}, ${num(b.y)}, ${num(w)}, ${num(d)})`);
    return lines;
  }
  if (b.kind === "lamp") {
    lines.push(`${indent}buildLamp(folder, ${num(b.x)}, ${num(b.y)}, ${num(h)}, timeOfDay)`);
    return lines;
  }

  const boxes = boxesFor(b);
  for (const box of boxes) {
    const parts = [
      `name = ${luaString(box.name)}`,
      "parent = folder",
      `size = gsize(${num(box.w)}, ${num(box.h)}, ${num(box.d)})`,
      `position = grid(${num(box.x)}, ${num(box.y)}, ${num(box.z)})`,
      `color = ${luaString(box.color)}`,
    ];
    if (box.neon) parts.push("neon = true");
    lines.push(`${indent}makePart({ ${parts.join(", ")} })`);
  }
  return lines;
}

interface CharacterEmit {
  role: CharacterRole;
  action: CharacterAction;
  hat: HatKind;
  id: string;
  x: number;
  y: number;
  shirt: string;
  pants: string;
  skin: string;
  flip: boolean;
}

function normalizeCast(scene: TownScene | undefined): CharacterEmit[] {
  if (!scene) return [];
  const focus: TownFocus = scene.focus ?? "wide";
  const source = scene.characters && scene.characters.length > 0 ? scene.characters : CAST_PRESETS[focus] ?? [];
  return source.map((character, index) => {
    const role: CharacterRole = character.role ?? (index === 0 ? "mayor" : "villager");
    const action: CharacterAction = character.action ?? (role === "mayor" ? "wave" : "idle");
    const hat: HatKind = character.hat ?? (role === "mayor" ? "crown" : role === "villager" ? "cap" : "none");
    return {
      id: character.id ?? `${role}-${index}`,
      role,
      action,
      hat,
      x: character.x,
      y: character.y,
      shirt: normalizeHex(character.shirt ?? SHIRT_FALLBACK[index % SHIRT_FALLBACK.length]),
      pants: normalizeHex(character.pants ?? "#2b3a67"),
      skin: normalizeHex(character.skin ?? "#ffd93d"),
      flip: character.flip ?? false,
    };
  });
}

function emitSceneBuilder(
  index: number,
  rawScene: Scene,
  sceneNumber: number,
): { code: string[]; charCount: number; partCount: number } {
  const scene = toTownScene(rawScene) ?? {
    id: rawScene.id,
    kind: "town" as const,
    durationInFrames: rawScene.durationInFrames,
    caption: rawScene.caption,
    narration: rawScene.narration,
    speech: rawScene.caption ? { text: rawScene.caption } : undefined,
  };
  const timeOfDay: TimeOfDay = scene.timeOfDay ?? "day";
  const buildings = scene.buildings && scene.buildings.length > 0 ? scene.buildings : DEFAULT_BUILDINGS;
  const cast = normalizeCast(scene);
  const lines: string[] = [];
  const fnName = `buildScene${index}`;

  lines.push(`-- =====================================================================`);
  lines.push(`-- SCENE ${sceneNumber}: ${scene.id} — ${commentText(scene.caption ?? "")}`);
  if (scene.speech) {
    lines.push(`--   speech: [${commentText(scene.speech.speaker ?? "")}] ${commentText(scene.speech.text)}`);
  }
  if (scene.narration) {
    lines.push(`--   narration: ${commentText(scene.narration)}`);
  }
  lines.push(`-- =====================================================================`);
  lines.push(`local function ${fnName}()`);
  lines.push(`\tlocal timeOfDay = ${luaString(timeOfDay)}`);
  lines.push(`\tlocal folder = Instance.new("Folder")`);
  lines.push(`\tfolder.Name = ${luaString(`Scene${sceneNumber}_${scene.id}`)}`);
  lines.push(`\tbuildGround(folder)`);

  let partCount = 0;
  lines.push("");
  lines.push("\t-- buildings & striped market booths");
  for (const building of buildings) {
    lines.push(...emitBuildingLines(building, "\t"));
    partCount += building.kind === "stall" ? 30 : building.kind === "tree" ? 10 : building.kind === "pond" ? 8 : building.kind === "lamp" ? 3 : boxesFor(building).length;
  }

  lines.push("");
  lines.push("\t-- blocky village chief & residents");
  const charVars: string[] = [];
  cast.forEach((character, charIndex) => {
    const varName = `char${charIndex + 1}`;
    charVars.push(varName);
    lines.push(
      `\tlocal ${varName} = makeCharacter({ id = ${luaString(character.id)}, role = ${luaString(character.role)}, x = ${num(character.x)}, y = ${num(character.y)}, action = ${luaString(character.action)}, hat = ${luaString(character.hat)}, shirt = ${luaString(character.shirt)}, pants = ${luaString(character.pants)}, skin = ${luaString(character.skin)}, flip = ${character.flip ? "true" : "false"} }, folder)`,
    );
  });

  if (scene.speech && charVars.length > 0) {
    lines.push("");
    lines.push("\t-- speech bubble");
    lines.push(
      `\taddSpeechBubble(${charVars[0]}.head, ${luaString(scene.speech.speaker ?? "")}, ${luaString(scene.speech.text)})`,
    );
    partCount += 1;
  }

  const props = scene.props ?? [];
  if (props.length > 0) {
    lines.push("");
    lines.push("\t-- floating props above the mayor");
    const mayor = cast.find((c) => c.role === "mayor") ?? cast[0];
    const mx = mayor ? mayor.x : 6;
    const my = mayor ? mayor.y : 6;
    props.forEach((prop, propIndex) => {
      const angle = propIndex * 2.2 + 0.6;
      const gx = mx + Math.cos(angle) * 0.85;
      const gy = my + Math.sin(angle) * 0.85;
      const gz = 2.5 + (propIndex % 3) * 0.22;
      lines.push(`\tbuildProp(folder, ${luaString(prop)}, ${num(gx)}, ${num(gy)}, ${num(gz)})`);
      partCount += 1;
    });
  }

  lines.push("");
  lines.push(`\treturn { folder = folder, characters = { ${charVars.join(", ")} } }`);
  lines.push("end");
  lines.push("");

  return { code: lines, charCount: cast.length, partCount };
}

/* ------------------------------------------------------------------ */
/* Public: Luau script                                                 */
/* ------------------------------------------------------------------ */

export function robloxFileName(script: ReelScript): string {
  const slug = script.slug ?? `${script.template}-reel`;
  return `${slug}.roblox.luau`;
}

export function buildRobloxLuau(script: ReelScript): string {
  const timeline = buildTimeline(script);
  const fps = timeline.fps;
  const lines: string[] = [];

  lines.push("--!strict");
  lines.push("-- =====================================================================");
  lines.push(`-- reels-studio v4 · Roblox Studio Luau export`);
  lines.push(`-- title   : ${commentText(script.title)}`);
  lines.push(`-- slug    : ${script.slug ?? "(none)"}`);
  lines.push(`-- template: ${script.template} · renderer: ${script.renderer ?? "roblox-studio"}`);
  lines.push(
    `-- length  : ${timeline.scenes.length} scenes · ${timeline.totalFrames} frames @ ${fps}fps (${(timeline.totalFrames / fps).toFixed(1)}s) · 1080x1920`,
  );
  lines.push("-- how-to  : Roblox Studio → View → Explorer → ServerScriptService → add this as a");
  lines.push("--           Script (Luau) and press ▶ Play. Or paste into Claude Code with the");
  lines.push("--           Roblox Studio MCP prompt exported next to this file.");
  lines.push("-- =====================================================================");
  lines.push("");
  lines.push(LUAU_RUNTIME);

  /* ---------- one builder per scene ---------- */
  const specs: Array<{
    id: string;
    builder: string;
    seconds: number;
    caption: string;
    timeOfDay: string;
    weather: string;
    focus: { x: number; y: number; zoom: number };
  }> = [];

  const firstScene = timeline.scenes[0]?.scene;
  const firstTown = toTownScene(firstScene);
  const hookSeconds = timeline.hook.durationInFrames / fps;
  specs.push({
    id: "hook",
    builder: "buildScene1",
    seconds: Number(hookSeconds.toFixed(2)),
    caption: `${script.hook.text.replace(/\n/g, " ")} ${script.hook.subtext ?? ""}`.trim(),
    timeOfDay: firstTown?.timeOfDay ?? "day",
    weather: "clear",
    focus: FOCUS.wide,
  });

  timeline.scenes.forEach((span, index) => {
    const sceneNumber = index + 1;
    const emitted = emitSceneBuilder(sceneNumber, span.scene, sceneNumber);
    lines.push(...emitted.code);
    specs.push({
      id: span.scene.id,
      builder: `buildScene${sceneNumber}`,
      seconds: Number((span.durationInFrames / fps).toFixed(2)),
      caption: span.scene.caption ?? "",
      timeOfDay: toTownScene(span.scene)?.timeOfDay ?? "day",
      weather: toTownScene(span.scene)?.weather ?? "clear",
      focus: FOCUS[toTownScene(span.scene)?.focus ?? "wide"],
    });
  });

  const lastScene = timeline.scenes[timeline.scenes.length - 1]?.scene;
  const lastTown = toTownScene(lastScene);
  specs.push({
    id: "cta",
    builder: `buildScene${Math.max(1, timeline.scenes.length)}`,
    seconds: Number((timeline.cta.durationInFrames / fps).toFixed(2)),
    caption: `${script.cta.text.replace(/\n/g, " ")} ${script.cta.subtext ?? ""}`.trim(),
    timeOfDay: lastTown?.timeOfDay ?? "day",
    weather: "clear",
    focus: FOCUS.wide,
  });

  /* ---------- scene specs + playback ---------- */
  lines.push("-- =====================================================================");
  lines.push("-- Scene order & camera keyframes (CFrame) — mirrors the Remotion timeline");
  lines.push("-- =====================================================================");
  lines.push("local SCENE_SPECS = {");
  for (const spec of specs) {
    lines.push(
      `\t{ id = ${luaString(spec.id)}, build = ${spec.builder}, seconds = ${spec.seconds.toFixed(2)}, timeOfDay = ${luaString(spec.timeOfDay)}, weather = ${luaString(spec.weather)}, focus = { x = ${spec.focus.x}, y = ${spec.focus.y}, zoom = ${spec.focus.zoom} }, caption = ${luaString(spec.caption)} },`,
    );
  }
  lines.push("}");
  lines.push("");
  lines.push("local LOOP_FOREVER = false -- set true to loop the reel forever");
  lines.push("");
  lines.push("local builtScenes = {}");
  lines.push("local function getScene(spec)");
  lines.push("\tif not builtScenes[spec.build] then");
  lines.push("\t\tbuiltScenes[spec.build] = spec.build()");
  lines.push("\tend");
  lines.push("\treturn builtScenes[spec.build]");
  lines.push("end");
  lines.push("");
  lines.push("local function showOnly(folder)");
  lines.push("\tfor _, entry in pairs(builtScenes) do");
  lines.push("\t\tentry.folder.Parent = (entry.folder == folder) and SCENE_ROOT or nil");
  lines.push("\tend");
  lines.push("end");
  lines.push("");
  lines.push("local function playReel()");
  lines.push("\tlocal camera = Workspace.CurrentCamera");
  lines.push("\tif not camera then");
  lines.push('\t\ttask.wait(0.1)');
  lines.push("\t\tcamera = Workspace.CurrentCamera");
  lines.push("\tend");
  lines.push("\tcamera.CameraType = Enum.CameraType.Scriptable");
  lines.push("\tcamera.FieldOfView = 50");
  lines.push("");
  lines.push("\tfor _, spec in ipairs(SCENE_SPECS) do");
  lines.push("\t\tlocal scene = getScene(spec)");
  lines.push("\t\tshowOnly(scene.folder)");
  lines.push("\t\tapplyLighting(spec.timeOfDay)");
  lines.push("\t\tcamera.CFrame = focusCamera(spec.focus, 0)");
  lines.push("\t\tlocal tween = TweenService:Create(");
  lines.push("\t\t\tcamera,");
  lines.push("\t\t\tTweenInfo.new(spec.seconds, Enum.EasingStyle.Sine, Enum.EasingDirection.InOut),");
  lines.push("\t\t\t{ CFrame = focusCamera(spec.focus, 1) }");
  lines.push("\t\t)");
  lines.push("\t\ttween:Play()");
  lines.push(`\t\tprint("[reels-studio] SCENE " .. spec.id .. " — " .. spec.caption)`);
  lines.push("\t\ttask.wait(spec.seconds)");
  lines.push("\tend");
  lines.push("end");
  lines.push("");
  lines.push("repeat");
  lines.push("\tlocal ok, err = pcall(playReel)");
  lines.push("\tif not ok then");
  lines.push('\t\twarn("[reels-studio] playback error: " .. tostring(err))');
  lines.push("\t\tbreak");
  lines.push("\tend");
  lines.push("until not LOOP_FOREVER");
  lines.push("");

  return lines.join("\n");
}

/* ------------------------------------------------------------------ */
/* Public: Claude Code + Roblox Studio MCP prompt                      */
/* ------------------------------------------------------------------ */

export function buildRobloxMcpPrompt(script: ReelScript, luau: string): string {
  const timeline = buildTimeline(script);
  const fileName = robloxFileName(script);
  const sceneLines = timeline.scenes.map((span, index) => {
    const town = toTownScene(span.scene);
    const caption = span.scene.caption ?? "";
    const speech = town?.speech ? ` / 말풍선: [${town.speech.speaker ?? ""}] ${town.speech.text}` : "";
    return `  ${index + 1}. ${span.scene.id} — "${caption}" (${(span.durationInFrames / timeline.fps).toFixed(1)}s · ${town?.timeOfDay ?? "day"} · ${town?.focus ?? "wide"})${speech}`;
  });

  return [
    "Roblox Studio MCP로 이 릴스 장면을 실제 Roblox Studio에 만들어 주고 카메라까지 세팅해 줘.",
    "",
    `프로젝트: reels-studio v4 — "${script.title}"`,
    `내보낸 Luau 파일: out/${fileName} (아래 전체 코드와 동일)`,
    `총 ${timeline.scenes.length}개 장면 · ${(timeline.totalFrames / timeline.fps).toFixed(1)}초 · 1080x1920 세로 릴스`,
    "",
    "장면 목록:",
    ...sceneLines,
    "",
    "요청 사항:",
    "1. Roblox Studio에서 새 Place(빈 Baseplate)를 열어 줘.",
    "2. Studio MCP 도구로 아래 Luau 스크립트를 ServerScriptService에 Script로 추가하고 실행(▶ Play)해 줘.",
    "   - 스크립트가 다이오라마 지형, 파스텔 거리, 빨강·흰색 줄무늬 마켓 부스, 블록 캐릭터(이장님·주민), 말풍선,",
    "     조명(day/sunset/night)과 장면별 카메라 CFrame 키프레임을 자동으로 만든다.",
    "3. 실행 후 오류가 나면 오류 메시지와 해당 줄을 알려 주고, 파트가 너무 많으면 강조 파트만 남겨도 좋아.",
    "4. 플레이 중 화면을 9:16 세로로 녹화(또는 Studio 스크린샷)해서 확인할 수 있게 준비해 줘.",
    "   - 카메라: CameraType = Scriptable, FieldOfView = 50, 장면마다 Sine InOut 트윈.",
    "   - 배경음악 분위기 메모: TEMPOREX – Numbers 느낌의 잔잔한 루프 (저작권 있는 오디오 파일은 넣지 말 것).",
    "   - 캐릭터는 이 스크립트의 독자적 블록 디자인만 사용할 것 (외부 캐릭터/상표 에셋 금지).",
    "",
    "Luau 스크립트:",
    "```lua",
    luau.trimEnd(),
    "```",
    "",
  ].join("\n");
}

export interface RobloxExportPackage {
  fileName: string;
  luau: string;
  prompt: string;
  stats: {
    scenes: number;
    lines: number;
    characters: number;
    parts: number;
  };
}

export function exportRobloxPackage(script: ReelScript): RobloxExportPackage {
  const luau = buildRobloxLuau(script);
  const prompt = buildRobloxMcpPrompt(script, luau);
  let characters = 0;
  let parts = 0;
  for (const span of buildTimeline(script).scenes) {
    const town = toTownScene(span.scene);
    const cast = normalizeCast(town);
    characters += cast.length;
    const buildings = town?.buildings && town.buildings.length > 0 ? town.buildings : DEFAULT_BUILDINGS;
    for (const building of buildings) {
      if (building.kind === "stall") parts += 30;
      else if (building.kind === "tree") parts += 10;
      else if (building.kind === "pond") parts += 8;
      else if (building.kind === "lamp") parts += 3;
      else parts += boxesFor(building).length;
    }
    parts += cast.length * 26 + (town?.props?.length ?? 0);
  }
  return {
    fileName: robloxFileName(script),
    luau,
    prompt,
    stats: {
      scenes: buildTimeline(script).scenes.length,
      lines: luau.split("\n").length,
      characters,
      parts,
    },
  };
}
