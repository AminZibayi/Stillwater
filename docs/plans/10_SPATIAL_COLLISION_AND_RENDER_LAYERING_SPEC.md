# Stillwater — Spatial Placement, Collision & Render-Layering Specification

> **Status**: Implementation Spec (v1.0)
> **Scope**: All world entities across the 16×8 toroidal pond (128 canonical chunks), covering deterministic chunk generation, runtime physics/steering, and PixiJS v8 scene-graph render order.

---

## 1. Problem Statement & Root Causes

In the prior 4-tier scene graph (`waterLayer` → `surfaceLayer` → `entityLayer` → `airLayer/lightLayer`), several spatial and visual invariants could break:

1. **Shrine colliding under/on an island edge**:
   - Random islands in `chunkView.ts` checked clearance against `sigPos` and other islands, but never against `lanPos` (deterministic `getChunkLanternWorldPos`).
   - Both `Island` (`zIndex = Math.round(isl.z)`) and `StoneLantern` (`zIndex = Math.round(lanZ + 8)`) shared `entityLayer`. Whenever a shrine sat on the northern half or rim of an island (`lanZ + 8 < isl.z`), the island painted its shoreline rim, moss, rocks, and tufts *over* the shrine base.
   - The collider guard (`dist < isl.r * 0.8`) left an unguarded rim band (`0.8r` to `1.0r`).
2. **Lily pads / lotuses overlapping solid landmarks**:
   - Pads checked `islands` and the origin boathouse at spawn, but not `lanPos`, `signatureProp`, or `outpostPier` (which spawned later).
   - Runtime boat/wake push updated `pad.ox / pad.oz` without clamping against solid obstacles, allowing wake to shove a lotus onto an island bank.
3. **Fish & Golden Koi swimming under or breaching out of islands**:
   - Fish spawned without solid checks, and neither `WorldSim.stepFish` nor `renderGoldenKoiPass` avoided `getActiveIslands()`. Fish could tunnel under islands and breach mid-island into `entityLayer`.
4. **Drifting leaves & drift bottles**:
   - Leaves had zero solid deflection (sliding under islands and popping out the far side).
   - Drift bottles only pushed out of `islands` at runtime, ignoring shrines, piers, and solid signature props, and did not validate their spawn point against solids.
5. **Cross-chunk seams**:
   - Spawn clearance checks only inspected the current chunk; stretched `whispering_reeds` islands (`xStretch = 1.42`, reaching `~105u`) and border-adjacent landmarks could collide across chunk edges.

---

## 2. Entity & Feature Taxonomy

| Class | Codebase Entities | Physical Domain | Render Tier |
| :--- | :--- | :--- | :--- |
| `terrain` | `Island` (incl. stretched `whispering_reeds` `1.42×0.68`, jagged `moonlit_inlet`), Origin Boathouse Islet | Opaque solid landmass, impassable | `terrainLayer` |
| `shrine` | `StoneLantern` + `weatherVaneGfx` + diegetic act rings | Solid vertical landmark; dual-mode (`mounted` on island plateau or `water`-anchored) | `entityLayer` |
| `pier` | `MooringPier` (`boathouse`, `outpost` + `sundialGfx`) + water slip zone | Solid dock colliders + reserved open-water docking slip (`slipRadius`) | Dock in `entityLayer`, slip in `surfaceLayer` |
| `solid_prop` | `shrine_plinth`, `offering_rock`, `sun_cairn`, `hollow_stump`, `ruined_boardwalk`, `mirror_torii` (twin pillars), `willow_canopy` (offset trunk) | Solid vertical obstacles (`SIGNATURE_PROP_PHYSICS.solid = true`) | `entityLayer` (canopy/lintel in `airLayer`) |
| `soft_prop` | `giant_lotus_altar`, `wind_chime_post`, `bell_buoy` | Non-solid interactive landmarks (`solid = false`) | `surfaceLayer` (`giant_lotus_altar`) / `entityLayer` |
| `pad_lotus` | `LilyPad` (`hasLotus`, `FrogState`) | Soft wake/hull-pushed floating flora | `surfaceLayer` (`zIndex = 1000 + Math.round(pz)`) |
| `reeds` | `ReedCluster` | Soft bendable vertical stalks | `entityLayer` |
| `boat` | Player `skiff` / `launch` | Dynamic Rapier2D hull + oars + rower | `entityLayer` |
| `floating_actor` | `WishLantern`, `DriftBottleActor` | Dynamic water-surface actors | `entityLayer` |
| `surface_debris` | `DriftingLeaf` | Ambient current-drifting leaf | `surfaceLayer` (`surfaceGfx`) |
| `subsurface` | `PondFish` (swimming), `GoldenKoiVisitor` | Underwater fauna (fish enters `entityLayer` only while breaching) | `subsurfaceLayer` (`subsurfaceGfx`) |
| `airborne` | `Dragonfly`, `AmbientBird`, flying Heron, `willow_canopy` foliage, `mirror_torii` lintel | Overhead actors & canopies | `airLayer` |

