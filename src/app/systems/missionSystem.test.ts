import { describe, expect, it, vi } from 'vitest';
import { createDefaultSave } from '@/platform/persistence';
import { MissionSystem } from './missionSystem';
import type {
  InputSlice,
  PersistenceSlice,
  RenderSlice,
  ServicesSlice,
  SimSlice,
  UiSlice,
} from './slices';
import type { UnlockRitualSystem } from './unlockRitualSystem';

function makeMission() {
  const save = createDefaultSave();
  const persistNow = vi.fn(() => true);
  const setDayCycleEnabled = vi.fn();
  const setDayCycleActive = vi.fn();
  const services = {
    setTargetTime: vi.fn(),
    setDayCycleEnabled,
    audio: { setThemeMood: vi.fn() },
  } as unknown as ServicesSlice;
  const render = { setTargetTheme: vi.fn() } as unknown as RenderSlice;
  const ui = { hud: { setTimeButton: vi.fn(), setDayCycleActive } } as unknown as UiSlice;
  const persistence = {
    save,
    persistNow,
    schedulePersist: vi.fn(),
  } as unknown as PersistenceSlice;
  const mission = new MissionSystem(
    services,
    render,
    {} as SimSlice,
    ui,
    persistence,
    {} as InputSlice,
    {} as UnlockRitualSystem,
  );
  return { mission, save, persistNow, setDayCycleEnabled, setDayCycleActive };
}

describe('src/app/systems/MissionSystem onboarding release', () => {
  it('releases onboarding immediately when the Hour is turned at a Stone Sundial', () => {
    const { mission, save, persistNow, setDayCycleEnabled, setDayCycleActive } = makeMission();
    expect(save.onboardingReleased).toBe(false);

    mission.applyTimeOfDay('dawn', true, { fromSundial: true });

    expect(save.currentTime).toBe('dawn');
    expect(save.onboardingReleased).toBe(true);
    expect(setDayCycleEnabled).toHaveBeenCalledWith(true);
    expect(setDayCycleActive).toHaveBeenCalledWith(true);
    expect(persistNow).toHaveBeenCalledTimes(1);
  });

  it('persists the release even when the caller opts out of persistence', () => {
    const { mission, save, persistNow } = makeMission();

    mission.applyTimeOfDay('jade', false, { fromSundial: true });

    expect(save.onboardingReleased).toBe(true);
    expect(persistNow).toHaveBeenCalledTimes(1);
  });

  it('never releases onboarding from debug setters, the day cycle, or HUD popovers', () => {
    const { mission, save, persistNow } = makeMission();

    mission.applyTimeOfDay('dawn', true);
    mission.applyTimeOfDay('jade', true, { fromSundial: false });

    expect(save.onboardingReleased).toBe(false);
    expect(persistNow).toHaveBeenCalledTimes(2);
  });

  it('releases only once across repeated Sundial turns', () => {
    const { mission, save, persistNow } = makeMission();

    mission.applyTimeOfDay('dawn', true, { fromSundial: true });
    mission.applyTimeOfDay('jade', true, { fromSundial: true });

    expect(save.onboardingReleased).toBe(true);
    expect(persistNow).toHaveBeenCalledTimes(2);
  });
});
