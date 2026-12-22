import { describe, expect, it, vi } from 'vitest';
import {
  createInputSlice,
  createPersistenceSlice,
  createRenderSlice,
  createServicesSlice,
  createSimSlice,
  createUiSlice,
} from './slices';

describe('src/app/systems/slices', () => {
  it('shifts InputSlice click/hover targets and tracks rowing state', () => {
    const input = createInputSlice({ inputState: {} as never });
    input.setClickTarget({ x: 100, z: -50 });
    input.setHoverWorld({ x: 20, z: 30 });
    input.shiftOrigin(-500, 250);

    expect(input.clickTarget).toEqual({ x: -400, z: 200 });
    expect(input.hoverWorld).toEqual({ x: -480, z: 280 });
    expect(input.playerHasRowed).toBe(false);
    input.markRowed();
    expect(input.playerHasRowed).toBe(true);
  });

  it('advances SimSlice clock and updates bump/moored state', () => {
    const sim = createSimSlice({
      physicsWorld: {} as never,
      colliders: {} as never,
      world: {} as never,
      boat: {} as never,
      boatPose: {} as never,
      firstShrine: { x: 10, z: 20 },
      bottlePlacementMap: new Map(),
      activeBiomeId: 'lantern_cove',
    });

    expect(sim.advanceClock(0.25)).toBeCloseTo(0.25);
    expect(sim.advanceClock(0.5)).toBeCloseTo(0.75);
    expect(sim.simElapsed).toBeCloseTo(0.75);

    sim.setBumpCooldown(1.2);
    sim.setMoored(true);
    expect(sim.bumpCooldown).toBeCloseTo(1.2);
    expect(sim.moored).toBe(true);
    expect(sim.wasMoored).toBe(true);
    sim.setMoored(false);
    expect(sim.moored).toBe(false);
    expect(sim.wasMoored).toBe(false);
  });

  it('tracks RenderSlice elapsed time and forwards theme, cursor, and origin shifts', () => {
    const shiftOrigin = vi.fn();
    const app = { canvas: { style: { cursor: '' } } };
    const initialTheme = { id: 'dawn' } as never;
    const nextTheme = { id: 'dusk' } as never;
    const render = createRenderSlice({
      app: app as never,
      worldRoot: {} as never,
      waterBackdrop: {} as never,
      skyBackdrop: {} as never,
      skyHeightPx: 720,
      atmosphere: {} as never,
      waterFilter: {} as never,
      skyFilter: {} as never,
      vfx: { shiftOrigin } as never,
      boatRenderer: {} as never,
      palette: {} as never,
      targetTheme: initialTheme,
      currentTheme: initialTheme,
      worldCallbacks: {} as never,
    });

    expect(render.advanceElapsed(0.25)).toBeCloseTo(0.25);
    expect(render.advanceElapsed(0.5)).toBeCloseTo(0.75);
    expect(render.renderElapsed).toBeCloseTo(0.75);
    render.setTargetTheme(nextTheme);
    expect(render.targetTheme).toBe(nextTheme);
    render.setCursor('grab');
    expect(app.canvas.style.cursor).toBe('grab');
    render.shiftOrigin(3, -4);
    expect(shiftOrigin).toHaveBeenCalledWith(3, -4);
  });

  it('increments UiSlice journal counters and pushes updates to HUD', () => {
    const updateJournal = vi.fn();
    const journal = { frogsLeaped: 0, fishBreached: 0, dragonfliesPerched: 0, wishLanterns: 0 };
    const ui = createUiSlice({
      hud: { updateJournal } as never,
      journal,
      splashActive: true,
    });

    ui.setSplashActive(false);
    expect(ui.splashActive).toBe(false);
    ui.incrementJournal('frogsLeaped');
    expect(journal.frogsLeaped).toBe(1);
    expect(updateJournal).toHaveBeenCalledWith(journal);
  });

  it('delegates PersistenceSlice persistNow and schedulePersist to coordinator', () => {
    const coordinator = {
      persistNow: vi.fn(() => true),
      schedulePersist: vi.fn(),
    };
    const persistence = createPersistenceSlice({
      save: {} as never,
      coordinator: coordinator as never,
    });

    expect(persistence.persistNow()).toBe(true);
    persistence.schedulePersist();
    expect(coordinator.persistNow).toHaveBeenCalledTimes(1);
    expect(coordinator.schedulePersist).toHaveBeenCalledTimes(1);
  });

  it('advances ServicesSlice diurnal clock and resets clock on pace change', () => {
    const services = createServicesSlice({
      audio: {} as never,
      missionController: {} as never,
      scenarioDirector: {} as never,
      targetTime: 'dusk',
      weather: 'still',
      dayCycleEnabled: true,
      diurnalPace: 'swift',
      dayCycleClock: 0,
    });

    expect(services.tickDayCycle(10)).toBeNull();
    expect(services.dayCycleClock).toBe(10);
    services.setDiurnalPace('standard');
    expect(services.dayCycleClock).toBe(0);
    services.setDayCycleEnabled(false);
    expect(services.tickDayCycle(10_000)).toBeNull();
  });
});
