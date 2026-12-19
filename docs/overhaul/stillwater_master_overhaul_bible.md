# Stillwater — Master Overhaul Design Bible & Asset Handoff

A complete, self-contained product, narrative, systems, UI, and asset specification for the **Stillwater** overhaul. This document is written as an authoritative handoff for a coding agent or engineering team: every design decision, player-facing rule, puzzle flow, audio rule, and asset path is locked and specified without dictating low-level code syntax.

## 1. Executive Vision & Core Pillars

Stillwater is a meditative, hand-inked 2.5D pond exploration game inspired by the emotional quiet of *Journey*, the living-world harmony of *ABZÛ*, and the observational discovery of *Outer Wilds* and *Alba*.

The overhaul elevates Stillwater from a fast, single-trigger sandbox into a cohesive, deeply engaging journey built on five clear rules:

1. **Zero Fail States, Real Deduction**: No timers that punish, no combat, no dead ends. Engagement comes from listening to harmonic cues, reading water currents, watching wildlife, and shifting the Hour or Weather as a deliberate perceptual lens.

2. **Strict Pillar Separation (`D-01`)**: Every discovery system has its own purpose, world-state rule, sensory signature, and Journal home—eliminating all overlap between Phenomena, Spatial Rituals, and Stamps.

3. **Earned Light & Organic Wonder (`D-06`, `D-07`)**: Players begin with pure rowing in a hushed dusk cove. Every instrument—Water Bell, carried Wish Lanterns, Chart & Compass, fixed Pier Sundials, fixed Shrine Weather-Vanes, The Quiet Launch, and portable painted Water-Ink instruments—enters organically through the world.

4. **Harmonic Soundscape (`D-05`)**: Every chime, buoy, shrine echo, frog, and regional stem locks to a shared breathing pulse and related modal pentatonic scales, swelling from hush to full chorus as the pond awakens.

5. **Hand-Inked Diegetic Craft (`D-08`, `U-06`, `W-02`)**: Retire rectangular web-app settings boxes and the yellow mooring pill in favor of painted water-ink dials, unboxed serif pier whispers, and an immediately legible 3-part nautical compass.

### Strict In-Game Glossary (`U-05`)

Every HUD label, Journal tab, Guide entry, Wardrobe string, and tooltip must enforce one canonical term per concept:

| Concept | Canonical Term | Never Call It | 
| ----- | ----- | ----- | 
| The 10 pond regions | **Waters** | biomes, zones | 
| Stone tōrō sanctuary lamps | **Shrines** | lanterns, stone lanterns | 
| Carried & released paper lights | **Wish Lanterns** | shrines, candles | 
| Hour + Weather atmospheric sightings | **Phenomena** | rituals, events | 
| Hidden, bottle-free spatial feats | **Pond Arts** *(or Rituals)* | stamps, quests | 
| Drift-Bottle story keepsakes | **Stamps** | stories, postcards (Postcards are the Journal view) | 

## 2. Pillar Architecture & Distinct Feedback Channels

No two systems may trigger the same celebration or overlap in completion logic.

| Pillar | Discovery & Visibility | Replayability & World State | Sensory Feedback Channel | Journal Home | 
| ----- | ----- | ----- | ----- | ----- | 
| **Global Phenomena** | Passive atmospheric sightings when Hour + Weather align | Recurring whenever conditions match | Subtle watercolor light/mist shift + soft sketchbook pencil/ink rustle (no banner, no golden mote) | **Field Notes** tab | 
| **Biome Moments (10)** | Untracked living-world spectacles localized to each Water | Recurring ambient cues | Vivid in-world animation and audio cue (no banner, no checklist) | Untracked (world only) | 
| **Pond Arts (5 Spatial Rituals)** | Hidden, organic, no bottle required | First time is significant; repeats are subtle. Finite rituals persist in world state (e.g., bloomed lotus altars cap once all are bloomed); ephemeral ones (stillness) remain replayable | World-state bloom/ripple + soft harmonic chord; first discovery shows a brief unboxed italic title; repeats stay purely diegetic | **Pond Arts** section (quiet Journal section showing discovered arts & finite counts) | 
| **Stamps (10 Drift-Bottle Stories)** | Explicit centerpiece; **strict bottle-first discovery gate (`U-03`)**; one unified canonical name (`U-01`) | One-time story completion per Stamp across 3×3 + 1 interlocking arcs | Signature **Water-Reflection Stamp** ceremony on the pond + golden mote arc into Journal + unified Stamp name | **Postcards** tab (grouped visually into 3 Arcs + Finale) | 

## 3. Redesigned Hour & Weather "Lens" System (`D-08`)

Retire *Fireflies* as a standalone weather mode—fireflies instead emerge naturally during **Dusk** and **Midnight** around lit Shrines. Each of the **4 Hours** and **4 Weathers** now serves both an atmospheric mood and a distinct mechanical/puzzle lens:

