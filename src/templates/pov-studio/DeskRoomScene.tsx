import React from "react";
import type { PovAvatarStyle, PovMood } from "../../core/schema";
import { hexAlpha, shadeHex } from "../../core/theme";

export interface DeskRoomSceneProps {
  /** Global composition frame — drives every loop. */
  frame: number;
  mood: PovMood;
  accent: string;
  avatar?: PovAvatarStyle;
}

interface RoomPalette {
  wallTop: string;
  wallMid: string;
  wallBottom: string;
  floorA: string;
  floorB: string;
  deskTop: string;
  deskFront: string;
  deskLeg: string;
  windowTop: string;
  windowBottom: string;
  moon: string;
  frame: string;
  curtain: string;
  lamp: string;
  rug: string;
  chair: string;
}

const PALETTES: Record<PovMood, RoomPalette> = {
  night: {
    wallTop: "#1b1738",
    wallMid: "#2a2154",
    wallBottom: "#1c1638",
    floorA: "#2a1f45",
    floorB: "#221838",
    deskTop: "#c98a56",
    deskFront: "#8f5a36",
    deskLeg: "#6b4226",
    windowTop: "#060a24",
    windowBottom: "#1d2f70",
    moon: "#f6f1cf",
    frame: "#5a4c86",
    curtain: "#3b2e6b",
    lamp: "#ffd27d",
    rug: "#3a2a63",
    chair: "#372b66",
  },
  sunset: {
    wallTop: "#3b2147",
    wallMid: "#7a4058",
    wallBottom: "#4a2840",
    floorA: "#42273c",
    floorB: "#341f31",
    deskTop: "#d99a63",
    deskFront: "#9c633c",
    deskLeg: "#75482a",
    windowTop: "#ff8a5b",
    windowBottom: "#ffd08a",
    moon: "#fff0b8",
    frame: "#6a4c6e",
    curtain: "#5a3160",
    lamp: "#ffd98f",
    rug: "#5b2f52",
    chair: "#4b2d5e",
  },
  neon: {
    wallTop: "#100e2c",
    wallMid: "#251247",
    wallBottom: "#170f33",
    floorA: "#211540",
    floorB: "#190f33",
    deskTop: "#b98a68",
    deskFront: "#7c5643",
    deskLeg: "#5d3f33",
    windowTop: "#1a0f45",
    windowBottom: "#4a1d8a",
    moon: "#e6d7ff",
    frame: "#4a3d86",
    curtain: "#31226a",
    lamp: "#ffd27d",
    rug: "#2d1d5a",
    chair: "#2b2356",
  },
};

const STARS = Array.from({ length: 16 }, (_, index) => {
  const r1 = Math.sin(index * 17.13 + 1.7) * 43758.5453;
  const r2 = Math.sin(index * 9.71 + 4.2) * 24634.6345;
  const r3 = Math.sin(index * 5.37 + 2.9) * 31415.9265;
  return {
    x: 664 + (r1 - Math.floor(r1)) * 226,
    y: 78 + (r2 - Math.floor(r2)) * 150,
    r: 1.6 + (r3 - Math.floor(r3)) * 2.2,
    phase: index * 1.37,
  };
});

const SKYLINE = [
  { x: 654, w: 34, h: 78 },
  { x: 692, w: 26, h: 52 },
  { x: 722, w: 38, h: 98 },
  { x: 764, w: 28, h: 66 },
  { x: 796, w: 42, h: 112 },
  { x: 842, w: 30, h: 70 },
  { x: 876, w: 22, h: 46 },
];

const NEON_BLOCKS = [
  { x: 118, y: 152, s: 24, color: "#5ee7ff" },
  { x: 306, y: 92, s: 17, color: "#ff5d8f" },
  { x: 566, y: 118, s: 21, color: "#b48cff" },
  { x: 886, y: 148, s: 19, color: "#b6ff5c" },
  { x: 66, y: 344, s: 15, color: "#ffd447" },
  { x: 924, y: 436, s: 22, color: "#5ee7ff" },
  { x: 552, y: 642, s: 15, color: "#ff5d8f" },
  { x: 108, y: 574, s: 19, color: "#b48cff" },
];

