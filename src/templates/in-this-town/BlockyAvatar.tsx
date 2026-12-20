import React from "react";
import type { CharacterAction, HatKind } from "../../core/schema";
import { shadeHex } from "../../core/theme";

export interface BlockyAvatarProps {
  /** Screen anchor of the character's feet. */
  x: number;
  y: number;
  scale: number;
  flip?: boolean;
  frame: number;
  action: CharacterAction;
  shirt: string;
  pants: string;
  skin: string;
  hat: HatKind;
  /** Phase offset so multiple villagers don't bob in lockstep. */
  seed?: number;
}

/**
 * Front-facing blocky avatar in the spirit of classic block-building games,
 * drawn entirely with original SVG shapes (no external assets, no WebGL).
 */
export const BlockyAvatar: React.FC<BlockyAvatarProps> = ({
  x,
  y,
  scale,
  flip = false,
  frame,
  action,
  shirt,
  pants,
  skin,
  hat,
  seed = 0,
}) => {
  const t = frame + seed * 11;
  const bob = Math.sin(t / 9) * 3;
  const isJump = action === "jump";
  const hop = isJump ? -Math.abs(Math.sin(t / 7)) * 42 : action === "cheer" ? -Math.abs(Math.sin(t / 6)) * 12 : 0;

  const armSwing = Math.sin(t / 10) * 4;
  let rightArm = armSwing;
  let leftArm = -armSwing;
  if (action === "wave") {
    rightArm = -140 + Math.sin(t / 4.5) * 20;
    leftArm = 4 + Math.sin(t / 11) * 3;
  } else if (action === "cheer") {
    rightArm = -158 + Math.sin(t / 5) * 9;
    leftArm = 158 - Math.sin(t / 5) * 9;
  } else if (action === "jump") {
    rightArm = -150 + Math.sin(t / 5) * 10;
    leftArm = 150 - Math.sin(t / 5) * 10;
  } else if (action === "talk") {
    rightArm = -20 + Math.sin(t / 8) * 10;
    leftArm = 8 + Math.sin(t / 9) * 4;
  }

  const stroke = (color: string) => shadeHex(color, -0.3);
  const mouthOpen = 6 + Math.abs(Math.sin(t / 3.5)) * 9;
  const dir = flip ? -1 : 1;

  return (
    <g transform={`translate(${x}, ${y})`}>
      <ellipse cx={0} cy={6} rx={92 * scale} ry={26 * scale} fill="rgba(20, 22, 43, 0.22)" />
      <g transform={`translate(0, ${hop}) scale(${dir * scale}, ${scale})`}>
        <g transform={`translate(0, ${bob})`}>
          {/* legs */}
          <rect x={-46} y={-106} width={38} height={106} rx={8} fill={pants} stroke={stroke(pants)} strokeWidth={4} />
          <rect x={8} y={-106} width={38} height={106} rx={8} fill={pants} stroke={stroke(pants)} strokeWidth={4} />
          <rect x={-46} y={-22} width={38} height={22} rx={6} fill={shadeHex(pants, -0.28)} />
          <rect x={8} y={-22} width={38} height={22} rx={6} fill={shadeHex(pants, -0.28)} />

          {/* torso */}
          <rect x={-62} y={-226} width={124} height={124} rx={14} fill={shirt} stroke={stroke(shirt)} strokeWidth={4} />
          <rect x={-44} y={-210} width={88} height={16} rx={8} fill="rgba(255,255,255,0.18)" />
          <rect x={-17} y={-190} width={34} height={34} rx={8} fill="rgba(255,255,255,0.85)" />
          <rect x={-8} y={-181} width={16} height={16} rx={3} fill={shadeHex(shirt, -0.05)} />

          {/* left arm */}
          <g transform={`rotate(${leftArm} -64 -206)`}>
            <rect x={-116} y={-216} width={48} height={112} rx={10} fill={shirt} stroke={stroke(shirt)} strokeWidth={4} />
            <rect x={-116} y={-126} width={48} height={26} rx={8} fill={skin} stroke={stroke(skin)} strokeWidth={4} />
          </g>

          {/* right arm */}
          <g transform={`rotate(${rightArm} 64 -206)`}>
            <rect x={68} y={-216} width={48} height={112} rx={10} fill={shirt} stroke={stroke(shirt)} strokeWidth={4} />
            <rect x={68} y={-126} width={48} height={26} rx={8} fill={skin} stroke={stroke(skin)} strokeWidth={4} />
          </g>

          {/* head */}
          <rect x={-64} y={-334} width={128} height={122} rx={16} fill={skin} stroke={stroke(skin)} strokeWidth={4} />
          <rect x={-50} y={-326} width={100} height={16} rx={8} fill="rgba(255,255,255,0.28)" />

          {/* face */}
          <ellipse cx={-26} cy={-286} rx={8} ry={11} fill="#1b1b2f" />
          <ellipse cx={26} cy={-286} rx={8} ry={11} fill="#1b1b2f" />
          <circle cx={-21} cy={-290} r={3} fill="#ffffff" />
          <circle cx={31} cy={-290} r={3} fill="#ffffff" />
          <circle cx={-46} cy={-262} r={9} fill="#ff8fa3" opacity={0.55} />
          <circle cx={46} cy={-262} r={9} fill="#ff8fa3" opacity={0.55} />
          {action === "talk" ? (
            <ellipse cx={0} cy={-254} rx={16} ry={mouthOpen} fill="#1b1b2f" />
          ) : (
            <path
              d="M -22 -262 Q 0 -240 22 -262"
              fill="none"
              stroke="#1b1b2f"
              strokeWidth={7}
              strokeLinecap="round"
            />
          )}

          {/* hats */}
          {hat === "crown" ? (
            <g>
              <polygon
                points="-50,-330 -50,-378 -27,-356 0,-392 27,-356 50,-378 50,-330"
                fill="#ffd447"
                stroke="#c99a1e"
                strokeWidth={5}
                strokeLinejoin="round"
              />
              <circle cx={0} cy={-352} r={9} fill="#ff5d8f" stroke="#c2255c" strokeWidth={3} />
              <circle cx={-34} cy={-356} r={6} fill="#5ee7ff" />
              <circle cx={34} cy={-356} r={6} fill="#5ee7ff" />
            </g>
          ) : null}
          {hat === "cap" ? (
            <g>
              <rect x={-68} y={-354} width={136} height={30} rx={12} fill="#2b3a67" stroke="#1f2b4d" strokeWidth={4} />
              <rect x={-74} y={-332} width={158} height={14} rx={7} fill="#1f2b4d" />
              <rect x={-16} y={-346} width={32} height={14} rx={4} fill="rgba(255,255,255,0.35)" />
            </g>
          ) : null}
          {hat === "cat" ? (
            <g>
              {/* pointy cat ears */}
              <polygon
                points="-62,-324 -60,-394 -6,-338"
                fill={skin}
                stroke={stroke(skin)}
                strokeWidth={5}
                strokeLinejoin="round"
              />
              <polygon
                points="62,-324 60,-394 6,-338"
                fill={skin}
                stroke={stroke(skin)}
                strokeWidth={5}
                strokeLinejoin="round"
              />
              <polygon points="-52,-338 -51,-372 -23,-342" fill="#ffb3c7" />
              <polygon points="52,-338 51,-372 23,-342" fill="#ffb3c7" />
              {/* tiny mayor crown between the ears */}
              <polygon
                points="-30,-330 -30,-366 -15,-351 0,-376 15,-351 30,-366 30,-330"
                fill="#ffd447"
                stroke="#c99a1e"
                strokeWidth={4}
                strokeLinejoin="round"
              />
              <circle cx={0} cy={-349} r={6} fill="#ff5d8f" stroke="#c2255c" strokeWidth={2.5} />
              {/* whiskers + nose */}
              <path
                d="M -12 -250 L -50 -242 M -12 -242 L -48 -228"
                stroke="#1b1b2f"
                strokeWidth={4}
                strokeLinecap="round"
                opacity={0.55}
              />
              <path
                d="M 12 -250 L 50 -242 M 12 -242 L 48 -228"
                stroke="#1b1b2f"
                strokeWidth={4}
                strokeLinecap="round"
                opacity={0.55}
              />
              <polygon
                points="-9,-268 9,-268 0,-257"
                fill="#ff8fa3"
                stroke="#d6336c"
                strokeWidth={2.5}
                strokeLinejoin="round"
              />
            </g>
          ) : null}
        </g>
      </g>
    </g>
  );
};
