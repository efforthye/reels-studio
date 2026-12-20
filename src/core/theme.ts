/** Shared visual tokens for reels-studio. Original code, MIT licensed. */

export const KOREAN_FONT_STACK =
  '"Noto Sans KR", "Noto Sans CJK KR", "Apple SD Gothic Neo", "Malgun Gothic", "Pretendard", system-ui, -apple-system, sans-serif';

/**
 * Approximate Instagram Reels UI overlay zones on a 1080×1920 frame.
 * Keep critical text inside the center area — treat these as guides, not hard guarantees.
 */
export const SAFE_ZONES = {
  top: 220,
  right: 120,
  bottom: 420,
  left: 60,
} as const;

export const COLORS = {
  ink: "#14162b",
  paper: "#ffffff",
  yellow: "#ffd447",
  pink: "#ff5d8f",
  cyan: "#5ee7ff",
  lime: "#b6ff5c",
  violet: "#b48cff",
  coral: "#ff8a6b",
} as const;

export const NEWS_ACCENTS = [
  COLORS.cyan,
  COLORS.lime,
  COLORS.coral,
  COLORS.violet,
  COLORS.yellow,
] as const;

function expandHex(hex: string): { r: number; g: number; b: number } {
  let raw = hex.replace("#", "").trim();
  if (raw.length === 3) {
    raw = raw
      .split("")
      .map((c) => c + c)
      .join("");
  }
  if (raw.length === 6) {
    raw = raw.padEnd(6, "0").slice(0, 6);
  }
  const num = Number.parseInt(raw, 16);
  if (Number.isNaN(num)) {
    return { r: 128, g: 128, b: 128 };
  }
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

/** amount > 0 lightens toward white, amount < 0 darkens toward black. */
export function shadeHex(hex: string, amount: number): string {
  const { r, g, b } = expandHex(hex);
  const mix = (channel: number) => {
    const next =
      amount >= 0
        ? channel + (255 - channel) * amount
        : channel * (1 + amount);
    return Math.max(0, Math.min(255, Math.round(next)));
  };
  return `#${[mix(r), mix(g), mix(b)]
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("")}`;
}

export function hexAlpha(hex: string, alpha: number): string {
  const { r, g, b } = expandHex(hex);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}
