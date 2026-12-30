import { describe, expect, it, vi } from 'vitest';

vi.mock('pixi-filters/glow', () => ({
  GlowFilter: class MockGlowFilter {
    public distance: number;
    public outerStrength: number;
    public color: number;
    constructor(opts?: { distance?: number; outerStrength?: number; color?: number }) {
      this.distance = opts?.distance ?? 10;
      this.outerStrength = opts?.outerStrength ?? 0;
      this.color = opts?.color ?? 0xffffff;
    }
  },
}));

import {
  WORLD_CHUNKS_X,
  WORLD_CHUNKS_Z,
  WORLD_MAX_CHUNK_X,
  WORLD_MAX_CHUNK_Z,
  WORLD_MIN_CHUNK_X,
  WORLD_MIN_CHUNK_Z,
  WORLD_SIZE_X,
  WORLD_SIZE_Z,
  getBiomeAt,
  getBiomeShrineAct,
  getChunkSignaturePropWorldPos,
  hasFixedWeatherVane,
  hasOutpostPier,
  hasPierSundial,
} from '@/content/biomes';
import { CHUNK_SIZE, ISO_SQUASH, THEMES } from '@/content/palettes';
import { NullStaticColliders } from '@/sim/physics/staticColliders';
import {
  BOATHOUSE_LAYOUT,
  FINALE_PLINTH_OFFSETS,
  RUINED_BOARDWALK_OFFSETS,
  SIGNATURE_PROP_PHYSICS,
  computeChunkCoverage,
  computeChunkStreamWindow,
  resolveChunkTopology,
} from '@/sim/world/chunkTopology';
import { evaluateShrineIslandRelation } from '@/sim/world/spatialRules';
import type { SimEvent } from '@/sim/world/worldEvents';
import { Graphics } from 'pixi.js';
import type { WorldFrameInput } from './frameInput';
import { computeBottleHeave, drawPerchedHeron, resolveBottleVisualVariant } from './proceduralArt';
import { WorldView } from './worldView';

