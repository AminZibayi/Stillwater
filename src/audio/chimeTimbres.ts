import type { ChimeTimbre, ChimeTimbreConfig } from './types';

export const CHIME_TIMBRE_CONFIGS: Record<ChimeTimbre, ChimeTimbreConfig> = {
  default_bell: {
    oscillatorType: 'triangle',
    attack: 0.012,
    decay: 2.2,
    sustain: 0.04,
    release: 1.6,
    partials: [1, 2, 3.01],
    duration: 2.2,
  },
  bamboo_chime: {
    oscillatorType: 'sine',
    attack: 0.01,
    decay: 0.75,
    sustain: 0.03,
    release: 0.45,
    partials: [1, 2.76],
    duration: 0.75,
  },
  singing_bowl: {
    oscillatorType: 'sine',
    attack: 0.04,
    decay: 4.2,
    sustain: 0.08,
    release: 2.8,
    partials: [0.5, 1, 2.71],
    duration: 4.2,
  },
  warm_kalimba: {
    oscillatorType: 'triangle',
    attack: 0.006,
    decay: 1.1,
    sustain: 0.02,
    release: 0.55,
    partials: [1, 2, 4.02],
    duration: 1.1,
  },
};
