import { expect, test } from '@playwright/test';

test('boots under /stillwater/, starts playing, and rows without errors', async ({ page }) => {
  const failedRequests: string[] = [];
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];

  page.on('response', (res) => {
    if (res.status() >= 400) {
      failedRequests.push(`${res.status()} ${res.url()}`);
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(msg.text());
    }
  });

  await page.goto('/stillwater/');

  const canvas = page.locator('canvas').first();
  await expect(canvas).toBeVisible();

  // Poll-click the start button / title overlay until the game enters playing state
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

  // Row forward and steer for 10 seconds to exercise physics, chunk streaming, and VFX
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(4_000);
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(3_000);
  await page.keyboard.up('KeyD');
  await page.waitForTimeout(3_000);
  await page.keyboard.up('KeyW');

  const pathname = await page.evaluate(() => window.location.pathname);
  expect(pathname.startsWith('/stillwater/')).toBe(true);

  const canvasBox = await canvas.boundingBox();
  expect(canvasBox).not.toBeNull();
  if (!canvasBox) throw new Error('Canvas has no bounding box');
  expect(canvasBox.width).toBeGreaterThan(0);
  expect(canvasBox.height).toBeGreaterThan(0);

  // Open and close the Settings drawer to verify HUD interactivity
  await page.locator('#settingsBtn').click();
  await expect(page.locator('#settingsDrawer')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#settingsDrawer')).toBeHidden();

  expect(failedRequests, `HTTP >= 400 responses: ${failedRequests.join(', ')}`).toEqual([]);
  expect(pageErrors, `Uncaught page errors: ${pageErrors.join(', ')}`).toEqual([]);
  expect(consoleErrors, `Console errors: ${consoleErrors.join(', ')}`).toEqual([]);
});