const SPARKLES = [
  { x: 206, y: 116, s: 14, phase: 0.4 },
  { x: 606, y: 64, s: 11, phase: 2.1 },
  { x: 846, y: 232, s: 13, phase: 3.4 },
  { x: 142, y: 462, s: 12, phase: 4.6 },
];

const cube = (x: number, y: number, size: number, color: string, rotation: number) => {
  const hw = size * 0.86;
  const top = `0,${-size} ${hw},${-size * 0.5} 0,0 ${-hw},${-size * 0.5}`;
  const left = `0,0 ${-hw},${-size * 0.5} ${-hw},${size * 0.5} 0,${size}`;
  const right = `0,0 ${hw},${-size * 0.5} ${hw},${size * 0.5} 0,${size}`;
  return (
    <g transform={`translate(${x}, ${y}) rotate(${rotation})`}>
      <circle r={size * 2.1} fill={hexAlpha(color, 0.16)} />
      <polygon points={top} fill={shadeHex(color, 0.3)} stroke={shadeHex(color, -0.1)} strokeWidth={1.5} strokeLinejoin="round" />
      <polygon points={left} fill={shadeHex(color, -0.12)} stroke={shadeHex(color, -0.34)} strokeWidth={1.5} strokeLinejoin="round" />
      <polygon points={right} fill={shadeHex(color, -0.32)} stroke={shadeHex(color, -0.44)} strokeWidth={1.5} strokeLinejoin="round" />
    </g>
  );
};

/**
 * Cozy blocky desk room, drawn 100% with original SVG shapes (no assets, no WebGL).
 * A blocky hoodie-wearing avatar sits at a warm desk in front of a glowing monitor:
 * night window, desk lamp, floating neon cubes.
 */
