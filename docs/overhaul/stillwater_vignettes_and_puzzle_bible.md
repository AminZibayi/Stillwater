# Stillwater — 3×3 + 1 Interlocking Vignettes & Puzzle Bible

A complete narrative and puzzle specification for Stillwater's centerpiece **10 Drift-Bottle Stamps**, structured as **three interlocking 3-bottle arcs** that converge in a pond-wide **Harmonic Finale** at Lantern Cove.

## 1. Design Principles (Locked from Tracker)

* **Zero Fail States, Real Deduction**: No timers that punish, no combat, no dead ends. Difficulty comes from listening, reading currents, noticing wildlife, and connecting clues across waters.

* **Strict Bottle-First Discovery (`U-03 A`)**: Players must pick up a Drift Bottle to activate its Stamp mystery and read its letter. Performing the world interaction beforehand triggers a gentle ambient response without sealing the Stamp.

* **One Unified Name (`U-01 A`)**: Every bottle letter, Journal postcard, unlock ritual, and ink seal shares a single canonical poetic name.

* **Zero Overlap with Spatial Rituals (`D-01 B`)**: Hidden Spatial Rituals (*Silent Oar*, *Still Water*, *Lotus Awakening*, *Lantern Chain*, *Current Dance*) remain organic, bottle-free pond arts logged quietly under **Pond Arts**—never duplicating Stamp solutions.

* **Late-Arc Lens Puzzles (`D-02`, `D-08`)**: Early bottles in each arc work in any Hour or Weather; final bottles invite shifting the **Hour** (via Pier Sundials → Portable Ink Clock) or **Weather** (via Shrine Weather-Vanes → Portable Weather Glass) as a deliberate perceptual lens.

## 2. Redesigned Hour & Weather "Lens" Roster

Instead of purely cosmetic toggles (and retiring *Fireflies* as a weather mode, making fireflies a natural Dusk/Midnight living-world sight around lit shrines), each Hour and Weather acts as a distinct sensory and mechanical lens:

| Lens Type | Mode | Visual & Audio Signature | Mechanical / Puzzle Property | 
| ----- | ----- | ----- | ----- | 
| **Hour** | **Dawn** | Pale rose mist, low slant light, soft frog chorus | Awakens morning lotus ripples and dawn wildlife calls | 
| **Hour** | **Jade** | Clear sunlit water, bright reeds, crisp ripples | Peak underwater clarity: reveals submerged slate markers and fish paths | 
| **Hour** | **Dusk** | Warm amber sky, long shadows, glowing wakes | Highlights surface current ribbons and drifting paper trails | 
| **Hour** | **Midnight** | Deep indigo glass, bright stars, wide silver halo | Maximum chime resonance; reveals reflection-only markings on flat water | 
| **Weather** | **Still** | Mirror-flat surface, sharp reflections, clear acoustics | Required for clean water reflections and wide acoustic triangles | 
| **Weather** | **Breeze** | Directional grass/reed sway, drifting seed-fluff | Makes hollow reed posts sing; gently pushes floating Wish Lanterns across calm lagoons | 
| **Weather** | **Mist** | Low silver fog, muted shore clutter, warm shrine halos | Reveals soft acoustic rings and focuses attention on spatial sound beacons | 
| **Weather** | **Rain** | Concentric raindrop rings, leaping fish, golden koi | Creates the hushed, dry rain-baffled pocket beneath Willow Drift's canopy | 

## 3. The Three Voices of the Pond

Rather than ten disconnected haikus, the pond holds memories from **three human voices across different seasons**, each tied to one of Stillwater's core verbs:

| Arc | Title | Voice | Core Verb | Waters Spanned | 
| ----- | ----- | ----- | ----- | ----- | 
| **Arc I** | **The Bellmaker's Score** | **Nora**, an instrument-maker who tuned the pond's reeds, buoys, and stone arches | **Listening & Harmony** (Chimes, Rhythm, Timbre) | Whispering Reeds → Silver Bend → Moonlit Inlet | 
| **Arc II** | **The Paper Fleet** | **Soren & Mina**, childhood friends who mapped how currents carry paper lights | **Currents & Light** (Wish Lanterns, Drift, Eddies) | Mossy Shallows → Cattail Hollow → Willow Drift | 
| **Arc III** | **The Naturalist's Glass** | **Dr. Idris**, a patient surveyor who sketched wildlife and sunken stone lines | **Observation & Sightlines** (Stealth, Clarity, Stillness) | Quiet Marsh → Dragonfly Reach → Lotus Basin | 
| **Finale** | **The Harmonic Convergence** | All three voices woven together | **Synthesis** (Light + Lens + Harmony) | Lantern Cove (The Restored Boathouse) | 

## 4. Arc I — The Bellmaker's Score *(Acoustic Thread)*

*Arc Goal*: Teaches the player to listen to Stillwater's harmonic pulse grid, read rhythm in the environment, and use unlocked Chime Timbres meaningfully. Completing Arc I (or its early Pier Sundial milestone) grants the **Portable Water-Ink Clock**.

### Stamp 01 — The Tied Reed Flute

* **Water & Prop**: Whispering Reeds · `wind_chime_post` · Asset: `01_tied_reed_flute.png`

* **Lens Required**: Any (works in default opening state; **Breeze** makes the posts sing louder)

* **Bottle Letter**:

  > *"I bound three hollow reeds along the narrow channels where the stream braids east. Brush past them in order, from the deepest hum to the highest, and answer the third note with your bell before the ripple fades. Wait until you hear what my brass buoy in Silver Bend does with the same interval."*

* **Multi-Step Puzzle Flow**:

  1. Locate three leaning bamboo `wind_chime_post` landmarks along Whispering Reeds' braided stream. Each post emits a distinct musical pitch (root, fifth, octave) and ripple color when your boat's wake rolls past it.

  2. Test and listen to identify their pitch order—no floating numbers or HUD checklists.

  3. Glide past them from **lowest pitch to highest pitch**, then ring your Water Bell (`Space`) while the third post's harmonic tail is still ringing.

* **Cross-Water Clue**: Points the player toward **Silver Bend's Brass River Buoy** and hints that Nora tuned them to the same harmonic phrase.

### Stamp 06 — The Brass River Buoy

* **Water & Prop**: Silver Bend · `bell_buoy` · Asset: `06_brass_river_buoy.png`

* **Lens Required**: Any (faster and easier to reposition once **The Quiet Launch** is unlocked, or by reading eddies in the skiff)

* **Bottle Letter**:

  > *"The bend runs too fast for careful oars. Let the current take you past the brass buoys and listen: each tolls three beats on the surge, leaving the fourth beat open for the rower. Answer the quiet beat twice along the run. Far north, the twin stones of Moonlit Inlet wait for a slower breath."*

* **Multi-Step Puzzle Flow**:

  1. Enter Silver Bend's swift S-curve current and approach a `bell_buoy`. As the current rocks it, it tolls a clear **1 – 2 – 3 – \[rest\]** rhythmic phrase synced to the pond's harmonic pulse.

  2. Drift alongside the buoy *with* the current (without fighting upstream) and ring your Chime on the **open fourth beat**—the buoy rings back with a warm resonant harmony and a silver ring blooms across the water.

  3. Repeat cleanly at a second buoy further down the bend to complete the score.

* **Cross-Water Clue**: Points to **Moonlit Inlet's Twin Torii** and hints at its "slower breath" (the 90-second tide).

### Stamp 09 — The Crescent Torii

* **Water & Prop**: Moonlit Inlet · `mirror_torii` · Asset: `09_crescent_torii.png`

* **Lens Required**: **Midnight** + **Still** *(Late-Arc Lens Puzzle)*

* **Bottle Letter**:

  > *"The inlet breathes in and out every ninety seconds. Under a still midnight sky, the twin stones cast a crescent on the glass, but only in the brief hush when the tide turns. Drift between the pillars in that pause and ring the bamboo voice."*

