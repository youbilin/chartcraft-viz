/**
 * Optional pixel-level layout pass (`--browser-check`).
 *
 * The pure-Node gate estimates text width from a conservative glyph table. That
 * table deliberately over-estimates, so a chart can *pass* the estimate and
 * still deserve a real confirmation. This module renders the chart in Chromium
 * and reads `getBoundingClientRect()` for every text node, which is the actual
 * rendered geometry — then reports the two things the estimate cannot know:
 *
 *  1. labels that really overlap once the font is resolved
 *  2. how far the estimate was from reality (the calibration number that tells
 *     you whether the safe margin is generous or nearly exhausted)
 *
 * It is never required for verification: when no browser is available the gate
 * keeps working on the estimate and the pixel report says why it is missing.
 */

import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Box } from '../core/text-metrics.ts';
import { boxesOverlap, overlapArea } from '../core/text-metrics.ts';

export interface PixelTextRect {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PixelCollision {
  a: string;
  b: string;
  areaPx: number;
}

export interface PixelCheckResult {
  /** Whether a real browser measured the document. */
  available: boolean;
  /** Why it is unavailable, when it is. */
  reason?: string;
  /** Every measured text box, in document order. */
  rects: PixelTextRect[];
  /** Real overlaps that the estimate may have missed. */
  collisions: PixelCollision[];
  /** Largest ratio of measured width to estimated width (1.0 = exact). */
  worstWidthRatio: number;
  /** Labels whose measured box leaves the viewBox. */
  overflowing: string[];
  /** Largest absolute difference between measured and estimated width, in px. */
  worstWidthErrorPx: number;
}

export interface PixelCheckOptions {
  /** Estimated boxes from the gate, keyed by their label text. */
  estimate: Map<string, Box>;
  /** The document's viewBox, so overflow is judged against the same canvas. */
  viewBox: [number, number, number, number];
  /** Hard cap, so a hung browser cannot stall a CI job forever. */
  timeoutMs?: number;
}

const SVG_TEXT_SELECTOR = 'svg.cc-chart text, svg text';

/**
 * Measure the document in Chromium. Returns `available: false` with a reason
 * instead of throwing, so the CLI can treat it as an optional refinement.
 */
export async function pixelCheckLayout(
  html: string,
  options: PixelCheckOptions,
): Promise<PixelCheckResult> {
  const empty: PixelCheckResult = {
    available: false,
    rects: [],
    collisions: [],
    worstWidthRatio: 0,
    overflowing: [],
    worstWidthErrorPx: 0,
  };

  let chromium: { launch: (opts?: Record<string, unknown>) => Promise<unknown> } | undefined;
  try {
    const mod = (await import('playwright' as string)) as {
      chromium?: { launch: (opts?: Record<string, unknown>) => Promise<unknown> };
    };
    chromium = mod.chromium;
  } catch {
    return {
      ...empty,
      reason:
        'playwright is not installed. Enable the pixel pass with: npm i -D playwright && npx playwright install chromium',
    };
  }
  if (!chromium) {
    return { ...empty, reason: 'playwright is installed but exposes no chromium launcher.' };
  }

  interface Measured {
    text: string;
    x: number;
    y: number;
    w: number;
    h: number;
    viewBoxW: number;
    viewBoxH: number;
  }

  let browser: {
    newPage: (opts?: Record<string, unknown>) => Promise<PageHandle>;
    close: () => Promise<void>;
  };
  interface PageHandle {
    setContent: (html: string, opts?: Record<string, unknown>) => Promise<void>;
    evaluate: <T>(fn: (selector: string) => T, selector: string) => Promise<T>;
  }

  try {
    browser = (await chromium.launch({ args: ['--no-sandbox'], executablePath: locateChromium() })) as typeof browser;
  } catch (err) {
    return {
      ...empty,
      reason: `chromium could not start (${(err as Error).message.split('\n')[0]}). Install it with: npx playwright install chromium`,
    };
  }

  try {
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 });

    // Network is dead and storage is denied: the document cannot phone home even
    // if a hand-written chart tries to.
    await page.setContent(html, { waitUntil: 'load', timeout: options.timeoutMs ?? 20_000 });

    const measured = await page.evaluate<Measured[]>((selector) => {
      const svg = document.querySelector('svg');
      const viewBox = (svg?.getAttribute('viewBox') ?? '0 0 0 0').split(/[\s,]+/).map(Number);
      const nodes = Array.from(document.querySelectorAll(selector)) as SVGTextElement[];
      return nodes
        .map((node) => {
          const rect = node.getBoundingClientRect();
          const text = (node.textContent ?? '').trim();
          if (!text || rect.width === 0) return null;
          return {
            text,
            x: rect.x,
            y: rect.y,
            w: rect.width,
            h: rect.height,
            viewBoxW: viewBox[2] ?? 0,
            viewBoxH: viewBox[3] ?? 0,
          };
        })
        .filter((item): item is Measured => item !== null);
    }, SVG_TEXT_SELECTOR);

