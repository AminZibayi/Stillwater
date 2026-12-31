import { expect, test } from '@playwright/test';

const SAVE_STORAGE_KEY = 'stillwater_save_v1';

const SEEDED_SAVE = JSON.stringify({
  version: 1,
  litSanctuaries: [],
  discoveredBiomes: ['lantern_cove'],
  discoveredChunks: ['0,0'],
  completedRituals: [],
  bottlesFound: ['bottle_01_flute'],
  bottlesCompleted: [],
  activeBottleId: 'bottle_01_flute',
  journalStamps: [],
  journalSightings: [],
  unlockedCostumes: ['classic_rower'],
  equippedCostume: 'classic_rower',
  unlockedBoatSkins: ['terracotta_skiff'],
  equippedBoatSkin: 'terracotta_skiff',
  boathouseRestored: false,
  quietLaunchUnlocked: false,
  activeCraft: 'skiff',
  unlockedChimes: ['default_bell'],
  equippedChime: 'default_bell',
  tools: {
    waterBell: true,
    wishLanterns: true,
    journalCompass: true,
    compass: true,
    fixedSundials: false,
    fixedWeatherVanes: false,
    portableClock: false,
    portableWeatherGlass: false,
  },
  unlockedJournalTabs: { notes: true, postcards: true, arts: false, chart: true },
  onboardingReleased: false,
  carriedWishLanterns: 1,
  awakenedWaters: [],
  bloomedLotusAltars: [],
  currentTime: 'dusk',
  currentWeather: 'still',
  stats: { totalDistanceM: 0, totalStillnessSec: 0, wishLanternsReleased: 1 },
});

async function enterPlayingState(page: import('@playwright/test').Page): Promise<void> {
  await expect
    .poll(
      async () => {
        const state = await page.evaluate(
          () => document.documentElement.dataset.stillwaterState ?? '',
        );
        if (state === 'playing') return state;
        const startBtn = page
          .locator('button[data-start], #start-btn, .start-btn, .title-overlay button')
          .first();
        if (await startBtn.isVisible().catch(() => false)) {
          await startBtn.click().catch(() => {});
        } else {
          await page.mouse.click(640, 360).catch(() => {});
        }
        return page.evaluate(() => document.documentElement.dataset.stillwaterState ?? '');
      },
      { timeout: 30_000, intervals: [500, 1000, 1500] },
    )
    .toBe('playing');
}

async function readSavedLitSanctuaries(page: import('@playwright/test').Page): Promise<unknown[]> {
  await expect
    .poll(
      async () => {
        const raw = await page.evaluate(
          (key) => window.localStorage.getItem(key),
          SAVE_STORAGE_KEY,
        );
        if (raw === null) throw new Error('save not persisted yet');
        return JSON.parse(raw).litSanctuaries;
      },
      { timeout: 8_000, intervals: [500] },
    )
    .toEqual([]);
}

/** Isometric Z squash and Lantern Cove's first Stone Shrine world position (chunk 0,0). */
const ISO_SQUASH = 0.58;
const FIRST_SHRINE = { x: 340, z: -210 };

/**
 * Parses the HUD coords readout (`"{m}m {N|S} · {m}m {E|W}"`) back into world coordinates.
 * The readout rounds to the nearest 10 world units, so this is accurate to ~±5 units.
 */
function parseBoatCoords(text: string): { x: number; z: number } | null {
  const matches = Array.from(text.matchAll(/(\d+)\s*m\s*([NSEW])/g));
  if (matches.length < 2) return null;
  let x = 0;
  let z = 0;
  for (const match of matches) {
    const meters = Number(match[1]);
    switch (match[2]) {
      case 'N':
        z = -meters * 10;
        break;
      case 'S':
        z = meters * 10;
        break;
      case 'E':
        x = meters * 10;
        break;
      case 'W':
        x = -meters * 10;
        break;
    }
  }
  return { x, z };
}

/**
 * Stops auto-drift, then waits until the boat's coords readout stops changing (the hull has
 * settled and the follow camera has caught up), returning the settled world position.
 */
async function readSettledBoatCoords(
  page: import('@playwright/test').Page,
): Promise<{ x: number; z: number }> {
  const autoDriftBtn = page.locator('#autoDriftBtn');
  if (await autoDriftBtn.isVisible()) {
    await autoDriftBtn.click();
  }
  let last = '';
  let stableReads = 0;
  let result: { x: number; z: number } | null = null;
  const deadline = Date.now() + 8_000;
  while (Date.now() < deadline) {
    const text = ((await page.locator('#coordsText').textContent()) ?? '').trim();
    const parsed = parseBoatCoords(text);
    if (parsed && text !== '' && text === last) {
      stableReads += 1;
      result = parsed;
      if (stableReads >= 3) return result;
    } else {
      stableReads = 0;
      last = text;
      if (parsed) result = parsed;
    }
    await page.waitForTimeout(250);
  }
  if (!result) throw new Error('boat coordinates never stabilized');
  // Give the smooth-follow camera a final moment to latch onto the settled hull.
  await page.waitForTimeout(500);
  return result;
}

/**
 * Projects a world point to client (CSS-pixel) coordinates using the settled boat position as
 * the camera proxy. `autoDensity: true` makes `app.screen` equal the canvas CSS rect, and the
 * default zoom is 1, so the inverse of `CameraSystem.screenToWorld` reduces to this mapping.
 */
