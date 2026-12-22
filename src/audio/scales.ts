import type { BiomeId } from '@/content/biomes';
import * as Tone from 'tone';
import type { WaterScaleConfig } from './types';

const MASTER_BPM = 66;
export const BEAT_SEC = 60 / MASTER_BPM;
export const BAR_BEATS = 4;
export const MASTER_GAIN_BOOST = 2.2;

const SCALE_D_MAJOR_PENT: WaterScaleConfig = {
  notes: ['D4', 'E4', 'F#4', 'A4', 'B4', 'D5', 'E5', 'F#5', 'A5'],
  root: 'D2',
  chord: ['D4', 'F#4', 'A4', 'D5'],
  padVoicings: [
    ['D3', 'A3', 'E4'],
    ['D3', 'F#3', 'A3', 'E4'],
    ['B2', 'F#3', 'D4'],
    ['A2', 'E3', 'B3'],
  ],
};

const SCALE_A_MIXO_PENT: WaterScaleConfig = {
  notes: ['A3', 'B3', 'D4', 'E4', 'F#4', 'A4', 'B4', 'D5', 'E5'],
  root: 'A2',
  chord: ['A3', 'D4', 'E4', 'A4'],
  padVoicings: [
    ['A2', 'E3', 'B3'],
    ['A2', 'D3', 'E3', 'A3'],
    ['F#2', 'B2', 'E3'],
    ['E2', 'B2', 'F#3'],
  ],
};

const SCALE_G_LYDIAN_PENT: WaterScaleConfig = {
  notes: ['G3', 'A3', 'B3', 'D4', 'F#4', 'G4', 'A4', 'B4', 'D5'],
  root: 'G2',
  chord: ['G3', 'B3', 'D4', 'F#4'],
  padVoicings: [
    ['G2', 'D3', 'A3'],
    ['G2', 'B2', 'D3', 'F#3'],
    ['D3', 'A3', 'F#4'],
    ['B2', 'F#3', 'D4'],
  ],
};

const SCALE_E_MINOR_PENT: WaterScaleConfig = {
  notes: ['E3', 'G3', 'A3', 'B3', 'D4', 'E4', 'G4', 'A4', 'B4'],
  root: 'E2',
  chord: ['E3', 'G3', 'B3', 'D4'],
  padVoicings: [
    ['E2', 'B2', 'G3'],
    ['E2', 'G2', 'B2', 'D3'],
    ['A2', 'E3', 'B3'],
    ['B2', 'D3', 'A3'],
  ],
};

const SCALE_B_DORIAN: WaterScaleConfig = {
  notes: ['B3', 'D4', 'E4', 'F#4', 'A4', 'B4', 'D5', 'E5', 'F#5'],
  root: 'B2',
  chord: ['B3', 'D4', 'F#4', 'A4'],
  padVoicings: [
    ['B2', 'F#3', 'D4'],
    ['B2', 'D3', 'F#3', 'A3'],
    ['E2', 'B2', 'G3'],
    ['A2', 'E3', 'B3'],
  ],
};

export const BIOME_SCALE_CONFIG: Record<BiomeId, WaterScaleConfig> = {
  lantern_cove: SCALE_D_MAJOR_PENT,
  lotus_basin: SCALE_D_MAJOR_PENT,
  whispering_reeds: SCALE_A_MIXO_PENT,
  dragonfly_reach: SCALE_A_MIXO_PENT,
  silver_bend: SCALE_G_LYDIAN_PENT,
  mossy_shallows: SCALE_G_LYDIAN_PENT,
  willow_drift: SCALE_E_MINOR_PENT,
  cattail_hollow: SCALE_E_MINOR_PENT,
  quiet_marsh: SCALE_B_DORIAN,
  moonlit_inlet: SCALE_B_DORIAN,
};

export const BIOME_BREEZE_Q: Record<BiomeId, number> = {
  whispering_reeds: 2.0,
  lantern_cove: 1.2,
  mossy_shallows: 1.15,
  willow_drift: 1.65,
  lotus_basin: 0.95,
  silver_bend: 1.45,
  quiet_marsh: 0.9,
  dragonfly_reach: 1.8,
  moonlit_inlet: 1.55,
  cattail_hollow: 2.2,
};

export function getActiveScale(biome: BiomeId | null): WaterScaleConfig {
  return biome ? BIOME_SCALE_CONFIG[biome] : SCALE_D_MAJOR_PENT;
}

/** Snaps Tone.now() to the next 16th-note grid tick on the 66 BPM pulse, clamped <= maxDelaySec. */
export function getQuantizedTime(pulseSec: number, maxDelaySec = 0.11): number {
  const now = Tone.now();
  const gridSec = BEAT_SEC / 4;
  const phaseInGrid = pulseSec % gridSec;
  const untilNext = phaseInGrid <= 0.0001 ? 0 : gridSec - phaseInGrid;
  const delay = Math.min(Math.max(0, maxDelaySec), Math.max(0, untilNext));
  return now + delay;
}