function createFrameInput(
  nowSec: number,
  boatX: number,
  boatZ: number,
  options: WorldFrameInput['options'],
  palette = THEMES.dawn,
  lanternGlowMul = 1,
): WorldFrameInput {
  return {
    time: { dt: 0.016, nowSec },
    boat: { x: boatX, z: boatZ, vx: 0, vz: 0, facing: 1 },
    camera: { x: boatX, z: boatZ, width: 1280, height: 720, zoom: 1 },
    environment: {
      hoverWorld: null,
      wake: [],
      palette,
      lanternGlowMul,
      fishVisibilityMul: 1,
      fishBreachFreqMul: 1,
      motorActive: false,
    },
    options,
  };
}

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
    const eastEdge = resolveChunkTopology(12, 0);
    const westEdge = resolveChunkTopology(-12, 0);

    expect(eastEdge.canonKey).toBe('-12,0');
    expect(westEdge.canonKey).toBe('-12,0');
    expect(eastEdge.biome.id).toBe(westEdge.biome.id);
    expect(eastEdge.lanternId).toBe(westEdge.lanternId);
    expect(eastEdge.pitchIdx).toBe(westEdge.pitchIdx);
    expect(eastEdge.hasPier).toBe(westEdge.hasPier);

    expect(eastEdge.lanternPos.x - WORLD_SIZE_X).toBeCloseTo(westEdge.lanternPos.x, 4);
    expect(eastEdge.lanternPos.z).toBeCloseTo(westEdge.lanternPos.z, 4);

    // Opposite vertical seam (-7 -> 5) wraps identically too on the 24x12 torus
    const northEdge = resolveChunkTopology(-1, -7);
    const southEdge = resolveChunkTopology(-1, 5);
    expect(northEdge.canonKey).toBe('-1,5');
    expect(southEdge.canonKey).toBe('-1,5');
    expect(northEdge.biome.id).toBe(southEdge.biome.id);
    expect(northEdge.lanternPos.z + WORLD_SIZE_Z).toBeCloseTo(southEdge.lanternPos.z, 4);
  });

  it('deterministically places signature props matching getChunkSignaturePropWorldPos and sun cairn clusters', () => {
    const originSig = getChunkSignaturePropWorldPos(0, 0);
    expect(originSig).toEqual({ x: 195, z: 165 });

    const eastSig = getChunkSignaturePropWorldPos(12, 0);
    const westSig = getChunkSignaturePropWorldPos(-12, 0);
    expect(eastSig.x - WORLD_SIZE_X).toBeCloseTo(westSig.x, 4);
    expect(eastSig.z).toBeCloseTo(westSig.z, 4);

    const world = new WorldView();
    const cluster = world.getSunCairnClusterPos(0, 0);
    expect(Math.hypot(cluster.x - originSig.x, cluster.z - originSig.z)).toBeCloseTo(210, 3);
  });

  it('computes Water awakening ratio and earned Shrine acts cleanly', () => {
    const world = new WorldView();
    // Run-1 starts with 0 lit Shrines; lantern_cove threshold is 4
    expect(world.getWaterAwakeningRatio('lantern_cove')).toBe(0);
    expect(world.getWaterAwakeningRatio('whispering_reeds')).toBe(0);

    world.hydrateSavedState(['lan:0,0'], ['0,0'], false);
    expect(world.getWaterAwakeningRatio('lantern_cove')).toBeCloseTo(0.25, 4);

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

describe('WorldView Simulation-Clock Chime Echoes', () => {
  it('fires due chime-echo lanterns from advanceSimClock, not render time', () => {
    let acousticChunk: { cx: number; cz: number } | null = null;
    for (let cz = WORLD_MIN_CHUNK_Z; cz <= WORLD_MAX_CHUNK_Z && !acousticChunk; cz++) {
      for (let cx = WORLD_MIN_CHUNK_X; cx <= WORLD_MAX_CHUNK_X; cx++) {
        if (getBiomeShrineAct(getBiomeAt(cx, cz).id) === 'acoustic') {
          acousticChunk = { cx, cz };
          break;
        }
      }
    }
    expect(acousticChunk).not.toBeNull();
    if (!acousticChunk) return;

    const world = new WorldView();
    const wx = (acousticChunk.cx + 0.5) * CHUNK_SIZE;
    const wz = (acousticChunk.cz + 0.5) * CHUNK_SIZE;
    world.ensureChunks(wx, wz, new NullStaticColliders(), () => {});
    const chunk = world.chunks.get(`${acousticChunk.cx},${acousticChunk.cz}`);
    expect(chunk?.lantern.shrineAct).toBe('acoustic');
    if (!chunk) return;

    world.advanceSimClock(10);
    world.triggerChimeWave(chunk.lantern.x, chunk.lantern.z);

    // Rendering far in the future must not drain simulation timers ahead of the fixed step.
    world.updateAndRender(
      createFrameInput(30.0, chunk.lantern.x, chunk.lantern.z, {
        weather: 'mist',
        timeOfDay: 'dawn',
      }),
      {},
    );
    expect(chunk.lantern.lit).toBe(false);
    const renderEvents: SimEvent[] = [];
    world.sim.events.drain((event) => renderEvents.push(event));
    expect(renderEvents.some((event) => event.kind === 'lanternLit')).toBe(false);

    world.advanceSimClock(10.1);
    expect(chunk.lantern.lit).toBe(false);

    world.advanceSimClock(10.2);
    expect(chunk.lantern.lit).toBe(true);
    const events: SimEvent[] = [];
    world.sim.events.drain((event) => events.push(event));
    const lanternEvents = events.filter((event) => event.kind === 'lanternLit');
    expect(lanternEvents).toHaveLength(1);
    expect(lanternEvents[0]).toMatchObject({ kind: 'lanternLit', lanternId: chunk.lantern.id });
  });
});

describe('Shrine click-to-light bypass fix (onboarding guidance spec)', () => {
  function findChunkWithAct(act: string): { cx: number; cz: number } | null {
    for (let cz = WORLD_MIN_CHUNK_Z; cz <= WORLD_MAX_CHUNK_Z; cz++) {
      for (let cx = WORLD_MIN_CHUNK_X; cx <= WORLD_MAX_CHUNK_X; cx++) {
        if (getBiomeShrineAct(getBiomeAt(cx, cz).id) === act) return { cx, cz };
      }
    }
    return null;
  }

  it('clicking an unlit shrine never lights it and emits shrineInspected instead', () => {
    const world = new WorldView();
    world.ensureChunks(0, 0, new NullStaticColliders(), () => {});
    const chunk = world.chunks.get('0,0');
    expect(chunk).toBeDefined();
    if (!chunk) return;

    const hit = world.tryInteractAt(chunk.lantern.x, chunk.lantern.z, 0, 0);
    expect(hit).toBe(true);
    expect(chunk.lantern.lit).toBe(false);

    const events: SimEvent[] = [];
    world.sim.events.drain((event) => events.push(event));
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      kind: 'shrineInspected',
      lanternId: chunk.lantern.id,
      reason: 'click',
    });

    // Rapid re-click inside the 1.2s cooldown is suppressed
    expect(world.tryInteractAt(chunk.lantern.x, chunk.lantern.z, 0, 0)).toBe(true);
    const suppressed: SimEvent[] = [];
    world.sim.events.drain((event) => suppressed.push(event));
    expect(suppressed).toHaveLength(0);
  });

  it('clicking an already-lit shrine emits no events', () => {
    const world = new WorldView();
    world.ensureChunks(0, 0, new NullStaticColliders(), () => {});
    world.hydrateSavedState(['lan:0,0'], ['0,0'], false);
    world.advanceSimClock(1);
    const chunk = world.chunks.get('0,0');
    expect(chunk?.lantern.lit).toBe(true);
    if (!chunk) return;

    expect(world.tryInteractAt(chunk.lantern.x, chunk.lantern.z, 0, 0)).toBe(true);
    const events: SimEvent[] = [];
    world.sim.events.drain((event) => events.push(event));
    expect(events.some((e) => e.kind === 'shrineInspected' || e.kind === 'lanternLit')).toBe(false);
  });

  it('chime waves near unlit offering or stillness shrines emit wrong_chime inspection cues', () => {
    for (const act of ['offering', 'stillness'] as const) {
      const loc = findChunkWithAct(act);
      expect(loc).not.toBeNull();
      if (!loc) continue;

      const world = new WorldView();
      const wx = (loc.cx + 0.5) * CHUNK_SIZE;
      const wz = (loc.cz + 0.5) * CHUNK_SIZE;
      world.ensureChunks(wx, wz, new NullStaticColliders(), () => {});
      const chunk = world.chunks.get(`${loc.cx},${loc.cz}`);
      expect(chunk?.lantern.shrineAct).toBe(act);
      if (!chunk) continue;

      world.triggerChimeWave(chunk.lantern.x, chunk.lantern.z);
      expect(chunk.lantern.lit).toBe(false);

      const events: SimEvent[] = [];
      world.sim.events.drain((event) => events.push(event));
      const inspected = events.filter((event) => event.kind === 'shrineInspected');
      expect(inspected).toHaveLength(1);
      expect(inspected[0]).toMatchObject({
        kind: 'shrineInspected',
        lanternId: chunk.lantern.id,
        reason: 'wrong_chime',
      });
    }
  });
});

