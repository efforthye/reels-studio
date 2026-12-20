/**
 * ThreeTownScene — v4 real-3D pastel diorama renderer (three.js, no @remotion/three).
 *
 * Look: bright pastel sky, glossy plastic-shaded blocks, striped red/white
 * market booths & awnings, chubby R6-style blocky characters with expressive
 * faces + ears/hats, soft directional shadows, and a smooth perspective
 * camera pan/dolly.
 *
 * Driven deterministically by the Remotion frame (`localFrame` prop): on every
 * frame we update transforms and call `renderer.render()` synchronously inside
 * a layout effect, so Remotion stills/video and the live Studio player match.
 *
 * If a WebGL context cannot be created (old GPU / locked-down browser), the
 * `fallback` (classic SVG TownStage) is shown instead — no crash.
 */
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type {
  CharacterAction,
  CharacterRole,
  HatKind,
  TimeOfDay,
  TownBuilding,
  TownCharacter,
  TownFocus,
  TownPalette,
  TownProp,
  Weather,
} from "../../core/schema";
import { shadeHex } from "../../core/theme";
import {
  CAMERA_AZIMUTH,
  THREE_ASPECT,
  THREE_FOV,
  THREE_HEIGHT,
  THREE_WIDTH,
  computeThreeCamera,
  type ThreeCameraOverride,
} from "./threeCamera";
import { DEFAULT_PALETTES, boxesForBuilding, defaultDimsFor } from "./townLayout";

/* ------------------------------------------------------------------ */
/* Public props                                                        */
/* ------------------------------------------------------------------ */

export interface ThreeTownStageProps {
  timeOfDay: TimeOfDay;
  weather: Weather;
  focus: TownFocus;
  buildings: TownBuilding[];
  characters: Array<
    TownCharacter & { id?: string; role?: CharacterRole; scale?: number; flip?: boolean }
  >;
  cameraOverride?: ThreeCameraOverride;
  localFrame: number;
  durationInFrames: number;
  showLabels?: boolean;
  /** Floating emoji-style props around the mayor (sparkle/heart/bread/note/coin). */
  propsForScene?: TownProp[];
  /** Rendered when WebGL is unavailable (classic SVG stage). */
  fallback?: React.ReactNode;
}

/* ------------------------------------------------------------------ */
/* Shared geometry / material caches (process-scoped, tiny)            */
/* ------------------------------------------------------------------ */

const geoCache = new Map<string, THREE.BufferGeometry>();
const matCache = new Map<string, THREE.Material>();

function roundedBoxGeo(w: number, h: number, d: number, radius: number): THREE.BufferGeometry {
  const r = Math.max(0.008, Math.min(radius, w * 0.45, h * 0.45, d * 0.45));
  const key = `rbox:${w.toFixed(3)}:${h.toFixed(3)}:${d.toFixed(3)}:${r.toFixed(3)}`;
  const cached = geoCache.get(key);
  if (cached) return cached;

  const iw = Math.max(0.02, w - 2 * r);
  const ih = Math.max(0.02, h - 2 * r);
  const ir = Math.max(0.005, Math.min(r * 0.999, iw / 2 - 0.004, ih / 2 - 0.004));
  const x = -iw / 2;
  const y = -ih / 2;
  const shape = new THREE.Shape();
  shape.moveTo(x + ir, y);
  shape.lineTo(x + iw - ir, y);
  shape.quadraticCurveTo(x + iw, y, x + iw, y + ir);
  shape.lineTo(x + iw, y + ih - ir);
  shape.quadraticCurveTo(x + iw, y + ih, x + iw - ir, y + ih);
  shape.lineTo(x + ir, y + ih);
  shape.quadraticCurveTo(x, y + ih, x, y + ih - ir);
  shape.lineTo(x, y + ir);
  shape.quadraticCurveTo(x, y, x + ir, y);

  const depth = Math.max(0.02, d - 2 * r);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: r,
    bevelSize: r,
    bevelOffset: 0,
    bevelSegments: 2,
    curveSegments: 3,
  });
  geo.translate(0, 0, -depth / 2);
  geo.computeVertexNormals();
  geoCache.set(key, geo);
  return geo;
}

function boxGeo(w: number, h: number, d: number): THREE.BufferGeometry {
  const key = `box:${w.toFixed(3)}:${h.toFixed(3)}:${d.toFixed(3)}`;
  const cached = geoCache.get(key);
  if (cached) return cached;
  const geo = new THREE.BoxGeometry(w, h, d);
  geoCache.set(key, geo);
  return geo;
}

function sphereGeo(radius: number, segments = 14): THREE.BufferGeometry {
  const key = `sph:${radius.toFixed(3)}:${segments}`;
  const cached = geoCache.get(key);
  if (cached) return cached;
  const geo = new THREE.SphereGeometry(radius, segments, Math.max(6, Math.round(segments * 0.7)));
  geoCache.set(key, geo);
  return geo;
}

function cylinderGeo(rTop: number, rBottom: number, h: number, segments = 14): THREE.BufferGeometry {
  const key = `cyl:${rTop.toFixed(3)}:${rBottom.toFixed(3)}:${h.toFixed(3)}:${segments}`;
  const cached = geoCache.get(key);
  if (cached) return cached;
  const geo = new THREE.CylinderGeometry(rTop, rBottom, h, segments);
  geoCache.set(key, geo);
  return geo;
}

interface PlasticOptions {
  roughness?: number;
  metalness?: number;
  emissive?: string;
  emissiveIntensity?: number;
  opacity?: number;
  transparent?: boolean;
}

/** Glossy plastic-shaded material (the toy/Roblox-like look). */
function plastic(color: string, opts: PlasticOptions = {}): THREE.MeshStandardMaterial {
  const key = `std:${color}:${opts.roughness ?? 0.32}:${opts.metalness ?? 0.05}:${opts.emissive ?? "-"}:${opts.emissiveIntensity ?? 0}:${opts.opacity ?? 1}:${opts.transparent ? 1 : 0}`;
  const cached = matCache.get(key);
  if (cached) return cached as THREE.MeshStandardMaterial;
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    roughness: opts.roughness ?? 0.32,
    metalness: opts.metalness ?? 0.05,
  });
  if (opts.emissive) {
    mat.emissive = new THREE.Color(opts.emissive);
    mat.emissiveIntensity = opts.emissiveIntensity ?? 1;
  }
  if (opts.transparent) {
    mat.transparent = true;
    mat.opacity = opts.opacity ?? 1;
  }
  matCache.set(key, mat);
  return mat;
}

function basicMat(color: string, opts: { opacity?: number; transparent?: boolean; additive?: boolean } = {}): THREE.MeshBasicMaterial {
  const key = `basic:${color}:${opts.opacity ?? 1}:${opts.transparent ? 1 : 0}:${opts.additive ? 1 : 0}`;
  const cached = matCache.get(key);
  if (cached) return cached as THREE.MeshBasicMaterial;
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color) });
  if (opts.transparent) {
    mat.transparent = true;
    mat.opacity = opts.opacity ?? 1;
  }
  if (opts.additive) mat.blending = THREE.AdditiveBlending;
  matCache.set(key, mat);
  return mat;
}

function mesh(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  opts: { cast?: boolean; receive?: boolean } = {},
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = opts.cast ?? false;
  m.receiveShadow = opts.receive ?? false;
  return m;
}

/* ------------------------------------------------------------------ */
/* Palettes by time of day                                             */
/* ------------------------------------------------------------------ */

interface SkyPalette {
  top: string;
  mid: string;
  bottom: string;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  sun: string;
  sunIntensity: number;
  sunPos: [number, number, number];
  fill: string;
  fillIntensity: number;
  cloud: string;
  cloudEmissive: number;
  envIntensity: number;
}

