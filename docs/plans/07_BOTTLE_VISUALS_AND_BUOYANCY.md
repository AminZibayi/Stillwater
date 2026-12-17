# 07 — Drift-Bottle 5-Layer Visuals & Coupled Harmonic Buoyancy

Reference Companion to [Stillwater — Master Plan](./00_MASTER_PLAN.md) and [05 — Visual, Audio & Asset Spec](./05_VISUAL_AUDIO_AND_ASSET_SPEC.md).

Currently in `src/world.ts` (lines 2104–2143), each Drift Bottle is rendered as a 4-vertex polygon (`moveTo(-7, 2)...`), a single stroke for the scroll, and a circle for the cork, bobbing on a single sine wave. This plan upgrades bottles to match *Stillwater*'s editorial hand-inked watercolor quality so they read as buoyant glass objects partially submerged *in* the water.

---

## 1. Visual Architecture: 5-Layer Waterline Composite

Each `DriftBottleActor` renders as a 5-layer hierarchy inside its world `Container` (sorted by `zIndex = Math.round(db.z)`):

| Layer (Bottom → Top) | Implementation | Visual Details |
| :--- | :--- | :--- |
| **1. Submerged Shadow & Refraction Tint** | Procedural `Graphics` ellipse | Soft dark teal-slate ellipse offset along the active biome light vector (`dx: +4, dy: +5`), `alpha: 0.22`, swaying slightly out-of-phase (`phase + 0.65`) with the bottle bob. |
| **2. Lower Submerged Hull (Clipped)** | Clipped sprite/graphic pass | Bottom `35%–40%` of the bottle rendered at reduced contrast (`alpha: 0.55`) and tinted toward `palette.waterDeep` so the lower belly visually sits *under* the water surface. |
| **3. Emergent Glass Body & Parchment Core** | Illustrated Sprite (`bottle_sea_glass.png` / `bottle_amber_glass.png`) or crisp procedural fallback | Tilted at a natural `28°–34°` buoyant resting angle (neck raised, base weighted). Sea-green glass for Dawn/Jade/day biomes; warm amber glass for Dusk/Midnight/Lantern biomes. Rolled twine-tied parchment scroll clearly legible inside. |
| **4. Waterline Meniscus Arc** | Procedural `Graphics` arc | Delicate off-white / `palette.ripple` foam meniscus curving right across the glass-water intersection (`y = 3.5px` in local space), softly oscillating with vertical heave so the waterline visibly laps against the glass. |
| **5. Specular Glint Sweep & Soft Aura** | Masked diagonal sheen + subtle radial `glow` sprite | Every `4.5s – 6.5s`, a slow diagonal specular highlight (`alpha: 0 → 0.45 → 0` over `0.85s`) sweeps across the upper shoulder of the glass so the bottle catches the player's eye naturally in peripheral vision without looking "arcade glowy". |

### Generated Asset Integration (`public/assets/bottles/`)
* `public/assets/bottles/bottle_sea_glass.png` — Editorial hand-inked watercolor pale sea-green drift bottle (`#10161B` ink linework, transparent PNG).
* `public/assets/bottles/bottle_amber_glass.png` — Editorial hand-inked watercolor warm amber-glass drift bottle (`#10161B` ink linework, transparent PNG).
* **Scale & Anchor:** Display at ~`34px × 34px` world footprint (`anchor: 0.5, 0.55`), dynamically tinted slightly (`0.15` blend) toward the active `THEMES` ambient light so it harmonizes with Midnight, Dawn, Jade, and Dusk palettes.
* **Waterline Clipping:** Use a lightweight local `Graphics` mask or split upper/lower alpha pass so the bottom `36%` of the sprite blends smoothly into the water plane.

---

## 2. Coupled Harmonic Buoyancy Physics

Replace `const bob = Math.sin(nowSec * 1.9 + db.phase) * 1.6;` with coupled harmonic buoyancy and boat-wake interaction:

### 2.1 Extended `DriftBottleActor` State (`src/world.ts`)

