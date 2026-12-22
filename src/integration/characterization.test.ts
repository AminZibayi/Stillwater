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
import { describe, expect, it } from 'vitest';
import signaturePropViewSrc from '../render/world/signaturePropView.ts?raw';
import worldViewSrc from '../render/world/worldView.ts?raw';

describe('Phase 0 characterization baselines', () => {
  it('pins canonical 16x8 toroidal world dimensions (128 chunks)', () => {
    expect(WORLD_CHUNKS_X).toBe(16);
    expect(WORLD_CHUNKS_Z).toBe(8);
    expect(WORLD_CHUNKS_X * WORLD_CHUNKS_Z).toBe(128);
    expect([WORLD_MIN_CHUNK_X, WORLD_MAX_CHUNK_X]).toEqual([-8, 7]);
    expect([WORLD_MIN_CHUNK_Z, WORLD_MAX_CHUNK_Z]).toEqual([-4, 3]);
    expect(wrapChunkX(8)).toBe(-8);
    expect(wrapChunkX(-9)).toBe(7);
    expect(wrapChunkZ(4)).toBe(-4);
    expect(wrapChunkZ(-5)).toBe(3);
  });

  it('pins canonical projection constants', () => {
    expect(ISO_SQUASH).toBe(0.58);
    expect(CHUNK_SIZE).toBe(940);
  });

  it('pins current wake stride-3 coupling sites before any feel retune', () => {
    // Intentional pre-retune characterization: world.ts currently iterates dense wake
    // samples with += 3 across 5 prop-coupling loops. Keep behavior identical during
    // structural refactoring and update only in a dedicated feel-tuning PR.
    const combined = `${worldViewSrc}\n${signaturePropViewSrc}`;
    expect(wakeSampleStride).toBe(1);
    const strideMatches =
      combined.match(/for \(let \w+ = 0; \w+ < wake\.length; \w+ \+= wakeSampleStride\)/g) ?? [];
    expect(strideMatches.length).toBe(5);
  });
});
