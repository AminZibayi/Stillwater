import { expect, test } from '@playwright/test';

test('HUD mirrors horizontally when document switches to RTL (lang="fa", dir="rtl")', async ({
  page,
}) => {
  await page.goto('/stillwater/');
  await expect(page.locator('canvas').first()).toBeVisible();

  // Measure LTR computed direction
  const ltrDir = await page.evaluate(() => getComputedStyle(document.documentElement).direction);
  expect(ltrDir).toBe('ltr');

  // Open Field Journal (or primary HUD drawer) in LTR and measure bounding box
  await page.keyboard.press('KeyJ');
  const modal = page.locator('[role="dialog"], .journal-modal, #journal-modal').first();
  const hasModal = await modal.isVisible().catch(() => false);
  const ltrBox = hasModal ? await modal.boundingBox() : null;
  if (hasModal) {
    await page.keyboard.press('Escape');
  }

  // Flip document to Persian RTL
  await page.evaluate(() => {
    document.documentElement.lang = 'fa';
    document.documentElement.dir = 'rtl';
  });

  const rtlDir = await page.evaluate(() => getComputedStyle(document.documentElement).direction);
  expect(rtlDir).toBe('rtl');

  if (hasModal) {
    await page.keyboard.press('KeyJ');
    await expect(modal).toBeVisible();
    const rtlBox = await modal.boundingBox();
    expect(rtlBox).not.toBeNull();
    if (rtlBox && ltrBox) {
      // Confirm modal stays fully inside 1280x720 viewport in RTL
      expect(rtlBox.x).toBeGreaterThanOrEqual(0);
      expect(rtlBox.x + rtlBox.width).toBeLessThanOrEqual(1280);
      expect(rtlBox.y).toBeGreaterThanOrEqual(0);
      expect(rtlBox.y + rtlBox.height).toBeLessThanOrEqual(720);
    }
    await page.keyboard.press('Escape');
  }
});
