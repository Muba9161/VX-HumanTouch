/**
 * Turns the raster logo into one binary mask per ink, ready for tracing, and
 * measures each ink's exact colour from the pixels it owns.
 */
import { hexToRgb, rgbToHex } from './color.mjs';
import { INKS, PAPER_FLOOR, REGIONS } from './logo.config.mjs';

const WHITE = [255, 255, 255];

/** @typedef {{ data: Buffer, width: number, height: number, channels: number }} Raster */

function inBox(box, x, y) {
  return x >= box.x0 && x < box.x1 && y >= box.y0 && y < box.y1;
}

function dist2(a, b) {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
}

/**
 * How much of `ink` a pixel holds if it is that ink anti-aliased onto white:
 * the best `a` in p = a·ink + (1 − a)·white, and how far p is from that model.
 */
function blendCoverage(p, ink) {
  const d = [0, 1, 2].map((i) => WHITE[i] - ink[i]);
  const len2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1;
  const a = Math.min(1, Math.max(0, d.reduce((s, di, i) => s + di * (WHITE[i] - p[i]), 0) / len2));
  const model = [0, 1, 2].map((i) => a * ink[i] + (1 - a) * WHITE[i]);
  return { a, residual: Math.sqrt(dist2(p, model)) };
}

/**
 * Exact ink colours: the mean of the solid pixels nearest each seed inside its
 * region. Anti-aliased edges are excluded by the tight tolerance.
 * @param {Raster} raster source-resolution pixels
 * @returns {Record<string, string>} ink name → `#RRGGBB`
 */
export function measureInks(raster, tolerance = 16) {
  const { data, width, channels } = raster;
  /** @type {Record<string, string>} */
  const out = {};
  for (const [name, ink] of Object.entries(INKS)) {
    const box = REGIONS[ink.region];
    const seed = hexToRgb(ink.seed);
    const sum = [0, 0, 0];
    let n = 0;
    for (let y = box.y0; y < box.y1; y += 1) {
      for (let x = box.x0; x < box.x1; x += 1) {
        const o = (y * width + x) * channels;
        const p = [data[o], data[o + 1], data[o + 2]];
        if (dist2(p, seed) > tolerance * tolerance) continue;
        sum[0] += p[0];
        sum[1] += p[1];
        sum[2] += p[2];
        n += 1;
      }
    }
    if (n < 50)
      throw new Error(`Ink "${name}" has only ${n} pixels near ${ink.seed}: check the seed`);
    out[name] = rgbToHex(sum.map((v) => v / n));
  }
  return out;
}

/**
 * One mask per ink at the raster's resolution: 1 where the pixel belongs to
 * that ink. `scale` maps raster pixels back to the source-pixel regions.
 * @param {Raster} raster traced-resolution pixels
 * @param {Record<string, string>} colours measured inks
 * @returns {Record<string, Uint8Array>}
 */
export function buildMasks(raster, colours, scale) {
  const { data, width, height, channels } = raster;
  const names = Object.keys(INKS);
  /** @type {Record<string, Uint8Array>} */
  const masks = Object.fromEntries(names.map((n) => [n, new Uint8Array(width * height)]));
  const rgb = Object.fromEntries(names.map((n) => [n, hexToRgb(colours[n])]));

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = y * width + x;
      const o = i * channels;
      const p = [data[o], data[o + 1], data[o + 2]];
      if (p[0] >= PAPER_FLOOR && p[1] >= PAPER_FLOOR && p[2] >= PAPER_FLOOR) continue;
      const sx = x / scale;
      const sy = y / scale;
      const candidates = names.filter((n) => inBox(REGIONS[INKS[n].region], sx, sy));
      if (candidates.length === 0) continue;

      // Flat inks: the one that best explains the pixel as ink on white.
      let best = null;
      for (const n of candidates.filter((c) => INKS[c].mode === 'blend')) {
        const { a, residual } = blendCoverage(p, rgb[n]);
        if (a >= 0.5 && residual < 38 && (!best || residual < best.residual))
          best = { n, residual };
      }
      // Globe shades: saturated pixels go to the nearest shade. Grey wire
      // pixels have low saturation and are kept by the blend test above.
      const shades = candidates.filter((c) => INKS[c].mode === 'shade');
      const saturation = Math.max(...p) - Math.min(...p);
      if (shades.length > 0 && saturation > 28) {
        const nearest = shades.reduce((m, n) => (dist2(p, rgb[n]) < dist2(p, rgb[m]) ? n : m));
        best = { n: nearest, residual: 0 };
      }
      if (best) masks[best.n][i] = 1;
    }
  }
  return masks;
}

/** OR of several masks: the stacked layers of the globe. */
export function unionMask(...masks) {
  const out = new Uint8Array(masks[0].length);
  for (const m of masks) for (let i = 0; i < m.length; i += 1) out[i] ||= m[i];
  return out;
}

/** Tight bounding box of a mask, in its own pixels. */
export function maskBounds(mask, width) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -1;
  let y1 = -1;
  for (let i = 0; i < mask.length; i += 1) {
    if (!mask[i]) continue;
    const x = i % width;
    const y = (i - x) / width;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  if (x1 < 0) throw new Error('Empty mask');
  return { x0, y0, x1: x1 + 1, y1: y1 + 1 };
}
