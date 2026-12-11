import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  contrast,
  ensureContrast,
  hexToHsl,
  hexToRgb,
  hslToHex,
  mix,
  rgbToHex,
  withAlpha,
} from '../src/color.mjs';
import { compactPath } from '../src/compose.mjs';
import { contrastReport, deriveTheme } from '../src/tokens.mjs';

const INKS = {
  wordmarkBlue: '#308BBF',
  xGrey: '#767675',
  gold: '#90691C',
  wire: '#515252',
  globeBlue: '#297EBE',
  globeTeal: '#46ADA3',
  globeLight: '#5CCBC2',
};

test('hex and rgb round-trip', () => {
  assert.deepEqual(hexToRgb('#308bbf'), [48, 139, 191]);
  assert.equal(rgbToHex([48, 139, 191]), '#308BBF');
  assert.throws(() => hexToRgb('#abc'), /Not a #RRGGBB/);
});

test('WCAG contrast matches the reference values', () => {
  assert.equal(Math.round(contrast('#000000', '#FFFFFF') * 100) / 100, 21);
  assert.equal(contrast('#777777', '#777777'), 1);
  // #767676 is the well-known lightest grey that passes 4.5:1 on white.
  assert.ok(contrast('#767676', '#FFFFFF') >= 4.5);
});

test('hsl round-trip keeps the colour', () => {
  for (const hex of Object.values(INKS)) {
    const [h, s, l] = hexToHsl(hex);
    const back = hexToRgb(hslToHex(h, s, l));
    hexToRgb(hex).forEach((c, i) => assert.ok(Math.abs(c - back[i]) <= 1, `${hex} channel ${i}`));
  }
});

test('ensureContrast darkens on light and lightens on dark, keeping the hue', () => {
  const onWhite = ensureContrast('#308BBF', '#FFFFFF', 4.5);
  assert.ok(contrast(onWhite, '#FFFFFF') >= 4.5);
  assert.ok(hexToHsl(onWhite)[2] < hexToHsl('#308BBF')[2]);
  assert.ok(Math.abs(hexToHsl(onWhite)[0] - hexToHsl('#308BBF')[0]) < 2);

  const onNavy = ensureContrast('#515252', '#0F2537', 3);
  assert.ok(contrast(onNavy, '#0F2537') >= 3);
  assert.ok(hexToHsl(onNavy)[2] > hexToHsl('#515252')[2]);

  // Already passing: unchanged.
  assert.equal(ensureContrast('#000000', '#FFFFFF', 4.5), '#000000');
});

test('mix and alpha helpers', () => {
  assert.equal(mix('#000000', '#FFFFFF', 0.5), '#808080');
  assert.equal(withAlpha('#308BBF', 0.2), '#308BBF33');
});

test('every derived text pairing passes WCAG AA in both themes', () => {
  const report = contrastReport(deriveTheme(INKS));
  assert.equal(report.length, 12);
  for (const row of report) assert.ok(row.ratio >= 4.5, `${row.mode} ${row.pair}: ${row.ratio}`);
});

test('derived hover and active shades step away from primary in the right direction', () => {
  const { light, dark } = deriveTheme(INKS);
  assert.ok(hexToHsl(light['primary-hover'])[2] < hexToHsl(light.primary)[2]);
  assert.ok(hexToHsl(light['primary-active'])[2] < hexToHsl(light['primary-hover'])[2]);
  assert.ok(hexToHsl(dark['primary-hover'])[2] > hexToHsl(dark.primary)[2]);
});

test('compactPath rounds coordinates and tightens syntax', () => {
  assert.equal(compactPath('M 10.4 20.6 C 1.5 2.49, 3.5 4.51, 5 6 Z'), 'M10 21C2 2,4 5,5 6Z');
});
