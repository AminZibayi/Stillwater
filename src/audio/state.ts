import type { ParamRampGuard } from './paramRampGuard';
import type { AudioState } from './types';

export function createAudioState(
  hullGainGuard: ParamRampGuard,
  hullFilterGuard: ParamRampGuard,
  breezeGainGuard: ParamRampGuard,
  breezeFilterGuard: ParamRampGuard,
  rainGainGuard: ParamRampGuard,
): AudioState {
  return {
    pulseSec: 0,
    lastPluckStep: -1,
    regionAwakeningRatio: 0,
    themeMood: 'midnight',
    themeBreezeFreq: 640,
    activeTimbre: 'default_bell',
    currentBiome: null,
    rainBaffled: false,
    breezeLfoPhase: 0,
    padTimer: 1.5,
    volumes: { master: 1.0, water: 0.85, nature: 0.9, music: 0.55 },
    hullGainGuard,
    hullFilterGuard,
    breezeGainGuard,
    breezeFilterGuard,
    rainGainGuard,
  };
}