---

## 3. Spatial, Overlap & Render Matrix

**Relation Codes** (`SpatialRelation` in `src/sim/world/spatialRules.ts`):
- **`mount`** (`M`): Mountable in strict interior safe plateau only; forced to render *above* host via layer separation (`entityLayer` > `terrainLayer`).
- **`forbid`** (`X`): Strictly forbidden; enforced by spawn rejection + runtime push-out / steering.
- **`underpass`** (`U`): Row entity moves and renders cleanly *under* column entity (`subsurfaceLayer` < `surfaceLayer` < `entityLayer`).
- **`overlap`** (`O`): Soft overlap or spring/sway displacement allowed.
- **`separate_zsort`** (`S`): Footprints must not overlap; visual depth handled by `entityLayer` `zIndex = Math.round(z)`.
- **`overpass`** (`A`): Row entity always renders above in `airLayer`.

| Row ↓ vs. Col → | `terrain` | `shrine` | `pier` | `solid_prop` | `soft_prop` | `pad_lotus` | `reeds` | `boat` | `floating_actor` | `surface_debris` | `subsurface` | `airborne` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **`terrain`** | `X` | `M` / `X` | `X` | `X` | `X` | `X` | `X` | `X` | `X` | `X` | `X` | `U` |
| **`shrine`** | `M` / `X` | `X` | `X` | `X` | `X` | `X` | `X` | `S` | `S` | `X` | `X` | `U` |
| **`pier`** | `X` | `X` | `X` | `X` | `X` | `X` | `X` | `S` | `S` | `X` | `X` | `U` |
| **`solid_prop`** | `X` | `X` | `X` | `X` | `X` | `X` | `X` | `S` | `S` | `X` | `X` | `U` |
| **`soft_prop`** | `X` | `X` | `X` | `X` | `X` | `X` | `O` | `O` | `O` | `O` | `O` | `U` |
| **`pad_lotus`** | `X` | `X` | `X` | `X` | `X` | `O` | `O` | `O` | `O` | `O` | `O` | `U` |
| **`reeds`** | `X` | `X` | `X` | `X` | `O` | `O` | `O` | `O` | `O` | `O` | `O` | `U` |
| **`boat`** | `X` | `S` | `S` | `S` | `O` | `O` | `O` | `X` | `O` | `O` | `O` | `U` |
| **`floating_actor`** | `X` | `S` | `S` | `S` | `O` | `O` | `O` | `O` | `O` | `O` | `O` | `U` |
| **`surface_debris`** | `X` | `X` | `X` | `X` | `O` | `U` | `U` | `U` | `U` | `O` | `O` | `U` |
| **`subsurface`** | `X` | `X` | `X` | `X` | `U` | `U` | `U` | `U` | `U` | `U` | `O` | `U` |
| **`airborne`** | `A` | `A` | `A` | `A` | `A` | `A` | `A` | `A` | `A` | `A` | `A` | `O` |

