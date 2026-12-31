import type { PondAudioEngine } from '@/audio';
import { getBiomeAtWorld } from '@/content/biomes';
import { DRIFT_BOTTLE_CATALOG } from '@/content/cosmetics';
import { rgbToHex } from '@/content/palettes';
import { m } from '@/platform/i18n';
import { addUnique } from '@/platform/persistence';
import type { PondVfx } from '@/render/vfx/pondVfx';
import type { WorldCallbacks } from '@/render/world/worldTypes';
import type { SimEvent } from '@/sim/world/worldEvents';
import { unlockJournalTab } from './journalUnlocks';
import type { MissionSystem } from './missionSystem';
import type { PersistenceSlice, RenderSlice, ServicesSlice, SimSlice, UiSlice } from './slices';

/** Cosmetic-only world reactions wired directly by `WorldView` during render. */
export function createWorldCallbacks(deps: {
  vfx: PondVfx;
  audio: PondAudioEngine;
}): WorldCallbacks {
  return {
    onFrogCroak: (wx, wz) => {
      deps.vfx.spawnRipple(wx, wz, 22, 0.9, 1.1, 0.55);
      deps.audio.playFrogCroak(wx, wz);
    },
    onFishSplash: (wx, wz) => {
      deps.vfx.spawnBladeSplash(wx, wz, 0, -1, 5, 0.85);
      deps.audio.playSplash(wx, wz);
    },
    onReedRustle: (wx, wz) => {
      deps.audio.playReedRustle(wx, wz);
    },
    onBuoyToll: (wx, wz, beatIdx) => {
      deps.audio.playChime(wx, wz, (beatIdx % 4) + 2);
    },
    onHeronCall: (wx, wz) => {
      deps.audio.playChordSwell(wx, wz);
    },
    onBottleTroughRipple: (wx, wz) => {
      deps.vfx.spawnSoftWaterRing(wx, wz, {
        startRadius: 10,
        endRadius: 32,
        duration: 2.2,
        maxAlpha: 0.28,
      });
    },
    onMooringRipple: (wx, wz) => {
      deps.vfx.spawnSoftWaterRing(wx, wz, {
        startRadius: 7,
        endRadius: 24,
        duration: 1.35,
        maxAlpha: 0.34,
        width: 1.0,
      });
    },
  };
}

/**
 * Exhaustive handler for gameplay `SimEvent`s emitted by `WorldSim`. Drained once
 * per fixed step by `SimulationSystem` so missions, HUD, journal, and persistence
 * observe world state changes in deterministic order.
 *
 * This bridge legitimately spans every slice: a single world event can touch
 * simulation, render, UI, persistence and mission state at once.
 */
