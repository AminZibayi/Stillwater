import { describe, expect, it } from 'vitest';
import {
  getBiomeAt,
  getChunkLanternWorldPos,
  WORLD_MAX_CHUNK_X,
  WORLD_MAX_CHUNK_Z,
  WORLD_MIN_CHUNK_X,
  WORLD_MIN_CHUNK_Z,
} from '@/content/biomes';
import {
  computeIslandExtents,
  computeNeighborLandmarkFootprints,
  ENTITY_RENDER_TIER,
  evaluateShrineIslandRelation,
  isBreachArcClear,
  isPointClearOfFootprints,
  nudgePointToOpenWater,
  pushPointOutsideSolids,
  SPATIAL_INTERACTION_MATRIX,
  type SpatialEntityClass,
  type SpatialFootprint,
  shouldMountShrineOnIsland,
  steerVelocityAroundSolids,
} from './spatialRules';

const ALL_CLASSES: readonly SpatialEntityClass[] = [
  'terrain',
  'shrine',
  'pier',
  'solid_prop',
  'soft_prop',
  'pad_lotus',
  'reeds',
  'boat',
  'floating_actor',
  'surface_debris',
  'subsurface',
  'airborne',
];

describe('Spatial Interaction Matrix & Render Tiers', () => {
  it('defines a complete 12x12 interaction matrix with explicit render tiers', () => {
    for (const row of ALL_CLASSES) {
      expect(ENTITY_RENDER_TIER[row]).toBeDefined();
      for (const col of ALL_CLASSES) {
        expect(SPATIAL_INTERACTION_MATRIX[row][col]).toBeDefined();
      }
    }
  });

  it('encodes core Stillwater spatial invariants cleanly', () => {
    // Shrines can mount on terrain; terrain forbids pads, reeds, and fish
    expect(SPATIAL_INTERACTION_MATRIX.shrine.terrain).toBe('mount');
    expect(SPATIAL_INTERACTION_MATRIX.pad_lotus.terrain).toBe('forbid');
    expect(SPATIAL_INTERACTION_MATRIX.reeds.terrain).toBe('forbid');
    expect(SPATIAL_INTERACTION_MATRIX.subsurface.terrain).toBe('forbid');

    // Fish can swim under lotus pads, reeds, and boats, but never under islands
    expect(SPATIAL_INTERACTION_MATRIX.subsurface.pad_lotus).toBe('underpass');
    expect(SPATIAL_INTERACTION_MATRIX.subsurface.boat).toBe('underpass');
    expect(SPATIAL_INTERACTION_MATRIX.subsurface.terrain).toBe('forbid');

    // Lotus pads may softly overlap other pads and reeds
    expect(SPATIAL_INTERACTION_MATRIX.pad_lotus.pad_lotus).toBe('overlap');
    expect(SPATIAL_INTERACTION_MATRIX.pad_lotus.reeds).toBe('overlap');

    // Render tiers guarantee fish < pads < terrain < shrines
    const tierOrder = [
      'water',
      'subsurface',
      'water_surface',
      'terrain',
      'entity',
      'light',
      'air',
    ] as const;
    expect(tierOrder.indexOf(ENTITY_RENDER_TIER.subsurface)).toBeLessThan(
      tierOrder.indexOf(ENTITY_RENDER_TIER.pad_lotus),
    );
    expect(tierOrder.indexOf(ENTITY_RENDER_TIER.pad_lotus)).toBeLessThan(
      tierOrder.indexOf(ENTITY_RENDER_TIER.terrain),
    );
    expect(tierOrder.indexOf(ENTITY_RENDER_TIER.terrain)).toBeLessThan(
      tierOrder.indexOf(ENTITY_RENDER_TIER.shrine),
    );
  });
});

describe('Shrine ↔ Island Mounting & Rim Rejection', () => {
  it('classifies interior-mounted, rim-conflicting, and water-clear shrines accurately', () => {
    const ext = computeIslandExtents('lantern_cove', 58);
    const island = { x: 340, z: -210, r: 58, ...ext };

    expect(evaluateShrineIslandRelation(340, -210, 16, island)).toBe('mounted');
    expect(evaluateShrineIslandRelation(340, -210 - 12, 16, island)).toBe('mounted');

    // Sitting right on the northern shoreline edge must be flagged as rim_conflict
    expect(evaluateShrineIslandRelation(340, -210 - 52, 16, island)).toBe('rim_conflict');
    expect(evaluateShrineIslandRelation(340 + 62, -210, 16, island)).toBe('rim_conflict');

    // Far enough in open water is clear
    expect(evaluateShrineIslandRelation(340 + 130, -210, 16, island)).toBe('clear');
  });

  it('accounts for stretched whispering_reeds island anisotropy', () => {
    const ext = computeIslandExtents('whispering_reeds', 62);
    expect(ext.rx).toBeGreaterThan(ext.rz * 1.9);
    const island = { x: 0, z: 0, r: 62, ...ext };

    expect(evaluateShrineIslandRelation(0, 0, 16, island)).toBe('mounted');
    // Stretched east edge extends past nominal r=62 to ~100u
    expect(evaluateShrineIslandRelation(95, 0, 16, island)).toBe('rim_conflict');
    expect(evaluateShrineIslandRelation(155, 0, 16, island)).toBe('clear');
  });

  it('always mounts the origin sanctuary shrine on its dedicated island', () => {
    expect(shouldMountShrineOnIsland(0, 0, 'lantern_cove')).toBe(true);
  });
});

