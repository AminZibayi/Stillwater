import { THEMES } from '@/content/palettes';
import type { WorldFrameInput } from '@/render/world/frameInput';
import type { WorldCallbacks } from '@/render/world/worldTypes';
import { WorldView } from '@/render/world/worldView';
import { NullStaticColliders } from '@/sim/physics/staticColliders';
import type { SimEvent } from '@/sim/world/worldEvents';
import { WorldSim } from '@/sim/world/worldSim';
import alea from 'alea';
import { describe, expect, it, vi } from 'vitest';
import { WISH_LANTERN_ORACLE } from './fixtures/wishLanternOracle';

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

const SEED = 'stillwater-wish-lantern-oracle-v1';
const FRAME_DT = 1 / 60;

interface LanternSample {
  x: number;
  z: number;
  age: number;
  hullTouched: boolean;
}

function round(value: number): number {
  return Number(value.toFixed(3));
}

function createCallbacks(): WorldCallbacks {
  return {
    onFrogCroak: vi.fn(),
    onFishSplash: vi.fn(),
    onReedRustle: vi.fn(),
  };
}

/**
 * Pre-refactor oracle: drives the original `WorldView` lantern loop with a seeded
 * `Math.random` stream and records the exact drift/push trajectory. `WishLanternSim`
 * must reproduce these numbers (modulo the seeded spawn stream) after extraction.
 */
describe('Wish lantern characterization oracle', () => {
  it('records seeded spawn, breeze drift, hull push, and reclaim behavior', () => {
    const random = vi.spyOn(Math, 'random').mockImplementation(alea(SEED));
    try {
      const world = new WorldView(new WorldSim(SEED));
      const callbacks = createCallbacks();
      world.ensureChunks(0, 0, new NullStaticColliders(), () => {});
      world.spawnWishLantern(40, 40);
      world.spawnWishLantern(52, 46);

      const samples: LanternSample[][] = [];
      let nowSec = 0;
      for (let frame = 0; frame <= 20 * 60; frame++) {
        if (frame % 30 === 0) {
          samples.push(
            world.sim.wishLanterns.lanterns.map((lantern) => ({
              x: round(lantern.x),
              z: round(lantern.z),
              age: round(lantern.age),
              hullTouched: lantern.hullTouched,
            })),
          );
        }

        const angle = nowSec * 0.7;
        const boatX = 40 + Math.cos(angle) * 35;
        const boatZ = 40 + Math.sin(angle) * 35;
        const boatVx = -Math.sin(angle) * 35 * 0.7;
        const boatVz = Math.cos(angle) * 35 * 0.7;
        const frameInput: WorldFrameInput = {
          time: { dt: FRAME_DT, nowSec },
          boat: { x: boatX, z: boatZ, vx: boatVx, vz: boatVz, facing: 1 },
          camera: { x: boatX, z: boatZ, width: 1280, height: 720, zoom: 1 },
          environment: {
            hoverWorld: null,
            wake: [],
            palette: THEMES.dawn,
            lanternGlowMul: 1,
            fishVisibilityMul: 1,
            fishBreachFreqMul: 1,
            motorActive: false,
          },
          options: { weather: 'breeze', timeOfDay: 'dawn' },
        };
        world.updateAndRender(frameInput, callbacks);
        nowSec += FRAME_DT;
      }

      expect(world.sim.wishLanterns.lanterns).toHaveLength(2);
      const reclaimTarget = world.sim.wishLanterns.lanterns[0];
      const boatX = reclaimTarget.x + 10;
      const boatZ = reclaimTarget.z;
      expect(
        world.tryInteractAt(reclaimTarget.x, reclaimTarget.z, boatX, boatZ, callbacks, 1),
      ).toBe(true);
      expect(world.sim.wishLanterns.lanterns).toHaveLength(1);
      const reclaimed: SimEvent[] = [];
      world.sim.events.drain((event) => {
        if (event.kind === 'wishLanternReclaimed') reclaimed.push(event);
      });
      expect(reclaimed).toEqual([
        { kind: 'wishLanternReclaimed', x: reclaimTarget.x, z: reclaimTarget.z },
      ]);

      expect(samples).toHaveLength(WISH_LANTERN_ORACLE.length);
      for (let i = 0; i < WISH_LANTERN_ORACLE.length; i++) {
        expect(samples[i], `snapshot ${i}`).toEqual(WISH_LANTERN_ORACLE[i]);
      }
    } finally {
      random.mockRestore();
    }
  }, 30_000);
});