export function handleSimEvent(
  services: ServicesSlice,
  sim: SimSlice,
  render: RenderSlice,
  ui: UiSlice,
  persistence: PersistenceSlice,
  mission: MissionSystem,
  event: SimEvent,
): void {
  const { save, world, missionController, vfx, audio, hud, palette, boatRenderer } = {
    save: persistence.save,
    world: sim.world,
    missionController: services.missionController,
    vfx: render.vfx,
    audio: services.audio,
    hud: ui.hud,
    palette: render.palette,
    boatRenderer: render.boatRenderer,
  };
  const persistNow = (): boolean => persistence.persistNow();
  const schedulePersist = (): void => persistence.schedulePersist();

  switch (event.kind) {
    case 'lanternLit': {
      vfx.spawnChimePulse(event.x, event.z, rgbToHex(palette.lanternGlow));
      audio.playChime(event.x, event.z, event.pitchIdx);
      hud.updateSanctuaries(world.litSanctuaries.size);
      addUnique(save.litSanctuaries, event.lanternId);
      if (!save.tools.autoDrift && world.litSanctuaries.size >= 1) {
        mission.unlockTool('autoDrift', m.unlock_auto_drift());
      }
      const lanBiome = getBiomeAtWorld(event.x, event.z).id;
      let chartUnlocked = false;
      if (world.getWaterAwakeningRatio(lanBiome) >= 1 && addUnique(save.awakenedWaters, lanBiome)) {
        audio.playChordSwell(event.x, event.z);
        if (save.awakenedWaters.length >= 2) {
          mission.unlockTool('fixedWeatherVanes', m.unlock_weather_vane());
        }
        // Awakening the home cove earns the Sanctuary Chart with its fold-in ceremony.
        if (lanBiome === 'lantern_cove') {
          chartUnlocked = unlockJournalTab(save, 'chart');
        }
      }
      if (chartUnlocked) {
        hud.markJournalTabUnlocked('chart');
      }
      mission.handleMissionResult(
        missionController.onSanctuaryLit(save, event.lanternId, lanBiome),
        event.x,
        event.z,
      );
      if (chartUnlocked) {
        hud.openJournalReveal('chart', save);
      }
      persistNow();
      break;
    }
    case 'shrineInspected': {
      vfx.spawnShrineInspectionCue(
        event.shrineAct,
        event.x,
        event.z,
        rgbToHex(palette.lanternGlow),
      );
      audio.playShrineInspection(event.x, event.z, event.shrineAct);
      if (event.shrineAct === 'acoustic' && save.tools.waterBell) {
        hud.pulseChimeButton();
      }
      if (event.shrineAct === 'offering') {
        if (save.tools.wishLanterns) {
          hud.pulseWishLanternRefill();
        } else {
          hud.showToolUnlockWhisper(m.hud_offering_needs_wish_lantern(), 0);
        }
      }
      break;
    }
    case 'approachedFirstShrine': {
      mission.unlockTool('waterBell', m.unlock_water_bell());
      break;
    }
    case 'reedPostBrushed': {
      audio.playChime(event.x, event.z, event.postIdx * 2 + 1);
      mission.handleMissionResult(
        missionController.onReedPostBrushed(save, event.postIdx),
        event.x,
        event.z,
      );
      hud.setReedPostStage?.(missionController.getReedPostStage());
      break;
    }
    case 'finalePlinthLit': {
      audio.playChime(event.x, event.z, event.plinthIdx * 2 + 3);
      missionController.onFinalePlinthLit(event.plinthIdx);
      break;
    }
    case 'wishLanternReclaimed': {
      if (sim.boat.startLanternReclaim(event.x, event.z)) {
        vfx.spawnRipple(event.x, event.z, 32, 1.1, 1.2, 0.65, rgbToHex(palette.lanternGlow));
      }
      break;
    }
    case 'bottleCollected': {
      world.setHoveredBottle(null);
      render.setCursor('default');
      const col = missionController.collectBottle(save, event.bottleId);
      vfx.spawnRipple(event.x, event.z, 48, 1.6, 1.4, 0.78, rgbToHex(palette.lanternGlow));
      audio.playChime(event.x, event.z, 6);
      if (col.added) {
        // The first Drift Bottle earns the Postcards section and the nautical Compass; the
        // bottle letter itself is the arrival ceremony (no separate fold-in reveal).
        if (unlockJournalTab(save, 'postcards')) {
          save.tools.compass = true;
          hud.markJournalTabUnlocked('postcards');
        }
        const entry = DRIFT_BOTTLE_CATALOG.find((b) => b.id === event.bottleId);
        if (entry) {
          hud.openBottleLetterModal(entry.id, entry.biomeId, services.targetTime);
        }
      }
      if (sim.bottlePickup?.id === event.bottleId) {
        sim.setBottlePickup(null);
        boatRenderer.setPickupPose({ active: false, side: 'starboard', progress: 0 });
      }
      hud.syncSaveView(save);
      persistNow();
      break;
    }
    case 'frogLeaped': {
      vfx.spawnBladeSplash(event.x, event.z, 0, -1, 4, 0.72);
      audio.playSplash(event.x, event.z);
      ui.incrementJournal('frogsLeaped');
      schedulePersist();
      break;
    }
    case 'fishBreached': {
      vfx.spawnRipple(event.x, event.z, 34, 1.3, 1.35, 0.72);
      audio.playSplash(event.x, event.z);
      ui.incrementJournal('fishBreached');
      if (services.weather === 'rain') {
        save.stats.rainFishBreached++;
      }
      schedulePersist();
      break;
    }
    case 'dragonflyPerched': {
      ui.incrementJournal('dragonfliesPerched');
      schedulePersist();
      break;
    }
  }
}
