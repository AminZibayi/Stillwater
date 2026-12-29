import { getBiomeAtWorld, getBiomeCurrentAt } from '@/content/biomes';
import { type ChimeTimbre, getChimeTimbre } from '@/content/chimeTimbres';
import {
  DRIFT_BOTTLE_CATALOG,
  evaluateCosmeticUnlocks,
  evaluateQuietLaunchUnlock,
} from '@/content/cosmetics';
import { type TimeOfDay, type WeatherMode, getThemeSpec, rgbToHex } from '@/content/palettes';
import {
  getBoatSkinCopy,
  getBottleCopy,
  getChimeCopy,
  getCostumeCopy,
  getRitualTitle,
  m,
} from '@/platform/i18n';
import { saveState } from '@/platform/persistence';
import { type MissionEventResult, isFinaleBottleAvailable } from '@/sim/missions/missionController';
import { unlockJournalTab } from './journalUnlocks';
import type {
  InputSlice,
  PersistenceSlice,
  RenderSlice,
  ServicesSlice,
  SimSlice,
  UiSlice,
} from './slices';
import type { UnlockRitualSystem } from './unlockRitualSystem';
import { isSlackTideNow } from './worldQueries';
import { findLotusTriangleCornerIndex } from './worldQueries';

/**
 * Owns world progress: unlock evaluation, mission-result presentation, tool unlocks,
 * chime rituals, and shared Time-of-Day / weather transitions.
 */
export class MissionSystem {
  constructor(
    private readonly services: ServicesSlice,
    private readonly render: RenderSlice,
    private readonly sim: SimSlice,
    private readonly ui: UiSlice,
    private readonly persistence: PersistenceSlice,
    private readonly input: InputSlice,
    private readonly rituals: UnlockRitualSystem,
  ) {}

  public applyTimeOfDay(t: TimeOfDay, persist = true, opts?: { fromSundial?: boolean }): void {
    this.services.setTargetTime(t);
    this.persistence.save.currentTime = t;
    const targetTheme = getThemeSpec(t);
    this.render.setTargetTheme(targetTheme);
    this.services.audio.setThemeMood(t, targetTheme.atmosphere.breezeFreq);
    this.ui.hud.setTimeButton(t);
    // Turning the Hour at an Outpost Pier Stone Sundial releases the onboarding arc.
    // Debug setters and the natural day cycle never pass `fromSundial`.
    const released = Boolean(opts?.fromSundial) && !this.persistence.save.onboardingReleased;
    if (released) {
      this.persistence.save.onboardingReleased = true;
    }
    if (opts?.fromSundial) {
      this.services.setDayCycleEnabled(true);
      this.ui.hud.setDayCycleActive?.(true);
    }
    if (persist || released) this.persistNow();
  }

  public applyWeather(w: WeatherMode, persist = true): void {
    this.services.setWeather(w);
    this.persistence.save.currentWeather = w;
    this.ui.hud.setWeatherButton(w);
    if (persist) this.persistNow();
  }

  /** Evaluates cosmetic / Quiet Launch unlocks and refreshes the finale bottle gate. */
  public checkUnlocks(): void {
    const { save, world, audio, vfx, hud, boat } = {
      save: this.persistence.save,
      world: this.sim.world,
      audio: this.services.audio,
      vfx: this.render.vfx,
      hud: this.ui.hud,
      boat: this.sim.boat,
    };
    const { newCostumes, newSkins } = evaluateCosmeticUnlocks(save);
    const launchNewlyUnlocked = evaluateQuietLaunchUnlock(save);
    if (launchNewlyUnlocked) {
      world.setBoathouseRestored(true);
      audio.playChordSwell(boat.x, boat.z);
      vfx.spawnGoldenPetals(boat.x, boat.z);
      hud.showDiscovery(m.hud_discovery_boathouse_restored());
    }
    if (newCostumes.length > 0) {
      hud.showCosmeticPierWhisper(getCostumeCopy(newCostumes[0].id).name);
    } else if (newSkins.length > 0) {
      hud.showCosmeticPierWhisper(getBoatSkinCopy(newSkins[0].id).name);
    }
    world.setFinaleBottleUnlocked(isFinaleBottleAvailable(save));
    if (launchNewlyUnlocked || newCostumes.length > 0 || newSkins.length > 0) {
      hud.syncSaveView(save);
      saveState(save);
    }
  }

