# 09 — Gunwale Reach Pickup Beat & Textured Paper Letter Reveal

Reference Companion to [Stillwater — Master Plan](./00_MASTER_PLAN.md), [05 — Visual, Audio & Asset Spec](./05_VISUAL_AUDIO_AND_ASSET_SPEC.md), and [08 — Bottle Click-to-Approach](./08_BOTTLE_CLICK_APPROACH_AND_STEERING.md).

Once the skiff glides to a quiet stop beside a Drift Bottle (`onBottleApproachArrived`), this plan orchestrates the tactile **~0.85s character pickup beat** followed by the **textured parchment letter reveal** using *Stillwater*'s existing high-resolution paper assets (`public/assets/postcards/*.png`) and the newly generated botanical wax seal (`public/assets/bottles/letter_wax_seal.png`).

---

## 1. The Gunwale Reach Pickup Beat (~0.85s)

Executed live in the PixiJS world with zero screen freeze.

### Choreography Timeline

| Beat | Timing | System | Visual & Motion Details | Audio (`src/audio.ts`) |
| :--- | :--- | :--- | :--- | :--- |
| **1. Lean & Reach** | `0.00s – 0.35s` | `src/boatRenderer.ts` | Rower shifts torso lean (`±14°` toward the `port` or `starboard` gunwale), turns head `8°` toward the bottle, and extends the near arm smoothly over the boat's rim using cubic ease-in-out joint interpolation. The boat responds with a subtle `2.5°` sympathetic roll toward the pickup side. | Soft hull wood creak / subtle cloth rustle. |
| **2. Water Lift Apex** | `0.35s – 0.55s` | `src/world.ts` + `src/vfx.ts` | Bottle transitions `pickupState = 'lifting'`: rises vertically `+14px` out of the water, rotates smoothly from its `30°` float angle to upright (`0°`), and scales slightly (`1.0 → 0.85`) as it moves into the character's hand. At `t = 0.35s`, `src/vfx.ts` spawns `4–6` bright gravity-arc water droplets + one wider disturbed-surface ripple (`radius: 14px → 44px`). | Soft water-lift drip (`350ms`) followed by a gentle hollow glass clink (`480ms`). |
| **3. Settle & Uncork** | `0.55s – 0.85s` | `src/boatRenderer.ts` + `src/world.ts` | Character leans back to neutral posture, boat roll damps back to `0°`, bottle fades into the boat interior (`alpha: 1 → 0`), and `collectDriftBottleActor` finalizes state. At `t = 0.72s`, trigger a quiet, muted cork-pop cue right before the letter unfurls. | Muted warm cork *pop* (`720ms`) + soft paper slide (`800ms`). |

### `BoatRenderer` Pickup Hook (`src/boatRenderer.ts`)

```ts
export interface PickupPoseState {
  active: boolean;
  side: 'port' | 'starboard';
  progress: number; // 0..1 over 0.85s
}
```

Drive lean and reach curves with a bell envelope:
* `reachWeight = progress < 0.42 ? easeInOutCubic(progress / 0.42) : 1 - easeInOutCubic((progress - 0.42) / 0.58)`
* Apply `reachWeight` to:
  * Torso lateral offset & shoulder twist toward `side`
  * Near-side arm IK / elbow extension toward the gunwale rim
  * Head yaw (`+8°` or `-8°`)
  * Hull roll bias (`+0.045 rad` on `starboard`, `-0.045 rad` on `port`)

---

## 2. Textured Paper Letter Modal (`src/ui.ts` & `src/styles.css`)

Immediately after the pickup beat (`t = 0.85s`), open the Drift-Bottle Letter Sheet while keeping the live pond gently drifting behind it.

### 2.1 Paper Texture Selection (Existing Postcard Assets)
Map each biome/theme to one of the four existing high-res paper textures in `public/assets/postcards/`:

| Active Theme / Biome Mood | Paper Texture Asset | Ink Text Color |
| :--- | :--- | :--- |
| Dawn / Morning Chorus | `public/assets/postcards/02_dawn_blush.png` | `#1E242B` |
| Jade / Whispering Reeds / Quiet Marsh | `public/assets/postcards/01_cream_linen.png` | `#161E24` |
| Mist / Silver Bend / Raindrop Sanctuary | `public/assets/postcards/03_seasalt_mist.png` | `#152028` |
| Dusk / Midnight / Lantern Cove | `public/assets/postcards/04_dusk_amber.png` | `#231B15` |

### 2.2 Tactile Letter Styling & Craft
* **Alive Backdrop:** Softly dim the canvas with `background: rgba(12, 18, 22, 0.36); backdrop-filter: blur(2.5px);`—never opaque black.
* **Unfurl Entrance (`550ms`):**
  * Animate the sheet from a rolled/folded state using `clip-path: inset(12% 0 12% 0 round 6px)` → `inset(0% 0 0% 0 round 4px)`, combined with `transform: translateY(18px) scaleY(0.92) rotate(-0.8deg)` → `translateY(0) scaleY(1) rotate(0deg)` (`cubic-bezier(0.22, 1, 0.36, 1)`).
