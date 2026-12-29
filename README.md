<p align="center">
  <img src="public/brand/stillwater-logo-dark.png" alt="Stillwater - a glowing paper lantern on still water" width="560" />
</p>

# Stillwater (PixiJS v8 + TypeScript)

A quiet, illustrated 2.5D open-world ambient rowing game with a real-time 3D HRTF spatial soundscape, built with **PixiJS v8**, **Rapier2D**, **Tone.js**, **GSAP**, and TypeScript tooling (**Vite 6**, **Biome**, **Vitest**).

## Quick Start

Requires Node.js 22+ and pnpm 10+.

```bash
pnpm install
pnpm dev
```

The dev server is pinned to `http://127.0.0.1:5173`.

## Scripts

| Command | Description |
| --- | --- |
| `pnpm dev` | Start the Vite hot-reload dev server |
| `pnpm build` | Compile i18n, typecheck, and build the production bundle to `dist/` |
| `pnpm preview` | Preview the production build locally |
| `pnpm lint` | Run Biome lint and format checks |
| `pnpm format` | Auto-format the codebase with Biome |
| `pnpm typecheck` | Compile i18n and run the strict TypeScript check |
| `pnpm test` | Compile i18n and run the Vitest unit tests |
| `pnpm test:coverage` | Run Vitest with V8 coverage and enforce per-layer coverage floors |
| `pnpm e2e` | Build-independent Playwright smoke and RTL checks against `dist/` via `serve:dist` |
| `pnpm e2e:visual` | Run the manual Playwright visual baseline spec |
| `pnpm serve:dist` | Serve `dist/` under `/stillwater/` on `127.0.0.1:4173` |
| `pnpm i18n:compile` | Regenerate Paraglide messages from `messages/*.json` |
| `pnpm i18n:check` | Verify every message catalog matches `en.json` keys and `{placeholders}` |
| `pnpm arch:check` | Enforce layered architecture boundaries with dependency-cruiser |
| `pnpm deadcode` | Check for unused exports, files, and dependencies with Knip |
| `pnpm smoke:subpath` | Verify the built `dist/` loads all assets under the `/stillwater/` subpath |
| `pnpm verify:all` | Run lint, typecheck, i18n check, architecture check, tests, and build |

## Environment Variables

Optional build-time settings (see `.env.example`):

| Variable | Purpose |
| --- | --- |
| `VITE_SITE_URL` | Absolute `http(s)` public origin used to build `og:image` and `twitter:image` URLs in `index.html`. When unset or invalid, social image meta tags are omitted so deployments never emit relative scraper URLs. |
| `SOURCEMAP` | Set to `1` to emit production `.map` files. Source maps are disabled by default. |
| `VITE_DEV_PANEL` | Set to `1` during a staging/preview build (`VITE_DEV_PANEL=1 pnpm build`) to include the Developer Control Panel outside `pnpm dev`. Omitted in default production builds so dev code is tree-shaken out of `dist/`. |

## Developer Mode

Stillwater includes a dev-only **Developer Control Panel** for teleporting across the 16×8 toroidal pond, tuning physics/camera/shader variables live, inspecting debug overlays, and switching time, weather, or progression state.

### Activation

- **Local development (`pnpm dev`)**: Available automatically (`import.meta.env.DEV === true`).
- **Production builds (`pnpm build`)**: Stripped completely at compile time; zero dev JS/CSS ships in `dist/`.
- **Staging/preview opt-in**: Build with `VITE_DEV_PANEL=1 pnpm build` to include the panel in a preview bundle (never enable on public production deployments).

### Controls & Entrypoints