export const DeskRoomScene: React.FC<DeskRoomSceneProps> = ({ frame, mood, accent, avatar }) => {
  const p = PALETTES[mood] ?? PALETTES.night;
  const hoodie = avatar?.hoodie ?? "#6d5efc";
  const hair = avatar?.hair ?? "#241b3a";
  const skin = avatar?.skin ?? "#ffd9b3";
  const glasses = avatar?.glasses ?? true;

  const bob = Math.sin(frame / 26) * 3;
  const headTilt = Math.sin(frame / 34) * 1.4;
  const blinkPhase = frame % 132;
  const blink = blinkPhase > 124 ? 0.16 : 1;
  const glowPulse = 0.82 + 0.18 * Math.sin(frame / 14);
  const lampFlicker = 0.94 + 0.06 * Math.sin(frame / 7.3);
  const typeA = Math.sin(frame / 3.6) * 3;
  const typeB = Math.sin(frame / 3.6 + Math.PI) * 3;
  const clockAngle = (frame / 30) * 6 + 40;
  const steam = (offset: number) => Math.sin(frame / 11 + offset) * 5;

  return (
    <svg
      width="100%"
      height="100%"
      viewBox="0 0 960 680"
      preserveAspectRatio="xMidYMid slice"
      style={{ display: "block" }}
    >
      <defs>
        <linearGradient id="povroom-wall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={p.wallTop} />
          <stop offset="55%" stopColor={p.wallMid} />
          <stop offset="100%" stopColor={p.wallBottom} />
        </linearGradient>
        <linearGradient id="povroom-floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={p.floorA} />
          <stop offset="100%" stopColor={p.floorB} />
        </linearGradient>
        <linearGradient id="povroom-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={p.windowTop} />
          <stop offset="100%" stopColor={p.windowBottom} />
        </linearGradient>
        <linearGradient id="povroom-screen" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={shadeHex(accent, 0.1)} />
          <stop offset="55%" stopColor="#3d34c9" />
          <stop offset="100%" stopColor="#191545" />
        </linearGradient>
        <radialGradient id="povroom-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={accent} stopOpacity={0.4} />
          <stop offset="55%" stopColor={accent} stopOpacity={0.14} />
          <stop offset="100%" stopColor={accent} stopOpacity={0} />
        </radialGradient>
        <radialGradient id="povroom-warm" cx="50%" cy="100%" r="80%">
          <stop offset="0%" stopColor={p.lamp} stopOpacity={0.55} />
          <stop offset="100%" stopColor={p.lamp} stopOpacity={0} />
        </radialGradient>
        <linearGradient id="povroom-window-glow" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={p.moon} stopOpacity={0.32} />
          <stop offset="100%" stopColor={p.moon} stopOpacity={0} />
        </linearGradient>
      </defs>

      {/* wall + floor */}
      <rect x={0} y={0} width={960} height={474} fill="url(#povroom-wall)" />
      <rect x={0} y={468} width={960} height={212} fill="url(#povroom-floor)" />
      <rect x={0} y={462} width={960} height={12} fill="rgba(0,0,0,0.28)" />
      {[0, 1, 2, 3, 4].map((index) => (
        <line
          key={`plank-${index}`}
          x1={60 + index * 200}
          y1={474}
          x2={-40 + index * 250}
          y2={680}
          stroke="rgba(255,255,255,0.05)"
          strokeWidth={2}
        />
      ))}
      <line x1={0} y1={560} x2={960} y2={560} stroke="rgba(255,255,255,0.04)" strokeWidth={2} />

      {/* window */}
      <g>
        <rect x={632} y={46} width={288} height={310} rx={20} fill={p.frame} stroke={shadeHex(p.frame, -0.32)} strokeWidth={5} />
        <rect x={650} y={64} width={252} height={274} rx={12} fill="url(#povroom-sky)" />
        {STARS.map((star, index) => (
          <circle
            key={`star-${index}`}
            cx={star.x}
            cy={star.y}
            r={star.r}
            fill="#ffffff"
            opacity={0.3 + 0.6 * Math.abs(Math.sin(frame / 22 + star.phase))}
          />
        ))}
        <circle cx={838} cy={138} r={46} fill={hexAlpha(p.moon, 0.18)} />
        <circle cx={838} cy={138} r={30} fill={p.moon} />
        <circle cx={850} cy={128} r={24} fill={p.windowTop} opacity={0.75} />
        {SKYLINE.map((building, index) => (
          <g key={`sky-${index}`}>
            <rect
              x={building.x}
              y={338 - building.h}
              width={building.w}
              height={building.h}
              fill={shadeHex(p.windowBottom, -0.45)}
            />
            {[0, 1, 2].map((row) =>
              building.h > 54 + row * 22 ? (
                <rect
                  key={row}
                  x={building.x + 7}
                  y={338 - building.h + 12 + row * 22}
                  width={building.w - 14}
                  height={8}
                  rx={2}
                  fill={index % 2 === 0 ? "#ffd447" : accent}
                  opacity={0.55 + 0.35 * Math.abs(Math.sin(frame / 40 + index + row))}
                />
              ) : null,
            )}
          </g>
        ))}
        {/* mullions */}
        <rect x={770} y={64} width={12} height={274} fill={p.frame} />
        <rect x={650} y={194} width={252} height={12} fill={p.frame} />
        <rect x={650} y={64} width={252} height={274} rx={12} fill="url(#povroom-window-glow)" />
        {/* curtains */}
        <rect x={606} y={40} width={46} height={330} rx={14} fill={p.curtain} />
        <rect x={614} y={52} width={8} height={300} rx={4} fill="rgba(255,255,255,0.12)" />
        <rect x={900} y={40} width={46} height={330} rx={14} fill={p.curtain} />
        <rect x={908} y={52} width={8} height={300} rx={4} fill="rgba(255,255,255,0.12)" />
        <rect x={600} y={38} width={352} height={16} rx={8} fill={shadeHex(p.frame, 0.1)} />
      </g>

      {/* neon wall sign + LED strip + shelf */}
      <rect x={54} y={64} width={250} height={8} rx={4} fill={accent} opacity={0.85} />
      <rect x={54} y={58} width={250} height={20} rx={10} fill={hexAlpha(accent, 0.18)} />
      <text
        x={62}
        y={140}
        fontFamily='"Noto Sans KR", "Noto Sans CJK KR", "Apple SD Gothic Neo", sans-serif'
        fontSize={40}
        fontWeight={900}
        letterSpacing={2}
        fill={accent}
        opacity={0.24}
      >
        reels·studio
      </text>
      <text
        x={62}
        y={140}
        fontFamily='"Noto Sans KR", "Noto Sans CJK KR", "Apple SD Gothic Neo", sans-serif'
        fontSize={40}
        fontWeight={900}
        letterSpacing={2}
        fill={shadeHex(accent, 0.35)}
      >
        reels·studio
      </text>

      <rect x={56} y={288} width={228} height={14} rx={7} fill="#7a5a45" />
      <rect x={56} y={288} width={228} height={5} rx={2.5} fill="rgba(255,255,255,0.18)" />
      {/* books + tiny plant on the shelf */}
      <rect x={76} y={242} width={18} height={46} rx={4} fill="#ff6b9a" />
      <rect x={98} y={250} width={16} height={38} rx={4} fill="#5ee7ff" />
      <rect x={118} y={236} width={20} height={52} rx={4} fill="#ffd447" />
      <rect x={150} y={260} width={44} height={28} rx={6} fill="#b48cff" />
      <rect x={158} y={244} width={28} height={18} rx={8} fill="#51cf66" />
      <rect x={168} y={232} width={8} height={16} rx={4} fill="#51cf66" />
      <rect x={228} y={250} width={40} height={38} rx={6} fill="#2b2350" stroke={accent} strokeWidth={3} opacity={0.95} />
      <polygon points="236,266 260,266 256,278 240,278" fill={accent} opacity={0.85} />

      {/* wall clock */}
      <g transform="translate(486, 110)">
        <circle r={37} fill="#f4ecd8" stroke={shadeHex(p.frame, -0.25)} strokeWidth={6} />
        <line x1={0} y1={0} x2={0} y2={-24} stroke="#2a2340" strokeWidth={5} strokeLinecap="round" transform={`rotate(${clockAngle})`} />
        <line x1={0} y1={0} x2={0} y2={-14} stroke="#ff5d8f" strokeWidth={6} strokeLinecap="round" transform={`rotate(${clockAngle * 2.4})`} />
        <circle r={4.5} fill="#2a2340" />
      </g>

      {/* monitor glow halo on the wall */}
      <ellipse cx={734} cy={372} rx={290} ry={230} fill="url(#povroom-glow)" opacity={glowPulse} />

      {/* rug + floor shadow */}
      <ellipse cx={478} cy={640} rx={372} ry={40} fill={p.rug} opacity={0.95} />
      <ellipse cx={478} cy={640} rx={330} ry={28} fill="none" stroke={hexAlpha(accent, 0.45)} strokeWidth={4} />
      <ellipse cx={478} cy={654} rx={340} ry={20} fill="rgba(0,0,0,0.35)" />

      {/* books on the floor */}
      <rect x={842} y={606} width={76} height={22} rx={6} fill="#b48cff" stroke="#6a48c9" strokeWidth={3} />
      <rect x={852} y={584} width={56} height={22} rx={6} fill="#5ee7ff" stroke="#2b8fb8" strokeWidth={3} />

      {/* chair back */}
      <rect x={330} y={366} width={252} height={164} rx={34} fill={p.chair} stroke={shadeHex(p.chair, -0.32)} strokeWidth={5} />
      <rect x={354} y={384} width={204} height={24} rx={12} fill="rgba(255,255,255,0.08)" />

      {/* avatar: torso + head */}
      <g>
        {/* hood behind the neck */}
        <rect x={372} y={344} width={170} height={74} rx={30} fill={shadeHex(hoodie, -0.22)} />
        {/* hoodie torso */}
        <rect x={360} y={368} width={194} height={142} rx={28} fill={hoodie} stroke={shadeHex(hoodie, -0.34)} strokeWidth={5} />
        <rect x={384} y={384} width={146} height={12} rx={6} fill="rgba(255,255,255,0.16)" />
        <rect x={412} y={452} width={90} height={48} rx={14} fill={shadeHex(hoodie, -0.12)} />
        <line x1={438} y1={390} x2={436} y2={430} stroke="#ffffff" strokeWidth={4} strokeLinecap="round" opacity={0.85} />
        <line x1={476} y1={390} x2={478} y2={430} stroke="#ffffff" strokeWidth={4} strokeLinecap="round" opacity={0.85} />
        <circle cx={436} cy={434} r={4} fill="#ffffff" opacity={0.85} />
        <circle cx={478} cy={434} r={4} fill="#ffffff" opacity={0.85} />

        {/* head (gently bobbing) */}
        <g transform={`translate(0, ${bob}) rotate(${headTilt} 456 300)`}>
          <rect x={430} y={330} width={52} height={46} fill={shadeHex(skin, -0.12)} />
          <rect x={386} y={228} width={140} height={128} rx={26} fill={skin} stroke={shadeHex(skin, -0.3)} strokeWidth={5} />
          {/* blocky hair */}
          <rect x={378} y={206} width={156} height={72} rx={24} fill={hair} />
          <rect x={374} y={252} width={26} height={82} rx={12} fill={hair} />
          <rect x={512} y={252} width={26} height={82} rx={12} fill={hair} />
          <rect x={398} y={264} width={48} height={30} rx={12} fill={hair} />
          <rect x={452} y={264} width={36} height={22} rx={10} fill={hair} />
          <rect x={492} y={264} width={36} height={32} rx={12} fill={hair} />
          <rect x={404} y={216} width={76} height={9} rx={4.5} fill="rgba(255,255,255,0.16)" />

          {/* face */}
          <ellipse cx={424} cy={310} rx={8} ry={11 * blink} fill="#1b1b2f" />
          <ellipse cx={486} cy={310} rx={8} ry={11 * blink} fill="#1b1b2f" />
          <circle cx={427} cy={306} r={3} fill="#ffffff" opacity={blink} />
          <circle cx={489} cy={306} r={3} fill="#ffffff" opacity={blink} />
          <circle cx={406} cy={334} r={9} fill="#ff8fa3" opacity={0.4} />
          <circle cx={504} cy={334} r={9} fill="#ff8fa3" opacity={0.4} />
          <path
            d="M 440 338 Q 455 350 470 338"
            fill="none"
            stroke="#1b1b2f"
            strokeWidth={5}
            strokeLinecap="round"
          />

          {glasses ? (
            <g>
              <rect x={400} y={292} width={48} height={36} rx={12} fill={hexAlpha(accent, 0.16)} stroke="#120f24" strokeWidth={5} />
              <rect x={462} y={292} width={48} height={36} rx={12} fill={hexAlpha(accent, 0.16)} stroke="#120f24" strokeWidth={5} />
              <line x1={448} y1={308} x2={462} y2={308} stroke="#120f24" strokeWidth={5} />
              <line x1={400} y1={306} x2={386} y2={300} stroke="#120f24" strokeWidth={5} strokeLinecap="round" />
              <line x1={510} y1={306} x2={524} y2={300} stroke="#120f24" strokeWidth={5} strokeLinecap="round" />
              <line x1={406} y1={298} x2={430} y2={298} stroke="#ffffff" strokeWidth={3} strokeLinecap="round" opacity={0.35} />
              <line x1={468} y1={298} x2={492} y2={298} stroke="#ffffff" strokeWidth={3} strokeLinecap="round" opacity={0.35} />
            </g>
          ) : null}
        </g>
      </g>

      {/* desk */}
      <rect x={190} y={586} width={42} height={66} rx={8} fill={p.deskLeg} />
      <rect x={728} y={586} width={42} height={66} rx={8} fill={p.deskLeg} />
      <rect x={176} y={524} width={626} height={66} rx={10} fill={p.deskFront} stroke={shadeHex(p.deskFront, -0.3)} strokeWidth={4} />
      <rect x={414} y={538} width={150} height={40} rx={8} fill={shadeHex(p.deskFront, -0.14)} stroke={shadeHex(p.deskFront, -0.32)} strokeWidth={3} />
      <rect x={478} y={554} width={22} height={8} rx={4} fill={shadeHex(p.deskFront, 0.35)} />
      <rect x={150} y={488} width={676} height={38} rx={11} fill={p.deskTop} stroke={shadeHex(p.deskTop, -0.32)} strokeWidth={4} />
      <rect x={168} y={494} width={640} height={8} rx={4} fill="rgba(255,255,255,0.2)" />

      {/* arms + hands resting on keyboard */}
      <g>
        <path d={`M 374 430 Q 388 484 466 ${492 + typeA}`} fill="none" stroke={hoodie} strokeWidth={40} strokeLinecap="round" />
        <path d={`M 542 430 Q 566 478 620 ${492 + typeB}`} fill="none" stroke={hoodie} strokeWidth={40} strokeLinecap="round" />
        <rect x={448} y={484 + typeA} width={46} height={26} rx={11} fill={skin} stroke={shadeHex(skin, -0.3)} strokeWidth={4} />
        <rect x={600} y={484 + typeB} width={46} height={26} rx={11} fill={skin} stroke={shadeHex(skin, -0.3)} strokeWidth={4} />
      </g>

      {/* keyboard */}
      <rect x={430} y={486} width={244} height={28} rx={9} fill="#241d47" stroke="#0f0c24" strokeWidth={4} />
      {Array.from({ length: 12 }, (_, index) => (
        <rect
          key={`key-${index}`}
          x={442 + index * 18.4}
          y={493 + (index % 2 === 0 ? 0 : 1)}
          width={12}
          height={13}
          rx={3}
          fill="#6c66c7"
          opacity={0.5 + 0.4 * Math.abs(Math.sin(frame / 9 + index * 0.6))}
        />
      ))}

      {/* monitor */}
      <g>
        <rect x={682} y={496} width={110} height={14} rx={7} fill="#1a1638" />
        <rect x={724} y={428} width={26} height={74} fill="#241f4c" />
        <rect x={596} y={276} width={276} height={182} rx={20} fill="#131029" stroke="#3b3568" strokeWidth={5} />
        <rect x={610} y={290} width={248} height={154} rx={12} fill="url(#povroom-screen)" />
        {/* faux code lines */}
        {Array.from({ length: 7 }, (_, index) => {
          const width = 34 + ((index * 47 + Math.floor(frame / 16 + index) * 17) % 130);
          const colors = [accent, "#ffffff", "#ff5d8f", "#b6ff5c", "#5ee7ff", "#ffd447", "#b48cff"];
          return (
            <rect
              key={`code-${index}`}
              x={626}
              y={306 + index * 15}
              width={width}
              height={7}
              rx={3.5}
              fill={colors[index % colors.length]}
              opacity={0.9}
            />
          );
        })}
        {/* mini timeline inside the screen */}
        <rect x={626} y={416} width={216} height={14} rx={7} fill="rgba(0,0,0,0.4)" />
        <rect x={630} y={419} width={92} height={8} rx={4} fill={accent} opacity={0.9} />
        <rect x={730} y={419} width={54} height={8} rx={4} fill="#ff5d8f" opacity={0.85} />
        <rect x={790} y={419} width={44} height={8} rx={4} fill="#b6ff5c" opacity={0.8} />
        <rect
          x={630 + (((frame / 3) % 212))}
          y={414}
          width={4}
          height={18}
          rx={2}
          fill="#ffffff"
        />
        {/* glow reflection over the screen */}
        <rect x={610} y={290} width={248} height={154} rx={12} fill="url(#povroom-window-glow)" opacity={0.4} />
        <circle cx={866} cy={296} r={4} fill={accent} opacity={glowPulse} />
      </g>

      {/* desk lamp */}
      <g>
        <polygon points="222,502 286,502 360,652 120,652" fill={hexAlpha(p.lamp, 0.16)} />
        <rect x={214} y={498} width={72} height={14} rx={7} fill="#2a2350" />
        <rect x={242} y={374} width={16} height={128} rx={8} fill="#3a3468" />
        <polygon
          points="204,378 298,378 274,326 230,326"
          fill={p.lamp}
          stroke={shadeHex(p.lamp, -0.32)}
          strokeWidth={4}
          strokeLinejoin="round"
        />
        <circle cx={251} cy={384} r={12} fill="#fff6cf" opacity={lampFlicker} />
        <ellipse cx={251} cy={384} rx={60} ry={46} fill="url(#povroom-warm)" opacity={lampFlicker} />
      </g>

      {/* mug with steam */}
      <g>
        <path
          d={`M 334 ${456 + steam(0)} q -8 -12 0 -22 q 8 -10 0 -20`}
          fill="none"
          stroke="rgba(255,255,255,0.5)"
          strokeWidth={4}
          strokeLinecap="round"
          opacity={0.7}
        />
        <path
          d={`M 348 ${452 + steam(1.4)} q -8 -12 0 -22 q 8 -10 0 -20`}
          fill="none"
          stroke="rgba(255,255,255,0.4)"
          strokeWidth={4}
          strokeLinecap="round"
          opacity={0.6}
        />
        <circle cx={362} cy={482} r={11} fill="none" stroke="#ff6b9a" strokeWidth={6} />
        <rect x={314} y={462} width={42} height={38} rx={9} fill="#ff6b9a" stroke="#c2255c" strokeWidth={4} />
        <rect x={314} y={470} width={42} height={6} fill="rgba(255,255,255,0.28)" />
      </g>

      {/* floating neon isometric blocks */}
      {NEON_BLOCKS.map((block, index) => {
        const color = index === 0 || index === 5 ? accent : block.color;
        const floatY = Math.sin(frame / 18 + index * 1.3) * 9;
        const rot = Math.sin(frame / 26 + index * 0.8) * 12;
        return (
          <React.Fragment key={`neon-${index}`}>
            {cube(block.x, block.y + floatY, block.s, color, rot)}
          </React.Fragment>
        );
      })}

      {/* twinkling sparkles */}
      {SPARKLES.map((sparkle, index) => {
        const twinkle = 0.45 + 0.55 * Math.abs(Math.sin(frame / 15 + sparkle.phase));
        return (
          <g
            key={`sparkle-${index}`}
            transform={`translate(${sparkle.x}, ${sparkle.y}) scale(${twinkle})`}
            opacity={0.55 + 0.45 * twinkle}
          >
            <path
              d={`M 0 ${-sparkle.s} Q ${sparkle.s * 0.2} ${-sparkle.s * 0.2} ${sparkle.s} 0 Q ${sparkle.s * 0.2} ${sparkle.s * 0.2} 0 ${sparkle.s} Q ${-sparkle.s * 0.2} ${sparkle.s * 0.2} ${-sparkle.s} 0 Q ${-sparkle.s * 0.2} ${-sparkle.s * 0.2} 0 ${-sparkle.s} Z`}
              fill="#ffffff"
            />
          </g>
        );
      })}
    </svg>
  );
};