describe('World Overhaul: Firefly Anchors, Curated Scarcity & Reactive Horizon', () => {
  const noopCallbacks = {};

  it('returns up to 48 nearby world-space firefly anchors within 900u including lit shrines, reeds, banks, and willows', () => {
    const world = new WorldView();
    world.ensureChunks(0, 0, new NullStaticColliders(), () => {});

    const unlitAnchors = world.getFireflyAnchors(0, 0);
    expect(unlitAnchors.length).toBeGreaterThan(0);
    expect(unlitAnchors.length).toBeLessThanOrEqual(48);
    expect(unlitAnchors.every((a) => Math.hypot(a.x, a.z) <= 900)).toBe(true);
    expect(unlitAnchors.some((a) => a.kind === 'shrine')).toBe(false);
    expect(unlitAnchors.some((a) => a.kind === 'reed' || a.kind === 'bank')).toBe(true);

    // Lighting origin shrine adds a high-priority 'shrine' anchor
    world.hydrateSavedState(['lan:0,0'], ['0,0'], false);
    const litAnchors = world.getFireflyAnchors(0, 0);
    expect(litAnchors.length).toBeLessThanOrEqual(48);
    expect(litAnchors.some((a) => a.kind === 'shrine')).toBe(true);

    // Find a willow_drift chunk and verify willow anchors are surfaced
    let willowChunk: { cx: number; cz: number } | null = null;
    for (let cz = WORLD_MIN_CHUNK_Z; cz <= WORLD_MAX_CHUNK_Z && !willowChunk; cz++) {
      for (let cx = WORLD_MIN_CHUNK_X; cx <= WORLD_MAX_CHUNK_X; cx++) {
        if (getBiomeAt(cx, cz).id === 'willow_drift') {
          willowChunk = { cx, cz };
          break;
        }
      }
    }
    expect(willowChunk).not.toBeNull();
    if (willowChunk) {
      const wx = (willowChunk.cx + 0.5) * CHUNK_SIZE;
      const wz = (willowChunk.cz + 0.5) * CHUNK_SIZE;
      world.ensureChunks(wx, wz, new NullStaticColliders(), () => {});
      const willowAnchors = world.getFireflyAnchors(wx, wz);
      expect(willowAnchors.every((a) => Math.hypot(a.x - wx, a.z - wz) <= 900)).toBe(true);
      expect(willowAnchors.some((a) => a.kind === 'willow')).toBe(true);
    }
  });

  it('enforces curated scarcity for Stone Sundials (6 piers) and Shrine Weather-Vanes (3 landmark shrines)', () => {
    let sundialChunk: { cx: number; cz: number } | null = null;
    let plainPierChunk: { cx: number; cz: number } | null = null;
    let vaneChunk: { cx: number; cz: number } | null = null;

    for (let cz = WORLD_MIN_CHUNK_Z; cz <= WORLD_MAX_CHUNK_Z; cz++) {
      for (let cx = WORLD_MIN_CHUNK_X; cx <= WORLD_MAX_CHUNK_X; cx++) {
        if (hasOutpostPier(cx, cz)) {
          if (hasPierSundial(cx, cz) && !sundialChunk) sundialChunk = { cx, cz };
          if (!hasPierSundial(cx, cz) && !plainPierChunk) plainPierChunk = { cx, cz };
        }
        if (hasFixedWeatherVane(cx, cz) && !vaneChunk) vaneChunk = { cx, cz };
      }
    }

    expect(sundialChunk).not.toBeNull();
    expect(plainPierChunk).not.toBeNull();
    expect(vaneChunk).not.toBeNull();

    // 1. Outpost Pier WITH sundial exposes sundial instrument; pier WITHOUT sundial does not
    if (sundialChunk && plainPierChunk) {
      const world = new WorldView();
      const sx = (sundialChunk.cx + 0.5) * CHUNK_SIZE;
      const sz = (sundialChunk.cz + 0.5) * CHUNK_SIZE;
      world.ensureChunks(sx, sz, new NullStaticColliders(), () => {});
      const ch = world.chunks.get(`${sundialChunk.cx},${sundialChunk.cz}`);
      expect(ch?.pier?.hasSundial).toBe(true);
      expect(ch?.pier?.sundialGfx).toBeDefined();
      if (ch?.pier) {
        const inst = world.getNearbyWorldInstrument(ch.pier.x, ch.pier.z);
        expect(inst?.kind).toBe('sundial');
      }

      const px = (plainPierChunk.cx + 0.5) * CHUNK_SIZE;
      const pz = (plainPierChunk.cz + 0.5) * CHUNK_SIZE;
      world.ensureChunks(px, pz, new NullStaticColliders(), () => {});
      const plainCh = world.chunks.get(`${plainPierChunk.cx},${plainPierChunk.cz}`);
      if (plainCh?.pier) {
        expect(plainCh.pier.hasSundial).toBe(false);
        expect(plainCh.pier.sundialGfx).toBeUndefined();
        const inst = world.getNearbyWorldInstrument(plainCh.pier.x, plainCh.pier.z);
        expect(inst?.kind).not.toBe('sundial');
      }
    }

    // 2. Landmark Shrine Weather-Vane is gated by hasFixedWeatherVane && (showWeatherVanes || isWaterAwakened)
    if (vaneChunk) {
      const world = new WorldView();
      const vx = (vaneChunk.cx + 0.5) * CHUNK_SIZE;
      const vz = (vaneChunk.cz + 0.5) * CHUNK_SIZE;
      world.ensureChunks(vx, vz, new NullStaticColliders(), () => {});
      const vch = world.chunks.get(`${vaneChunk.cx},${vaneChunk.cz}`);
      expect(vch?.lantern.hasWeatherVane).toBe(true);
      expect(vch?.lantern.weatherVaneGfx).toBeDefined();
      if (vch) {
        // Hidden while Water is unawakened and showWeatherVanes is false
        world.updateAndRender(
          createFrameInput(
            1.0,
            vch.lantern.x,
            vch.lantern.z,
            { weather: 'breeze', timeOfDay: 'jade', showWeatherVanes: false },
            THEMES.jade,
          ),
          noopCallbacks,
        );
        expect(vch.lantern.weatherVaneGfx?.visible).toBe(false);
        expect(world.getNearbyWorldInstrument(vch.lantern.x + 28, vch.lantern.z - 6)).toBeNull();

        // Visible once showWeatherVanes is unlocked (or Water is awakened)
        world.updateAndRender(
          createFrameInput(
            2.0,
            vch.lantern.x,
            vch.lantern.z,
            { weather: 'breeze', timeOfDay: 'jade', showWeatherVanes: true },
            THEMES.jade,
          ),
          noopCallbacks,
        );
        expect(vch.lantern.weatherVaneGfx?.visible).toBe(true);
        const inst = world.getNearbyWorldInstrument(vch.lantern.x + 28, vch.lantern.z - 6);
        expect(inst?.kind).toBe('weather_vane');
      }

      // Non-vane Shrine (0, 0) never shows a weather vane even when awakened & showWeatherVanes: true
      world.ensureChunks(0, 0, new NullStaticColliders(), () => {});
      const originCh = world.chunks.get('0,0');
      expect(originCh?.lantern.hasWeatherVane).toBe(false);
      expect(originCh?.lantern.weatherVaneGfx).toBeUndefined();
      if (originCh) {
        world.updateAndRender(
          createFrameInput(3.0, originCh.lantern.x, originCh.lantern.z, {
            weather: 'breeze',
            timeOfDay: 'dawn',
            showWeatherVanes: true,
            awakenedWaters: ['lantern_cove'],
          }),
          noopCallbacks,
        );
        expect(
          world.getNearbyWorldInstrument(originCh.lantern.x + 28, originCh.lantern.z - 6),
        ).toBeNull();
      }
    }
  });

  it('pulses the unlit opening shrine light pool even at distance', () => {
    const world = new WorldView();
    world.ensureChunks(0, 0, new NullStaticColliders(), () => {});
    world.spawnWishLantern(40, 40);

    // Opening shrine (0, 0) while unlit keeps its warm invitation lightPool visible even at distance
    const originCh = world.chunks.get('0,0');
    expect(originCh).toBeDefined();
    if (originCh) {
      expect(originCh.lantern.lit).toBe(false);
      world.updateAndRender(
        createFrameInput(
          1.5,
          0,
          0,
          { weather: 'mist', timeOfDay: 'dawn', awakeningRatio: 0 },
          THEMES.dawn,
          0.72,
        ),
        noopCallbacks,
      );
      expect(originCh.lantern.lightPool.visible).toBe(true);
      expect(originCh.lantern.lightPool.alpha).toBeGreaterThan(0.15);
    }
  });

  it('calms opening shrine visuals and renders offering basin & stillness calm ring signifiers', () => {
    const findChunkWithAct = (act: string): { cx: number; cz: number } | null => {
      for (let cz = WORLD_MIN_CHUNK_Z; cz <= WORLD_MAX_CHUNK_Z; cz++) {
        for (let cx = WORLD_MIN_CHUNK_X; cx <= WORLD_MAX_CHUNK_X; cx++) {
          if (getBiomeShrineAct(getBiomeAt(cx, cz).id) === act) return { cx, cz };
        }
      }
      return null;
    };

    // 1. Opening shrine (0, 0) unlit never mixes pale-teal acoustic ring (0xaad8d8)
    const world = new WorldView();
    world.ensureChunks(0, 0, new NullStaticColliders(), () => {});
    const originCh = world.chunks.get('0,0');
    expect(originCh).toBeDefined();
    if (originCh) {
      const strokeColors: number[] = [];
      const origStroke = originCh.lantern.gfx.stroke.bind(originCh.lantern.gfx);
      vi.spyOn(originCh.lantern.gfx, 'stroke').mockImplementation((style) => {
        if (
          style &&
          typeof style === 'object' &&
          'color' in style &&
          typeof style.color === 'number'
        ) {
          strokeColors.push(style.color);
        }
        return origStroke(style);
      });
      world.updateAndRender(
        createFrameInput(1.0, 0, 0, { weather: 'mist', timeOfDay: 'dusk' }, THEMES.dusk),
        noopCallbacks,
      );
      expect(strokeColors).not.toContain(0xaad8d8);
      expect(strokeColors).toContain(0xd9b87a);
      vi.restoreAllMocks();
    }

    // 2. Offering shrine unlit draws stone basin strictly on gfx (not GlowFilter bulbGfx)
    const offeringLoc = findChunkWithAct('offering');
    expect(offeringLoc).not.toBeNull();
    if (offeringLoc) {
      const wx = (offeringLoc.cx + 0.5) * CHUNK_SIZE;
      const wz = (offeringLoc.cz + 0.5) * CHUNK_SIZE;
      world.ensureChunks(wx, wz, new NullStaticColliders(), () => {});
      const offCh = world.chunks.get(`${offeringLoc.cx},${offeringLoc.cz}`);
      expect(offCh?.lantern.shrineAct).toBe('offering');
      if (offCh) {
        const basinEllipses: number[] = [];
        const origEllipse = offCh.lantern.gfx.ellipse.bind(offCh.lantern.gfx);
        vi.spyOn(offCh.lantern.gfx, 'ellipse').mockImplementation((x, y, rx, ry) => {
          if (Math.abs(x - 19.5) < 0.01) basinEllipses.push(rx);
          return origEllipse(x, y, rx, ry);
        });
        world.updateAndRender(
          createFrameInput(
            1.0,
            offCh.lantern.x,
            offCh.lantern.z,
            {
              weather: 'mist',
              timeOfDay: 'dusk',
            },
            THEMES.dusk,
          ),
          noopCallbacks,
        );
        expect(basinEllipses.length).toBeGreaterThanOrEqual(5);
        vi.restoreAllMocks();
      }
    }

    // 3. Stillness shrine unlit draws 3 calm concentric mirror rings that brighten as speed drops below 30
    const stillLoc = findChunkWithAct('stillness');
    expect(stillLoc).not.toBeNull();
    if (stillLoc) {
      const wx = (stillLoc.cx + 0.5) * CHUNK_SIZE;
      const wz = (stillLoc.cz + 0.5) * CHUNK_SIZE;
      world.ensureChunks(wx, wz, new NullStaticColliders(), () => {});
      const stillCh = world.chunks.get(`${stillLoc.cx},${stillLoc.cz}`);
      expect(stillCh?.lantern.shrineAct).toBe('stillness');
      if (stillCh) {
        const measureRingAlphas = (boatSpeed: number): number[] => {
          const alphas: number[] = [];
          const origStroke = stillCh.lantern.gfx.stroke.bind(stillCh.lantern.gfx);
          const spy = vi.spyOn(stillCh.lantern.gfx, 'stroke').mockImplementation((style) => {
            if (
              style &&
              typeof style === 'object' &&
              'color' in style &&
              (style.color === 0xd9ece8 || style.color === 0xc0dad6) &&
              typeof style.alpha === 'number'
            ) {
              alphas.push(style.alpha);
            }
            return origStroke(style);
          });
          const frame = createFrameInput(
            1.0,
            stillCh.lantern.x,
            stillCh.lantern.z,
            { weather: 'mist', timeOfDay: 'dusk' },
            THEMES.dusk,
          );
          frame.boat.vx = boatSpeed;
          world.updateAndRender(frame, noopCallbacks);
          spy.mockRestore();
          return alphas;
        };

        const fastAlphas = measureRingAlphas(45);
        const calmAlphas = measureRingAlphas(0);
        expect(fastAlphas).toHaveLength(3);
        expect(calmAlphas).toHaveLength(3);
        expect(calmAlphas[1]).toBeGreaterThan(fastAlphas[1]);
      }
    }
  });
});

