import { describe, expect, it } from 'vitest';
import {
  WORLD_HALF_X,
  WORLD_MAX_CHUNK_X,
  WORLD_MAX_CHUNK_Z,
  WORLD_MIN_CHUNK_X,
  WORLD_MIN_CHUNK_Z,
  getBiomeAt,
  getBiomeAtWorld,
  getChunkLanternWorldPos,
  toroidalDistance,
} from './biomes';
import { DRIFT_BOTTLE_CATALOG } from './cosmetics';
import { getChimeCopy } from './i18n';
import {
  CHIME_TIMBRES,
  MissionController,
  computeCompassGlint,
  evaluateChimeUnlocks,
  getChimeTimbre,
  getDriftBottleSpawnPlan,
  isWithinSpatialBeaconRange,
} from './missions';
import { createDefaultSave } from './persistence';
import { CHUNK_SIZE } from './theme';

describe('Chime Timbres & Unlocks', () => {
  it('defines the 4 chime timbres with exact stamp thresholds and names', () => {
    expect(CHIME_TIMBRES.map((c) => [c.id, getChimeCopy(c.id).name, c.requiredStamps])).toEqual([
      ['default_bell', 'Bronze Water Bell', 0],
      ['bamboo_chime', 'Bamboo Wind Chime', 3],
      ['singing_bowl', 'Singing Bowl', 6],
      ['warm_kalimba', 'Warm Kalimba', 10],
    ]);
    expect(getChimeTimbre('unknown').id).toBe('default_bell');
  });

  it('unlocks chime timbres progressively at 3, 6, and 10 journal stamps', () => {
    const save = createDefaultSave();
    expect(evaluateChimeUnlocks(save)).toEqual([]);
    expect(save.unlockedChimes).toEqual(['default_bell']);

    save.journalStamps.push('bottle_01_flute', 'bottle_02_bells');
    expect(evaluateChimeUnlocks(save)).toEqual([]);

    save.journalStamps.push('bottle_03_stones');
    expect(evaluateChimeUnlocks(save)).toEqual(['bamboo_chime']);
    expect(evaluateChimeUnlocks(save)).toEqual([]);

    save.journalStamps.push('bottle_04_curtain', 'bottle_05_sunrise', 'bottle_06_downstream');
    expect(evaluateChimeUnlocks(save)).toEqual(['singing_bowl']);

    save.journalStamps.push(
      'bottle_07_watcher',
      'bottle_08_cairn',
      'bottle_09_echo',
      'bottle_10_nest',
    );
    expect(evaluateChimeUnlocks(save)).toEqual(['warm_kalimba']);
    expect(save.unlockedChimes).toEqual([
      'default_bell',
      'bamboo_chime',
      'singing_bowl',
      'warm_kalimba',
    ]);
  });
});

