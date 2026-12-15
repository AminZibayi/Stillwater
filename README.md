# Stillwater (PixiJS v8 + TypeScript)

A quiet, illustrated 2.5D open-world ambient rowing game with a real-time 3D HRTF spatial soundscape, rewritten using **PixiJS v8**, **Rapier2D**, **Tone.js**, **GSAP**, and modern TypeScript tooling (**Vite 6**, **Biome**, **Vitest**).

## Quick Start

```bash
npm install
npm run dev
```

## Scripts

- npm run dev — Start Vite hot-reload dev server

- npm run build — Strict TypeScript check + production bundle

- npm run test — Run Vitest kinematics & IK unit tests

- npm run lint — Run Biome linter & formatter checks

- npm run format — Auto-format codebase with Biome

## Architecture

- src/main.ts — PixiJS v8 Application, Rapier2D initialization, and fixed-step game loop

- src/theme.ts — 4 Time-of-Day palettes (Midnight, Dawn, Dusk, Jade) & worldToIso (ISO_SQUASH = 0.58)

- src/rowing.ts — 5-stage 3D rowing kinematics, fixed gunwale oarlock pivot, 2-bone IK solver, Rapier2D impulse propulsion, exponential drag, asymmetrical yaw + keel tracking, and hull roll/pitch/heave

- src/boatRenderer.ts — PixiJS v8 Graphics strict Z=0..5 welded manifold hull, thick gunwale rim, inner bench, oarlock sockets, anatomical doodle rower occluded by outer rim, submerged blade silhouette, and waterline meniscus

- src/world.ts — Deterministic chunk streaming (simplex-noise + alea), Rapier2D static island colliders, wake-reactive lily pads & cattails, beckoning GlowFilter lanterns, breaching fish, and dragonflies

- src/vfx.ts — Expanding V-shaped stern wake, concentric blade entry/exit ripples, gravity-arced droplets with impact rings, and PixiJS v8 ParticleContainer ambient fireflies & soft rain

- src/audio.ts — Tone.js 3D HRTF spatial audio engine (Tone.Panner3D, Tone.Reverb, procedural synths & pink-noise water)

- src/ui.ts — GSAP-animated minimal illustrated HUD (unboxed serif title/area, compact circular top-right icon controls, click-to-expand nautical compass, ephemeral first-play hint, Help/Atmosphere popovers, Zen mode)

See LIBRARY_RESEARCH.md for full external library evaluation and rationale.