async function projectWorldToScreen(
  page: import('@playwright/test').Page,
  world: { x: number; z: number },
  boat: { x: number; z: number },
): Promise<{ x: number; y: number } | null> {
  return page.evaluate(
    ({ wx, wz, bx, bz, squash }) => {
      const canvas = document.querySelector('canvas');
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const zoom = 1;
      const sx = (wx - bx) * zoom + rect.width / 2;
      const sy = (wz - bz) * squash * zoom + rect.height / 2;
      return { x: rect.left + sx, y: rect.top + sy };
    },
    { wx: world.x, wz: world.z, bx: boat.x, bz: boat.z, squash: ISO_SQUASH },
  );
}

test('fresh run HUD minimalism: tool buttons hidden and Help lists only unlocked controls', async ({
  page,
}) => {
  await page.goto('/stillwater/');
  await expect(page.locator('canvas').first()).toBeVisible();
  await enterPlayingState(page);

  for (const id of ['btnChime', 'btnWishLantern', 'journalBtn', 'compassWrap']) {
    const hidden = await page.evaluate(
      (sel) => document.getElementById(sel)?.classList.contains('hidden'),
      id,
    );
    expect(hidden, `#${id} should be hidden on a fresh run`).toBe(true);
  }

  await page.locator('#helpBtn').click();
  const rows = await page.locator('#guideList li').count();
  expect(rows).toBe(7);
  await page.keyboard.press('Escape');
});

test('shrine click regression: clicking Lantern Cove first unlit shrine does not increment litSanctuaries', async ({
  page,
}) => {
  await page.goto('/stillwater/');
  await expect(page.locator('canvas').first()).toBeVisible();
  await enterPlayingState(page);

  await expect(page.locator('#landmarkCount')).toHaveText('0 lit');

  // Stop the boat and let the follow camera settle so the projection below is stable, then
  // read the live hull position from the coords readout to compensate for any drift.
  const boat = await readSettledBoatCoords(page);
  const point = await projectWorldToScreen(page, FIRST_SHRINE, boat);
  expect(point, 'shrine should project to an on-screen point').not.toBeNull();
  if (!point) return;
  const canvasBox = await page.locator('canvas').first().boundingBox();
  expect(canvasBox).not.toBeNull();
  if (canvasBox) {
    expect(point.x).toBeGreaterThanOrEqual(canvasBox.x);
    expect(point.x).toBeLessThanOrEqual(canvasBox.x + canvasBox.width);
    expect(point.y).toBeGreaterThanOrEqual(canvasBox.y);
    expect(point.y).toBeLessThanOrEqual(canvasBox.y + canvasBox.height);
  }

  // Clicking the unlit first shrine must route through the non-lighting inspection path.
  await page.mouse.click(point.x, point.y);

  await expect(page.locator('#landmarkCount')).toHaveText('0 lit');
  await readSavedLitSanctuaries(page);
});

test('compass popover purity: only coordinates and speed are shown', async ({ page }) => {
  await page.addInitScript((save) => {
    window.localStorage.setItem('stillwater_save_v1', save);
  }, SEEDED_SAVE);
  await page.goto('/stillwater/');
  await expect(page.locator('canvas').first()).toBeVisible();
  await enterPlayingState(page);

  await expect(page.locator('#compassWrap')).not.toHaveClass(/hidden/);
  await page.locator('#compassBtn').click();
  await expect(page.locator('#compassWrap')).toHaveClass(/show-details/);

  const details = await page.evaluate(() => {
    const el = document.getElementById('compassDetails');
    if (!el) return null;
    return {
      ids: Array.from(el.children).map((c) => (c as HTMLElement).id),
      text: el.textContent ?? '',
    };
  });
  expect(details).not.toBeNull();
  expect(details?.ids).toEqual(['coordsText', 'speedText']);
  expect(details?.text ?? '').not.toMatch(/flute|Lantern Cove/);
});

test('RTL & touch parity: logical callout properties and coarse-pointer glyph swap', async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  await page.goto('/stillwater/');
  await expect(page.locator('canvas').first()).toBeVisible();
  await enterPlayingState(page);

  const coarse = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  expect(coarse).toBe(true);

  const cssText = await page.evaluate(async () => {
    const hrefs: string[] = [];
    for (const el of Array.from(
      document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'),
    )) {
      hrefs.push(el.href);
    }
    for (const el of Array.from(document.querySelectorAll<HTMLStyleElement>('style'))) {
      hrefs.push(el.textContent ?? '');
    }
    let text = '';
    for (const href of hrefs) {
      if (!href) continue;
      try {
        const res = await fetch(href);
        if (res.ok) text += `${await res.text()}\n`;
      } catch {
        // Ignore unfetchable stylesheets.
      }
    }
    return text;
  });
  expect(cssText).toContain('inset-block-end');
  expect(cssText).toContain('inset-inline-start');
  expect(cssText).toContain('inset-inline-end');

  const probe = await page.evaluate(() => {
    const key = document.createElement('span');
    key.className = 'tool-callout-key';
    const glyph = document.createElement('span');
    glyph.className = 'tool-callout-glyph';
    document.body.appendChild(key);
    document.body.appendChild(glyph);
    return {
      keyDisplay: getComputedStyle(key).display,
      glyphDisplay: getComputedStyle(glyph).display,
    };
  });
  expect(probe.keyDisplay).toBe('none');
  expect(probe.glyphDisplay).toBe('inline-flex');
  await context.close();
});