const SKY: Record<TimeOfDay, SkyPalette> = {
  day: {
    top: "#63bcff",
    mid: "#b8e6ff",
    bottom: "#fff4d6",
    hemiSky: "#ffffff",
    hemiGround: "#ffe7c7",
    hemiIntensity: 1.15,
    sun: "#fff5da",
    sunIntensity: 2.55,
    sunPos: [9, 16, 10],
    fill: "#ffc9dc",
    fillIntensity: 0.55,
    cloud: "#ffffff",
    cloudEmissive: 0.2,
    envIntensity: 0.55,
  },
  sunset: {
    top: "#6553b6",
    mid: "#ff9c8d",
    bottom: "#ffe0ab",
    hemiSky: "#ffd9c6",
    hemiGround: "#8b6aa8",
    hemiIntensity: 0.95,
    sun: "#ffb469",
    sunIntensity: 2.2,
    sunPos: [-10, 8, 8],
    fill: "#b48cff",
    fillIntensity: 0.5,
    cloud: "#ffe4d4",
    cloudEmissive: 0.22,
    envIntensity: 0.45,
  },
  night: {
    top: "#0a1134",
    mid: "#1d2b63",
    bottom: "#4a4b98",
    hemiSky: "#9fb5ff",
    hemiGround: "#2c3362",
    hemiIntensity: 0.62,
    sun: "#cfdaff",
    sunIntensity: 1.05,
    sunPos: [8, 14, 6],
    fill: "#7a5cff",
    fillIntensity: 0.38,
    cloud: "#5662a6",
    cloudEmissive: 0.1,
    envIntensity: 0.26,
  },
};

function makeSkyTexture(timeOfDay: TimeOfDay): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 16;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  const sky = SKY[timeOfDay];
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, sky.top);
    grad.addColorStop(0.55, sky.mid);
    grad.addColorStop(1, sky.bottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 16, 512);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function glowTexture(): THREE.CanvasTexture {
  const key = "glow-texture";
  const cached = matCache.get(key);
  if (cached) return cached as unknown as THREE.CanvasTexture;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.35, "rgba(255,255,255,0.55)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  matCache.set(key, texture as unknown as THREE.Material);
  return texture;
}

/* ------------------------------------------------------------------ */
/* RNG helpers (deterministic)                                         */
/* ------------------------------------------------------------------ */

function hash(index: number): number {
  const value = Math.sin(index * 12.9898 + 4.1414) * 43758.5453;
  return value - Math.floor(value);
}

/* ------------------------------------------------------------------ */
/* World refs                                                          */
/* ------------------------------------------------------------------ */

interface CharRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  eyeGroups: THREE.Group[];
  smile: THREE.Mesh;
  openMouth: THREE.Mesh;
  action: CharacterAction;
  seed: number;
}

interface PropRig {
  mesh: THREE.Object3D;
  angle0: number;
  radius: number;
  baseY: number;
  speed: number;
  phase: number;
}

interface CloudRig {
  obj: THREE.Object3D;
  x0: number;
  speed: number;
}

interface WeatherSeed {
  x: number;
  z: number;
  o: number;
  s: number;
}

interface World {
  root: THREE.Group;
  chars: CharRig[];
  props: PropRig[];
  clouds: CloudRig[];
  mayorPos: [number, number, number];
  rain?: THREE.LineSegments;
  snow?: THREE.Points;
  weatherSeeds: WeatherSeed[];
  disposables: Array<{ dispose(): void }>;
}

/* ------------------------------------------------------------------ */
/* World builders                                                      */
/* ------------------------------------------------------------------ */

function addGround(root: THREE.Group, buildings: TownBuilding[]): void {
  // pastel diorama slab
  root.add(
    mesh(roundedBoxGeo(13.7, 1.0, 13.7, 0.55), plastic("#f0bf96", { roughness: 0.6, metalness: 0 }), 0, -1.0, 0, {
      cast: true,
      receive: true,
    }),
  );
  // grass top (y = 0)
  root.add(
    mesh(roundedBoxGeo(13.0, 0.56, 13.0, 0.4), plastic("#8be39c", { roughness: 0.55, metalness: 0 }), 0, -0.28, 0, {
      receive: true,
    }),
  );

  // cream roads (same layout as the 2D town)
  const roadMat = plastic("#f8e7b8", { roughness: 0.6, metalness: 0 });
  root.add(mesh(boxGeo(12, 0.06, 0.8), roadMat, 0, -0.01, 5.54 - 6, { receive: true }));
  root.add(mesh(boxGeo(0.8, 0.06, 12), roadMat, 5.54 - 6, -0.01, 0, { receive: true }));
  root.add(mesh(roundedBoxGeo(1.7, 0.07, 1.9, 0.2), plastic("#fbeecb", { roughness: 0.6, metalness: 0 }), 4.3 - 6, -0.005, 4.2 - 6, { receive: true }));

  // stepping stones along the roads
  const tileA = plastic("#f2daa0", { roughness: 0.65, metalness: 0 });
  const tileB = plastic("#fff3d2", { roughness: 0.65, metalness: 0 });
  for (let index = 0; index < 9; index += 1) {
    const gx = index * 1.45 + 0.5;
    if (Math.abs(gx - 5.5) < 1.0) continue;
    root.add(mesh(roundedBoxGeo(0.56, 0.025, 0.5, 0.12), index % 2 === 0 ? tileA : tileB, gx - 6, 0.03, 5.54 - 6, {}));
    root.add(mesh(roundedBoxGeo(0.5, 0.025, 0.56, 0.12), index % 2 === 0 ? tileB : tileA, 5.54 - 6, 0.03, gx - 6, {}));
  }

  // little pastel flowers on the grass
  const flowerColors = ["#ff8fab", "#ffd447", "#ffffff", "#b48cff", "#ff9f43"];
  const stemMat = plastic("#4fae68", { roughness: 0.6, metalness: 0 });
  const insideBuilding = (gx: number, gy: number) =>
    buildings.some((b) => {
      const dims = defaultDimsFor(b.kind);
      const w = b.w ?? dims.w;
      const d = b.d ?? dims.d;
      return gx > b.x - 0.35 && gx < b.x + w + 0.35 && gy > b.y - 0.35 && gy < b.y + d + 0.35;
    });
  let placed = 0;
  for (let index = 0; index < 90 && placed < 26; index += 1) {
    const gx = 0.5 + hash(index + 3) * 11.0;
    const gy = 0.5 + hash(index + 43) * 11.0;
    if (Math.abs(gx - 5.5) < 1.1 || Math.abs(gy - 5.5) < 1.1) continue;
    if (insideBuilding(gx, gy)) continue;
    const wx = gx - 6;
    const wz = gy - 6;
    const hgt = 0.16 + hash(index + 83) * 0.1;
    root.add(mesh(cylinderGeo(0.022, 0.028, hgt, 5), stemMat, wx, hgt / 2, wz, {}));
    const head = mesh(sphereGeo(0.085, 8), plastic(flowerColors[placed % flowerColors.length], { roughness: 0.5, metalness: 0 }), wx, hgt + 0.04, wz, {});
    head.scale.set(1, 0.72, 1);
    root.add(head);
    placed += 1;
  }
}

function addStripedAwning(
  group: THREE.Group,
  b: TownBuilding,
  w: number,
  d: number,
  h: number,
  z0: number,
): void {
  // red/white striped awning sloping down over the +x face
  const stripes = 6;
  const stripeD = d / stripes;
  const xEdge = b.x + w - 6;
  for (let index = 0; index < stripes; index += 1) {
    const zc = b.y + stripeD * (index + 0.5) - 6;
    const color = index % 2 === 0 ? "#ff5a5f" : "#fffaf2";
    const stripe = mesh(roundedBoxGeo(0.56, 0.085, stripeD * 0.97, 0.03), plastic(color, { roughness: 0.35 }), xEdge + 0.2, z0 + h * 0.68, zc, {
      cast: true,
    });
    stripe.rotation.z = -0.26;
    group.add(stripe);
  }
}