*(Special exceptions encoded in `spatialRules.ts`: Origin Boathouse islet hosts the boathouse cabin/pier; `mirror_torii` center archway is passable between its twin solid pillars; `willow_canopy` cove is passable beside its offset solid trunk; pier docking slips are open water for `boat` and `floating_actor` while forbidding terrain/flora.)*

---

## 4. Special Cases & Exact Geometric Invariants

### 4.1 Shrine ↔ Island (Dual-Mode Mounting, Zero Edge/Under Clipping)
- **Anisotropic Island Extents** (`computeIslandExtents(biomeId, r)`):
  - `xStretch = biomeId === 'whispering_reeds' ? 1.42 : 1.0`
  - `zStretch = biomeId === 'whispering_reeds' ? 0.68 : 1.0`
  - `minWob = biomeId === 'moonlit_inlet' ? 0.74 : 0.84`
  - `maxWob = biomeId === 'moonlit_inlet' ? 1.04 : 1.14`
  - Outer visual ellipse: `rx = r * xStretch * maxWob`, `rz = r * zStretch * maxWob`.
  - Inner safe mounting plateau: `safePlateauRx = r * xStretch * minWob * 0.72`, `safePlateauRz = r * zStretch * minWob * 0.72`.
- **Two valid states only** (`evaluateShrineIslandRelation`):
  1. **`mounted`**: Shrine footprint (`lanR = 16`) fits strictly inside the inner safe plateau (`normDist <= 1` against `(safePlateauRx - lanR, safePlateauRz - lanR)`).
     - Host island excludes rocks and grass tufts within `26u` of the shrine base.
     - Redundant Rapier ball collider for the shrine is omitted (the host island collider encloses it).
     - Because islands render in `terrainLayer` and shrines render in `entityLayer`, a mounted shrine **always** draws above its host island regardless of `lanZ` vs `isl.z`.
  2. **`clear`** (water-anchored): Shrine center sits strictly outside `(rx + lanR + 28, rz + lanR + 28)` in world space.
  3. **`rim_conflict`** (forbidden): Any placement in the annulus between `mounted` and `clear` is strictly rejected during chunk generation.

### 4.2 Lily Pad / Lotus Rules
- **Never on terrain or solid structures**:
  - Spawn rejects any pad overlapping anisotropic islands (`+ pad.r + 18`), water-anchored shrines (`+ pad.r + 28`), piers (`+ pad.r + 42`), docking slips (`+ pad.r + 12`), solid signature props (`+ pad.r + 24`), and `giant_lotus_altar` (`+ pad.r + 58`).
  - Runtime wake/hull push in `lilyPadAndFrogPass.ts` clamps `(pad.x + pad.ox, pad.z + pad.oz)` outside all `ctx.solids` with `pad.r + 4` margin.
- **Controlled pad-to-pad overlap**:
  - Pad leaves within a cluster may softly overlap at their edges, while two pads with `hasLotus = true` maintain at least `18u` center separation so blooms never stack.
- **Render placement**:
  - `pad.container` lives in `surfaceLayer` (`sortableChildren = true`, `zIndex = 1000 + Math.round(pz)`), which sits **above** `subsurfaceLayer` (fish/koi swim underneath) and **below** `terrainLayer` and `entityLayer` (boat hull glides cleanly above pads; islands can never be overlapped by pads).

### 4.3 Fish & Golden Koi (Under Lotus = Yes, Under Island = No)
- **Subsurface rendering**: Swimming `PondFish` and `GoldenKoiVisitor` (plus koi glow) render in `subsurfaceLayer` (`subsurfaceGfx`), guaranteeing they glide cleanly under lily pads, lotuses, leaves, wake, and boats.
- **Spawn & runtime solid avoidance**:
  - `chunkView.ts` spawns fish strictly outside all solid footprints (`+ 22u` margin).
  - `WorldSim.stepFish` and `renderGoldenKoiPass` steer velocity tangentially around `solids` (`steerVelocityAroundSolids`) and clamp positions outside `solids` (`pushPointOutsideSolids`).
  - **Breach-arc guard**: Before `startFishBreach`, `isBreachArcClear` samples takeoff, midpoint, and landing of the parabolic leap against `solids` so fish never launch from or land on an island, pier, shrine, or solid prop.

