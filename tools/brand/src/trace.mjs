/**
 * Vector tracing of one binary mask with potrace (a JavaScript port of Peter
 * Selinger's algorithm): smooth Bézier outlines instead of pixel staircases.
 */
import potrace from 'potrace';
import sharp from 'sharp';

/** Tracing settings tuned on the VorldX lockup at 2× scale. */
export const CRISP = {
  threshold: 128,
  blackOnWhite: true,
  // Specks smaller than this (in traced pixels) are JPEG noise, not drawing.
  turdSize: 24,
  // 1.0 keeps corners on letters crisp while still rounding the curves.
  alphaMax: 1.0,
  optCurve: true,
  optTolerance: 0.25,
};

/**
 * The 3-D globe is posterised into flat shades; its shade boundaries are soft
 * in the source, so fewer, smoother curves lose nothing and halve the file.
 */
export const SOFT = { ...CRISP, turdSize: 70, optTolerance: 0.6 };

/**
 * @param {Uint8Array} mask 1 = ink
 * @param {number} width
 * @param {number} height
 * @param {typeof CRISP} [options]
 * @returns {Promise<string>} SVG path data in the mask's pixel space
 */
export async function traceMask(mask, width, height, options = CRISP) {
  const pixels = Buffer.alloc(width * height);
  for (let i = 0; i < mask.length; i += 1) pixels[i] = mask[i] ? 0 : 255;
  const png = await sharp(pixels, { raw: { width, height, channels: 1 } })
    .png()
    .toBuffer();

  const tracer = new potrace.Potrace(options);
  await new Promise((resolve, reject) =>
    tracer.loadImage(png, (err) => (err ? reject(err) : resolve())),
  );
  const tag = tracer.getPathTag();
  const d = /\sd="([^"]*)"/.exec(tag)?.[1];
  if (!d) throw new Error('potrace returned no path');
  return d;
}