function addWindows(
  group: THREE.Group,
  b: TownBuilding,
  w: number,
  d: number,
  h: number,
  z0: number,
  timeOfDay: TimeOfDay,
): void {
  const isNight = timeOfDay === "night";
  const isSunset = timeOfDay === "sunset";
  const glassColor = isNight ? "#ffe49c" : isSunset ? "#ffdcb0" : "#cdefff";
  const emissive = isNight ? 1.9 : isSunset ? 0.65 : 0.18;
  const glass = plastic(glassColor, { roughness: 0.12, metalness: 0.05, emissive: glassColor, emissiveIntensity: emissive });
  const frame = plastic("#fffaf0", { roughness: 0.4 });
  const xEdge = b.x + w - 6;
  const zEdge = b.y + d - 6;

  const windowX = (gz: number, gy: number, ww: number, wh: number) => {
    group.add(mesh(roundedBoxGeo(0.05, wh + 0.1, ww + 0.1, 0.02), frame, xEdge + 0.02, z0 + gy, gz, {}));
    group.add(mesh(roundedBoxGeo(0.06, wh, ww, 0.02), glass, xEdge + 0.035, z0 + gy, gz, {}));
  };
  const windowZ = (gx: number, gy: number, ww: number, wh: number) => {
    group.add(mesh(roundedBoxGeo(ww + 0.1, wh + 0.1, 0.05, 0.02), frame, gx, z0 + gy, zEdge + 0.02, {}));
    group.add(mesh(roundedBoxGeo(ww, wh, 0.06, 0.02), glass, gx, z0 + gy, zEdge + 0.035, {}));
  };

  const gxCenter = b.x + w / 2 - 6;
  if (b.kind === "hall") {
    windowX(b.y + d * 0.15 - 6, h * 0.52, 0.4, 0.42);
    windowX(b.y + d * 0.85 - 6, h * 0.52, 0.4, 0.42);
    windowZ(gxCenter - w * 0.28, h * 0.52, 0.44, 0.42);
    windowZ(gxCenter + w * 0.28, h * 0.52, 0.44, 0.42);
  } else if (b.kind === "tower") {
    windowX(b.y + d * 0.5 - 6, h * 0.8, 0.42, 0.32);
    windowX(b.y + d * 0.5 - 6, h * 0.55, 0.42, 0.32);
    windowZ(gxCenter, h * 0.8, 0.42, 0.32);
    windowZ(gxCenter, h * 0.55, 0.42, 0.32);
  } else {
    // house / bakery / shop
    windowX(b.y + d * 0.74 - 6, h * 0.56, Math.min(0.5, d * 0.26), Math.min(0.4, h * 0.34));
    windowZ(gxCenter - w * 0.22, h * 0.56, 0.42, Math.min(0.4, h * 0.34));
    windowZ(gxCenter + w * 0.22, h * 0.56, 0.42, Math.min(0.4, h * 0.34));
  }
}

function buildBooth(group: THREE.Group, b: TownBuilding): number {
  const dims = defaultDimsFor("stall");
  const w = b.w ?? dims.w;
  const d = b.d ?? dims.d;
  const h = b.h ?? dims.h;
  const z0 = b.z ?? 0;
  const cx = b.x + w / 2 - 6;
  const cz = b.y + d / 2 - 6;

  const red = plastic("#ff5a5f", { roughness: 0.32 });
  const white = plastic("#fffaf2", { roughness: 0.35 });
  const cream = plastic("#fff1d6", { roughness: 0.45 });
  const wood = plastic("#e2b06e", { roughness: 0.55 });
  const counterH = Math.max(0.52, h * 0.62);
  const canopyY = Math.max(counterH + 0.62, h);

  // counter
  group.add(mesh(roundedBoxGeo(w * 0.95, counterH, d * 0.82, 0.09), cream, cx, z0 + counterH / 2, cz, { cast: true, receive: true }));
  // vertical red/white stripes on the front (+z) face
  const stripeCount = 5;
  const stripeW = (w * 0.95) / stripeCount;
  for (let index = 0; index < stripeCount; index += 1) {
    const sx = cx - (w * 0.95) / 2 + stripeW * (index + 0.5);
    group.add(
      mesh(
        roundedBoxGeo(stripeW * 0.86, counterH * 0.74, 0.05, 0.02),
        index % 2 === 0 ? red : white,
        sx,
        z0 + counterH * 0.46,
        cz + d * 0.41 + 0.025,
        {},
      ),
    );
  }
  // 4 poles
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      group.add(mesh(roundedBoxGeo(0.075, canopyY + 0.2, 0.075, 0.03), white, cx + sx * w * 0.43, z0 + (canopyY + 0.2) / 2, cz + sz * d * 0.39, { cast: true }));
    }
  }
  // striped red/white canopy
  const canopyStripes = 6;
  const canopyD = (d * 1.08) / canopyStripes;
  for (let index = 0; index < canopyStripes; index += 1) {
    const zc = cz - (d * 1.08) / 2 + canopyD * (index + 0.5);
    const color = index % 2 === 0 ? red : white;
    group.add(mesh(roundedBoxGeo(w * 1.16, 0.11, canopyD * 0.97, 0.04), color, cx, z0 + canopyY + 0.26, zc, { cast: true }));
    // scalloped front valance
    group.add(mesh(roundedBoxGeo(w * 1.16, 0.15, 0.05, 0.025), color, cx, z0 + canopyY + 0.15, cz + d * 0.54 + 0.01, {}));
  }
  // goods: wooden crates with fruit
  const fruitMats = [
    plastic("#ff9f43", { roughness: 0.35 }),
    plastic("#ff6b6b", { roughness: 0.35 }),
    plastic("#8ce99a", { roughness: 0.35 }),
    plastic("#ffd447", { roughness: 0.35 }),
  ];
  for (let crate = 0; crate < 2; crate += 1) {
    const crateX = cx + (crate === 0 ? -w * 0.22 : w * 0.22);
    const crateZ = cz + d * 0.08;
    group.add(mesh(roundedBoxGeo(0.4, 0.17, 0.3, 0.045), wood, crateX, z0 + counterH + 0.085, crateZ, { cast: true }));
    for (let fruit = 0; fruit < 3; fruit += 1) {
      const fx = crateX + (fruit - 1) * 0.115;
      group.add(mesh(sphereGeo(0.072, 10), fruitMats[(crate * 2 + fruit) % fruitMats.length], fx, z0 + counterH + 0.2, crateZ + (fruit === 1 ? 0.04 : -0.02), { cast: true }));
    }
  }
  // little price sign
  group.add(mesh(roundedBoxGeo(0.42, 0.24, 0.05, 0.03), white, cx - w * 0.02, z0 + counterH + 0.18, cz + d * 0.3, {}));
  group.add(mesh(sphereGeo(0.06, 8), red, cx - w * 0.02, z0 + counterH + 0.19, cz + d * 0.3 + 0.035, {}));

  return z0 + canopyY + 0.5;
}

function buildTree(group: THREE.Group, b: TownBuilding): number {
  const dims = defaultDimsFor("tree");
  const w = b.w ?? dims.w;
  const d = b.d ?? dims.d;
  const z0 = b.z ?? 0;
  const cx = b.x + w / 2 - 6;
  const cz = b.y + d / 2 - 6;
  const scale = Math.max(0.8, Math.min(1.35, (w + d) / 1.85));

  group.add(mesh(roundedBoxGeo(0.26 * scale, 0.6, 0.26 * scale, 0.08), plastic("#b0764a", { roughness: 0.55 }), cx, z0 + 0.3, cz, { cast: true }));
  group.add(mesh(roundedBoxGeo(0.95 * scale, 0.5 * scale, 0.95 * scale, 0.24), plastic("#6fd18a", { roughness: 0.45 }), cx, z0 + 0.78 * scale, cz, { cast: true }));
  group.add(mesh(roundedBoxGeo(0.74 * scale, 0.42 * scale, 0.74 * scale, 0.2), plastic("#8ae29e", { roughness: 0.42 }), cx, z0 + 1.16 * scale, cz, { cast: true }));
  group.add(mesh(roundedBoxGeo(0.5 * scale, 0.36 * scale, 0.5 * scale, 0.17), plastic("#aaf0ba", { roughness: 0.4 }), cx, z0 + 1.5 * scale, cz, { cast: true }));
  const fruitColors = ["#ff7b8a", "#ffd447", "#ff9f68"];
  for (let index = 0; index < 3; index += 1) {
    const angle = index * 2.1 + (b.x * 3.1 + b.y * 1.7);
    const fruit = mesh(sphereGeo(0.085 * scale, 10), plastic(fruitColors[index], { roughness: 0.35 }), cx + Math.cos(angle) * 0.36 * scale, z0 + (1.14 + (index % 2) * 0.14) * scale, cz + Math.sin(angle) * 0.36 * scale + 0.02, {});
    group.add(fruit);
  }
  return z0 + 1.85 * scale;
}

