import { describe, expect, it } from 'vitest';
import {
  WORLD_SIZE_X,
  WORLD_SIZE_Z,
  getBiomeShrineAct,
  getChunkSignaturePropWorldPos,
} from './biomes';
import { CHUNK_SIZE, ISO_SQUASH } from './theme';
import {
  BOATHOUSE_LAYOUT,
  PondWorld,
  SIGNATURE_PROP_PHYSICS,
  computeBottleHeave,
  computeChunkCoverage,
  computeChunkStreamWindow,
  resolveBottleVisualVariant,
  resolveChunkTopology,
} from './world';

const BOAT_RADIUS = 34;

describe('World Pier Layout & Signature Prop Physics Contracts', () => {
  it('marks floating and passable props as non-blocking (solid: false)', () => {
    expect(SIGNATURE_PROP_PHYSICS.giant_lotus_altar.solid).toBe(false);
    expect(SIGNATURE_PROP_PHYSICS.bell_buoy.solid).toBe(false);
    expect(SIGNATURE_PROP_PHYSICS.wind_chime_post.solid).toBe(false);
  });

  it('anchors the weeping willow trunk to the side so the canopy cove stays open for rowing', () => {
    const willow = SIGNATURE_PROP_PHYSICS.willow_canopy;
    expect(willow.solid).toBe(true);
    const trunkDistFromCove = Math.hypot(willow.trunkOffsetX ?? 0, willow.trunkOffsetZ ?? 0);
    expect(trunkDistFromCove).toBeGreaterThan(willow.colliderRadius + BOAT_RADIUS);
  });

  it('marks rigid stone/timber landmarks as solid with positive collider radii', () => {
    for (const type of [
      'shrine_plinth',
      'offering_rock',
      'ruined_boardwalk',
      'sun_cairn',
      'mirror_torii',
      'hollow_stump',
    ] as const) {
      expect(SIGNATURE_PROP_PHYSICS[type].solid).toBe(true);
      expect(SIGNATURE_PROP_PHYSICS[type].colliderRadius).toBeGreaterThan(0);
    }
  });

  it('leaves a navigable center channel between Mirror Torii pillars wider than the boat', () => {
    const torii = SIGNATURE_PROP_PHYSICS.mirror_torii;
    const offset = torii.pillarOffsetX ?? 0;
    const innerClearance = offset * 2 - torii.colliderRadius * 2;
    expect(innerClearance).toBeGreaterThan(BOAT_RADIUS * 2 + 20);
  });

  it('keeps Origin Boathouse colliders clear of spawn (0, 0) and accessible from its docking slip', () => {
    for (const col of BOATHOUSE_LAYOUT.colliders) {
      const distSpawn = Math.hypot(col.x, col.z);
      expect(distSpawn).toBeGreaterThan(col.r + BOAT_RADIUS + 60);

      const distSlip = Math.hypot(BOATHOUSE_LAYOUT.slipX - col.x, BOATHOUSE_LAYOUT.slipZ - col.z);
      expect(distSlip).toBeGreaterThan(col.r + BOAT_RADIUS);
      expect(distSlip).toBeGreaterThan(col.r + 56);
    }

    const spawnToSlip = Math.hypot(BOATHOUSE_LAYOUT.slipX, BOATHOUSE_LAYOUT.slipZ);
    expect(spawnToSlip).toBeGreaterThan(BOATHOUSE_LAYOUT.slipRadius);
  });

  it('wraps chunk topology periodically across +/-WORLD_HALF_X/Z with identical canonical IDs', () => {
    const eastEdge = resolveChunkTopology(8, 0);
    const westEdge = resolveChunkTopology(-8, 0);

    expect(eastEdge.canonKey).toBe('-8,0');
    expect(westEdge.canonKey).toBe('-8,0');
    expect(eastEdge.biome.id).toBe(westEdge.biome.id);
    expect(eastEdge.lanternId).toBe(westEdge.lanternId);
    expect(eastEdge.pitchIdx).toBe(westEdge.pitchIdx);
    expect(eastEdge.hasPier).toBe(westEdge.hasPier);

    expect(eastEdge.lanternPos.x - WORLD_SIZE_X).toBeCloseTo(westEdge.lanternPos.x, 4);
    expect(eastEdge.lanternPos.z).toBeCloseTo(westEdge.lanternPos.z, 4);

    // Opposite vertical seam (-5 -> 3) wraps identically too on the 16x8 torus
    const northEdge = resolveChunkTopology(-1, -5);
    const southEdge = resolveChunkTopology(-1, 3);
    expect(northEdge.canonKey).toBe('-1,3');
    expect(southEdge.canonKey).toBe('-1,3');
    expect(northEdge.biome.id).toBe(southEdge.biome.id);
    expect(northEdge.lanternPos.z + WORLD_SIZE_Z).toBeCloseTo(southEdge.lanternPos.z, 4);
  });

  it('deterministically places signature props matching getChunkSignaturePropWorldPos and sun cairn clusters', () => {
    const originSig = getChunkSignaturePropWorldPos(0, 0);
    expect(originSig).toEqual({ x: 195, z: 165 });

    const eastSig = getChunkSignaturePropWorldPos(8, 0);
    const westSig = getChunkSignaturePropWorldPos(-8, 0);
    expect(eastSig.x - WORLD_SIZE_X).toBeCloseTo(westSig.x, 4);
    expect(eastSig.z).toBeCloseTo(westSig.z, 4);

    const world = new PondWorld();
    const cluster = world.getSunCairnClusterPos(0, 0);
    expect(Math.hypot(cluster.x - originSig.x, cluster.z - originSig.z)).toBeCloseTo(210, 3);
  });

  it('computes Water awakening ratio and earned Shrine acts cleanly', () => {
    const world = new PondWorld();
    // Run-1 starts with 0 lit Shrines; lantern_cove threshold is 2
    expect(world.getWaterAwakeningRatio('lantern_cove')).toBe(0);
    expect(world.getWaterAwakeningRatio('whispering_reeds')).toBe(0);

    world.hydrateSavedState(['lan:0,0'], ['0,0'], false);
    expect(world.getWaterAwakeningRatio('lantern_cove')).toBeCloseTo(0.5, 4);

    expect(getBiomeShrineAct('lantern_cove')).toBe('acoustic');
    expect(getBiomeShrineAct('mossy_shallows')).toBe('offering');
    expect(getBiomeShrineAct('lotus_basin')).toBe('stillness');

    const nearestDark = world.getNearestDarkenedWaterCenter(0, 0, ['lantern_cove']);
    expect(nearestDark).not.toBeNull();
    expect(nearestDark?.biomeId).not.toBe('lantern_cove');
  });
});