describe('Negative-Z Lily Pad Surface Sorting', () => {
  it('keeps pad containers above surfaceGfx at the northern pond boundary', () => {
    const world = new WorldView();
    const wx = 0;
    const wz = WORLD_MIN_CHUNK_Z * CHUNK_SIZE + CHUNK_SIZE * 0.5;
    world.ensureChunks(wx, wz, new NullStaticColliders(), () => {});
    world.updateAndRender(createFrameInput(0.016, wx, wz, {}), {});

    expect(world.padLayer.parent).toBe(world.surfaceLayer);
    expect(world.padLayer.sortableChildren).toBe(true);
    for (const ch of world.chunks.values()) {
      for (const pad of ch.pads) {
        expect(pad.container.zIndex).toBe(Math.round(pad.z + pad.oz));
        if (ch.canonicalCz === WORLD_MIN_CHUNK_Z) {
          expect(pad.container.zIndex).toBeLessThan(0);
        }
      }
    }

    world.dispose(new NullStaticColliders());
  });
});

describe('Torus Wrap Pier Render Coordinates', () => {
  it('keeps an eastern-seam outpost pier in render-space coordinates', () => {
    let seam: { wrappedCx: number; x: number } | undefined;
    for (let cz = WORLD_MIN_CHUNK_Z; cz <= WORLD_MAX_CHUNK_Z && seam === undefined; cz++) {
      for (let cx = WORLD_MIN_CHUNK_X; cx <= WORLD_MAX_CHUNK_X; cx++) {
        if (!hasOutpostPier(cx, cz)) continue;
        const wrappedCx = cx + WORLD_SIZE_X / CHUNK_SIZE;
        const world = new WorldView();
        world.ensureChunks(
          wrappedCx * CHUNK_SIZE + CHUNK_SIZE * 0.5,
          cz * CHUNK_SIZE + CHUNK_SIZE * 0.5,
          new NullStaticColliders(),
          () => {},
        );
        const seamChunk = world.chunks.get(`${wrappedCx},${cz}`);
        if (seamChunk?.pier?.kind === 'outpost') {
          expect(seamChunk.canonicalCx).toBe(cx);
          expect(seamChunk.canonicalCz).toBe(cz);
          seam = { wrappedCx, x: seamChunk.pier.x };
        }
        world.dispose(new NullStaticColliders());
        if (seam) break;
      }
    }

    expect(seam).toBeDefined();
    if (!seam) return;
    expect(seam.x).toBeGreaterThanOrEqual(seam.wrappedCx * CHUNK_SIZE);
    expect(seam.x).toBeLessThan((seam.wrappedCx + 1) * CHUNK_SIZE);
  });
});