function buildPond(group: THREE.Group, b: TownBuilding): number {
  const dims = defaultDimsFor("pond");
  const w = b.w ?? dims.w;
  const d = b.d ?? dims.d;
  const z0 = b.z ?? 0;
  const cx = b.x + w / 2 - 6;
  const cz = b.y + d / 2 - 6;

  group.add(mesh(roundedBoxGeo(w + 0.24, 0.15, d + 0.24, 0.5), plastic("#efe2c4", { roughness: 0.6 }), cx, z0 + 0.05, cz, { receive: true }));
  group.add(
    mesh(roundedBoxGeo(w, 0.12, d, 0.35), plastic("#6ec6f5", { roughness: 0.12, metalness: 0.18, emissive: "#3fa9e8", emissiveIntensity: 0.18 }), cx, z0 + 0.09, cz, {}),
  );
  group.add(mesh(roundedBoxGeo(w * 0.55, 0.03, d * 0.45, 0.12), plastic("#d4f0ff", { roughness: 0.1, metalness: 0.1, emissive: "#a8dcff", emissiveIntensity: 0.3 }), cx - w * 0.12, z0 + 0.16, cz - d * 0.1, {}));
  // lily pads
  const padMat = plastic("#7bd88f", { roughness: 0.5 });
  for (let index = 0; index < 2; index += 1) {
    const pad = mesh(cylinderGeo(0.15, 0.15, 0.03, 10), padMat, cx + (index === 0 ? 0.36 : -0.42), z0 + 0.165, cz + (index === 0 ? 0.24 : -0.26), {});
    group.add(pad);
  }
  group.add(mesh(sphereGeo(0.07, 8), plastic("#ffb3c7", { roughness: 0.45 }), cx + 0.36, z0 + 0.22, cz + 0.24, {}));
  return z0 + 0.3;
}

function buildLamp(group: THREE.Group, b: TownBuilding, timeOfDay: TimeOfDay): number {
  const dims = defaultDimsFor("lamp");
  const h = b.h ?? dims.h;
  const z0 = b.z ?? 0;
  const cx = b.x + 0.15 - 6;
  const cz = b.y + 0.15 - 6;
  const metal = plastic("#3b4468", { roughness: 0.35, metalness: 0.45 });
  group.add(mesh(cylinderGeo(0.055, 0.075, h, 10), metal, cx, z0 + h / 2, cz, { cast: true }));
  const isNight = timeOfDay === "night";
  const isSunset = timeOfDay === "sunset";
  group.add(mesh(cylinderGeo(0.16, 0.16, 0.06, 12), metal, cx, z0 + h + 0.02, cz, {}));
  group.add(
    mesh(
      sphereGeo(0.17, 14),
      plastic("#fff6c8", { roughness: 0.2, emissive: "#ffe066", emissiveIntensity: isNight ? 2.4 : isSunset ? 1.3 : 0.25 }),
      cx,
      z0 + h + 0.16,
      cz,
      {},
    ),
  );
  group.add(mesh(cylinderGeo(0.02, 0.24, 0.16, 12), metal, cx, z0 + h + 0.35, cz, { cast: true }));
  if (isNight) {
    const light = new THREE.PointLight("#ffdf8a", 22, 6, 2);
    light.position.set(cx, z0 + h + 0.15, cz);
    group.add(light);
  }
  return z0 + h + 0.5;
}

interface BuildingResult {
  group: THREE.Group;
  topY: number;
}

function buildBuilding(b: TownBuilding, timeOfDay: TimeOfDay): BuildingResult {
  const group = new THREE.Group();
  const dims = defaultDimsFor(b.kind);
  const w = b.w ?? dims.w;
  const d = b.d ?? dims.d;
  const h = b.h ?? dims.h;
  const z0 = b.z ?? 0;
  const palette: TownPalette = { ...DEFAULT_PALETTES[b.kind], ...(b.palette ?? {}) };

  let topY: number;

  if (b.kind === "stall") {
    topY = buildBooth(group, b);
  } else if (b.kind === "tree") {
    topY = buildTree(group, b);
  } else if (b.kind === "pond") {
    topY = buildPond(group, b);
  } else if (b.kind === "lamp") {
    topY = buildLamp(group, b, timeOfDay);
  } else {
    const boxes = boxesForBuilding(b);
    topY = z0 + h;
    for (const box of boxes) {
      const bx = box.x + box.w / 2 - 6;
      const bz = box.y + box.d / 2 - 6;
      const by = box.z + box.h / 2;
      topY = Math.max(topY, box.z + box.h);
      const isWall = box.color.toLowerCase() === palette.wall.toLowerCase();
      const geo = roundedBoxGeo(box.w, box.h, box.d, isWall ? 0.07 : 0.045);
      const mat = plastic(box.color, {
        roughness: isWall ? 0.5 : 0.3,
        metalness: isWall ? 0.02 : 0.06,
      });
      group.add(mesh(geo, mat, bx, by, bz, { cast: true, receive: true }));
    }
    addWindows(group, b, w, d, h, z0, timeOfDay);
    if (b.kind === "bakery" || b.kind === "shop") {
      addStripedAwning(group, b, w, d, h, z0);
      topY = Math.max(topY, z0 + h + 0.55);
    }
  }

  return { group, topY };
}

/* ------------------------------------------------------------------ */
/* Characters                                                          */
/* ------------------------------------------------------------------ */

