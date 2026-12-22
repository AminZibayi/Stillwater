import { expect, test } from '@playwright/test';

// Manual visual baseline oracle. Excluded from default `pnpm e2e` runs.
// Run explicitly with: PW_VISUAL=1 pnpm exec playwright test e2e/visual.spec.ts
// Update baselines with: PW_VISUAL=1 pnpm exec playwright test e2e/visual.spec.ts --update-snapshots
test('title screen visual baseline', async ({ page }) => {
  await page.goto('/stillwater/?fixedStep=1');
  await expect(page.locator('canvas').first()).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page).toHaveScreenshot('title-screen.png', {
    maxDiffPixelRatio: 0.08,
  });
});