  /** Applies a mission result to HUD, audio/VFX rewards, unlock rituals and persistence. */
  public handleMissionResult(res: MissionEventResult, wx: number, wz: number): void {
    const { save, world, boat, audio, vfx, hud } = {
      save: this.persistence.save,
      world: this.sim.world,
      boat: this.sim.boat,
      audio: this.services.audio,
      vfx: this.render.vfx,
      hud: this.ui.hud,
    };
    if (res.hintKey === 'hud_torii_needs_bamboo') {
      hud.showToolUnlockWhisper(m.hud_torii_needs_bamboo());
    }

    const anyProgressed =
      res.completedRituals.length > 0 ||
      res.completedBottles.length > 0 ||
      res.unlockedChimes.length > 0 ||
      res.unlockedTools.length > 0;
    if (!anyProgressed) return;

    const ritualAnchor = {
      x: boat.x + Math.cos(boat.heading) * 108,
      z: boat.z + Math.sin(boat.heading) * 108,
    };

    if (res.completedBottles.length > 0) {
      audio.playChordSwell(wx, wz);
      vfx.spawnGoldenPetals(wx, wz);
    }

    for (const bottleId of res.completedBottles) {
      const b = DRIFT_BOTTLE_CATALOG.find((item) => item.id === bottleId);
      if (b) {
        const copy = getBottleCopy(b.id);
        hud.showToolUnlockWhisper(m.hud_discovery_stamp_earned({ name: copy.stampName }), 400);
        this.rituals.queue({
          dedupeKey: `stamp:${b.id}`,
          style: 'water-reflection',
          title: copy.title,
          subtitle: m.hud_discovery_stamp_earned_generic(),
          stampAssetPath: b.stampImage,
          worldAnchor: ritualAnchor,
          journalTab: 'stamps',
        });
      }
      if (bottleId === 'bottle_02_bells') {
        vfx.spawnConvergenceWave(boat.x, boat.z);
        audio.playConvergenceChord(boat.x, boat.z);
      }
    }

    if (res.unlockedChimes.length > 0) {
      const c: ChimeTimbre = getChimeTimbre(res.unlockedChimes[0]);
      this.rituals.queue({
        dedupeKey: `chime:${res.unlockedChimes[0]}`,
        style: 'water-reflection',
        title: c ? getChimeCopy(c.id).name : res.unlockedChimes[0],
        subtitle: m.hud_discovery_chime_unlocked({
          name: c ? getChimeCopy(c.id).name : res.unlockedChimes[0],
        }),
        stampAssetPath: null,
        worldAnchor: ritualAnchor,
        journalTab: 'wardrobe',
      });
    }

    // Pond Arts stay distinct: quiet whisper + chord swell + petals (never Water-Reflection Stamp or mote)
    let artsUnlocked = false;
    for (const ritualId of res.completedRituals) {
      audio.playChordSwell(wx, wz);
      vfx.spawnGoldenPetals(wx, wz);
      hud.showPondArtDiscovery(getRitualTitle(ritualId));
      // The first hidden Pond Art earns the arts tab, presented without spoiling the others.
      if (unlockJournalTab(save, 'arts')) {
        artsUnlocked = true;
        hud.markJournalTabUnlocked('arts');
      }
    }

    for (const toolKey of res.unlockedTools) {
      if (toolKey === 'waterBell') {
        hud.showToolUnlockWhisper(m.unlock_water_bell(), 1800);
      } else if (toolKey === 'wishLanterns') {
        hud.showToolUnlockWhisper(m.unlock_wish_lanterns(), 1600);
      } else if (toolKey === 'journalCompass') {
        hud.showToolUnlockWhisper(m.unlock_journal_compass(), 2800);
      } else if (toolKey === 'portableClock') {
        hud.showToolUnlockWhisper(m.unlock_ink_clock(), 1600);
      } else if (toolKey === 'portableWeatherGlass') {
        hud.showToolUnlockWhisper(m.unlock_weather_glass(), 1600);
      } else if (toolKey === 'fixedSundials') {
        hud.showToolUnlockWhisper(m.unlock_sundial(), 1400);
      } else if (toolKey === 'fixedWeatherVanes') {
        hud.showToolUnlockWhisper(m.unlock_weather_vane(), 1400);
      }
    }

    world.setFinaleBottleUnlocked(isFinaleBottleAvailable(save));
    this.checkUnlocks();
    hud.syncUnlockedTools(save.tools, save.carriedWishLanterns);
    hud.syncSaveView(save);
    if (artsUnlocked) {
      hud.openJournalReveal('arts', save);
    }
    this.persistNow();
  }

  /** Marks one tool unlocked, syncs HUD and writes save immediately. */
  public unlockTool(key: keyof typeof this.persistence.save.tools, message: string): void {
    const { save, hud } = { save: this.persistence.save, hud: this.ui.hud };
    if (save.tools[key]) return;
    save.tools[key] = true;
    if (key === 'wishLanterns') {
      save.carriedWishLanterns = 3;
    } else if (key === 'fixedSundials') {
      // First Stone Sundial visit enables gentle passing of hours by default.
      this.services.setDayCycleEnabled(true);
      hud.setDayCycleActive?.(true);
    }
    hud.showToolUnlockWhisper(message);
    hud.syncUnlockedTools(save.tools, save.carriedWishLanterns);
    this.persistNow();
  }

