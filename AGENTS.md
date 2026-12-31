# Stillwater (PixiJS v8) — Workspace Rules

## Tooling & Windows Environment
- Use `pnpm` instead of `npm` for all package operations and scripts.
- This project requires pnpm 12 (`devEngines.packageManager` in `package.json`; the resolved version is pinned in `pnpm-lock.yaml`). pnpm 10/11 cannot read the two-document lockfile.
- With pnpm in PowerShell, pass flags directly or via `pnpm exec <bin> <flags>` rather than after `--` (which pnpm can forward literally).
- Keep Vite bound to `127.0.0.1` (`server.host: '127.0.0.1'`) so Chromium/Brave on Windows do not hit IPv6-only `::1` `ERR_CONNECTION_REFUSED`.
- If a command outside the sandbox fails TLS verification to npmjs or GitHub because of host-injected `npm_config_cafile` or `GIT_SSL_CAINFO`, clear that variable for that single command only — do not modify global config.
- After dependency or config changes, restart Vite with `--force` if the browser logs `504 (Outdated Optimize Dep)`.

## PixiJS v8 WebGPU Filter & Shader Rules
- In WGSL shaders used by PixiJS v8 `Filter`, the `@group(1) @binding(0) var<uniform> <name>` variable name **must match** the resource key in `super({ resources: { <name>: new UniformGroup(...) } })`. A mismatch silently causes `No bind group set at group index 1` / `[Invalid CommandBuffer]` and a black screen.
- Keep `uTexture` and `uSampler` referenced in fragment shaders (even if multiplied by `0.0`) so bind group 0 stays aligned across WebGPU/WebGL2.
- Prefer `vec4<f32>` uniform fields in WGSL structs for cross-driver 16-byte alignment.
- Apply `GlowFilter` only to the glowing element (e.g., lantern `bulbGfx`), never to unlit stone/metal frames or roofs.

## Visual, Creature & Physics Invariants
- Keep water shaders calm, broad, and watercolor-soft (no sharp crisscrossing wireframe/caustic grids).
- Use true Canvas2D `createRadialGradient` textures (`src/render/textures.ts`) for glows and mist — never stacked hard-edged circles.
- Ambient creatures (dragonflies, fish, frogs) live in chunk world space with calm, independent behavior (never tethered to follow the player); dragonflies may not spawn or perch on pads occupied by a frog.
- Solid props (islands, stone lanterns) need both Rapier2D colliders and inclusion in `getActiveIslands()` steering avoidance; light floating or flexible props (wish lanterns, giant lotus petals/pads, reeds) must remain non-blocking, smoothly swept by hull/wake physics, proportioned to the game palette, and assigned accurate Y-sorted `zIndex` so the player does not awkwardly overlap them.
- Keep mooring slips (`slipX`, `slipZ`) at least `col.r + 56` away from every pier/island collider so `applyIslandAvoidance` and pointer shoreline projection never deflect click-to-steer away from docking.

## World, Map & Workflow Invariants
- Treat the pond as a seamless closed-loop 24×12 rectangular torus (`[-12..11] × [-6..5]`, 288 chunks); keep camera, Rapier bodies, VFX, audio, and navigation helpers (`toroidalDeltaX`/`toroidalDeltaZ`) wrap-consistent.
- Keep the Sanctuary Chart strictly fog-of-war driven: discovered chunks reveal watercolor washes, dotted biome borders, piers, and lanterns accurately, and must never display a live player GPS marker.
- Guard biome discovery announcements with an interior chunk margin (`isWellInsideChunk`) so boundary skimming never misses or flickers biome titles.
- Pause to summarize and ask for user feedback at phase boundaries, and prioritize design consistency across outfits, hulls, and UI.

## Git & Atomic Commits
- Commit every change as small, **atomic commits**—one self-contained, verified logical slice per commit, keeping unrelated fixes, refactors, or features in separate commits.
- Verify each slice passes `pnpm exec biome lint src`, `pnpm test`, and `pnpm run build` (plus Playwright verification when rendering, shaders, or UI change) before committing.
- Use concise Conventional Commit messages (`feat(...)`, `fix(...)`, `refactor(...)`, `test(...)`, `chore(...)`) scoped to the slice (`input`, `ui`, `world`, `audio`, `shader`, etc.).

## Verification
- After changing shaders, visual rendering, lighting, or creature visuals, visually verify in Playwright (`browser_navigate` + `browser_console_messages` + `browser_take_screenshot`) before claiming the fix works — `typecheck`, `vitest`, and `vite build` alone cannot catch WebGPU bind-group black screens or visual regressions.
- Run `pnpm exec biome check src` (not `.`) if any temporary worktree or scratch directory exists in the repo root.

## Layered Architecture & CI Gates
- **Layers**: `src/core/` (pure math, 24×12 torus, zero-alloc iso, `OriginShiftRegistry`, `SeededRng`, `saveTypes`, `splashTypes`) → `src/content/` (biomes, palettes, cosmetics, `chimeTimbres`, scenarios, sanctuary chart) → `src/sim/` (100% Pixi-free headless simulation: `rowingSim`, `missionController`, `chunkTopology`, `SimTimerQueue`, `WorldSim`) → `src/render/` (PixiJS v8 views, `shaders/`, boat/world/VFX, `GraphicsContextRegistry`) → `src/audio/` (pooled-voice Tone.js engine, graph, and cues) → `src/ui/` (`hudController.ts`, `splash/`, `OverlayManager`, dirty-checked HUD) → `src/platform/` (`zod` persistence, input, i18n, `assetUrl`) → `src/app/` (orchestration systems). Keep the `src/` root empty except approved entrypoints/decorations (enforced by `.dependency-cruiser.cjs` `no-root-modules` and `src/app/layout.test.ts`). Co-locate tests beside their layer module.
- **PixiJS v8.24+ safety**: `pixi.js` is on `^8.24.0`; keep every shared `GraphicsContext` template owned by `GraphicsContextRegistry` and release instances via `GraphicsContextRegistry.releaseInstance(gfx)` (`{ context: false }`).
- **Full verification gate**: Run `pnpm run verify:all` (`lint` + `typecheck` + `arch:check` via `dependency-cruiser` + `test` + `build`).