function createCharacter(cfg: {
  x: number;
  y: number;
  role: CharacterRole;
  action: CharacterAction;
  hat: HatKind;
  shirt: string;
  pants: string;
  skin: string;
  scale: number;
  flip: boolean;
  seed: number;
}): CharRig {
  const root = new THREE.Group();
  root.position.set(cfg.x - 6, 0, cfg.y - 6);
  root.rotation.y = CAMERA_AZIMUTH + (cfg.flip ? Math.PI : 0);
  // Chubby toy proportions: characters read big and plush next to the blocks.
  root.scale.setScalar((cfg.scale / 0.78) * 1.36);

  const body = new THREE.Group();
  root.add(body);

  const shirtMat = plastic(cfg.shirt, { roughness: 0.34, metalness: 0.05 });
  const shirtDark = plastic(shadeHex(cfg.shirt, -0.1), { roughness: 0.36, metalness: 0.04 });
  const pantsMat = plastic(cfg.pants, { roughness: 0.38, metalness: 0.04 });
  const shoeMat = plastic(shadeHex(cfg.pants, -0.32), { roughness: 0.42 });
  const skinMat = plastic(cfg.skin, { roughness: 0.42, metalness: 0.02 });
  const inkMat = plastic("#1c1b2e", { roughness: 0.3 });
  const whiteMat = plastic("#ffffff", { roughness: 0.22 });

  // legs + shoes
  for (const side of [-1, 1]) {
    body.add(mesh(roundedBoxGeo(0.26, 0.36, 0.28, 0.08), pantsMat, side * 0.17, 0.24, 0, { cast: true }));
    body.add(mesh(roundedBoxGeo(0.29, 0.15, 0.37, 0.06), shoeMat, side * 0.17, 0.075, 0.035, { cast: true }));
  }

  // torso
  body.add(mesh(roundedBoxGeo(0.7, 0.56, 0.42, 0.13), shirtMat, 0, 0.66, 0, { cast: true }));
  body.add(mesh(roundedBoxGeo(0.26, 0.2, 0.05, 0.03), whiteMat, 0, 0.57, 0.21, {}));
  body.add(mesh(roundedBoxGeo(0.12, 0.1, 0.05, 0.02), shirtDark, 0, 0.57, 0.228, {}));

  // arms (pivot at shoulder)
  const makeArm = (side: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.44, 0.87, 0);
    pivot.add(mesh(roundedBoxGeo(0.2, 0.48, 0.24, 0.085), shirtMat, 0, -0.22, 0, { cast: true }));
    pivot.add(mesh(roundedBoxGeo(0.22, 0.17, 0.25, 0.08), skinMat, 0, -0.5, 0, { cast: true }));
    body.add(pivot);
    return pivot;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  // head
  const head = new THREE.Group();
  head.position.set(0, 1.24, 0);
  body.add(head);
  head.add(mesh(roundedBoxGeo(0.75, 0.62, 0.62, 0.18), skinMat, 0, 0, 0, { cast: true }));

  // hair
  const hairColors = ["#3c2a21", "#57392a", "#2e2a3a", "#6b452c"];
  const hairMat = plastic(hairColors[Math.floor(cfg.seed * 7) % hairColors.length], { roughness: 0.52, metalness: 0 });
  head.add(mesh(roundedBoxGeo(0.79, 0.2, 0.67, 0.09), hairMat, 0, 0.27, -0.01, { cast: true }));
  head.add(mesh(roundedBoxGeo(0.79, 0.42, 0.16, 0.07), hairMat, 0, 0.05, -0.29, {}));
  head.add(mesh(roundedBoxGeo(0.15, 0.2, 0.09, 0.045), hairMat, -0.32, 0.2, 0.26, {}));
  head.add(mesh(roundedBoxGeo(0.15, 0.2, 0.09, 0.045), hairMat, 0.32, 0.2, 0.26, {}));

  // eyes
  const eyeGroups: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(side * 0.175, 0.03, 0.3);
    eye.add(mesh(roundedBoxGeo(0.16, 0.18, 0.05, 0.065), whiteMat, 0, 0, 0, {}));
    eye.add(mesh(roundedBoxGeo(0.09, 0.11, 0.05, 0.04), inkMat, -side * 0.004, -0.012, 0.02, {}));
    eye.add(mesh(sphereGeo(0.026, 8), whiteMat, -side * 0.004 - 0.026, 0.026, 0.052, {}));
    head.add(eye);
    eyeGroups.push(eye);
  }

  // blush
  const blushMat = plastic("#ff9bb3", { roughness: 0.8, metalness: 0, transparent: true, opacity: 0.8 });
  for (const side of [-1, 1]) {
    const blush = mesh(sphereGeo(0.078, 10), blushMat, side * 0.27, -0.085, 0.298, {});
    blush.scale.set(1, 0.72, 0.28);
    head.add(blush);
  }

  // mouth (smile arc + animated open mouth for talk)
  const smile = mesh(new THREE.TorusGeometry(0.088, 0.028, 8, 18, Math.PI), inkMat, 0, -0.055, 0.325, {});
  smile.rotation.z = Math.PI;
  head.add(smile);
  const openMouth = mesh(sphereGeo(0.085, 12), inkMat, 0, -0.115, 0.312, {});
  openMouth.scale.set(0.9, 0.9, 0.34);
  openMouth.visible = false;
  head.add(openMouth);

  // hats
  if (cfg.hat === "crown") {
    const crown = new THREE.Group();
    crown.position.set(0, 0.32, 0);
    const gold = plastic("#ffd447", { roughness: 0.22, metalness: 0.55 });
    const goldDark = plastic("#e2a800", { roughness: 0.28, metalness: 0.5 });
    crown.add(mesh(cylinderGeo(0.25, 0.29, 0.14, 16), gold, 0, 0, 0, { cast: true }));
    for (let index = 0; index < 5; index += 1) {
      const angle = (index / 5) * Math.PI * 2 + Math.PI / 2;
      const spike = mesh(new THREE.ConeGeometry(0.075, 0.18, 4), goldDark, Math.cos(angle) * 0.2, 0.14, Math.sin(angle) * 0.2, { cast: true });
      spike.rotation.y = Math.PI / 4;
      crown.add(spike);
    }
    crown.add(mesh(sphereGeo(0.05, 10), plastic("#ff5d8f", { roughness: 0.2 }), 0, 0.02, 0.285, {}));
    crown.add(mesh(sphereGeo(0.035, 8), plastic("#5ee7ff", { roughness: 0.2 }), 0.19, 0.02, 0.2, {}));
    crown.add(mesh(sphereGeo(0.035, 8), plastic("#5ee7ff", { roughness: 0.2 }), -0.19, 0.02, 0.2, {}));
    head.add(crown);
  }
  if (cfg.hat === "cap") {
    const capMat = plastic(shadeHex(cfg.shirt, -0.28), { roughness: 0.38 });
    const dome = mesh(new THREE.SphereGeometry(0.42, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), capMat, 0, 0.25, 0, { cast: true });
    dome.scale.set(1, 0.62, 1);
    head.add(dome);
    head.add(mesh(roundedBoxGeo(0.5, 0.07, 0.3, 0.035), capMat, 0, 0.285, 0.43, { cast: true }));
    head.add(mesh(sphereGeo(0.05, 8), whiteMat, 0, 0.512, 0, {}));
  }
  if (cfg.hat === "cat") {
    for (const side of [-1, 1]) {
      const ear = mesh(new THREE.ConeGeometry(0.17, 0.28, 4), skinMat, side * 0.225, 0.39, 0.02, { cast: true });
      ear.rotation.y = Math.PI / 4;
      head.add(ear);
      const inner = mesh(new THREE.ConeGeometry(0.09, 0.16, 4), plastic("#ffb3c7", { roughness: 0.6 }), side * 0.225, 0.37, 0.06, {});
      inner.rotation.y = Math.PI / 4;
      head.add(inner);
    }
    // tiny gold crown between the ears
    const mini = new THREE.Group();
    mini.position.set(0, 0.34, 0.08);
    mini.scale.setScalar(0.56);
    const gold = plastic("#ffd447", { roughness: 0.22, metalness: 0.55 });
    mini.add(mesh(cylinderGeo(0.2, 0.23, 0.13, 12), gold, 0, 0, 0, { cast: true }));
    for (let index = 0; index < 3; index += 1) {
      const x = (index - 1) * 0.13;
      mini.add(mesh(new THREE.ConeGeometry(0.065, 0.15, 4), gold, x, 0.13, 0.02, {}));
    }
    mini.add(mesh(sphereGeo(0.045, 8), plastic("#ff5d8f", { roughness: 0.2 }), 0, 0.02, 0.21, {}));
    head.add(mini);
    // whiskers
    const whiskerMat = plastic("#ffffff", { roughness: 0.5 });
    for (const side of [-1, 1]) {
      for (let index = 0; index < 3; index += 1) {
        const whisker = mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.25, 5), whiskerMat, side * 0.39, -0.06 - index * 0.055, 0.3, {});
        whisker.rotation.z = Math.PI / 2 + side * (index - 1) * 0.16;
        head.add(whisker);
      }
    }
    // pink nose
    const nose = mesh(new THREE.ConeGeometry(0.05, 0.055, 4), plastic("#ff8fa3", { roughness: 0.4 }), 0, -0.03, 0.338, {});
    nose.rotation.x = Math.PI;
    nose.rotation.y = Math.PI / 4;
    head.add(nose);
    // curled tail
    const tail = mesh(new THREE.TorusGeometry(0.22, 0.06, 8, 16, Math.PI * 1.05), skinMat, 0, 0.52, -0.42, { cast: true });
    tail.rotation.y = Math.PI / 2;
    tail.rotation.z = 0.5;
    body.add(tail);
  }

  return {
    root,
    body,
    head,
    leftArm,
    rightArm,
    eyeGroups,
    smile,
    openMouth,
    action: cfg.action,
    seed: cfg.seed,
  };
}

function animateCharacter(rig: CharRig, frame: number): void {
  const t = frame + rig.seed * 17;
  const action = rig.action;

  // reset
  rig.body.position.y = 0;
  rig.body.rotation.set(0, 0, 0);
  rig.head.rotation.set(0, 0, 0);
  rig.leftArm.rotation.set(0, 0, 0);
  rig.rightArm.rotation.set(0, 0, 0);
  rig.smile.visible = true;
  rig.openMouth.visible = false;

  const idleBob = Math.sin(t / 14) * 0.028;
  let bob = idleBob;
  let rightZ = 0.07 + Math.sin(t / 15) * 0.06;
  let leftZ = -0.07 - Math.sin(t / 15) * 0.06;
  let rightX = 0;
  let leftX = 0;
  let headTilt = Math.sin(t / 23) * 0.03;

  if (action === "wave") {
    rightZ = 2.42 + Math.sin(t / 4.5) * 0.28;
    rightX = -0.15;
    headTilt += 0.04;
  } else if (action === "cheer") {
    rightZ = 2.45 + Math.sin(t / 5) * 0.16;
    leftZ = -2.45 - Math.sin(t / 5) * 0.16;
    rig.body.position.y = Math.abs(Math.sin(t / 6)) * 0.16;
    headTilt *= 0.5;
  } else if (action === "jump") {
    rightZ = 2.25 + Math.sin(t / 5) * 0.12;
    leftZ = -2.25 - Math.sin(t / 5) * 0.12;
    rig.body.position.y = Math.abs(Math.sin(t / 7)) * 0.44;
    rig.body.scale.y = 1 + Math.sin(t / 7) * 0.05;
  } else if (action === "talk") {
    rightZ = 1.05 + Math.sin(t / 7) * 0.34;
    rightX = -0.35;
    leftZ = -0.12;
    headTilt += Math.sin(t / 8) * 0.05;
    rig.smile.visible = false;
    rig.openMouth.visible = true;
    rig.openMouth.scale.set(0.9, 0.5 + Math.abs(Math.sin(t / 3.4)) * 0.95, 0.34);
  }
  if (action !== "jump") rig.body.scale.y = 1;

  bob += Math.sin(t / 28 + rig.seed) * 0.012;
  rig.body.position.y += bob;
  rig.rightArm.rotation.set(rightX, 0, rightZ);
  rig.leftArm.rotation.set(leftX, 0, leftZ);
  rig.head.rotation.z = headTilt;
  rig.head.rotation.x = action === "talk" ? Math.sin(t / 9) * 0.04 : 0;

  // blink every ~3 seconds
  const blinkCycle = (t + rig.seed * 31) % 96;
  const blink = blinkCycle < 4 ? 0.14 : 1;
  for (const eye of rig.eyeGroups) eye.scale.y = blink;
}

