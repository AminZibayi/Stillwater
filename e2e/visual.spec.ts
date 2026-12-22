import { expect, test } from '@playwright/test';

// Manual visual baseline oracle. Excluded from default `pnpm e2e` runs.
// Run explicitly with: PW_VISUAL=1 pnpm exec playwright test e2e/visual.spec.ts
// Update baselines with: PW_VISUAL=1 pnpm exec playwright test e2e/visual.spec.ts --update-snapshots
test('title screen visual baseline', async ({ page }) => {
  await page.goto('/stillwater/?fixedStep=1');
  await expect(page.locator('canvas').first()).toBeVisible();
  await page.waitForTimeout(1500);
  // Freeze the Pixi ticker so the animated water canvas becomes a stable screenshot.
  await page.evaluate(() => {
    window.requestAnimationFrame = () => 0;
  });
  await page.waitForTimeout(150);
  await expect(page).toHaveScreenshot('title-screen.png', {
    maxDiffPixelRatio: 0.08,
    timeout: 30_000,
  });
});
