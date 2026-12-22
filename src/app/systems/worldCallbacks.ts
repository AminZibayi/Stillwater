import { getBiomeAtWorld, getChunkPierWorldPos } from '@/content/biomes';
import { DRIFT_BOTTLE_CATALOG } from '@/content/cosmetics';
import { rgbToHex } from '@/content/palettes';
import { m } from '@/platform/i18n';
import { addUnique } from '@/platform/persistence';
import type { WorldCallbacks } from '@/render/world/worldTypes';
import type { GameContext } from './gameContext';
import type { MissionSystem } from './missionSystem';

/** Wires world entity events to missions, HUD, audio, VFX and persisted progress. */
export function createWorldCallbacks(ctx: GameContext, mission: MissionSystem): WorldCallbacks {
  const persistNow = (): boolean => ctx.persistenceCoordinator.persistNow();
  const schedulePersist = (): void => ctx.persistenceCoordinator.schedulePersist();

  return {
    onLanternLit: (lan) => {
      const { vfx, audio, hud, save, world, missionController, palette } = ctx;
      vfx.spawnChimePulse(lan.x, lan.z, rgbToHex(palette.lanternGlow));
      audio.playChime(lan.x, lan.z, lan.pitchIdx);
      hud.updateSanctuaries(world.litSanctuaries.size);
      addUnique(save.litSanctuaries, lan.id);
      if ((lan.id === 'lan:0,0' || save.litSanctuaries.length === 1) && !save.tools.wishLanterns) {
        const boathousePos = getChunkPierWorldPos(0, 0);
        vfx.spawnAwakeningThread(lan.x, lan.z, boathousePos.x, boathousePos.z);
      }
      const lanBiome = getBiomeAtWorld(lan.x, lan.z).id;
      if (world.getWaterAwakeningRatio(lanBiome) >= 1 && addUnique(save.awakenedWaters, lanBiome)) {
        audio.playChordSwell(lan.x, lan.z);
        const nextDark = world.getNearestDarkenedWaterCenter(lan.x, lan.z, save.awakenedWaters);
        if (nextDark) {
          vfx.spawnAwakeningThread(lan.x, lan.z, nextDark.x, nextDark.z);
        }
        if (save.awakenedWaters.length >= 2) {
          mission.unlockTool('fixedWeatherVanes', m.unlock_weather_vane());
        }
      }
      mission.handleMissionResult(
        missionController.onSanctuaryLit(save, lan.id, lanBiome),
        lan.x,
        lan.z,
      );
      persistNow();
    },
    onApproachedFirstShrine: () => {
      mission.unlockTool('waterBell', m.unlock_water_bell());
    },
    onReedPostBrushed: (postIdx, wx, wz) => {
      ctx.audio.playChime(wx, wz, postIdx * 2 + 1);
      mission.handleMissionResult(
        ctx.missionController.onReedPostBrushed(ctx.save, postIdx),
        wx,
        wz,
      );
    },
    onBuoyToll: (wx, wz, beatIdx) => {
      ctx.audio.playChime(wx, wz, (beatIdx % 4) + 2);
    },
    onHeronCall: (wx, wz) => {
      ctx.audio.playChordSwell(wx, wz);
    },
    onFinalePlinthLit: (idx, px, pz) => {
      ctx.audio.playChime(px, pz, idx * 2 + 3);
      ctx.missionController.onFinalePlinthLit(idx);
    },
    onFrogLeap: (wx, wz) => {
      ctx.vfx.spawnBladeSplash(wx, wz, 0, -1, 4, 0.72);
      ctx.audio.playSplash(wx, wz);
      ctx.journal.frogsLeaped++;
      ctx.hud.updateJournal(ctx.journal);
      schedulePersist();
    },
    onFrogCroak: (wx, wz) => {
      ctx.vfx.spawnRipple(wx, wz, 22, 0.9, 1.1, 0.55);
      ctx.audio.playFrogCroak(wx, wz);
    },
    onFishBreach: (wx, wz) => {
      ctx.vfx.spawnRipple(wx, wz, 34, 1.3, 1.35, 0.72);
      ctx.audio.playSplash(wx, wz);
      ctx.journal.fishBreached++;
      ctx.hud.updateJournal(ctx.journal);
      if (ctx.weather === 'rain') {
        ctx.save.stats.rainFishBreached++;
      }
      schedulePersist();
    },
    onFishSplash: (wx, wz) => {
      ctx.vfx.spawnBladeSplash(wx, wz, 0, -1, 5, 0.85);
      ctx.audio.playSplash(wx, wz);
    },
    onReedRustle: (wx, wz) => {
      ctx.audio.playReedRustle(wx, wz);
    },
    onDragonflyPerch: () => {
      ctx.journal.dragonfliesPerched++;
      ctx.hud.updateJournal(ctx.journal);
      schedulePersist();
    },
    onWishLanternReclaim: (lx, lz) => {
      if (ctx.boat.startLanternReclaim(lx, lz)) {
        ctx.vfx.spawnRipple(lx, lz, 32, 1.1, 1.2, 0.65, rgbToHex(ctx.palette.lanternGlow));
      }
    },
    onBottleTroughRipple: (wx, wz) => {
      ctx.vfx.spawnSoftWaterRing(wx, wz, {
        startRadius: 10,
        endRadius: 32,
        duration: 2.2,
        maxAlpha: 0.28,
      });
    },
    onBottleCollected: (bottleId, wx, wz) => {
      const { save, world, missionController, vfx, audio, hud, palette, boatRenderer } = ctx;
      world.setHoveredBottle(null);
      ctx.app.canvas.style.cursor = 'default';
      const col = missionController.collectBottle(save, bottleId);
      vfx.spawnRipple(wx, wz, 48, 1.6, 1.4, 0.78, rgbToHex(palette.lanternGlow));
      audio.playChime(wx, wz, 6);
      if (col.added) {
        const entry = DRIFT_BOTTLE_CATALOG.find((b) => b.id === bottleId);
        if (entry) {
          hud.openBottleLetterModal(entry.id, entry.biomeId, ctx.targetTime);
        }
      }
      if (ctx.bottlePickup?.id === bottleId) {
        ctx.bottlePickup = null;
        boatRenderer.setPickupPose({ active: false, side: 'starboard', progress: 0 });
      }
      hud.syncSaveView(save);
      persistNow();
    },
  };
}