/* ------------------------------------------------------------------ */
/* Floating props                                                      */
/* ------------------------------------------------------------------ */

let heartGeoCache: THREE.BufferGeometry | null = null;
function heartGeo(): THREE.BufferGeometry {
  if (heartGeoCache) return heartGeoCache;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.16);
  shape.bezierCurveTo(0, 0.3, -0.18, 0.42, -0.3, 0.25);
  shape.bezierCurveTo(-0.46, 0.04, -0.17, -0.2, 0, -0.36);
  shape.bezierCurveTo(0.17, -0.2, 0.46, 0.04, 0.3, 0.25);
  shape.bezierCurveTo(0.18, 0.42, 0, 0.3, 0, 0.16);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.13,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.045,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.translate(0, 0, -0.065);
  geo.scale(1.15, 1.15, 1.15);
  geo.computeVertexNormals();
  heartGeoCache = geo;
  return geo;
}

function textSprite(text: string, color: string, outline: string, fontSize = 120): THREE.Sprite {
  const dpr = 2;
  const canvas = document.createElement("canvas");
  canvas.width = 128 * dpr;
  canvas.height = 128 * dpr;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.scale(dpr, dpr);
    ctx.font = `900 ${fontSize}px "Noto Sans KR", "Noto Sans CJK KR", "Apple SD Gothic Neo", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 14;
    ctx.strokeStyle = outline;
    ctx.lineJoin = "round";
    ctx.strokeText(text, 64, 70);
    ctx.fillStyle = color;
    ctx.fillText(text, 64, 70);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.62, 0.62, 1);
  sprite.renderOrder = 15;
  return sprite;
}

function buildPropMesh(kind: TownProp): { obj: THREE.Object3D; disposables: Array<{ dispose(): void }> } {
  const disposables: Array<{ dispose(): void }> = [];
  const group = new THREE.Group();
  if (kind === "sparkle") {
    const mat = plastic("#ffe066", { roughness: 0.15, metalness: 0.3, emissive: "#ffd43b", emissiveIntensity: 1.1 });
    const sizes = [0.2, 0.13, 0.1];
    const offsets: Array<[number, number, number]> = [
      [0, 0, 0],
      [0.16, 0.1, 0.05],
      [-0.15, -0.08, 0.02],
    ];
    sizes.forEach((size, index) => {
      const star = mesh(new THREE.OctahedronGeometry(size, 0), mat, offsets[index][0], offsets[index][1], offsets[index][2], {});
      group.add(star);
    });
  } else if (kind === "heart") {
    const mat = plastic("#ff6b9a", { roughness: 0.25, metalness: 0.1, emissive: "#ff4d7d", emissiveIntensity: 0.35 });
    group.add(mesh(heartGeo(), mat, 0, 0, 0, {}));
  } else if (kind === "bread") {
    const loaf = mesh(sphereGeo(0.2, 14), plastic("#f6b26b", { roughness: 0.55 }), 0, 0, 0, {});
    loaf.scale.set(1.25, 0.82, 0.78);
    group.add(loaf);
    const crust = plastic("#d98f45", { roughness: 0.6 });
    for (let index = -1; index <= 1; index += 1) {
      const score = mesh(roundedBoxGeo(0.05, 0.05, 0.26, 0.02), crust, index * 0.11, 0.115, 0, {});
      score.rotation.y = 0.5;
      group.add(score);
    }
  } else if (kind === "note") {
    const sprite = textSprite("♪", "#ffffff", "#1c1b2e", 104);
    sprite.scale.set(0.66, 0.66, 1);
    group.add(sprite);
    const texture = (sprite.material as THREE.SpriteMaterial).map;
    if (texture) disposables.push(texture);
    disposables.push(sprite.material as THREE.Material);
  } else if (kind === "coin") {
    const gold = plastic("#ffd447", { roughness: 0.2, metalness: 0.65, emissive: "#ffb700", emissiveIntensity: 0.25 });
    const coin = mesh(cylinderGeo(0.16, 0.16, 0.055, 20), gold, 0, 0, 0, {});
    coin.rotation.x = Math.PI / 2;
    group.add(coin);
    const inner = mesh(roundedBoxGeo(0.16, 0.16, 0.075, 0.03), plastic("#ffe680", { roughness: 0.18, metalness: 0.6 }), 0, 0, 0, {});
    group.add(inner);
  }
  return { obj: group, disposables };
}

/* ------------------------------------------------------------------ */
/* Clouds, sun/moon & stars                                            */
/* ------------------------------------------------------------------ */

function buildCloud(material: THREE.Material): THREE.Group {
  const cloud = new THREE.Group();
  const puffs: Array<[number, number, number, number]> = [
    [0, 0, 0, 1.0],
    [0.95, 0.12, 0.1, 0.78],
    [-0.95, 0.05, -0.05, 0.72],
    [0.35, 0.42, -0.1, 0.66],
    [-0.42, 0.34, 0.08, 0.6],
  ];
  for (const [x, y, z, s] of puffs) {
    const puff = mesh(sphereGeo(1, 14), material, x, y, z, {});
    puff.scale.set(1.05 * s, 0.78 * s, 0.85 * s);
    cloud.add(puff);
  }
  return cloud;
}

function buildSkyDecor(root: THREE.Group, timeOfDay: TimeOfDay, disposables: Array<{ dispose(): void }>): void {
  const sky = SKY[timeOfDay];

  // sun / moon disc + soft glow
  if (timeOfDay === "day") {
    root.add(mesh(sphereGeo(2.3, 20), basicMat("#fff3b0"), -13, 17, -34, {}));
    const glowMat = new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color("#fff2a8"), transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending });
    const glow = new THREE.Sprite(glowMat);
    glow.position.set(-13, 17, -33.8);
    glow.scale.set(15, 15, 1);
    root.add(glow);
  } else if (timeOfDay === "sunset") {
    root.add(mesh(sphereGeo(2.9, 20), basicMat("#ffb469"), -12, 6, -36, {}));
    const glowMat = new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color("#ffb469"), transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending });
    const glow = new THREE.Sprite(glowMat);
    glow.position.set(-12, 6, -35.8);
    glow.scale.set(20, 20, 1);
    root.add(glow);
  } else {
    root.add(mesh(sphereGeo(1.7, 20), basicMat("#f6f3da"), 11, 16, -34, {}));
    const glowMat = new THREE.SpriteMaterial({ map: glowTexture(), color: new THREE.Color("#b9c6ff"), transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending });
    const glow = new THREE.Sprite(glowMat);
    glow.position.set(11, 16, -33.8);
    glow.scale.set(11, 11, 1);
    root.add(glow);

    // stars
    const count = 170;
    const positions = new Float32Array(count * 3);
    for (let index = 0; index < count; index += 1) {
      const az = hash(index + 11) * Math.PI * 2;
      const elevation = 0.06 + hash(index + 71) * 1.15;
      const radius = 62 + hash(index + 131) * 20;
      positions[index * 3] = Math.cos(az) * Math.cos(elevation) * radius;
      positions[index * 3 + 1] = Math.sin(elevation) * radius + 6;
      positions[index * 3 + 2] = Math.sin(az) * Math.cos(elevation) * radius;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const starMat = new THREE.PointsMaterial({ color: new THREE.Color("#ffffff"), size: 0.65, sizeAttenuation: true, transparent: true, opacity: 0.92, depthWrite: false, fog: false });
    const stars = new THREE.Points(starGeo, starMat);
    root.add(stars);
    disposables.push(starGeo, starMat);
  }
  void sky;
}

/* ------------------------------------------------------------------ */
/* World assembly                                                      */
/* ------------------------------------------------------------------ */

interface BuildInput extends ThreeTownStageProps {
  showLabels: boolean;
}

function buildWorld(input: BuildInput, scene: THREE.Scene): World {
  const root = new THREE.Group();
  const disposables: Array<{ dispose(): void }> = [];
  const sky = SKY[input.timeOfDay];

  // sky background
  const skyTex = makeSkyTexture(input.timeOfDay);
  scene.background = skyTex;
  scene.environmentIntensity = sky.envIntensity;
  disposables.push(skyTex);

  // lighting
  const hemi = new THREE.HemisphereLight(sky.hemiSky, sky.hemiGround, sky.hemiIntensity);
  root.add(hemi);

  const sun = new THREE.DirectionalLight(sky.sun, sky.sunIntensity);
  sun.position.set(sky.sunPos[0], sky.sunPos[1], sky.sunPos[2]);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1536, 1536);
  sun.shadow.camera.left = -10;
  sun.shadow.camera.right = 10;
  sun.shadow.camera.top = 13;
  sun.shadow.camera.bottom = -9;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 60;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.025;
  sun.shadow.radius = 3;
  root.add(sun);
  root.add(sun.target);

  const fill = new THREE.DirectionalLight(sky.fill, sky.fillIntensity);
  fill.position.set(-9, 6, -8);
  root.add(fill);

  // ground + flowers
  addGround(root, input.buildings);

  // buildings
  for (const building of input.buildings) {
    const { group, topY } = buildBuilding(building, input.timeOfDay);
    root.add(group);
    if (input.showLabels && building.label) {
      const sprite = makeLabelSprite(building.label);
      const dims = defaultDimsFor(building.kind);
      const w = building.w ?? dims.w;
      const d = building.d ?? dims.d;
      sprite.position.set(building.x + w / 2 - 6, topY + 0.5, building.y + d / 2 - 6);
      root.add(sprite);
      const tex = (sprite.material as THREE.SpriteMaterial).map;
      if (tex) disposables.push(tex);
      disposables.push(sprite.material as THREE.Material);
    }
  }

  // characters
  const chars: CharRig[] = [];
  const shirtPalette = ["#3d7bfd", "#ff6b9a", "#ff9f43", "#51cf66", "#b48cff"];
  input.characters.forEach((character, index) => {
    const role = (character.role ?? (index === 0 ? "mayor" : "villager")) as CharacterRole;
    const action = (character.action ?? (role === "mayor" ? "wave" : "idle")) as CharacterAction;
    const hat = (character.hat ?? (role === "mayor" ? "crown" : role === "villager" ? "cap" : "none")) as HatKind;
    const rig = createCharacter({
      x: character.x,
      y: character.y,
      role,
      action,
      hat,
      shirt: character.shirt ?? shirtPalette[index % shirtPalette.length],
      pants: character.pants ?? "#2b3a67",
      skin: character.skin ?? "#ffd93d",
      scale: character.scale ?? (role === "kid" ? 0.56 : role === "villager" ? 0.66 : 0.78),
      flip: character.flip ?? false,
      seed: index * 1.7 + 0.3,
    });
    root.add(rig.root);
    chars.push(rig);
  });

  // floating props around the mayor
  const mayor =
    input.characters.find((character) => (character.role ?? "mayor") === "mayor") ?? input.characters[0];
  const mayorPos: [number, number, number] = mayor
    ? [mayor.x - 6, 0, mayor.y - 6]
    : [5.6 - 6, 0, 7.0 - 6];
  const props: PropRig[] = [];
  (input.propsForScene ?? []).forEach((kind, index) => {
    const built = buildPropMesh(kind);
    disposables.push(...built.disposables);
    root.add(built.obj);
    props.push({
      mesh: built.obj,
      angle0: index * 2.2 + 0.6,
      radius: 0.85 + (index % 2) * 0.25,
      baseY: 2.5 + (index % 3) * 0.22,
      speed: 0.03 + index * 0.004,
      phase: index * 1.9,
    });
  });

  // clouds
  const clouds: CloudRig[] = [];
  const cloudDefs: Array<{ x0: number; y: number; z: number; s: number; speed: number }> = [
    { x0: -16, y: 12.5, z: -22, s: 1.5, speed: 0.014 },
    { x0: 14, y: 10.0, z: -24, s: 1.15, speed: 0.011 },
    { x0: -4, y: 15.5, z: -27, s: 1.9, speed: 0.009 },
    { x0: 22, y: 14.0, z: -26, s: 1.3, speed: 0.013 },
    { x0: -24, y: 9.2, z: -20, s: 1.05, speed: 0.016 },
  ];
  for (const def of cloudDefs) {
    const cloudMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(sky.cloud),
      emissive: new THREE.Color(sky.cloud),
      emissiveIntensity: sky.cloudEmissive,
      roughness: 1,
      metalness: 0,
    });
    disposables.push(cloudMat);
    const cloud = buildCloud(cloudMat);
    cloud.position.set(def.x0, def.y, def.z);
    cloud.scale.setScalar(def.s);
    root.add(cloud);
    clouds.push({ obj: cloud, x0: def.x0, speed: def.speed });
  }

  buildSkyDecor(root, input.timeOfDay, disposables);

  // weather
  const weatherSeeds: WeatherSeed[] = Array.from({ length: 140 }, (_, index) => ({
    x: hash(index + 5),
    z: hash(index + 55),
    o: hash(index + 105),
    s: hash(index + 155),
  }));
  let rain: THREE.LineSegments | undefined;
  let snow: THREE.Points | undefined;
  if (input.weather === "rain") {
    const count = 110;
    const positions = new Float32Array(count * 6);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({ color: new THREE.Color("#d7ecff"), transparent: true, opacity: 0.62 });
    rain = new THREE.LineSegments(geo, mat);
    rain.frustumCulled = false;
    root.add(rain);
    disposables.push(geo, mat);
  } else if (input.weather === "snow") {
    const count = 140;
    const positions = new Float32Array(count * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({ color: new THREE.Color("#ffffff"), size: 0.19, sizeAttenuation: true, transparent: true, opacity: 0.92, depthWrite: false });
    snow = new THREE.Points(geo, mat);
    snow.frustumCulled = false;
    root.add(snow);
    disposables.push(geo, mat);
  }

  return { root, chars, props, clouds, mayorPos, rain, snow, weatherSeeds, disposables };
}

function makeLabelSprite(text: string): THREE.Sprite {
  const dpr = 2;
  const fontSize = 44;
  const fontStack = '"Noto Sans KR", "Noto Sans CJK KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  const measureCanvas = document.createElement("canvas");
  const measureCtx = measureCanvas.getContext("2d");
  let textWidth = Array.from(text).length * fontSize;
  if (measureCtx) {
    measureCtx.font = `800 ${fontSize}px ${fontStack}`;
    textWidth = measureCtx.measureText(text).width;
  }
  const cssW = Math.ceil(textWidth) + 60;
  const cssH = 76;
  const canvas = document.createElement("canvas");
  canvas.width = cssW * dpr;
  canvas.height = cssH * dpr;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.scale(dpr, dpr);
    ctx.font = `800 ${fontSize}px ${fontStack}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const r = 26;
    ctx.beginPath();
    ctx.moveTo(r, 4);
    ctx.lineTo(cssW - r, 4);
    ctx.quadraticCurveTo(cssW - 2, 4, cssW - 2, 4 + r);
    ctx.lineTo(cssW - 2, cssH - 4 - r);
    ctx.quadraticCurveTo(cssW - 2, cssH - 4, cssW - 2 - r, cssH - 4);
    ctx.lineTo(r, cssH - 4);
    ctx.quadraticCurveTo(2, cssH - 4, 2, cssH - 4 - r);
    ctx.lineTo(2, 4 + r);
    ctx.quadraticCurveTo(2, 4, r, 4);
    ctx.closePath();
    ctx.fillStyle = "rgba(20, 22, 43, 0.88)";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.3)";
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.fillText(text, cssW / 2, cssH / 2 + 2);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false });
  const sprite = new THREE.Sprite(material);
  const spriteH = 0.72;
  sprite.scale.set((cssW / cssH) * spriteH, spriteH, 1);
  sprite.renderOrder = 20;
  return sprite;
}

