/**
 * Builds the logo SVG documents from traced layers. Every document draws the
 * same traced paths; only their arrangement (horizontal, stacked, mark alone)
 * and the wordmark colours (light or dark surface) differ, so no variant
 * redraws the logo.
 */

const TITLE = 'VorldX Control Hub';

/**
 * @typedef {{ d: string, role: string }} Layer   role = ink name, coloured by the palette
 * @typedef {{ x0: number, y0: number, x1: number, y1: number }} Box
 * @typedef {{ layers: Layer[], box: Box }} Group
 * @typedef {{ mark: Group, vorld: Group, x: Group, controlhub: Group }} Parts
 * @typedef {Record<string, string>} Palette  role → fill colour
 */

/**
 * Whole numbers are half a source pixel at 2× tracing — invisible at any size
 * the logo is shown — and the tight command syntax drops a third of the bytes.
 */
export function compactPath(d) {
  return d
    .replace(/-?\d+\.\d+/g, (n) => String(Math.round(Number(n))))
    .replace(/\s*,\s*/g, ',')
    .replace(/\s*([MCLZ])\s*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function union(...boxes) {
  return {
    x0: Math.min(...boxes.map((b) => b.x0)),
    y0: Math.min(...boxes.map((b) => b.y0)),
    x1: Math.max(...boxes.map((b) => b.x1)),
    y1: Math.max(...boxes.map((b) => b.y1)),
  };
}

function pad(box, p) {
  return { x0: box.x0 - p, y0: box.y0 - p, x1: box.x1 + p, y1: box.y1 + p };
}

const width = (b) => b.x1 - b.x0;
const height = (b) => b.y1 - b.y0;
const r1 = (n) => Math.round(n * 10) / 10;

function paths(group, palette) {
  return group.layers
    .map((l) => `<path fill="${palette[l.role]}" fill-rule="evenodd" d="${l.d}"/>`)
    .join('');
}

/** A complete, accessible SVG document around `body`, drawn in the `box` coordinate space. */
export function svgDocument(box, body, { title = TITLE, size } = {}) {
  const vb = `${r1(box.x0)} ${r1(box.y0)} ${r1(width(box))} ${r1(height(box))}`;
  const dims = size ? ` width="${size.w}" height="${size.h}"` : '';
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}"${dims} role="img" aria-labelledby="t">` +
    `<title id="t">${title}</title>${body}</svg>\n`
  );
}

/** Horizontal lockup: the source arrangement, cropped to the artwork. */
export function horizontal(parts, palette) {
  const box = pad(union(parts.mark.box, parts.vorld.box, parts.x.box, parts.controlhub.box), 24);
  const body = ['mark', 'vorld', 'x', 'controlhub'].map((k) => paths(parts[k], palette)).join('');
  return { svg: svgDocument(box, body), box };
}

/** Stacked lockup: the mark centred above the two wordmark lines. */
export function vertical(parts, palette) {
  const text = union(parts.vorld.box, parts.x.box, parts.controlhub.box);
  const mark = parts.mark.box;
  const gap = Math.round(height(text) * 0.14);
  const w = Math.max(width(mark), width(text));
  const markDx = (w - width(mark)) / 2 - mark.x0;
  const markDy = -mark.y0;
  const textDx = (w - width(text)) / 2 - text.x0;
  const textDy = height(mark) + gap - text.y0;
  const body =
    `<g transform="translate(${r1(markDx)} ${r1(markDy)})">${paths(parts.mark, palette)}</g>` +
    `<g transform="translate(${r1(textDx)} ${r1(textDy)})">` +
    ['vorld', 'x', 'controlhub'].map((k) => paths(parts[k], palette)).join('') +
    `</g>`;
  const box = pad({ x0: 0, y0: 0, x1: w, y1: height(mark) + gap + height(text) }, 24);
  return { svg: svgDocument(box, body), box };
}

/** The mark alone, cropped tight: the narrow-phone header and app icons. */
export function markOnly(parts, palette) {
  const box = pad(parts.mark.box, 12);
  return {
    svg: svgDocument(box, paths(parts.mark, palette)),
    box,
    body: paths(parts.mark, palette),
  };
}

/**
 * Square favicon. Browser tabs can be light or dark, so the wire colour
 * follows the system scheme through an embedded media query.
 */
export function favicon(parts, lightPalette, darkPalette) {
  const m = parts.mark.box;
  const side = Math.max(width(m), height(m)) + 24;
  const box = {
    x0: m.x0 - (side - width(m)) / 2,
    y0: m.y0 - (side - height(m)) / 2,
    x1: m.x0 - (side - width(m)) / 2 + side,
    y1: m.y0 - (side - height(m)) / 2 + side,
  };
  const body =
    `<style>.w{fill:${lightPalette.wire}}@media (prefers-color-scheme:dark){.w{fill:${darkPalette.wire}}}</style>` +
    parts.mark.layers
      .map((l) =>
        l.role === 'wire'
          ? `<path class="w" fill-rule="evenodd" d="${l.d}"/>`
          : `<path fill="${lightPalette[l.role]}" fill-rule="evenodd" d="${l.d}"/>`,
      )
      .join('');
  return { svg: svgDocument(box, body), box };
}

/**
 * A square app icon: the mark centred on a solid tile with `padding` (0–0.5 of
 * the side) kept clear, as home-screen and maskable icons require.
 */
export function appIcon(parts, palette, { size, background, padding }) {
  const { box, body } = markOnly(parts, palette);
  const inset = Math.round(size * padding);
  const inner = size - inset * 2;
  const vb = `${r1(box.x0)} ${r1(box.y0)} ${r1(width(box))} ${r1(height(box))}`;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">` +
    `<rect width="${size}" height="${size}" fill="${background}"/>` +
    `<svg x="${inset}" y="${inset}" width="${inner}" height="${inner}" viewBox="${vb}">${body}</svg>` +
    `</svg>`
  );
}

/** Re-render a document at a fixed pixel size for rasterising. */
export function sized(svg, box, targetWidth) {
  const h = Math.round((targetWidth * height(box)) / width(box));
  return svg.replace('<svg ', `<svg width="${targetWidth}" height="${h}" `);
}