| Lens Type | Mode | Visual & Audio Signature | Mechanical / Puzzle Property | 
| ----- | ----- | ----- | ----- | 
| **Hour** | **Dawn** | Pale rose mist, low slant light, soft frog chorus | Awakens morning lotus ripples and dawn wildlife calls (*Stamp 09*) | 
| **Hour** | **Jade** | Clear sunlit water, bright reeds, crisp ripples | Peak underwater clarity: reveals submerged slate markers and fish paths (*Stamp 08*) | 
| **Hour** | **Dusk** | Warm amber sky, long shadows, glowing wakes | Highlights surface current ribbons and drifting paper trails (*Opening state, Stamp 04*) | 
| **Hour** | **Midnight** | Deep indigo glass, bright stars, wide silver halo | Maximum chime resonance; reveals reflection-only markings on flat water (*Stamp 03, Stamp 10*) | 
| **Weather** | **Still** | Mirror-flat surface, sharp reflections, clear acoustics | Required for clean water reflections and wide acoustic triangles (*Opening state, Stamps 03, 09, 10*) | 
| **Weather** | **Breeze** | Directional reed sway, drifting seed-fluff | Makes hollow reed posts sing louder; gently pushes floating Wish Lanterns across calm lagoons (*Stamp 05*) | 
| **Weather** | **Mist** | Low silver fog, muted shore clutter, warm shrine halos | Reveals soft acoustic rings and focuses attention on spatial sound beacons (*Stamp 07, Stamp 09*) | 
| **Weather** | **Rain** | Concentric raindrop rings, leaping fish, golden koi | Creates the hushed, dry rain-baffled pocket beneath Willow Drift's canopy (*Stamp 06*) | 

## 4. The 3×3 + 1 Interlocking Vignettes & Puzzle Bible (`D-02`, `D-03`)

The 10 Drift-Bottle Stamps are re-indexed sequentially **01–10** by Arc so the Journal reads cleanly in narrative order. Every Bottle Letter, Journal Postcard, unlock ceremony, and ink seal uses the **single canonical unified name** below.

### Strict Bottle-First Rule (`U-03`) & 3-State Visuals (`U-02`)

* **Strict Bottle-First Gate**: A Stamp can only seal after its Drift Bottle has been picked up. Performing the world interaction beforehand produces a gentle ambient ripple or chime echo without granting the Stamp.

* **3-State Stamp Visuals**:

  1. **Undiscovered**: Dark ink silhouette of the stamp + `01 · Whispering Reeds` (locked quote, no spoiler hint).

  2. **Bottle Found (Unsealed)**: Uninked sepia line-art outline of the stamp + canonical name + full Bottle Letter + subtle dashed seal ring (`Unsealed`).

  3. **Stamp Earned (Sealed)**: Full-color hand-inked seal + crisp stamped border + `Sealed` mark.

### Master 01–10 Stamp Index

| \# | Arc | Voice | Canonical Unified Name | Water | Signature Prop | Existing Stamp Asset | Lens Needed | 
| ----- | ----- | ----- | ----- | ----- | ----- | ----- | ----- | 
| **01** | Arc I · Bellmaker | Nora | **The Tied Reed Flute** | Whispering Reeds | `wind_chime_post` | `01_tied_reed_flute.png` | Any *(Breeze amplifies)* | 
| **02** | Arc I · Bellmaker | Nora | **The Brass River Buoy** | Silver Bend | `bell_buoy` | `06_brass_river_buoy.png` | Any *(Quiet Launch eases drift)* | 
| **03** | Arc I · Bellmaker | Nora | **The Crescent Torii** | Moonlit Inlet | `mirror_torii` | `09_crescent_torii.png` | **Midnight + Still** | 
| **04** | Arc II · Paper Fleet | Soren & Mina | **The Moss Stone Candle** | Mossy Shallows | `offering_rock` | `03_moss_stone_candle.png` | Any *(Dusk highlights currents)* | 
| **05** | Arc II · Paper Fleet | Soren & Mina | **The Woven Reed Nest** | Cattail Hollow | `hollow_stump` | `10_woven_reed_nest.png` | **Breeze** | 
| **06** | Arc II · Paper Fleet | Soren & Mina | **The Weeping Willow Frond** | Willow Drift | `willow_canopy` | `04_weeping_willow_frond.png` | **Rain** | 
| **07** | Arc III · Naturalist | Dr. Idris | **The Wading Heron** | Quiet Marsh | `ruined_boardwalk` | `07_wading_heron.png` | Any *(Rowboat Skiff only)* | 
| **08** | Arc III · Naturalist | Dr. Idris | **The Azure Dragonfly** | Dragonfly Reach | `sun_cairn` | `08_azure_dragonfly.png` | **Jade** | 
| **09** | Arc III · Naturalist | Dr. Idris | **The Open White Lotus** | Lotus Basin | `giant_lotus_altar` | `05_open_white_lotus.png` | **Dawn + Still** *(or Mist)* | 
| **10** | Finale · Convergence | All Three Voices | **The Three-Flame Crest** | Lantern Cove | `shrine_plinth` | `02_three_flame_crest.png` | **Midnight + Still** | 

### Arc I — The Bellmaker's Score *(Nora · Listening & Harmony)*

