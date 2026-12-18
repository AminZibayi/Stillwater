# 08 — Click-to-Pickup Hit-Testing & Side-Offset Auto-Approach

Reference Companion to [Stillwater — Master Plan](./00_MASTER_PLAN.md) and [07 — Bottle Visuals & Buoyancy](./07_BOTTLE_VISUALS_AND_BUOYANCY.md).

This plan replaces the current proximity-ram pickup (`if (bDist < 72) collectDriftBottleActor`) with an intentional, cinematic **click-to-approach** interaction: the player clicks or taps a floating bottle, the skiff naturally rows along a gentle curved arc to pull up alongside it (port or starboard), glides to a quiet stop via hydrodynamic drag, and triggers the reach-and-pickup beat (Plan 09).

---

## 1. Pointer Hit-Testing & Hover Feedback (`src/input.ts`, `src/world.ts`)

### 1.1 Generous Hit Radius
* Base visual radius of a Drift Bottle in world space: `~18px`.
* **Desktop hit radius:** `30px` (`~1.65×` visual radius) in world coordinates (accounting for `ISO_SQUASH = 0.58`).
* **Touch hit radius:** `30px * TOUCH_HIT_SCALE` (`~43.5px`, reusing `TOUCH_HIT_SCALE = 1.45` already defined in `src/input.ts`).

### 1.2 World Query Helper (`src/world.ts`)
Expose a clean hit-test method on `PondWorld`:

```ts
public findDriftBottleAt(
  worldX: number,
  worldZ: number,
  hitRadius: number,
): { id: string; x: number; z: number } | null
```

* Iterates only over visible chunks with an active `driftBottle` where `pickupState === 'floating'`.
* Returns the nearest bottle within `hitRadius` (measured in true world distance `Math.hypot(db.x + db.driftOx - worldX, db.z + db.driftOz - worldZ)`).

### 1.3 Hover & Click Confirmation
* **Pointer Move:** Query `world.findDriftBottleAt(hoverWorld.x, hoverWorld.z, 30)`.
  * Set `db.hovered = true` on the hit bottle (driving the subtle breathing water-ring in Plan 07).
  * Set canvas cursor to `pointer` while hovering a bottle; revert to default otherwise.
* **Pointer Down / Click:** If a bottle is hit (and no UI overlay is open):
  * Prevent the click from also triggering a normal water-row stroke.
  * Emit one crisp confirmation water ripple at `(db.x, db.z)` (`vfx.spawnSoftWaterRing(..., { maxAlpha: 0.48, duration: 1.1 })`) + a tiny soft water-tap audio tick.
  * Start `rowing.startBottleApproach(bottle)` in `src/rowing.ts`.

---

## 2. Curved Side-Offset Auto-Approach (`src/rowing.ts`)

The boat must **never** steer directly over the center of the bottle. Instead, it computes a **side-offset dock point** aligned with the rower's torso on whichever side (port or starboard) requires less turning.

### 2.1 Approach State Machine

```ts
export type ApproachPhase = 'idle' | 'rowing' | 'gliding' | 'arrived';

export interface BottleApproachState {
  phase: ApproachPhase;
  bottleId: string;
  bottleX: number;
  bottleZ: number;
  side: 'port' | 'starboard'; // Which side of the boat the bottle sits on
  targetX: number;            // Offset stop point beside the bottle
  targetZ: number;
  timeoutSec: number;         // Safety bailout if obstructed by an island (~10s)
}
```

### 2.2 Computing the Side-Offset Target

1. Vector from boat to bottle: `dx = bottleX - boat.x`, `dz = bottleZ - boat.z`, `dist = Math.hypot(dx, dz)`.
2. Determine approach heading `approachAngle = Math.atan2(dz, dx)`.
3. Pick `side`: compare cross product of current `boat.facing` with `(dx, dz)` so the boat naturally curves to place the bottle on the nearer gunwale (`port` = left of boat, `starboard` = right of boat).
4. Perpendicular offset distance: `SIDE_OFFSET = 32` world units (`~0.8×` boat beam + comfortable arm-reach clearance).
5. Target point:
   * `perpAngle = approachAngle + (side === 'starboard' ? -Math.PI / 2 : Math.PI / 2)`
   * `targetX = bottleX + Math.cos(perpAngle) * SIDE_OFFSET`
   * `targetZ = bottleZ + Math.sin(perpAngle) * SIDE_OFFSET`
   * *(Note: Verify `targetX, targetZ` is clear of island collision polygons; if blocked, flip `side` to the opposite gunwale.)*

### 2.3 Steering, Stroke Cadence & Hydrodynamic Glide

| Phase | Condition | Boat Control Behavior |
| :--- | :--- | :--- |
| **`rowing`** | `distToTarget > 46` | Feed a smooth normalized steering vector `(mx, mz)` into the existing rowing controller so the **real two-phase Drive & Recovery oar animations** play naturally. Reduce stroke power smoothly as `distToTarget` drops below `95px`. |
| **`gliding`** | `distToTarget <= 46` | Cut new strokes (`mx = 0, mz = 0`) and apply a gentle yaw-alignment torque so the boat settles parallel to the bottle (`bottle` squarely beside the rower's torso) while hydrodynamic water drag slows the skiff naturally. |
| **`arrived`** | `distToTarget <= 26 && boatSpeed < 18` | Transition to `arrived` and fire `onBottleApproachArrived(bottleId, side)` to kick off the Plan 09 Gunwale Reach Pickup Beat. |

### 2.4 Graceful Cancellation Rules
* **Immediate Player Override:** The instant the player presses any movement key (`WASD` / Arrow keys) or clicks open water *outside* the bottle's hit radius, cancel `BottleApproachState` (`phase = 'idle'`) and return control seamlessly with zero jerk.
* **Obstacle / Timeout Safety:** If the boat gets nudged by an island shoreline and makes no progress for `2.5s` (or total approach exceeds `10s`), softly cancel the approach rather than looping forever.
* **Proximity Assist (Optional Accessibility):** If the player manually rows right up alongside a bottle (`dist < 42 && boatSpeed < 16`) without clicking, keep the hover cue pulsing gently—clicking it immediately triggers `arrived` (zero awkward circling).

---

## 3. File Touchpoints & Verification

* **Files:** `src/world.ts` (`findDriftBottleAt`, remove instant `bDist < 72` auto-collection), `src/input.ts` (hit-scale helper + pointer click priority), `src/rowing.ts` (`BottleApproachState`, side-offset target math, curved rowing & glide controller), `src/main.ts` (wire pointer hover/click to `world.findDriftBottleAt` and `rowing.startBottleApproach`).
* **Verification:**
  1. Click a bottle from `250px` away; verify the boat rows with normal alternating oar strokes, curves neatly beside the bottle without ramming it, and glides to a soft stop.
  2. Mid-approach, press `W` or `A`; confirm manual control resumes instantaneously on the same frame.
  3. Test with a bottle near an island shoreline; confirm the side-offset flips to the open-water side so the boat never beaches itself.
