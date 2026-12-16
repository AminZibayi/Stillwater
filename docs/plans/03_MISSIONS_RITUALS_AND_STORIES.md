# **03 — Missions, Rituals & Drift-Bottle Stories**

Micro-Plan Implementation Spec & Progression Architecture for [Stillwater — Game Design & Enrichment Plan](./00_MASTER_PLAN.md)  
Repository Reference: [Stillwater GitHub](https://github.com/AminZibayi/stillwater)

# **1\. Mission Design Philosophy ("Invitations, Not Assignments")**

Stillwater rejects the anxiety mechanics of contemporary open-world games. Progression is modeled as quiet mindfulness rather than chore fulfillment.

* **Anti-Friction Tenets:** No active quest log pinned to the viewport, no glowing objective paths drawn over the water, no XP meters, no ticking clocks, and no failure states. A player cannot break, fail, or abandon an objective.  
* **Three Layer Architecture:**  
  * **Emergent Spatial Rituals (2–4 min):** Tactile micro-interactions rooted purely in the physics, lighting, and audio engines. Found organically without prior reading.  
  * **Drift-Bottle Mini-Stories (5–10 min):** Diegetic floating relics containing melancholic, evocative fragments of previous travelers. Each offers a gentle geographical riddle.  
  * **Illustrated Field Journal (Long-Term Progression):** An archival compendium that silently records observations, fauna interactions, weather phenomena, and sanctuary statuses without intrusive pop-ups.  
* **Diegetic Guidance Systems:**  
  * When a Drift-Bottle story is active in the player's journal, the skiff's brass compass needle (`#compassNeedle` in `src/ui.ts`) gains a faint golden glint whenever the boat's heading aligns within 25 degrees of the story target's focal point.  
  * As the skiff approaches within 1.5 world chunks (96 units) of the objective landmark, `Tone.Panner3D` emits an ethereal, resonant harmonic ping tuned to the biome’s key, blending imperceptibly into the water surface audio.  
* **Narrative Scope (Decided):** All Drift-Bottle notes remain poetic, detached observations (haikus, 2–3 line impressions, and fragmented field notes) with no unified overarching backstory or lore plotline.  
* **Zero Time/Weather Hard Gates (Decided):** Per the "Stage vs. Light" model, every spatial ritual and Drift-Bottle story is completable in ANY Time of Day and Weather. Matching times/weathers add optional atmospheric Resonance flourishes, never blocking completion.

# **2\. All 5 Spatial Ritual Systems**

## **1\) Harmonic Lantern Chains (Lantern Cove & Cross-Region)**

* **Mechanic:** Clusters of 3 to 4 tuned `StoneLantern` props, each assigned a discrete pentatonic pitch index (`pitchIdx` 0 through 4, mapping to C4, D4, E4, G4, A4).  
* **Interaction:** Ringing the boat chime (`Space` key) within 35 units of Lantern \#1 ignites its interior flame with a soft bloom. The lantern emits an outward circular water ripple accompanied by a directional audio echo pointing toward Lantern \#2.  
* **Resolution:** Rowing to each subsequent lantern within the sequence before the chime resonance decays (60-second grace window) completes the ascending pentatonic phrase. Upon completion, the cluster blooms in unified illumination, permanently marking the sector as a **Warm Sanctuary** (`lanternWarmth` set to 1.0, enabling a local ambient chime drone in `src/audio.ts`).

## **2\) Lantern Escort / Ferrying (Mossy Shallows, Cattail Hollow, Whispering Reeds)**

* **Mechanic:** Sheltered pockets in these biomes feature weathered, unlit Island Offering Altars built of wet river-slate.  
* **Interaction:** Players light a floating `WishLantern` using the `L` key. The player can either gently guide the lantern along the water using the bow wake and paddle wash, or click the lantern within 20 units to hoist it onto the skiff's bow perch.  
* **Resolution:** When a lit wish lantern drifts or is placed within 45 units of an unlit altar, water suction draws it into a tranquil circular orbit around the stone base. The altar brazier catches fire with a deep acoustic chime swell, logging a ritual completion event.

## **3\) Lotus Awakening (Lotus Basin)**

* **Mechanic:** Lotus Basin features closed floating flower buds arranged concentrically around a single Giant Center Lotus.  
* **Interaction:** Ringing the boat chime within 25 units of a closed bud triggers an unfurling vertex-shader animation over 2.5 seconds, accompanied by a crystalline singing-bowl harmonic.  
* **Resolution:** Awakening all 5 outer buds within a single visit causes the Giant Center Lotus to bloom outward. The blossom releases a gentle particle ring of golden petals across the water and plays a multi-voice warm major chord swell.

## **4\) Acoustic Harmony / Morning Chorus (Mossy Shallows, Quiet Marsh, Cattail Hollow)**

* **Mechanic:** Expansive lily pad beds host colonies of resting frogs. Each frog has an acoustic detection circle (radius 22 units) and an optical wake sensor.  
* **Interaction:** Entering the chorus zone requires absolute hydrodynamic patience: forward speed must stay below 25 units/second with the electric trolling motor toggled off. Moving too fast or using the motor triggers a sequence of startled frog splash animations (`frogLeaped++`).  
* **Resolution:** Gliding clean through the patch to the open water on the opposing side without causing a single frog to jump completes the Chorus observation, unlocking the "Silent Oar" field note.

## **5\) Stillness Encounters (All 10 Biomes)**

* **Mechanic:** Each of the 10 macro-biomes features a signature resting landmark (such as a sun-warmed cairn, a low-hanging mossy willow branch, or a half-submerged log).  
* **Interaction:** Bringing the skiff to a complete stop (speed \< 10 units/second, trolling motor disengaged) within 30 units of the landmark initiates an internal timer.  
* **Resolution:** Maintaining total stillness for 8 to 12 consecutive seconds triggers a shy fauna arrival. A turquoise dragonfly settles onto the skiff's bow prow, a golden koi breaches smoothly alongside the oar, or a grey heron steps deliberately from the reeds. The screen edges soften with a subtle sepia vignette while the sighting is recorded.

# **3\. Complete Catalog of All 10 Drift-Bottle Mini-Stories**

| \# | Biome Anchor | Bottle Title | In-Game Postcard Note | Objective & Interaction | Keepsake Stamp Unlocked |
| :---- | :---- | :---- | :---- | :---- | :---- |
| 01 | Whispering Reeds | The Bamboo Flute | "Dropped my reed flute where the channel bends narrow. The wind still plays it when a boat passes slow." | Row gently through a narrow Whispering Reeds channel so three hollow bamboo wind-posts chime in succession. | Tied Reed Flute |
| 02 | Lantern Cove | Three Quiet Bells | "My grandfather lit the three stones of Lantern Cove every autumn. Ring the eastern stone first and listen for the answer." | Complete the 3-lantern Harmonic Chain sequence inside Lantern Cove in ascending order. | Three-Flame Crest |
| 03 | Mossy Shallows | A Light for the Stones | "Leave a single paper light beside the mossy stepping-stones—the frogs like the warmth after dark." | Ferry or release a lit WishLantern so it settles beside the Mossy Shallows offering rock altar. | Moss Stone & Candle |
| 04 | Willow Drift | Under the Green Curtain | "If you stop rowing beneath the weeping willows and let the eddy turn you once, the golden fish will come say hello." | Drift into a Willow Drift canopy cove and hold complete stillness for 10 seconds to summon the Golden Koi. | Weeping Willow Frond |
| 05 | Lotus Basin | Before Sunrise | "Ring once where the buds sleep tight. Five petals wake the heart of the basin—brightest at dawn, gentle at any hour." | Ring your chime across 5 closed lotus buds in Lotus Basin to bloom the Giant Center Lotus (works in any Time/Weather; Dawn adds golden resonance). | Open White Lotus |
| 06 | Silver Bend | Downstream Together | "We folded paper boats at Silver Bend and let the river carry them past the brass buoy. Send one down for me." | Deploy a lit WishLantern into the Silver Bend current and escort it as it drifts past the brass bell buoy. | Brass River Buoy |
| 07 | Quiet Marsh | The Still Watcher | "There is a grey heron who owns the old boardwalk in Quiet Marsh. Only the quietest oar gets close enough to nod." | Glide silently (speed \< 25 u/s, motor off) past the submerged boardwalk ruins without startling the heron. | Wading Heron Silhouette |
| 08 | Dragonfly Reach | Sun-Warmed Cairn | "Rest your oar by the flat cairn stones in Dragonfly Reach. If your hands are still, one will mistake your bow for a reed." | Execute a Stillness Encounter beside the reach cairn until an Azure Dragonfly settles onto the boat prow. | Azure Dragonfly |
| 09 | Moonlit Inlet | Echo Between the Stones | "Row between the twin stones of Moonlit Inlet and ring once. The water remembers the note longer there." | Pass beneath the Mirror Stone Torii in Moonlit Inlet and ring your chime (works in any Time/Weather; Midnight ignites the starlight moon-pool). | Crescent Torii |
| 10 | Cattail Hollow | Where Lanterns Gather | "Every wish lantern lost to the wind eventually finds the hollow stump in Cattail Hollow. Add one more to the nest." | Ferry a lit WishLantern directly into the hollow stump root shrine within Cattail Hollow. | Woven Reed Nest |

# **4\. The Illustrated Field Journal**

The Illustrated Field Journal replaces the basic `PondJournalStats` HUD counter in `src/ui.ts` with an archival drawer interface (`#journalDrawer`). When opened via the HUD ribbon or hotkey (`J`), the drawer slides up as an ink-wash paper parchment with 3 distinct tabs.  
**Read-Only Journal Scope:** The Field Journal functions strictly as a read-only sketchbook, postcard archive, and Sanctuary Chart. Cosmetic costumes, boat skins, and craft switching are **not** performed within the Journal UI; all outfitting and craft selection are restricted exclusively to physical Boathouse/Pier landmarks.

```
+-----------------------------------------------------------------------+
|  [TAB 1: FIELD NOTES]    [TAB 2: POSTCARDS]    [TAB 3: SANCTUARY]  (X)|
|-----------------------------------------------------------------------|
|                                                                       |
|   +---------+  +---------+  +---------+  +---------+                  |
|   | SIGHT   |  | SIGHT   |  | SIGHT   |  | SIGHT   |                  |
|   | STAMP   |  | STAMP   |  | STAMP   |  | STAMP   |                  |
|   |   #01   |  |   #02   |  |   #03   |  |   #04   |                  |
|   +---------+  +---------+  +---------+  +---------+                  |
|   Azure        Golden Koi   Wading       Silent                       |
|   Dragonfly                 Heron        Frog                         |
|                                                                       |
|   "Its wings beat faster than ripples, settling only when you rest."  |
|                                                                       |
+-----------------------------------------------------------------------+
```

## **Tab 1: Field Notes (16 Observational Sightings)**

The field notes track 16 distinct phenomena (10 biome-linked fauna/props \+ 6 weather/time states). Undiscovered sightings appear as charcoal silhouette stamps with faint coordinates. Once witnessed, they resolve into an ink-wash illustration accompanied by a field entry:

* **01\. Azure Dragonfly:** Bow perch confirmed during quiet stillness.  
* **02\. Golden Koi:** Gilded scales breaching the surface under weeping willows.  
* **03\. Wading Heron:** Solitary hunter standing motionless among marsh boardwalk pilings.  
* **04\. Bullfrog Chorus:** Unstartled frog colonies resting upon broad pads.  
* **05\. River Otter:** Playful wake swimmer trailing the skiff at moderate speeds.  
* **06\. Giant White Lotus:** Centerpiece bloom witnessed in full petals.  
* **07\. Brass Bell Buoy:** River navigation aid tolling with current swells.  
* **08\. Submerged Torii Gate:** Ancient granite lintels visible beneath calm water.  
* **09\. Bamboo Wind-Post:** Chimes sounding in deep reeds under gentle breeze.  
* **10\. Offering Cairn:** Balanced slate stones stacked beside shallow sandbars.  
* **11\. Dawn Over Water:** The first amber rays breaking across morning river mist.  
* **12\. High Sun Shimmer:** Solar caustic patterns dancing along clear sandy bottoms.  
* **13\. Twilight Amber:** Lanterns flickering against violet evening sky.  
* **14\. Midnight Mirrored:** The sky and water merging into deep indigo starlight.  
* **15\. Gentle Rainfall:** Concentric ring patterns drumming across the pond surface.  
* **16\. River Fog:** Drifting through pockets of dense, soft white mist.

## **Tab 2: Drift-Bottle Postcards**

Displays all 10 found Drift-Bottle letters. Selecting an entry shows the weathered paper note and reveals the unlocked Keepsake Stamp. Active stories display a faint compass needle icon indicating that diegetic tracking is active.

## **Tab 3: Sanctuary Chart**

A minimalist ink-wash cartographic overview centered on the Boathouse at coordinate `(0, 0)`. Discovered macro-biomes are rendered as brushwork washes. Completed ritual altars and lit lantern chains appear as soft, pulsing amber dots. The chart displays no player markers, no waypoint lines, and no GPS telemetry, honoring traditional dead-reckoning navigation.

## **Unlockable Audio Keepsakes**

Collecting Keepsake Stamps in the Field Journal unlocks new timbres for the boat chime (`Space` key) inside `src/audio.ts`:

* **3 Stamps Unlocked:** *Bamboo Wind Chime* (hollow, woody resonant timbre).  
* **6 Stamps Unlocked:** *Tibetan Singing Bowl* (deep sustained metallic tone with rich sub-harmonics).  
* **10 Stamps Unlocked:** *Warm Kalimba* (delicate, plucked acoustic tine resonance).

# **5\. Persistence Schema (`src/persistence.ts`)**

All game state, journal discoveries, boat customization, and aggregate movement metrics serialize into a single versioned JSON payload stored under `localStorage.getItem("stillwater_save_v1")`.

```
export interface StillwaterSaveV1 {
  version: 1;
  timestamp: number;
  litSanctuaries: string[];        // Array of landmark IDs (e.g., ["lantern_cove_altar", "lotus_basin_center"])
  discoveredBiomes: string[];      // Array of biome names visited (e.g., ["Whispering Reeds", "Quiet Marsh"])
  completedRituals: string[];      // Completed spatial ritual IDs
  bottlesFound: string[];          // IDs of drift bottles collected from water
  bottlesCompleted: string[];      // IDs of drift bottle stories fulfilled
  activeBottleId: string | null;   // Currently tracked story for compass shimmer/audio pings
  journalStamps: string[];         // Unlocked stamp keys across field notes & postcards
  unlockedCostumes: string[];      // Cosmetology unlocks
  equippedCostume: string;
  unlockedBoatSkins: string[];     // Wood finish variants (Cedar, Driftwood, Lacquer)
  equippedBoatSkin: string;
  boathouseRestored: boolean;      // Pier repairs completed
  quietLaunchUnlocked: boolean;    // Standalone Quiet Launch hull status
  activeCraft: 'skiff' | 'quiet_launch';
  unlockedChimes: string[];        // ["default_bell", "bamboo_chime", "singing_bowl", "warm_kalimba"]
  equippedChime: string;
  stats: {
    totalDistanceM: number;        // Total distance rowed in meters
    totalStillnessSec: number;     // Aggregate seconds spent completely motionless
    wishLanternsReleased: number;  // Total lanterns sent drifting with 'L'
    frogsLeaped: number;           // Accidental scare events
    fishBreached: number;          // Koi sightings recorded
    dragonfliesPerched: number;    // Bow-perch events triggered
  };
}
```

## **Save System Utilities & Reset Mechanism**

* **Autosave Pipeline:** The state automatically serializes to `localStorage` upon completing any ritual, picking up a drift bottle, witnessing a fauna encounter, or docking at the Boathouse pier.  
* **Reset Journey Option:** To ensure accessibility for fresh play sessions, a discreet, unstyled text button labeled `"Reset Journey"` is located at the bottom of the Settings panel (`#settingsModal`). Clicking triggers a confirmation prompt (*"Allow the current to wash your journal clean?"*). Confirmation clears `stillwater_save_v1` and reloads the canvas without residual state.
