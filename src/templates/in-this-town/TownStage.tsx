import React, { useMemo } from "react";
import type {
  TimeOfDay,
  TownBuilding,
  TownCharacter,
  TownFocus,
  Weather,
} from "../../core/schema";
import { shadeHex } from "../../core/theme";
import { BlockyAvatar } from "./BlockyAvatar";
import {
  FOCUS_PRESETS,
  ISLAND_SIZE,
  buildingTopZ,
  buildObjectBoxes,
  defaultDimsFor,
  boxesForBuilding,
  project,
  type Point,
  type TownBox,
} from "./townLayout";

export interface Camera {
  zoom: number;
  fx: number;
  fy: number;
  screenX: number;
  screenY: number;
}

export interface CameraOverride {
  zoom?: number;
  x?: number;
  y?: number;
}

export function computeCamera(
  focus: TownFocus,
  override: CameraOverride | undefined,
  localFrame: number,
  durationInFrames: number,
): Camera {
  const preset = FOCUS_PRESETS[focus] ?? FOCUS_PRESETS.wide;
  const zoomBase = override?.zoom ?? preset.zoom;
  const fx = override?.x ?? preset.x;
  const fy = override?.y ?? preset.y;
  const point = project(fx, fy, preset.z);
  const progress = Math.min(1, Math.max(0, localFrame / Math.max(1, durationInFrames)));
  const zoom = zoomBase * (0.97 + 0.06 * progress);
  const drift = zoomBase > 1.1 ? 7 : 3;
  return {
    zoom,
    fx: point.x,
    fy: point.y,
    screenX: 540 + Math.sin(localFrame / 42) * drift,
    screenY: preset.screenY,
  };
}

export function applyCamera(cam: Camera, point: Point): Point {
  return {
    x: cam.screenX + (point.x - cam.fx) * cam.zoom,
    y: cam.screenY + (point.y - cam.fy) * cam.zoom,
  };
}

/* ------------------------------------------------------------------ */

const SKY_COLORS: Record<TimeOfDay, [string, string, string]> = {
  day: ["#4fb3ff", "#a8e2ff", "#fff2c4"],
  sunset: ["#3b2d7a", "#ff7e6b", "#ffd38f"],
  night: ["#080d2a", "#1b2456", "#3b4384"],
};

const HILL_COLORS: Record<TimeOfDay, [string, string]> = {
  day: ["#8fd3b6", "#63b592"],
  sunset: ["#8a63b3", "#5d3f8b"],
  night: ["#28305f", "#1b2248"],
};

const CLOUD_COLOR: Record<TimeOfDay, string> = {
  day: "rgba(255,255,255,0.85)",
  sunset: "rgba(255,236,214,0.72)",
  night: "rgba(255,255,255,0.2)",
};

const GROUND_BOXES: TownBox[] = [
  { x: 0.35, y: 0.35, z: -1.08, w: 11.3, d: 11.3, h: 0.7, color: "#8b5a33" },
  { x: 0, y: 0, z: -0.42, w: ISLAND_SIZE, d: ISLAND_SIZE, h: 0.42, color: "#5ecb6b" },
  { x: 0, y: 5.15, z: 0.0, w: ISLAND_SIZE, d: 0.78, h: 0.035, color: "#ecd9a4" },
  { x: 5.14, y: 0, z: 0.001, w: 0.78, d: ISLAND_SIZE, h: 0.035, color: "#ecd9a4" },
  { x: 3.5, y: 3.3, z: 0.004, w: 1.6, d: 1.8, h: 0.03, color: "#f4e3b8" },
];

const CLOUDS = [
  { x0: 40, y: 210, scale: 1.0, speed: 0.35 },
  { x0: 520, y: 430, scale: 0.72, speed: 0.22 },
  { x0: 260, y: 640, scale: 1.25, speed: 0.18 },
  { x0: 780, y: 160, scale: 0.85, speed: 0.28 },
];