describe('Runtime Solid Avoidance & Breach Safety', () => {
  const solids = [{ x: 100, z: 100, r: 55 }];

  it('pushes lily pads, bottles, and fish cleanly outside solid obstacles', () => {
    const res = pushPointOutsideSolids(120, 100, 16, solids);
    expect(res.pushed).toBe(true);
    expect(Math.hypot(res.x - 100, res.z - 100)).toBeGreaterThanOrEqual(70.9);
  });

  it('steers fish velocity away from an approaching island', () => {
    // Fish at x=25 moving east directly toward island at (100, 100)
    const steered = steerVelocityAroundSolids(25, 100, 40, 0, 14, 34, solids, 0.25, 145);
    expect(steered.vx).toBeLessThan(40);

    // Exact center produces a finite, non-zero unit push rather than a zero normal
    const centered = steerVelocityAroundSolids(100, 100, 0, 0, 14, 34, solids, 0.25, 145);
    expect(centered.vx).toBeGreaterThan(0);
    expect(Number.isFinite(centered.vz)).toBe(true);
  });

  it('blocks fish breach arcs that would launch from or land inside an island', () => {
    // Takeoff at (25, 100) heading east at 64 u/s for 1s lands right inside (100, 100)
    expect(isBreachArcClear(25, 100, 64, 0, 1.0, solids, 16)).toBe(false);
    // Heading west away from the island is safe
    expect(isBreachArcClear(25, 100, -64, 0, 1.0, solids, 16)).toBe(true);
  });

  it('uses ellipse radii instead of circular radius for stretched islands', () => {
    const ellipse = [{ x: 100, z: 100, r: 62, rx: 100, rz: 48 }];

    const northPoint = pushPointOutsideSolids(100, 170, 18, ellipse);
    expect(northPoint.pushed).toBe(false);

    const eastPoint = pushPointOutsideSolids(201, 100, 18, ellipse);
    expect(eastPoint.pushed).toBe(true);
    expect(northPoint.z).toBe(170);
  });

  it('nudges conflicting points to open water outside all solid footprints', () => {
    const footprints: SpatialFootprint[] = [
      { x: 0, z: 0, rx: 60, rz: 60, kind: 'island', solid: true },
    ];
    const open = nudgePointToOpenWater(10, 5, 18, footprints);
    expect(isPointClearOfFootprints(open.x, open.z, 18, footprints, (fp) => fp.solid)).toBe(true);
  });

  it('projects nearby neighbor-chunk landmarks for cross-chunk seam clearance', () => {
    const neighbors = computeNeighborLandmarkFootprints(0, 0);
    expect(Array.isArray(neighbors)).toBe(true);

    // Find a chunk adjacent to an island-mounted neighbor shrine and confirm full island extent
    let checkedMounted = false;
    for (let cz = WORLD_MIN_CHUNK_Z; cz <= WORLD_MAX_CHUNK_Z && !checkedMounted; cz++) {
      for (let cx = WORLD_MIN_CHUNK_X; cx <= WORLD_MAX_CHUNK_X && !checkedMounted; cx++) {
        const lan = getChunkLanternWorldPos(cx, cz);
        const biomeId = getBiomeAt(cx, cz).id;
        if (!shouldMountShrineOnIsland(cx, cz, biomeId)) continue;
        for (const [dx, dz] of [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ]) {
          const fps = computeNeighborLandmarkFootprints(cx + dx, cz + dz);
          const match = fps.find((fp) => fp.x === lan.x && fp.z === lan.z);
          if (match) {
            const maxMountR = cx === 0 && cz === 0 ? 58 : biomeId === 'whispering_reeds' ? 68 : 62;
            const ext = computeIslandExtents(biomeId, maxMountR);
            expect(match.rx).toBeCloseTo(ext.rx, 4);
            expect(match.rz).toBeCloseTo(ext.rz, 4);
            checkedMounted = true;
            break;
          }
        }
      }
    }
    expect(checkedMounted).toBe(true);
  });
});