* **Fold Creases & Deckled Shadow:**
  * Overlay two ultra-subtle horizontal linear gradients at `33%` and `66%` height (`rgba(16, 22, 27, 0.05)` + `rgba(255, 255, 255, 0.14)`) to evoke a note that was rolled and folded inside glass.
  * Soft multi-layered drop shadow (`0 18px 42px rgba(10, 15, 20, 0.34), 0 2px 8px rgba(10, 15, 20, 0.18)`) + subtle inner paper-edge highlight.
* **Typography & Localization (RTL-Ready):**
  * Header: Biome/origin line in tracked small-caps sans-serif (`opacity: 0.62`).
  * Body: Poetic bottle note in `Newsreader` (English) or `Vazirmatn` / `Amiri` (Persian, `dir="auto"`), revealed with a soft top-to-bottom opacity fade `120ms` after the sheet settles.
* **Botanical Wax Seal Emblem:**
  * Place `public/assets/bottles/letter_wax_seal.png` (`52px × 52px`) in the bottom-right corner (bottom-left in RTL) at `opacity: 0.88` with a soft paper-contact shadow (`filter: drop-shadow(0 2px 3px rgba(16, 22, 27, 0.22))`).
* **Dismissal & Fold-to-Journal Exit (`350ms`):**
  * Quiet footer button: `"Fold & Keep"` (or `"Tuck into Journal"`). Clicking outside the sheet or pressing `Escape` also dismisses cleanly.
  * On dismiss, play a soft paper-fold sound and animate the sheet downward with a gentle `scale(0.94)` + `translateY(20px)` fade.
  * **Unlock Queue Handoff:** Once the letter modal closes (`isOverlayOpen() === false`), the FIFO `UnlockQueueController` from Plan 06 automatically flushes—so if collecting this bottle earned a Keepsake Stamp, the **Water-Reflection Stamp** ritual blooms smoothly on the water right after the player finishes reading!

---

## 3. Sample CSS Keyframes (`src/styles.css`)

```css
.bottle-letter-backdrop {
  position: fixed;
  inset: 0;
  display: grid;
  place-items: center;
  background: rgba(12, 18, 22, 0.36);
  backdrop-filter: blur(2.5px);
  z-index: 42;
  opacity: 0;
  transition: opacity 320ms ease;
}

.bottle-letter-backdrop.is-open {
  opacity: 1;
}

.bottle-letter-sheet {
  position: relative;
  width: min(90vw, 440px);
  padding: 2.25rem 2.1rem 1.85rem;
  background-size: cover;
  background-position: center;
  border-radius: 4px;
  box-shadow:
    0 18px 42px rgba(10, 15, 20, 0.34),
    0 2px 8px rgba(10, 15, 20, 0.18),
    inset 0 0 0 1px rgba(255, 250, 240, 0.28);
  animation: bottle-letter-unfurl 550ms cubic-bezier(0.22, 1, 0.36, 1) forwards;
}

@keyframes bottle-letter-unfurl {
  0% {
    opacity: 0;
    clip-path: inset(12% 0 12% 0 round 6px);
    transform: translateY(18px) scaleY(0.92) rotate(-0.8deg);
  }
  100% {
    opacity: 1;
    clip-path: inset(0 0 0 0 round 4px);
    transform: translateY(0) scaleY(1) rotate(0deg);
  }
}

.bottle-letter-sheet::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    linear-gradient(180deg, transparent 32.5%, rgba(16, 22, 27, 0.045) 33%, rgba(255, 255, 255, 0.12) 33.6%, transparent 34.5%),
    linear-gradient(180deg, transparent 65.5%, rgba(16, 22, 27, 0.045) 66%, rgba(255, 255, 255, 0.12) 66.6%, transparent 67.5%);
}
```

---

## 4. File Touchpoints & Verification

* **Files:** `src/boatRenderer.ts` (`PickupPoseState` lean & arm reach), `src/world.ts` (bottle vertical lift + upright rotation during `pickupState === 'lifting'`), `src/vfx.ts` (pickup water droplets + disturbed-surface ripple), `src/audio.ts` (`playBottlePickupSequence`, `playPaperUnfold`, `playPaperFold`), `src/ui.ts` (`openBottleLetterModal`), `src/styles.css` (`.bottle-letter-*` classes & reduced-motion overrides), `index.html` (letter modal DOM container).
* **Verification:**
  1. Click a bottle and watch the full end-to-end chain: curved row → glide stop → gunwale reach & water droplets → cork pop → textured letter unfurl → dismiss → Water-Reflection Stamp ritual on the water.
  2. Test both `port` and `starboard` pickups to confirm the character leans toward the correct gunwale every time.
  3. Test keyboard `Escape` and backdrop-click dismissal, plus `prefers-reduced-motion: reduce`.
