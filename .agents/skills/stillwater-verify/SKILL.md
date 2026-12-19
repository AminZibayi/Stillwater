---
name: stillwater-verify
description: >-
  Run end-to-end Vite, Biome, Vitest, Build, and Playwright WebGPU visual/runtime
  verification for Stillwater, including late-game save seeding, docking tests,
  screenshot inspection, and daemon cleanup. Use when verifying rendering, shaders,
  Sanctuary Chart accuracy, pier docking, or HUD flows in a browser.
---

# Stillwater Playwright & Build Verification Runbook

Follow these steps to verify Stillwater changes accurately on Windows without false timeouts or leaked daemons.

## 1. Static Checks & Production Build

Run Biome strictly on `src` (never `.` when worktrees or scratch folders exist), then run the unit suite and production build:

```powershell
pnpm exec biome check src; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
pnpm test; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
pnpm run build
```

Keep Node `vitest` tests free of PixiJS `GlowFilter` or Canvas2D DOM calls (`document is not defined`).

## 2. Start Vite Server Cleanly

Launch Vite bound to `127.0.0.1` with `--force` as a background daemon (`IsDaemon: true`) and save the returned `TaskId`:

```powershell
pnpm exec vite --host 127.0.0.1 --port 5175 --force
```

## 3. Playwright Browser Checklist

1. **Navigate & Check Clean Console**
   - Call `browser_navigate` to `http://127.0.0.1:5175/`.
   - Wait briefly (`~1000ms`) after DOM load because `await app.init()` (WebGPU) and `await RAPIER.init()` attach canvas/HUD listeners asynchronously after static HTML loads.
   - Check `browser_console_messages` (`level: "error"`) -> must report **0 errors** (fail immediately on any `No bind group set at group index 1` or `[Invalid CommandBuffer]`).
2. **Verify Run-1 Defaults**
   - Inspect `stillwater_save_v1` in `localStorage` and DOM state (e.g., `#wardrobeLaunchCard.locked`) before seeding late-game progress.
3. **Seed Late-Game Toroidal State (When Testing Full Chart / Quiet Launch)**
   - Populate `stillwater_save_v1` via `browser_evaluate` with all 128 rectangular chunks (`cx` in `-8..7`, `cz` in `-4..3`), valid sanctuary IDs, 3+ completed bottles, `boathouseRestored: true`, `quietLaunchUnlocked: true`, and `activeCraft: 'quiet_launch'`, then reload.
4. **Accurate Click-to-Steer & Docking Coordinates**
   - Never hardcode `1280×720`; read actual `window.innerWidth` and `window.innerHeight`.
   - Disable `#autoDriftBtn` if `.active` before testing stationary docking.
   - Parse current world coordinates from `#coordsText` and convert target `(tx, tz)` using `ISO_SQUASH = 0.58`:
     - `screenX = window.innerWidth / 2 + (tx - curX)`
     - `screenY = window.innerHeight / 2 + (tz - curZ) * 0.58`
   - In `page.waitForFunction(fn, arg, options)`, pass `null` as the second argument before `{ timeout: ... }`.
5. **Visual Inspection**
   - Call `browser_take_screenshot` with `scale: "css"` and **omit `filename`** so screenshots save safely to the offloaded output directory.
   - Inspect every captured PNG with `read_file` to verify Sanctuary Chart coverage, palette harmony, prop layering, wake/bubbles, and open drawers.

## 4. Mandatory Cleanup

Always clean up before finishing:
1. Run `localStorage.removeItem('stillwater_save_v1')` via `browser_evaluate`.
2. Call `browser_close`.
3. Kill the Vite daemon via `manage_task(Action: "kill", TaskId: "<vite-task-id>")`.
