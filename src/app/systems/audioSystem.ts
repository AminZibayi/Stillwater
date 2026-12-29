import type { ServicesSlice, SimSlice, UiSlice } from './slices';

/**
 * Owns gesture-gated audio unlock and per-frame spatial audio updates
 * (listener, biome/weather mix, hull glide and motor voice).
 */
export class AudioSystem {
  constructor(
    private readonly services: ServicesSlice,
    private readonly sim: SimSlice,
    private readonly ui: UiSlice,
  ) {
    window.addEventListener('pointerdown', this.handleGlobalUnlock, {
      capture: true,
      passive: true,
    });
    window.addEventListener('touchstart', this.handleGlobalUnlock, {
      capture: true,
      passive: true,
    });
  }

  /** Resumes Tone from a real user gesture and syncs the HUD audio mute state. */
  public ensureUnlocked(): void {
    void this.services.audio.unlockOnFirstGesture().then((on) => {
      if (on) this.ui.hud.setAudioActive(true);
    });
  }

  /** Plays multi-beat 3D paper-motion foley at the boat's current listener position. */
  public playPaperMotionCue(mode: 'crumple' | 'origami', direction: 'close' | 'open'): void {
    this.services.audio.playPaperMotionCue(mode, direction, this.sim.boat.x, this.sim.boat.z);
  }

  /** Per-frame audio phase: mix settings and spatial listener/voice update. */
  public update(dt: number): void {
    const { audio, boat, world, scenarioDirector, targetTime, weather } = {
      audio: this.services.audio,
      boat: this.sim.boat,
      world: this.sim.world,
      scenarioDirector: this.services.scenarioDirector,
      targetTime: this.services.targetTime,
      weather: this.services.weather,
    };
    const biome = world.getBiomeAtBoat(boat.x, boat.z);
    const lens = scenarioDirector.getLensModifiers(targetTime, weather, biome.id);
    const waterAwakening = world.getWaterAwakeningRatio(biome.id);
    audio.setRainBaffle(lens.willowRainBaffle);
    audio.setBiomeAudio(biome.id);
    audio.setRegionAwakeningRatio(waterAwakening);
    const speed = Math.hypot(boat.vx, boat.vz);
    audio.update(dt, boat.x, boat.z, speed, weather);
    audio.updateMotor(boat.motorThrottle, boat.activeCraft === 'quiet_launch');
  }

  private readonly handleGlobalUnlock = (e: Event): void => {
    // While the splash curtain is up, taps belong to the splash; audio and
    // gameplay unlock on the actual entry gesture (onUserGesture).
    if (this.ui.splashActive) return;
    if (e.target instanceof Element && e.target.closest('#muteBtn')) return;
    this.ensureUnlocked();
  };
}