describe('Drift-Bottle Spawn Plan, Compass Glint & Spatial Beacon', () => {
  it('deterministically assigns all 10 drift bottles to canonical matching biome chunks', () => {
    const planA = getDriftBottleSpawnPlan();
    const planB = getDriftBottleSpawnPlan();
    expect(planA).toEqual(planB);
    expect(planA).toHaveLength(DRIFT_BOTTLE_CATALOG.length);

    const seenIds = new Set<string>();
    for (let i = 0; i < DRIFT_BOTTLE_CATALOG.length; i++) {
      const bottle = DRIFT_BOTTLE_CATALOG[i];
      const placement = planA[i];
      seenIds.add(placement.bottleId);

      expect(placement.bottleId).toBe(bottle.id);
      expect(placement.biomeId).toBe(bottle.biomeId);
      expect(placement.cx).toBeGreaterThanOrEqual(WORLD_MIN_CHUNK_X);
      expect(placement.cx).toBeLessThanOrEqual(WORLD_MAX_CHUNK_X);
      expect(placement.cz).toBeGreaterThanOrEqual(WORLD_MIN_CHUNK_Z);
      expect(placement.cz).toBeLessThanOrEqual(WORLD_MAX_CHUNK_Z);
      expect(getBiomeAt(placement.cx, placement.cz).id).toBe(bottle.biomeId);
      expect(getBiomeAtWorld(placement.x, placement.z).id).toBe(bottle.biomeId);

      expect(placement.x).toBeGreaterThanOrEqual(placement.cx * CHUNK_SIZE + 200);
      expect(placement.x).toBeLessThanOrEqual((placement.cx + 1) * CHUNK_SIZE - 200);
      expect(placement.z).toBeGreaterThanOrEqual(placement.cz * CHUNK_SIZE + 200);
      expect(placement.z).toBeLessThanOrEqual((placement.cz + 1) * CHUNK_SIZE - 200);

      const lantern = getChunkLanternWorldPos(placement.cx, placement.cz);
      expect(placement.targetX).toBe(lantern.x);
      expect(placement.targetZ).toBe(lantern.z);

      if (placement.biomeId === 'lantern_cove') {
        expect(toroidalDistance(placement.x, placement.z, 0, 0)).toBeGreaterThanOrEqual(160);
        expect(toroidalDistance(placement.x, placement.z, -195, -180)).toBeGreaterThanOrEqual(220);
        expect(toroidalDistance(placement.x, placement.z, 340, -210)).toBeGreaterThanOrEqual(160);
      }
    }
    expect(seenIds.size).toBe(10);
  });

  it('computes compass glint alignment within 25 deg and wraps seamlessly across +/-WORLD_HALF', () => {
    const center = computeCompassGlint(0, 0, 0, 500, 0);
    expect(center.aligned).toBe(true);
    expect(center.intensity).toBeCloseTo(1, 5);
    expect(center.dist).toBeCloseTo(500, 5);

    const edgeInside = computeCompassGlint(0, 0, (20 * Math.PI) / 180, 500, 0);
    expect(edgeInside.aligned).toBe(true);
    expect(edgeInside.intensity).toBeGreaterThan(0);
    expect(edgeInside.intensity).toBeLessThan(1);

    const outside = computeCompassGlint(0, 0, (28 * Math.PI) / 180, 500, 0);
    expect(outside.aligned).toBe(false);
    expect(outside.intensity).toBe(0);

    // Boat near +WORLD_HALF_X facing east (heading 0) toward target just across -WORLD_HALF_X
    const wrapped = computeCompassGlint(WORLD_HALF_X - 40, 100, 0, -WORLD_HALF_X + 60, 100);
    expect(wrapped.aligned).toBe(true);
    expect(wrapped.intensity).toBeCloseTo(1, 5);
    expect(wrapped.dist).toBeCloseTo(100, 5);
  });

  it('checks spatial beacon range (1.5 * CHUNK_SIZE) toroidally', () => {
    const maxRange = 1.5 * CHUNK_SIZE;
    expect(isWithinSpatialBeaconRange(0, 0, maxRange, 0)).toBe(true);
    expect(isWithinSpatialBeaconRange(0, 0, maxRange + 1, 0)).toBe(false);
    expect(isWithinSpatialBeaconRange(WORLD_HALF_X - 100, 0, -WORLD_HALF_X + 100, 0)).toBe(true);
  });
});