- **Toggle panel**: Press `` ` `` (`Backquote`, keyboard-layout independent) or `Ctrl+Shift+D` after the splash screen.
- **Auto-open on boot**: Append `?dev=1` to the URL (also enables toggling during the splash screen).
- **Pointer access**: Click the collapsed `DEV | FPS` corner pill.
- **Console / Playwright**: Call `window.__stillwater.dev.togglePanel()` (or any method on `window.__stillwater.dev`).

Panel tabs cover **World** (time, weather, stillness encounters), **Teleport** (biomes, piers/sundials, weather vanes, drift bottles, click-to-teleport), **Vars** (live physics/camera/shader/audio sliders with JSON override export), **Debug** (pause, single-step `+1f`, time scale, chunk/collider/vector/current overlays, telemetry), and **State** (tool unlocks, lantern refills, sanctuary/chart toggles, save quick-slots).

## Brand & Web Metadata

The brand web pack is installed in `public/`, so every file ships with the production build:

| Asset | Purpose |
| --- | --- |
| `favicon.ico`, `favicon-16x16.png`, `favicon-32x32.png`, `favicon-48x48.png` | Browser favicons |
| `apple-touch-icon.png` | iOS home-screen icon (180x180) |
| `icon-192.png`, `icon-512.png`, `icon-512-maskable.png` | PWA and Android install icons |
| `site.webmanifest` | Installable web app manifest (standalone display, `#19232c` theme) |
| `og-image.png` | 1200x630 Open Graph and Twitter preview |
| `brand/stillwater-logo-dark.png`, `brand/stillwater-logo-transparent.png` | Wordmark lockups for docs, press, and store pages |

`index.html` wires favicons, the manifest, theme colour, Open Graph, and Twitter card tags. Set `VITE_SITE_URL` at build time to publish an absolute preview image URL.

## Architecture

Code lives under `src/` in enforced layers. The `src/` root holds only entrypoints (`main.ts`, `styles.css`, ambient type declarations):

- `src/core/` — pure math, 16×8 torus helpers, deterministic RNG, origin-shift registry, save types, splash types
- `src/content/` — biomes, palettes, cosmetics, chime timbres, scenarios, sanctuary chart data
- `src/sim/` — headless, 100% Pixi-free simulation: rowing physics, missions, chunk topology, world sim, timer queue
- `src/render/` — PixiJS v8 views, shaders (`shaders/`), boat/world/VFX rendering, `GraphicsContextRegistry`
- `src/audio/` - pooled-voice Tone.js engine, audio graph builder, `ParamRampGuard`, and pure cue modules
- `src/ui/` — HUD controller (`hudController.ts`), splash screen, drawers, popovers, journal, overlays, styles
- `src/platform/` — persistence, input, i18n, asset URL helpers
- `src/app/` — runtime composition and ordered frame systems (`FramePipeline`, `FixedStepLoop`)
- `src/integration/` — cross-layer characterization and shader contract tests

`pnpm arch:check` blocks forbidden cross-layer imports, including PixiJS/UI dependencies inside `sim` and `core`, and rejects new modules at the `src/` root.

## Internationalization & Persian RTL

English copy lives in `messages/en.json` and is compiled by Paraglide into `generated/paraglide/` (generated, not committed). `pnpm dev`, `pnpm build`, and `pnpm test` regenerate it automatically.

Persian (`fa`) is on the localization roadmap. Do **not** machine-generate `messages/fa.json`. To add Persian copy:

1. Author a complete `messages/fa.json` with the same keys and `{placeholder}` names as `messages/en.json`.
2. Add `"fa"` to `locales` in `project.inlang/settings.json`.
3. Run `pnpm i18n:check`, `pnpm i18n:compile`, `pnpm test`, and `pnpm e2e`.

At boot `applyDocumentLocale()` synchronizes `<html lang>` and `<html dir>` with the active Paraglide locale; `fa`, `ar`, `he`, and `ur` switch the document to `dir="rtl"`.

## Deployment

`render.yaml` defines a Render static site that builds with `pnpm install --frozen-lockfile && pnpm build` and publishes `dist/`. Pull-request previews are enabled, and hashed assets under `/assets/*` are cached immutably. Set `VITE_SITE_URL` to the canonical site origin for social previews.
