# Stillwater (PixiJS v8) — External Library & Tooling Research

This document records the ecosystem research performed before choosing every runtime library and development tool for the **PixiJS v8** TypeScript rewrite of **Stillwater**.

## 1. 2D Rendering Engine

- **Selected**: **pixi.js (^8.23.0)**

- **Rationale**: PixiJS v8 unifies the former @pixi/\* sub-packages into a single tree-shakeable package with a WebGPU-first renderer (automatic WebGL2 fallback), a faster chainable Graphics API for hand-drawn vector shapes, cacheAsTexture() for static foliage, and the redesigned **ParticleContainer + Particle** API capable of GPU-instancing hundreds of thousands of lightweight particles without third-party emitter lag.

## 2. Post-Processing & Atmospheric Glow

- **Selected**: **pixi-filters (^6.1.5)**

- **Rejected**: Legacy @pixi/filter-\* packages (officially deprecated in PixiJS v8).

- **Rationale**: pixi-filters v6 is the official PixiJS v8 filter collection, providing GlowFilter for warm lantern sanctuary halos and firefly shimmer cleanly on GPU.

## 3. 2D Particle System

- **Selected**: **PixiJS v8 native ParticleContainer & Particle** (paired with custom gravity-arced droplet physics for water-surface impact ring spawning).

- **Rejected**: @pixi/particle-emitter v5 (built for pre-v8 Container/Sprite pipelines and lags behind v8's ParticleContainer).

- **Rationale**: Using v8's native ParticleContainer with explicit dynamicProperties gives maximum WebGPU/WebGL2 batching speed and zero version-mismatch fragility.

## 4. 2D Physics & Collisions

- **Selected**: **@dimforge/rapier2d-compat (^0.19.0)**

- **Rejected**: matter-js (slower pure-JS solver, aging maintenance), @dimforge/rapier2d (requires custom Vite WASM bundler plugin setup).

- **Rationale**: Rapier2D is a high-performance Rust-compiled WASM physics engine; the -compat package embeds the WASM payload directly into ESM so Vite bundles it out of the box with zero extra plugins. Powers dynamic boat rigid bodies, continuous impulses, and elastic mossy-island collisions.

## 5. 3D HRTF Spatial Audio & Procedural Soundscape

- **Selected**: **tone (Tone.js ^15.0.4)**

- **Rejected**: howler and @pixi/sound (sample-playback focused; require pre-recorded .mp3/.wav assets and lack built-in procedural synths/DSP noise generators).

- **Rationale**: Tone.js exposes **Tone.Panner3D({ panningModel: 'HRTF' })** alongside Tone.Listener, Tone.Reverb, Tone.Filter, Tone.NoiseSynth, and Tone.PolySynth—letting Stillwater synthesize 100% of its binaural 3D pond soundscape (oar catches, exit drips, rain, pentatonic lantern chimes, warm ambient pad) in real time with zero audio asset files.

## 6. Animation & Easing

- **Selected**: **gsap (^3.12.7)**

- **Rationale**: Smooth power3.inOut / sine.inOut tweens for HUD popovers, ephemeral first-play hint fadeout, unboxed area transitions, and lantern illumination pulses.

## 7. Procedural Open-World Generation

- **Selected**: **simplex-noise (^4.0.3)** + **alea (^1.0.1)**

- **Rationale**: Fast 2D simplex noise for organic pond depth clouds paired with deterministic alea PRNG seeded per (chunkX, chunkZ) so endless pond chunks regenerate identically when revisiting areas.

## 8. Best-Practice Web Game Tooling

- **Build & Dev**: **vite (^6.0.6)** + **typescript (^5.7.2)** (strict: true, manual vendor chunk splitting for pixi, rapier, and tone).

- **Linting & Formatting**: **@biomejs/biome (^1.9.4)** — replaces both ESLint and Prettier with a single ultra-fast Rust toolchain.

- **Testing**: **vitest (^3.0.0)** — unit tests for 5-stage rowing kinematics, 2-bone IK reach constraints, and waterline intersection math.
