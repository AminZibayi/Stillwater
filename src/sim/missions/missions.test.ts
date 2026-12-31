import { describe, expect, it } from 'vitest';
import {
  getBiomeAt,
  getBiomeAtWorld,
  getChunkSignaturePropWorldPos,
  toroidalDistance,
  WORLD_HALF_X,
  WORLD_MAX_CHUNK_X,
  WORLD_MAX_CHUNK_Z,
  WORLD_MIN_CHUNK_X,
  WORLD_MIN_CHUNK_Z,
} from '@/content/biomes';
import { CHIME_TIMBRES, getChimeTimbre } from '@/content/chimeTimbres';
import { ARC_BOTTLE_IDS, DRIFT_BOTTLE_CATALOG } from '@/content/cosmetics';
import { CHUNK_SIZE } from '@/content/palettes';
import { getChimeCopy } from '@/platform/i18n';
import { createDefaultSave } from '@/platform/persistence';
import {
  computeCompassBearing,
  computeCompassGlint,
  evaluateChimeUnlocks,
  getDriftBottleSpawnPlan,
  isFinaleBottleAvailable,
  isWithinSpatialBeaconRange,
  MissionController,
} from './missionController';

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

describe('Drift-Bottle Spawn Plan, Compass Bearing & Spatial Beacon', () => {
  it('deterministically assigns all 10 drift bottles and targets the Signature Prop', () => {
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

      expect(placement.x).toBeGreaterThanOrEqual(placement.pickupCx * CHUNK_SIZE + 200);
      expect(placement.x).toBeLessThanOrEqual((placement.pickupCx + 1) * CHUNK_SIZE - 200);
      expect(placement.z).toBeGreaterThanOrEqual(placement.pickupCz * CHUNK_SIZE + 200);
      expect(placement.z).toBeLessThanOrEqual((placement.pickupCz + 1) * CHUNK_SIZE - 200);

      const sigProp = getChunkSignaturePropWorldPos(placement.cx, placement.cz);
      expect(placement.targetX).toBe(sigProp.x);
      expect(placement.targetZ).toBe(sigProp.z);

      if (placement.bottleId !== 'bottle_02_bells') {
        expect(
          toroidalDistance(placement.x, placement.z, placement.targetX, placement.targetZ),
        ).toBeGreaterThanOrEqual(750);
      }

      if (placement.biomeId === 'lantern_cove') {
        expect(toroidalDistance(placement.x, placement.z, 0, 0)).toBeGreaterThanOrEqual(160);
        expect(toroidalDistance(placement.x, placement.z, -195, -180)).toBeGreaterThanOrEqual(220);
        expect(toroidalDistance(placement.x, placement.z, 340, -210)).toBeGreaterThanOrEqual(160);
      }
    }
    expect(seenIds.size).toBe(10);
  });

  it('computes toroidal compass bearing and glint alignment across +/-WORLD_HALF', () => {
    const east = computeCompassBearing(0, 0, 0, 500, 0);
    expect(east.bearingRad).toBeCloseTo(0, 5);
    expect(east.aligned).toBe(true);
    expect(east.intensity).toBeCloseTo(1, 5);
    expect(east.dist).toBeCloseTo(500, 5);

    const south = computeCompassBearing(0, 0, 0, 0, 400);
    expect(south.bearingRad).toBeCloseTo(Math.PI / 2, 5);
    expect(south.aligned).toBe(false);

    const edgeInside = computeCompassGlint(0, 0, (20 * Math.PI) / 180, 500, 0);
    expect(edgeInside.aligned).toBe(true);
    expect(edgeInside.intensity).toBeGreaterThan(0);
    expect(edgeInside.intensity).toBeLessThan(1);

    const outside = computeCompassGlint(0, 0, (28 * Math.PI) / 180, 500, 0);
    expect(outside.aligned).toBe(false);
    expect(outside.intensity).toBe(0);

    // Boat near +WORLD_HALF_X facing east (heading 0) toward target just across -WORLD_HALF_X
    const wrapped = computeCompassBearing(WORLD_HALF_X - 40, 100, 0, -WORLD_HALF_X + 60, 100);
    expect(wrapped.bearingRad).toBeCloseTo(0, 5);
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

describe('Strict Bottle-First Gate, Arc Rewards & Finale Availability', () => {
  it('refuses to complete a bottle that has not been found yet', () => {
    const controller = new MissionController();
    const save = createDefaultSave();

    const blocked = controller.completeBottle(save, 'bottle_01_flute');
    expect(blocked.completedBottles).toEqual([]);
    expect(blocked.unlockedChimes).toEqual([]);
    expect(blocked.unlockedTools).toEqual([]);
    expect(save.bottlesCompleted).toEqual([]);
    expect(save.journalStamps).toEqual([]);
  });

  it('tracks bottle collection, promotion, repeat guards, and unlocks Arc I/II tools', () => {
    const controller = new MissionController();
    const save = createDefaultSave();

    const first = controller.collectBottle(save, 'bottle_01_flute');
    expect(first).toEqual({ added: true, activeBottleId: 'bottle_01_flute' });

    const second = controller.collectBottle(save, 'bottle_06_downstream');
    expect(second).toEqual({ added: true, activeBottleId: 'bottle_01_flute' });

    const comp1 = controller.completeBottle(save, 'bottle_01_flute');
    expect(comp1.completedBottles).toEqual(['bottle_01_flute']);
    expect(save.activeBottleId).toBe('bottle_06_downstream');

    // Re-completing does not re-emit or duplicate stamp
    const repeat = controller.completeBottle(save, 'bottle_01_flute');
    expect(repeat.completedBottles).toEqual([]);
    expect(save.journalStamps.filter((id) => id === 'bottle_01_flute')).toHaveLength(1);

    // Finish Arc I -> unlocks portableClock
    controller.completeBottle(save, 'bottle_06_downstream');
    controller.collectBottle(save, 'bottle_09_echo');
    const arc1Done = controller.completeBottle(save, 'bottle_09_echo');
    expect(arc1Done.unlockedTools).toEqual(['portableClock']);
    expect(arc1Done.unlockedChimes).toEqual(['bamboo_chime']);
    expect(save.tools.portableClock).toBe(true);

    // Finish Arc II -> unlocks portableWeatherGlass
    for (const id of ARC_BOTTLE_IDS.arc_2) {
      controller.collectBottle(save, id);
    }
    controller.completeBottle(save, 'bottle_03_stones');
    controller.completeBottle(save, 'bottle_10_nest');
    const arc2Done = controller.completeBottle(save, 'bottle_04_curtain');
    expect(arc2Done.unlockedTools).toEqual(['portableWeatherGlass']);
    expect(arc2Done.unlockedChimes).toEqual(['singing_bowl']);
    expect(save.tools.portableWeatherGlass).toBe(true);
  });

  it('gates Finale bottle availability on all 9 vignette bottles AND boathouseRestored', () => {
    const save = createDefaultSave();
    expect(isFinaleBottleAvailable(save)).toBe(false);

    save.bottlesCompleted.push(
      ...ARC_BOTTLE_IDS.arc_1,
      ...ARC_BOTTLE_IDS.arc_2,
      ...ARC_BOTTLE_IDS.arc_3,
    );
    expect(isFinaleBottleAvailable(save)).toBe(false);

    save.boathouseRestored = true;
    expect(isFinaleBottleAvailable(save)).toBe(true);

    // Missing even one vignette bottle blocks finale
    save.bottlesCompleted.pop();
    expect(isFinaleBottleAvailable(save)).toBe(false);
  });
});

describe('All 10 Multi-Step Stamps', () => {
  it('Stamp 01 (bottle_01_flute): brushes posts 0->1->2 then chimes within 6s window', () => {
    const controller = new MissionController();
    const save = createDefaultSave();
    controller.collectBottle(save, 'bottle_01_flute');

    // Out-of-order brush resets gently
    controller.onReedPostBrushed(save, 1);
    expect(controller.getReedPostStage()).toBe(0);

    // Ascending order opens 10s harmonic tail window
    expect(controller.onReedPostBrushed(save, 0).progressEvent?.count).toBe(1);
    expect(controller.onReedPostBrushed(save, 1).progressEvent?.count).toBe(2);
    expect(controller.onReedPostBrushed(save, 2).progressEvent?.count).toBe(3);
    expect(controller.getReedHarmonicWindowSec()).toBeCloseTo(10.0, 5);

    // Letting window expire resets gently
    controller.advanceTime(10.1);
    expect(controller.getReedHarmonicWindowSec()).toBe(0);
    const lateChime = controller.onChime(save, {
      boatX: 100,
      boatZ: 100,
      biomeId: 'whispering_reeds',
    });
    expect(lateChime.completedBottles).toEqual([]);

    // Re-brush and chime inside window seals bottle_01_flute
    controller.onReedPostBrushed(save, 0);
    controller.onReedPostBrushed(save, 1);
    controller.onReedPostBrushed(save, 2);
    controller.advanceTime(2.5);
    const res = controller.onChime(save, {
      boatX: 100,
      boatZ: 100,
      biomeId: 'whispering_reeds',
    });
    expect(res.completedBottles).toEqual(['bottle_01_flute']);
  });

  it('Stamp 02 (bottle_06_downstream): chimes 2 distinct Silver Bend bell buoys on open 4th beat while drifting', () => {
    const controller = new MissionController();
    const save = createDefaultSave();
    controller.collectBottle(save, 'bottle_06_downstream');

    const buoyA = {
      type: 'bell_buoy' as const,
      x: 2000,
      z: 2000,
      biomeId: 'silver_bend' as const,
      chunkKey: '2,2',
    };
    const buoyB = {
      type: 'bell_buoy' as const,
      x: 2940,
      z: 2000,
      biomeId: 'silver_bend' as const,
      chunkKey: '3,2',
    };

    // Wrong beat phase ignored
    controller.onChime(save, {
      boatX: 2050,
      boatZ: 2000,
      biomeId: 'silver_bend',
      driftingWithCurrent: true,
      pulseBeatPhase: 1.2,
      signatureProp: buoyA,
    });
    expect(controller.getAnsweredBuoyCount()).toBe(0);

    // Not drifting ignored
    controller.onChime(save, {
      boatX: 2050,
      boatZ: 2000,
      biomeId: 'silver_bend',
      driftingWithCurrent: false,
      pulseBeatPhase: 3.1,
      signatureProp: buoyA,
    });
    expect(controller.getAnsweredBuoyCount()).toBe(0);

    // Buoy A answered on open 4th beat (deduped on repeat)
    const r1 = controller.onChime(save, {
      boatX: 2050,
      boatZ: 2000,
      biomeId: 'silver_bend',
      driftingWithCurrent: true,
      pulseBeatPhase: 3.1,
      signatureProp: buoyA,
    });
    expect(r1.progressEvent).toEqual({ kind: 'bell_buoy', count: 1, total: 2 });
    controller.onChime(save, {
      boatX: 2050,
      boatZ: 2000,
      biomeId: 'silver_bend',
      driftingWithCurrent: true,
      pulseBeatPhase: 0.2,
      signatureProp: buoyA,
    });
    expect(controller.getAnsweredBuoyCount()).toBe(1);

    // Buoy B seals bottle_06_downstream
    const r2 = controller.onChime(save, {
      boatX: 2990,
      boatZ: 2000,
      biomeId: 'silver_bend',
      driftingWithCurrent: true,
      pulseBeatPhase: 0.1,
      signatureProp: buoyB,
    });
    expect(r2.completedBottles).toEqual(['bottle_06_downstream']);
  });

  it('Stamp 03 (bottle_09_echo): mirror_torii requires midnight+still+slack tide and bamboo_chime', () => {
    const controller = new MissionController();
    const save = createDefaultSave();
    controller.collectBottle(save, 'bottle_09_echo');

    const torii = {
      type: 'mirror_torii' as const,
      x: -2200,
      z: -2200,
      biomeId: 'moonlit_inlet' as const,
    };

    // Wrong chime gives hintKey
    const hintRes = controller.onChime(save, {
      boatX: -2110,
      boatZ: -2200,
      biomeId: 'moonlit_inlet',
      time: 'midnight',
      weather: 'still',
      isSlackTide: true,
      signatureProp: torii,
    });
    expect(hintRes.completedBottles).toEqual([]);
    expect(hintRes.hintKey).toBe('hud_torii_needs_bamboo');

    // Wrong time/weather does not complete
    save.equippedChime = 'bamboo_chime';
    const dawnRes = controller.onChime(save, {
      boatX: -2110,
      boatZ: -2200,
      biomeId: 'moonlit_inlet',
      time: 'dawn',
      weather: 'still',
      isSlackTide: true,
      signatureProp: torii,
    });
    expect(dawnRes.completedBottles).toEqual([]);

    // Correct conditions seal bottle_09_echo
    const okRes = controller.onChime(save, {
      boatX: -2110,
      boatZ: -2200,
      biomeId: 'moonlit_inlet',
      time: 'midnight',
      weather: 'still',
      isSlackTide: true,
      signatureProp: torii,
    });
    expect(okRes.completedBottles).toEqual(['bottle_09_echo']);
  });

  it('Stamp 04 (bottle_03_stones): upstream lantern drifts <=72u to offering_rock while boat >=80u away', () => {
    const controller = new MissionController();
    const save = createDefaultSave();
    controller.collectBottle(save, 'bottle_03_stones');

    const rock = {
      type: 'offering_rock' as const,
      x: -WORLD_HALF_X + 30,
      z: 400,
      biomeId: 'mossy_shallows' as const,
    };

    // Boat too close blocks completion
    const closeBoat = controller.checkLanternEscort(
      save,
      [{ x: -WORLD_HALF_X + 40, z: 400, releasedDistFromRock: 120 }],
      [rock],
      { boatX: -WORLD_HALF_X + 80, boatZ: 400 },
    );
    expect(closeBoat.completedBottles).toEqual([]);

    // Lantern not upstream-qualified blocks completion
    const notUpstream = controller.checkLanternEscort(
      save,
      [{ x: -WORLD_HALF_X + 40, z: 400, releasedDistFromRock: 60 }],
      [rock],
      { boatX: -WORLD_HALF_X + 150, boatZ: 400 },
    );
    expect(notUpstream.completedBottles).toEqual([]);

    // Toroidal wrap across +/-WORLD_HALF_X succeeds
    const ok = controller.checkLanternEscort(
      save,
      [{ x: WORLD_HALF_X - 20, z: 400, releasedDistFromRock: 110 }],
      [rock],
      { boatX: -WORLD_HALF_X + 160, boatZ: 400 },
    );
    expect(ok.completedBottles).toEqual(['bottle_03_stones']);
  });

  it('Stamp 05 (bottle_10_nest): delivers 2 distinct untouched wish lanterns to hollow_stump in breeze', () => {
    const controller = new MissionController();
    const save = createDefaultSave();
    controller.collectBottle(save, 'bottle_10_nest');

    const stump = {
      type: 'hollow_stump' as const,
      x: -3190,
      z: -3160,
      biomeId: 'cattail_hollow' as const,
    };

    // Still weather does not count
    controller.checkLanternEscort(save, [{ id: 'l1', x: -3160, z: -3160 }], [stump], {
      weather: 'still',
    });
    expect(controller.getDeliveredStumpLanternCount()).toBe(0);

    // Hull-touched lantern ignored
    controller.checkLanternEscort(
      save,
      [{ id: 'l1', x: -3160, z: -3160, hullTouched: true }],
      [stump],
      { weather: 'breeze' },
    );
    expect(controller.getDeliveredStumpLanternCount()).toBe(0);

    // 1st valid lantern (repeated id dedupes)
    const r1 = controller.checkLanternEscort(save, [{ id: 'l1', x: -3160, z: -3160 }], [stump], {
      weather: 'breeze',
    });
    expect(r1.progressEvent).toEqual({ kind: 'hollow_stump', count: 1, total: 2 });
    controller.checkLanternEscort(save, [{ id: 'l1', x: -3155, z: -3160 }], [stump], {
      weather: 'breeze',
    });
    expect(controller.getDeliveredStumpLanternCount()).toBe(1);

    // 2nd distinct lantern seals bottle_10_nest
    const r2 = controller.checkLanternEscort(save, [{ id: 'l2', x: -3160, z: -3140 }], [stump], {
      weather: 'breeze',
    });
    expect(r2.completedBottles).toEqual(['bottle_10_nest']);
  });

  it('Stamp 06 (bottle_04_curtain): orbits willow_canopy in rain beside lantern with shipped oars', () => {
    const controller = new MissionController();
    const save = createDefaultSave();
    controller.collectBottle(save, 'bottle_04_curtain');

    const canopy = {
      type: 'willow_canopy' as const,
      x: 500,
      z: 1200,
      biomeId: 'willow_drift' as const,
    };
    const lantern = { x: 560, z: 1200 };

    // Orbit around canopy in 12 steps totaling ~1.9 * PI
    let completed: string[] = [];
    for (let i = 0; i <= 12; i++) {
      const angle = (i / 12) * Math.PI * 1.95;
      const res = controller.step(
        save,
        {
          boatX: canopy.x + Math.cos(angle) * 100,
          boatZ: canopy.z + Math.sin(angle) * 100,
          speed: 12,
          motorActive: false,
          steeringActive: false,
          biomeId: 'willow_drift',
          weather: 'rain',
          signatureProp: canopy,
          wishLanterns: [lantern],
        },
        0.2,
      );
      if (res.completedBottles.length > 0) completed = res.completedBottles;
    }

    expect(completed).toEqual(['bottle_04_curtain']);
  });

  it('Stamp 07 (bottle_07_watcher): passes 3 boardwalk spans in skiff without flushing heron', () => {
    const controller = new MissionController();
    const save = createDefaultSave();
    controller.collectBottle(save, 'bottle_07_watcher');

    // Wrong craft resets
    controller.onBoardwalkSpanPassed(save, 0, { activeCraft: 'quiet_launch', speed: 10 });
    expect(controller.getBoardwalkSpanStage()).toBe(0);

    // Progress 0 -> 1 then flush resets gently
    controller.onBoardwalkSpanPassed(save, 0, { activeCraft: 'skiff', speed: 10 });
    expect(controller.getBoardwalkSpanStage()).toBe(1);
    controller.onBoardwalkSpanPassed(save, 1, {
      activeCraft: 'skiff',
      speed: 10,
      heronWatching: true,
    });
    expect(controller.getBoardwalkSpanStage()).toBe(0);

    // Clear all 3 spans gently
    controller.onBoardwalkSpanPassed(save, 0, { activeCraft: 'skiff', speed: 10 });
    controller.onBoardwalkSpanPassed(save, 1, { activeCraft: 'skiff', speed: 12 });
    const done = controller.onBoardwalkSpanPassed(save, 2, { activeCraft: 'skiff', speed: 11 });
    expect(done.completedBottles).toEqual(['bottle_07_watcher']);
  });

  it('Stamp 08 (bottle_08_cairn): perches dragonfly in jade stillness and ferries smoothly to cluster', () => {
    const controller = new MissionController();
    const save = createDefaultSave();
    controller.collectBottle(save, 'bottle_08_cairn');

    const cairn = {
      type: 'sun_cairn' as const,
      x: 1000,
      z: -1000,
      biomeId: 'dragonfly_reach' as const,
    };
    const targetCluster = { x: 1400, z: -1000 };

    // Rest 2.2s in jade near cairn -> perches dragonfly
    controller.step(
      save,
      {
        boatX: 1080,
        boatZ: -1000,
        speed: 4,
        biomeId: 'dragonfly_reach',
        time: 'jade',
        signatureProp: cairn,
        targetLilyCluster: targetCluster,
      },
      2.2,
    );
    expect(controller.isBowDragonflyPerched()).toBe(true);

    // Sharp turn gently releases dragonfly
    controller.step(
      save,
      {
        boatX: 1200,
        boatZ: -1000,
        speed: 20,
        turnRate: 2.0,
        biomeId: 'dragonfly_reach',
        time: 'jade',
        signatureProp: cairn,
        targetLilyCluster: targetCluster,
      },
      0.2,
    );
    expect(controller.isBowDragonflyPerched()).toBe(false);

    // Re-perch and ferry smoothly to target cluster
    controller.step(
      save,
      {
        boatX: 1080,
        boatZ: -1000,
        speed: 2,
        biomeId: 'dragonfly_reach',
        time: 'jade',
        signatureProp: cairn,
        targetLilyCluster: targetCluster,
      },
      2.2,
    );
    expect(controller.isBowDragonflyPerched()).toBe(true);

    const delivered = controller.step(
      save,
      {
        boatX: 1360,
        boatZ: -1000,
        speed: 35,
        turnRate: 0.4,
        motorActive: false,
        biomeId: 'dragonfly_reach',
        time: 'jade',
        signatureProp: cairn,
        targetLilyCluster: targetCluster,
      },
      0.5,
    );
    expect(delivered.completedBottles).toEqual(['bottle_08_cairn']);
    expect(controller.isBowDragonflyPerched()).toBe(false);
  });

  it('Stamp 09 (bottle_05_sunrise): chimes 3 equilateral corners at dawn+(still|mist) then glides into center', () => {
    const controller = new MissionController();
    const save = createDefaultSave();
    controller.collectBottle(save, 'bottle_05_sunrise');

    const altar = {
      type: 'giant_lotus_altar' as const,
      x: 400,
      z: -1500,
      biomeId: 'lotus_basin' as const,
    };

    controller.onChime(save, {
      boatX: 500,
      boatZ: -1500,
      biomeId: 'lotus_basin',
      time: 'dawn',
      weather: 'mist',
      chimeCornerIndex: 0,
      signatureProp: altar,
    });
    controller.onChime(save, {
      boatX: 350,
      boatZ: -1400,
      biomeId: 'lotus_basin',
      time: 'dawn',
      weather: 'still',
      chimeCornerIndex: 1,
      signatureProp: altar,
    });
    controller.onChime(save, {
      boatX: 350,
      boatZ: -1600,
      biomeId: 'lotus_basin',
      time: 'dawn',
      weather: 'still',
      chimeCornerIndex: 2,
      signatureProp: altar,
    });
    expect(controller.getLotusTriangleLit()).toEqual([true, true, true]);

    const res = controller.step(
      save,
      {
        boatX: 430,
        boatZ: -1500,
        speed: 12,
        biomeId: 'lotus_basin',
        time: 'dawn',
        weather: 'still',
        signatureProp: altar,
      },
      0.5,
    );
    expect(res.completedBottles).toEqual(['bottle_05_sunrise']);
  });

  it('Stamp 10 Finale (bottle_02_bells): 3 lit plinths + midnight+still chime within 95u of center', () => {
    const controller = new MissionController();
    const save = createDefaultSave();
    controller.collectBottle(save, 'bottle_02_bells');

    controller.onFinalePlinthLit(0);
    controller.onFinalePlinthLit(1);
    const notYet = controller.onChime(save, {
      boatX: 0,
      boatZ: 0,
      biomeId: 'lantern_cove',
      time: 'midnight',
      weather: 'still',
      finaleCenter: { x: 0, z: 0 },
    });
    expect(notYet.completedBottles).toEqual([]);

    controller.onFinalePlinthLit(2);
    expect(controller.getLitFinalePlinthCount()).toBe(3);

    const tooFar = controller.onChime(save, {
      boatX: 120,
      boatZ: 0,
      biomeId: 'lantern_cove',
      time: 'midnight',
      weather: 'still',
      finaleCenter: { x: 0, z: 0 },
    });
    expect(tooFar.completedBottles).toEqual([]);

    const ok = controller.onChime(save, {
      boatX: 40,
      boatZ: 0,
      biomeId: 'lantern_cove',
      time: 'midnight',
      weather: 'still',
      finaleCenter: { x: 0, z: 0 },
    });
    expect(ok.completedBottles).toEqual(['bottle_02_bells']);
  });
});

describe('All 5 Non-Overlapping Pond Arts', () => {
  it('completes silent_oar after >=4.5s hands-free momentum glide (6 <= speed < 35)', () => {
    const controller = new MissionController();
    const save = createDefaultSave();

    // Steering breaks silent_oar
    controller.step(
      save,
      { boatX: 0, boatZ: 0, speed: 15, steeringActive: true, biomeId: 'lantern_cove' },
      5.0,
    );
    expect(save.completedRituals).toEqual([]);

    // Hands-free momentum glide completes it
    const res = controller.step(
      save,
      {
        boatX: 0,
        boatZ: 0,
        speed: 15,
        steeringActive: false,
        motorActive: false,
        biomeId: 'lantern_cove',
      },
      4.5,
    );
    expect(res.completedRituals).toEqual(['silent_oar']);
  });

  it('completes stillness_encounter without completing any Stamp', () => {
    const controller = new MissionController();
    const save = createDefaultSave();
    controller.collectBottle(save, 'bottle_04_curtain');

    const res = controller.onStillnessEncounter(save);
    expect(res.completedRituals).toEqual(['stillness_encounter']);
    expect(res.completedBottles).toEqual([]);
    expect(save.bottlesCompleted).toEqual([]);
  });

  it('completes lotus_awakening on wild closed lotus bloom and persists altarId', () => {
    const controller = new MissionController();
    const save = createDefaultSave();

    const res = controller.onWildLotusBloomed(save, 'altar:1,-2');
    expect(res.completedRituals).toEqual(['lotus_awakening']);
    expect(save.bloomedLotusAltars).toEqual(['altar:1,-2']);
    expect(res.completedBottles).toEqual([]);
  });

  it('completes harmonic_lantern_chain for 3 spaced wish lanterns (60..240u) in current >= 5', () => {
    const controller = new MissionController();
    const save = createDefaultSave();

    // Too calm current does not trigger
    controller.step(
      save,
      {
        boatX: 0,
        boatZ: 0,
        speed: 10,
        currentSpeed: 2,
        biomeId: 'silver_bend',
        wishLanterns: [
          { id: 'a', x: 0, z: 0 },
          { id: 'b', x: 100, z: 0 },
          { id: 'c', x: 220, z: 0 },
        ],
      },
      0.5,
    );
    expect(save.completedRituals).toEqual([]);

    const res = controller.step(
      save,
      {
        boatX: 0,
        boatZ: 0,
        speed: 10,
        currentSpeed: 6,
        biomeId: 'silver_bend',
        wishLanterns: [
          { id: 'a', x: 0, z: 0 },
          { id: 'b', x: 100, z: 0 },
          { id: 'c', x: 220, z: 0 },
        ],
      },
      0.5,
    );
    expect(res.completedRituals).toEqual(['harmonic_lantern_chain']);
  });

  it('completes current_dance after >=5.0s hands-free in current >= 8', () => {
    const controller = new MissionController();
    const save = createDefaultSave();

    controller.step(
      save,
      {
        boatX: 0,
        boatZ: 0,
        speed: 12,
        currentSpeed: 9,
        steeringActive: false,
        motorActive: false,
        biomeId: 'silver_bend',
      },
      4.9,
    );
    expect(save.completedRituals).not.toContain('current_dance');

    const res = controller.step(
      save,
      {
        boatX: 0,
        boatZ: 0,
        speed: 12,
        currentSpeed: 9,
        steeringActive: false,
        motorActive: false,
        biomeId: 'silver_bend',
      },
      0.1,
    );
    expect(res.completedRituals).toEqual(['current_dance']);
  });

  it('completes Stamp 04 (bottle_03_stones) using lantern releasedX/releasedZ distance from offering_rock', () => {
    const controller = new MissionController();
    const save = createDefaultSave();
    controller.collectBottle(save, 'bottle_03_stones');
    const rock = {
      type: 'offering_rock' as const,
      biomeId: 'mossy_shallows' as const,
      x: 500,
      z: 500,
    };

    // Released too close (< 95u) — must not complete
    const tooClose = controller.checkLanternEscort(
      save,
      [{ id: 'w1', x: 510, z: 510, releasedX: 540, releasedZ: 510, hullTouched: false }],
      [rock],
      { boatX: 650, boatZ: 500 },
    );
    expect(tooClose.completedBottles).toEqual([]);

    // Released >= 95u upstream, drifts within 72u while boat >= 80u away — must complete
    const qualified = controller.checkLanternEscort(
      save,
      [{ id: 'w2', x: 515, z: 510, releasedX: 620, releasedZ: 500, hullTouched: false }],
      [rock],
      { boatX: 650, boatZ: 500 },
    );
    expect(qualified.completedBottles).toEqual(['bottle_03_stones']);
  });

  it('does not retain the wishLanterns array reference across step calls', () => {
    const controller = new MissionController();
    const save = createDefaultSave();
    const lanterns = [
      { id: 'a', x: 0, z: 0 },
      { id: 'b', x: 100, z: 0 },
      { id: 'c', x: 220, z: 0 },
    ];

    // Calm current: a retained reference would still be inert here.
    controller.step(
      save,
      {
        boatX: 0,
        boatZ: 0,
        speed: 10,
        currentSpeed: 2,
        biomeId: 'silver_bend',
        wishLanterns: lanterns,
      },
      0.5,
    );

    // Strong current with a fresh empty array: only a retained reference would
    // incorrectly re-evaluate the stale 3-lantern chain and complete the ritual.
    const res = controller.step(
      save,
      {
        boatX: 0,
        boatZ: 0,
        speed: 10,
        currentSpeed: 6,
        biomeId: 'silver_bend',
        wishLanterns: [],
      },
      0.5,
    );

    expect(res.completedRituals).toEqual([]);
    expect(save.completedRituals).toEqual([]);
  });
});