describe('128-Chunk Torus Spatial Placement & Render Layer Invariants', () => {
  it('guarantees zero shrine-island rim conflicts, zero pads/fish on land, and strict layer separation across all 128 chunks', () => {
    const world = new WorldView();
    const colliders = new NullStaticColliders();
    try {
      for (let cz = WORLD_MIN_CHUNK_Z; cz <= WORLD_MAX_CHUNK_Z; cz++) {
        for (let cx = WORLD_MIN_CHUNK_X; cx <= WORLD_MAX_CHUNK_X; cx++) {
          const wx = cx * CHUNK_SIZE + CHUNK_SIZE * 0.5;
          const wz = cz * CHUNK_SIZE + CHUNK_SIZE * 0.5;
          world.ensureChunks(wx, wz, colliders, () => {});
          const ch = world.chunks.get(`${cx},${cz}`);
          expect(ch).toBeDefined();
          if (!ch) continue;

          // 1. Shrines live in entityLayer, islands live in terrainLayer, pads live in padLayer
          expect(ch.lantern.container.parent).toBe(world.entityLayer);
          for (const isl of ch.islands) {
            expect(isl.container.parent).toBe(world.terrainLayer);
            const rel = evaluateShrineIslandRelation(ch.lantern.x, ch.lantern.z, ch.lantern.r, isl);
            expect(rel).not.toBe('rim_conflict');
            if (rel === 'mounted') {
              expect(ch.lantern.mountedOnIsland).toBe(true);
            }
          }

          // 2. Lily pads & lotuses never spawn on islands or water-anchored shrines
          for (const pad of ch.pads) {
            expect(pad.container.parent).toBe(world.padLayer);
            expect(pad.container.zIndex).toBe(Math.round(pad.z + pad.oz));
            for (const isl of ch.islands) {
              const dx = pad.x - isl.x;
              const dz = pad.z - isl.z;
              const norm =
                (dx * dx) / ((isl.rx + pad.r) * (isl.rx + pad.r)) +
                (dz * dz) / ((isl.rz + pad.r) * (isl.rz + pad.r));
              expect(norm).toBeGreaterThanOrEqual(1);
            }
          }

          // 3. Pond fish never spawn inside islands
          for (const f of ch.fish) {
            for (const isl of ch.islands) {
              const dx = f.x - isl.x;
              const dz = f.z - isl.z;
              const norm = (dx * dx) / (isl.rx * isl.rx) + (dz * dz) / (isl.rz * isl.rz);
              expect(norm).toBeGreaterThanOrEqual(1);
            }
          }
        }
      }
    } finally {
      world.dispose(colliders);
    }
  });

  it('offsets origin boathouse pier, slip, and colliders when streamed at wrapped torus coords', () => {
    const world = new WorldView();
    const colliders = new NullStaticColliders();
    try {
      const wrappedCx = WORLD_CHUNKS_X;
      const wrappedCz = WORLD_CHUNKS_Z;
      const ox = wrappedCx * CHUNK_SIZE;
      const oz = wrappedCz * CHUNK_SIZE;
      world.ensureChunks(ox + CHUNK_SIZE * 0.5, oz + CHUNK_SIZE * 0.5, colliders, () => {});
      const ch = world.chunks.get(`${wrappedCx},${wrappedCz}`);
      expect(ch?.pier?.kind).toBe('boathouse');
      if (!ch?.pier) return;

      expect(ch.pier.x).toBe(BOATHOUSE_LAYOUT.pierX + ox);
      expect(ch.pier.z).toBe(BOATHOUSE_LAYOUT.pierZ + oz);
      expect(ch.pier.slipX).toBe(BOATHOUSE_LAYOUT.slipX + ox);
      expect(ch.pier.slipZ).toBe(BOATHOUSE_LAYOUT.slipZ + oz);
      expect(ch.pier.colliders).toHaveLength(BOATHOUSE_LAYOUT.colliders.length);
      ch.pier.colliders.forEach((col, i) => {
        expect(col.x).toBe(BOATHOUSE_LAYOUT.colliders[i].x + ox);
        expect(col.z).toBe(BOATHOUSE_LAYOUT.colliders[i].z + oz);
      });
    } finally {
      world.dispose(colliders);
    }
  });

  it('keeps perched heron crown-stripe arc detached from prior path points', () => {
    const g = new Graphics();
    drawPerchedHeron(g, 9, -7, 1.0, 0, 'idle', THEMES.dawn);
    const arcStrokes = g.context.instructions.filter(
      (inst): inst is Extract<(typeof g.context.instructions)[number], { action: 'stroke' }> =>
        inst.action === 'stroke' &&
        inst.data.path.instructions.some((p: { action: string }) => p.action === 'arc'),
    );
    expect(arcStrokes).toHaveLength(1);
    const subActions = arcStrokes[0].data.path.instructions.map(
      (p: { action: string }) => p.action,
    );
    expect(subActions).toEqual(['arc']);
  });

  it('creates solid colliders for all 3 origin finale plinths and all 3 ruined boardwalk spans', () => {
    const world = new WorldView();
    const colliders = new NullStaticColliders();
    try {
      // Origin (0,0) has 3 hexagonal shrine_plinth colliders and no phantom center collider
      world.ensureChunks(0, 0, colliders, () => {});
      const originProp = world.chunks.get('0,0')?.signatureProp;
      expect(originProp?.type).toBe('shrine_plinth');
      if (!originProp) return;
      expect(originProp.colliders).toHaveLength(3);
      for (let i = 0; i < 3; i++) {
        const [dx, dz] = FINALE_PLINTH_OFFSETS[i];
        expect(originProp.colliders[i].x).toBe(originProp.x + dx);
        expect(originProp.colliders[i].z).toBe(originProp.z + dz);
      }

      // Find any quiet_marsh chunk and verify all 3 ruined_boardwalk spans are solid
      let marshCx = 0;
      let marshCz = 0;
      let found = false;
      for (let cz = WORLD_MIN_CHUNK_Z; cz <= WORLD_MAX_CHUNK_Z && !found; cz++) {
        for (let cx = WORLD_MIN_CHUNK_X; cx <= WORLD_MAX_CHUNK_X && !found; cx++) {
          if (getBiomeAt(cx, cz).id === 'quiet_marsh') {
            marshCx = cx;
            marshCz = cz;
            found = true;
          }
        }
      }
      expect(found).toBe(true);
      world.ensureChunks(
        marshCx * CHUNK_SIZE + CHUNK_SIZE * 0.5,
        marshCz * CHUNK_SIZE + CHUNK_SIZE * 0.5,
        colliders,
        () => {},
      );
      const marshProp = world.chunks.get(`${marshCx},${marshCz}`)?.signatureProp;
      expect(marshProp?.type).toBe('ruined_boardwalk');
      if (!marshProp) return;
      expect(marshProp.colliders).toHaveLength(3);
      for (let i = 0; i < 3; i++) {
        const [dx, dz] = RUINED_BOARDWALK_OFFSETS[i];
        expect(marshProp.colliders[i].x).toBe(marshProp.x + dx);
        expect(marshProp.colliders[i].z).toBe(marshProp.z + dz);
      }
    } finally {
      world.dispose(colliders);
    }
  });
});