* **Multi-Step Puzzle Flow**:

  1. Shift the Hour to **Midnight** and Weather to **Still** (at a Shrine/Pier instrument or using your portable Ink Clock & Weather Glass).

  2. Watch Moonlit Inlet's 90-second tidal current slow to zero—at slack tide, the shimmering crescent reflection locks cleanly into alignment between the `mirror_torii` pillars.

  3. Glide centered between the pillars during slack tide and ring the **Bamboo Wind Chime** (unlocked at 3 Stamps). The Torii answers with a deep, lingering chord that rolls across the cove.

## 5. Arc II — The Paper Fleet *(Current & Light Thread)*

*Arc Goal*: Makes finite carried **Wish Lanterns** and water currents feel tactile and clever. Completing Arc II grants the **Portable Painted Weather Glass** (after first using fixed Shrine Weather-Vanes).

### Stamp 03 — The Moss Stone Candle

* **Water & Prop**: Mossy Shallows · `offering_rock` · Asset: `03_moss_stone_candle.png`

* **Lens Required**: Any (**Dusk** makes the gentle current ribbons easiest to read)

* **Bottle Letter**:

  > *"Never set a light straight onto the mossy shelf—the oar wake scares the frogs away. Watch where the fallen pads drift, release one paper light upstream, and let the shallow meander deliver it softly to the stone. When an east breeze rises, stray lights from here find their way to Cattail Hollow."*

* **Multi-Step Puzzle Flow**:

  1. Refill your carried Wish Lanterns at a lit Shrine or Pier if needed, then observe the meandering current upstream of Mossy Shallows' `offering_rock` (visible via drifting leaves and gentle water streaks).

  2. Position your skiff at least one boat-length upstream (dropping a lantern right next to the rock won't count; the rock's frogs scatter if your hull is too close).

  3. Release a Wish Lantern into the stream and watch the meander carry it gently onto the mossy shelf—the stone warms, and frogs leap onto the surrounding pads to sing a soft triad.

* **Cross-Water Clue**: Explains how a **Breeze** carries stray lights into **Cattail Hollow**.

### Stamp 10 — The Woven Reed Nest

* **Water & Prop**: Cattail Hollow · `hollow_stump` · Asset: `10_woven_reed_nest.png`

* **Lens Required**: **Breeze** *(Mid-Arc Weather Lens)*

* **Bottle Letter**:

  > *"No current moves inside the cattail walls. A light dropped in the lagoon sits where you leave it. Call up a breeze at the eastern gap and let the wind carry two lanterns through the reeds into the hollow stump. Mina left her last folded note beneath the willows, where the rain forgets to fall."*

* **Multi-Step Puzzle Flow**:

  1. Notice that Cattail Hollow has zero water current—a Wish Lantern dropped inside stays still.

  2. Shift Weather to **Breeze** (at a Shrine Weather-Vane or with the Weather Glass) so wind gently pushes floating paper lanterns across calm water.

  3. Position yourself at the windward reed gap, release **two Wish Lanterns** (returning to a lit Shrine if you need to refill), and guide their path into the `hollow_stump` shrine without colliding with them.

* **Cross-Water Clue**: Points to **Willow Drift** and specifically hints at its rain-baffled canopy (*"where the rain forgets to fall"*).

### Stamp 04 — The Weeping Willow Frond

* **Water & Prop**: Willow Drift · `willow_canopy` · Asset: `04_weeping_willow_frond.png`

* **Lens Required**: **Rain** *(Late-Arc Weather Lens — showcases `willowRainBaffle`)*

* **Bottle Letter**:

  > *"When rain drums across the pond, the willow curtains hold a quiet, dry ring over the eddy. Slip beneath the boughs, loose a single paper light beside your bow, and ship your oars. Let the eddy turn you and your lantern one full circle together."*

