import * as Tone from 'tone';
import type { BiomeId, ShrineActType } from '@/content/biomes';
import type { TimeOfDay, WeatherMode } from '@/content/palettes';
import {
  applyChimeTimbre,
  playBuoyToll,
  playChime,
  playChordSwell,
  playConvergenceChord,
  playLanternRefill,
  playReedPostNote,
  playShrineInspection,
  playSpatialBeacon,
  playWaterStampShimmer,
  setRegionAwakeningRatio,
  updateAmbientMusic,
} from './cues/chimes';
import { playFrogCroak, playHeronCall } from './cues/fauna';
import {
  playBottlePickupSequence,
  playJournalTuck,
  playOrigamiBoatSequence,
  playPaperCrumpleSequence,
  playPaperFold,
  playPaperUnfold,
  playReedRustle,
  playSketchbookRustle,
  playWoodBump,
} from './cues/foley';
import { updateMotor } from './cues/motor';
import {
  playOarCatch,
  playOarExit,
  playRaindropPlink,
  playSplash,
  playWaterTap,
  setBiomeAudio,
  setRainBaffle,
  setThemeMood,
  shiftAudioOrigin,
  updateWaterAmbience,
} from './cues/water';
import { buildAudioGraph } from './graph';
import { ParamRampGuard } from './paramRampGuard';
import { BAR_BEATS, BEAT_SEC, MASTER_GAIN_BOOST } from './scales';
import { createAudioState } from './state';
import type { AudioGraph, AudioState, ChimeTimbre, VolumeChannel } from './types';

export class PondAudioEngine {
  public enabled = true;
  public userMuted = false;
  private initialized = false;
  private toggleQueue: Promise<void> = Promise.resolve();
  private graph!: AudioGraph;
  private readonly hullGainGuard = new ParamRampGuard(0.002, 50);
  private readonly hullFilterGuard = new ParamRampGuard(4, 50);
  private readonly breezeGainGuard = new ParamRampGuard(0.0015, 65);
  private readonly breezeFilterGuard = new ParamRampGuard(6, 80);
  private readonly rainGainGuard = new ParamRampGuard(0.002, 80);
  private readonly state: AudioState = createAudioState(
    this.hullGainGuard,
    this.hullFilterGuard,
    this.breezeGainGuard,
    this.breezeFilterGuard,
    this.rainGainGuard,
  );

  public getPulseBeatPhase(): number {
    return (this.state.pulseSec / BEAT_SEC) % BAR_BEATS;
  }

  public getPulseBeatIndex(): number {
    return Math.floor(this.getPulseBeatPhase()) % BAR_BEATS;
  }

  public async startByDefault(): Promise<boolean> {
    if (this.userMuted) return false;
    if (!this.initialized) {
      this.setupGraph();
      this.initialized = true;
    }
    this.enabled = true;
    this.applyMix();
    try {
      if (Tone.getContext().state !== 'running') {
        await Tone.start();
      }
    } catch {
      // Browser autoplay policy blocked audio until first user gesture.
    }
    return this.enabled;
  }

  public async unlockOnFirstGesture(): Promise<boolean> {
    if (this.userMuted) return false;
    try {
      if (!this.initialized) {
        this.setupGraph();
        this.initialized = true;
      }
      this.enabled = true;
      if (Tone.getContext().state !== 'running') {
        await Tone.start();
      }
      this.applyMix();
      return this.enabled;
    } catch {
      return false;
    }
  }