    const viewBoxW = measured[0]?.viewBoxW ?? options.viewBox[2];
    const viewBoxH = measured[0]?.viewBoxH ?? options.viewBox[3];

    // getBoundingClientRect returns *viewport* coordinates, so map into the
    // SVG's own viewBox space: subtract the SVG origin first, then scale.
    const svgBox = await page.evaluate<{ x: number; y: number; w: number }>(() => {
      const svg = document.querySelector('svg');
      if (!svg) return { x: 0, y: 0, w: 0 };
      const rect = svg.getBoundingClientRect();
      return { x: rect.x, y: rect.y, w: rect.width };
    }, 'svg');
    const scale = svgBox.w > 0 && viewBoxW > 0 ? viewBoxW / svgBox.w : 1;

    const rects: PixelTextRect[] = measured.map((item) => ({
      text: item.text,
      x: round((item.x - svgBox.x) * scale),
      y: round((item.y - svgBox.y) * scale),
      w: round(item.w * scale),
      h: round(item.h * scale),
    }));

    // ---------- real collisions ----------
    const collisions: PixelCollision[] = [];
    const boxes: Box[] = rects.map((rect) => ({
      x0: rect.x,
      y0: rect.y,
      x1: rect.x + rect.w,
      y1: rect.y + rect.h,
      label: rect.text,
    }));

    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        if (!boxesOverlap(boxes[i], boxes[j], 0.5)) continue;
        const area = overlapArea(boxes[i], boxes[j]);
        const smallest = Math.min(
          (boxes[i].x1 - boxes[i].x0) * (boxes[i].y1 - boxes[i].y0),
          (boxes[j].x1 - boxes[j].x0) * (boxes[j].y1 - boxes[j].y0),
        ) || 1;
        if (area / smallest < 0.08) continue;
        collisions.push({
          a: boxes[i].label,
          b: boxes[j].label,
          areaPx: round(area),
        });
      }
    }

    // ---------- overflow against the real viewBox ----------
    const overflowing = rects
      .filter(
        (rect) =>
          rect.x < -1 ||
          rect.y < -1 ||
          rect.x + rect.w > viewBoxW + 1 ||
          rect.y + rect.h > viewBoxH + 1,
      )
      .map((rect) => rect.text);

    // ---------- calibration against the estimate ----------
    let worstWidthRatio = 0;
    let worstWidthErrorPx = 0;
    for (const rect of rects) {
      const estimated = options.estimate.get(rect.text);
      if (!estimated) continue;
      const estimatedWidth = estimated.x1 - estimated.x0;
      if (estimatedWidth <= 0) continue;
      worstWidthRatio = Math.max(worstWidthRatio, rect.w / estimatedWidth);
      worstWidthErrorPx = Math.max(worstWidthErrorPx, Math.abs(rect.w - estimatedWidth));
    }

    return {
      available: true,
      rects,
      collisions,
      worstWidthRatio: round(worstWidthRatio),
      overflowing: [...new Set(overflowing)],
      worstWidthErrorPx: round(worstWidthErrorPx),
    };
  } catch (err) {
    return { ...empty, reason: `pixel pass failed: ${(err as Error).message.split('\n')[0]}` };
  } finally {
    await browser.close();
  }
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Find a Chromium the installed Playwright can actually launch.
 *
 * Playwright resolves its own revision first; when only a slightly different
 * revision (or a system Chrome/Edge) is present, this returns that binary
 * instead of failing the pixel pass over a revision number.
 */
function locateChromium(): string | undefined {
  if (process.env.CHARTCRAFT_BROWSER_PATH) return process.env.CHARTCRAFT_BROWSER_PATH;
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE) return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;

  const home = process.env.HOME ?? process.env.USERPROFILE ?? '';
  const candidates: string[] = [];

  const roots = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    home ? join(home, 'AppData', 'Local', 'ms-playwright') : undefined,
    home ? join(home, '.cache', 'ms-playwright') : undefined,
    home ? join(home, 'Library', 'Caches', 'ms-playwright') : undefined,
  ].filter((root): root is string => Boolean(root));

  for (const root of roots) {
    let entries: string[] = [];
    try {
      entries = readdirSync(root);
    } catch {
      continue;
    }
    // Highest revision first, so a newer download wins.
    const chromiumDirs = entries
      .filter((name) => /^chromium-\d+$/.test(name))
      .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]));

    for (const dir of chromiumDirs) {
      candidates.push(
        join(root, dir, 'chrome-win64', 'chrome.exe'),
        join(root, dir, 'chrome-win', 'chrome.exe'),
        join(root, dir, 'chrome-linux', 'chrome'),
        join(root, dir, 'chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'),
      );
    }
  }

  // A system browser is a perfectly good measuring instrument.
  candidates.push(
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  );

  for (const candidate of candidates) {
    try {
      if (existsSync(candidate)) return candidate;
    } catch {
      continue;
    }
  }
  return undefined;
}
