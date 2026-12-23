import { describe, expect, it } from 'vitest';
import type { SimChunkGameplay, SimLanternState } from './simChunkGameplay';
import type { SimEvent } from './worldEvents';
import { type SimDragonfly, type SimFish, type SimLeaf, type SimPad, WorldSim } from './worldSim';

function createSimChunk(key: string, lantern: Partial<SimLanternState>): SimChunkGameplay {
  const chunk = {
    key,
    lantern: {
      id: `lan:${key}`,
      x: 0,
      z: 0,
      r: 26,
      lit: false,
      glowBoost: 0,
      pitchIdx: 0,
      shrineAct: 'acoustic',
      stillnessT: 0,
      hasWeatherVane: false,
      ...lantern,
    },
  };
  return chunk as unknown as SimChunkGameplay;
}

function createDragonfly(overrides: Partial<SimDragonfly> = {}): SimDragonfly {
  return {
    x: 120,
    z: 80,
    h: 18,
    vx: 0,
    vz: 0,
    angle: -0.4,
    homeX: 120,
    homeZ: 80,
    targetX: 120,
    targetZ: 80,
    padIndex: -1,
    landingPadIndex: -1,
    orbitFreq: 0.35,
    phase: 1.2,
    wingPhase: 0.4,
    state: 'hover',
    stateTimer: 1.5,
    perchCooldown: 0,
    ...overrides,
  };
}

function createFish(overrides: Partial<SimFish> = {}): SimFish {
  return {
    x: 40,
    z: -30,
    vx: 18,
    vz: -8,
    homeX: 40,
    homeZ: -30,
    size: 9.5,
    phase: 0.8,
    breaching: false,
    breachT: 0,
    breachDur: 0.92,
    arcH: 30,
    nextJumpTimer: 2.5,
    ...overrides,
  };
}

function createLeaf(): SimLeaf {
  return { x: 60, z: 50, vx: 3.2, vz: -0.8, rot: 0.3, rotSpeed: 0.12 };
}

function createPads(): SimPad[] {
  return [
    {
      x: 130,
      z: 70,
      ox: 0,
      oz: 0,
      hasLotus: true,
      frog: null,
    },
    {
      x: -210,
      z: 140,
      ox: 4,
      oz: -3,
      hasLotus: false,
      frog: { present: false, leaping: false },
    },
    {
      x: 310,
      z: -180,
      ox: -2,
      oz: 2,
      hasLotus: true,
      frog: { present: true, leaping: false },
    },
    {
      x: 200,
      z: 260,
      ox: 0,
      oz: 0,
      hasLotus: false,
      frog: null,
    },
  ];
}

interface ReplaySnapshot {
  finalTimeSec: number;
  activeCount: number;
  totalLoaded: number;
  totalUnloaded: number;
  litOrder: string[];
  activeKeys: string[];
  wildlifeTrace: number;
  dragonflyPositions: number[];
  fishPositions: number[];
  leafPositions: number[];
  perchCount: number;
  breachCount: number;
  splashCount: number;
}

