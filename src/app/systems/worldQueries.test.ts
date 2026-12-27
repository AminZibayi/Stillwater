import { CHUNK_SIZE } from '@/core/iso';
import { createDefaultSave } from '@/platform/persistence';
import { describe, expect, it } from 'vitest';
import {
  type SmartGuidanceInput,
  findLotusTriangleCornerIndex,
  isSlackTideNow,
  isWellInsideChunk,
  resolveSmartGuidanceTarget,
} from './worldQueries';

function createGuidanceInput(overrides: Partial<SmartGuidanceInput> = {}): SmartGuidanceInput {
  return {
    save: createDefaultSave(),
    boatX: 0,
    boatZ: 0,
    firstShrine: { x: 120, z: -80 },
    boathouse: { x: 40, z: 30 },
    unlitShrines: [
      { x: 120, z: -80, biomeId: 'lantern_cove' },
      { x: 900, z: 400, biomeId: 'mossy_shallows' },
    ],
    // Distinct pickup spot (x, z) vs Signature Prop puzzle target (targetX, targetZ) so the
    // guidance stage that reads each pair is unambiguous.
    bottleTargets: new Map([
      ['bottle_01_flute', { x: 1500, z: 200, targetX: 1800, targetZ: 500 }],
      ['bottle_06_downstream', { x: -600, z: 900, targetX: -900, targetZ: 1200 }],
    ]),
    outpostPiers: [{ x: 2200, z: -300 }],
    ...overrides,
  };
}