*Arc Reward*: Completing Arc I grants the **Portable Water-Ink Clock** for open-water Hour shifting.

* **Stamp 01 — The Tied Reed Flute** *(Whispering Reeds · `wind_chime_post`)*

  * **Bottle Letter**: *"I bound three hollow reeds along the narrow channels where the stream braids east. Brush past them in order, from the deepest hum to the highest, and answer the third note with your bell before the ripple fades. Wait until you hear what my brass buoy in Silver Bend does with the same interval."*

  * **Puzzle Flow**: Three leaning bamboo chime posts emit distinct pitches (root, fifth, octave) and ripple tints when your wake passes them. No floating numbers. Listen to determine pitch order, glide past them from **lowest to highest**, then chime before the third post's harmonic tail fades.

* **Stamp 02 — The Brass River Buoy** *(Silver Bend · `bell_buoy`)*

  * **Bottle Letter**: *"The bend runs too fast for careful oars. Let the current take you past the brass buoys and listen: each tolls three beats on the surge, leaving the fourth beat open for the rower. Answer the quiet beat twice along the run. Far north, the twin stones of Moonlit Inlet wait for a slower breath."*

  * **Puzzle Flow**: Enter Silver Bend's swift S-curve current. Each `bell_buoy` tolls a clear `1 – 2 – 3 – [rest]` phrase locked to the 66 BPM pulse grid. Drift with the current alongside the buoy and chime on the **open fourth beat**; repeat cleanly at a second buoy down the bend.

* **Stamp 03 — The Crescent Torii** *(Moonlit Inlet · `mirror_torii`)*

  * **Bottle Letter**: *"The inlet breathes in and out every ninety seconds. Under a still midnight sky, the twin stones cast a crescent on the glass, but only in the brief hush when the tide turns. Drift between the pillars in that pause and ring the bamboo voice."*

  * **Puzzle Flow**: Set Hour to **Midnight** and Weather to **Still**. Watch Moonlit Inlet's 90-second tidal current slow to slack tide, locking the crescent reflection cleanly between the twin pillars. Glide centered between the pillars during slack tide and ring the **Bamboo Wind Chime** (unlocked at 3 Stamps).

### Arc II — The Paper Fleet *(Soren & Mina · Currents & Light)*

*Arc Reward*: Completing Arc II grants the **Portable Painted Weather Glass** for open-water Weather shifting.

