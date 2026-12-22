import { expect, test } from '@playwright/test';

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

test('HUD and settings sheet mirror horizontally when switching to RTL (lang="fa", dir="rtl")', async ({
  page,
}) => {
  await page.goto('/stillwater/');
  await expect(page.locator('canvas').first()).toBeVisible();
  await enterPlayingState(page);

  const ltrDir = await page.evaluate(() => getComputedStyle(document.documentElement).direction);
  expect(ltrDir).toBe('ltr');

  const settingsBtn = page.locator('#settingsBtn');
  const settingsDrawer = page.locator('#settingsDrawer');
  await expect(settingsBtn).toBeVisible();

  // Open Settings sheet in LTR and capture its bounding box on the right side
  await settingsBtn.click();
  await expect(settingsDrawer).toBeVisible();
  const ltrBox = await settingsDrawer.boundingBox();
  expect(ltrBox).not.toBeNull();
  if (!ltrBox) throw new Error('Settings drawer has no bounding box in LTR');
  expect(ltrBox.x).toBeGreaterThan(640);
  await page.keyboard.press('Escape');
  await expect(settingsDrawer).toBeHidden();

  // Flip document to Persian RTL
  await page.evaluate(() => {
    document.documentElement.lang = 'fa';
    document.documentElement.dir = 'rtl';
  });

  const rtlDir = await page.evaluate(() => getComputedStyle(document.documentElement).direction);
  expect(rtlDir).toBe('rtl');

  // Re-open Settings sheet in RTL and assert mirrored horizontal placement within 4 px
  await settingsBtn.click();
  await expect(settingsDrawer).toBeVisible();
  const rtlBox = await settingsDrawer.boundingBox();
  expect(rtlBox).not.toBeNull();
  if (!rtlBox) throw new Error('Settings drawer has no bounding box in RTL');
  expect(rtlBox.x).toBeLessThan(640);
  expect(rtlBox.x).toBeGreaterThanOrEqual(0);
  expect(rtlBox.x + rtlBox.width).toBeLessThanOrEqual(1280);
  expect(rtlBox.y).toBeGreaterThanOrEqual(0);
  expect(rtlBox.y + rtlBox.height).toBeLessThanOrEqual(720);

  const ltrCenter = ltrBox.x + ltrBox.width / 2;
  const rtlCenter = rtlBox.x + rtlBox.width / 2;
  expect(Math.abs(ltrCenter + rtlCenter - 1280)).toBeLessThanOrEqual(4);

  await page.keyboard.press('Escape');
  await expect(settingsDrawer).toBeHidden();
});
