# 06 — Water-Reflection Stamp & Unified Unlock Rituals

Reference Companion to [Stillwater — Master Plan](./00_MASTER_PLAN.md) and [05 — Visual, Audio & Asset Spec](./05_VISUAL_AUDIO_AND_ASSET_SPEC.md).

This plan defines *Stillwater*'s ambient, non-intrusive unlock choreography. Instead of arcade-style center-screen badges or hard pauses, every earned stamp, sighting, or keepsake is integrated into the pond surface and HUD through two tiered rituals:

1. **Water-Reflection Stamp (Primary Ambient Ritual):** A golden-ink watermark of the earned stamp ripples directly on the water surface ahead of the boat, gently distorting with the pond's wave phase before lifting off the water as a luminous mote ribbon that arcs into the Journal HUD button.
2. **Ink Press & Tuck (Major Milestone Ritual):** Reserved for major Drift-Bottle Keepsake Stamp completions and sanctuary rituals, pressing the physical stamp onto a translucent linen slip before dissolving the paper and arcing the ink emblem into the Journal.

---

## 1. Ritual Routing Policy

| Unlock Source | Trigger Location | Ritual Variant | Asset Source |
| :--- | :--- | :--- | :--- |
| Biome discovery / Journal sighting | `src/main.ts` (`onPhenomenonWitnessed`) | **Water-Reflection Stamp** | Biome stamp PNG (`public/assets/stamps/*.png`) or sighting glyph |
| Drift-Bottle Stamp earned | `src/main.ts` (`handleMissionResult` → `completedBottles`) | **Water-Reflection Stamp** (or **Ink Press & Tuck** if configured as major) | `public/assets/stamps/<stamp>.png` |
| Ritual / Chime Timbre unlocked | `src/main.ts` (`handleMissionResult` → `completedRituals` / `unlockedChimes`) | **Ink Press & Tuck** | `public/assets/stamps/*.png` + `public/assets/postcards/01_cream_linen.png` |

> **Design Rule:** Never pause rowing or lock camera controls during either ritual. The pond remains alive and navigable throughout.

---

## 2. Primary Concept: Water-Reflection Stamp Choreography

Total duration: **~2.65 seconds** (fully non-blocking).

### Phase Timeline

| Phase | Time Window | Layer | Visual & Motion Specification | Audio (`src/audio.ts`) |
| :--- | :--- | :--- | :--- | :--- |
| **1. Surface Bloom** | `0.00s – 0.45s` | PixiJS World (`waterReflectionLayer`) | A translucent golden-ink watermark of the stamp fades in (`alpha: 0 → 0.58`) directly on the water surface `68px` ahead of the boat's bow (`boatX + cos(facing)*68`, `boatZ + sin(facing)*68`). Rendered with `ISO_SQUASH = 0.58` perspective foreshortening and tinted to the active theme's warm lantern/gold accent (`palette.lanternGlow` blended with `#E8C98A`). | Soft harmonic shimmer (low-pass filtered triangle bell). |
| **2. Ripple Hold** | `0.45s – 1.55s` | PixiJS World (`waterReflectionLayer`) | The watermark drifts slowly with the water surface while undulating gently: `scaleX = 1 + sin(t * 3.2) * 0.035`, `scaleY = ISO_SQUASH * (1 + cos(t * 2.8) * 0.04)`, and `skew.x = sin(t * 2.4) * 0.04`. Two concentric soft-edged water ripple rings expand outward from the stamp center (`radius: 18px → 58px`, `alpha: 0.30 → 0`). | Quiet ambient water sustain (no interruption). |
| **3. Lift-Off** | `1.55s – 1.85s` | PixiJS → DOM Handoff | The watermark contracts inward (`scale: 1.0 → 0.25`, `alpha: 0.58 → 0`) while coalescing into a single glowing golden-ink mote at the exact screen coordinates projected from `(wx, wz)`. Simultaneously, a lightweight DOM mote element (`<div class="water-stamp-mote">`) spawns at those exact viewport `(x, y)` coordinates. | Delicate upward chime harmonic + water droplet tail. |
| **4. Bézier Arc to Journal** | `1.85s – 2.45s` | DOM Overlay (`src/ui.ts`) | The glowing mote (carrying a miniature `28px` tinted silhouette of the stamp) travels along a **quadratic Bézier curve** from `(startX, startY)` to the live center of `journalBtn.getBoundingClientRect()`. Control point arcs gently upward (`ctrlY = min(startY, endY) - 90`). Spawns `3` trailing ink/gold dust motes that fade over `280ms`. | Soft paper-air brush. |
| **5. Journal Receipt** | `2.45s – 2.65s` | DOM HUD (`src/ui.ts` & `src/styles.css`) | On arrival, the Journal button performs a subtle breathing pulse (`scale: 1.0 → 1.09 → 1.0`), emits one warm ink-glow ring (`opacity: 0.45 → 0`), and reveals/updates the unread pip. A quiet, understated caption toast (`"Stamp recorded — <Name>"`) may sit briefly below the Journal button for `1.4s` before fading. | Soft leather-bound book click. |

---

## 3. Companion Concept: Ink Press & Tuck (Major Milestones)

Total duration: **~3.20 seconds** (click card to open Journal directly; ignore to let it finish).

