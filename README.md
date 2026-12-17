<p align="center">
  <img src="public/brand/stillwater-logo-dark.png" alt="Stillwater — a glowing paper lantern on still water" width="560" />
</p>

# Stillwater (PixiJS v8 + TypeScript)

A quiet, illustrated 2.5D open-world ambient rowing game with a real-time 3D HRTF spatial soundscape, built with **PixiJS v8**, **Rapier2D**, **Tone.js**, **GSAP**, and modern TypeScript tooling (**Vite 6**, **Biome**, **Vitest**).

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
| `pnpm test` | Compile i18n and run the Vitest unit tests |
| `pnpm typecheck` | Compile i18n and run the strict TypeScript check |
| `pnpm lint` | Run Biome lint and format checks |
| `pnpm format` | Auto-format the codebase with Biome |
| `pnpm i18n:compile` | Regenerate Paraglide messages from `messages/en.json` |

## Brand & Web Metadata

The brand web pack is installed in `public/`, so every file ships with the production build:

| Asset | Purpose |
| --- | --- |
| `favicon.ico`, `favicon-16x16.png`, `favicon-32x32.png`, `favicon-48x48.png` | Browser favicons |
| `apple-touch-icon.png` | iOS home-screen icon (180×180) |
| `icon-192.png`, `icon-512.png`, `icon-512-maskable.png` | PWA and Android install icons |
| `site.webmanifest` | Installable web app manifest (standalone display, `#19232c` theme) |
| `og-image.png` | 1200×630 Open Graph and Twitter preview |
| `brand/stillwater-logo-dark.png`, `brand/stillwater-logo-transparent.png` | Wordmark lockups for docs, press, and store pages |

`index.html` wires the favicons, manifest, theme colour, Open Graph, and Twitter card tags. Social scrapers require an absolute `og:image` URL; the current value is root-relative (`/og-image.png`), so point it at the production origin once a canonical domain is available.

## Architecture

- `src/main.ts` — PixiJS v8 Application, Rapier2D initialization, and fixed-step game loop

- `src/theme.ts` — 4 Time-of-Day palettes (Midnight, Dawn, Dusk, Jade) & `worldToIso` (ISO_SQUASH = 0.58)

- `src/rowing.ts` — 5-stage 3D rowing kinematics, fixed gunwale oarlock pivot, 2-bone IK solver, Rapier2D impulse propulsion, exponential drag, asymmetrical yaw + keel tracking, and hull roll/pitch/heave

- `src/boatRenderer.ts` — PixiJS v8 Graphics strict Z=0..5 welded manifold hull, thick gunwale rim, inner bench, oarlock sockets, anatomical doodle rower occluded by outer rim, submerged blade silhouette, and waterline meniscus

- `src/world.ts` — Deterministic chunk streaming (simplex-noise + alea), Rapier2D static island colliders, wake-reactive lily pads & cattails, beckoning GlowFilter lanterns, breaching fish, and dragonflies

- `src/vfx.ts` — Expanding V-shaped stern wake, concentric blade entry/exit ripples, gravity-arced droplets with impact rings, and PixiJS v8 ParticleContainer ambient fireflies & soft rain

- `src/audio.ts` — Tone.js 3D HRTF spatial audio engine (Tone.Panner3D, Tone.Reverb, procedural synths & pink-noise water)

- `src/ui.ts` — GSAP-animated minimal illustrated HUD (unboxed serif title/area, compact circular top-right icon controls, click-to-expand nautical compass, ephemeral first-play hint, Help/Atmosphere popovers, Zen mode)

- `src/i18n.ts` — Paraglide message accessors and static DOM hydration for titles, labels, tooltips, and ARIA text

- `src/textures.ts` — Canvas2D radial-gradient textures for lantern glows, mist, and other soft light

See `LIBRARY_RESEARCH.md` for the full external library evaluation and rationale.

## Internationalization

English copy lives in `messages/en.json` and is compiled by Paraglide into `src/paraglide/` (generated, not committed). `pnpm dev`, `pnpm build`, and `pnpm test` regenerate it automatically; run `pnpm i18n:compile` when you only need fresh message accessors.

## Deployment

`render.yaml` defines a Render static site that builds with `pnpm install --frozen-lockfile && pnpm build` and publishes `dist/`. Pull-request previews are enabled, and hashed assets under `/assets/*` are cached immutably.
