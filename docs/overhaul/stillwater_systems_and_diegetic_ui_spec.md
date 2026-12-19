# Stillwater — Systems, Diegetic UI & Asset Overhaul Spec

Companion technical and visual specification to `stillwater_vignettes_and_puzzle_bible.md`, translating all sixteen locked design decisions (`D-01`–`D-08`, `U-01`–`U-06`, `W-01`–`W-02`) into concrete mechanics, UI architecture, and an artwork production manifest.

## 1. Sequential Stamp Numbering & Journal Architecture (`U-01`–`U-05`)

### Clean 3×3 + 1 Stamp Order

To eliminate confusing non-sequential numbers (`01, 06, 09`), re-index the **10 Stamps** sequentially by Arc in the Journal's **Postcards** tab (keeping existing PNG asset paths mapped in `DRIFT_BOTTLE_CATALOG`):

| Display # | Arc | Canonical Unified Name (`U-01 A`) | Water | Existing Stamp Asset | 
| ----- | ----- | ----- | ----- | ----- | 
| **01** | Arc I · Bellmaker | The Tied Reed Flute | Whispering Reeds | `01_tied_reed_flute.png` | 
| **02** | Arc I · Bellmaker | The Brass River Buoy | Silver Bend | `06_brass_river_buoy.png` | 
| **03** | Arc I · Bellmaker | The Crescent Torii | Moonlit Inlet | `09_crescent_torii.png` | 
| **04** | Arc II · Paper Fleet | The Moss Stone Candle | Mossy Shallows | `03_moss_stone_candle.png` | 
| **05** | Arc II · Paper Fleet | The Woven Reed Nest | Cattail Hollow | `10_woven_reed_nest.png` | 
| **06** | Arc II · Paper Fleet | The Weeping Willow Frond | Willow Drift | `04_weeping_willow_frond.png` | 
| **07** | Arc III · Naturalist | The Wading Heron | Quiet Marsh | `07_wading_heron.png` | 
| **08** | Arc III · Naturalist | The Azure Dragonfly | Dragonfly Reach | `08_azure_dragonfly.png` | 
| **09** | Arc III · Naturalist | The Open White Lotus | Lotus Basin | `05_open_white_lotus.png` | 
| **10** | Finale · Convergence | The Three-Flame Crest | Lantern Cove | `02_three_flame_crest.png` | 

### 3-State Stamp Visual Progression (`U-02 A`)

* **Undiscovered**: Dark ink silhouette of the stamp + label `01 · Whispering Reeds` (no hint text, locked postcard quote).

* **Bottle Found (`bottlesFound` only)**: Uninked sepia/line-art outline of the stamp + canonical name + full Bottle Letter quote + subtle dashed seal ring (`Unsealed`).

* **Stamp Earned (`bottlesCompleted`)**: Full-color hand-inked seal + crisp stamped frame + `"Sealed"` mark.

### Distinct Feedback Channels (`D-01 B`)

| System | Sensory Feedback | Journal Home | 
| ----- | ----- | ----- | 
| **Global Phenomena** (4–6 Hour/Weather sightings) | Soft watercolor mist/light shift + quiet sketchbook pencil/ink rustle (no banner, no golden mote) | **Field Notes** tab | 
| **Spatial Rituals** (*Silent Oar, Still Water, Lotus Awakening, Lantern Chain, Current Dance*) | World-state bloom/ripple + gentle harmonic chord; first discovery shows a subtle unboxed italic title; repeats stay purely diegetic | **Pond Arts** section (new quiet sub-section in Field Notes or 4th tab) showing discovered arts & finite world counts (e.g., bloomed lotus altars) | 
| **Drift-Bottle Stamps** (Centerpiece) | Signature **Water-Reflection Stamp** ceremony on the pond + golden mote arc into Journal + unified Stamp name | **Postcards** tab (grouped visually into 3 Arcs + Finale) | 

### Strict In-Game Glossary (`U-05 A`)

Enforce one canonical term across all HUD, Journal, Guide, and Wardrobe strings:

* **Waters** (never "biomes") · **Shrines** (stone tōrō lanterns—never "lanterns") · **Wish Lanterns** (carried/released paper lights) · **Phenomena** (Hour/Weather sightings) · **Rituals / Pond Arts** (hidden spatial feats) · **Stamps** (Drift-Bottle seals).

## 2. Harmonic & Rhythmic Audio Engine (`D-05 A+B`)

Move `src/audio.ts` from random pitch indices to a unified *Journey / ABZÛ*-inspired musical engine on Tone.js:

### Shared Pulse Grid & Scale Modulation

* **Master Transport**: Gentle, breathing pulse at **66 BPM** (4/4 bar ≈ 3.64s).