describe('MissionController — Spatial Rituals & Drift-Bottle Stories', () => {
  it('tracks bottle collection, activeBottleId promotion, and stamp/chime progression', () => {
    const controller = new MissionController();
    const save = createDefaultSave();

    const first = controller.collectBottle(save, 'bottle_01_flute');
    expect(first).toEqual({ added: true, activeBottleId: 'bottle_01_flute' });
    expect(save.bottlesFound).toEqual(['bottle_01_flute']);

    // Second collected bottle does not clobber existing activeBottleId
    const second = controller.collectBottle(save, 'bottle_02_bells');
    expect(second).toEqual({ added: true, activeBottleId: 'bottle_01_flute' });

    // Completing active bottle promotes next uncompleted found bottle
    const comp1 = controller.completeBottle(save, 'bottle_01_flute');
    expect(comp1.completedBottles).toEqual(['bottle_01_flute']);
    expect(save.bottlesCompleted).toEqual(['bottle_01_flute']);
    expect(save.journalStamps).toEqual(['bottle_01_flute']);
    expect(save.activeBottleId).toBe('bottle_02_bells');

    // Completing final found bottle sets activeBottleId back to null
    controller.completeBottle(save, 'bottle_02_bells');
    expect(save.activeBottleId).toBeNull();

    // Collecting an already-completed bottle records discovery without activating it
    const lateFind = controller.collectBottle(save, 'bottle_03_stones');
    expect(lateFind.activeBottleId).toBe('bottle_03_stones');
    controller.completeBottle(save, 'bottle_03_stones');
    expect(save.unlockedChimes).toContain('bamboo_chime');

    // Re-completing an already-earned bottle never awards the stamp a second time
    const repeat = controller.completeBottle(save, 'bottle_01_flute');
    expect(repeat.completedBottles).toEqual([]);
    expect(save.journalStamps.filter((id) => id === 'bottle_01_flute')).toHaveLength(1);

    // Pre-existing stamp in journalStamps does not re-emit completedBottles on sync
    save.journalStamps.push('bottle_04_curtain');
    const preStamped = controller.completeBottle(save, 'bottle_04_curtain');
    expect(preStamped.completedBottles).toEqual([]);
    expect(save.bottlesCompleted).toContain('bottle_04_curtain');
    expect(save.journalStamps.filter((id) => id === 'bottle_04_curtain')).toHaveLength(1);
  });

  it('completes Harmonic Lantern Chain within 60s grace window and bottle_02_bells in Lantern Cove', () => {
    const controller = new MissionController();
    const save = createDefaultSave();

    // Duplicated sanctuary does not advance chain; >60s expires chain
    controller.onSanctuaryLit(save, 'lan:2,0', 'whispering_reeds');
    controller.onSanctuaryLit(save, 'lan:2,0', 'whispering_reeds');
    expect(controller.getHarmonicChainCount()).toBe(1);

    controller.advanceTime(61);
    expect(controller.getHarmonicChainCount()).toBe(0);

    // 3 distinct sanctuaries outside lantern_cove -> ritual only, no bottle_02_bells
    controller.onSanctuaryLit(save, 'lan:2,0', 'whispering_reeds');
    controller.advanceTime(25);
    controller.onSanctuaryLit(save, 'lan:3,0', 'whispering_reeds');
    controller.advanceTime(25);
    const nonCoveRes = controller.onSanctuaryLit(save, 'lan:2,-1', 'dragonfly_reach');
    expect(nonCoveRes.completedRituals).toEqual(['harmonic_lantern_chain']);
    expect(nonCoveRes.completedBottles).toEqual([]);
    expect(save.bottlesCompleted).not.toContain('bottle_02_bells');

    // Chain starting or finishing in lantern_cove completes bottle_02_bells
    controller.onChime(save, {
      boatX: 340,
      boatZ: -210,
      biomeId: 'lantern_cove',
      sanctuary: { id: 'lan:0,0', x: 340, z: -210, biomeId: 'lantern_cove' },
    });
    controller.advanceTime(20);
    controller.onChime(save, {
      boatX: 500,
      boatZ: 1200,
      biomeId: 'willow_drift',
      sanctuary: { id: 'lan:0,1', x: 500, z: 1200, biomeId: 'willow_drift' },
    });
    controller.advanceTime(20);
    const coveRes = controller.onChime(save, {
      boatX: 1100,
      boatZ: 500,
      biomeId: 'whispering_reeds',
      sanctuary: { id: 'lan:1,0', x: 1100, z: 500, biomeId: 'whispering_reeds' },
    });
    expect(coveRes.completedBottles).toEqual(['bottle_02_bells']);
    expect(save.bottlesCompleted).toContain('bottle_02_bells');
  });

  it('completes Lantern Escort and bottles 03, 06, and 10 within 65u toroidally', () => {
    const controller = new MissionController();
    const save = createDefaultSave();

    const tooFar = controller.checkLanternEscort(
      save,
      [{ x: 100, z: 100 }],
      [{ type: 'offering_rock', x: 170, z: 100, biomeId: 'mossy_shallows' }],
    );
    expect(tooFar.completedRituals).toEqual([]);

    // Toroidal wrap across +/-WORLD_HALF_X
    const res03 = controller.checkLanternEscort(
      save,
      [{ x: WORLD_HALF_X - 20, z: 400 }],
      [{ type: 'offering_rock', x: -WORLD_HALF_X + 30, z: 400, biomeId: 'mossy_shallows' }],
    );
    expect(res03.completedRituals).toEqual(['lantern_escort']);
    expect(res03.completedBottles).toEqual(['bottle_03_stones']);

    const res06 = controller.checkLanternEscort(
      save,
      [{ x: 2400, z: 2200 }],
      [{ type: 'bell_buoy', x: 2440, z: 2230, biomeId: 'silver_bend' }],
    );
    expect(res06.completedBottles).toEqual(['bottle_06_downstream']);

    const res10 = controller.step(
      save,
      {
        boatX: -3200,
        boatZ: -3200,
        speed: 12,
        biomeId: 'cattail_hollow',
        wishLanterns: [{ x: -3150, z: -3150 }],
        signatureProp: {
          type: 'hollow_stump',
          x: -3190,
          z: -3160,
          biomeId: 'cattail_hollow',
        },
      },
      0.5,
    );
    expect(res10.completedBottles).toEqual(['bottle_10_nest']);
  });

  it('awakens Lotus Basin buds 0..5 on chime within 155u and completes lotus_awakening + bottle_05_sunrise', () => {
    const controller = new MissionController();
    const save = createDefaultSave();
    const altar = {
      type: 'giant_lotus_altar' as const,
      x: 400,
      z: -1500,
      biomeId: 'lotus_basin' as const,
      chunkKey: '0,-2',
    };

    const outOfRange = controller.onChime(save, {
      boatX: 400,
      boatZ: -1300,
      biomeId: 'lotus_basin',
      signatureProp: altar,
    });
    expect(outOfRange.awakenedBuds).toBe(0);
    expect(outOfRange.lotusProgressed).toBe(false);

    for (let i = 1; i <= 4; i++) {
      const stepRes = controller.onChime(save, {
        boatX: 450,
        boatZ: -1540,
        biomeId: 'lotus_basin',
        signatureProp: altar,
      });
      expect(stepRes.awakenedBuds).toBe(i);
      expect(stepRes.lotusProgressed).toBe(true);
      expect(stepRes.completedRituals).toEqual([]);
    }

    const bloomRes = controller.onChime(save, {
      boatX: 420,
      boatZ: -1520,
      biomeId: 'lotus_basin',
      signatureProp: altar,
    });
    expect(bloomRes.awakenedBuds).toBe(5);
    expect(bloomRes.completedRituals).toEqual(['lotus_awakening']);
    expect(bloomRes.completedBottles).toEqual(['bottle_05_sunrise']);

    // Subsequent chimes stay capped at 5
    const afterRes = controller.onChime(save, {
      boatX: 420,
      boatZ: -1520,
      biomeId: 'lotus_basin',
      signatureProp: altar,
    });
    expect(afterRes.awakenedBuds).toBe(5);
    expect(afterRes.lotusProgressed).toBe(false);
  });

  it('completes Silent Oar (4.5s) and bottle_07_watcher (3.0s) while resetting on speed, motor, or frog leaps', () => {
    const controller = new MissionController();
    const save = createDefaultSave();
    const boardwalk = {
      type: 'ruined_boardwalk' as const,
      x: -2200,
      z: 2200,
      biomeId: 'quiet_marsh' as const,
    };

    // Build up 2.5s then startle a frog -> resets timers
    controller.step(
      save,
      {
        boatX: -2150,
        boatZ: 2200,
        speed: 12,
        motorActive: false,
        biomeId: 'quiet_marsh',
        signatureProp: boardwalk,
      },
      2.5,
    );
    controller.step(
      save,
      {
        boatX: -2150,
        boatZ: 2200,
        speed: 12,
        motorActive: false,
        biomeId: 'quiet_marsh',
        frogLeaped: true,
        signatureProp: boardwalk,
      },
      0.5,
    );
    expect(save.bottlesCompleted).not.toContain('bottle_07_watcher');

    // Motor on resets and does not accumulate
    controller.step(
      save,
      {
        boatX: -2150,
        boatZ: 2200,
        speed: 12,
        motorActive: true,
        biomeId: 'quiet_marsh',
        signatureProp: boardwalk,
      },
      5.0,
    );
    expect(save.completedRituals).not.toContain('silent_oar');

    // Calm glide for 3.0s near boardwalk completes bottle_07_watcher
    const watchRes = controller.step(
      save,
      {
        boatX: -2150,
        boatZ: 2200,
        speed: 14,
        motorActive: false,
        biomeId: 'quiet_marsh',
        signatureProp: boardwalk,
      },
      3.0,
    );
    expect(watchRes.completedBottles).toEqual(['bottle_07_watcher']);
    expect(save.completedRituals).not.toContain('silent_oar');

    // Another 1.5s completes silent_oar (4.5s total)
    const oarRes = controller.step(
      save,
      {
        boatX: -2150,
        boatZ: 2200,
        speed: 14,
        motorActive: false,
        biomeId: 'quiet_marsh',
        signatureProp: boardwalk,
      },
      1.5,
    );
    expect(oarRes.completedRituals).toEqual(['silent_oar']);
  });

  it('completes Stillness Encounters, bottle_04_curtain, bottle_08_cairn, bottle_01_flute, and bottle_09_echo', () => {
    const controller = new MissionController();
    const save = createDefaultSave();

    // Stillness without matching prop completes only the ritual
    const plainStill = controller.onStillnessEncounter(save, 'willow_drift', null);
    expect(plainStill.completedRituals).toEqual(['stillness_encounter']);
    expect(plainStill.completedBottles).toEqual([]);

    const willowStill = controller.onStillnessEncounter(save, 'willow_drift', 'willow_canopy');
    expect(willowStill.completedBottles).toEqual(['bottle_04_curtain']);

    const cairnStill = controller.onStillnessEncounter(save, 'dragonfly_reach', 'sun_cairn');
    expect(cairnStill.completedBottles).toEqual(['bottle_08_cairn']);

    // Whispering Reeds Flute (speed < 40, <= 150u of wind_chime_post for 2.5s)
    const chimePost = {
      type: 'wind_chime_post' as const,
      x: 2200,
      z: 200,
      biomeId: 'whispering_reeds' as const,
    };
    controller.step(
      save,
      { boatX: 2250, boatZ: 200, speed: 45, biomeId: 'whispering_reeds', signatureProp: chimePost },
      3.0,
    );
    expect(save.bottlesCompleted).not.toContain('bottle_01_flute');

    const fluteRes = controller.step(
      save,
      { boatX: 2280, boatZ: 200, speed: 22, biomeId: 'whispering_reeds', signatureProp: chimePost },
      2.5,
    );
    expect(fluteRes.completedBottles).toEqual(['bottle_01_flute']);

    // Moonlit Inlet Echo (chime <= 130u of mirror_torii)
    const torii = {
      type: 'mirror_torii' as const,
      x: -2200,
      z: -2200,
      biomeId: 'moonlit_inlet' as const,
    };
    const farEcho = controller.onChime(save, {
      boatX: -2050,
      boatZ: -2200,
      biomeId: 'moonlit_inlet',
      signatureProp: torii,
    });
    expect(farEcho.completedBottles).toEqual([]);

    const echoRes = controller.onChime(save, {
      boatX: -2110,
      boatZ: -2200,
      biomeId: 'moonlit_inlet',
      signatureProp: torii,
    });
    expect(echoRes.completedBottles).toEqual(['bottle_09_echo']);
  });
});