* **Multi-Step Puzzle Flow**:

  1. Shift Weather to **Rain** and row beneath the hanging `willow_canopy` in Willow Drift—hear the rain patter drop to a warm, muffled hush inside the dry ring.

  2. Release one Wish Lantern into the circular eddy beside your hull, then **stop rowing completely** (`speed` carried purely by the circular current).

  3. Ride one full 360-degree turn of the eddy alongside your lantern. Golden koi rise beneath the dry circle, illuminating the water as the stamp seals.

## 6. Arc III — The Naturalist's Glass *(Observation, Chart & Sightline Thread)*

*Arc Goal*: Rewards patience, stealth rowing, reading underwater geography, and wide spatial awareness. Deepens the *Alba* / *Outer Wilds* sense of noticing quiet rules hidden in plain sight.

### Stamp 07 — The Wading Heron

* **Water & Prop**: Quiet Marsh · `ruined_boardwalk` · Asset: `07_wading_heron.png`

* **Lens Required**: Any (**Mist** or **Dawn** heightens the marsh's stillness)

* **Bottle Letter**:

  > *"The grey heron on the sunken boardwalk tolerates no hurry and no motor hum. Keep to the shadowed side of the pilings, pull slow strokes in the heavy peat, and freeze whenever it turns its head. Pass all three broken spans without lifting a wing. If you want clear water after this peat, look to Dragonfly Reach at midday."*

* **Multi-Step Puzzle Flow**:

  1. Row into Quiet Marsh in the **Rowboat Skiff** (the Quiet Launch's motor hum startles the heron). The *Patient Heron* Biome Moment places the heron atop the `ruined_boardwalk`.

  2. Glide along the shadowed side of the three boardwalk spans using slow, spaced strokes. Periodically the heron pauses and tilts its head toward the water (a clear visual + subtle audio cue).

  3. Ship your oars whenever it watches, then resume gently once it looks back down, clearing all three spans without flushing it. (If flushed, it simply settles back a moment later—zero punishment.)

* **Cross-Water Clue**: Points to **Dragonfly Reach** at **Jade (Midday)** for clear underwater visibility.

### Stamp 08 — The Azure Dragonfly

* **Water & Prop**: Dragonfly Reach · `sun_cairn` · Asset: `08_azure_dragonfly.png`

* **Lens Required**: **Jade** *(Mid-Arc Hour Lens — showcases peak underwater clarity)*

* **Bottle Letter**:

  > *"At high jade noon the reach turns clear as window glass, revealing three sunken slate stones pointing straight to the cairn. Rest your oars along that line until an azure wing settles on your bow, then carry your passenger gently to the nearest lily cluster without a single sharp stroke."*

* **Multi-Step Puzzle Flow**:

  1. Shift Hour to **Jade** so Dragonfly Reach's water turns transparent, revealing three submerged slate markers aligned toward the `sun_cairn`.

  2. Align your boat along the submerged slate line beside the cairn and sit still until an azure dragonfly perches on the bow.

  3. Use slow, smooth gliding strokes (no sharp turns or sprints) to ferry the perched dragonfly to the glowing lily cluster nearby—it lifts into a shimmering figure-eight above the pads, sealing the stamp.

* **Cross-Water Clue**: Idris's postscript notes that **Lotus Basin's Great Altar** answers only to **Dawn** light and a three-point chord from the water around it.

### Stamp 05 — The Open White Lotus

* **Water & Prop**: Lotus Basin · `giant_lotus_altar` · Asset: `05_open_white_lotus.png`

* **Lens Required**: **Dawn** + **Still** (or **Mist**) *(Late-Arc Lens Puzzle)*

* **Bottle Letter**:

  > *"Ordinary lotus buds open to a close bell, but the Great Altar asks for space. Come at dawn on still water, find the three pale rings breathing outward from its roots, and chime once from each corner of the triangle before gliding home to the bloom."*

* **Multi-Step Puzzle Flow**:

  1. Shift Hour to **Dawn** and Weather to **Still** (or **Mist**). Around Lotus Basin's canonical `giant_lotus_altar`, three luminous pale rings appear spaced \~180 units out in an equilateral triangle.

  2. Row to each outer ring and chime once—each ring holds a sustained harmonic note, visibly linking to the next with a faint golden water-thread.

  3. Once all three corners are humming in harmony, glide smoothly into the center of the altar as the Great White Lotus unfurls completely.

## 7. The Finale — Stamp 10: The Three-Flame Crest *(Harmonic Convergence)*

* **Water & Prop**: Lantern Cove · `shrine_plinth` & The Restored Boathouse · Asset: `02_three_flame_crest.png`

* **Unlock Requirement**: Seal all **9 Vignette Stamps** (Arcs I, II, and III) + **Boathouse Restored** (15 lit Shrines across the awakened region chain).

* **How It Begins**: A tenth amber-glass bottle drifts gently right up to the restored Boathouse slip, chiming softly. Its letter is written in three alternating hands (Nora, Soren & Mina, and Dr. Idris):

  > *"Every water remembers its own song, its own current, and its own hour. Bring three paper lights to the three sunken plinths of the cove, turn the sky to still midnight, and strike the center once—so the whole pond answers together."*

* **The Convergence Sequence**:

  1. **Light (Arc II)**: Carry 3 Wish Lanterns from the Boathouse and float one to each of Lantern Cove's three sunken stone plinths.

  2. **Lens (Arc III)**: Set your painted Water-Ink Clock to **Midnight** and Weather Glass to **Still**—the cove turns into a seamless starlit mirror.

  3. **Harmony (Arc I)**: Glide into the center of the three-flame triangle and ring your Chime once.

* **Payoff**: A cascading harmonic chord ripples outward from Lantern Cove across every lit Shrine in the pond; golden koi orbit the hull; fireflies lift from the reeds; the **Three-Flame Crest** blooms on the water; and the **Warm Kalimba** unlocks—leaving the entire pond permanently harmonized in free-play.

## 8. Pacing, Tool Unlocks & Progression Arc

How **D-06 (Light Ecology & Quiet Launch)**, **D-07 (Organic Tool Unlocks)**, and **D-08 (Pier Instruments → Portable Instruments)** weave into the 3×3 + 1 Vignettes:

| Journey Stage | Active Tools & Unlocks | Player Experience | 
| ----- | ----- | ----- | 
| **Opening (Lantern Cove)** | Pure rowing only (static Dusk, Still weather) | Learn the tactile oar rhythm, explore the hushed cove, find the **Water Bell** at the first Shrine, and receive **3 carried Wish Lanterns** at the Boathouse. | 
| **Act I (Inner Waters)** | **Chart & Compass** unlock upon leaving Lantern Cove; fixed **Stone Sundials** discovered at Outpost Piers | Light darkened regions to awaken wildlife & harmonic stems; find and solve the opening bottles of Arcs I–III (**01, 03, 07**). At **3 Stamps**, unlock the **Bamboo Wind Chime**. | 
| **Act II (Mid Waters & Restoration)** | Fixed **Shrine Weather-Vanes** discovered; **Boathouse Restoration** unlocks **The Quiet Launch** (cuts effortlessly through Silver Bend's swift currents); completing Arc I/II unlocks portable painted **Water-Ink Clock** & **Weather Glass** | Solve mid-arc bottles (**06, 10, 08**) combining currents, breeze, and jade water clarity. At **6 Stamps**, unlock the **Singing Bowl**. | 
| **Act III (Outer Lenses)** | Full instrument suite + Quiet Launch | Use Hour & Weather as deliberate lenses to solve the three arc finales (**09, 04, 05**) with zero fail states and rich *Journey/ABZÛ* musical swell. | 
| **Convergence (Finale)** | **Warm Kalimba** unlocked at 10/10 Stamps | Tenth bottle drifts to the Boathouse slip; perform **The Three-Flame Crest** convergence at Midnight in Lantern Cove. | 