describe('Chunk Streaming Viewport Coverage', () => {
  it('loads and retains every chunk intersecting the zoomed viewport', () => {
    const cases = [
      { label: '1920x1080 @ 100%', camX: 0, camZ: 0, viewW: 1920, viewH: 1080, zoom: 1 },
      {
        label: '2400x1080 @ 75%',
        camX: 420,
        camZ: -310,
        viewW: 2400,
        viewH: 1080,
        zoom: 0.75,
      },
      {
        label: '3440x1440 ultrawide @ 75%',
        camX: 1030,
        camZ: -470,
        viewW: 3440,
        viewH: 1440,
        zoom: 0.75,
      },
      {
        label: '5120x1440 super-ultrawide @ 75%',
        camX: -3820,
        camZ: 2710,
        viewW: 5120,
        viewH: 1440,
        zoom: 0.75,
      },
      {
        label: 'near toroidal wrap edge @ 75%',
        camX: WORLD_SIZE_X / 2 - 120,
        camZ: WORLD_SIZE_Z / 2 - 90,
        viewW: 3440,
        viewH: 1440,
        zoom: 0.75,
      },
    ];

    for (const c of cases) {
      const { load, keep } = computeChunkStreamWindow(c.camX, c.camZ, c.viewW, c.viewH, c.zoom);
      const halfWorldX = c.viewW / (2 * c.zoom);
      const halfWorldZ = c.viewH / (2 * c.zoom * ISO_SQUASH);

      expect(load.minCx * CHUNK_SIZE, c.label).toBeLessThanOrEqual(c.camX - halfWorldX);
      expect((load.maxCx + 1) * CHUNK_SIZE, c.label).toBeGreaterThanOrEqual(c.camX + halfWorldX);
      expect(load.minCz * CHUNK_SIZE, c.label).toBeLessThanOrEqual(c.camZ - halfWorldZ);
      expect((load.maxCz + 1) * CHUNK_SIZE, c.label).toBeGreaterThanOrEqual(c.camZ + halfWorldZ);

      expect(keep.minCx, c.label).toBeLessThanOrEqual(load.minCx);
      expect(keep.maxCx, c.label).toBeGreaterThanOrEqual(load.maxCx);
      expect(keep.minCz, c.label).toBeLessThanOrEqual(load.minCz);
      expect(keep.maxCz, c.label).toBeGreaterThanOrEqual(load.maxCz);
    }
  });

  it('expands to multiple full chunk rows and columns for ultrawide minimum zoom', () => {
    const { load, keep } = computeChunkStreamWindow(600, -470, 3440, 1440, 0.75);
    expect(load.maxCx - load.minCx + 1).toBeGreaterThanOrEqual(6);
    expect(load.maxCz - load.minCz + 1).toBeGreaterThanOrEqual(5);
    expect(
      keep.maxCx - keep.minCx > load.maxCx - load.minCx ||
        keep.maxCz - keep.minCz > load.maxCz - load.minCz,
    ).toBe(true);
  });

  it('retains the legacy 3x3 boat load ring and 2-chunk unload margin', () => {
    const noView = computeChunkCoverage(-1410, 940);
    expect(noView.load).toEqual({ minCx: -3, maxCx: -1, minCz: 0, maxCz: 2 });
    expect(noView.keep).toEqual({ minCx: -4, maxCx: 0, minCz: -1, maxCz: 3 });

    const narrowView = computeChunkCoverage(420, -310, {
      camX: 420,
      camZ: -310,
      viewW: 320,
      viewH: 240,
      zoom: 1,
    });
    expect(narrowView.load).toEqual({ minCx: -1, maxCx: 1, minCz: -2, maxCz: 0 });
    expect(narrowView.keep).toEqual({ minCx: -2, maxCx: 2, minCz: -3, maxCz: 1 });
  });

  it('unions the boat rings with wide-viewport chunks', () => {
    const coverage = computeChunkCoverage(1030, -470, {
      camX: 1030,
      camZ: -470,
      viewW: 3440,
      viewH: 1440,
      zoom: 0.75,
    });
    const viewWindow = computeChunkStreamWindow(1030, -470, 3440, 1440, 0.75);
    expect(coverage.load.minCx).toBe(Math.min(0, viewWindow.load.minCx));
    expect(coverage.load.maxCx).toBe(Math.max(2, viewWindow.load.maxCx));
    expect(coverage.load.minCz).toBe(Math.min(-2, viewWindow.load.minCz));
    expect(coverage.load.maxCz).toBe(Math.max(0, viewWindow.load.maxCz));
    expect(coverage.keep.minCx).toBeLessThanOrEqual(coverage.load.minCx);
    expect(coverage.keep.maxCx).toBeGreaterThanOrEqual(coverage.load.maxCx);
    expect(coverage.keep.minCz).toBeLessThanOrEqual(coverage.load.minCz);
    expect(coverage.keep.maxCz).toBeGreaterThanOrEqual(coverage.load.maxCz);
  });

  it('falls back safely for non-finite zoom or viewport values', () => {
    const fallback = computeChunkStreamWindow(0, 0, 1920, 1080, Number.NaN);
    const reference = computeChunkStreamWindow(0, 0, 1920, 1080, 1);
    expect(fallback).toEqual(reference);

    const empty = computeChunkStreamWindow(0, 0, 0, 0, 0.75);
    expect(empty.load.minCx).toBeLessThanOrEqual(0);
    expect(empty.load.maxCx).toBeGreaterThanOrEqual(0);
    expect(empty.load.minCz).toBeLessThanOrEqual(0);
    expect(empty.load.maxCz).toBeGreaterThanOrEqual(0);
  });
});

