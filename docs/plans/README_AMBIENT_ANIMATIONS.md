# Stillwater — Ambient Animations Plan Bundle

This bundle contains four implementation-ready Markdown specifications designed to drop directly into `docs/plans/` alongside your existing `00`–`05` plans, plus integration notes for the three newly generated editorial watercolor assets.

## Contents

1. **`docs/plans/06_WATER_REFLECTION_STAMP_AND_UNLOCK_RITUALS.md`**
   Water-Reflection Stamp ritual (golden-ink watermark rippling on the pond surface → glowing mote Bézier flight into the Journal HUD), companion Ink Press & Tuck milestone ritual, FIFO unlock queue, and reduced-motion rules.
2. **`docs/plans/07_BOTTLE_VISUALS_AND_BUOYANCY.md`**
   Upgrades `DriftBottleActor` in `src/world.ts` from a 4-vertex polygon to a 5-layer waterline-clipped composite with coupled harmonic buoyancy, boat-wake impulse coupling, specular sheen sweep, and trough-synced concentric ripples.
3. **`docs/plans/08_BOTTLE_CLICK_APPROACH_AND_STEERING.md`**
   Pointer hit-testing (`TOUCH_HIT_SCALE` aware), hover water-ring feedback, click confirmation ripple, curved port/starboard side-offset auto-approach in `src/rowing.ts`, hydrodynamic glide stop, and instant manual-input cancellation.
4. **`docs/plans/09_BOTTLE_PICKUP_BEAT_AND_PAPER_LETTER_MODAL.md`**
   0.85s gunwale lean & arm-reach pickup beat in `src/boatRenderer.ts`, water droplets & cork-pop audio sequence, and the textured parchment letter modal in `src/ui.ts` using `public/assets/postcards/*.png` and the botanical wax seal.

## Generated Graphical Assets

Save the three generated PNG assets from the chat into `public/assets/bottles/`:

| File Path | Usage |
| :--- | :--- |
| `public/assets/bottles/bottle_sea_glass.png` | Drift bottle world sprite (Dawn / Jade / day biomes) |
| `public/assets/bottles/bottle_amber_glass.png` | Drift bottle world sprite (Dusk / Midnight / lantern biomes) |
| `public/assets/bottles/letter_wax_seal.png` | Corner wax-seal emblem on the unfurled bottle letter modal |

Add this pack entry to `public/assets/manifest.json` under `"packs"`:

```json
"bottles": [
  "bottles/bottle_sea_glass.png",
  "bottles/bottle_amber_glass.png",
  "bottles/letter_wax_seal.png"
]
```

## Recommended Implementation Order

1. `07_BOTTLE_VISUALS_AND_BUOYANCY.md`
2. `08_BOTTLE_CLICK_APPROACH_AND_STEERING.md`
3. `09_BOTTLE_PICKUP_BEAT_AND_PAPER_LETTER_MODAL.md`
4. `06_WATER_REFLECTION_STAMP_AND_UNLOCK_RITUALS.md`