describe('src/app/systems/worldQueries', () => {
  it('isWellInsideChunk rejects boundary skims and accepts chunk interiors', () => {
    expect(isWellInsideChunk(5, 470, 18)).toBe(false);
    expect(isWellInsideChunk(935, 470, 18)).toBe(false);
    expect(isWellInsideChunk(470, 470, 18)).toBe(true);
    expect(isWellInsideChunk(-470, -470, 18)).toBe(true);
  });

  it('isSlackTideNow is true near sin(nowSec * 0.22) == 0 and false at peaks', () => {
    expect(isSlackTideNow(0)).toBe(true);
    expect(isSlackTideNow(Math.PI / (2 * 0.22))).toBe(false);
  });

  it('resolveSmartGuidanceTarget follows the onboarding arc in priority order', () => {
    // Stage 1: Water Bell locked -> Lantern Cove's first Stone Shrine
    expect(resolveSmartGuidanceTarget(createGuidanceInput())).toMatchObject({
      x: 120,
      z: -80,
      passiveStrength: 0.75,
    });

    // Stage 2: Bell unlocked, lanterns locked, fewer than 3 shrines lit -> next unlit cove shrine
    const stage2Early = createGuidanceInput();
    stage2Early.save.tools.waterBell = true;
    stage2Early.save.litSanctuaries = ['lan:0,0', 'lan:1,0'];
    expect(resolveSmartGuidanceTarget(stage2Early)).toMatchObject({
      x: 120,
      z: -80,
      passiveStrength: 0.65,
    });

    // Stage 2b: Bell unlocked, lanterns locked, 3+ shrines lit -> Origin Boathouse
    const stage2 = createGuidanceInput();
    stage2.save.tools.waterBell = true;
    stage2.save.litSanctuaries = ['lan:0,0', 'lan:1,0', 'lan:0,1'];
    expect(resolveSmartGuidanceTarget(stage2)).toMatchObject({
      x: 40,
      z: 30,
      passiveStrength: 0.7,
    });

    // Stage 3: Cove not awakened -> nearest unlit Lantern Cove shrine
    const stage3 = createGuidanceInput();
    stage3.save.tools.waterBell = true;
    stage3.save.tools.wishLanterns = true;
    stage3.save.litSanctuaries = ['lan:0,0'];
    stage3.unlitShrines = [
      { x: 5000, z: 5000, biomeId: 'lantern_cove' },
      { x: 120, z: -80, biomeId: 'lantern_cove' },
      { x: 300, z: 200, biomeId: 'mossy_shallows' },
    ];
    expect(resolveSmartGuidanceTarget(stage3)).toMatchObject({
      x: 120,
      z: -80,
      passiveStrength: 0.65,
    });

    // Stage 4: Cove awakened, no bottles found -> bottle_01_flute's floating pickup spot (x, z)
    const stage4 = createGuidanceInput();
    stage4.save.tools.waterBell = true;
    stage4.save.tools.wishLanterns = true;
    stage4.save.awakenedWaters = ['lantern_cove'];
    expect(resolveSmartGuidanceTarget(stage4)).toMatchObject({
      x: 1500,
      z: 200,
      passiveStrength: 0.6,
    });

    // Stage 5: Active tracked bottle -> its Signature Prop puzzle target (targetX, targetZ),
    // NOT the pickup spot the boat already drained.
    const stage5 = createGuidanceInput();
    stage5.save.tools.waterBell = true;
    stage5.save.tools.wishLanterns = true;
    stage5.save.awakenedWaters = ['lantern_cove'];
    stage5.save.bottlesFound = ['bottle_01_flute'];
    stage5.save.activeBottleId = 'bottle_06_downstream';
    expect(resolveSmartGuidanceTarget(stage5)).toMatchObject({
      x: -900,
      z: 1200,
      passiveStrength: 0.55,
    });

    // Stage 6: Release beat -> nearest streamed Sundial pier
    const stage6 = createGuidanceInput();
    stage6.save.tools.waterBell = true;
    stage6.save.tools.wishLanterns = true;
    stage6.save.awakenedWaters = ['lantern_cove'];
    stage6.save.bottlesFound = ['bottle_01_flute'];
    expect(resolveSmartGuidanceTarget(stage6)).toMatchObject({
      x: 2200,
      z: -300,
      passiveStrength: 0.55,
    });

    // Stage 6 fallback: no Sundial piers currently streamed -> global fallback Sundial pier
    const stage6Fallback = createGuidanceInput({
      ...stage6,
      save: { ...stage6.save },
      outpostPiers: [],
      fallbackSundialPier: { x: 1400, z: 420 },
    });
    expect(resolveSmartGuidanceTarget(stage6Fallback)).toMatchObject({
      x: 1400,
      z: 420,
      passiveStrength: 0.55,
    });
  });

  it('resolveSmartGuidanceTarget drops to gentle local bias after onboarding release', () => {
    const released = createGuidanceInput();
    released.save.onboardingReleased = true;
    released.save.activeBottleId = 'bottle_01_flute';

    // Tracked bottle puzzle target within 1.6 chunks -> gentle 0.35 bias toward the target,
    // even though the drained pickup spot is far away.
    const near = createGuidanceInput({
      ...released,
      save: { ...released.save },
      bottleTargets: new Map([
        ['bottle_01_flute', { x: 99999, z: 99999, targetX: CHUNK_SIZE, targetZ: 0 }],
      ]),
    });
    expect(resolveSmartGuidanceTarget(near)).toMatchObject({
      x: CHUNK_SIZE,
      z: 0,
      passiveStrength: 0.35,
    });

    // Far tracked bottle target + nearby unlit shrine -> 0.30 shrine bias
    const far = createGuidanceInput({
      ...released,
      save: { ...released.save },
      bottleTargets: new Map([
        ['bottle_01_flute', { x: 99999, z: 99999, targetX: 99999, targetZ: 99999 }],
      ]),
      unlitShrines: [{ x: 200, z: 100, biomeId: 'mossy_shallows' }],
    });
    expect(resolveSmartGuidanceTarget(far)).toMatchObject({
      x: 200,
      z: 100,
      passiveStrength: 0.3,
    });

    // Nothing nearby -> null
    const empty = createGuidanceInput({
      ...released,
      save: { ...released.save },
      bottleTargets: new Map(),
      unlitShrines: [],
    });
    expect(resolveSmartGuidanceTarget(empty)).toBeNull();
  });

  it('resolveSmartGuidanceTarget uses the pickup spot only before collection and the puzzle target after', () => {
    // Uncollected (Stage 4): aim at the bottle's floating pickup spot (x, z).
    const uncollected = createGuidanceInput();
    uncollected.save.tools.waterBell = true;
    uncollected.save.tools.wishLanterns = true;
    uncollected.save.awakenedWaters = ['lantern_cove'];
    expect(resolveSmartGuidanceTarget(uncollected)).toMatchObject({ x: 1500, z: 200 });

    // Tracked (Stage 5): aim at the Signature Prop puzzle target (targetX, targetZ), agreeing
    // with the compass clue star / spatial beacon rather than pulling back to empty water.
    const tracked = createGuidanceInput();
    tracked.save.tools.waterBell = true;
    tracked.save.tools.wishLanterns = true;
    tracked.save.awakenedWaters = ['lantern_cove'];
    tracked.save.bottlesFound = ['bottle_01_flute'];
    tracked.save.activeBottleId = 'bottle_01_flute';
    expect(resolveSmartGuidanceTarget(tracked)).toMatchObject({ x: 1800, z: 500 });

    // Post-release tracked bottle also aims at the puzzle target.
    const released = createGuidanceInput();
    released.save.onboardingReleased = true;
    released.save.activeBottleId = 'bottle_01_flute';
    released.bottleTargets = new Map([
      ['bottle_01_flute', { x: 1500, z: 200, targetX: 1200, targetZ: 300 }],
    ]);
    expect(resolveSmartGuidanceTarget(released)).toMatchObject({ x: 1200, z: 300 });
  });

  it('findLotusTriangleCornerIndex detects all 3 vertices around a giant_lotus_altar', () => {
    const altar = {
      type: 'giant_lotus_altar' as const,
      biomeId: 'lotus_basin' as const,
      x: 1000,
      z: 500,
      dist: 180,
    };
    expect(findLotusTriangleCornerIndex(1000, 320, [altar])).toBe(0);
    expect(findLotusTriangleCornerIndex(1000, 500, [altar])).toBeUndefined();
    expect(findLotusTriangleCornerIndex(1000, 320, [])).toBeUndefined();
  });
});
