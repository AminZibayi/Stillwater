import { BIOME_BREEZE_Q, BIOME_SCALE_CONFIG } from '@/audio/scales';
import type { AudioGraph, AudioState, SpatialVoice } from '@/audio/types';
import type { VoicePool } from '@/audio/voicePool';
import type { BiomeId } from '@/content/biomes';
import type { TimeOfDay, WeatherMode } from '@/content/palettes';
import * as Tone from 'tone';
import { positionPanner, triggerNoiseVoice } from './shared';

export function updateWaterAmbience(
  graph: AudioGraph,
  state: AudioState,
  listenerX: number,
  listenerZ: number,
  dt: number,
  boatSpeed: number,
  weather: WeatherMode,
): void {
  const listener = Tone.getListener();
  listener.positionX.value = listenerX / 95;
  listener.positionY.value = 0.5;
  listener.positionZ.value = listenerZ / 95;

  const nowMs = performance.now();

  // Velocity-scaled bow-lap & hull glide loop (guarded against 60fps rampTo storms)
  const normSpeed = Math.min(1, boatSpeed / 120);
  state.hullGainGuard.update(graph.hullGain.gain, normSpeed * 0.11, 0.15, nowMs);
  state.hullFilterGuard.update(graph.hullFilter.frequency, 240 + normSpeed * 540, 0.15, nowMs);

  // Living undulating reed breeze modulated by weather mode
  state.breezeLfoPhase += dt * (weather === 'breeze' ? 0.42 : 0.28);
  const lfoWave = 0.5 + 0.5 * Math.sin(state.breezeLfoPhase);
  let breezeLevel = 0.018 + lfoWave * 0.022;
  let breezeFreqTarget = state.themeBreezeFreq;
  if (weather === 'breeze') {
    breezeLevel = 0.036 + lfoWave * 0.038;
    breezeFreqTarget = state.themeBreezeFreq * 1.18;
  } else if (weather === 'mist') {
    breezeLevel = 0.012 + lfoWave * 0.012;
    breezeFreqTarget = state.themeBreezeFreq * 0.58;
  }
  state.breezeGainGuard.update(graph.breezeGain.gain, breezeLevel, 0.4, nowMs);
  state.breezeFilterGuard.update(graph.breezeFilter.frequency, breezeFreqTarget, 0.85, nowMs);

  // Crossfade soft rain bed (respects willow canopy baffle via setRainBaffle)
  state.rainGainGuard.update(graph.rainGain.gain, weather === 'rain' ? 0.14 : 0, 0.6, nowMs);
}

export function shiftAudioOrigin(
  graph: AudioGraph,
  _state: AudioState,
  dx: number,
  dz: number,
): void {
  const ox = dx / 95;
  const oz = dz / 95;
  const listener = Tone.getListener();
  listener.positionX.value += ox;
  listener.positionZ.value += oz;

  const shiftPool = <T extends SpatialVoice<unknown>>(pool: VoicePool<T>) => {
    for (const v of pool) {
      v.panner.positionX.value += ox;
      v.panner.positionZ.value += oz;
    }
  };

  shiftPool(graph.catchPool);
  shiftPool(graph.dripPool);
  shiftPool(graph.chimePool);
  shiftPool(graph.swellPool);
  shiftPool(graph.frogPool);
  shiftPool(graph.splashPool);
  shiftPool(graph.plinkPool);
  shiftPool(graph.reedPool);
  shiftPool(graph.paperPool);
  graph.buoyVoice.panner.positionX.value += ox;
  graph.buoyVoice.panner.positionZ.value += oz;
  graph.heronVoice.panner.positionX.value += ox;
  graph.heronVoice.panner.positionZ.value += oz;
  graph.bumpVoice.panner.positionX.value += ox;
  graph.bumpVoice.panner.positionZ.value += oz;
}

export function setThemeMood(
  graph: AudioGraph,
  state: AudioState,
  theme: TimeOfDay,
  breezeFreq: number,
  initialized: boolean,
): void {
  state.themeMood = theme;
  state.themeBreezeFreq = breezeFreq;
  if (initialized && graph.breezeFilter) {
    graph.breezeFilter.frequency.rampTo(breezeFreq, 1.2);
  }
}

export function setRainBaffle(
  graph: AudioGraph,
  state: AudioState,
  active: boolean,
  initialized: boolean,
): void {
  if (state.rainBaffled === active) return;
  state.rainBaffled = active;
  if (initialized && graph.rainFilter) {
    graph.rainFilter.frequency.rampTo(active ? 440 : 1120, 0.55);
  }
}

export function setBiomeAudio(
  graph: AudioGraph,
  state: AudioState,
  biomeId: BiomeId,
  initialized: boolean,
): void {
  if (state.currentBiome === biomeId) return;
  state.currentBiome = biomeId;
  if (!initialized) return;
  if (graph.breezeFilter) {
    graph.breezeFilter.Q.rampTo(BIOME_BREEZE_Q[biomeId], 1.2);
  }
  if (graph.droneOsc) {
    const rootFreq = Tone.Frequency(BIOME_SCALE_CONFIG[biomeId].root).toFrequency();
    graph.droneOsc.frequency.rampTo(rootFreq, 2.2);
  }
}

export function playOarCatch(graph: AudioGraph, _state: AudioState, wx: number, wz: number): void {
  const v = graph.catchPool.next();
  positionPanner(v.panner, wx, wz);
  const now = Tone.now();
  v.filter?.frequency.setValueAtTime(320, now);
  v.filter?.frequency.rampTo(620, 0.22, now);
  triggerNoiseVoice(v.synth, '8n', now);
}

export function playOarExit(graph: AudioGraph, _state: AudioState, wx: number, wz: number): void {
  const v = graph.dripPool.next();
  positionPanner(v.panner, wx, wz);
  const now = Tone.now();
  v.synth.triggerAttackRelease(520 + Math.random() * 140, 0.07, now);
  v.synth.frequency.exponentialRampTo(940 + Math.random() * 160, 0.07, now);
}

export function playWaterTap(graph: AudioGraph, _state: AudioState, wx: number, wz: number): void {
  const v = graph.plinkPool.next();
  positionPanner(v.panner, wx, wz);
  const now = Tone.now();
  v.synth.triggerAttackRelease(640, 0.055, now, 0.55);
}

export function playSplash(graph: AudioGraph, _state: AudioState, wx: number, wz: number): void {
  const v = graph.splashPool.next();
  positionPanner(v.panner, wx, wz);
  triggerNoiseVoice(v.synth, '16n');
}

export function playRaindropPlink(
  graph: AudioGraph,
  _state: AudioState,
  wx: number,
  wz: number,
): void {
  const v = graph.plinkPool.next();
  positionPanner(v.panner, wx, wz);
  v.synth.triggerAttackRelease(1120 + Math.random() * 880, 0.05);
}