function pseudoRandom(index: number): number {
  const value = Math.sin(index * 12.9898 + 4.1414) * 43758.5453;
  return value - Math.floor(value);
}

const STARS = Array.from({ length: 46 }, (_, index) => ({
  x: 40 + pseudoRandom(index + 1) * 1000,
  y: 40 + pseudoRandom(index + 51) * 700,
  r: 2 + pseudoRandom(index + 101) * 3.5,
  phase: pseudoRandom(index + 151) * 10,
}));

function boxFaces(box: TownBox, cam: Camera) {
  const { x, y, z, w, d, h, color } = box;
  const p = (px: number, py: number, pz: number) => applyCamera(cam, project(px, py, pz));
  const top = [
    p(x, y, z + h),
    p(x + w, y, z + h),
    p(x + w, y + d, z + h),
    p(x, y + d, z + h),
  ];
  const right = [
    p(x + w, y, z),
    p(x + w, y + d, z),
    p(x + w, y + d, z + h),
    p(x + w, y, z + h),
  ];
  const left = [
    p(x, y + d, z),
    p(x + w, y + d, z),
    p(x + w, y + d, z + h),
    p(x, y + d, z + h),
  ];
  return { top, right, left, color };
}

const pointsAttr = (points: Point[]) =>
  points.map((point) => `${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(" ");

const BoxPolygons: React.FC<{ box: TownBox; cam: Camera }> = ({ box, cam }) => {
  const faces = boxFaces(box, cam);
  return (
    <>
      <polygon
        points={pointsAttr(faces.left)}
        fill={shadeHex(faces.color, -0.18)}
        stroke={shadeHex(faces.color, -0.32)}
        strokeWidth={1.2}
        strokeLinejoin="round"
      />
      <polygon
        points={pointsAttr(faces.right)}
        fill={shadeHex(faces.color, -0.04)}
        stroke={shadeHex(faces.color, -0.32)}
        strokeWidth={1.2}
        strokeLinejoin="round"
      />
      <polygon
        points={pointsAttr(faces.top)}
        fill={shadeHex(faces.color, 0.14)}
        stroke={shadeHex(faces.color, -0.18)}
        strokeWidth={1.2}
        strokeLinejoin="round"
      />
    </>
  );
};

/* ------------------------------------------------------------------ */

export interface TownStageProps {
  timeOfDay: TimeOfDay;
  weather: Weather;
  focus: TownFocus;
  buildings: TownBuilding[];
  characters: Array<TownCharacter & { id?: string; role?: string; scale?: number; flip?: boolean }>;
  cameraOverride?: CameraOverride;
  localFrame: number;
  durationInFrames: number;
  showLabels?: boolean;
}

/**
 * Original pseudo-3D isometric town, drawn in SVG.
 *
 * Why not three.js/@remotion/three: a headless WebGL stack pulls in extra
 * peer dependencies and needs GPU/SwiftShader in CI. This renderer is fully
 * deterministic, fast to bundle, and easy to swap — the scene schema is
 * renderer-agnostic.
 */
export const TownStage: React.FC<TownStageProps> = ({
  timeOfDay,
  weather,
  focus,
  buildings,
  characters,
  cameraOverride,
  localFrame,
  durationInFrames,
  showLabels = true,
}) => {
  const cam = computeCamera(focus, cameraOverride, localFrame, durationInFrames);
  const [skyTop, skyMid, skyBottom] = SKY_COLORS[timeOfDay];
  const [hillFar, hillNear] = HILL_COLORS[timeOfDay];
  const objectBoxes = useMemo(() => buildObjectBoxes(buildings), [buildings]);

  const labelItems = useMemo(() => {
    if (!showLabels) return [];
    return buildings
      .filter((building) => building.label)
      .map((building) => {
        const dims = defaultDimsFor(building.kind);
        const boxes = boxesForBuilding(building);
        const topZ = buildingTopZ(building, boxes);
        const center = project(
          building.x + (building.w ?? dims.w) / 2,
          building.y + (building.d ?? dims.d) / 2,
          topZ + 0.12,
        );
        return {
          key: `${building.label}-${building.x}-${building.y}`,
          label: building.label as string,
          point: applyCamera(cam, center),
        };
      });
  }, [buildings, cam, showLabels]);

  const sceneNodes = useMemo(() => {
    type RenderEntry = { key: string; depth: number; z: number; node: React.ReactNode };
    const entries: RenderEntry[] = [];

    objectBoxes.forEach((box, index) => {
      entries.push({
        key: `box-${index}`,
        depth: box.x + box.w / 2 + (box.y + box.d / 2),
        z: box.z + box.h / 2,
        node: <BoxPolygons key={`box-${index}`} box={box} cam={cam} />,
      });
    });

    characters.forEach((character, index) => {
      const role = character.role ?? (index === 0 ? "mayor" : "villager");
      const baseScale =
        character.scale ?? (role === "kid" ? 0.56 : role === "villager" ? 0.66 : 0.78);
      const action = character.action ?? (role === "mayor" ? "wave" : "idle");
      const hat =
        character.hat ?? (role === "mayor" ? "crown" : role === "villager" ? "cap" : "none");
      const shirt = character.shirt ?? (role === "mayor" ? "#3d7bfd" : "#ff6b9a");
      const feet = applyCamera(cam, project(character.x, character.y, 0));
      const key = `char-${character.id ?? index}`;
      entries.push({
        key,
        depth: character.x + character.y + 0.25,
        z: 0.4,
        node: (
          <BlockyAvatar
            key={key}
            x={feet.x}
            y={feet.y}
            scale={baseScale * cam.zoom}
            flip={character.flip}
            frame={localFrame}
            action={action}
            shirt={shirt}
            pants={character.pants ?? "#2b3a67"}
            skin={character.skin ?? "#ffd93d"}
            hat={hat}
            seed={index * 1.7}
          />
        ),
      });
    });

    entries.sort((a, b) => {
      if (Math.abs(a.depth - b.depth) > 0.0005) return a.depth - b.depth;
      return a.z - b.z;
    });
    return entries.map((entry) => entry.node);
  }, [objectBoxes, characters, cam, localFrame]);

  const cloudColor = CLOUD_COLOR[timeOfDay];

  return (
    <svg
      width={1080}
      height={1920}
      viewBox="0 0 1080 1920"
      style={{ position: "absolute", left: 0, top: 0 }}
    >
      <defs>
        <linearGradient id="town-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={skyTop} />
          <stop offset="55%" stopColor={skyMid} />
          <stop offset="100%" stopColor={skyBottom} />
        </linearGradient>
        <radialGradient id="town-sun-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fff7c2" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#fff7c2" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* sky */}
      <rect width={1080} height={1920} fill="url(#town-sky)" />

      {/* stars at night */}
      {timeOfDay === "night"
        ? STARS.map((star, index) => (
            <circle
              key={index}
              cx={star.x}
              cy={star.y}
              r={star.r}
              fill="#ffffff"
              opacity={0.35 + 0.55 * Math.abs(Math.sin(localFrame / 18 + star.phase))}
            />
          ))
        : null}

      {/* sun / moon */}
      {timeOfDay === "day" ? (
        <g>
          <circle cx={850} cy={330} r={190} fill="url(#town-sun-glow)" />
          <circle cx={850} cy={330} r={112} fill="#fff3a8" />
          <circle cx={850} cy={330} r={86} fill="#ffe066" />
        </g>
      ) : null}
      {timeOfDay === "sunset" ? (
        <g>
          <circle cx={830} cy={540} r={240} fill="url(#town-sun-glow)" />
          <circle cx={830} cy={540} r={150} fill="#ffd08a" />
          <circle cx={830} cy={540} r={118} fill="#ffb46b" />
        </g>
      ) : null}
      {timeOfDay === "night" ? (
        <g>
          <circle cx={850} cy={320} r={130} fill="#f4f1d0" />
          <circle cx={900} cy={286} r={108} fill="#1b2456" />
        </g>
      ) : null}

      {/* clouds */}
      {CLOUDS.map((cloud, index) => {
        const x = ((cloud.x0 + localFrame * cloud.speed) % 1340) - 140;
        return (
          <g key={index} transform={`translate(${x}, ${cloud.y}) scale(${cloud.scale})`} opacity={0.95}>
            <rect x={0} y={0} width={220} height={52} rx={26} fill={cloudColor} />
            <rect x={48} y={-28} width={118} height={50} rx={25} fill={cloudColor} />
            <rect x={140} y={-12} width={90} height={42} rx={21} fill={cloudColor} />
          </g>
        );
      })}

      {/* blocky hills */}
      <g opacity={0.92}>
        <rect x={40} y={800} width={300} height={180} rx={10} fill={hillFar} />
        <rect x={110} y={745} width={160} height={70} rx={10} fill={hillFar} />
        <rect x={160} y={700} width={70} height={55} rx={8} fill={hillFar} />

        <rect x={420} y={830} width={260} height={150} rx={10} fill={hillNear} />
        <rect x={490} y={790} width={130} height={50} rx={8} fill={hillNear} />

        <rect x={720} y={795} width={320} height={180} rx={10} fill={hillFar} />
        <rect x={790} y={745} width={170} height={60} rx={10} fill={hillFar} />
        <rect x={840} y={700} width={80} height={55} rx={8} fill={hillFar} />
      </g>

      {/* weather (behind the island) */}
      {weather === "rain"
        ? Array.from({ length: 42 }, (_, index) => {
            const x = pseudoRandom(index + 7) * 1200 - 60;
            const speed = 46 + pseudoRandom(index + 57) * 26;
            const y = ((pseudoRandom(index + 107) * 2100 + localFrame * speed) % 2100) - 120;
            return (
              <line
                key={index}
                x1={x}
                y1={y}
                x2={x - 16}
                y2={y + 52}
                stroke="rgba(225, 242, 255, 0.6)"
                strokeWidth={4}
                strokeLinecap="round"
              />
            );
          })
        : null}
      {weather === "snow"
        ? Array.from({ length: 40 }, (_, index) => {
            const drift = Math.sin(localFrame / 30 + index) * 24;
            const x = pseudoRandom(index + 9) * 1140 - 30 + drift;
            const speed = 3.2 + pseudoRandom(index + 59) * 3;
            const y = ((pseudoRandom(index + 109) * 1900 + localFrame * speed) % 1900) - 30;
            return (
              <circle
                key={index}
                cx={x}
                cy={y}
                r={4 + pseudoRandom(index + 159) * 5}
                fill="rgba(255, 255, 255, 0.85)"
              />
            );
          })
        : null}

      {/* world: ground, buildings and characters, depth-sorted */}
      {GROUND_BOXES.map((box, index) => (
        <BoxPolygons key={`ground-${index}`} box={box} cam={cam} />
      ))}
      {sceneNodes}

      {/* building labels (constant screen size) */}
      {labelItems.map((item) => {
        const width = Array.from(item.label).length * 28 + 44;
        return (
          <g key={item.key} transform={`translate(${item.point.x}, ${item.point.y - 10})`}>
            <polygon points="-10,-24 10,-24 0,0" fill="rgba(20,22,43,0.86)" />
            <rect
              x={-width / 2}
              y={-74}
              width={width}
              height={50}
              rx={25}
              fill="rgba(20,22,43,0.86)"
              stroke="rgba(255,255,255,0.28)"
              strokeWidth={3}
            />
            <text
              x={0}
              y={-49}
              textAnchor="middle"
              dominantBaseline="central"
              fill="#ffffff"
              fontSize={28}
              fontWeight={800}
              fontFamily='"Noto Sans KR", "Noto Sans CJK KR", "Apple SD Gothic Neo", sans-serif'
            >
              {item.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
};
