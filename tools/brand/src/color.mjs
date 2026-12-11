/**
 * Colour maths for the brand tool: hex parsing, WCAG contrast, HSL shifts and
 * mixing. Pure functions, no I/O, so they are unit-tested in test/color.test.mjs.
 */

/** @typedef {[number, number, number]} Rgb  channels 0–255 */

/** @param {string} hex `#RRGGBB` @returns {Rgb} */
export function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`Not a #RRGGBB colour: ${hex}`);
  const n = Number.parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** @param {Rgb} rgb @returns {string} upper-case `#RRGGBB` */
export function rgbToHex([r, g, b]) {
  const to = (v) =>
    Math.round(Math.min(255, Math.max(0, v)))
      .toString(16)
      .padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`.toUpperCase();
}

/** WCAG 2.x relative luminance. @param {string} hex */
export function luminance(hex) {
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** WCAG contrast ratio between two colours, 1–21. */
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** @param {string} hex @returns {[number, number, number]} h 0–360, s and l 0–1 */
export function hexToHsl(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
}

/** @returns {string} `#RRGGBB` */
export function hslToHex(h, s, l) {
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return rgbToHex([f(0) * 255, f(8) * 255, f(4) * 255]);
}

/** The same hue and saturation at another lightness (0–1). */
export function withLightness(hex, l) {
  const [h, s] = hexToHsl(hex);
  return hslToHex(h, s, Math.min(1, Math.max(0, l)));
}

/** Linear mix in sRGB: `t` = 0 gives `a`, 1 gives `b`. */
export function mix(a, b, t) {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  return rgbToHex([0, 1, 2].map((i) => ca[i] + (cb[i] - ca[i]) * t));
}

/**
 * Move `hex` along its own lightness axis — darker when `against` is light,
 * lighter when it is dark — until it reaches `ratio` contrast with `against`.
 * Hue and saturation are kept, so the result still reads as the brand colour.
 */
export function ensureContrast(hex, against, ratio) {
  if (contrast(hex, against) >= ratio) return hex.toUpperCase();
  const [h, s, l0] = hexToHsl(hex);
  const darken = luminance(against) > 0.18;
  for (let step = 1; step <= 100; step += 1) {
    const l = darken ? l0 - step / 100 : l0 + step / 100;
    if (l < 0 || l > 1) break;
    const candidate = hslToHex(h, s, l);
    if (contrast(candidate, against) >= ratio) return candidate;
  }
  return darken ? '#000000' : '#FFFFFF';
}

/** `#RRGGBB` + alpha 0–1 → `#RRGGBBAA`, the form Forgejo's own alpha tokens use. */
export function withAlpha(hex, alpha) {
  const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255)
    .toString(16)
    .padStart(2, '0');
  return `${rgbToHex(hexToRgb(hex))}${a}`.toUpperCase();
}
