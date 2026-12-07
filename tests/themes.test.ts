import test from 'node:test';
import assert from 'node:assert/strict';
import { THEMES, auditTheme, getTheme, renderTokenCss } from '../src/core/themes.ts';
import { paletteMinDeltaE, synthesizeSeries } from '../src/core/palette.ts';
import { parseColor, contrastRatio } from '../src/core/color.ts';

test('all four publication themes pass their own audit', () => {
  assert.equal(THEMES.length, 4);
  for (const theme of THEMES) {
    const audit = auditTheme(theme);
    assert.equal(
      audit.passed,
      true,
      `${theme.id}: ${audit.issues.map((issue) => issue.message).join(' | ')}`,
    );
    assert.ok(
      audit.seriesMinDeltaE >= 12,
      `${theme.id} min CVD ΔE was ${audit.seriesMinDeltaE.toFixed(1)}`,
    );
  }
});

test('theme tokens cover every role a template references', () => {
  for (const theme of THEMES) {
    const css = renderTokenCss(theme);
    for (const token of ['--cc-paper', '--cc-ink', '--cc-muted', '--cc-accent', '--cc-grid', '--cc-surface']) {
      assert.ok(css.includes(token), `${theme.id} missing ${token}`);
    }
    for (let i = 1; i <= 6; i += 1) {
      assert.ok(css.includes(`--cc-series-${i}`), `${theme.id} missing --cc-series-${i}`);
    }
  }
});

test('theme aliases resolve for the CLI', () => {
  assert.equal(getTheme('ft').id, 'financial-times');
  assert.equal(getTheme('eco').id, 'economist');
  assert.equal(getTheme('dark').id, 'noir');
  assert.throws(() => getTheme('does-not-exist'), /Unknown theme/);
});

test('an inverted theme is rejected by the audit', () => {
  const broken = {
    ...THEMES[0],
    colors: { ...THEMES[0].colors, ink: '#F0EEE8', muted: '#EFEDE7' },
  };
  const audit = auditTheme(broken);
  assert.equal(audit.passed, false);
  assert.ok(audit.issues.some((issue) => issue.code === 'THEME_CONTRAST_FAIL'));
});

test('synthesized palettes clear the CVD floor for arbitrary brand accents', () => {
  const accents = ['#C41E22', '#0D7680', '#326891', '#7C3AED', '#059669', '#DB2777'];
  for (const accent of accents) {
    const palette = synthesizeSeries({ paper: '#FFFFFF', accent, count: 5, minDeltaE: 11 });
    assert.equal(palette.length, 5);
    assert.equal(palette[0], accent.toUpperCase());
    const min = paletteMinDeltaE(palette);
    assert.ok(min >= 10, `${accent} produced min ΔE ${min.toFixed(1)}`);
    for (const hex of palette) {
      const ratio = contrastRatio(parseColor(hex)!, parseColor('#FFFFFF')!);
      assert.ok(ratio >= 3, `${hex} only reached ${ratio.toFixed(2)}:1 on white`);
    }
  }
});