function animateWorld(world: World, localFrame: number, weather: Weather): void {
  const t = localFrame;

  for (const rig of world.chars) animateCharacter(rig, t);

  for (const prop of world.props) {
    const angle = prop.angle0 + t * prop.speed * 2.2;
    prop.mesh.position.set(
      world.mayorPos[0] + Math.cos(angle) * prop.radius,
      prop.baseY + Math.sin(t / 11 + prop.phase) * 0.15,
      world.mayorPos[1] + Math.sin(angle) * prop.radius,
    );
    prop.mesh.rotation.y = t * 0.05 + prop.phase;
    const scale = 1 + Math.sin(t / 9 + prop.phase) * 0.08;
    prop.mesh.scale.setScalar(scale);
  }

  for (const cloud of world.clouds) {
    const span = 64;
    cloud.obj.position.x = ((((cloud.x0 + t * cloud.speed + 32) % span) + span) % span) - 32;
  }

  if (weather === "rain" && world.rain) {
    const attr = world.rain.geometry.attributes.position as THREE.BufferAttribute;
    const count = 110;
    for (let index = 0; index < count; index += 1) {
      const seed = world.weatherSeeds[index];
      const x = (seed.x - 0.5) * 24;
      const z = (seed.z - 0.5) * 24;
      const y = 15 - ((seed.o * 16 + t * (0.8 + seed.s * 0.5)) % 16);
      attr.setXYZ(index * 2, x, y, z);
      attr.setXYZ(index * 2 + 1, x - 0.12, y - 0.62, z);
    }
    attr.needsUpdate = true;
  } else if (weather === "snow" && world.snow) {
    const attr = world.snow.geometry.attributes.position as THREE.BufferAttribute;
    const count = 140;
    for (let index = 0; index < count; index += 1) {
      const seed = world.weatherSeeds[index];
      const drift = Math.sin(t / 30 + index) * 0.6;
      const x = (seed.x - 0.5) * 24 + drift;
      const z = (seed.z - 0.5) * 24;
      const y = 15 - ((seed.o * 16 + t * (0.045 + seed.s * 0.035)) % 16);
      attr.setXYZ(index, x, y, z);
    }
    attr.needsUpdate = true;
  }
}