```ts
export interface DriftBottleActor {
  id: string;
  x: number;
  z: number;
  baseX: number;
  baseZ: number;
  phase: number;
  variant: 'sea-glass' | 'amber-glass';
  // Buoyancy & wake coupling
  driftOx: number;
  driftOz: number;
  vx: number;
  vz: number;
  angularVel: number;
  extraTilt: number;
  prevBobDeriv: number;
  glintTimer: number;
  hovered: boolean;
  // Pickup lift state (used by Plan 09)
  pickupState: 'floating' | 'lifting' | 'collected';
  pickupProgress: number;
  // Scene graph
  container: Container;
  shadowGfx: Graphics;
  bottleSprite: Sprite;
  meniscusGfx: Graphics;
  glintGfx: Graphics;
  hoverRingGfx: Graphics;
  glow: Sprite;
}
```

### 2.2 Wave Motion Equations (Per Frame)

```ts
// 1. Dual-frequency organic heave (never feels mechanical)
const heave =
  Math.sin(nowSec * 1.35 + db.phase) * 2.1 +
  Math.sin(nowSec * 0.62 + db.phase * 1.7) * 1.05;

// 2. Wave derivative drives pitch/roll tilt naturally
const bobDeriv =
  Math.cos(nowSec * 1.35 + db.phase) * 1.35 * 2.1 +
  Math.cos(nowSec * 0.62 + db.phase * 1.7) * 0.62 * 1.05;
const waveTilt = bobDeriv * 0.048; // ~±0.14 rad max

// 3. Trough-synced micro-ripple emission
// Emit when derivative crosses from negative -> positive (bottom of bob)
if (db.prevBobDeriv < 0 && bobDeriv >= 0 && db.pickupState === 'floating') {
  vfx.spawnSoftWaterRing(db.x + db.driftOx, db.z + db.driftOz, {
    startRadius: 10,
    endRadius: 32,
    duration: 2.2,
    maxAlpha: 0.28,
  });
}
db.prevBobDeriv = bobDeriv;
```

### 2.3 Boat Wake Impulse Coupling

When the player's boat passes within `150px` of a floating bottle:
* Compute proximity weight `w = Math.max(0, 1 - dist / 150)` and boat speed `spd = Math.hypot(boatVx, boatVz)`.
* Push the bottle gently outward from the boat's wake vector (`vx += nx * w * spd * 0.09`, `vz += nz * w * spd * 0.09`) and add a damped roll impulse (`angularVel += crossSign * w * spd * 0.004`).
* Apply soft spring-back toward `(baseX, baseZ)` (`k = 0.45`) and water damping (`damping = 0.92`) so the bottle bobs and drifts away from the hull, then lazily settles back into its pocket of water without ever clipping into islands.

---

## 3. Trough-Synced Ripples & Hover Ring (`src/vfx.ts`)

* **Trough Ripples:** Single soft-stroked isometric ellipse (`ISO_SQUASH = 0.58`), `strokeWidth: 1.0 → 0.4`, `alpha: 0.28 → 0` with cubic ease-out. Never stack hard concentric bands (per `AGENTS.md`).
* **Hover Cue (`hoverRingGfx`):** When `db.hovered === true`, draw a subtle, slow-breathing water ring (`radius: 17 + sin(nowSec * 2.6) * 2`, `alpha: 0.42`, tinted warm cream/ripple). No neon outlines or hard UI tooltips.

---

## 4. File Touchpoints & Verification

* **Files:** `src/world.ts` (`DriftBottleActor`, 5-layer sprite/graphics setup, coupled harmonic update & wake impulse), `src/vfx.ts` (`spawnSoftWaterRing`), `src/textures.ts` (preload `bottle_sea_glass.png` and `bottle_amber_glass.png`), `public/assets/manifest.json` (register `bottles` pack).
* **Verification:**
  1. Row past a bottle at moderate speed without clicking it; confirm it rocks and drifts outward in the boat's wake, then gently settles back.
  2. Switch between Dawn, Jade, Dusk, and Midnight themes; confirm the bottle tint, meniscus, and glint remain legible and harmonious.
  3. Confirm zero instant-ram collection occurs when brushing past a bottle (handing off collection exclusively to Plans 08 & 09).
