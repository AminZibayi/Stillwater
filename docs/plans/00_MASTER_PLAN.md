# **Stillwater — Game Design & Enrichment Plan**

A living game design document defining architectural expansions, ambient scenarios, non-punishing progression, and cosmetic systems for the meditative rowing experience.

# **1\. Header & Project Context**

* **Repository:** [Stillwater (GitHub)](https://github.com/AminZibayi/stillwater)  
* **Tech Stack:** PixiJS v8 (WebGPU-first, WGSL WaterSurfaceFilter), Rapier2D WASM physics, Tone.js 3D HRTF spatial audio (Panner3D), GSAP HUD, Vite 6 \+ TypeScript.  
* **Core Vision:** Enrich the ambient rowing base with emergent scenarios, low-friction engagement, spatial errands, unlockable character costumes, boat skins, and an optional faster craft progression while strictly preserving its meditative, calming soul.

# **Micro-Plan Index (Full Specifications)**

**Folder:** [Stillwater — Design Micro-Plans (Drive Folder)](https://drive.google.com/drive/folders/1v9bnte1ncGsw7meDzsI_itBjCblcYetX)

* 1\. [01 — World & All 10 Biomes Specification](./01_WORLD_AND_10_BIOMES.md) — Complete biome specs for all 10 existing LANDMARKS, Boathouse origin hub, water currents, and Rapier2D invariants.  
* 2\. [02 — Scenarios & Living World Matrix](./02_SCENARIOS_AND_LIVING_WORLD.md) — Complete 12-cell TimeOfDay x WeatherMode matrix, all 10 region-specific emergent scenarios, Stillness Encounters, and ScenarioDirector spec (Refactored to Stage vs. Light Orthogonal Model).  
* 3\. [03 — Missions, Rituals & Drift-Bottle Stories](./03_MISSIONS_RITUALS_AND_STORIES.md) — All 5 spatial rituals, all 10 complete Drift-Bottle stories (one per biome), Illustrated Field Journal, unlockable chimes, and localStorage persistence schema.  
* 4\. [04 — Costumes, Boat Skins & Quiet Launch (Motor Boat)](./04_COSTUMES_SKINS_AND_QUIET_LAUNCH.md) — Complete 10 character costumes \+ 10 boat skins (strictly no Run-1 unlocks) and the full Quiet Launch / Brass Whisper-Tiller motor boat spec (Standalone Quiet Launch \+ Physical Pier Wardrobe).  
* 5\. [05 — Visual, Audio & Procedural Asset Production Spec](./05_VISUAL_AUDIO_AND_ASSET_SPEC.md) — Complete asset inventory separating generated 2D journal/UI assets from procedural PixiJS v8 geometry and Tone.js synths, plus AGENTS.md quality gates.

# **2\. Current Base Analysis**

## **Strengths to Protect**

* **Tactile 5-Stage Rowing Biomechanics:** Authentic rowing loop (*catch, drive, release, recovery, switch*) driven by a 2-bone IK rower model, Rapier2D impulse/drag physics, and a choreographed wish-lantern release ritual (`src/rowing.ts`, `src/boatRenderer.ts`).  
* **Living Chunk Ecosystem:** Wake-reactive lily pads and reeds, autonomous dragonflies, croaking/leaping frogs, breaching fish, four distinct Time-of-Day palettes (*Midnight, Dawn, Jade, Dusk*), and three ambient weather modes (*Calm, Rain, Fireflies*).  
* **Diegetic Immersion:** True 3D HRTF spatial audio positioning via Web Audio/Tone.js and a minimal, zen-capable GSAP-driven HUD (`src/audio.ts`, `src/ui.ts`).

## **Structural Gaps Identified**

* **Uniform Procedural Chunks:** Every 940x940 unit chunk uses an identical placement distribution; the 10 landmark types serve as cosmetic labels rather than distinct biomes.  
* **Single-Step Interactions:** Chime rings instantly trigger stone lanterns within 480 units without depth; released wish lanterns drift indefinitely without destinations or multi-part rituals.  
* **Ephemeral Run State:** `PondJournalStats` and `litSanctuaries` reside strictly in transient memory, resetting on page refresh and leaving the water world static.  
* **Cosmetic Time and Weather:** Atmospheric lighting and soundscapes shift, but fauna behavior, currents, and water events do not mechanically respond to conditions.

# **3\. Ambient Design Guardrails (Core Decisions)**

* **Zero Fail States:** No countdown timers, depleting fuel meters, stamina limits, or punishing collisions.  
* **Diegetic Navigation:** Directional guidance is achieved through HRTF audio reverberations, compass needle glints, firefly flight corridors, and drifting surface petals rather than aggressive screen-space markers.  
* **Opt-In Engagement:** All objectives exist as invitations discovered on the water, never forced pop-ups or compulsory quest lists.  
* **Cosmetic and World Rewards:** Player milestones unlock alternative chime timbres, hand-woven costumes, timber boat finishes, field sketches, and localized world warmth rather than numerical stats.  
* **No Run-1 Unlocks:** All character costumes, boat finishes, and propulsion upgrades must be discovered through exploration, spatial observation, and rituals across multiple sessions—never awarded during the initial launch.

# **4\. Scenarios (Living World & Macro-Biomes)**

## **Macro-Biome Regions**

Macro-biomes are generated using low-frequency coherent noise sampled in `src/world.ts` to create distinct regional geography across chunks:

* **Whispering Reeds:** Dense, winding water labyrinths bordered by tall reed beds with a gentle directional current that slowly guides unmoored craft and wish lanterns.  
* **Lantern Cove:** Secluded, rocky inlets featuring clusters of 3–5 ancient stone lanterns encircling partially submerged stone ruins.  
* **Lotus Basin:** Vast, still clearings covered in dense lotus carpets whose closed buds unfurl in the presence of chime sound waves or the arrival of dawn.  
* **Misty Shallows:** Low-visibility, fog-laden shoals requiring players to navigate primarily by spatial chimes, bell buoys, and shorebird calls.

## **Dynamic Time-of-Day & Weather Scenarios**

* **Midnight \+ Fireflies (*The Firefly Drift*):** Swarms of bioluminescent insects congregate in cohesive lines, gently leading toward an unlit, hidden water shrine.  
* **Dawn \+ Calm (*Morning Chorus*):** Native pond frogs engage in pentatonic call-and-response sequences across lily pads; maintaining smooth, quiet rowing keeps the chorus intact.  
* **Dusk \+ Calm (*Lantern Tide*):** A seasonal flotilla of paper lanterns drifts across the basin, inviting the player to fall into formation and release their own craft into the procession.  
* **Any \+ Rain (*Raindrop Sanctuary*):** Increased fish breach rates; rhythmic rain ripples reveal submerged stepping stones and floating drift bottles caught against shallows.

# **5\. Missions Without Stress ("Quiet Errands" & "Field Notes")**

## **Short Spatial Rituals (2–4 Minutes)**

* **Harmonic Lantern Chains:** Clusters of 3–4 tuned stone lanterns positioned across water clearings. Chime-resonating the first lantern sends an expanding audio ripple and HRTF directional ping toward the next, challenging the player to glide along the acoustic line to complete the harmonic melody.  
* **Lantern Escort & Ferrying:** Shepherding a drifting wish lantern through reed corridors using boat wake impulses—or gently receiving it at the prow—to escort it safely to an unlit island offering altar.  
* **Stillness Encounters:** Allowing the skiff to come to a complete rest (velocity \< 10 units/sec) for 8–12 seconds near lotus beds or weeping willows to coax out elusive wildlife, such as a wading white heron, a golden koi breaching the surface, or a blue dragonfly perching on the oar.

## **Drift-Bottle Stories**

Wax-sealed glass bottles and origami paper boats bob gently near reed clusters, containing concise illustrated entries. Each note offers impressionistic regional sketches and loose compass bearings that guide the player toward lost stonework, forgotten grottos, or unique journal stamps.

## **Illustrated Field Journal**

An expansion of `PondJournalStats` into an interactive, hand-inked naturalist notebook. It tracks fauna sightings, cataloged flora, regional sketches, and a minimalist ink-wash cartography map centered around origin `(0, 0)`.

# **6\. Unlockable Character Costumes & Boat Skins**

All cosmetics maintain the hand-crafted, minimalist visual style and are managed through persistent state storage. The default configuration remains the classic slate-blue knit sweater and terracotta wooden skiff.

## **Character Costumes**

| Costume | Visual Silhouette & Detail | Unlock Condition |
| :---- | :---- | :---- |
| **Rainfarer Slicker** | Ochre yellow waxed raincoat with a rounded rain hood integrated into `headGroup`. | Row through active Rain for 5 cumulative minutes and observe 3 breaching fish. |
| **Dawn Naturalist** | Moss-green open knit cardigan with a wide woven straw sunhat. | Complete 5 Field Journal wildlife entries (e.g., Morning Chorus, Dragonfly Bow-Perch). |
| **Lantern Keeper** | Deep indigo traveler's cloak with an extended flowing scarf that ripples based on boat velocity. | Light 15 Stone Sanctuaries or solve 3 Harmonic Lantern Chains. |
| **Autumn Wanderer** | Warm rust-wool knit with a folded scarf and rolled knit beanie. | Uncover and read 3 Drift-Bottle stories during Dusk or across different biomes. |
| **Moonlit Robe** | Pale silver-cream layered mantle with subtle warm rim illumination. | Experience a full, continuous natural day-night cycle across all 4 time palettes. |

## **Boat Skins**

| Boat Skin | Visual & Material Detail | Unlock Condition |
| :---- | :---- | :---- |
| **Cedar & Brass Skiff** | Deep walnut-cedar hull planks, polished brass gunwale trim, and carved decorative oar blades. | Awaken 10 Stone Sanctuaries across the water world. |
| **Birchbark Canoe** | Pale cream bark finish with stitched pitch seams and high, tapered traditional bow and stern. | Discover and row through all 4 macro-biome territories. |
| **Lotus Barge** | Jade-lacquered hull with a brass prow armature holding a hanging paper lantern (emits subtle local warmth). | Release 10 Wish Lanterns and successfully guide a Lantern Escort ritual. |
| **Paper-Folded Skiff** | Crisp origami-textured ivory hull with geometric seam lines and an iridescent water wake. | Recover 5 Drift-Bottle notes from the reeds. |
| **Willow Drift-Skiff** | Weathered sage-tinted timber hull with delicate hanging vine tendrils along the stern. | Successfully trigger 3 distinct Stillness Encounters. |

# **7\. Faster Craft Concept ("The Quiet Launch")**

## **Design Challenge & Philosophy**

Standard high-speed powerboats destroy Stillwater's quiet, reflective atmosphere through harsh noise, twitchy turns, and visual discordance. The faster craft must preserve the tactile connection to the water, emit a soothing acoustic signature, and maintain clear mechanical trade-offs that preserve the intrinsic value of manual rowing.

## **Aesthetic & Audio Identity**

* **Visual Form:** A vintage, low-slung wooden launch or an attachable brass-tiller electric auxiliary unit mounted to the stern.  
* **Rower Animation:** The oars rest neatly along the gunwales (repurposing the resting posture from `boatRenderer.ts`), with one hand resting calmly on the rear brass tiller arm and the other placed on the lap.  
* **Audio Signature:** Powered by a dedicated Tone.js synthesizer patch generating a warm, low-pass filtered electric hum combined with a soft, bubbling stern wash—avoiding all high-pitched motor whine.

## **Speed vs. Stillness Trade-Off**

| Metric / Dimension | Traditional Rowing Skiff | The Quiet Launch |
| :---- | :---- | :---- |
| **Maximum Velocity** | Baseline (1.0x); modulated by cyclical 5-stage stroke cadence. | Extended (1.6x–1.9x); constant smooth forward propulsion. |
| **Steering Mechanics** | Responsive pivot turning driven by differential oar strokes. | Wider, flowing turning radii governed by rear rudder deflection. |
| **Fauna Sensitivity** | Minimal wake disturbance; allows close approach to birds and insects. | Continuous propeller wake startles frogs and fish at twice the distance. |
| **Stillness Encounters** | Readily accessible upon coasting to a halt. | Disabled while motor hum persists; requires full throttle cut to drift. |

## **Progression & Unlock Path**

The Quiet Launch is strictly an endgame unlock. It becomes available only after discovering and restoring the ancient **Sunken Boathouse** landmark (requiring 15+ lit sanctuaries and 3 completed Drift-Bottle voyages). Once unlocked, players can dock at the boathouse pier or any discovered landing dock to swap craft styles or toggle the auxiliary tiller.

# **8\. Technical Architecture & Implementation Roadmap**

## **Modular Architecture**

| Module | Core Responsibilities & System Hooks |
| :---- | :---- |
| `src/persistence.ts` *(new)* | Manages `localStorage` serialization for sanctuary IDs, journal records, discovered biomes, and cosmetic configurations. |
| `src/cosmetics.ts` *(new)* | Defines data structures for `RowerCostume` and `BoatSkin` palettes, hat/scarf/hull attachment meshes, and criteria checks. |
| `src/scenarios.ts` *(new)* | Implements `ScenarioDirector` to evaluate ambient parameters `(timeOfDay, weather, biome, speed, restTime)` and spawn dynamic events. |
| `src/missions.ts` *(new)* | State machine handling Harmonic Lantern sequences, wake escort tracking, and bottle story discovery flags. |
| `src/world.ts` | Integrates 2D simplex biome noise for macro-regions, water flow vectors, and anchoring Boathouse landmarks. |
| `src/rowing.ts` | Extends physics handling to support ambient water currents and smooth electric tiller continuous acceleration models. |
| `src/boatRenderer.ts` | Decouples hardcoded color constants to accept runtime `BoatSkin` and `RowerCostume` data buffers and tiller visual hooks. |
| `src/audio.ts` | Implements spatial beacon loops in `Tone.Panner3D`, chime harmonics, and filtered low-frequency electric propeller sound nodes. |
| `src/ui.ts` | Introduces the sketchbook Field Journal view, Boathouse customization wardrobe overlay, and compass heading markers. |

## **Recommended Build Order**

```
Phase 1: Foundation & Persistence
  └── src/persistence.ts (localStorage schema)
  └── src/world.ts (Macro-biome noise & currents)
  └── src/world.ts (Sunken Boathouse landmark placement)

Phase 2: Visual Layer & Cosmetics
  └── src/cosmetics.ts (Data-driven skins & costumes)
  └── src/boatRenderer.ts (Decoupled rendering & mesh additions)
  └── src/ui.ts (Field Journal & Boathouse wardrobe UI)

Phase 3: Ambient Scenarios & Errands
  └── src/scenarios.ts (ScenarioDirector event triggers)
  └── src/missions.ts (Harmonic chains, escorts, drift bottles)
  └── src/audio.ts (Spatial audio beacons & harmonic chords)

Phase 4: Alternate Propulsion & Balance
  └── src/rowing.ts (Electric launch continuous physics)
  └── src/audio.ts (Low-pass motor hum synthesizer)
  └── Complete integration pass on wildlife wake avoidance
```

# **9\. Decision Log & Open Questions**

## **Decided Guardrails**

* **Purity of Pace:** No timers, resource bars, collision health damage, or stress-inducing gameplay loops will be introduced.  
* **Earned Progression:** All cosmetics and mechanical variations remain locked on Run 1, anchoring long-term motivation in exploration and quiet observation.  
* **Living Document Model:** Technical requirements, narrative snippets, and visual specifications are maintained within this unified document.  
* **Micro-Plan Architecture:** Decomposed the master plan into 5 complete micro-plans with full 1-to-1 coverage of all 10 existing LANDMARKS in `src/world.ts` (no 3–4 item summaries) and an explicit asset production pipeline.  
* **Orthogonal "Stage vs. Light" Model:** Macro-Biomes define permanent geography, physics, and landmarks ("The Stage"); Time of Day & Weather act purely as global lighting, atmosphere, and wildlife lenses ("The Lens"). Zero time/weather hard gates on biome rituals or Drift-Bottle stories—matching conditions act as optional Resonance Multipliers.  
* **Craft Modularity (Standalone Quiet Launch):** The late-game Quiet Launch is a distinct, standalone brass-and-mahogany hull docked at Boathouse/Pier landmarks—NOT skin-compatible with the 10 Rowboat Skiff skins (while still supporting all 10 Character Costumes).  
* **Wardrobe Access (Physical Landmarks Only):** Swapping Character Costumes, Boat Skins, and switching between the Rowboat Skiff and Quiet Launch is restricted exclusively to physical Boathouse and Outpost Mooring Pier landmarks (no on-the-fly swapping from the Field Journal).  
* **Narrative Scope (Poetic & Detached):** Drift-Bottle notes remain poetic, detached observations (haikus, 2–3 line impressions, fragmented field notes) with no unified overarching valley backstory.

## **Next Production Decisions**

* Which asset pack to generate first (e.g., the 10 Drift-Bottle Keepsake Stamps or the 16 Field Journal sketches in Plan 05).  
* Which implementation phase to kick off first in the repository (Phase 1: Persistence \+ 10 Macro-Biomes \+ Boathouse/Outpost Piers).