  public getLotusTriangleCornerIndex(bx: number, bz: number): 0 | 1 | 2 | undefined {
    return findLotusTriangleCornerIndex(
      bx,
      bz,
      this.sim.world.getNearbySignatureProps(bx, bz, 300),
    );
  }

  /** Rings the Water Bell at the boat and resolves chime missions + lotus/buoy responses. */
  public triggerChime(): void {
    const {
      save,
      world,
      boat,
      vfx,
      audio,
      hud,
      scenarioDirector,
      missionController,
      inputState,
      clickTarget,
      palette,
      targetTime,
      weather,
      elapsed,
      worldCallbacks,
    } = {
      save: this.persistence.save,
      world: this.sim.world,
      boat: this.sim.boat,
      vfx: this.render.vfx,
      audio: this.services.audio,
      hud: this.ui.hud,
      scenarioDirector: this.services.scenarioDirector,
      missionController: this.services.missionController,
      inputState: this.input.inputState,
      clickTarget: this.input.clickTarget,
      palette: this.render.palette,
      targetTime: this.services.targetTime,
      weather: this.services.weather,
      elapsed: this.sim.simElapsed,
      worldCallbacks: this.render.worldCallbacks,
    };
    if (!save.tools.waterBell) return;
    hud.markToolTried('waterBell');
    const activeBiome = getBiomeAtWorld(boat.x, boat.z);
    const lens = scenarioDirector.getLensModifiers(targetTime, weather, activeBiome.id);
    hud.pulseChimeButton();
    vfx.spawnChimePulse(boat.x, boat.z, rgbToHex(palette.lanternGlow));
    vfx.triggerGuidanceBellNudge(boat.x, boat.z);
    audio.playChime(boat.x, boat.z);
    if (scenarioDirector.notifyChime(targetTime, weather)) {
      this.checkUnlocks();
    }
    const echoRange = 480 * lens.chimeEchoRangeMul;
    world.triggerChimeWave(boat.x, boat.z, worldCallbacks, lens.chimeEchoRangeMul);

    const awakened = world.awakenLotusBudNear(boat.x, boat.z, 165);
    if (awakened) {
      if (awakened.newlyBloomed) {
        vfx.spawnGoldenPetals(awakened.x, awakened.z);
        this.handleMissionResult(
          missionController.onWildLotusBloomed(save, awakened.id),
          awakened.x,
          awakened.z,
        );
        this.persistNow();
      } else {
        vfx.spawnRipple(awakened.x, awakened.z, 58, 1.7, 1.35, 0.74, 0xf2c27c);
      }
    }

    const nearbyProps = world.getNearbySignatureProps(boat.x, boat.z, 260);
    const biomeCurrent = getBiomeCurrentAt(boat.x, boat.z, elapsed);
    const currentSpeed = Math.hypot(biomeCurrent.vx, biomeCurrent.vz);
    const steeringActive = inputState.getSteeringVector().mag > 0.08 || clickTarget !== null;
    const driftingWithCurrent =
      !boat.motorActive && !steeringActive && (boat.autoDrift || currentSpeed > 2);
    const chimeCornerIndex =
      activeBiome.id === 'lotus_basin'
        ? this.getLotusTriangleCornerIndex(boat.x, boat.z)
        : undefined;
    const finaleProp = nearbyProps.find((p) => p.type === 'shrine_plinth');

    const chimeRes = missionController.onChime(save, {
      boatX: boat.x,
      boatZ: boat.z,
      biomeId: activeBiome.id,
      time: targetTime,
      weather,
      driftingWithCurrent,
      pulseBeatPhase: audio.getPulseBeatPhase(),
      isSlackTide: isSlackTideNow(elapsed),
      chimeCornerIndex,
      litFinalePlinths: missionController.getLitFinalePlinthCount(),
      finaleCenter: finaleProp ? { x: finaleProp.x, z: finaleProp.z } : null,
      sanctuary: world.getNearestSanctuaryInfo(boat.x, boat.z, echoRange),
      sanctuaryRange: echoRange,
      signatureProp: nearbyProps[0] ?? null,
    });
    world.setLotusTriangleLit(missionController.getLotusTriangleLit());
    hud.setReedPostStage?.(missionController.getReedPostStage());
    this.handleMissionResult(chimeRes, boat.x, boat.z);
  }

  public releaseWishLantern(): void {
    const { save, hud, boat } = {
      save: this.persistence.save,
      hud: this.ui.hud,
      boat: this.sim.boat,
    };
    if (!save.tools.wishLanterns) return;
    if (save.carriedWishLanterns <= 0) {
      hud.showToolUnlockWhisper(m.hud_lanterns_empty());
      return;
    }
    hud.markToolTried('wishLanterns');
    boat.startLanternRelease();
  }

  private persistNow(): void {
    this.persistence.persistNow();
  }
}
