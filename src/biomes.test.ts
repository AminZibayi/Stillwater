import { describe, expect, it } from 'vitest';
import {
  BIOMES,
  BIOME_LIST,
  getBiomeAt,
  getBiomeAtWorld,
  getBiomeCurrentAt,
  getBiomeDragAt,
  hasOutpostPier,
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

  it('represents all 10 biomes across a 24x24 chunk grid deterministically', () => {
    const counts = new Map<string, number>();
    for (let cz = -12; cz < 12; cz++) {
      for (let cx = -12; cx < 12; cx++) {
        const b1 = getBiomeAt(cx, cz);
        const b2 = getBiomeAt(cx, cz);
        expect(b1).toBe(b2);
        counts.set(b1.id, (counts.get(b1.id) ?? 0) + 1);
      }
    }

    expect(counts.size).toBe(10);
    for (const biome of BIOME_LIST) {
      expect(counts.get(biome.id) ?? 0).toBeGreaterThan(15);
    }
  });

  it('forms contiguous multi-chunk clusters (>40% orthogonal neighbor match)', () => {
    let matches = 0;
    let totalEdges = 0;

    for (let cz = -12; cz < 12; cz++) {
      for (let cx = -12; cx < 12; cx++) {
        const b = getBiomeAt(cx, cz).id;
        if (cx + 1 < 12) {
          totalEdges++;
          if (getBiomeAt(cx + 1, cz).id === b) matches++;
        }
        if (cz + 1 < 12) {
          totalEdges++;
          if (getBiomeAt(cx, cz + 1).id === b) matches++;
        }
      }
    }

    const matchRatio = matches / totalEdges;
    expect(matchRatio).toBeGreaterThan(0.4);
  });

  it('continuously blends currents and drag across chunk borders without jumps', () => {
    // Find an adjacent pair of chunks with differing biomes (ideally including quiet_marsh too)
    let boundaryX = CHUNK_SIZE;
    let sampleZ = CHUNK_SIZE * 0.5;
    let foundDifferent = false;

    for (let cz = -10; cz <= 10 && !foundDifferent; cz++) {
      for (let cx = -10; cx <= 10; cx++) {
        if (getBiomeAt(cx, cz).id !== getBiomeAt(cx + 1, cz).id) {
          boundaryX = (cx + 1) * CHUNK_SIZE;
          sampleZ = (cz + 0.5) * CHUNK_SIZE;
          foundDifferent = true;
          break;
        }
      }
    }
    expect(foundDifferent).toBe(true);

    // Ensure sample is well clear of Origin Boathouse calm zone
    const left = getBiomeCurrentAt(boundaryX - 1, sampleZ, 10);
    const right = getBiomeCurrentAt(boundaryX + 1, sampleZ, 10);
    expect(Math.hypot(right.vx - left.vx, right.vz - left.vz)).toBeLessThan(0.25);

    const dragLeft = getBiomeDragAt(boundaryX - 1, sampleZ);
    const dragRight = getBiomeDragAt(boundaryX + 1, sampleZ);
    expect(Math.abs(dragRight - dragLeft)).toBeLessThan(0.01);

    // Verify calm damping at Origin Boathouse cove centers
    const atOrigin = getBiomeCurrentAt(0, 0, 10);
    const atCove = getBiomeCurrentAt(-155, -145, 10);
    expect(Math.hypot(atOrigin.vx, atOrigin.vz)).toBeLessThan(0.01);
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

  it('places Outpost Piers deterministically at ~1 per 4x4 macro-cell and never on (0, 0)', () => {
    expect(hasOutpostPier(0, 0)).toBe(false);

    // Check determinism and exact 1-per-4x4-macro-cell density across 4x4 macro-cells (-8..7)
    let totalPiers = 0;
    for (let gz = -2; gz < 2; gz++) {
      for (let gx = -2; gx < 2; gx++) {
        let cellCount = 0;
        for (let lz = 0; lz < 4; lz++) {
          for (let lx = 0; lx < 4; lx++) {
            const cx = gx * 4 + lx;
            const cz = gz * 4 + lz;
            const first = hasOutpostPier(cx, cz);
            const second = hasOutpostPier(cx, cz);
            expect(first).toBe(second);
            if (first) cellCount++;
          }
        }
        expect(cellCount).toBe(1);
        totalPiers += cellCount;
      }
    }
    expect(totalPiers).toBe(16);
  });
});
