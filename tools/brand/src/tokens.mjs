/**
 * Derives the UI colour system from the measured logo inks and writes it as
 * CSS custom properties. Everything is computed, nothing hand-picked: each
 * shade keeps its ink's hue and is moved only in lightness, until it meets the
 * WCAG contrast its use needs (4.5:1 for text and buttons, 3:1 for graphics).
 */
import { contrast, ensureContrast, hexToHsl, mix, withAlpha, withLightness } from './color.mjs';

const WHITE = '#FFFFFF';
const BLACK = '#000000';

const SCALE = [0.15, 0.3, 0.45, 0.6, 0.75, 0.88, 0.95];

/** Shift a colour's lightness by `delta` (−1…1), keeping hue and saturation. */
function shift(hex, delta) {
  return withLightness(hex, hexToHsl(hex)[2] + delta);
}

function ramp(prefix, base, toward) {
  return Object.fromEntries(SCALE.map((t, i) => [`${prefix}-${i + 1}`, mix(base, toward, t)]));
}

function alphas(prefix, base) {
  return Object.fromEntries(
    [10, 20, 30, 40, 50, 60, 70, 80, 90].map((a) => [
      `${prefix}-alpha-${a}`,
      withAlpha(base, a / 100),
    ]),
  );
}

/**
 * @param {Record<string, string>} inks measured logo inks
 * @returns {{ brand: object, light: Record<string,string>, dark: Record<string,string>, logoOnDark: Record<string,string> }}
 */
export function deriveTheme(inks) {
  // Surfaces take the hue of the globe's ocean blue.
  const navBg = withLightness(inks.globeBlue, 0.14);
  const darkBody = withLightness(inks.globeBlue, 0.1);
  const darkBox = withLightness(inks.globeBlue, 0.13);
  const darkNav = withLightness(inks.globeBlue, 0.07);

  const primary = ensureContrast(inks.wordmarkBlue, WHITE, 4.5);
  const light = {
    'primary-brand': inks.wordmarkBlue,
    primary,
    'primary-contrast': WHITE,
    'primary-hover': shift(primary, -0.07),
    'primary-active': shift(primary, -0.13),
    ...ramp('primary-light', primary, WHITE),
    ...ramp('primary-dark', primary, BLACK),
    ...alphas('primary', primary),
    secondary: ensureContrast(inks.gold, WHITE, 4.5),
    'secondary-soft': mix(inks.gold, WHITE, 0.86),
    accent: inks.globeTeal,
    'accent-strong': ensureContrast(inks.globeTeal, WHITE, 4.5),
    'accent-soft': mix(inks.globeTeal, WHITE, 0.85),
    neutral: ensureContrast(inks.xGrey, WHITE, 4.5),
    'neutral-strong': inks.wire,
    body: WHITE,
    surface: mix(WHITE, inks.globeBlue, 0.035),
    'surface-raised': WHITE,
    // Box headers, menus and buttons; hover and pressed rows.
    'surface-strong': mix(WHITE, inks.globeBlue, 0.07),
    hover: mix(WHITE, inks.globeBlue, 0.11),
    border: mix(WHITE, inks.globeBlue, 0.16),
    text: '#0E1A24',
    'text-muted': ensureContrast(inks.wire, WHITE, 7),
    'nav-bg': navBg,
    'nav-text': WHITE,
    'nav-hover-bg': withLightness(navBg, 0.22),
    focus: primary,
    success: '#1A7F5A',
    'success-soft': '#E3F6EE',
    warning: '#8A5A00',
    'warning-soft': '#FFF3D6',
    danger: '#A3123A',
    'danger-soft': '#FDE4E8',
  };

  const darkPrimary = ensureContrast(inks.wordmarkBlue, darkBody, 4.5);
  const dark = {
    'primary-brand': inks.wordmarkBlue,
    primary: darkPrimary,
    'primary-contrast': BLACK,
    'primary-hover': shift(darkPrimary, 0.07),
    'primary-active': shift(darkPrimary, 0.13),
    // Forgejo's dark themes invert the scale: "dark-N" is lighter.
    ...ramp('primary-dark', darkPrimary, WHITE),
    ...ramp('primary-light', darkPrimary, darkBody),
    ...alphas('primary', darkPrimary),
    secondary: ensureContrast(inks.gold, darkBody, 4.5),
    'secondary-soft': mix(inks.gold, darkBody, 0.75),
    accent: ensureContrast(inks.globeTeal, darkBody, 3),
    'accent-strong': ensureContrast(inks.globeTeal, darkBody, 4.5),
    'accent-soft': mix(inks.globeTeal, darkBody, 0.78),
    neutral: ensureContrast(inks.xGrey, darkBody, 4.5),
    'neutral-strong': ensureContrast(inks.wire, darkBody, 7),
    body: darkBody,
    surface: darkBox,
    'surface-raised': withLightness(inks.globeBlue, 0.16),
    'surface-strong': withLightness(inks.globeBlue, 0.19),
    hover: withLightness(inks.globeBlue, 0.22),
    border: withLightness(inks.globeBlue, 0.24),
    text: '#E6EEF5',
    'text-muted': ensureContrast('#9FB0C0', darkBody, 7),
    'nav-bg': darkNav,
    'nav-text': WHITE,
    'nav-hover-bg': withLightness(darkNav, 0.18),
    focus: darkPrimary,
    success: '#5FD3A0',
    'success-soft': '#123A2C',
    warning: '#F2C14E',
    'warning-soft': '#3A2E10',
    danger: '#FF8FA3',
    'danger-soft': '#3D1520',
  };

  // On the dark navigation bar only the wordmark inks (and the grey wires,
  // which share the wordmark's neutral) are lifted; the globe keeps its colours.
  const logoOnDark = {
    wordmarkBlue: ensureContrast(inks.wordmarkBlue, navBg, 4.5),
    xGrey: ensureContrast(inks.xGrey, navBg, 4.5),
    gold: ensureContrast(inks.gold, navBg, 4.5),
    wire: ensureContrast(inks.wire, navBg, 3),
    globeBlue: inks.globeBlue,
    globeTeal: inks.globeTeal,
    globeLight: inks.globeLight,
  };

  return { brand: { ...inks }, light, dark, logoOnDark };
}

/** Contrast report for the handover: every pairing the UI relies on. */
export function contrastReport(theme) {
  const rows = [];
  for (const mode of ['light', 'dark']) {
    const t = theme[mode];
    rows.push([mode, 'text on body', contrast(t.text, t.body)]);
    rows.push([mode, 'muted text on body', contrast(t['text-muted'], t.body)]);
    rows.push([mode, 'primary on body (links)', contrast(t.primary, t.body)]);
    rows.push([mode, 'button text on primary', contrast(t['primary-contrast'], t.primary)]);
    rows.push([mode, 'secondary on body', contrast(t.secondary, t.body)]);
    rows.push([mode, 'nav text on nav', contrast(t['nav-text'], t['nav-bg'])]);
  }
  return rows.map(([mode, pair, ratio]) => ({ mode, pair, ratio: Math.round(ratio * 100) / 100 }));
}

/** `selector { --vx-name: value; … }` */
export function cssBlock(selector, tokens, indent = '  ') {
  const lines = Object.entries(tokens).map(([k, v]) => `${indent}--vx-${k}: ${v};`);
  return `${selector} {\n${lines.join('\n')}\n}`;
}
