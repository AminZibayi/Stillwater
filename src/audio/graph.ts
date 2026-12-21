import type { BiomeId } from '@/content/biomes';
import * as Tone from 'tone';
import { CHIME_TIMBRE_CONFIGS } from './chimeTimbres';
import { BIOME_BREEZE_Q, MASTER_GAIN_BOOST, getActiveScale } from './scales';
import type { AudioGraph, ChimeTimbre, ChimeVoice, SpatialVoice, VolumeChannel } from './types';
import { VoicePool } from './voicePool';

const DEFAULT_VOLUMES: Record<VolumeChannel, number> = {
  master: 1.0,
  water: 0.85,
  nature: 0.9,
  music: 0.55,
};

interface AudioGraphInit {
  activeTimbre?: ChimeTimbre;
  currentBiome?: BiomeId | null;
  rainBaffled?: boolean;
  volumes?: Record<VolumeChannel, number>;
}

function createPanner(target: Tone.ToneAudioNode): Tone.Panner3D {
  return new Tone.Panner3D({
    panningModel: 'HRTF',
    distanceModel: 'inverse',
    refDistance: 1.8,
    rolloffFactor: 1.15,
  }).connect(target);
}

export function buildAudioGraph(init: AudioGraphInit = {}): AudioGraph {
  const {
    activeTimbre = 'default_bell',
    currentBiome = null,
    rainBaffled = false,
    volumes = DEFAULT_VOLUMES,
  } = init;

  const limiter = new Tone.Limiter(-1).toDestination();
  const masterGain = new Tone.Gain(volumes.master * MASTER_GAIN_BOOST).connect(limiter);

  // Parallel dry + airy reverb wet send
  const reverb = new Tone.Reverb({ decay: 4.5, wet: 1.0 }).connect(masterGain);
  const wetGain = new Tone.Gain(0.3).connect(reverb);

  const waterBus = new Tone.Gain(volumes.water);
  waterBus.connect(masterGain);
  waterBus.connect(wetGain);

  const natureBus = new Tone.Gain(volumes.nature);
  natureBus.connect(masterGain);
  natureBus.connect(wetGain);

  const musicBus = new Tone.Gain(volumes.music);
  musicBus.connect(masterGain);
  musicBus.connect(wetGain);

  // Continuous velocity-scaled bow-lap & hull glide water loop
  const hullGain = new Tone.Gain(0).connect(waterBus);
  const hullFilter = new Tone.Filter({ type: 'bandpass', frequency: 320, Q: 0.95 }).connect(
    hullGain,
  );
  new Tone.Noise('pink').connect(hullFilter).start();

  // Whisper-quiet electric propulsion synth (Quiet Launch)
  const motorGain = new Tone.Gain(0).connect(waterBus);
  const motorFilter = new Tone.Filter({ type: 'lowpass', frequency: 140, Q: 1.0 }).connect(
    motorGain,
  );
  const motorOsc1 = new Tone.Oscillator(65, 'sine').connect(motorFilter).start();
  const motorOsc2 = new Tone.Oscillator(97.5, 'triangle').connect(motorFilter).start();

  const washGain = new Tone.Gain(0).connect(waterBus);
  const washFilter = new Tone.Filter({ type: 'bandpass', frequency: 520, Q: 0.9 }).connect(
    washGain,
  );
  new Tone.Noise('pink').connect(washFilter).start();

  // Living pond ambience: gentle filtered breeze through reeds
  const breezeGain = new Tone.Gain(0.025).connect(natureBus);
  const breezeFilter = new Tone.Filter({
    type: 'bandpass',
    frequency: 640,
    Q: currentBiome ? BIOME_BREEZE_Q[currentBiome] : 1.4,
  }).connect(breezeGain);
  new Tone.Noise('brown').connect(breezeFilter).start();

  // Soft rain bed routed cleanly through natureBus
  const rainGain = new Tone.Gain(0).connect(natureBus);
  const rainFilter = new Tone.Filter({
    type: 'bandpass',
    frequency: rainBaffled ? 440 : 1120,
    Q: 0.65,
  }).connect(rainGain);
  new Tone.Noise('pink').connect(rainFilter).start();

  // Layer 0 (Hushed): Subtle low root drone following the active Water's modal root
  const droneGain = new Tone.Gain(0.045).connect(musicBus);
  const droneFilter = new Tone.Filter({ type: 'lowpass', frequency: 185, Q: 0.8 }).connect(
    droneGain,
  );
  const droneOsc = new Tone.Oscillator(getActiveScale(currentBiome).root, 'sine')
    .connect(droneFilter)
    .start();

  // Layer 1 (Stirring): Pulse-locked sparse plucked harmonic intervals
  const pluckGain = new Tone.Gain(0).connect(musicBus);
  const pluckSynth = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: 'triangle' },
    envelope: { attack: 0.015, decay: 0.95, sustain: 0.04, release: 0.8 },
  }).connect(pluckGain);
  pluckSynth.volume.value = -16;

  // Layer 2 (Awakened): Soft harmonizing third/fifth response when player chimes
  const harmonySynth = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: 'sine' },
    envelope: { attack: 0.14, decay: 1.8, sustain: 0.18, release: 2.2 },
  }).connect(musicBus);
  harmonySynth.volume.value = -21;

  // Evolving airy ambient pad
  const padSynth = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: 'sine' },
    envelope: { attack: 3.4, decay: 1.8, sustain: 0.5, release: 5.0 },
  }).connect(musicBus);
  padSynth.volume.value = -19;

  // Pre-allocate voice pools
  const catchPool = new VoicePool<SpatialVoice<Tone.NoiseSynth>>();
  const dripPool = new VoicePool<SpatialVoice<Tone.Synth>>();
  const chimePool = new VoicePool<ChimeVoice>();
  const swellPool = new VoicePool<SpatialVoice<Tone.PolySynth>>();
  const frogPool = new VoicePool<SpatialVoice<Tone.FMSynth>>();
  const splashPool = new VoicePool<SpatialVoice<Tone.NoiseSynth>>();
  const plinkPool = new VoicePool<SpatialVoice<Tone.Synth>>();
  const reedPool = new VoicePool<SpatialVoice<Tone.NoiseSynth>>();
  const paperPool = new VoicePool<SpatialVoice<Tone.NoiseSynth>>();

  for (let i = 0; i < 3; i++) {
    const p = createPanner(waterBus);
    const f = new Tone.Filter({ type: 'bandpass', frequency: 360, Q: 1.25 }).connect(p);
    const s = new Tone.NoiseSynth({
      noise: { type: 'brown' },
      envelope: { attack: 0.03, decay: 0.28, sustain: 0.04, release: 0.16 },
    }).connect(f);
    s.volume.value = -11;
    catchPool.push({ panner: p, filter: f, synth: s });
  }

  for (let i = 0; i < 4; i++) {
    const p = createPanner(waterBus);
    const s = new Tone.Synth({
      oscillator: { type: 'sine' },
      envelope: { attack: 0.006, decay: 0.09, sustain: 0, release: 0.05 },
    }).connect(p);
    s.volume.value = -21;
    dripPool.push({ panner: p, synth: s });
  }

  const timbreCfg = CHIME_TIMBRE_CONFIGS[activeTimbre];
  for (let i = 0; i < 4; i++) {
    const p = createPanner(natureBus);
    const s = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: timbreCfg.oscillatorType },
      envelope: {
        attack: timbreCfg.attack,
        decay: timbreCfg.decay,
        sustain: timbreCfg.sustain,
        release: timbreCfg.release,
      },
    }).connect(p);
    s.volume.value = -14;
    chimePool.push({ panner: p, synth: s, notes2: [0, 0], notes3: [0, 0, 0] });
  }

  for (let i = 0; i < 2; i++) {
    const p = createPanner(musicBus);
    const s = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'sine' },
      envelope: { attack: 0.55, decay: 2.2, sustain: 0.35, release: 3.2 },
    }).connect(p);
    s.volume.value = -15;
    swellPool.push({ panner: p, synth: s });
  }

  for (let i = 0; i < 3; i++) {
    const p = createPanner(natureBus);
    const f = new Tone.Filter({ type: 'bandpass', frequency: 520, Q: 2.6 }).connect(p);
    const s = new Tone.FMSynth({
      harmonicity: 2.2,
      modulationIndex: 6.5,
      oscillator: { type: 'sawtooth' },
      envelope: { attack: 0.02, decay: 0.11, sustain: 0.04, release: 0.08 },
    }).connect(f);
    s.volume.value = -20;
    frogPool.push({ panner: p, filter: f, synth: s });
  }

  for (let i = 0; i < 4; i++) {
    const p = createPanner(natureBus);
    const f = new Tone.Filter({ type: 'bandpass', frequency: 740, Q: 1.5 }).connect(p);
    const s = new Tone.NoiseSynth({
      noise: { type: 'white' },
      envelope: { attack: 0.008, decay: 0.18, sustain: 0, release: 0.09 },
    }).connect(f);
    s.volume.value = -17;
    splashPool.push({ panner: p, filter: f, synth: s });
  }

  for (let i = 0; i < 4; i++) {
    const p = createPanner(natureBus);
    const s = new Tone.Synth({
      oscillator: { type: 'sine' },
      envelope: { attack: 0.004, decay: 0.065, sustain: 0, release: 0.04 },
    }).connect(p);
    s.volume.value = -26;
    plinkPool.push({ panner: p, synth: s });
  }

  for (let i = 0; i < 2; i++) {
    const p = createPanner(natureBus);
    const f = new Tone.Filter({ type: 'highpass', frequency: 1900 }).connect(p);
    const s = new Tone.NoiseSynth({
      noise: { type: 'pink' },
      envelope: { attack: 0.08, decay: 0.28, sustain: 0, release: 0.14 },
    }).connect(f);
    s.volume.value = -22;
    reedPool.push({ panner: p, filter: f, synth: s });
  }

  for (let i = 0; i < 2; i++) {
    const p = createPanner(waterBus);
    const f = new Tone.Filter({ type: 'highpass', frequency: 1400 }).connect(p);
    const s = new Tone.NoiseSynth({
      noise: { type: 'pink' },
      envelope: { attack: 0.008, decay: 0.12, sustain: 0, release: 0.055 },
    }).connect(f);
    s.volume.value = -24;
    paperPool.push({ panner: p, filter: f, synth: s });
  }

  const buoyPanner = createPanner(natureBus);
  const buoySynth = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: 'triangle' },
    envelope: { attack: 0.015, decay: 1.45, sustain: 0.06, release: 1.2 },
  }).connect(buoyPanner);
  buoySynth.volume.value = -13;
  const buoyVoice = { panner: buoyPanner, synth: buoySynth };

  const heronPanner = createPanner(natureBus);
  const heronFilter = new Tone.Filter({ type: 'bandpass', frequency: 920, Q: 2.2 }).connect(
    heronPanner,
  );
  const heronSynth = new Tone.FMSynth({
    harmonicity: 1.5,
    modulationIndex: 3.2,
    oscillator: { type: 'sine' },
    envelope: { attack: 0.03, decay: 0.24, sustain: 0.05, release: 0.18 },
  }).connect(heronFilter);
  heronSynth.volume.value = -18;
  const heronVoice = { panner: heronPanner, filter: heronFilter, synth: heronSynth };

  const bp = createPanner(waterBus);
  const bs = new Tone.MembraneSynth({
    pitchDecay: 0.06,
    octaves: 3,
    oscillator: { type: 'triangle' },
    envelope: { attack: 0.005, decay: 0.18, sustain: 0, release: 0.08 },
  }).connect(bp);
  bs.volume.value = -14;
  const bumpVoice = { panner: bp, synth: bs };

  return {
    masterGain,
    waterBus,
    natureBus,
    musicBus,
    hullFilter,
    hullGain,
    motorOsc1,
    motorOsc2,
    motorFilter,
    motorGain,
    washFilter,
    washGain,
    rainGain,
    rainFilter,
    breezeGain,
    breezeFilter,
    droneOsc,
    droneFilter,
    droneGain,
    pluckSynth,
    pluckGain,
    harmonySynth,
    padSynth,
    catchPool,
    dripPool,
    chimePool,
    swellPool,
    frogPool,
    splashPool,
    plinkPool,
    reedPool,
    paperPool,
    buoyVoice,
    heronVoice,
    bumpVoice,
  };
}
