/**
 * Pure camera math for the three.js pastel diorama renderer (v4).
 *
 * Shared by:
 *   - ThreeTownScene.tsx  → positions the three.js PerspectiveCamera
 *   - in-this-town/index.tsx → projects the mayor's head to screen space so the
 *     crisp DOM speech bubble / floating props line up with the 3D canvas.
 *
 * No three.js import here — plain math so it can run anywhere.
 */
import type { TownFocus } from "../../core/schema";

export const TOWN_HALF = 6;
export const THREE_WIDTH = 1080;
export const THREE_HEIGHT = 1920;
export const THREE_ASPECT = THREE_WIDTH / THREE_HEIGHT;
export const THREE_FOV = 50;

/** Camera azimuth (radians): the camera sits front-right of the town (+x, +z). */
export const CAMERA_AZIMUTH = 0.52;

export interface ThreeCameraOverride {
  zoom?: number;
  x?: number;
  y?: number;
}

export interface ThreeCameraState {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  distance: number;
  azimuth: number;
  /** World-space focus point (grid → world). */
  focusWorld: [number, number, number];
}

interface FocusPreset {
  /** Grid coords (0..12) of the point the camera frames. */
  x: number;
  y: number;
  /** Height (grid z) of the framed point. */
  z: number;
  zoom: number;
  elevation: number;
  /** Where the focus point lands vertically on screen (0 = top, 1 = bottom). */
  screenY: number;
}

const PRESETS: Record<TownFocus, FocusPreset> = {
  wide: { x: 6.0, y: 5.7, z: 0.75, zoom: 1.0, elevation: 0.78, screenY: 0.56 },
  hall: { x: 5.3, y: 2.4, z: 1.05, zoom: 1.26, elevation: 0.72, screenY: 0.54 },
  bakery: { x: 2.5, y: 4.2, z: 0.85, zoom: 1.36, elevation: 0.68, screenY: 0.54 },
  plaza: { x: 5.9, y: 6.2, z: 0.55, zoom: 1.04, elevation: 0.72, screenY: 0.56 },
  tower: { x: 7.7, y: 2.3, z: 1.65, zoom: 1.24, elevation: 0.68, screenY: 0.54 },
};

const BASE_DISTANCE = 30.5;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const smooth = (p: number) => p * p * (3 - 2 * p);

/** Grid (0..12, z up) → three.js world (x right, y up, z toward camera). */
export function gridToWorld(gridX: number, gridY: number, gridZ = 0): [number, number, number] {
  return [gridX - TOWN_HALF, gridZ, gridY - TOWN_HALF];
}

export function computeThreeCamera(
  focus: TownFocus,
  override: ThreeCameraOverride | undefined,
  localFrame: number,
  durationInFrames: number,
): ThreeCameraState {
  const preset = PRESETS[focus] ?? PRESETS.wide;
  const zoom = Math.max(0.5, override?.zoom ?? preset.zoom);
  const gx = override?.x ?? preset.x;
  const gy = override?.y ?? preset.y;
  const progress = clamp01(localFrame / Math.max(1, durationInFrames));
  const ease = smooth(progress);

  // Smooth perspective dolly-in + gentle pan across the scene.
  const distance = (BASE_DISTANCE / zoom) * (1.07 - 0.13 * ease);
  const azimuth =
    CAMERA_AZIMUTH + Math.sin(ease * Math.PI) * 0.055 + Math.sin(localFrame / 70) * 0.012;
  const elevation = preset.elevation * (1 - 0.03 * ease);

  const fx = gx - TOWN_HALF;
  const fz = gy - TOWN_HALF;
  const fy = preset.z;

  // Aim a little above the focus point so the action sits below screen center.
  const pxPerUnit = THREE_HEIGHT / 2 / (distance * Math.tan((THREE_FOV * Math.PI) / 360));
  const aimLift = ((preset.screenY - 0.5) * THREE_HEIGHT) / Math.max(1, pxPerUnit);

  const target: [number, number, number] = [fx, fy + aimLift, fz];
  const horizontal = distance * Math.cos(elevation);
  const position: [number, number, number] = [
    fx + Math.sin(azimuth) * horizontal,
    fy + Math.sin(elevation) * distance,
    fz + Math.cos(azimuth) * horizontal,
  ];

  return { position, target, fov: THREE_FOV, distance, azimuth, focusWorld: [fx, fy, fz] };
}

export interface ProjectedPoint {
  x: number;
  y: number;
  /** Pixels per world unit at this depth. */
  scale: number;
  /** False when the point is behind the camera. */
  visible: boolean;
}

/** Project a grid point (x, y, z up) to 1080×1920 screen pixels. */
export function projectTownPoint(
  cam: ThreeCameraState,
  gridX: number,
  gridY: number,
  gridZ: number,
): ProjectedPoint {
  const [px, py, pz] = gridToWorld(gridX, gridY, gridZ);
  const [cxp, cyp, czp] = cam.position;
  const [tx, ty, tz] = cam.target;

  // forward = normalize(target - position)
  let fx = tx - cxp;
  let fy = ty - cyp;
  let fz = tz - czp;
  const fLen = Math.hypot(fx, fy, fz) || 1;
  fx /= fLen;
  fy /= fLen;
  fz /= fLen;

  // right = normalize(cross(forward, worldUp))
  // cross((fx,fy,fz),(0,1,0)) = (-fz, 0, fx)
  let rx = -fz;
  let ry = 0;
  let rz = fx;
  const rLen = Math.hypot(rx, ry, rz) || 1;
  rx /= rLen;
  ry /= rLen;
  rz /= rLen;

  // trueUp = cross(right, forward)
  const ux = ry * fz - rz * fy;
  const uy = rz * fx - rx * fz;
  const uz = rx * fy - ry * fx;

  const vx = px - cxp;
  const vy = py - cyp;
  const vz = pz - czp;

  const xc = vx * rx + vy * ry + vz * rz;
  const yc = vx * ux + vy * uy + vz * uz;
  const zc = vx * fx + vy * fy + vz * fz;

  if (zc <= 0.05) {
    return { x: THREE_WIDTH / 2, y: THREE_HEIGHT / 2, scale: 0, visible: false };
  }

  const f = 1 / Math.tan((cam.fov * Math.PI) / 360);
  const ndcX = (xc / zc) * (f / THREE_ASPECT);
  const ndcY = (yc / zc) * f;

  return {
    x: (ndcX * 0.5 + 0.5) * THREE_WIDTH,
    y: (1 - (ndcY * 0.5 + 0.5)) * THREE_HEIGHT,
    scale: (THREE_HEIGHT / 2) * (f / zc),
    visible: true,
  };
}
