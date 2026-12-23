import { expect, test } from '@playwright/test';

// The dev panel is dynamically mounted only when DEV is true or VITE_DEV_PANEL=1.
test.use({ baseURL: 'http://127.0.0.1:5173/' });

test.describe('Developer Control Panel', () => {
  test('toggles, teleports safely, switches time/weather, pauses/steps, overlays, and restores rowing', async ({
    page,
  }, testInfo) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      errors.push(err.message);
    });

    const readTelemetry = () =>
      page.evaluate(() => {
        const win = window as unknown as {
          __stillwater?: { dev?: { getTelemetry: () => Record<string, unknown> } };
        };
        return win.__stillwater?.dev?.getTelemetry() ?? null;
      });

    const readSimElapsed = () =>
      page.evaluate(() => {
        const win = window as unknown as {
          __stillwater?: { getSimElapsed?: () => number };
        };
        return Number(win.__stillwater?.getSimElapsed?.() ?? 0);
      });

    await page.goto('/?dev=1');
    const panel = page.locator('[data-dev-panel]');
    await expect(panel).toBeVisible();
    await expect(panel.locator('.dev-panel-drawer')).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(() => {
          const win = window as unknown as { __stillwater?: { dev?: unknown } };
          return Boolean(win.__stillwater?.dev);
        }),
      )
      .toBe(true);

    // Enter the pond through the splash curtain so the frame pipeline runs.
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
            await page.mouse.click(420, 360).catch(() => {});
          }
          return page.evaluate(() => document.documentElement.dataset.stillwaterState ?? '');
        },
        { timeout: 30_000, intervals: [500, 1000, 1500] },
      )
      .toBe('playing');

    // World tab: switch Time -> Dawn & Weather -> Rain and verify HUD sync.
    await panel.getByRole('button', { name: 'dawn' }).click();
    await expect(panel.getByRole('button', { name: 'dawn' })).toHaveClass(/is-active/);
    await expect.poll(async () => (await readTelemetry())?.timeOfDay).toBe('dawn');
    await expect(page.locator('#inkClockCaption')).toContainText(/dawn/i);

    await panel.getByRole('button', { name: 'rain' }).click();
    await expect(panel.getByRole('button', { name: 'rain' })).toHaveClass(/is-active/);
    await expect.poll(async () => (await readTelemetry())?.weather).toBe('rain');
    await expect(page.locator('#weatherGlassCaption')).toContainText(/rain/i);

    // Teleport tab: filter to Lotus Basin and jump.
    await panel.getByRole('button', { name: 'Teleport' }).click();
    await panel.getByPlaceholder('Filter biomes, piers, bottles...').fill('Lotus');
    const lotusItem = panel.locator('.dev-list-item').first();
    await expect(lotusItem).toContainText(/Lotus Basin/i);
    await lotusItem.click();
    await expect.poll(async () => (await readTelemetry())?.activeBiomeId).toBe('lotus_basin');
    const afterTeleport = await readTelemetry();
    expect(typeof afterTeleport?.boatX).toBe('number');
    expect(typeof afterTeleport?.boatZ).toBe('number');
    expect(Number.isFinite(Number(afterTeleport?.boatX))).toBe(true);
    expect(Number.isFinite(Number(afterTeleport?.boatZ))).toBe(true);
    await expect(page.locator('#biomeLabel')).toContainText(/lotus/i);

    // Debug tab: Pause freezes the simulation; Step +1f advances it by exactly 1/60s.
    await panel.getByRole('button', { name: 'Debug' }).click();
    await panel.getByRole('button', { name: 'Pause' }).click();
    await expect.poll(async () => (await readTelemetry())?.paused).toBe(true);
    await expect(panel.getByRole('button', { name: 'Resume' })).toBeVisible();
    const elapsedBefore = await readSimElapsed();
    await page.waitForTimeout(250);
    expect(Math.abs((await readSimElapsed()) - elapsedBefore)).toBeLessThan(0.001);
    await panel.getByRole('button', { name: 'Step +1f' }).click();
    await expect
      .poll(async () => {
        const delta = (await readSimElapsed()) - elapsedBefore;
        return Math.abs(delta - 1 / 60) < 0.004;
      })
      .toBe(true);

    // Overlays render in world space without shader/renderer validation errors.
    await panel.getByLabel('chunkGrid').check();
    await panel.getByLabel('colliders').check();
    await expect(panel.getByLabel('chunkGrid')).toBeChecked();
    await expect(panel.getByLabel('colliders')).toBeChecked();
    await panel.getByRole('button', { name: 'Resume' }).click();
    await expect.poll(async () => (await readTelemetry())?.paused).toBe(false);
    await page.waitForTimeout(450);
    await page.screenshot({ path: testInfo.outputPath('dev-overlays.png') });

    // Turn the heavy overlays back off so the software renderer recovers full frame rate
    // for the rowing check below (also verifies the toggles clear state).
    await panel.getByLabel('chunkGrid').uncheck();
    await panel.getByLabel('colliders').uncheck();
    await expect(panel.getByLabel('chunkGrid')).not.toBeChecked();
    await expect(panel.getByLabel('colliders')).not.toBeChecked();

    // Collapse via Backquote and confirm normal keyboard rowing is restored.
    await page.keyboard.press('Backquote');
    await expect(panel.locator('.dev-panel-drawer')).toBeHidden();
    await expect(panel.locator('.dev-panel-pill')).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.closest('[data-dev-panel]') === null))
      .toBe(true);

    // Keyboard input must reach the game again: the held W key registers in InputState.
    const beforeRowing = await readTelemetry();
    await page.keyboard.down('KeyW');
    await expect
      .poll(() =>
        page.evaluate(() => {
          const win = window as unknown as {
            __stillwater?: { inputState?: { pressedKeys?: Set<string> } };
          };
          return win.__stillwater?.inputState?.pressedKeys?.has('KeyW') ?? false;
        }),
      )
      .toBe(true);
    // Software rendering with overlays can run at a few FPS, so hold and poll generously.
    await page.waitForTimeout(2500);
    await page.keyboard.up('KeyW');
    await expect
      .poll(
        async () => {
          const now = await readTelemetry();
          if (!now || !beforeRowing) return 0;
          const dx = Number(now.boatX) - Number(beforeRowing.boatX);
          const dz = Number(now.boatZ) - Number(beforeRowing.boatZ);
          return Math.hypot(dx, dz);
        },
        { timeout: 12_000 },
      )
      .toBeGreaterThan(4);

    expect(errors, `Console/page errors: ${errors.join(' | ')}`).toEqual([]);
  });
});