* **Stamp 04 — The Moss Stone Candle** *(Mossy Shallows · `offering_rock`)*

  * **Bottle Letter**: *"Never set a light straight onto the mossy shelf—the oar wake scares the frogs away. Watch where the fallen pads drift, release one paper light upstream, and let the shallow meander deliver it softly to the stone. When an east breeze rises, stray lights from here find their way to Cattail Hollow."*

  * **Puzzle Flow**: Read the gentle meandering current upstream of `offering_rock` via drifting pads and current streaks. Stay at least one boat-length upstream (getting too close scatters the rock's frogs) and release a carried Wish Lantern so the stream carries it gently onto the mossy shelf.

* **Stamp 05 — The Woven Reed Nest** *(Cattail Hollow · `hollow_stump`)*

  * **Bottle Letter**: *"No current moves inside the cattail walls. A light dropped in the lagoon sits where you leave it. Call up a breeze at the eastern gap and let the wind carry two lanterns through the reeds into the hollow stump. Mina left her last folded note beneath the willows, where the rain forgets to fall."*

  * **Puzzle Flow**: Cattail Hollow has zero water current. Shift Weather to **Breeze** (via a Shrine Weather-Vane or Weather Glass), position your skiff at the windward reed gap, and release **two Wish Lanterns** so the breeze carries both cleanly into the `hollow_stump` shrine without hull collisions.

* **Stamp 06 — The Weeping Willow Frond** *(Willow Drift · `willow_canopy`)*

  * **Bottle Letter**: *"When rain drums across the pond, the willow curtains hold a quiet, dry ring over the eddy. Slip beneath the boughs, loose a single paper light beside your bow, and ship your oars. Let the eddy turn you and your lantern one full circle together."*

  * **Puzzle Flow**: Shift Weather to **Rain** and glide beneath `willow_canopy` (rain audio muffles into a warm, dry acoustic pocket). Release one Wish Lantern beside your bow, stop rowing completely, and let the circular eddy carry both boat and lantern through one full 360-degree revolution.

### Arc III — The Naturalist's Glass *(Dr. Idris · Observation & Sightlines)*

* **Stamp 07 — The Wading Heron** *(Quiet Marsh · `ruined_boardwalk`)*

  * **Bottle Letter**: *"The grey heron on the sunken boardwalk tolerates no hurry and no motor hum. Keep to the shadowed side of the pilings, pull slow strokes in the heavy peat, and freeze whenever it turns its head. Pass all three broken spans without lifting a wing. If you want clear water after this peat, look to Dragonfly Reach at midday."*

  * **Puzzle Flow**: Must be approached in the **Rowboat Skiff** (the Quiet Launch's electric hum flushes the heron). Pull slow, spaced strokes along the shadowed side of the three boardwalk spans. Whenever the heron tilts its head to watch (clear animation + subtle call telegraph), ship your oars until it looks away. Clear all three spans without flushing it. (If flushed, it returns gently a moment later—zero punishment.)

* **Stamp 08 — The Azure Dragonfly** *(Dragonfly Reach · `sun_cairn`)*

  * **Bottle Letter**: *"At high jade noon the reach turns clear as window glass, revealing three sunken slate stones pointing straight to the cairn. Rest your oars along that line until an azure wing settles on your bow, then carry your passenger gently to the nearest lily cluster without a single sharp stroke."*

  * **Puzzle Flow**: Shift Hour to **Jade** so water clarity peaks and reveals three submerged slate markers pointing toward `sun_cairn`. Align along the slate line and sit still until an azure dragonfly perches on your bow, then glide smoothly (no sharp turns or hard sprints) to ferry it to the nearby lily cluster.

* **Stamp 09 — The Open White Lotus** *(Lotus Basin · `giant_lotus_altar`)*

  * **Bottle Letter**: *"Ordinary lotus buds open to a close bell, but the Great Altar asks for space. Come at dawn on still water, find the three pale rings breathing outward from its roots, and chime once from each corner of the triangle before gliding home to the bloom."*

  * **Puzzle Flow**: Shift Hour to **Dawn** and Weather to **Still** (or **Mist**). Three luminous pale rings appear in an equilateral triangle around `giant_lotus_altar`. Row to each ring and chime once—each holds a sustained harmonic note linked by a faint golden water-thread. Once all three hum together, glide into the altar's center as the Great White Lotus unfurls.

### Finale — Stamp 10: The Three-Flame Crest *(Harmonic Convergence)*

* **Unlock Condition**: Seal all **9 Vignette Stamps** (01–09) + **Boathouse Restored** (15 lit Shrines).

* **Trigger**: The tenth amber-glass bottle drifts gently up to the restored Boathouse slip, chiming softly in three alternating hands:

  > *"Every water remembers its own song, its own current, and its own hour. Bring three paper lights to the three sunken plinths of the cove, turn the sky to still midnight, and strike the center once—so the whole pond answers together."*

* **Convergence Sequence**:

  1. **Light (Arc II)**: Float 3 carried Wish Lanterns onto Lantern Cove's three sunken stone plinths.

  2. **Lens (Arc III)**: Turn the painted Water-Ink Clock to **Midnight** and Weather Glass to **Still**.

  3. **Harmony (Arc I)**: Glide into the center of the lit triangle and ring your Chime once.

* **Payoff**: A cascading harmonic chord ripples across every lit Shrine in the pond, golden koi orbit the hull, fireflies rise from the reeds, the **Three-Flame Crest** blooms on the water, and the **Warm Kalimba** unlocks—leaving the entire pond permanently harmonized in free-play.

## 5. Living World: 10 Biome Moments & 5 Pond Arts (`D-01`, `D-04`, `U-04`)

### Realizing All 10 Biome Moments (`D-04`)

Every Water has a localized, untracked atmospheric spectacle that comes alive once that Water is awakened by light—giving each region unmistakable personality and subtly telegraphing local mechanics:

| Water | Biome Moment | Visual & Audio Realization | 
| ----- | ----- | ----- | 
| **Lantern Cove** | Harbor Wake | Warm reflections ripple from the Boathouse pilings; gentle evening moth/firefly drift near lit shrines | 
| **Whispering Reeds** | Reed Chorus | Tall reed clusters sway in directional waves while hollow bamboo posts hum softly in harmony | 
| **Silver Bend** | Silver Surge | Shimmering surface ribbons accelerate around the S-curve; brass buoys rock rhythmically | 
| **Moonlit Inlet** | Tidal Breath | Visible 90-second slack-tide hush where water turns glass-flat and chime carry range widens | 
| **Mossy Shallows** | Pebble Chorus | Tiny water frogs hop between mossy stones and sing soft scale-quantized triads | 
| **Cattail Hollow** | Seed Drift | Cottony cattail fluff drifts lazily across the still lagoon whenever Breeze blows | 
| **Willow Drift** | Rain Canopy | Hanging willow fronds create a dry, ring-free acoustic shelter during Rain | 
| **Quiet Marsh** | Patient Heron | The grey wading heron stalks atop the sunken boardwalk pilings with clear head-tilt cues | 
| **Dragonfly Reach** | Sunlit Glass | Dappled midday shafts illuminate darting azure dragonflies and sunken slate lines | 
| **Lotus Basin** | Petal Tide | Pale petals drift outward in slow concentric breathing rings from the Great Altar | 

### The 5 Spatial Rituals / Pond Arts (`U-04`)

Hidden, bottle-free feats with **zero overlap with Stamps**. First discovery plays a gentle harmonic chord and displays a brief unboxed italic title; repeats are subtle and purely diegetic. Logged quietly in the Journal's **Pond Arts** section with their hand-inked gold-leaf watercolor seals:

1. **Silent Oar** (`01_silent_oar.png` · Ephemeral): Glide a long smooth stretch on pure momentum without pulling an oar, leaving a silver-sheen wake.

2. **Still Water** (`02_still_water.png` · Ephemeral): Rest completely still until a Stillness Encounter visits your hull (*Gunwale Frog*, *Golden Koi*, *Resting Dragonfly*, or *Drifting Wish*).

3. **Lotus Awakening** (`03_lotus_awakening.png` · Finite World-State): Chime beside wild closed lotus buds across the pond to bloom them permanently; Pond Arts tracks total bloomed wild lotuses (`n / total`) until all have opened.

4. **Lantern Chain** (`04_lantern_chain.png` · Ephemeral): Release three Wish Lanterns in a gentle spaced ribbon along a moving current so they drift in glowing procession.

5. **Current Dance** (`05_current_dance.png` · Ephemeral): Ride a natural eddy or swift bend hands-free without fighting the water.

## 6. Harmonic & Rhythmic Audio Specification (`D-05`)

Replace isolated random pitch triggers with a unified *Journey / ABZÛ* musical engine:

* **Shared Breathing Pulse**: Master tempo at **66 BPM** (one 4/4 bar ≈ 3.64 seconds).

* **Gentle Input Quantization**: Player Chimes, Shrine echoes, Brass Buoy 3-beat tolls, and frog/heron calls snap softly to the next 8th- or 16th-note grid tick (capped at ≤110ms delay so player input always feels immediate).

* **Related Modal Pentatonic Scales by Water** *(closely related diatonic pitch collections so crossing borders modulates seamlessly)*:

  * *Lantern Cove & Lotus Basin*: **D Major Pentatonic** (`D4, E4, F#4, A4, B4, D5`)

  * *Whispering Reeds & Dragonfly Reach*: **A Mixolydian Pentatonic** (`A3, B3, D4, E4, F#4, A4`)

  * *Silver Bend & Mossy Shallows*: **G Lydian Pentatonic** (`G3, A3, B3, D4, F#4, G4`)

  * *Willow Drift & Cattail Hollow*: **E Minor Pentatonic** (`E3, G3, A3, B3, D4, E4`)

  * *Quiet Marsh & Moonlit Inlet*: **B Dorian** (`B3, D4, E4, F#4, A4, B4`)

* **Three Evolving Regional Stems** *(crossfaded by each Water's Light Awakening Ratio = lit Shrines / total Shrines)*:

  1. **Layer 0 — Hushed (`0%`)**: Natural water lap, distant wind, barely audible low root drone.

  2. **Layer 1 — Stirring (`1%–60%`)**: Sparse, gentle plucked intervals (kalimba / bamboo / harp harmonics) synced to the pulse grid.

  3. **Layer 2 — Awakened (`>60%` or Region Complete)**: Warm harmonic string/glass pad swell + responsive wildlife chorus that harmonizes with player chimes.

## 7. Light Ecology, Finite Wish Lanterns, Scale & Vessels (`D-06`)

* **Dark vs. Awakened Light Ecology**:

  * *Dark / Unlit Waters*: Dimmer reflections, **35% wildlife density**, dormant signature props, and Layer-0 hushed audio.

  * *Awakened Waters*: Lighting Shrines expands warm golden glow pools, lifts local wildlife density to **100%**, activates Biome Moments, and sharpens subtle puzzle cues (submerged stones, current streaks).

* **Earned Shrine Lighting**: Shrines no longer ignite on passive brush-by. Each Shrine wakes through a brief, tactile micro-act suited to its Water:

  * **Acoustic Shrines** (*Lantern Cove, Whispering Reeds, Silver Bend, Moonlit Inlet*): Ring your Chime inside its stone halo.

  * **Offering Shrines** (*Mossy Shallows, Cattail Hollow, Willow Drift*): Float a Wish Lantern into its warm ring.

  * **Stillness Shrines** (*Quiet Marsh, Dragonfly Reach, Lotus Basin*): Pause gently beside the stone for 2.5 seconds.

* **Region Awakening Chain**: Lighting a Water's core Shrines (e.g., 3 Shrines) sends a visible **golden firefly and current thread** drifting toward the nearest darkened neighboring Water—guiding exploration diegetically without quest arrows.

* **Finite Carried Wish Lanterns**: The skiff carries **3 Wish Lanterns** visibly stacked on the bow (diegetic count—no numeric HUD badge). Releasing one removes it from the bow; gliding past any **lit Shrine** or **Pier** smoothly replenishes your bow stack back to 3 with a warm paper-lantern chime.

* **Expanded Pond Scale**: Expand the closed-loop pond from `12×6` to **`16×8`** (or widen chunk spacing by \~30% across the 10 Waters) so cross-pond voyages feel genuinely spacious.

* **The Quiet Launch vs. Rowboat Skiff**:

  * **The Quiet Launch** (unlocked upon Boathouse Restoration at 15 lit Shrines + 3 Stamps): Effortlessly cuts upstream against Silver Bend's swift S-curve and Breeze headwinds, making late-game travel joyful.

  * **The Rowboat Skiff**: Remains essential for shy wildlife and stealth puzzles (*Stamp 07: The Wading Heron*), as the Launch's soft electric hum startles the heron.

## 8. Organic Onboarding & Tool Unlock Curve (`D-07`)

A new journey begins in **Lantern Cove** under static **Dusk** and **Still** weather with a nearly bare screen—only Rowing, Zen Mode, and Help. Every capability enters organically through play:

| Stage | Capability / Instrument | Unlock Trigger | Diegetic Moment | 
| ----- | ----- | ----- | ----- | 
| **1** | **Rowing** | Start (`t = 0`) in Lantern Cove | Gentle fading oar hint; zero HUD clutter | 
| **2** | **Water Bell (Chime)** | Glide to Lantern Cove's first Stone Shrine | Bronze bell glint on the shrine plinth; first chime lights it | 
| **3** | **Carried Wish Lanterns (×3)** | Glide past the Origin Boathouse | Three folded paper lanterns appear on the bow | 
| **4** | **Journal, Chart & Compass** | Cross out of Lantern Cove into a neighboring Water | Compass medallion and Journal icon fade in gently | 
| **5** | **Fixed Stone Sundials** | Discover any Outpost Pier | Physical mossy Stone Sundial on the dock shifts the Hour locally | 
| **6** | **Fixed Shrine Weather-Vanes** | Awaken your second Water | Oxidized-brass Weather-Vane beside key Shrines shifts Weather locally | 
| **7** | **The Quiet Launch** | Boathouse Restoration (15 lit Shrines + 3 Stamps) | Boathouse repairs visually; electric launch moors in the slip | 
| **8** | **Portable Water-Ink Clock** | Complete **Arc I** (*The Bellmaker's Score*) | Painted Clock medallion joins the HUD for open-water Hour shifts | 
| **9** | **Portable Weather Glass** | Complete **Arc II** (*The Paper Fleet*) | Painted Weather Glass medallion joins the HUD for open-water Weather shifts | 

## 9. Diegetic UI & World Polish Specifications (`D-08`, `U-06`, `W-01`, `W-02`)

1. **Painted Water-Ink Clock & Weather Glass (`D-08`)**:

   * **Retire rectangular Hour/Weather buttons** inside the Settings panel (Settings trims down to **Audio Mix**, **Language**, and **Reset Journey**).

   * Once unlocked, the **Water-Ink Clock** and **Weather Glass** sit as compact painted circular medallions at the screen edge and expand smoothly on click/hover so players can drag the brass needle or tap a quadrant (Dawn/Jade/Dusk/Midnight; Still/Breeze/Mist/Rain). Include a subtle outer ring toggle on the Clock for optional continuous *Passing of the Hours*.

2. **Mooring & Pier Wardrobe Redesign (`U-06`)**:

   * **Remove the big yellow rectangular mooring pill completely.**

   * When moored at a Pier or Boathouse slip, render a warm **diegetic pier-lantern halo** and gentle ink ripple around the dock bollards, paired with an understated, unboxed serif whisper: `The Boathouse · Wardrobe (E)` (tappable on touch).

   * **Cosmetic Unlocks**: Never pulse the Journal unread dot for Wardrobe items. Show a quiet 3-second bottom whisper with a tiny pier-lantern glyph: `Waiting at the pier · [Item Name]`.

3. **Intuitive 3-Part Compass Overhaul (`W-02`)**:

   * **Fix Tracking Target**: Tracked Drift Bottles always point to their **actual Signature Prop**, never the chunk's Shrine.

   * **3-Part Visual Design** (`compass_rose.png`, `compass_bow_pointer.png`, `compass_clue_star.png`):

     * **Fixed Outer Ring**: Stationary `N / E / S / W` ring so north never spins confusingly.

     * **Rotating Inner Bow Pointer**: Wooden skiff needle rotating to match your boat's current heading.

     * **Orbiting Golden Star Pip**: Orbits the outer rim pointing directly toward the tracked Bottle's Signature Prop; when the bow pointer aligns with the star, a soft warm sheen connects them. Clicking the compass still expands coordinates and knots.

4. **`gunwale_frog` Stillness Visual (`W-01`)**:

   * In *Mossy Shallows, Lotus Basin, Quiet Marsh,* and *Cattail Hollow*, when `gunwale_frog` triggers during stillness, the small mossy frog arcs out of the water onto the skiff's bow gunwale, breathes softly, blinks, lets out a scale-quantized croak, and hops back into the water with a tiny splash as soon as you pull an oar.

## 10. Asset Handoff & Integration Manifest

All **25 production-ready hand-inked PNG assets** are packaged in **`stillwater_overhaul_assets.zip`** alongside a machine-readable `assets_manifest.json` and `ASSET_MANIFEST.md`, structured as drop-in `public/assets/...` paths matching Stillwater's existing watercolor botanical pipeline.

Every asset has been post-processed for immediate engine integration:

* **Clean RGBA Alpha & Compression**: Stray low-alpha dust removed, Lanczos downsampled to match existing `public/assets/` resolutions, and PNG-optimized.

* **Exact `(0.5, 0.5)` Pivot Alignment**: All rotating UI dials (`ink_clock_dial.png`, `weather_glass_dial.png`, `compass_rose.png`) and their separate rotating hands/pointers (`ink_clock_hand.png`, `weather_glass_hand.png`, `compass_bow_pointer.png`) are centered on exact `(256, 256)` in `512×512` frames—stack the hand directly over the dial and rotate around `(0.5, 0.5)` with zero offset math.

* **Surgical Sprite Splitting**: The 3-pose Grey Wading Heron is cleanly separated via connected components (zero wingtip clipping), scale-locked across all 3 poses, and supplied both as individual `256×256` PNGs and as an aligned `768×256` horizontal sheet.

* **Journal Vignette Parity**: Both new Phenomena vignettes (`11_breeze_reeds.png`, `14_silver_mist.png`) are processed to exact `640×440` RGBA PNGs with soft feathered watercolor alpha edges matching existing `journal/01–16`.

### Packaged Files in `stillwater_overhaul_assets.zip` (25 Game-Ready PNGs)

| Target Path in Repo | Dimensions | Anchor | Integration Notes | 
| ----- | ----- | ----- | ----- | 
| `public/assets/ui/ink_clock_dial.png` | 512×512 RGBA | `[0.5, 0.5]` | Portable **Water-Ink Clock** dial (Dawn / Jade / Dusk / Midnight). Exact circle center at `(256, 256)`. | 
| `public/assets/ui/ink_clock_hand.png` | 512×512 RGBA | `[0.5, 0.5]` | Ornate brass clock hand pointing to 12 o'clock; lotus pivot ring centered at exact `(256, 256)`. | 
| `public/assets/ui/weather_glass_dial.png` | 512×512 RGBA | `[0.5, 0.5]` | Portable **Weather Glass** barometer dial (Still / Breeze / Mist / Rain). Face center at exact `(256, 256)` with top ring preserved. | 
| `public/assets/ui/weather_glass_hand.png` | 512×512 RGBA | `[0.5, 0.5]` | Oxidized-brass barometer pointer pointing to 12 o'clock; pivot ring centered at exact `(256, 256)`. | 
| `public/assets/ui/compass_rose.png` | 512×512 RGBA | `[0.5, 0.5]` | Stationary hand-inked watercolor & brass **Compass Rose** (fixed `N/E/S/W`) with open center circle. | 
| `public/assets/ui/compass_bow_pointer.png` | 512×512 RGBA | `[0.5, 0.5]` | Miniature carved cedar/slate skiff pointer pointing north (`0°`); brass rivet at exact `(256, 256)`. Rotate to boat heading. | 
| `public/assets/ui/compass_clue_star.png` | 128×128 RGBA | `[0.5, 0.5]` | Hand-painted gold-leaf 4-point star pip orbiting the outer compass rim toward the tracked Signature Prop. | 
| `public/assets/ui/pier_lantern_glyph.png` | 128×128 RGBA | `[0.5, 0.5]` | Warm glowing wooden-and-brass pier lantern icon for unboxed mooring whispers and `Waiting at the pier` unlock cues. | 
| `public/assets/rituals/01_silent_oar.png` | 256×256 RGBA | `[0.5, 0.5]` | Hand-inked gold-leaf Pond Art seal for *Silent Oar* (normalized `240px` diameter matching `stamps/*.png`). | 
| `public/assets/rituals/02_still_water.png` | 256×256 RGBA | `[0.5, 0.5]` | Hand-inked gold-leaf Pond Art seal for *Still Water*. | 
| `public/assets/rituals/03_lotus_awakening.png` | 256×256 RGBA | `[0.5, 0.5]` | Hand-inked gold-leaf Pond Art seal for *Lotus Awakening*. | 
| `public/assets/rituals/04_lantern_chain.png` | 256×256 RGBA | `[0.5, 0.5]` | Hand-inked gold-leaf Pond Art seal for *Lantern Chain*. | 
| `public/assets/rituals/05_current_dance.png` | 256×256 RGBA | `[0.5, 0.5]` | Hand-inked gold-leaf Pond Art seal for *Current Dance*. | 
| `public/assets/props/stone_sundial.png` | 384×384 RGBA | `[0.5, 0.96]` | Fixed mossy **Stone Sundial** placed on Outpost Pier decks for local Hour shifting. Grounded bottom-center. | 
| `public/assets/props/shrine_weather_vane.png` | 384×384 RGBA | `[0.5, 0.97]` | Fixed oxidized-brass **Shrine Weather-Vane** placed beside key Shrines for local Weather shifting. Grounded bottom-center. | 
| `public/assets/props/three_flame_plinth.png` | 256×256 RGBA | `[0.5, 0.95]` | Weathered hexagonal stone harbor plinth with offering basin for Lantern Cove's Finale (*Stamp 10*). Grounded bottom-center. | 
| `public/assets/props/submerged_slate_marker.png` | 256×256 RGBA | `[0.5, 0.5]` | Top-down mossy submerged slate waystone with carved arrow (*Stamp 08* under **Jade** clarity). Rotate toward `sun_cairn`. | 
| `public/assets/props/bow_wish_lantern.png` | 128×128 RGBA | `[0.5, 0.94]` | Hand-inked folded paper Wish Lantern sprite for the 3-lantern bow stack and floating released lanterns. | 
| `public/assets/wildlife/grey_heron_idle.png` | 256×256 RGBA | `[0.5, 0.96]` | Grey Wading Heron — calm wading pose (*Stamp 07* & *Patient Heron*). | 
| `public/assets/wildlife/grey_heron_watch.png` | 256×256 RGBA | `[0.5, 0.96]` | Grey Wading Heron — alert head-tilt telegraph pose (player must freeze oars). | 
| `public/assets/wildlife/grey_heron_flight.png` | 256×256 RGBA | `[0.5, 0.5]` | Grey Wading Heron — taking flight pose (flushed state). | 
| `public/assets/wildlife/grey_heron_sheet.png` | 768×256 RGBA | `[0.5, 0.96]` | Aligned 3-frame horizontal sprite sheet (three exact `256×256` cells: `idle`, `watch`, `flight`). | 
| `public/assets/wildlife/gunwale_frog.png` | 128×128 RGBA | `[0.5, 0.5]` | Perched mossy pond frog for the `gunwale_frog` Stillness Encounter on the skiff bow (`W-01`). | 
| `public/assets/journal/11_breeze_reeds.png` | 640×440 RGBA | `[0.5, 0.5]` | Feathered watercolor Field Notes Phenomenon vignette for **Breeze** weather. | 
| `public/assets/journal/14_silver_mist.png` | 640×440 RGBA | `[0.5, 0.5]` | Feathered watercolor Field Notes Phenomenon vignette for **Mist** weather. | 

### Procedural Canvas Effects (Rendered Live in Engine)

These dynamic effects pair with the painted sprites above so they respond smoothly to water lighting and game state:

* **Boathouse Restoration Overlay**: Progressive warm window glow, repaired cedar shingles, pier lantern halos, and moored **Quiet Launch** slip on the Origin Boathouse.

* **Region Awakening Firefly Thread**: A glowing ribbon of fireflies and water motes drifting toward the nearest darkened neighboring Water when a region awakens.

* **Submerged Clarity Shader**: Modulates the underwater alpha of `submerged_slate_marker.png` in Dragonfly Reach based on **Jade** Hour clarity.

## 11. Phased Implementation Roadmap & Acceptance Criteria

Hand this phased sequence to the coding agent so each milestone is independently playable and verifiable:

* **Phase A — Foundation, Clarity & Quick Fixes**

  * Re-index Stamps `01–10` sequentially with unified canonical names (`U-01`), 3-state Stamp visuals (`U-02`), strict bottle-first gate (`U-03`), and strict Glossary across all localization files (`U-05`).

  * Remove the yellow mooring pill and implement the diegetic pier-lantern halo + unboxed serif whisper + `pier_lantern_glyph.png` cosmetic unlock cue (`U-06`).

  * Integrate `compass_rose.png`, `compass_bow_pointer.png`, and `compass_clue_star.png` pointing to the actual Signature Prop (`W-02`).

  * Integrate `gunwale_frog.png` for the `gunwale_frog` Stillness Encounter (`W-01`).

* **Phase B — Harmonic Audio & Light Ecology**

  * Implement the 66 BPM pulse grid, ≤110ms input quantization, Water-specific modal scales, and 3-layer Light Awakening stems (`D-05`).

  * Implement Dark vs. Awakened Light Ecology (35% → 100% wildlife density), earned Shrine lighting micro-acts, Region Awakening firefly threads, and 3 finite bow-carried `bow_wish_lantern.png` lanterns (`D-06`).

* **Phase C — Organic Onboarding, Lenses & Diegetic Instruments**

  * Gate starting controls to pure rowing in static Dusk/Still Lantern Cove and unlock tools progressively through play (`D-07`).

  * Overhaul Weather roster to **Still / Breeze / Mist / Rain** (retiring Fireflies weather) and integrate `11_breeze_reeds.png` and `14_silver_mist.png`.

  * Place `stone_sundial.png` on Outpost Piers and `shrine_weather_vane.png` beside key Shrines; retire rectangular Hour/Weather Settings boxes in favor of `ink_clock_dial.png` + `ink_clock_hand.png` and `weather_glass_dial.png` + `weather_glass_hand.png` (`D-08`).

* **Phase D — 3×3 + 1 Vignettes, Living World & Finale**

  * Expand pond scale (`16×8` or \~30% wider chunk spacing) and tune **The Quiet Launch** current-cutting vs. **Rowboat Skiff** stealth (`D-06`).

  * Build all 10 multi-step Stamp puzzles (`01–10`), integrating `grey_heron_sheet.png` (or individual poses) for *Stamp 07*, `submerged_slate_marker.png` for *Stamp 08*, and `three_flame_plinth.png` for the *Three-Flame Crest* Harmonic Convergence Finale (`D-02`, `D-03`).

  * Realize all 10 untracked **Biome Moments** (`D-04`) and add the quiet **Pond Arts** Journal section using `rituals/01–05_*.png` (`U-04`).