  public toggle(): Promise<boolean> {
    const result = this.toggleQueue.then(() => this.performToggle());
    this.toggleQueue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  private async performToggle(): Promise<boolean> {
    try {
      if (!this.initialized) {
        this.userMuted = false;
        this.setupGraph();
        this.initialized = true;
        this.enabled = true;
        await Tone.start();
        this.resetRampGuards();
        this.applyMix();
        return true;
      }
      const nextEnabled = !this.enabled;
      this.enabled = nextEnabled;
      this.userMuted = !nextEnabled;
      const rawCtx = Tone.getContext().rawContext;
      const canSuspendResume =
        rawCtx !== null &&
        typeof rawCtx === 'object' &&
        'suspend' in rawCtx &&
        'resume' in rawCtx &&
        typeof rawCtx.suspend === 'function' &&
        typeof rawCtx.resume === 'function';
      if (nextEnabled && Tone.getContext().state !== 'running') {
        await Tone.start();
        if (canSuspendResume && rawCtx.state === 'suspended') {
          await rawCtx.resume();
        }
      } else if (!nextEnabled && canSuspendResume && rawCtx.state === 'running') {
        await (rawCtx as unknown as { suspend: () => Promise<void> }).suspend();
      }
      if (nextEnabled) {
        this.resetRampGuards();
      }
      this.applyMix();
      return this.enabled;
    } catch {
      return this.enabled;
    }
  }

  private resetRampGuards(): void {
    this.hullGainGuard.reset();
    this.hullFilterGuard.reset();
    this.breezeGainGuard.reset();
    this.breezeFilterGuard.reset();
    this.rainGainGuard.reset();
  }

  private setupGraph(): void {
    this.graph = buildAudioGraph({
      activeTimbre: this.state.activeTimbre,
      currentBiome: this.state.currentBiome,
      rainBaffled: this.state.rainBaffled,
      volumes: this.state.volumes,
    });
  }

  public setVolume(channel: VolumeChannel, normalized: number): void {
    this.state.volumes[channel] = Math.max(0, Math.min(1, normalized));
    this.applyMix();
  }

  public getVolume(channel: VolumeChannel): number {
    return this.state.volumes[channel];
  }

  private applyMix(): void {
    if (!this.initialized) return;
    const now = Tone.now();
    this.graph.masterGain.gain.rampTo(
      this.enabled ? this.state.volumes.master * MASTER_GAIN_BOOST : 0,
      0.14,
      now,
    );
    this.graph.waterBus.gain.rampTo(this.state.volumes.water, 0.1, now);
    this.graph.natureBus.gain.rampTo(this.state.volumes.nature, 0.1, now);
    this.graph.musicBus.gain.rampTo(this.state.volumes.music, 0.1, now);
  }

  public setThemeMood(theme: TimeOfDay, breezeFreq: number): void {
    setThemeMood(this.graph, this.state, theme, breezeFreq, this.initialized);
  }

  public setChimeTimbre(timbre: ChimeTimbre): void {
    applyChimeTimbre(this.graph, this.state, timbre, this.initialized);
  }

  public setRainBaffle(active: boolean): void {
    setRainBaffle(this.graph, this.state, active, this.initialized);
  }

  public setBiomeAudio(biomeId: BiomeId): void {
    setBiomeAudio(this.graph, this.state, biomeId, this.initialized);
  }

  public setRegionAwakeningRatio(ratio: number): void {
    setRegionAwakeningRatio(this.graph, this.state, ratio, this.initialized);
  }

  public shiftOrigin(dx: number, dz: number): void {
    if (!this.initialized) return;
    shiftAudioOrigin(this.graph, this.state, dx, dz);
  }

  public update(
    dt: number,
    listenerX: number,
    listenerZ: number,
    boatSpeed: number,
    weather: WeatherMode,
  ): void {
    this.state.pulseSec += Math.max(0, dt);
    if (!this.initialized || !this.enabled) return;
    updateWaterAmbience(this.graph, this.state, listenerX, listenerZ, dt, boatSpeed, weather);
    updateAmbientMusic(this.graph, this.state, dt);
  }

  public playOarCatch(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    playOarCatch(this.graph, this.state, wx, wz);
  }

  public playOarExit(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    playOarExit(this.graph, this.state, wx, wz);
  }

  public playWaterTap(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    playWaterTap(this.graph, this.state, wx, wz);
  }

  public playBottlePickupSequence(
    wx: number,
    wz: number,
    beat: 'reach' | 'lift' | 'clink' | 'cork',
  ): void {
    if (!this.initialized || !this.enabled) return;
    playBottlePickupSequence(this.graph, this.state, wx, wz, beat);
  }

  public playPaperUnfold(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    playPaperUnfold(this.graph, this.state, wx, wz);
  }

  public playPaperFold(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    playPaperFold(this.graph, this.state, wx, wz);
  }

  public playPaperMotionCue(
    mode: 'crumple' | 'origami',
    direction: 'close' | 'open',
    wx?: number,
    wz?: number,
  ): void {
    if (!this.initialized || !this.enabled) return;
    if (mode === 'crumple') {
      playPaperCrumpleSequence(this.graph, this.state, direction, wx, wz);
    } else {
      playOrigamiBoatSequence(this.graph, this.state, direction, wx, wz);
    }
  }

  public playWoodBump(wx: number, wz: number, intensity = 0.7): void {
    if (!this.initialized || !this.enabled) return;
    playWoodBump(this.graph, this.state, wx, wz, intensity);
  }

  public playFrogCroak(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    playFrogCroak(this.graph, this.state, wx, wz);
  }

  public playReedRustle(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    playReedRustle(this.graph, this.state, wx, wz);
  }

  public playRaindropPlink(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    playRaindropPlink(this.graph, this.state, wx, wz);
  }

  public playChime(wx: number, wz: number, pitchIdx?: number): void {
    if (!this.initialized || !this.enabled) return;
    playChime(this.graph, this.state, wx, wz, pitchIdx);
  }

  public playShrineInspection(wx: number, wz: number, shrineAct: ShrineActType): void {
    if (!this.initialized || !this.enabled) return;
    playShrineInspection(this.graph, this.state, wx, wz, shrineAct);
  }

  public playSpatialBeacon(wx: number, wz: number, pitchIdx?: number): void {
    if (!this.initialized || !this.enabled) return;
    playSpatialBeacon(this.graph, this.state, wx, wz, pitchIdx);
  }

  public playChordSwell(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    playChordSwell(this.graph, this.state, wx, wz);
  }

  public playWaterStampShimmer(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    playWaterStampShimmer(this.graph, this.state, wx, wz);
  }

  public playBuoyToll(wx: number, wz: number, beatIndex: number): void {
    if (!this.initialized || !this.enabled) return;
    playBuoyToll(this.graph, this.state, wx, wz, beatIndex);
  }

  public playReedPostNote(wx: number, wz: number, degreeIdx: 0 | 1 | 2): void {
    if (!this.initialized || !this.enabled) return;
    playReedPostNote(this.graph, this.state, wx, wz, degreeIdx);
  }

  public playHeronCall(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    playHeronCall(this.graph, this.state, wx, wz);
  }

  public playSketchbookRustle(wx?: number, wz?: number): void {
    if (!this.initialized || !this.enabled) return;
    playSketchbookRustle(this.graph, this.state, wx, wz);
  }

  public playLanternRefill(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    playLanternRefill(this.graph, this.state, wx, wz);
  }

  public playConvergenceChord(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    playConvergenceChord(this.graph, this.state, wx, wz);
  }

  public playJournalTuck(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    playJournalTuck(this.graph, this.state, wx, wz);
  }

  public playSplash(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    playSplash(this.graph, this.state, wx, wz);
  }

  public updateMotor(throttle: number, active: boolean): void {
    if (!this.initialized || !this.enabled) return;
    updateMotor(this.graph, this.state, throttle, active);
  }
}
