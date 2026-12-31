import { describe, expect, it } from 'vitest';
import {
  WORLD_CHUNKS_X,
  WORLD_CHUNKS_Z,
  WORLD_MAX_CHUNK_X,
  WORLD_MAX_CHUNK_Z,
  WORLD_MIN_CHUNK_X,
  WORLD_MIN_CHUNK_Z,
  wrapChunkX,
  wrapChunkZ,
} from '@/content/biomes';
import { CHUNK_SIZE, ISO_SQUASH } from '@/content/palettes';
import { wakeSampleStride } from '@/render/vfx/wake';
import signaturePropViewSrc from '@/render/world/signaturePropView.ts?raw';
import worldViewSrc from '@/render/world/worldView.ts?raw';
import wishLanternSimSrc from '@/sim/world/wishLanternSim.ts?raw';

// Pass modules absorbed the former WorldView wake loops; glob them so the
// coupling-site count keeps covering every extracted per-frame iteration.
const passSources = Object.values(
  import.meta.glob('../render/world/passes/*.ts', {
    query: '?raw',
    import: 'default',
    eager: true,
  }),
) as string[];

describe('Phase 0 characterization baselines', () => {
  it('pins canonical 24x12 toroidal world dimensions (288 chunks)', () => {
    expect(WORLD_CHUNKS_X).toBe(24);
    expect(WORLD_CHUNKS_Z).toBe(12);
    expect(WORLD_CHUNKS_X * WORLD_CHUNKS_Z).toBe(288);
    expect([WORLD_MIN_CHUNK_X, WORLD_MAX_CHUNK_X]).toEqual([-12, 11]);
    expect([WORLD_MIN_CHUNK_Z, WORLD_MAX_CHUNK_Z]).toEqual([-6, 5]);
    expect(wrapChunkX(12)).toBe(-12);
    expect(wrapChunkX(-13)).toBe(11);
    expect(wrapChunkZ(6)).toBe(-6);
    expect(wrapChunkZ(-7)).toBe(5);
  });

  it('pins canonical projection constants', () => {
    expect(ISO_SQUASH).toBe(0.58);
    expect(CHUNK_SIZE).toBe(940);
  });

  it('pins current wake stride-3 coupling sites before any feel retune', () => {
    // Intentional pre-retune characterization: the pond iterates dense wake samples
    // with += wakeSampleStride across 5 prop-coupling loops. Two loops now live in
    // the extracted lily-pad/reed world passes, two in SignaturePropView, and one in
    // WishLanternSim (which takes the stride as an injected `wakeStride` argument).
    const combined = [worldViewSrc, ...passSources, signaturePropViewSrc, wishLanternSimSrc].join(
      '\n',
    );
    expect(wakeSampleStride).toBe(1);
    const strideMatches =
      combined.match(
        /for \(let \w+ = 0; \w+ < wake\.length; \w+ \+= (?:wakeSampleStride|stride)\)/g,
      ) ?? [];
    expect(strideMatches.length).toBe(5);
  });
});
