/**
 * What the VorldX Control Hub lockup is made of, measured from
 * brand-source/vorldx-control-hub-logo.jpeg (1600 × 744 px).
 *
 * Each part of the logo is a region of the source image and the inks that
 * appear inside it. Inks are sampled from the image itself (the mean of the
 * pixels near each seed), so the seeds only need to be close: re-running the
 * tool on a cleaner export of the same logo picks up its exact colours.
 *
 * Regions are in source pixels and were measured, not guessed: the wires end
 * at x = 484 and the "C" of ControlHub starts at x = 498, so x = 492 separates
 * the mark from the wordmark with room to spare on both sides.
 */

export const SOURCE = 'brand-source/vorldx-control-hub-logo.jpeg';

/** Source pixels are traced at this multiple for smoother curves. */
export const TRACE_SCALE = 2;

/** @typedef {{ x0: number, y0: number, x1: number, y1: number }} Box */

export const REGIONS = {
  /** Globe held by the X of wires. */
  mark: { x0: 150, y0: 80, x1: 492, y1: 652 },
  /** "Vorld" */
  vorld: { x0: 492, y0: 258, x1: 1146, y1: 466 },
  /** The grey "X" that completes "VorldX" */
  x: { x0: 1146, y0: 258, x1: 1320, y1: 466 },
  /** "ControlHub" */
  controlhub: { x0: 492, y0: 500, x1: 1340, y1: 640 },
};

/**
 * Ink seeds. `region` restricts where each ink is looked for; `mode` says how
 * its pixels are recognised:
 *  - `blend`: flat ink anti-aliased against the white page (text and wires);
 *  - `shade`: one of several shades of the 3-D globe, matched to the nearest.
 */
export const INKS = {
  wordmarkBlue: { seed: '#308ABF', region: 'vorld', mode: 'blend' },
  xGrey: { seed: '#767676', region: 'x', mode: 'blend' },
  gold: { seed: '#90681B', region: 'controlhub', mode: 'blend' },
  wire: { seed: '#525252', region: 'mark', mode: 'blend' },
  globeBlue: { seed: '#277DBE', region: 'mark', mode: 'shade' },
  globeTeal: { seed: '#46AEA5', region: 'mark', mode: 'shade' },
  globeLight: { seed: '#63CCC1', region: 'mark', mode: 'shade' },
};

/** Pixels lighter than this on every channel are the white page. */
export const PAPER_FLOOR = 232;