/* ------------------------------------------------------------------ */
/* React component                                                     */
/* ------------------------------------------------------------------ */

export const ThreeTownStage: React.FC<ThreeTownStageProps> = (props) => {
  const {
    localFrame,
    durationInFrames,
    fallback,
    showLabels = true,
    propsForScene = [],
  } = props;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const worldRootRef = useRef<THREE.Group | null>(null);
  const worldRef = useRef<World | null>(null);
  const envTextureRef = useRef<THREE.Texture | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);

  const sceneKey = useMemo(
    () =>
      JSON.stringify({
        timeOfDay: props.timeOfDay,
        weather: props.weather,
        focus: props.focus,
        buildings: props.buildings,
        characters: props.characters,
        propsForScene: props.propsForScene ?? [],
        showLabels,
      }),
    [props.timeOfDay, props.weather, props.focus, props.buildings, props.characters, props.propsForScene, showLabels],
  );

  const renderNow = useCallback(() => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    const world = worldRef.current;
    if (!renderer || !scene || !camera || !world) return;
    const p = propsRef.current;
    const cam = computeThreeCamera(p.focus, p.cameraOverride, p.localFrame, p.durationInFrames);
    camera.fov = cam.fov;
    camera.aspect = THREE_ASPECT;
    camera.position.set(cam.position[0], cam.position[1], cam.position[2]);
    camera.up.set(0, 1, 0);
    camera.lookAt(cam.target[0], cam.target[1], cam.target[2]);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    animateWorld(world, p.localFrame, p.weather);
    renderer.render(scene, camera);
  }, []);

  /* ---------- mount: renderer + scene + camera ---------- */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true,
        powerPreference: "high-performance",
      });
      if (!renderer.getContext()) throw new Error("WebGL context unavailable");
    } catch {
      setFailed(true);
      return undefined;
    }

    renderer.setPixelRatio(1);
    renderer.setSize(THREE_WIDTH, THREE_HEIGHT, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envScene = new RoomEnvironment();
      const envTex = pmrem.fromScene(envScene, 0.04).texture;
      scene.environment = envTex;
      envTextureRef.current = envTex;
      envScene.dispose();
      pmrem.dispose();
    } catch {
      /* environment reflections are optional */
    }

    const camera = new THREE.PerspectiveCamera(THREE_FOV, THREE_ASPECT, 0.1, 220);
    rendererRef.current = renderer;
    sceneRef.current = scene;
    cameraRef.current = camera;

    const worldRoot = new THREE.Group();
    scene.add(worldRoot);
    worldRootRef.current = worldRoot;

    const onContextLost = (event: Event) => {
      event.preventDefault();
      setFailed(true);
    };
    canvas.addEventListener("webglcontextlost", onContextLost);

    setReady(true);

    return () => {
      canvas.removeEventListener("webglcontextlost", onContextLost);
      setReady(false);
      const world = worldRef.current;
      if (world) {
        for (const item of world.disposables) {
          try {
            item.dispose();
          } catch {
            /* ignore */
          }
        }
        worldRef.current = null;
      }
      if (worldRootRef.current) {
        worldRootRef.current.clear();
        scene.remove(worldRootRef.current);
        worldRootRef.current = null;
      }
      if (scene.background && typeof scene.background === "object" && "dispose" in scene.background) {
        try {
          (scene.background as THREE.Texture).dispose();
        } catch {
          /* ignore */
        }
      }
      scene.environment = null;
      if (envTextureRef.current) {
        try {
          envTextureRef.current.dispose();
        } catch {
          /* ignore */
        }
        envTextureRef.current = null;
      }
      sceneRef.current = null;
      cameraRef.current = null;
      renderer.dispose();
      rendererRef.current = null;
    };
  }, []);

  /* ---------- scene contents: rebuild when the shot changes ---------- */
  useEffect(() => {
    if (!ready || failed) return undefined;
    const worldRoot = worldRootRef.current;
    const scene = sceneRef.current;
    if (!worldRoot || !scene) return undefined;

    // remove previous world
    const previous = worldRef.current;
    if (previous) {
      for (const item of previous.disposables) {
        try {
          item.dispose();
        } catch {
          /* ignore */
        }
      }
      worldRoot.remove(previous.root);
      worldRef.current = null;
    }

    const p = propsRef.current;
    const world = buildWorld(
      {
        ...p,
        showLabels: p.showLabels ?? true,
        propsForScene: p.propsForScene ?? [],
      } as BuildInput,
      scene,
    );
    worldRoot.add(world.root);
    worldRef.current = world;
    renderNow();

    return () => {
      // handled on next run / unmount
    };
  }, [ready, failed, sceneKey, renderNow]);

  /* ---------- every frame: animate + render ---------- */
  useLayoutEffect(() => {
    if (!ready || failed) return;
    renderNow();
  }, [localFrame, durationInFrames, ready, failed, sceneKey, renderNow]);

  if (failed) {
    return (
      <>
        {fallback ?? null}
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 24,
            textAlign: "center",
            fontSize: 22,
            fontWeight: 800,
            color: "rgba(255,255,255,0.85)",
            textShadow: "0 2px 6px rgba(0,0,0,0.6)",
            pointerEvents: "none",
          }}
        >
          3D(WebGL)을 쓸 수 없어 2D 마을로 대신 보여주고 있어요
        </div>
      </>
    );
  }

  return (
    <canvas
      ref={canvasRef}
      width={THREE_WIDTH}
      height={THREE_HEIGHT}
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: 1080,
        height: 1920,
        display: "block",
      }}
    />
  );
};
