import { describe, expect, it } from 'vitest';
import {
  BIOMES,
  BIOME_LIST,
  WORLD_CHUNKS,
  WORLD_HALF,
  WORLD_MAX_CHUNK,
  WORLD_MIN_CHUNK,
  WORLD_SIZE,
  getBiomeAt,
  getBiomeAtWorld,
  getBiomeCurrentAt,
  getBiomeDragAt,
  hasOutpostPier,
  toroidalDelta,
  toroidalDistance,
  wrapChunk,
  wrapWorldCoord,
} from './biomes';
import { CHUNK_SIZE } from './theme';

describe('Stillwater Macro-Biome World & Hydrodynamics', () => {
  it('anchors chunk (0, 0) to Lantern Cove and defines all 10 biomes', () => {
    expect(BIOME_LIST).toHaveLength(10);
    expect(getBiomeAt(0, 0)).toBe(BIOMES.lantern_cove);
    expect(getBiomeAtWorld(100, 100)).toBe(BIOMES.lantern_cove);
    expect(getBiomeAtWorld(-10, -10)).toBe(getBiomeAt(-1, -1));
  });

  it('matches Plan 01 biome profiles and signature props', () => {
    expect(BIOMES.quiet_marsh.dragMul).toBe(1.2);
    expect(BIOMES.lotus_basin.entityWeights.lotusChance).toBe(0.65);
    expect(BIOMES.cattail_hollow.entityWeights.cattailRatio).toBe(0.9);
    expect(BIOMES.cattail_hollow.currentVector(500, -300, 12)).toEqual({ vx: 0, vz: 0 });

    const silverFlow = BIOMES.silver_bend.currentVector(1200, -400, 5);
    const silverSpeed = Math.hypot(silverFlow.vx, silverFlow.vz);
    expect(silverSpeed).toBeGreaterThanOrEqual(18);
    expect(silverSpeed).toBeLessThanOrEqual(25.5);

    const reedFlow = BIOMES.whispering_reeds.currentVector(800, 200, 5);
    const reedSpeed = Math.hypot(reedFlow.vx, reedFlow.vz);
    expect(reedSpeed).toBeGreaterThanOrEqual(12);
    expect(reedSpeed).toBeLessThanOrEqual(18.5);

    expect(BIOMES.dragonfly_reach.entityWeights.dragonflies).toBeGreaterThan(
      BIOMES.dragonfly_reach.entityWeights.frogs * 4,
    );
  });

  it('partitions all 10 biomes within the 8x8 closed-loop torus and wraps periodically', () => {
    const counts = new Map<string, number>();
    for (let cz = WORLD_MIN_CHUNK; cz <= WORLD_MAX_CHUNK; cz++) {
      for (let cx = WORLD_MIN_CHUNK; cx <= WORLD_MAX_CHUNK; cx++) {
        const b1 = getBiomeAt(cx, cz);
        const b2 = getBiomeAt(cx, cz);
        expect(b1).toBe(b2);
        expect(getBiomeAt(cx + WORLD_CHUNKS, cz)).toBe(b1);
        expect(getBiomeAt(cx, cz + WORLD_CHUNKS)).toBe(b1);
        expect(getBiomeAt(cx - WORLD_CHUNKS, cz + WORLD_CHUNKS)).toBe(b1);
        counts.set(b1.id, (counts.get(b1.id) ?? 0) + 1);
      }
    }

    expect(wrapChunk(4)).toBe(-4);
    expect(wrapChunk(-5)).toBe(3);
    expect(wrapWorldCoord(WORLD_HALF)).toBe(-WORLD_HALF);
    expect(toroidalDelta(WORLD_HALF - 20, -WORLD_HALF + 30)).toBe(50);
    expect(toroidalDistance(WORLD_HALF - 10, 0, -WORLD_HALF + 10, 0)).toBe(20);

    expect(counts.size).toBe(10);
    for (const biome of BIOME_LIST) {
      expect(counts.get(biome.id) ?? 0).toBeGreaterThanOrEqual(4);
    }
  });

  it('forms contiguous multi-chunk clusters (>40% toroidal orthogonal neighbor match)', () => {
    let matches = 0;
    let totalEdges = 0;

    for (let cz = WORLD_MIN_CHUNK; cz <= WORLD_MAX_CHUNK; cz++) {
      for (let cx = WORLD_MIN_CHUNK; cx <= WORLD_MAX_CHUNK; cx++) {
        const b = getBiomeAt(cx, cz).id;
        totalEdges += 2;
        if (getBiomeAt(cx + 1, cz).id === b) matches++;
        if (getBiomeAt(cx, cz + 1).id === b) matches++;
      }
    }

    const matchRatio = matches / totalEdges;
    expect(matchRatio).toBeGreaterThan(0.4);
  });

  it('continuously blends currents and drag across chunk borders and toroidal seams without jumps', () => {
    // Find an adjacent pair of chunks with differing biomes inside the 8x8 torus
    let boundaryX = CHUNK_SIZE;
    let sampleZ = CHUNK_SIZE * 0.5;
    let foundDifferent = false;

    for (let cz = WORLD_MIN_CHUNK; cz <= WORLD_MAX_CHUNK && !foundDifferent; cz++) {
      for (let cx = WORLD_MIN_CHUNK; cx <= WORLD_MAX_CHUNK; cx++) {
        if (getBiomeAt(cx, cz).id !== getBiomeAt(cx + 1, cz).id) {
          boundaryX = (cx + 1) * CHUNK_SIZE;
          sampleZ = (cz + 0.5) * CHUNK_SIZE;
          foundDifferent = true;
          break;
        }
      }
    }
    expect(foundDifferent).toBe(true);

    const left = getBiomeCurrentAt(boundaryX - 1, sampleZ, 10);
    const right = getBiomeCurrentAt(boundaryX + 1, sampleZ, 10);
    expect(Math.hypot(right.vx - left.vx, right.vz - left.vz)).toBeLessThan(0.25);

    const dragLeft = getBiomeDragAt(boundaryX - 1, sampleZ);
    const dragRight = getBiomeDragAt(boundaryX + 1, sampleZ);
    expect(Math.abs(dragRight - dragLeft)).toBeLessThan(0.01);

    // Verify seamless continuity across the +WORLD_HALF / -WORLD_HALF toroidal seam
    const seamEast = getBiomeCurrentAt(WORLD_HALF - 1, 500, 10);
    const seamWest = getBiomeCurrentAt(-WORLD_HALF + 1, 500, 10);
    expect(Math.hypot(seamWest.vx - seamEast.vx, seamWest.vz - seamEast.vz)).toBeLessThan(0.25);
    expect(
      Math.abs(getBiomeDragAt(WORLD_HALF - 1, 500) - getBiomeDragAt(-WORLD_HALF + 1, 500)),
    ).toBeLessThan(0.01);

    // Verify calm damping at Origin Boathouse cove centers (including wrapped coords)
    const atOrigin = getBiomeCurrentAt(0, 0, 10);
    const atOriginWrapped = getBiomeCurrentAt(WORLD_SIZE, 0, 10);
    const atCove = getBiomeCurrentAt(-155, -145, 10);
    expect(Math.hypot(atOrigin.vx, atOrigin.vz)).toBeLessThan(0.01);
    expect(Math.hypot(atOriginWrapped.vx, atOriginWrapped.vz)).toBeLessThan(0.01);
    expect(Math.hypot(atCove.vx, atCove.vz)).toBeLessThan(0.01);
  });

  it('reverses Moonlit Inlet tidal current on a 90-second sine cycle (-8..+8 u/s)', () => {
    const ebbPeak = BIOMES.moonlit_inlet.currentVector(0, 0, 22.5);
    const slackMid = BIOMES.moonlit_inlet.currentVector(0, 0, 45);
    const floodPeak = BIOMES.moonlit_inlet.currentVector(0, 0, 67.5);

    expect(Math.hypot(ebbPeak.vx, ebbPeak.vz)).toBeCloseTo(8, 4);
    expect(Math.hypot(slackMid.vx, slackMid.vz)).toBeCloseTo(0, 4);
    expect(Math.hypot(floodPeak.vx, floodPeak.vz)).toBeCloseTo(8, 4);
    // Exact directional reversal between t=22.5s and t=67.5s
    expect(ebbPeak.vx).toBeCloseTo(-floodPeak.vx, 4);
    expect(ebbPeak.vz).toBeCloseTo(-floodPeak.vz, 4);
  });

  it('places 4 Outpost Piers deterministically inside the 8x8 torus and never on (0, 0)', () => {
    expect(hasOutpostPier(0, 0)).toBe(false);
    expect(hasOutpostPier(WORLD_CHUNKS, 0)).toBe(false);

    // Check determinism and exact 1-per-4x4 quadrant density across the 8x8 torus (-4..3)
    let totalPiers = 0;
    for (let gz = -1; gz < 1; gz++) {
      for (let gx = -1; gx < 1; gx++) {
        let cellCount = 0;
        for (let lz = 0; lz < 4; lz++) {
          for (let lx = 0; lx < 4; lx++) {
            const cx = gx * 4 + lx;
            const cz = gz * 4 + lz;
            const first = hasOutpostPier(cx, cz);
            const second = hasOutpostPier(cx, cz);
            expect(first).toBe(second);
            expect(hasOutpostPier(cx + WORLD_CHUNKS, cz)).toBe(first);
            if (first) cellCount++;
          }
        }
        expect(cellCount).toBe(1);
        totalPiers += cellCount;
      }
    }
    expect(totalPiers).toBe(4);
  });
});
