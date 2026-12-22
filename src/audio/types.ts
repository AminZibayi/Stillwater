import type { BiomeId } from '@/content/biomes';
import type { TimeOfDay } from '@/content/palettes';
import type * as Tone from 'tone';
import type { ParamRampGuard } from './paramRampGuard';
import type { VoicePool } from './voicePool';

export type ChimeTimbre = 'default_bell' | 'bamboo_chime' | 'singing_bowl' | 'warm_kalimba';
export type VolumeChannel = 'master' | 'water' | 'nature' | 'music';

export interface WaterScaleConfig {
  notes: readonly string[];
  root: string;
  chord: readonly string[];
  padVoicings: readonly (readonly string[])[];
}

export interface ChimeTimbreConfig {
  oscillatorType: 'triangle' | 'sine';
  attack: number;
  decay: number;
  sustain: number;
  release: number;
  partials: readonly number[];
  duration: number;
}

export interface SpatialVoice<T> {
  panner: Tone.Panner3D;
  synth: T;
  filter?: Tone.Filter;
}

export interface ChimeVoice extends SpatialVoice<Tone.PolySynth> {
  notes2: [number, number];
  notes3: [number, number, number];
}

export interface AudioState {
  pulseSec: number;
  lastPluckStep: number;
  regionAwakeningRatio: number;
  themeMood: TimeOfDay;
  themeBreezeFreq: number;
  activeTimbre: ChimeTimbre;
  currentBiome: BiomeId | null;
  rainBaffled: boolean;
  breezeLfoPhase: number;
  padTimer: number;
  volumes: Record<VolumeChannel, number>;
  hullGainGuard: ParamRampGuard;
  hullFilterGuard: ParamRampGuard;
  breezeGainGuard: ParamRampGuard;
  breezeFilterGuard: ParamRampGuard;
  rainGainGuard: ParamRampGuard;
}

export interface AudioGraph {
  masterGain: Tone.Gain;
  waterBus: Tone.Gain;
  natureBus: Tone.Gain;
  musicBus: Tone.Gain;
  hullFilter: Tone.Filter;
  hullGain: Tone.Gain;
  motorOsc1: Tone.Oscillator;
  motorOsc2: Tone.Oscillator;
  motorFilter: Tone.Filter;
  motorGain: Tone.Gain;
  washFilter: Tone.Filter;
  washGain: Tone.Gain;
  rainGain: Tone.Gain;
  rainFilter: Tone.Filter;
  breezeGain: Tone.Gain;
  breezeFilter: Tone.Filter;
  droneOsc: Tone.Oscillator;
  droneFilter: Tone.Filter;
  droneGain: Tone.Gain;
  pluckSynth: Tone.PolySynth;
  pluckGain: Tone.Gain;
  harmonySynth: Tone.PolySynth;
  padSynth: Tone.PolySynth;
  catchPool: VoicePool<SpatialVoice<Tone.NoiseSynth>>;
  dripPool: VoicePool<SpatialVoice<Tone.Synth>>;
  chimePool: VoicePool<ChimeVoice>;
  swellPool: VoicePool<SpatialVoice<Tone.PolySynth>>;
  frogPool: VoicePool<SpatialVoice<Tone.FMSynth>>;
  splashPool: VoicePool<SpatialVoice<Tone.NoiseSynth>>;
  plinkPool: VoicePool<SpatialVoice<Tone.Synth>>;
  reedPool: VoicePool<SpatialVoice<Tone.NoiseSynth>>;
  paperPool: VoicePool<SpatialVoice<Tone.NoiseSynth>>;
  buoyVoice: SpatialVoice<Tone.PolySynth>;
  heronVoice: SpatialVoice<Tone.FMSynth>;
  bumpVoice: SpatialVoice<Tone.MembraneSynth>;
}
