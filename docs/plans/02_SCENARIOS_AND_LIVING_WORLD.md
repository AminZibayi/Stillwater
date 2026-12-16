# **02 — Scenarios & Living World Matrix**

## **Context & Document Hierarchy**

This specification defines the runtime emergent scenario and environmental encounter layer for [Stillwater](https://github.com/AminZibayi/stillwater). It directly implements ambient mechanics established in the master architecture document [Stillwater — Game Design & Enrichment Plan](./00_MASTER_PLAN.md) and layers dynamically atop the terrain and environmental boundaries laid out in [01 — World & All 10 Biomes Specification](./01_WORLD_AND_10_BIOMES.md).

# **1\. Core Architecture Decision: "Stage vs. Light" (Orthogonal Layering)**

To eliminate identity bleed (such as experiencing the Moonlit Inlet at Dawn or conflicting mist logic between Quiet Marsh and global dawn weather), the ambient living world decouples permanent physical terrain from atmospheric lighting and weather states. Biome geography and emergent moments never compete against or gate one another; rather, they operate across three orthogonal layers that prevent the "manual-toggle trap" where players feel compelled to alter settings to experience a biome.

* **Layer 1 — The Stage (Macro-Biomes, Always On):** Permanent physical geography, bathymetry, current lines, flora density, water shaders, and structural landmarks. Every biome is fully functional across any Time of Day and Weather condition without mechanical gating.  
* **Layer 2 — The Lens (Global Time & Weather Modifiers, Always On):** Shifting global palette curves, screen-space atmospheric motes (`src/atmosphere.ts`), acoustic warmth, and global wildlife tendencies. The Lens never spawns biome geometry or blocks biome discovery rituals.  
* **Layer 3 — Spotlight Events (ScenarioDirector, 1 Active at a Time):** A single unified event queue arbitrating Global Atmospheric Phenomena and Biome Signature Moments. Matching Time or Weather conditions act purely as a "Resonance Multiplier" (enriching audiovisual flourishes), never as a hard binary gate.

# **2\. Layer 2: Global Time & Weather Modifiers**

The global lens applies continuous, full-world ambient modifications across two core dimensions, layering cleanly over whichever biome the player occupies.

### **Table A: Time of Day Global Lens**

| Time of Day | Global Modifier & Environmental Behavior |
| :---- | :---- |
| **Midnight** | Deep starlight reflections across the water; heightened lantern warmth radius (+20%); distant shrine and chime echoes carry significantly farther across open waterways. |
| **Dawn** | Soft morning mist ribbons glide across the surface; pond frogs throughout all biomes call in gentle pentatonic intervals; lotus buds loosen slightly across basins. |
| **Jade** | Bright, crystal-clear shallows with submerged river fish visibility increased (+30%); higher dragonfly activity with elongated gliding flight arcs. |
| **Dusk** | Warm amber rim-lighting along shores; drifting willow leaves and autumn blossom petals ride currents; glowing surface reflections amplify around deployed wish lanterns. |

### **Table B: Weather Mode Global Lens**

| Weather Mode | Global Modifier & Environmental Behavior |
| :---- | :---- |
| **Calm** | Glassy mirror water surface; pristine spatial acoustic clarity with maximum sound decay; fastest Stillness Encounter threshold buildup (8.0 seconds). |
| **Rain** | Diagonal rainfall layers polyrhythmic water plinks over the ambient drone; fish breach frequency increases globally; concentric rain ripples highlight submerged drifting bottles. |
| **Fireflies** | Ambient firefly swarms gather and drift in gentle streams toward the nearest unlit stone lantern or shrine across any active biome. |

# **3\. Layer 3A: Global Atmospheric Phenomena (All 10 Biomes)**

These six universal atmospheric scenarios can trigger anywhere in the world when atmospheric conditions align, animating the world without contradicting regional geography.

* **1\. The Firefly Drift (Fireflies weather):** Local firefly swarms coalesce into a slow, luminous ribbon flowing toward the nearest unlit stone lantern or hidden shrine, organically guiding the player without UI waypoints.  
* **2\. Morning Chorus (Dawn \+ Calm):** Shoreline frogs synchronize into a delicate four-voice pentatonic call-and-response sequence when the skiff glides quietly by without rapid propulsion.  
* **3\. Lantern Tide (Dusk \+ Calm):** Three to five paper wish lanterns drift peacefully along local current channels; deploying a player wish lantern into the flotilla prompts a warm harmonic chord swell and journal discovery log.  
* **4\. Raindrop Sanctuary (Rain weather):** Dense rain plinks create rhythmic surface rings where fish breach frequently; drifting smoothly may draw a rare translucent rain-koi to swim alongside the skiff.  
* **5\. Starlight Mirror (Midnight \+ Calm):** Water shimmer softens into a mirror reflecting night constellations; ringing the chime propagates wide silver standing rings that awaken faint distant bell responses.  
* **6\. Silver Mist Veil (Dawn \+ Rain):** Rolling mist softens visual distance while sharpening 3D HRTF spatial audio, allowing players to navigate by bell chimes toward warm lantern clearings.

# **4\. Layer 3B: All 10 Biome Signature Moments & Resonance Multipliers**

Each of the ten biomes features one dedicated regional signature moment available at all times. Matching specific atmospheric lenses unlocks an aesthetic "Resonance Multiplier" without locking baseline gameplay.

| Biome | Signature Moment (Works Anytime) | Resonance Bonus (Optional Flourish) |
| :---- | :---- | :---- |
| **Whispering Reeds** | **The Reed Pipe Breeze:** Gusts ripple channel reeds, chiming bamboo wind-posts in ascending pentatonic pitch sequence. | **Dawn or Dusk:** Warmer harmonic overtones resonate through the bamboo wind-posts. |
| **Lantern Cove** | **The Echoing Ring:** Unlit stone lanterns emit soft periodic 3D spatial audio pings to guide navigation. | **Midnight or Fireflies:** Glowing firefly trails arc between consecutive ring lanterns as they ignite. |
| **Mossy Shallows** | **Stepping-Stone Congregation:** Emerald frogs leap across mossy boulders in a cascading wave past the skiff. | **Dawn or Rain:** Frogs join into a gentle harmonic croak chorus instead of scattering. |
| **Willow Drift** | **Curtain of Leaves:** Weeping willow fronds shed an amber leaf flurry tracing current spirals. | **Dusk or Rain:** Resting beneath willow boughs creates a cozy low-pass rain audio baffle. |
| **Lotus Basin** | **The Unfurling:** Striking the chime ripples outward, opening lotus buds toward the Giant Lotus. | **Dawn or Fireflies:** Blooming buds release a golden pollen glow and rich musical swell. |
| **Silver Bend** | **Silver Run:** Silver dace breach downstream along the S-curve current like skipping stones. | **Jade or Rain:** Enhanced water clarity reveals the entire school weaving beneath the bow. |
| **Quiet Marsh** | **The Patient Heron:** A silhouetted wading heron perches on a hummock; slow gliding avoids startling it. | **Dawn or Calm:** Soft morning mist frames the heron, unlocking a serene stillness chime. |
| **Dragonfly Reach** | **Iridescent Halo:** Coming to a stop by sun-warmed cairns summons an orbiting halo of dragonflies. | **Jade or Calm:** Dragonflies orbit in tighter rings and readily perch on the boat's bow. |
| **Moonlit Inlet** | **Tidal Resonance:** At peak tidal turn, the Mirror Stone Torii hums and doubles chime echo range. | **Midnight or Calm:** A luminescent starlight pool ignites directly beneath the Torii arch. |
| **Cattail Hollow** | **Seed-Fluff Drift:** Warm downdrafts scatter silken white cattail fluff while frogs croak to chime tones. | **Dusk or Fireflies:** Fluff motes catch warm amber lantern illumination across the basin. |

# **5\. Stillness Encounters & Unified ScenarioDirector (src/scenarios.ts)**

The `ScenarioDirector` provides centralized arbitration across all ambient encounters and micro-vignettes, ensuring breathing room and zero sensory clutter.

## **Stillness Encounters System**

Stillness encounters reward passive observation when the boat rests undisturbed:

* **Velocity & Motor State:** Skiff velocity `< 10` units per second with Quiet Launch motor disengaged (`motorActive === false`).  
* **Stillness Window:** 8.0 to 12.0 continuous seconds without oar inputs (8s during Calm weather, 12s during Rain).  
* **Resolution Pool:** Selects biome-appropriate shy entities: The Resting Dragonfly (attaches to `BoatRenderer.getBowMountPoint()`), The Golden Undercurrent (giant koi gliding beneath the hull), The Gunwale Visitor (frog resting on wood trim), or The Drifting Wish (passing paper lantern).  
* **Reset & Cooldown:** Movement prompts natural despawns without fail states, entering a 45-second stillness cooldown.

## **ScenarioDirector Pacing & Priority Scoring**

* **Lifecycle States:** State transitions proceed cleanly through `IDLE` -\> `PRIMING` (3–5s buffer) -\> `ACTIVE` (20–60s duration) -\> `RESOLVING` -\> `COOLDOWN` (60–120s mandatory breathing room).  
* **Unified Priority Scoring:** Evaluates every 0.5s via `tick(dt)`. Chooses at most one Spotlight Event (either a Global Phenomenon or Biome Signature Moment) by factoring encounter novelty cooldowns and matching Resonance Multipliers. Two spotlight scenarios never run simultaneously.  
* **Configurable Diurnal Progression:** The optional `dayCycleEnabled` in `src/main.ts` supports 45s (Swift Flow), 90s (Standard Drift), and 180s (Deep Meditation) intervals per mood, allowing players to discover atmospheric resonances organically without opening debug panels.

## **Subsystem Integration Hooks**

* **`PondWorld` Callbacks:** Hooked via entity spawn hooks to stream ambient scenario actors (rain-koi, wading herons, paper lanterns) into existing spatial partition trees.  
* **`PondVfx` Emitters:** Controls particle density, mist alpha curtains, spore halos, and expanded chime ripples without disrupting base weather systems.  
* **`PondAudioEngine`:** Triggers contextual stems, low-pass rain filtering under willows, and spatial 3D audio pings for lantern sequences.  
* **Missions & Journal Discovery:** Emits non-intrusive observation events (`onScenarioWitnessed(id)`) whenever a scenario completes or a player engages with an emergent encounter, logging discoveries to the journal without breaking player flow.
