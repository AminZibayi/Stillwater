# **04 — Costumes, Boat Skins & Quiet Launch (Motor Boat)**

*Technical implementation micro-plan for cosmetic personalization, procedural rendering extensions, and vintage acoustic motor propulsion in [Stillwater](https://github.com/AminZibayi/stillwater). Part of the master architecture defined in [Stillwater — Game Design & Enrichment Plan](./00_MASTER_PLAN.md).*

# **1\. Core Progression Rule & Wardrobe UX**

## **Strict Run-1 Rule**

Every player starts on the water with the canonical baseline: the Slate-Blue Sweater rower and the Terracotta Skiff. There are zero pre-unlocked outfits, hull alterations, or mechanical assists on Run 1\. This preserves the foundational atmosphere—a vulnerable, solitary rower learning the lake’s currents by hand. Alternate aesthetics and propulsion upgrades are earned strictly through mindful interaction, environmental observation, and narrative discovery across subsequent voyages.

## **How Players Swap Wardrobe & Hull**

Cosmetics are anchored to physical world discovery rather than transactional menus:

* **Wardrobe Access (Decided):** Swapping Character Costumes, Boat Skins, and switching between the Rowboat Skiff and the Quiet Launch is restricted EXCLUSIVELY to physical Boathouse and Outpost Pier landmarks. There is no on-the-fly swapping from the Field Journal, reinforcing physical presence and making docking at a pier a quiet, tangible ritual. Locked items appear as quiet inked silhouettes with poetic unlock clues at the pier.  
* **Live BoatRenderer Pier Preview (Decided):** Do NOT use separate static SVG icons for wardrobe previews. Because Wardrobe access happens exclusively while docked at a Boathouse or Outpost Pier, hovering or selecting costumes, boat skins, or the Quiet Launch in a clean swatch-and-label list live-previews directly on the moored `BoatRenderer` in the pond (or snapshots `BoatRenderer` via PixiJS v8 `app.renderer.extract` for grid thumbnails and darkened locked silhouettes). This guarantees zero visual drift as boat/rower graphics evolve.

# **2\. Complete Catalog of All 10 Character Costumes**

In `src/boatRenderer.ts`, the player character is rendered procedurally via four distinct draw groups: `gUnder` (seated legs/bench interface), `torsoGroup` (`torsoGfx`), `headGroup` (`headGfx`), and dual 2-bone inverse kinematic arm chains (`drawArmAndHand`). By refactoring hardcoded color constants (`SWEATER`, `SWEATER_FAR`, `CREAM`) into a modular `RowerCostume` schema within `src/cosmetics.ts`, costumes modify both color matrices and procedural vector geometry.

| \# | Costume Name | Palette (Torso / Accent) | Silhouette & Renderer Detail (headGroup / torsoGroup) | Unlock Milestone (Never Run 1\) |
| :---- | :---- | :---- | :---- | :---- |
| 1 | **Classic Rower** *(Default)* | Slate Blue (`#4F769D`) / Cream (`#EEECE2`) | Clean rounded sweater linework, exposed cream neck base, smooth unadorned head silhouette. | Available from start (Run 1 baseline). |
| 2 | **Rainfarer Slicker** | Ochre Yellow (`#D8A43A`) / Deep Navy (`#24384D`) | Glossy oilskin rain hood drawn over `headGroup` with peaked visor; raised storm collar enclosing `torsoGroup`. | Sail through Rain for 5 cumulative minutes and witness 3 fish breaching in rain. |
| 3 | **Dawn Naturalist** | Moss Green (`#5A7D5E`) / Straw (`#E6D3A3`) | Wide-brimmed woven straw sunhat attached to `headGroup` with trailing ribbon; pocketed field vest on `torsoGroup`. | Complete 5 Field Journal wildlife observations. |
| 4 | **Lantern Keeper** | Deep Indigo (`#2C3558`) / Amber Trim (`#F0B85A`) | Draped shoulder capelet over torso; 2-segment ribbon scarf pinned behind `torsoGroup` that drifts dynamically with boat velocity. | Light 15 Stone Sanctuaries or complete 3 Harmonic Lantern Chains. |
| 5 | **Autumn Wanderer** | Warm Rust (`#B5583B`) / Oatmeal (`#E8DFCE`) | Chunky ribbed beanie capping `headGroup`; thick knitted cowl/scarf tucked neatly inside sweater neckline. | Complete 3 Drift-Bottle stories. |
| 6 | **Lotus Weaver** | Soft Sage (`#7B9C88`) / Petal Pink (`#E8B4BC`) | Open vest over cream inner sleeves; miniature single-petal lotus blossom accessory nestled behind the ear on `headGroup`. | Bloom the Giant Center Lotus in Lotus Basin. |
| 7 | **Marsh Guide** | Peaty Olive (`#4E5742`) / Charcoal (`#282E26`) | Broad-brimmed dark waxed canvas hat tilted forward; rolled forearm cuffs on the IK arm graphics. | Complete the Quiet Marsh heron sighting without startling it. |
| 8 | **Silver Angler** | Mist Grey (`#7A8B99`) / Seafoam (`#B8D4D1`) | Soft-slouched fisherman knit cap on `headGroup`; diagonal canvas satchel strap drawn across `torsoGroup`. | Witness 15 breaching fish and complete Silver Bend's Drift-Bottle story. |
| 9 | **Moonlit Robe** | Pale Silver-Cream (`#DCDFE4`) / Starlight Gold (`#F4E2B8`) | Flowing wide-sleeve mantle; outer edge receives a subtle rim-light shader boost when rowing through Midnight or Moonlit Inlet. | Experience all 4 Time-of-Day moods in a single natural day cycle. |
| 10 | **Cattail Hermit** | Warm Bark (`#7A563E`) / Cream Fluff (`#F2EFE6`) | Heavy woven traveler's poncho with organic uneven hem trailing over `gUnder`; hooded cowl framing face. | Complete all 10 Drift-Bottle stories (100% narrative completion keepsake). |

# **3\. Complete Catalog of All 10 Boat Skins**

The skiff in `src/boatRenderer.ts` is constructed from stacked geometry layers: `HULL_TERRACOTTA`, `HULL_INTERIOR`, `HULL_RIM`, `BENCH_WOOD`, `OAR_WOOD`, interior structural ribs, horizontal sheer plank seams, and prow/stern accent endpoints. Boat skin definitions provide complete replacement palettes along with procedural decorative geometry hooks.  
**Scope:** These 10 Boat Skins apply exclusively to the Rowboat Skiff. The late-game Quiet Launch is a distinct standalone hull with its own dedicated silhouette and finish.

| \# | Boat Skin Name | Palette (Hull / Rim / Oar) | Geometry & Accent Detail | Unlock Milestone (Never Run 1\) |
| :---- | :---- | :---- | :---- | :---- |
| 1 | **Terracotta Skiff** *(Default)* | Terracotta (`#C97250`) / Warm Peach (`#E8B59A`) / Oak (`#CF9A66`) | Classic curved editorial wooden skiff with single horizontal plank seam and exposed timber bench. | Available from start (Run 1 baseline). |
| 2 | **Cedar & Brass Skiff** | Deep Walnut-Cedar (`#6E3F28`) / Burnished Brass (`#D8A852`) / Dark Walnut (`#8C583A`) | Polished brass gunwale strip along rim edge; small machined brass bow cleat at prow tip. | Light 10 Stone Sanctuaries. |
| 3 | **Birchbark Canoe** | Pale Birch (`#E6DEC8`) / Bark Ink (`#4A3A2C`) / Ash Wood (`#D4C29A`) | Upturned knife-edge bow and stern profiles; hand-inked vertical lash stitches procedural along the outer rim. | Discover all 10 macro-biomes on the Sanctuary Chart. |
| 4 | **Lotus Barge** | Jade Lacquer (`#3E6B62`) / Gold Leaf (`#E6C473`) / Bamboo (`#C9B87A`) | Slightly broader flat bow geometry; fitted with a hanging prow lantern socket that gives permanent ambient `lanternWarmth = 0.28`. | Release 10 Wish Lanterns and complete 2 Lantern Escort rituals. |
| 5 | **Paper-Folded Skiff** | Origami Cream (`#F2EFE4`) / Soft Fold Grey (`#C4BFB0`) / Pale Cedar (`#D8C49E`) | Crisp, faceted angular polyline contours on outer hull; leaves a delicate silver-cream tinted wake ribbon. | Complete 5 Drift-Bottle stories. |
| 6 | **Willow Drift-Skiff** | Weathered Sage Wood (`#6A7B68`) / Pale Lichen (`#B5C2AD`) / Driftwood (`#9E8E78`) | Soft weathered wood grain; two miniature trailing willow sprigs anchored to stern waterline with soft secondary motion. | Trigger 3 Stillness Encounters across any biomes. |
| 7 | **Midnight Lacquer** | Obsidian Indigo (`#1E2738`) / Moonlight Silver (`#C6D4E6`) / Ebony (`#3A4559`) | Mirror-gloss lacquer; faint specular reflection line rendered along the waterline boundary in night lighting. | Ring the chime beneath Moonlit Inlet's Mirror Stone Torii (works in any Time/Weather). |
| 8 | **River Runner (Silver Bend)** | Slate Teal (`#496E78`) / Polished Copper (`#C97E56`) / Long Ash Oar (`#D1B88E`) | Elongated, hydro-tapered bow curve; thin copper racing pinstripe running horizontally along lower chine. | Drift 2,000m cumulative distance in Silver Bend or via Auto-Drift. |
| 9 | **Sunlit Reed Boat** | Golden Woven Reed (`#C8A962`) / Twine Brown (`#7A5B34`) / Split Bamboo (`#BFA463`) | Layered parallel horizontal reed-lash line textures; tapered upturned papyrus-style prow. | Complete Whispering Reeds & Cattail Hollow Drift-Bottle stories. |
| 10 | **Heirloom Conservatory Skiff** | Deep Crimson-Mahogany (`#7D332B`) / Antique Brass (`#E0B866`) / Inlaid Maple (`#DFC394`) | Hand-painted gold botanical vine filigree along plank seam; polished miniature brass bell mounted on the bow deck. | Complete all 16 Illustrated Field Journal entries. |

# **4\. Standalone Faster Craft Specification: The Quiet Launch**

## **Core Design Philosophy**

A standard loud outboard motor would sever Stillwater’s bond with peace, acoustic intimacy, and meditative presence. The motorized vessel is conceived not as a gasoline engine, but as a vintage, whisper-quiet electric/brass-tiller propulsion system earned exclusively in the late game. It honors the player’s time during long open-lake transits while amplifying the value of cutting the engine to glide into silence.

## **Aesthetic & Renderer Specification (`src/boatRenderer.ts`)**

* **Stern Mount:** A compact burnished brass cylindrical motor housing mounted at `sternX = -41` with an articulated brass steering tiller arm and a tiny submerged twin-blade propeller disc.  
* **Rower Pose Integration:** When propulsion is engaged, the oar rests horizontally along the gunwale (reusing the relaxed geometry from the `holdingLantern` pose state). The rower’s aft IK hand drops naturally to rest atop the brass tiller handle, while the torso reclines slightly into a relaxed cruising posture.  
* **VFX Enhancements (`src/vfx.ts`):** Produces a wider, cream-toned V-shaped displacement wake accompanied by a fine stream of microscopic cavitation bubbles emanating directly behind the propeller hub. Generates zero exhaust smoke or toxic particulates.

## **Physics & Handling Specification (`src/rowing.ts`)**

* **Propulsion Mechanics:** Engaging throttle applies smooth, continuous axial thrust aligned with boat heading, bypassing the rhythmic surge-and-decay cadence of manual rowing strokes.  
* **Velocity Metrics:** Steady-state cruising speed scales to 1.65x–1.85x normal manual catch velocity.  
* **Inertial Glide:** Features a reduced drag coefficient during coasting: releasing throttle does not snap the boat to a stop, but yields a long, glassy glide that preserves directional momentum.  
* **Current Navigation:** Possesses sufficient low-end torque to smoothly traverse the lateral river drift of Silver Bend and Whispering Reeds without hydrodynamic instability.

## **Audio Specification (`src/audio.ts`)**

* **Tone Synthesis:** Synthesized using a dedicated Tone.js instrument utilizing low-pass filtered sine and triangle harmonics centered at a deep 65–95 Hz fundamental.  
* **Dynamic Modulation:** Low-pass filter cutoff frequency and subtle flutter modulate with throttle input (`0.0` to `1.0`), blended with gentle pink-noise water churn.  
* **Acoustic Restraint:** Completely free of abrasive high frequencies, buzzing, or ignition pops. Releasing the throttle executes an exponential low-pass sweep down to absolute silence over 0.8 seconds.

## **The Signature Gameplay Trade-Off ("Speed vs. Stillness")**

Speed carries an ecological footprint in Stillwater. Operating the whisper motor shifts the ecosystem balance:

* **Throttle Active (`throttle > 0.15`):** The ambient mechanical hum broadens the alertness radius of all aquatic fauna by 2.2x. Marsh frogs dive into the water early, wading herons take flight at greater distances, surface-skimming dragonflies will not land on the prow, golden koi seek shelter in deep reeds, and passive Stillness Encounters are paused.  
* **Cutting the Throttle:** The moment the player cuts power, the motor hushes instantly and the hull glides forward on inertia alone. Fauna immediately re-enter their unperturbed behavior states. This establishes the game's signature traversal cadence: *power across wide channels at speed, release the throttle, and drift silently into hidden coves.*

## **Unlock Path (Strict Late-Game Milestone)**

The craft cannot be unlocked early or by chance. It requires restoring the Sunken Boathouse at `(0, 0)`, which unlocks only upon achieving two late-game milestones:

1. Rekindling **15 or more Stone Sanctuaries** across the macro-biomes.  
2. Uncovering and reading **3 or more complete Drift-Bottle Stories**.

## **Locked Architecture Decision**

* **Standalone Hull (Decided):** The Quiet Launch is a distinct, standalone vintage brass-and-mahogany electric launch hull docked permanently at Boathouse and Outpost Pier landmarks once unlocked. It is NOT skin-compatible with the 10 Rowboat Skiff skins—it has its own dedicated craft silhouette (broader transom stern, brass tiller arm, curved polished-wood deck, compact brass stern prop) while remaining fully compatible with all 10 Character Costumes.  
* **Switching Craft:** Players row up to any Boathouse or Outpost Pier and moor to swap between their customized Rowboat Skiff and the Quiet Launch.