function runReplay(frames: number, seed: string): ReplaySnapshot {
  const sim = new WorldSim(seed);
  sim.timers.schedule(1.5, '0,0', 'lantern-a');
  sim.timers.schedule(4.2, '1,0', 'lantern-b');
  sim.timers.schedule(7.8, '2,1', 'lantern-c');

  const pads = createPads();
  const dragonflies = [
    createDragonfly(),
    createDragonfly({ x: 210, z: 250, padIndex: 0, state: 'perched_pad', stateTimer: 2.4 }),
    createDragonfly({ x: -80, z: -120, homeX: -80, homeZ: -120, stateTimer: 0.8 }),
  ];
  const fish = [
    createFish(),
    createFish({ x: -60, z: 90, homeX: -60, homeZ: 90, nextJumpTimer: 0.4 }),
    createFish({ x: 140, z: 20, homeX: 140, homeZ: 20, nextJumpTimer: 1.2 }),
  ];
  const leaf = createLeaf();

  let totalLoaded = 0;
  let totalUnloaded = 0;
  const litOrder: string[] = [];
  let wildlifeTrace = 0;
  let perchCount = 0;
  let breachCount = 0;
  let splashCount = 0;
  const dt = 1 / 60;

  for (let i = 0; i < frames; i++) {
    const t = i * dt;
    const boatX = Math.sin(t * 0.4) * 1400 + t * 220;
    const boatZ = Math.cos(t * 0.3) * 900;
    const boatVx = Math.cos(t * 0.4) * 0.4 * 1400 + 220;
    const boatVz = -Math.sin(t * 0.3) * 0.3 * 900;
    const boatSpeed = Math.hypot(boatVx, boatVz);

    const step = sim.stepStreaming(dt, boatX, boatZ, {
      camX: boatX,
      camZ: boatZ,
      viewW: 1280,
      viewH: 720,
      zoom: 1.0,
    });
    totalLoaded += step.loaded.length;
    totalUnloaded += step.unloaded.length;
    for (const evt of step.chimesLit) {
      litOrder.push(evt.lanternId);
    }

    let anyPerched = false;
    for (const df of dragonflies) {
      const result = sim.stepDragonfly(df, pads, {
        dt,
        nowSec: t,
        boatX,
        boatZ,
        boatSpeed,
        bowX: boatX + 30,
        bowZ: boatZ - 2,
        motorActive: false,
        anyPerched,
      });
      anyPerched = result.anyPerched;
      if (result.perchStarted) perchCount++;
    }

    for (const f of fish) {
      const events = sim.stepFish(f, {
        dt,
        nowSec: t,
        boatX,
        boatZ,
        alertMul: 1,
        fishBreachFreqMul: 1,
        waterWildlifeScale: 1,
        visible: true,
      });
      if (events.breachStarted) breachCount++;
      if (events.splash) splashCount++;
    }

    sim.stepLeaf(leaf, dt, t);

    const frameValue =
      dragonflies.reduce((sum, df) => sum + df.x + df.z * 1.37 + df.h * 0.71, 0) +
      fish.reduce((sum, f) => sum + f.x * 1.11 + f.z * 0.93 + f.phase * 0.17, 0) +
      leaf.x * 0.61 +
      leaf.z * 0.47;
    wildlifeTrace = (wildlifeTrace * 31 + Math.round(frameValue * 1000)) % 2147483647;
  }

  const round4 = (v: number): number => Number(v.toFixed(4));

  return {
    finalTimeSec: Number(sim.timeSec.toFixed(6)),
    activeCount: sim.activeChunks.size,
    totalLoaded,
    totalUnloaded,
    litOrder,
    activeKeys: Array.from(sim.activeChunks).sort(),
    wildlifeTrace,
    dragonflyPositions: dragonflies.flatMap((df) => [round4(df.x), round4(df.z), round4(df.h)]),
    fishPositions: fish.flatMap((f) => [round4(f.x), round4(f.z), round4(f.phase)]),
    leafPositions: [round4(leaf.x), round4(leaf.z), round4(leaf.rot)],
    perchCount,
    breachCount,
    splashCount,
  };
}

describe('src/sim/world/WorldSim shrine inspection (D-07 shrine click fix)', () => {
  function collectEvents(sim: WorldSim): SimEvent[] {
    const seen: SimEvent[] = [];
    sim.events.drain((event) => seen.push(event));
    return seen;
  }

  it('emits shrineInspected without lighting the shrine and enforces the 1.2s cooldown', () => {
    const sim = new WorldSim('shrine-inspect');
    sim.registerChunkGameplay(createSimChunk('0,0', { shrineAct: 'offering' }));
    const lanternId = 'lan:0,0';

    expect(sim.inspectShrine(lanternId, 'click')).toBe(true);
    const events = collectEvents(sim);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      kind: 'shrineInspected',
      lanternId,
      shrineAct: 'offering',
      reason: 'click',
    });
    const chunk = sim.chunkGameplay.get('0,0');
    expect(chunk?.lantern.lit).toBe(false);
    expect(sim.litSanctuaries.size).toBe(0);

    // Second inspection within 1.2s is suppressed
    expect(sim.inspectShrine(lanternId, 'click')).toBe(false);
    sim.timeSec += 1.2;
    expect(sim.inspectShrine(lanternId, 'click')).toBe(true);
  });

  it('ignores unknown ids and already-lit shrines', () => {
    const sim = new WorldSim('shrine-inspect-lit');
    sim.registerChunkGameplay(createSimChunk('0,0', { lit: true, shrineAct: 'stillness' }));

    expect(sim.inspectShrine('lan:missing', 'click')).toBe(false);
    expect(sim.inspectShrine('lan:0,0', 'wrong_chime')).toBe(false);
    expect(sim.events.size).toBe(0);
  });
});