1. **Subtle Arrival (`0.00s – 0.45s`):** A compact translucent linen slip (using a cropped slice of `public/assets/postcards/01_cream_linen.png`) rises `12px` with `cubic-bezier(0.22, 1, 0.36, 1)` in the upper-center or bottom-center safe zone (clear of the boat).
2. **The Ink Press (`0.45s – 0.85s`):** The stamp PNG scales `1.22 → 1.0` with a `−2°` organic tilt and damped settle. A soft radial ink-bleed mask blooms for `180ms`; stamp title fades in underneath in Newsreader / Vazirmatn serif.
3. **Breath / Hold (`0.85s – 2.25s`):** Gentle `±2px` vertical sine float. Clicking the slip opens the Journal directly to the unlocked stamp page.
4. **Arc to Journal (`2.25s – 2.95s`):** The linen slip dissolves (`opacity: 1 → 0`), leaving only the stamp emblem, which scales to `0.28` and arcs along a quadratic Bézier curve to `journalBtn.getBoundingClientRect()`.
5. **Journal Receipt (`2.95s – 3.20s`):** Same breathing pulse, glow ring, and unread pip as Phase 5 above.

---

## 4. Technical Architecture & Interfaces

### 4.1 Unified FIFO Unlock Queue (`src/ui.ts`)

Never stack two overlays (e.g., a Drift-Bottle paper letter and a Stamp ritual triggered on the same pickup). All unlock rituals pass through a single FIFO queue that pauses while any modal overlay (`isOverlayOpen()`) is active.

```ts
export type UnlockRitualStyle = 'water-reflection' | 'ink-press';

export interface UnlockRitualPayload {
  id: string;
  style: UnlockRitualStyle;
  title: string;
  subtitle?: string;
  stampAssetPath: string; // e.g., 'assets/stamps/01_tied_reed_flute.png'
  worldAnchor?: { x: number; z: number }; // Required for 'water-reflection'
  journalTab?: 'sightings' | 'stamps' | 'wardrobe';
}
```

### 4.2 World-Space Water Reflection Controller (`src/vfx.ts` or `src/world.ts`)

Add a lightweight `WaterStampReflection` instance managed in `src/vfx.ts` (rendered in the water-surface layer *below* the boat hull so the reflection sits naturally on the water):

```ts
export interface WaterStampReflection {
  id: string;
  wx: number;
  wz: number;
  age: number;
  duration: number; // 1.85s world phase before DOM mote handoff
  sprite: Sprite;
  ringElapsed: number;
  handoffFired: boolean;
  onHandoff: (screenX: number, screenY: number) => void;
}
```

**World-to-Screen Projection for Handoff:**
At `age >= 1.55`, convert `(wx, wz)` using `worldToIso(wx, wz)` and the PixiJS stage world transform (`stage.toGlobal(isoPoint)`) plus `canvas.getBoundingClientRect()` so the DOM mote spawns at the exact pixel where the water watermark collapses—even under high-DPI scaling or responsive viewports.

### 4.3 Quadratic Bézier Flight Driver (`src/ui.ts`)

```ts
function evaluateQuadBezier(
  t: number,
  p0: { x: number; y: number },
  p1: { x: number; y: number },
  p2: { x: number; y: number },
): { x: number; y: number } {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
    y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
  };
}
```

* Read `const targetRect = this.journalBtn.getBoundingClientRect()` right when Phase 4 begins (not cached at startup) so window resizes never break targeting.
* Apply ease-in-out cubic `tEase = t < 0.5 ? 4*t*t*t : 1 - Math.pow(-2*t + 2, 3) / 2`.

### 4.4 Audio Hooks (`src/audio.ts`)

Add two lightweight procedural Tone.js cues:
* `playWaterStampShimmer()`: Soft sine + triangle harmonic dyad (`D5` + `A5`) through a `1400 Hz` low-pass filter, `attack: 0.08s`, `release: 1.1s`, gain `0.12`.
* `playJournalTuck()`: Short filtered pink-noise paper brush (`90ms`) + muted wooden thump (`110 Hz → 55 Hz` pitch drop over `75ms`).

### 4.5 Reduced Motion & Accessibility

* Query `window.matchMedia('(prefers-reduced-motion: reduce)').matches`.
* When reduced motion is active: skip the Bézier flight and water distortion skew; show a `1.8s` gentle cross-fade pill near the Journal button and immediately toggle the unread pip.
* Emit an `aria-live="polite"` status message in the HUD announcement region.

---

## 5. File Touchpoints & Verification

* **Files:** `src/vfx.ts` (water-surface stamp reflection), `src/ui.ts` (FIFO unlock queue + Bézier mote flight + Ink Press slip), `src/styles.css` (`.water-stamp-mote`, `.stamp-ink-slip`, `.journal-btn--received` keyframes), `src/audio.ts` (`playWaterStampShimmer`, `playJournalTuck`), `src/main.ts` (route `handleMissionResult` & `onPhenomenonWitnessed` into the queue).
* **Verification:**
  1. Trigger a stamp while rowing at full speed; verify the watermark stays anchored on the water and hands off accurately to the Journal button without frame drops.
  2. Trigger a bottle pickup and a stamp unlock together; verify the stamp waits in the queue until the paper letter modal closes.
  3. Resize the browser window mid-session and confirm the Bézier arc still lands squarely on the Journal icon.
