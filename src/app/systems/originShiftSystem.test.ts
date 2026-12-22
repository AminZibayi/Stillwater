import { WORLD_HALF_X, WORLD_HALF_Z, WORLD_SIZE_X, WORLD_SIZE_Z } from '@/content/biomes';
import { describe, expect, it, vi } from 'vitest';
import type { CameraSystem } from './cameraSystem';
import { OriginShiftSystem } from './originShiftSystem';
import { createInputSlice, createRenderSlice, createServicesSlice, createSimSlice } from './slices';

function createHarness() {
  const boat = {
    x: 0,
    z: 0,
    body: { setTranslation: vi.fn() },
    lanternChoreo: { stage: 'idle', worldX: 0, worldZ: 0 },
    shiftBottleApproach: vi.fn(),
  };
  const boatPose = { shift: vi.fn() };
  const world = { shiftForWrap: vi.fn() };
  const vfx = { shiftOrigin: vi.fn() };
  const audio = { shiftOrigin: vi.fn() };
  const camera = { shiftOrigin: vi.fn() };

  const sim = createSimSlice({
    physicsWorld: {} as never,
    colliders: {} as never,
    world: world as never,
    boat: boat as never,
    boatPose: boatPose as never,
    firstShrine: { x: 0, z: 0 },
    bottlePlacementMap: new Map(),
    activeBiomeId: 'lantern_cove',
  });
  sim.setBottlePickup({
    id: 'bottle-1',
    side: 'port',
    x: 120,
    z: 40,
    elapsed: 0.2,
    lifted: false,
    clinked: false,
    corked: false,
  });

  const input = createInputSlice({ inputState: {} as never });
  input.setClickTarget({ x: 100, z: 200 });
  input.setHoverWorld({ x: 300, z: 400 });

  const render = createRenderSlice({
    app: {} as never,
    worldRoot: {} as never,
    waterBackdrop: {} as never,
    skyBackdrop: {} as never,
    skyHeightPx: 0,
    atmosphere: {} as never,
    waterFilter: {} as never,
    skyFilter: {} as never,
    vfx: vfx as never,
    boatRenderer: {} as never,
    palette: {} as never,
    targetTheme: {} as never,
    currentTheme: {} as never,
    worldCallbacks: {},
  });

  const services = createServicesSlice({
    audio: audio as never,
    missionController: {} as never,
    scenarioDirector: {} as never,
    targetTime: 'dusk',
    weather: 'still',
    dayCycleEnabled: false,
    diurnalPace: 'standard',
    dayCycleClock: 0,
  });

  return {
    system: new OriginShiftSystem(sim, input, render, services, camera as unknown as CameraSystem),
    boat,
    boatPose,
    sim,
    input,
    render,
    services,
    vfx,
    world,
    audio,
    camera,
  };
}

describe('src/app/systems/OriginShiftSystem', () => {
  it('shifts an active bottle pickup with every other world-space target across the x seam', () => {
    const harness = createHarness();
    harness.boat.x = WORLD_HALF_X;
    harness.boat.z = 0;

    harness.system.update();

    expect(harness.boat.x).toBe(-WORLD_HALF_X);
    expect(harness.boat.body.setTranslation).toHaveBeenCalledWith({ x: -WORLD_HALF_X, y: 0 }, true);
    expect(harness.boatPose.shift).toHaveBeenCalledWith(-WORLD_SIZE_X, 0);
    expect(harness.sim.bottlePickup?.x).toBe(120 - WORLD_SIZE_X);
    expect(harness.sim.bottlePickup?.z).toBe(40);
    expect(harness.input.clickTarget).toEqual({ x: 100 - WORLD_SIZE_X, z: 200 });
    expect(harness.input.hoverWorld).toEqual({ x: 300 - WORLD_SIZE_X, z: 400 });
    expect(harness.camera.shiftOrigin).toHaveBeenCalledWith(-WORLD_SIZE_X, 0);
    expect(harness.vfx.shiftOrigin).toHaveBeenCalledWith(-WORLD_SIZE_X, 0);
    expect(harness.world.shiftForWrap).toHaveBeenCalledWith(-WORLD_SIZE_X, 0);
    expect(harness.audio.shiftOrigin).toHaveBeenCalledWith(-WORLD_SIZE_X, 0);
  });

  it('shifts an active bottle pickup across the z seam too', () => {
    const harness = createHarness();
    harness.boat.x = 0;
    harness.boat.z = WORLD_HALF_Z;

    harness.system.update();

    expect(harness.boat.z).toBe(-WORLD_HALF_Z);
    expect(harness.boatPose.shift).toHaveBeenCalledWith(0, -WORLD_SIZE_Z);
    expect(harness.sim.bottlePickup?.x).toBe(120);
    expect(harness.sim.bottlePickup?.z).toBe(40 - WORLD_SIZE_Z);
    expect(harness.camera.shiftOrigin).toHaveBeenCalledWith(0, -WORLD_SIZE_Z);
  });
});