describe('src/sim/world/WorldSim 600-frame deterministic replay', () => {
  it('reproduces identical chunk membership, wildlife positions, and timer drains across repeated seeded runs', () => {
    const a = runReplay(600, 'stillwater-replay-seed');
    const b = runReplay(600, 'stillwater-replay-seed');

    expect(a).toEqual(b);
    expect(a.finalTimeSec).toBeCloseTo(10, 5);
    expect(a.litOrder).toEqual(['lantern-a', 'lantern-b', 'lantern-c']);
    expect(a.activeCount).toBeGreaterThan(0);
    expect(a.totalLoaded).toBeGreaterThanOrEqual(a.activeCount);
    expect(a.wildlifeTrace).not.toBe(0);
    expect(a.dragonflyPositions.every(Number.isFinite)).toBe(true);
    expect(a.fishPositions.every(Number.isFinite)).toBe(true);
    expect(a.leafPositions.every(Number.isFinite)).toBe(true);
    expect(a.dragonflyPositions).not.toEqual(
      [120, 80, 18, 210, 250, 18, -80, -120, 18].map((v) => Number(v.toFixed(4))),
    );
  });

  it('diverges when seeded with a different deterministic stream', () => {
    const a = runReplay(600, 'stillwater-replay-seed-a');
    const b = runReplay(600, 'stillwater-replay-seed-b');

    expect(a.litOrder).toEqual(b.litOrder);
    expect(a.activeKeys).toEqual(b.activeKeys);
    expect(a.wildlifeTrace).not.toBe(b.wildlifeTrace);
  });

  it('reproduces identical wish lantern trajectories and event order for the same seed', () => {
    const run = (seed: string) => {
      const sim = new WorldSim(seed);
      sim.wishLanterns.spawn(40, 40, () => sim.rng.next());
      sim.wishLanterns.spawn(52, 46, () => sim.rng.next());
      const dt = 1 / 60;
      for (let frame = 0; frame < 240; frame++) {
        const t = frame * dt;
        const boatX = 40 + Math.cos(t * 0.7) * 35;
        const boatZ = 40 + Math.sin(t * 0.7) * 35;
        sim.stepWishLanterns({
          dt,
          nowSec: t,
          boatX,
          boatZ,
          boatVx: -Math.sin(t * 0.7) * 35 * 0.7,
          boatVz: Math.cos(t * 0.7) * 35 * 0.7,
          boatFacing: 1,
          weather: 'breeze',
          wake: [],
          wakeStride: 1,
          solids: [],
        });
      }
      const events: string[] = [];
      sim.events.drain((event) => events.push(event.kind));
      return {
        lanterns: sim.wishLanterns.lanterns.map((wl) => ({
          id: wl.id,
          x: Number(wl.x.toFixed(6)),
          z: Number(wl.z.toFixed(6)),
          age: Number(wl.age.toFixed(6)),
          hullTouched: wl.hullTouched,
          orbit: wl.orbitTarget ? { x: wl.orbitTarget.x, z: wl.orbitTarget.z } : null,
        })),
        events,
      };
    };

    const a = run('stillwater-wish-determinism');
    const b = run('stillwater-wish-determinism');
    expect(a).toEqual(b);
    expect(a.lanterns).toHaveLength(2);
  });
});
