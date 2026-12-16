# **05 — Visual, Audio & Procedural Asset Production Spec**

Reference Companion to [Stillwater — Game Design & Enrichment Plan](./00_MASTER_PLAN.md) and the [Stillwater GitHub](https://github.com/AminZibayi/stillwater) repository.

This specification governs asset production pipelines across all four micro-plans. It defines the strict boundary between UI/Journal illustrated 2D assets and runtime procedural rendering (PixiJS v8 / Tone.js), ensuring atmospheric depth, zero visual noise, sub-second load times, and adherence to the architecture outlined in `AGENTS.md`.

# **1\. Visual Direction & Style Lock**

## **Editorial Hand-Inked Watercolor Aesthetic**

* **Ink Linework Standard:** All vector silhouettes and illustrated line work must use `#10161B` with line weights strictly between `1.2px` and `1.8px`, rendered with rounded end caps and smooth corner joins. Pure digital black (`#000000`) is prohibited.  
* **Palette Harmony & Dynamic Theming:** In-world canvas props must not hardcode static color fills. All procedural elements must sample or blend dynamically with active color stops defined in `THEMES` (Midnight, Dawn, Jade, Dusk) in `src/theme.ts`.  
* **Soft Watercolor Depth:** Glows, volumetric mist, illumination halos, and water reflections must utilize smooth radial Canvas2D gradients generated in `src/textures.ts`. Sharp caustic grids, banding concentric circles, and stacked hard-edged geometric shapes are prohibited per `AGENTS.md`.  
* **Isometric Silhouette Clarity:** Every boat skin, rower cosmetic, and world prop is viewed at isometric projection (`ISO_SQUASH = 0.58`). Asset geometry must prioritize distinctive contours, high negative space readability, and minimal interior clutter to remain legible during camera zooms and high-speed drift.

# **2\. Asset Inventory A: Generated / Illustrated 2D UI & Journal Assets**

These assets live strictly within the HTML5/CSS DOM overlay layer (`src/ui.ts` and `src/styles.css`), such as the modal overlays and Field Journal tabs. They represent candidate outputs for batch illustration workflows (transparent PNG and clean SVG).

| Asset Pack | Exact Count | Target Location | Style & Format Spec |
| :---- | :---- | :---- | :---- |
| Drift-Bottle Keepsake Stamps | 10 stamps (1 per biome) | Field Journal Tab 2 (`src/ui.ts`) | 256×256 transparent PNG. Hand-inked `#10161B` outer contours, delicate crosshatch detailing, and a single soft-wash watercolor tint matching biome accent tones. Biomes: Tied Reed Flute (Whispering Reeds), Three-Flame Crest (Lantern Cove), Moss Stone & Candle (Mossy Shallows), Weeping Willow Frond (Willow Drift), Open White Lotus (Lotus Basin), Brass River Buoy (Silver Bend), Wading Heron (Quiet Marsh), Azure Dragonfly (Dragonfly Reach), Crescent Torii (Moonlit Inlet), Woven Reed Nest (Cattail Hollow). |
| Field Journal Wildlife & Mood Illustrations | 16 mini-sketches (10 Biomes \+ 6 Weather/Time) | Field Journal Tab 1 (`src/ui.ts`) | 320×220 transparent PNG. Naturalist sketchbook aesthetic with fine sepia/ink outlines and wet-on-dry watercolor washes. When locked, rendered via CSS filter `grayscale(100%) opacity(35%) contrast(120%)`. Includes 10 biome landscapes plus 6 atmospheric vignettes (Morning Mist, Solar Noon, Golden Hour, Midnight Moon, Rain Squall, Starfall). |
| Drift-Bottle Postcard Backgrounds | 4 cards | Postcard Reader Overlay (`src/ui.ts`) | 640×400 WebP/PNG. Heavy-weight cream rag paper texture with rough deckle edges, subtle fiber flecks, and faint tea/watercolor perimeter bleeding. |
| Sanctuary Chart Parchment Texture | 2 variants (sanctuary_chart_parchment minimal \+ sanctuary_chart_illustrated with cartographic border, botanical corners, rhumb lines & center origin ripples) | Field Journal Tab 3 (`src/ui.ts`) | 1920×1080 PNG & WebP. Pale warm linen-paper weave with faded grid lines, subtle topographical contour rings, and a weathered navigational compass rose watermark in the upper right quadrant. |

# **3\. Asset Inventory B: Procedural PixiJS v8 Canvas Geometry**

To guarantee crisp rendering across standard and Retina displays (2x DPI), preserve dynamic theme crossfades, and maintain runtime Z-sorting within `entityLayer`, the following assets remain entirely procedural code inside PixiJS v8.

## **Boathouse & Pier Hub (`entityLayer` \+ Rapier2D RigidBody)**

* Weathered pier decking with variable plank widths and randomized nail-hole indents.  
* Submerged mossy pilings with sine-driven water lapping rings around bases.  
* Carved wooden post supporting a hanging lantern with dynamic flame flicker.  
* Upgradable canvas awning transitioning procedural trim states across Sanctuary restoration levels.

## **The 10 Biome Signature Props (`src/world.ts`)**

* **Whispering Reeds:** Clustered bamboo wind-chime posts with swaying suspension cords linked to wind vectors.  
* **Lantern Cove:** Sunken stone plinth encircled by 3–5 floating ritual water lanterns with synchronized light pulses.  
* **Mossy Shallows:** Flat tiered river offering stones with procedural velvet-moss fringe textures.  
* **Willow Drift:** Overhead weeping willow canopies anchored to `airLayer`, utilizing composite sine waves for drooping branch sway.  
* **Lotus Basin:** Multi-stage blooming lotus pads with procedural petal unwrapping and a luminous central Giant Lotus structure.  
* **Silver Bend:** Bobbing brass bell buoys rocking against procedural current vectors, surrounded by polished river-pebble bars.  
* **Quiet Marsh:** Rotting half-submerged driftwood logs, rustic boardwalk pilings, and animated wading heron silhouettes that shift stance when oars pass.  
* **Dragonfly Reach:** Sun-baked granite cairn stacks serving as flight anchors for three iridescent procedural dragonfly palettes (Azure, Amber, Jade).  
* **Moonlit Inlet:** Monolithic dark slate sea-stacks and an arched Mirror Stone Torii framing a radial moon-reflection water pool.  
* **Cattail Hollow:** Hollow mossy stump shrine continuously emitting upward buoyant cattail seed-fluff particles into the atmosphere.

## **Dynamic Interactive Props & Mission Entities**

* **Drift-Bottle / Folded Paper Boat:** Floating container entity on `surfaceLayer` with 0.15 rad idle tilt, buoyant heave, and an intermittent radial flare shader highlight.  
* **Golden Koi:** Smooth underwater spline creature on `surfaceLayer` with serpentine body kinematics and dynamic depth alpha attenuation.  
* **Bow-Perched Dragonfly:** Contextual sprite attachment mounted to `BoatRenderer` bow position whenever idle velocity drops below `0.05` for 4+ seconds.

## **Boat & Rower Cosmetic Rendering Pipelines (`src/boatRenderer.ts`)**

* **Vessel Framework:** Procedurally drawn hull forms driven by data configs (hull outline, inner cavity, gunwale rim, ribs, and twin oar blades).  
* **Stylistic Hull Meshes:** Custom geometry variants including upturned birchbark canoes, origami-folded angular faceting, hanging prow lanterns, and brass stern whisper-tillers with articulated rudders.  
* **Rower Articulation:** Procedural character components reacting to boat velocity vectors: headwear (woven kasa, cloth hood), shoulder wraps, and wind-trailing fabric scarves evaluating secondary motion via Verlet integration.  
* **Wardrobe Pier Previews (Decided — Procedural, Zero Static SVGs):** Swapping outfits, boat skins, and the standalone Quiet Launch at Boathouse/Outpost Piers uses live `BoatRenderer` previews directly on the moored boat (or offscreen `app.renderer.extract` snapshots \+ darkened silhouettes for locked items) so UI previews always stay 100% faithful as boat/rower graphics improve.

# **4\. Asset Inventory C: Procedural Audio Assets**

To maintain lightweight network delivery and support seamless binaural positioning, all audio is generated in real-time via Tone.js in `src/audio.ts` without static audio sample downloads.

## **Unlockable Chime Timbres (Polyphonic Synthesizers)**

* **Bamboo Wind Chime:** High-pass filtered pink noise burst (`Tone.NoiseSynth`) blended into a resonant bandpass filter bank tuned to woody modal frequencies (820 Hz, 1240 Hz, 1680 Hz).  
* **Singing Bowl:** Additive sine wave engine utilizing 4 detuned partials (1.0x, 2.76x, 5.40x, 8.93x) with slow 400ms attack and an unattenuated 4.5s decay envelope.  
* **Kalimba:** Dual-oscillator voice combining a warm rounded triangle wave with a high metallic sine harmonic, shaped by a 2ms attack and rapid dampening body resonance.

## **Spatial Navigation Beacon**

* Soft, pure bell tone paired with a low warm fundamental swell, routed through `Tone.Panner3D` to track uncollected Drift-Bottles or unfinished biome shrines. Attenuates smoothly with distance falloff curves.

## **Biome Ambient Soundbeds (Continuous Generators)**

* **Whispering Reeds:** Dual low-frequency noise generators driving stereo-offset bandpass filters simulating dry reed friction.  
* **Silver Bend:** Pink noise bank sculpted with randomized center frequencies (350 Hz–900 Hz) evoking churning river shallows.  
* **Quiet Marsh:** Deep sub-bass cavity drone (55 Hz) overlaid with soft randomized organic water droplet triggers.  
* **Cattail Hollow:** Gentle high-shelf evening cricket hum layered with whisper-quiet white noise representing airborne seed fluffs.

## **Quiet Launch / Brass Whisper-Tiller Synth**

* Motor hum combining twin detuned sine waves (65 Hz and 97.5 Hz) passing through a dynamic low-pass ladder filter modulated directly by boat throttle (`velocity / MAX_SPEED`).  
* Soft water-displacement wash (pink noise through dynamic bandpass) crossfading smoothly to dead silence within 0.8 seconds once the boat enters natural hydrodynamic drift.

# **5\. Technical Invariants & Quality Gates**

All visual, audio, and physics assets must strictly adhere to the project standards defined in `AGENTS.md`.

* **WebGPU WGSL Shader Contract:**  
  * Every uniform identifier declared in WGSL must strictly match the corresponding key in the JavaScript `UniformGroup`.  
  * Shaders must preserve active references to both `uTexture` and `uSampler`.  
  * Uniform structs must maintain 16-byte boundary alignment using `vec4<f32>` padding fields to avoid silent render pipeline crashes on WebGPU backends.  
* **GlowFilter Application Discipline:**  
  * `GlowFilter` must only be applied to luminous light sources (lantern flames, fireflies, illuminated bottle cores).  
  * Opaque architectural elements, stone plinths, torii gates, and boat hulls must never receive full-object glow filters.  
* **Soft Radial Gradients:**  
  * Light pools, fog pockets, and moon glares must use Canvas2D `createRadialGradient` through `src/textures.ts`. Hard concentric steps or sharp edge profiles will fail aesthetic review.  
* **Wildlife Independence:**  
  * Wildlife actors (herons, koi, frogs) must be instantiated within local chunk coordinates with independent steering behaviors. Dragonflies must check surface occupancy tags to ensure they never spawn or land on pads occupied by frogs.  
* **Collision & Navigation Parity:**  
  * Any solid landmark prop added to `entityLayer` (Boathouse docks, stone plinths, cairns, submerged trunks, torii columns) must simultaneously instantiate a Rapier2D static body collider and register bounding extents in `getActiveIslands()` to ensure AI avoidance and collision engines match canvas bounds.  
* **Verification Gate:**  
  * All visual enhancements, shader adjustments, and procedural entity behaviors must pass headless Playwright verification (checking for zero console warnings/errors and capturing visual snapshot artifacts) alongside passing standard repository validation gates:

```
pnpm run build
pnpm test
pnpm run biome check src
```
