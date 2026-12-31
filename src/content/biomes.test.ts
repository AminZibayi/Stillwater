import { describe, expect, it } from 'vitest';
import {
  BIOME_LIST,
  BIOMES,
  getBiomeAt,
  getBiomeAtWorld,
  getBiomeCurrentAt,
  getBiomeDragAt,
  getBiomeShrineAct,
  getChunkLanternWorldPos,
  getChunkPierWorldPos,
  getChunkSignaturePropWorldPos,
  getNearestSundialPierWorldPos,
  getWaterAwakeningThreshold,
  getWaterChunks,
  hasFixedWeatherVane,
  hasOutpostPier,
  hasPierSundial,
  NEAR_SPAWN_SUNDIAL_CHUNK,
  toroidalDeltaX,
  toroidalDeltaZ,
  toroidalDistance,
  WISH_LANTERN_BOATHOUSE_UNLOCK_RADIUS,
  WISH_LANTERN_UNLOCK_SANCTUARIES,
  WORLD_CHUNKS_X,
  WORLD_CHUNKS_Z,
  WORLD_HALF_X,
  WORLD_HALF_Z,
  WORLD_MAX_CHUNK_X,
  WORLD_MAX_CHUNK_Z,
  WORLD_MIN_CHUNK_X,
  WORLD_MIN_CHUNK_Z,
  WORLD_SIZE_X,
  WORLD_SIZE_Z,
  wrapChunkX,
  wrapChunkZ,
  wrapWorldX,
  wrapWorldZ,
} from './biomes';
import { CHUNK_SIZE } from './palettes';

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

  it('partitions all 10 biomes within the 24x12 closed-loop torus and wraps periodically', () => {
    const counts = new Map<string, number>();
    for (let cz = WORLD_MIN_CHUNK_Z; cz <= WORLD_MAX_CHUNK_Z; cz++) {
      for (let cx = WORLD_MIN_CHUNK_X; cx <= WORLD_MAX_CHUNK_X; cx++) {
        const b1 = getBiomeAt(cx, cz);
        const b2 = getBiomeAt(cx, cz);
        expect(b1).toBe(b2);
        expect(getBiomeAt(cx + WORLD_CHUNKS_X, cz)).toBe(b1);
        expect(getBiomeAt(cx, cz + WORLD_CHUNKS_Z)).toBe(b1);
        expect(getBiomeAt(cx - WORLD_CHUNKS_X, cz + WORLD_CHUNKS_Z)).toBe(b1);
        counts.set(b1.id, (counts.get(b1.id) ?? 0) + 1);
      }
    }

    expect(wrapChunkX(12)).toBe(-12);
    expect(wrapChunkX(-13)).toBe(11);
    expect(wrapChunkZ(6)).toBe(-6);
    expect(wrapChunkZ(-7)).toBe(5);
    expect(wrapWorldX(WORLD_HALF_X)).toBe(-WORLD_HALF_X);
    expect(wrapWorldZ(WORLD_HALF_Z)).toBe(-WORLD_HALF_Z);
    expect(toroidalDeltaX(WORLD_HALF_X - 20, -WORLD_HALF_X + 30)).toBe(50);
    expect(toroidalDeltaZ(WORLD_HALF_Z - 15, -WORLD_HALF_Z + 25)).toBe(40);
    expect(toroidalDistance(WORLD_HALF_X - 10, 0, -WORLD_HALF_X + 10, 0)).toBe(20);

    expect(counts.size).toBe(10);
    for (const biome of BIOME_LIST) {
      expect(counts.get(biome.id) ?? 0).toBeGreaterThanOrEqual(20);
    }
  });

  it('forms contiguous multi-chunk clusters (>40% toroidal orthogonal neighbor match)', () => {
    let matches = 0;
    let totalEdges = 0;

    for (let cz = WORLD_MIN_CHUNK_Z; cz <= WORLD_MAX_CHUNK_Z; cz++) {
      for (let cx = WORLD_MIN_CHUNK_X; cx <= WORLD_MAX_CHUNK_X; cx++) {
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
    // Find an adjacent pair of chunks with differing biomes inside the 24x12 torus
    let boundaryX = CHUNK_SIZE;
    let sampleZ = CHUNK_SIZE * 0.5;
    let foundDifferent = false;

    for (let cz = WORLD_MIN_CHUNK_Z; cz <= WORLD_MAX_CHUNK_Z && !foundDifferent; cz++) {
      for (let cx = WORLD_MIN_CHUNK_X; cx <= WORLD_MAX_CHUNK_X; cx++) {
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

    // Verify seamless continuity across both E/W and N/S toroidal seams
    const seamEast = getBiomeCurrentAt(WORLD_HALF_X - 1, 500, 10);
    const seamWest = getBiomeCurrentAt(-WORLD_HALF_X + 1, 500, 10);
    expect(Math.hypot(seamWest.vx - seamEast.vx, seamWest.vz - seamEast.vz)).toBeLessThan(0.25);
    expect(
      Math.abs(getBiomeDragAt(WORLD_HALF_X - 1, 500) - getBiomeDragAt(-WORLD_HALF_X + 1, 500)),
    ).toBeLessThan(0.01);

    const seamSouth = getBiomeCurrentAt(400, WORLD_HALF_Z - 1, 10);
    const seamNorth = getBiomeCurrentAt(400, -WORLD_HALF_Z + 1, 10);
    expect(Math.hypot(seamNorth.vx - seamSouth.vx, seamNorth.vz - seamSouth.vz)).toBeLessThan(0.25);
    expect(
      Math.abs(getBiomeDragAt(400, WORLD_HALF_Z - 1) - getBiomeDragAt(400, -WORLD_HALF_Z + 1)),
    ).toBeLessThan(0.01);

    // Verify calm damping at Origin Boathouse cove centers (including wrapped coords)
    const atOrigin = getBiomeCurrentAt(0, 0, 10);
    const atOriginWrapped = getBiomeCurrentAt(WORLD_SIZE_X, WORLD_SIZE_Z, 10);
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

  it('places 16 Outpost Piers deterministically inside the 24x12 torus, never on (0, 0), with a fixed near-spawn Sundial pier', () => {
    expect(hasOutpostPier(0, 0)).toBe(false);
    expect(hasOutpostPier(WORLD_CHUNKS_X, WORLD_CHUNKS_Z)).toBe(false);
    expect(hasOutpostPier(NEAR_SPAWN_SUNDIAL_CHUNK.cx, NEAR_SPAWN_SUNDIAL_CHUNK.cz)).toBe(true);
    expect(hasPierSundial(NEAR_SPAWN_SUNDIAL_CHUNK.cx, NEAR_SPAWN_SUNDIAL_CHUNK.cz)).toBe(true);

    let totalPiers = 0;
    for (let cz = WORLD_MIN_CHUNK_Z; cz <= WORLD_MAX_CHUNK_Z; cz++) {
      for (let cx = WORLD_MIN_CHUNK_X; cx <= WORLD_MAX_CHUNK_X; cx++) {
        const first = hasOutpostPier(cx, cz);
        const second = hasOutpostPier(cx, cz);
        expect(first).toBe(second);
        expect(hasOutpostPier(cx + WORLD_CHUNKS_X, cz)).toBe(first);
        expect(hasOutpostPier(cx, cz + WORLD_CHUNKS_Z)).toBe(first);
        if (first) totalPiers++;
      }
    }
    expect(totalPiers).toBe(16);
  });

  it('places signature props deterministically and clear of lanterns and outpost piers', () => {
    expect(getChunkSignaturePropWorldPos(0, 0)).toEqual({ x: 195, z: 165 });
    expect(getChunkSignaturePropWorldPos(WORLD_CHUNKS_X, WORLD_CHUNKS_Z)).toEqual({
      x: WORLD_CHUNKS_X * CHUNK_SIZE + 195,
      z: WORLD_CHUNKS_Z * CHUNK_SIZE + 165,
    });

    for (let cz = WORLD_MIN_CHUNK_Z; cz <= WORLD_MAX_CHUNK_Z; cz++) {
      for (let cx = WORLD_MIN_CHUNK_X; cx <= WORLD_MAX_CHUNK_X; cx++) {
        if (cx === 0 && cz === 0) continue;
        const pos = getChunkSignaturePropWorldPos(cx, cz);
        expect(pos).toEqual(getChunkSignaturePropWorldPos(cx, cz));
        expect(pos.x).toBeGreaterThanOrEqual(cx * CHUNK_SIZE + 220);
        expect(pos.x).toBeLessThanOrEqual((cx + 1) * CHUNK_SIZE - 220);
        expect(pos.z).toBeGreaterThanOrEqual(cz * CHUNK_SIZE + 220);
        expect(pos.z).toBeLessThanOrEqual((cz + 1) * CHUNK_SIZE - 220);

        const lantern = getChunkLanternWorldPos(cx, cz);
        expect(Math.hypot(pos.x - lantern.x, pos.z - lantern.z)).toBeGreaterThanOrEqual(160);

        if (hasOutpostPier(cx, cz)) {
          const pier = getChunkPierWorldPos(cx, cz);
          expect(Math.hypot(pos.x - pier.x, pos.z - pier.z)).toBeGreaterThanOrEqual(200);
          expect(Math.hypot(pier.x - lantern.x, pier.z - lantern.z)).toBeGreaterThanOrEqual(125);
          expect(
            Math.hypot(pier.x + 56 - lantern.x, pier.z + 40 - lantern.z),
          ).toBeGreaterThanOrEqual(86);
        }
      }
    }
  });

  it('maps shrine acts, awakening thresholds, and water chunk lists', () => {
    expect(getBiomeShrineAct('lantern_cove')).toBe('acoustic');
    expect(getBiomeShrineAct('whispering_reeds')).toBe('acoustic');
    expect(getBiomeShrineAct('silver_bend')).toBe('acoustic');
    expect(getBiomeShrineAct('moonlit_inlet')).toBe('acoustic');
    expect(getBiomeShrineAct('mossy_shallows')).toBe('offering');
    expect(getBiomeShrineAct('cattail_hollow')).toBe('offering');
    expect(getBiomeShrineAct('willow_drift')).toBe('offering');
    expect(getBiomeShrineAct('quiet_marsh')).toBe('stillness');
    expect(getBiomeShrineAct('dragonfly_reach')).toBe('stillness');
    expect(getBiomeShrineAct('lotus_basin')).toBe('stillness');

    expect(WISH_LANTERN_UNLOCK_SANCTUARIES).toBe(3);
    expect(WISH_LANTERN_BOATHOUSE_UNLOCK_RADIUS).toBe(190);
    expect(getWaterAwakeningThreshold('lantern_cove')).toBe(4);
    for (const biome of BIOME_LIST) {
      if (biome.id !== 'lantern_cove') {
        expect(getWaterAwakeningThreshold(biome.id)).toBe(5);
      }
      const chunks = getWaterChunks(biome.id);
      expect(chunks.length).toBeGreaterThanOrEqual(20);
      for (const c of chunks) {
        expect(getBiomeAt(c.cx, c.cz).id).toBe(biome.id);
      }
    }
  });

  it('places exactly 3 fixed weather vanes and 6 pier sundials across the 24x12 torus', () => {
    const vaneBiomes = new Set<string>();
    let vaneCount = 0;
    let sundialCount = 0;

    for (let cz = WORLD_MIN_CHUNK_Z; cz <= WORLD_MAX_CHUNK_Z; cz++) {
      for (let cx = WORLD_MIN_CHUNK_X; cx <= WORLD_MAX_CHUNK_X; cx++) {
        const hasVane = hasFixedWeatherVane(cx, cz);
        expect(hasFixedWeatherVane(cx + WORLD_CHUNKS_X, cz)).toBe(hasVane);
        expect(hasFixedWeatherVane(cx, cz + WORLD_CHUNKS_Z)).toBe(hasVane);
        if (hasVane) {
          vaneCount++;
          vaneBiomes.add(getBiomeAt(cx, cz).id);
        }

        const hasSundial = hasPierSundial(cx, cz);
        expect(hasPierSundial(cx + WORLD_CHUNKS_X, cz)).toBe(hasSundial);
        expect(hasPierSundial(cx, cz + WORLD_CHUNKS_Z)).toBe(hasSundial);
        if (hasSundial) {
          expect(hasOutpostPier(cx, cz)).toBe(true);
          sundialCount++;
        }
      }
    }

    expect(vaneCount).toBe(3);
    expect(vaneBiomes).toEqual(new Set(['whispering_reeds', 'mossy_shallows', 'dragonfly_reach']));
    expect(sundialCount).toBe(6);

    const nearestAtSpawn = getNearestSundialPierWorldPos(0, 0);
    expect(nearestAtSpawn.cx).toBe(NEAR_SPAWN_SUNDIAL_CHUNK.cx);
    expect(nearestAtSpawn.cz).toBe(NEAR_SPAWN_SUNDIAL_CHUNK.cz);
    expect(hasPierSundial(nearestAtSpawn.cx, nearestAtSpawn.cz)).toBe(true);
  });
});
