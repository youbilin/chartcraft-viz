import test from 'node:test';
import assert from 'node:assert/strict';
import {
  contrastRatio,
  deltaE2000,
  parseColor,
  relativeLuminance,
  simulateCvd,
  toHex,
} from '../src/core/color.ts';

test('parseColor handles hex, short hex and rgb()', () => {
  assert.deepEqual(parseColor('#fff'), { r: 255, g: 255, b: 255 });
  assert.deepEqual(parseColor('#C41E22'), { r: 196, g: 30, b: 34 });
  assert.deepEqual(parseColor('rgb(10, 20, 30)'), { r: 10, g: 20, b: 30 });
  assert.deepEqual(parseColor('rgba(10,20,30,1)'), { r: 10, g: 20, b: 30 });
  assert.equal(parseColor('not-a-color'), null);
});

test('toHex round-trips a parsed colour', () => {
  assert.equal(toHex(parseColor('#c41e22')!), '#C41E22');
});

test('WCAG luminance and contrast match the published reference values', () => {
  assert.equal(relativeLuminance({ r: 255, g: 255, b: 255 }).toFixed(4), '1.0000');
  assert.equal(relativeLuminance({ r: 0, g: 0, b: 0 }).toFixed(4), '0.0000');
  // #767676 on white is the canonical 4.54:1 AA boundary colour.
  const ratio = contrastRatio(parseColor('#767676')!, parseColor('#FFFFFF')!);
  assert.ok(Math.abs(ratio - 4.54) < 0.02, `expected ~4.54, got ${ratio}`);
  // Black on white is exactly 21:1.
  assert.equal(contrastRatio({ r: 0, g: 0, b: 0 }, { r: 255, g: 255, b: 255 }).toFixed(0), '21');
});

test('CIEDE2000 is zero for identical colours and grows with distance', () => {
  const a = parseColor('#326891')!;
  assert.equal(deltaE2000(a, a).toFixed(6), '0.000000');

  const near = deltaE2000(a, parseColor('#346A93')!);
  const far = deltaE2000(a, parseColor('#C41E22')!);
  assert.ok(near < far, `near ${near} should be < far ${far}`);
  // Sharma et al. reference pair: ΔE00(#FF0000, #00FF00) ≈ 86.6
  const ref = deltaE2000(parseColor('#FF0000')!, parseColor('#00FF00')!);
  assert.ok(Math.abs(ref - 86.6) < 1.5, `expected ~86.6, got ${ref}`);
});

test('CVD simulation preserves hue-distinct pairs better than colliding ones', () => {
  const red = parseColor('#C41E22')!;
  const green = parseColor('#2E7D6B')!;
  const blue = parseColor('#1C4E80')!;

  const redGreen = deltaE2000(simulateCvd(red, 'deuteranopia'), simulateCvd(green, 'deuteranopia'));
  const redBlue = deltaE2000(simulateCvd(red, 'deuteranopia'), simulateCvd(blue, 'deuteranopia'));

  assert.ok(redBlue > redGreen, 'red/blue must stay more distinct than red/green under deuteranopia');
});

test('achromatopsia collapses everything to luminance', () => {
  const grey = simulateCvd(parseColor('#C41E22')!, 'achromatopsia');
  assert.ok(Math.abs(grey.r - grey.g) < 1 && Math.abs(grey.g - grey.b) < 1);
});
