# **01 — World & All 10 Biomes Specification**

Parent Track: [Stillwater — Game Design & Enrichment Plan](./00_MASTER_PLAN.md) \| Target Repository: [Stillwater GitHub](https://github.com/AminZibayi/stillwater)

# **1\. Purpose & Core Shift**

## **1.1 Current Architecture in `src/world.ts`**

* **Coordinate Partitioning:** Infinite procedural plane divided into square chunks where `CHUNK_SIZE = 940`.  
* **RNG Pipeline:** World generation relies on deterministic seed hashing via `alea` coupled with 2D `simplex-noise`.  
* **Cosmetic Landmark Allocation:** The ten `LANDMARKS` constants currently function exclusively as non-functional discovery strings triggered when crossing chunk bounds. They exert no structural influence over generation parameters.  
* **Uniform Entity Density:** Entity distributions (islands, lily pads, reeds, frogs, fish schools) execute on homogeneous Poisson-disc or jittered grid budgets across every generated chunk regardless of geographic identity.

## **1.2 Target Architecture & Macro-Biome System**

* **Deterministic Macro-Biome Clustering:** Elevate landmarks to contiguous macro-regions spanning clusters of 2x2 to 3x3 chunks. Biome identity is determined by a continuous, low-frequency 2D noise sampler `biomeNoise(cx * 0.18, cz * 0.18)` mapped across a ten-point Voronoi-relaxed simplex domain.  
* **Continuous Edge Blending:** Inter-chunk borders calculate normalized distance falloffs to adjacent biome centroids, linearly interpolating entity budgets, water surface tints, and velocity vectors to prevent visual or kinematic discontinuities.  
* **Persistent Origin Hub:** Anchor Chunk `(0, 0)` with a handcrafted sanctuary containing the Boathouse and Old Pier, establishing an atmospheric mooring point and permanent functional home for the skiff.  
* **"Stage vs. Light" Design Boundary:** Orthogonal Boundary (Decided): Biomes represent "The Stage"—permanent geography, water currents, flora density, and physical landmarks. Biomes NEVER own global lighting, weather toggles, or time-gated mechanics; all 10 biomes function completely in any Time of Day and Weather, with lighting/weather acting purely as an atmospheric lens and optional Resonance Multiplier (see Plan 02).

# **2\. Origin Hub & Outpost Mooring Piers (Physical Wardrobe & Craft Docks)**

## **2.1 Placement & Spatial Geometry**

* **Coordinates:** Anchored along the leeward cove of a dedicated crescent islet centered at `(wx: 42, wz: -68)` within Chunk `(0, 0)`.  
* **Spawn Clearance Invariant:** Spawns clear of the skiff's initial coordinates `(0, 0)`. The default heading faces 30 degrees northwest into the open channel, maintaining a clean 80-unit clearance radius devoid of static colliders.  
* **Pier Footprint:** An L-shaped weathered cedar pier extending 48 units into the basin, lined with three low mooring bollards and two warm iron lantern posts.

## **2.2 Gameplay & Progression Functionality**

* **Atmospheric Mooring:** Serves as a tactile home base where players can coast into a designated docking slip. Contact at low speed automatically tethers the skiff and dampens water chop.  
* **Inspection & Customization Station:**  
  * **Illustrated Field Journal:** Interacting with the pier desk opens the local catalog of discovered fish species, recorded birds, chime frequencies, and drift lore.  
  * **Cosmetic Outfitting:** A rustic changing screen and dock cradle allow live toggling of unlocked Character Costumes and Boat Skins.  
* **Boathouse Restoration:** Mid-to-late game materials recovered from water debris unlock structural repairs. Restoring the slip awards the *Quiet Launch* mechanism and mounts the *Brass Whisper-Tiller* (+15% glide efficiency and silent glide turns).

## **2.3 Physics & Agent Invariants**

* **Rapier2D Integration:** The Boathouse walls and pier pilings register as static rigid bodies with compound cuboid colliders:  
  * Boathouse Foundation: `ColliderDesc.cuboid(32.0, 24.0)`  
  * Pier Gangway: `ColliderDesc.cuboid(8.0, 48.0)`  
* **Steering Avoidance:** The hub registers its combined oriented bounding box directly into `getActiveIslands()`, ensuring the click-to-steer A* pathfinding and boid obstacle-avoidance vectors treat the pier as an impassable obstacle.

## **2.4 Outpost Mooring Piers**

* **Deterministic Outpost Allocation:** Because Wardrobe Access (swapping Character Costumes and Boat Skins) and Craft Switching (Rowboat Skiff \<-\> standalone Quiet Launch) are restricted EXCLUSIVELY to physical pier landmarks, the world places sparse, deterministic **Outpost Mooring Piers** (roughly 1 per 4x4 chunk macro-grid, tucked calmly along an island edge).  
* **Docking Ritual & Parity:** Outpost Piers are smaller, weathered wooden docks with a single warm mooring lantern—offering the exact same physical docking ritual to swap costumes, boat skins, or board the unlocked standalone Quiet Launch without forcing players to row all the way back to (0, 0).  
* **Physics & Navigation Invariants:** Like the Origin Boathouse, every Outpost Pier registers both a Rapier2D static collider and an entry in `getActiveIslands()`.

# **3\. Complete Specification of All 10 Biomes**

| Biome Index & Landmark | Primary Geometry Profile | Base Flow Vector | Signature Prop / Landmark | Primary Flora / Fauna Density |
| :---- | :---- | :---- | :---- | :---- |
| **01: Whispering Reeds** | Narrow winding braided channels; elongated sandbars | 12–18 u/s (directional) | Resonant Wind-Chime Reed Posts | Dense reed walls; shy channel-edge fish |
| **02: Lantern Cove** | Sheltered crescent bay; calm inner basin | 0–4 u/s (near-zero) | Resonant Shrine Ring & Sunken Plinth | Clustered pads; persistent dusk fireflies |
| **03: Mossy Shallows** | Broad shallow flat; low stepping-stone boulders | 4–7 u/s (meandering) | Mossy Stepping-Stone Offering Rocks | Dense frogs on moss pads; clear-water fish |
| **04: Willow Drift** | Expansive open basin; overhanging canopies | 8–12 u/s (circular gyre) | Willow Curtain Alcoves (airLayer) | Drifting willow leaves; golden koi; dragonflies |
| **05: Lotus Basin** | Serene open water; expansive circular pads | 0–3 u/s (stagnant) | Giant Blossom Altar & Pentatonic Buds | 60%+ blooming lotus pads; surface water-striders |
| **06: Silver Bend** | Sweeping S-curve river; smooth pebble shoals | 18–26 u/s (downstream) | Driftwood Mile-Markers & Bell Buoys | Leaping silver fish; inner-bend pad eddies |
| **07: Quiet Marsh** | Peat hummock bog; sunken timber labyrinth | 0–2 u/s (stagnant) | Ruined Timber Boardwalk & Sunken Skiff | Dense bullfrogs; wading heron; mist ribbons |
| **08: Dragonfly Reach** | Wide sunlit channels; slender low islets | 6–10 u/s (wind-drift) | Sun-Warmed Cairn Stones | High dragonfly count; frog-free basking pads |
| **09: Moonlit Inlet** | Fjord-like inlet; tall vertical slate rocks | 6–10 u/s (sine tide) | Mirror Stone Torii & Reflection Pool | Luminous abyssal fish; canyon fireflies |
| **10: Cattail Hollow** | Enclosed circular lagoon; steep grassy knolls | 0 u/s (dead calm) | Hollow Stump Shrine & Woven Reed Nest | Heavy cattails; floating fluff; reactive frogs |

## **3.1 Whispering Reeds**

* **Spatial Layout & Geometry:** A labyrinth of narrow, sinuous waterways constrained by elongated sandbar islands. Open water channels rarely exceed 60 units in width, enforcing precise rudder work and rhythmic stroke pacing.  
* **Water Current Vector:** A disciplined, channel-aligned stream flowing at 12–18 u/s that guides the skiff and drifting lanterns through serpentine turns.  
* **Flora & Fauna Density:**  
  * Reeds: Maximum density (35–50 stalks per 100 sq units) forming opaque natural perimeter walls.  
  * Lily Pads: Sparse, isolated in small leeward sandbar hollows.  
  * Fauna: Darting minnows that break into evasive ripples when oars enter the water.  
* **Signature Interactive Prop:** *Wind-Chime Reed Posts*. Slender bamboo stakes lashed with hollow chimes planted along narrow bends. Skiff wakes cause them to tilt and chime in melodic succession.  
* **Audio Layer Accent (Tone.js):** Stereo-panned pink noise running through a high-shelf bandpass filter (3.2 kHz to 5.8 kHz) to evoke rustling dry stalks, with soft pentatonic woodblock strikes triggered by post interactions.  
* **Visual & Asset Needs:** Procedural multi-joint reed stalk shaders, segmented sandbar land-slice assets, and textured bamboo chime posts with dynamic physics tilt.

## **3.2 Lantern Cove**

* **Spatial Layout & Geometry:** A protective crescent bay enclosed by three massive, curved rock islets. The entrance spans 80 units before expanding into a circular inland lagoon with glassy water.  
* **Water Current Vector:** Near-zero flow (0–4 u/s), creating a mirrored surface undisturbed by drift.  
* **Flora & Fauna Density:**  
  * Reeds: Low, confined to exterior marine perimeters.  
  * Lily Pads: Moderate, floating in circular formations around the center.  
  * Fauna: Dense swarms of ambient fireflies (*Photinus*) active during all lighting conditions.  
* **Signature Interactive Prop:** *Resonant Shrine Ring*. Five ancient stone lanterns arranged in an open circle around a partially submerged stone plinth. Lighting all lanterns with chime ripples emits a persistent harmonic drone.  
* **Audio Layer Accent (Tone.js):** Extended algorithmic reverb decay (4.2 seconds, 0.65 wet) applied to all chime synthesis instances, accented by a warm sub-sine drone (110 Hz, A2) when near the central plinth.  
* **Visual & Asset Needs:** Weathered carved-granite lanterns with emissive inner faces, submerged mossy flagstone decals, and point-light bloom passes on the water surface.

## **3.3 Mossy Shallows**

* **Spatial Layout & Geometry:** Expansive, flat-bottomed shallows dotted with fields of rounded river rocks, low gravel bars, and shallow depth banks. Water depth reads visually through a clear emerald tint.  
* **Water Current Vector:** Slow, wandering drift (4–7 u/s) that gently branches around dense rock groupings.  
* **Flora & Fauna Density:**  
  * Reeds: Low to moderate, clustered behind boulder clusters.  
  * Lily Pads: Abundant, rimmed with thick green moss along their outer edges.  
  * Fauna: Highest frog concentration in the world; slow pond carp moving lazily through visible shallows.  
* **Signature Interactive Prop:** *Stepping-Stone Offering Rocks*. Flat-topped glacial erratics rising just above the waterline. Lanterns drifting into their mossy clefts catch gently, locking into place to illuminate the waterbed.  
* **Audio Accent (Tone.js):** Layered, multi-voice granular frog vocalizations (pitch-shifted bandpass chirps between 180 Hz and 420 Hz) accompanied by close-mic water lapping textures.  
* **Visual & Asset Needs:** Rounded moss-topped boulder models with underwater base geometries, emerald-tinted waterbed texture masks, and custom mossy pad edge sprites.

## **3.4 Willow Drift**

* **Spatial Layout & Geometry:** A wide, open basin flanked by tall islands supporting weeping willow canopies. The willow foliage extends overhead, rendered on `airLayer` so the skiff glides smoothly beneath the hanging fronds.  
* **Water Current Vector:** A broad, circular gyre (8–12 u/s) centered on the basin that slowly rotates drifting leaves and lanterns in long, graceful arcs.  
* **Flora & Fauna Density:**  
  * Reeds: Sparse, relegated to peripheral shorelines.  
  * Drifting Foliage: Maximum leaf litter drifting along current streamlines.  
  * Fauna: Rare golden koi that breach alongside the hull during sustained moments of zero rowing input; perched azure dragonflies.  
* **Signature Interactive Prop:** *Willow Curtain Alcoves*. Trailing curtains of willow leaves suspended from `airLayer`. Drifting through them brushes the boat deck, clearing all wake chop and rewarding the player with a short-term Stillness bonus.  
* **Audio Accent (Tone.js):** High-register wind chimes (tuned to an E-major pentatonic scale) combined with soft, filtered white-noise sweeps that mimic leaves rustling in an overhead breeze.  
* **Visual & Asset Needs:** Multi-segmented overhead willow canopy graphics with sine-wave sway deformation, floating golden willow leaf particle emitters, and animated golden koi silhouettes.

## **3.5 Lotus Basin**

* **Spatial Layout & Geometry:** An expansive, glass-flat expanse devoid of sharp rocks or constricting shoals, designed for effortless, sprawling rowing lines.  
* **Water Current Vector:** Stagnant (0–3 u/s) to keep large blossom configurations stable.  
* **Flora & Fauna Density:**  
  * Reeds: Zero to negligible.  
  * Lily Pads: Extreme density arranged in radial, floating rings; over 60% carry closed lotus buds.  
  * Fauna: Skittering water-striders generating tiny ripple rings; calm surface fish.  
* **Signature Interactive Prop:** *Giant Blossom Altar*. A massive, eight-lobed floating pad structure at the biome's center. Striking five surrounding bud lanterns with chime ripples causes the giant central bloom to unfurl, revealing a soft beacon.  
* **Audio Accent (Tone.js):** Tuned crystal bell strikes (F\#5, G\#5, A\#5, C\#6, D\#6) triggered sequentially as individual lotus flowers unfurl their petals.  
* **Visual & Asset Needs:** Three-tier parametric lotus bloom sprites (tight bud, opening bloom, fully opened radiant flower) and custom emissive glow maps for blossom centers.

## **3.6 Silver Bend**

* **Spatial Layout & Geometry:** A broad, parabolic S-curve river channel bordered by polished white pebble beaches and gently sloping river banks. Sightlines remain clear across the turn.  
* **Water Current Vector:** High-velocity river stream (18–26 u/s) oriented tangentially along the river curve, allowing effortless coasting and downstream lantern parades.  
* **Flora & Fauna Density:**  
  * Reeds: Very sparse, unable to establish roots in the high current.  
  * Lily Pads: Low; forced into calm recirculating eddies along the inner banks.  
  * Fauna: Dense populations of silver river trout that frequently leap across the skiff's path.  
* **Signature Interactive Prop:** *Driftwood Mile-Markers & Bell Buoys*. Weathered timber buoys tethered to stone sinkers along the channel edge, each carrying a miniature brass bell that rings when struck by boat wakes.  
* **Audio Accent (Tone.js):** Warm pink noise bandpass centered around 800 Hz to simulate continuous river murmurs, interspersed with bright, high-Q brass strikes (C6, 1046 Hz) as buoys sway.  
* **Visual & Asset Needs:** Pebble-bar shore tiles, foam particle emitters aligned with high-velocity vectors, and bobbing wooden marker buoys with brass bell fittings.

## **3.7 Quiet Marsh**

* **Spatial Layout & Geometry:** A low, misty swamp dominated by tangled peat hummocks, decaying half-submerged timber logs, and claustrophobic shallow waterways.  
* **Water Current Vector:** Stagnant (0–2 u/s) with an increased boat drag factor (+20% hull friction) simulating thick, shallow peat water.  
* **Flora & Fauna Density:**  
  * Reeds: Patchy, dark brown reeds intermixed with rotten branches.  
  * Lily Pads: Sparse, weathered, and decaying.  
  * Fauna: Heavy concentrations of bullfrogs; solitary Great Blue Herons perched on hummocks that calmly take flight if approached within 90 units.  
* **Signature Interactive Prop:** *Ruined Boardwalk & Sunken Skiff*. The skeletal remains of a collapsed timber walkway ending at a half-submerged wooden rowboat. A high-value spawn location for corked Drift Bottles and historical notes.  
* **Audio Accent (Tone.js):** Heavy acoustic dampening with a low-pass filter on master wet signals (cut at 1.8 kHz), low wood creaks, and deep resonant bullfrog croaks (85 Hz to 130 Hz).  
* **Visual & Asset Needs:** Half-submerged mossy log colliders, broken wooden piling assets, heron flight frame-strips, and layered drifting mist sheets on the midground canvas.

## **3.8 Dragonfly Reach**

* **Spatial Layout & Geometry:** Wide, sunlit channels broken by slender sandbars, smooth flat sunning stones, and low-growing bank foliage.  
* **Water Current Vector:** Light, steady surface drift (6–10 u/s) driven by ambient wind patterns.  
* **Flora & Fauna Density:**  
  * Reeds: Moderate, growing in isolated clusters.  
  * Lily Pads: Abundant, but systematically clear of frogs on open pads to respect perching invariants.  
  * Fauna: Dense dragonfly populations moving in synchronized, gliding formations.  
* **Signature Interactive Prop:** *Sun-Warmed Cairn Stones*. Stacked slate cairns resting on low river rocks. Lingering motionlessly near a cairn attracts dragonflies, which land on the skiff's prow and oars.  
* **Audio Accent (Tone.js):** Rapid stereo-panned comb filters and flutter-modulated sine envelopes simulating insect wings, underpinned by a bright, airy major-seventh synth pad.  
* **Visual & Asset Needs:** Iridescent dragonfly sprites across three color variations (Azure, Amber, Emerald), stacked slate cairn models, and shimmering caustic water-highlight overlays.

## **3.9 Moonlit Inlet**

* **Spatial Layout & Geometry:** A deep, fjord-like channel flanked by towering slate cliffs that cast long dark silhouettes across the water, opening into a still reflecting basin.  
* **Water Current Vector:** A slow, tidal sine-wave current oscillating between -8 u/s and \+8 u/s over an uninterrupted 90-second cycle.  
* **Flora & Fauna Density:**  
  * Reeds: Sparse, clinging strictly to cliff bases.  
  * Lily Pads: Minimal.  
  * Fauna: Luminous abyssal fish silhouettes swimming deep beneath the skiff; small clusters of cliffside fireflies.  
* **Signature Interactive Prop:** *Mirror Stone Torii & Sea-Stacks*. Dual monolithic slate pillars framing a pool that reflects ambient night lighting, doubling the propagation speed and reach of chime ripples.  
* **Audio Accent (Tone.js):** Deep Tibetan singing-bowl fundamentals (146.8 Hz, D3) with a sprawling algorithmic reverb tail (6.5 seconds) simulating wide rock walls.  
* **Visual & Asset Needs:** Monolithic dark slate rock silhouettes, timber-and-slate torii gate assemblies, and deep starfield water-reflection shader configurations.

## **3.10 Cattail Hollow**

* **Spatial Layout & Geometry:** A circular lagoon sheltered by high, grassy knolls and thick walls of cattails. The narrow entry channel prevents outside chop from entering.  
* **Water Current Vector:** Dead calm (0.0 u/s), completely insulated from external wind and river flow.  
* **Flora & Fauna Density:**  
  * Cattails: Maximum density (40+ per 100 sq units) bearing fuzzy brown spikes and shedding airborne seed fluff.  
  * Lily Pads: Dense, clean circular mats.  
  * Fauna: Inquisitive green frogs that croak in response to player chimes; calm schools of sunfish.  
* **Signature Interactive Prop:** *Hollow Stump Shrine & Woven Reed Nest*. A massive, hollowed-out ancient willow stump resting in the shallows. Lanterns guided into its interior nest settle permanently, emitting a warm glow.  
* **Audio Accent (Tone.js):** Warm, intimate acoustic environment featuring delicate kalimba plucks, close-range cricket chirps, and the soft rustle of brushed cattail leaves.  
* **Visual & Asset Needs:** High-resolution cattail assets, floating seed-fluff particle systems, hollow mossy stump illustrations, and cozy warm-white lighting nodes.

# **4\. Technical Integration Notes (`src/world.ts` & `src/rowing.ts`)**

## **4.1 Macro-Biome Sampling Pipeline**

Biome allocation must be evaluated through a pure, deterministic chunk sampling function:t  
export interface BiomeDefinition {  
id: string;  
name: string;  
currentVector: (wx: number, wz: number, elapsed: number) \=\> { vx: number; vz: number };  
entityWeights: {  
reeds: number;  
lilyPads: number;  
frogs: number;  
dragonflies: number;  
fishSchools: number;  
};  
audioProfile: string;  
waterTint: number;  
}

export function getBiomeAt(cx: number, cz: number): BiomeDefinition {  
if (cx \=== 0 && cz \=== 0\) {  
return BIOMES.ORIGIN_HUB;  
}  
// Low-frequency sampling to establish 2x2 and 3x3 contiguous regions  
const scale \= 0.18;  
const n \= biomeSimplex.noise2D(cx * scale, cz * scale);  
const normalized \= Math.floor(((n \+ 1.0) * 0.5) * 10\) % 10;  
return BIOME_LOOKUP_TABLE\[normalized\];  
}

````

Border chunks must compute an interpolated weighting across adjacent biome neighbors based on distance to the chunk boundary, allowing entity densities and water tints to blend without visible seams.

### 4.2 Dynamic Water Current Field Integration
In `src/rowing.ts`, `BoatSimulation.step(dt)` must query the current field and apply force vectors directly to the skiff's linear momentum:

```typescript
// Inside BoatSimulation.step(dt)
const current = getBiomeCurrentAt(this.position.x, this.position.y, this.elapsedTime);
this.velocity.x += current.vx * dt * 0.45;
this.velocity.y += current.vz * dt * 0.45;

// WishLantern drift updates
for (const lantern of activeLanterns) {
  const lCurrent = getBiomeCurrentAt(lantern.x, lantern.z, this.elapsedTime);
  lantern.vx = lantern.vx * 0.95 + lCurrent.vx * 0.05;
  lantern.vz = lantern.vz * 0.95 + lCurrent.vz * 0.05;
  lantern.x += lantern.vx * dt;
  lantern.z += lantern.vz * dt;
}
````

## **4.3 Physics & Navigation Invariants**

* **Compound Colliders:** Every signature prop with physical geometry (the Boathouse pier, sunken plinths, stone cairns, submerged logs, and torii pillars) must instantiate a static Rapier2D rigid body with exact bounding dimensions:

```
const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(prop.x, prop.z);
const body = world.createRigidBody(bodyDesc);
const colliderDesc = RAPIER.ColliderDesc.cuboid(prop.halfWidth, prop.halfHeight);
world.createCollider(colliderDesc, body);
```

* **Click-to-Steer Alignment:** All solid prop footprints must register within the global `getActiveIslands()` array:

```
// Maintain click-to-steer avoidance invariant
activeIslands.push({
  x: prop.x,
  z: prop.z,
  radius: prop.boundingRadius,
  isNavObstacle: true
});
```

* **Flora/Fauna Conflict Prevention:** Dragonfly perching logic must query lily pad states to ensure dragonflies never pick an occupied pad:

```
// Strict AGENTS.md invariant enforcement
const availablePads = chunkPads.filter(pad => !pad.hasFrog && !pad.isSubmerged);
if (availablePads.length > 0) {
  spawnDragonflyPerch(availablePads[Math.floor(rng() * availablePads.length)]);
}
```
