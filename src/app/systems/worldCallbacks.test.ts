import { describe, expect, it, vi } from 'vitest';
import { createDefaultSave } from '@/platform/persistence';
import type { MissionSystem } from './missionSystem';
import type { PersistenceSlice, RenderSlice, ServicesSlice, SimSlice, UiSlice } from './slices';
import { handleSimEvent } from './worldCallbacks';

describe('src/app/systems/worldCallbacks autoDrift unlock', () => {
  it('unlocks autoDrift via mission.unlockTool when the first shrine is lit', () => {
    const save = createDefaultSave();
    expect(save.tools.autoDrift).toBe(false);

    const unlockTool = vi.fn((key: keyof typeof save.tools) => {
      save.tools[key] = true;
    });
    const mission = {
      unlockTool,
      handleMissionResult: vi.fn(),
    } as unknown as MissionSystem;
    const services = {
      audio: { playChime: vi.fn(), playChordSwell: vi.fn() },
      missionController: { onSanctuaryLit: vi.fn(() => ({})) },
    } as unknown as ServicesSlice;
    const sim = {
      world: {
        litSanctuaries: new Set(['lan:0,0']),
        getWaterAwakeningRatio: vi.fn(() => 0.25),
      },
    } as unknown as SimSlice;
    const render = {
      vfx: { spawnChimePulse: vi.fn() },
      palette: { lanternGlow: [255, 210, 120] },
    } as unknown as RenderSlice;
    const ui = {
      hud: {
        updateSanctuaries: vi.fn(),
        markJournalTabUnlocked: vi.fn(),
        openJournalReveal: vi.fn(),
      },
    } as unknown as UiSlice;
    const persistence = {
      save,
      persistNow: vi.fn(() => true),
      schedulePersist: vi.fn(),
    } as unknown as PersistenceSlice;

    handleSimEvent(services, sim, render, ui, persistence, mission, {
      kind: 'lanternLit',
      lanternId: 'lan:0,0',
      x: 340,
      z: -210,
      pitchIdx: 0,
    });

    expect(unlockTool).toHaveBeenCalledTimes(1);
    expect(unlockTool).toHaveBeenCalledWith('autoDrift', expect.any(String));
    expect(save.tools.autoDrift).toBe(true);

    // Lighting a second shrine must not call unlockTool again.
    sim.world.litSanctuaries.add('lan:1,0');
    handleSimEvent(services, sim, render, ui, persistence, mission, {
      kind: 'lanternLit',
      lanternId: 'lan:1,0',
      x: 1200,
      z: 300,
      pitchIdx: 1,
    });

    expect(unlockTool).toHaveBeenCalledTimes(1);
  });

  it('whispers a stillness hint when inspecting an offering shrine with Wish Lanterns locked', () => {
    const save = createDefaultSave();
    const showToolUnlockWhisper = vi.fn();
    const pulseWishLanternRefill = vi.fn();
    const mission = {
      unlockTool: vi.fn(),
      handleMissionResult: vi.fn(),
    } as unknown as MissionSystem;
    const services = {
      audio: { playShrineInspection: vi.fn() },
    } as unknown as ServicesSlice;
    const sim = {} as SimSlice;
    const render = {
      vfx: { spawnShrineInspectionCue: vi.fn() },
      palette: { lanternGlow: [255, 210, 120] },
    } as unknown as RenderSlice;
    const ui = {
      hud: { showToolUnlockWhisper, pulseWishLanternRefill },
    } as unknown as UiSlice;
    const persistence = { save } as PersistenceSlice;

    handleSimEvent(services, sim, render, ui, persistence, mission, {
      kind: 'shrineInspected',
      lanternId: 'lan:1,2',
      shrineAct: 'offering',
      x: 100,
      z: 200,
      reason: 'click',
    });

    expect(showToolUnlockWhisper).toHaveBeenCalledTimes(1);
    expect(showToolUnlockWhisper).toHaveBeenCalledWith(expect.any(String), 0);
    expect(pulseWishLanternRefill).not.toHaveBeenCalled();

    save.tools.wishLanterns = true;
    handleSimEvent(services, sim, render, ui, persistence, mission, {
      kind: 'shrineInspected',
      lanternId: 'lan:1,2',
      shrineAct: 'offering',
      x: 100,
      z: 200,
      reason: 'click',
    });

    expect(showToolUnlockWhisper).toHaveBeenCalledTimes(1);
    expect(pulseWishLanternRefill).toHaveBeenCalledTimes(1);
  });
});
