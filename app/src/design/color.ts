/**
 * Small colour helpers (pure, no React). Used by components for alpha tints and by the
 * tests that verify WCAG contrast and colour-blind readability of the palettes.
 */

export type Rgb = readonly [number, number, number];

export function hexToRgb(hex: string): Rgb {
  const h = hex.replace('#', '');
  const full =
    h.length === 3
      ? h
          .split('')
          .map((c) => c + c)
          .join('')
      : h.slice(0, 6);
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex([r, g, b]: Rgb): string {
  const c = (v: number) =>
    Math.round(Math.min(255, Math.max(0, v)))
      .toString(16)
      .padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase();
}

/** `#RRGGBB` + alpha (0..1) → `#RRGGBBAA`. */
export function withAlpha(hex: string, alpha: number): string {
  const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255)
    .toString(16)
    .padStart(2, '0');
  return `${rgbToHex(hexToRgb(hex))}${a.toUpperCase()}`;
}

/** Composites a #RRGGBBAA overlay (e.g. `pressed`) over an opaque colour; opaque overlays win. */
export function compose(base: string, overlay: string): string {
  if (overlay.length < 9) return overlay;
  const a = parseInt(overlay.slice(7, 9), 16) / 255;
  return mix(base, overlay.slice(0, 7), a);
}

/** Linear mix of two opaque colours, t = 0 → a, t = 1 → b. */
export function mix(a: string, b: string, t: number): string {
  const x = hexToRgb(a);
  const y = hexToRgb(b);
  return rgbToHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}

function channel(v: number): number {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/** WCAG 2.x relative luminance. */
export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG 2.x contrast ratio (1..21). */
export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

export type ColorVision = 'normal' | 'protanopia' | 'deuteranopia' | 'tritanopia';

/** Machado, Oliveira & Fernandes (2009) matrices, severity 1.0, applied in linear RGB. */
const CVD: Record<Exclude<ColorVision, 'normal'>, readonly number[]> = {
  protanopia: [
    0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998,
  ],
  deuteranopia: [
    0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881,
  ],
  tritanopia: [
    1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039,
  ],
};

function toSrgb(v: number): number {
  const c = Math.min(1, Math.max(0, v));
  return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
}

/** Simulates how a colour is perceived with a colour-vision deficiency. */
export function simulateColorVision(hex: string, vision: ColorVision): string {
  if (vision === 'normal') return rgbToHex(hexToRgb(hex));
  const m = CVD[vision];
  const [r, g, b] = hexToRgb(hex).map(channel) as unknown as [number, number, number];
  const at = (i: number) => m[i] ?? 0;
  return rgbToHex([
    toSrgb(at(0) * r + at(1) * g + at(2) * b),
    toSrgb(at(3) * r + at(4) * g + at(5) * b),
    toSrgb(at(6) * r + at(7) * g + at(8) * b),
  ]);
}