* **Related Modal Scales by Water** (all sharing closely related diatonic pitches so crossing biome borders modulates seamlessly with zero jarring clash):

  * *Lantern Cove / Lotus Basin*: **D Major Pentatonic** (`D4, E4, F#4, A4, B4, D5`)

  * *Whispering Reeds / Dragonfly Reach*: **A Mixolydian / Pentatonic** (`A3, B3, D4, E4, F#4, A4`)

  * *Silver Bend / Mossy Shallows*: **G Lydian Pentatonic** (`G3, A3, B3, D4, F#4, G4`)

  * *Willow Drift / Cattail Hollow*: **E Minor Pentatonic** (`E3, G3, A3, B3, D4, E4`)

  * *Quiet Marsh / Moonlit Inlet*: **B Dorian** (`B3, D4, E4, F#4, A4, B4`)

* **Gentle Input Quantization**: Player Chimes (`Space`), Shrine echoes, Brass Buoy 3-beat tolls, and frog/heron calls quantize softly to the next 8th-note or 16th-note pulse (capped at ≤110ms delay so input always feels responsive) and pull chord tones from the active Water's scale.

### Three Evolving Regional Stems

Each Water crossfades musical layers based on its local **Light Awakening Ratio** (`litShrines / totalShrines`):

1. **Layer 0 — Hushed / Dark (`0%`)**: Natural water lap, distant breeze, and a barely-there low root drone.

2. **Layer 1 — Stirring (`1%–60%`)**: Soft sparse plucked intervals (kalimba / bamboo / harp harmonics) synced to the pulse grid.

3. **Layer 2 — Awakened (`>60%` or Region Complete)**: Warm harmonic string/glass pad swell + responsive wildlife chorus that harmonizes with your Chime.

## 3. Light Ecology, Finite Lanterns & World Scale (`D-06 A–D`)

### Light Ecology (Dark vs. Awakened Waters)

* **Dark / Unlit Waters**: Dimmer water reflections, **35% wildlife density** (frogs, breaching fish, dragonflies stay scarce), dormant signature props, and Layer-0 hushed audio.

* **Awakened Waters**: Lighting Shrines expands warm golden glow pools, lifts local wildlife density to **100%**, activates vivid **Biome Moments**, and reveals subtle puzzle cues (such as submerged stones or current ribbons).

### Earned Shrine Lighting & Region Chain

* Shrines no longer ignite passively on brush-by. Each Shrine wakes via a quick, tactile micro-act matching its Water:

  * **Acoustic Shrines** (*Cove, Reeds, Bend, Inlet*): Ring your Chime within its stone halo to answer its dim pulse.

  * **Offering Shrines** (*Shallows, Hollow, Willow*): Float a Wish Lantern into its warm ring.

  * **Stillness Shrines** (*Marsh, Reach, Basin*): Pause gently beside the stone for 2.5 seconds.

* **Region Awakening**: Lighting a Water's core Shrines (e.g., 3 Shrines in that Water) sends a visible **golden firefly/current thread** drifting toward the nearest darkened neighboring Water, naturally guiding exploration without quest markers.

### Finite Carried Wish Lanterns

* The skiff carries **3 Wish Lanterns** visually resting on the bow (diegetic stack—no numeric HUD badge needed).

* Releasing a lantern (`L`) removes one from the bow; gliding past any **lit Shrine** or **Pier** gently replenishes your stack back to 3 with a warm paper-lantern chime.

### Expanded Pond Scale & Quiet Launch Role

* Expand the closed-loop torus from `12×6` to **`16×8`** (or increase `CHUNK_SIZE` by \~30% while keeping 10 cohesive Waters) so journeys between Waters feel genuinely spacious and meditative.

* **The Quiet Launch** (unlocked upon Boathouse Restoration: 15 lit Shrines + 3 Stamps):

  * Cuts effortlessly upstream against **Silver Bend's swift S-curve current** and **Breeze** headwinds, making cross-pond travel and Arc I/II backtracking joyful.

  * Its gentle electric hum startles shy marsh wildlife (*The Wading Heron*), keeping the **Rowboat Skiff** essential for stealth and stillness puzzles.

## 4. Organic Onboarding & Tool Unlock Curve (`D-07 A`)

At second 1 of a fresh journey, the HUD is nearly empty—only **Rowing**, **Zen Mode**, and **Help**. Every tool enters organically through the world:

| Order | Tool / Control | How It Unlocks | Diegetic Introduction | 
| ----- | ----- | ----- | ----- | 
| **1** | **Rowing** | Start (`t = 0`) in Lantern Cove (static **Dusk**, **Still**) | Gentle fading water hint; zero clutter | 
| **2** | **Water Bell (Chime)** | Glide up to Lantern Cove's first Stone Shrine | Bronze bell glint on the shrine plinth; first chime lights it | 
| **3** | **Wish Lanterns (3 carried)** | Return to or glide past the Origin Boathouse | Three paper lanterns appear on your bow | 
| **4** | **Journal, Chart & Compass** | Leave Lantern Cove into your first neighboring Water | Compass medallion & Journal icon fade in softly | 
| **5** | **Fixed Stone Sundials** | Discover any **Outpost Pier** | Physical stone sundial beside the dock lets you turn the Hour locally | 
| **6** | **Fixed Shrine Weather-Vanes** | Awaken your second Water | Physical brass-and-ink wind-vane at key Shrines lets you shift Weather locally | 
| **7** | **The Quiet Launch** | Restore Boathouse (15 lit Shrines + 3 Stamps) | Boathouse repairs visually; electric launch moors in the slip | 
| **8** | **Portable Water-Ink Clock** | Complete **Arc I** (*The Bellmaker's Score*) | Hand-painted circular Clock medallion joins the HUD for open-water Hour shifts | 
| **9** | **Portable Weather Glass** | Complete **Arc II** (*The Paper Fleet*) | Hand-painted Weather Glass medallion joins the HUD for open-water Weather shifts | 

## 5. Diegetic UI Overhaul (`D-08 B`, `U-06 A`, `W-01 A`, `W-02 A`)

### 1. Painted Water-Ink Clock & Weather Glass (`D-08 B`)

* **Retire the rectangular Hour/Weather boxes** inside the Settings drawer (Settings shrinks cleanly to **Audio Mix**, **Language**, and **Reset Journey**).

* **Water-Ink Clock** (compact bottom-left or top-right medallion once unlocked; expands gently into a hand-painted circular watercolor dial on click/hover):

  * Four painted quadrants: **Dawn** (rose horizon), **Jade** (sunlit leaf), **Dusk** (amber lantern), **Midnight** (indigo crescent).

  * Drag the inked brass hand or tap any quadrant to smoothly crossfade the pond's light, reflections, and harmonic key.

  * Also includes a subtle **Passing of the Hours** toggle ring (optional continuous cycle).

* **Weather Glass** (paired painted circular barometer/wind-wheel):

  * Four hand-inked icons around the glass rim: **Still** (flat ripple), **Breeze** (curled reed), **Mist** (layered cloud-wash), **Rain** (falling drops).

### 2. Mooring & Pier Wardrobe Redesign (`U-06 A`)

* **Remove the big yellow rectangular `#mooringPill` completely.**

* When moored in a Pier/Boathouse slip:

  * A warm **diegetic pier-lantern halo** and gentle water-ink ring appear directly around the dock bollards in the canvas.

  * An understated, unboxed serif whisper fades in cleanly near the pier/bottom-center: `The Boathouse · Wardrobe (E)` (or tap the glowing pier icon on touch), matching Stillwater's minimalist unboxed typography.

* **Cosmetic Unlock Notification**: Never pulse the Journal unread dot for Wardrobe items. Instead, show a quiet 3-second bottom whisper with a tiny pier-lantern glyph: `Waiting at the pier · [Item Name]`.

### 3. Intuitive Compass Overhaul (`W-02 A`)

Replace the ambiguous rotating needle + faint ±25° glow with a **3-part nautical medallion** that reads at a single glance:

1. **Fixed Outer Ring**: Crisp `N` anchor at top (`E / S / W` subtle ticks) so world orientation never spins confusingly.

2. **Inner Bow Pointer**: Clean wooden/ink skiff arrow rotating to show your boat's current heading.

3. **Tracked Clue Star (Outer Rim)**: When tracking a found Bottle in the Journal, a distinct **warm golden star pip** orbits the outer compass ring pointing directly toward that Bottle's **actual Signature Prop** (fixing the shrine-offset bug). When your bow pointer aligns with the golden star, a soft warm sheen connects them. Clicking the compass still expands coordinates & knots.

### 4. `gunwale_frog` Stillness Visual (`W-01 A`)

* When `gunwale_frog` triggers in *Mossy Shallows, Lotus Basin, Quiet Marsh,* or *Cattail Hollow*, a small hand-inked pond frog arcs out of the water onto the skiff's bow gunwale, breathes softly, blinks, lets out a gentle scale-quantized croak, and hops back into the pond with a tiny droplet splash as soon as you pull an oar.

## 6. New Sprites, Assets & Artwork Production Manifest

Grounded against existing `public/assets/` (which already has 10 Stamps, 16 Journal vignettes, 4 Postcard papers, 2 Bottles, and 2 Chart backgrounds). Below is the exact set of new artwork needed to bring the overhaul to life:

| Priority | Asset / Sprite | Delivery Format | Visual Direction (Stillwater Water-Ink Style) | 
| ----- | ----- | ----- | ----- | 
| **P0 · UI** | **Painted Water-Ink Clock Dial** (`ui/ink_clock_dial.png` + SVG brass hand) | Transparent PNG + SVG needle | Hand-inked watercolor circle divided into Dawn / Jade / Dusk / Midnight washes with delicate gold-leaf tick marks | 
| **P0 · UI** | **Painted Weather Glass Dial** (`ui/weather_glass_dial.png`) | Transparent PNG + SVG pointer | Antique brass-rimmed pocket barometer with hand-inked glyphs for Still, Breeze, Mist, and Rain | 
| **P0 · UI** | **Redesigned Compass Rose** (`ui/compass_rose.png` or crisp SVG) | Layered SVG | Fixed inked `N/E/S/W` ring, inner skiff heading needle, and orbiting golden star pip for tracked clues | 
| **P0 · World** | **Fixed Pier Sundial & Shrine Weather-Vane** (`props/stone_sundial.png`, `props/shrine_weather_vane.png`) | Transparent PNGs (isometric 2.5D) | Mossy carved stone sundial on pier docks; slender oxidized-brass reed weather-vane beside shrines | 
| **P1 · Wildlife** | **Grey Wading Heron** (`wildlife/grey_heron_idle.png`, `grey_heron_watch.png`, `grey_heron_flight.png`) | 3-pose sprite sheet / PNGs | Essential for *The Wading Heron* (Stamp 07) & *Patient Heron* Biome Moment—clear head-tilt telegraph | 
| **P1 · Wildlife** | **Gunwale Frog** (`wildlife/gunwale_frog.png`) | Procedural PixiJS or 2-frame PNG | Small mossy frog perched on the bow gunwale with subtle throat-pulse animation (`W-01 A`) | 
| **P1 · Props** | **Submerged Slate Markers & 3-Flame Plinths** | Procedural PixiJS + water-depth shader | Crisp underwater slate stones visible under **Jade** clarity (*Stamp 08*); three glowing sunken plinths for the Cove finale (*Stamp 10*) | 
| **P1 · Props** | **Carried Bow Wish Lanterns** | Procedural PixiJS on `boatRenderer.ts` | 1–3 tiny warm folded paper lanterns visibly stacked on the skiff's bow | 
| **P2 · Journal** | **Updated Phenomena Vignettes** (`journal/11_breeze_reeds.png`, `journal/14_silver_mist.png`) | Watercolor PNGs matching `01–16` | Replace or supplement *Firefly Drift* vignette if Phenomena roster updates to match **Still / Breeze / Mist / Rain** | 
| **P2 · Journal** | **5 Pond Arts / Ritual Emblems** (`rituals/01–05_*.png` or crisp ink SVGs) | Monochrome gold-ink SVGs | Minimalist line-art seals for the new **Pond Arts** section (*Silent Oar, Still Water, Lotus Awakening, Lantern Chain, Current Dance*) | 
| **P2 · World** | **Boathouse Restoration Stages** (Weathered → Restored) | Layered Pier/Boathouse sprite or procedural overlay | Visible lanterns, repaired cedar roof shingles, warm window glow, and moored **Quiet Launch** slip | 

## 7. Recommended Implementation Phases

1. **Phase A — Foundation & UX Clarity (Fastest Win)**: Sequential Stamp numbering, unified names (`U-01 A`), 3-state Stamp visuals (`U-02 A`), strict bottle-first gate (`U-03 A`), strict glossary (`U-05 A`), kill yellow mooring pill (`U-06 A`), fix Compass targeting & visuals (`W-02 A`), and add `gunwale_frog` (`W-01 A`).

2. **Phase B — Harmonic Audio & Light Ecology**: Shared Tone.js 66 BPM modal pulse grid + 3-layer regional stems (`D-05`), Dark/Awakened Light Ecology + earned Shrine lighting + 3 carried Wish Lanterns (`D-06`).

3. **Phase C — Onboarding, Lenses & Diegetic Instruments**: Progressive tool unlocks (`D-07`), Still/Breeze/Mist/Rain weather overhaul, fixed Pier Sundials / Shrine Weather-Vanes, and painted Water-Ink Clock & Weather Glass (`D-08`).

4. **Phase D — 3×3 + 1 Vignettes, Biome Moments & Finale**: Implement all 10 multi-step puzzles, Grey Heron & Biome Moments (`D-04`), Pond Arts section (`U-04`), expanded pond scale, and *The Three-Flame Crest* Harmonic Convergence finale.