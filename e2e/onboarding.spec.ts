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

  // First shrine world pos for chunk (0,0) is (340, -210); map to screen via iso (x, z*0.58).
  const point = await page.evaluate(() => {
    const c = document.querySelector('canvas');
    if (!c) return null;
    const rect = c.getBoundingClientRect();
    const W = c.width || rect.width;
    const H = c.height || rect.height;
    const ix = 340;
    const iy = -210 * 0.58;
    const sx = W / 2 + ix;
    const sy = H / 2 + iy;
    return { x: rect.left + sx * (rect.width / W), y: rect.top + sy * (rect.height / H) };
  });
  expect(point).not.toBeNull();
  if (point) await page.mouse.click(point.x, point.y);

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