### 4.4 Drifting Leaves & Drift Bottles
- **Drifting leaves**: `WorldSim.stepLeaf` deflects velocity and clamps position around `solids` (`+ 6u` margin) so leaves glide along shorelines instead of vanishing beneath islands.
- **Drift bottles**: Spawn position is validated against all chunk solids (nudged deterministically to open water if a plan point clips a solid); runtime push-out in `driftBottleView.ts` checks full `ctx.solids` (islands, shrines, piers, and solid signature props).

### 4.5 Cross-Chunk Seam Safety
- `computeNeighborLandmarkFootprints(cx, cz)` deterministically projects nearby chunk landmarks (shrines, signature props, outpost piers) from adjacent chunks `[-1..1]×[-1..1]` into the reservation list so islands, pads, and reeds near chunk borders never collide with a neighboring chunk's landmarks.

---

## 5. Scene-Graph Render Layer Contract

Implemented in `src/render/world/worldView.ts` and `src/app/systems/sceneSetup.ts`:

```text
worldRoot
├── 1. vfx.shimmerLayer
├── 2. world.waterLayer         (depth clouds, wave strokes)
├── 3. world.subsurfaceLayer    (swimming PondFish, GoldenKoiVisitor + koi glow)
├── 4. world.surfaceLayer       (sortable: surfaceGfx @ z=0 [leaves, reflections, slips, giant_lotus_altar], LilyPads/Lotuses @ z=1000+pz)
├── 5. vfx.underLayer           (boat wake, ripples, eddies)
├── 6. world.terrainLayer       (sortable: opaque Island banks/moss/rims, Boathouse Islet)
├── 7. world.entityLayer        (sortable by Math.round(z): Shrines, Piers, Cabins, Reeds, Solid Props, Drift Bottles, Wish Lanterns, Breaching Fish, Boat)
├── 8. world.lightLayer         (additive lantern/shrine/bottle glow pools)
├── 9. vfx.overLayer            (splashes, droplets, world fireflies)
└── 10. world.airLayer          (willow canopy, mirror_torii lintel, Dragonflies, AmbientBirds, flying Heron)
```

---

## 6. Deterministic Spawn-Reservation Pipeline (`chunkView.ts`)

1. **Reserve neighbor landmarks** (`computeNeighborLandmarkFootprints(cx, cz)`).
2. **Reserve Origin Boathouse** (islet + pier colliders + open-water slip) when `isOrigin`.
3. **Reserve Chunk Shrine** at `lanPos` and decide `mountedOnIsland = shouldMountShrineOnIsland(canonicalCx, canonicalCz, biome.id)`.
4. **Create & Reserve Signature Prop** at `sigPos` (solid colliders or surface altar footprint).
5. **Create & Reserve Outpost Pier** (when `hasPier`), reserving both dock collider (`r = 30`) and slip (`slipRadius = 58`).
6. **Generate Islands (`terrainLayer`)**:
   - If `mountedOnIsland`, spawn the sanctuary host island centered on `lanPos` (`r = 58` for origin, `54..62` otherwise) with rocks/tufts cleared within `26u` of center.
   - Spawn additional random islands rejecting any `rim_conflict` or overlap with water-anchored shrines, signature props, piers/slips, other islands, or neighbor landmarks.
7. **Create Stone Lantern (`entityLayer`)** with `mountedOnIsland` flag and conditional collider.
8. **Create Drift Bottle** (validated & nudged to open water if needed).
9. **Generate Reeds (`entityLayer`)** clear of all solid + slip footprints.
10. **Generate Lily Pads / Lotuses (`surfaceLayer`)** clear of all solid + slip + altar footprints, with lotus-to-lotus spacing.
11. **Generate Pond Fish (`subsurfaceLayer` / `entityLayer` on breach)** in open water clear of all solid footprints.
12. **Generate Drifting Leaves & Dragonflies** (leaves spawned outside solids; dragonflies never on frog-occupied pads).