describe('Drift-Bottle Visual Mood & Harmonic Buoyancy Contracts', () => {
  it('selects sea-glass for daytime moods and amber glass for dusk/midnight or Lantern Cove', () => {
    expect(resolveBottleVisualVariant('Misty Dawn', 'whispering_reeds')).toBe('sea-glass');
    expect(resolveBottleVisualVariant('Jade Shallows', 'lotus_basin')).toBe('sea-glass');
    expect(resolveBottleVisualVariant('Amber Dusk', 'lotus_basin')).toBe('amber-glass');
    expect(resolveBottleVisualVariant('Midnight Pond', 'lotus_basin')).toBe('amber-glass');
    expect(resolveBottleVisualVariant('Misty Dawn', 'lantern_cove')).toBe('amber-glass');
  });

  it('provides coupled dual-frequency heave with a matching analytic derivative', () => {
    const phase = 1.37;
    const t0 = 2.2;
    const h0 = computeBottleHeave(t0, phase).heave;
    const h1 = computeBottleHeave(t0 + 0.001, phase).heave;
    const deriv = computeBottleHeave(t0, phase).bobDeriv;
    expect(Math.abs((h1 - h0) / 0.001 - deriv)).toBeLessThan(0.02);
    expect(Math.abs(h0)).toBeLessThanOrEqual(3.151);
  });
});
