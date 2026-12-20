import * as Tone from 'tone';
import { ParamRampGuard } from './audio/paramRampGuard';
import type { BiomeId } from './content/biomes';
import type { TimeOfDay, WeatherMode } from './content/palettes';

export type VolumeChannel = 'master' | 'water' | 'nature' | 'music';
export type ChimeTimbre = 'default_bell' | 'bamboo_chime' | 'singing_bowl' | 'warm_kalimba';

const MASTER_BPM = 66;
const BEAT_SEC = 60 / MASTER_BPM;
const BAR_BEATS = 4;
const MASTER_GAIN_BOOST = 2.2;

interface WaterScaleConfig {
  notes: readonly string[];
  root: string;
  chord: readonly string[];
  padVoicings: readonly (readonly string[])[];
}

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

const BIOME_SCALE_CONFIG: Record<BiomeId, WaterScaleConfig> = {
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

interface ChimeTimbreConfig {
  oscillatorType: 'triangle' | 'sine';
  attack: number;
  decay: number;
  sustain: number;
  release: number;
  partials: readonly number[];
  duration: number;
}

const CHIME_TIMBRE_CONFIGS: Record<ChimeTimbre, ChimeTimbreConfig> = {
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

const BIOME_BREEZE_Q: Record<BiomeId, number> = {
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

interface SpatialVoice<T> {
  panner: Tone.Panner3D;
  synth: T;
  filter?: Tone.Filter;
}

interface ChimeVoice extends SpatialVoice<Tone.PolySynth> {
  notes2: [number, number];
  notes3: [number, number, number];
}

/**
 * Zero-GC pooled 3D HRTF organic soundscape built on Tone.js.
 * All spatial voices are pre-allocated once at startup (zero per-event create/dispose churn),
 * with multi-stage rowing foley, living pond ambience (breeze, nocturnal hum, sparse chimes),
 * parallel dry/wet reverb, and seamless first-interaction auto-unlock.
 */
export class PondAudioEngine {
  public enabled = true;
  public userMuted = false;
  private initialized = false;
  private toggleQueue: Promise<void> = Promise.resolve();

  private masterGain!: Tone.Gain;
  private waterBus!: Tone.Gain;
  private natureBus!: Tone.Gain;
  private musicBus!: Tone.Gain;

  private hullFilter!: Tone.Filter;
  private hullGain!: Tone.Gain;
  private motorOsc1!: Tone.Oscillator;
  private motorOsc2!: Tone.Oscillator;
  private motorFilter!: Tone.Filter;
  private motorGain!: Tone.Gain;
  private washFilter!: Tone.Filter;
  private washGain!: Tone.Gain;
  private rainGain!: Tone.Gain;
  private rainFilter!: Tone.Filter;
  private rainBaffled = false;
  private breezeGain!: Tone.Gain;
  private breezeFilter!: Tone.Filter;
  private breezeLfoPhase = 0;
  private readonly hullGainGuard = new ParamRampGuard(0.002, 50);
  private readonly hullFilterGuard = new ParamRampGuard(4, 50);
  private readonly breezeGainGuard = new ParamRampGuard(0.0015, 65);
  private readonly breezeFilterGuard = new ParamRampGuard(6, 80);
  private readonly rainGainGuard = new ParamRampGuard(0.002, 80);
  private themeMood: TimeOfDay = 'midnight';
  private themeBreezeFreq = 640;
  private activeTimbre: ChimeTimbre = 'default_bell';
  private currentBiome: BiomeId | null = null;

  // Shared 66 BPM pulse clock & evolving regional stems
  private pulseSec = 0;
  private lastPluckStep = -1;
  private regionAwakeningRatio = 0;
  private droneOsc!: Tone.Oscillator;
  private droneFilter!: Tone.Filter;
  private droneGain!: Tone.Gain;
  private pluckSynth!: Tone.PolySynth;
  private pluckGain!: Tone.Gain;
  private harmonySynth!: Tone.PolySynth;

  private padSynth!: Tone.PolySynth;
  private padTimer = 1.5;

  // Pre-allocated reusable spatial voice pools (zero runtime GC!)
  private catchPool: SpatialVoice<Tone.NoiseSynth>[] = [];
  private dripPool: SpatialVoice<Tone.Synth>[] = [];
  private chimePool: ChimeVoice[] = [];
  private swellPool: SpatialVoice<Tone.PolySynth>[] = [];
  private frogPool: SpatialVoice<Tone.FMSynth>[] = [];
  private splashPool: SpatialVoice<Tone.NoiseSynth>[] = [];
  private plinkPool: SpatialVoice<Tone.Synth>[] = [];
  private reedPool: SpatialVoice<Tone.NoiseSynth>[] = [];
  private paperPool: SpatialVoice<Tone.NoiseSynth>[] = [];
  private buoyVoice!: SpatialVoice<Tone.PolySynth>;
  private heronVoice!: SpatialVoice<Tone.FMSynth>;
  private bumpVoice!: SpatialVoice<Tone.MembraneSynth>;

  private catchIdx = 0;
  private dripIdx = 0;
  private chimeIdx = 0;
  private swellIdx = 0;
  private frogIdx = 0;
  private splashIdx = 0;
  private plinkIdx = 0;
  private reedIdx = 0;
  private paperIdx = 0;

  private readonly volumes: Record<VolumeChannel, number> = {
    master: 1.0,
    water: 0.85,
    nature: 0.9,
    music: 0.55,
  };

  /** Current floating beat phase within the 4/4 bar on the shared 66 BPM pulse (0..4). */
  public getPulseBeatPhase(): number {
    return (this.pulseSec / BEAT_SEC) % BAR_BEATS;
  }

  /** Current integer beat index within the 4/4 bar on the shared 66 BPM pulse (0..3). */
  public getPulseBeatIndex(): number {
    return Math.floor(this.getPulseBeatPhase()) % BAR_BEATS;
  }

  private getActiveScale(): WaterScaleConfig {
    return this.currentBiome ? BIOME_SCALE_CONFIG[this.currentBiome] : SCALE_D_MAJOR_PENT;
  }

  /** Snaps Tone.now() to the next 16th-note grid tick on the 66 BPM pulse, clamped <= maxDelaySec. */
  private getQuantizedTime(maxDelaySec = 0.11): number {
    const now = Tone.now();
    const gridSec = BEAT_SEC / 4;
    const phaseInGrid = this.pulseSec % gridSec;
    const untilNext = phaseInGrid <= 0.0001 ? 0 : gridSec - phaseInGrid;
    const delay = Math.min(Math.max(0, maxDelaySec), Math.max(0, untilNext));
    return now + delay;
  }

  /** Starts audio by default on load; falls back gracefully if browser blocks autoplay. */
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

  /** Gently unlocks audio on the player's first click/key unless explicitly muted. */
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

  private createPanner(target: Tone.ToneAudioNode): Tone.Panner3D {
    return new Tone.Panner3D({
      panningModel: 'HRTF',
      distanceModel: 'inverse',
      refDistance: 1.8,
      rolloffFactor: 1.15,
    }).connect(target);
  }

  private positionPanner(panner: Tone.Panner3D, wx: number, wz: number): void {
    panner.positionX.value = wx / 95;
    panner.positionY.value = 0;
    panner.positionZ.value = wz / 95;
  }

  private setupGraph(): void {
    const limiter = new Tone.Limiter(-1).toDestination();
    this.masterGain = new Tone.Gain(this.volumes.master * MASTER_GAIN_BOOST).connect(limiter);

    // Parallel dry + airy reverb wet send
    const reverb = new Tone.Reverb({ decay: 4.5, wet: 1.0 }).connect(this.masterGain);
    const wetGain = new Tone.Gain(0.3).connect(reverb);

    this.waterBus = new Tone.Gain(this.volumes.water);
    this.waterBus.connect(this.masterGain);
    this.waterBus.connect(wetGain);

    this.natureBus = new Tone.Gain(this.volumes.nature);
    this.natureBus.connect(this.masterGain);
    this.natureBus.connect(wetGain);

    this.musicBus = new Tone.Gain(this.volumes.music);
    this.musicBus.connect(this.masterGain);
    this.musicBus.connect(wetGain);

    // Continuous velocity-scaled bow-lap & hull glide water loop
    this.hullGain = new Tone.Gain(0).connect(this.waterBus);
    this.hullFilter = new Tone.Filter({ type: 'bandpass', frequency: 320, Q: 0.95 }).connect(
      this.hullGain,
    );
    new Tone.Noise('pink').connect(this.hullFilter).start();

    // Whisper-quiet electric propulsion synth (Quiet Launch)
    this.motorGain = new Tone.Gain(0).connect(this.waterBus);
    this.motorFilter = new Tone.Filter({ type: 'lowpass', frequency: 140, Q: 1.0 }).connect(
      this.motorGain,
    );
    this.motorOsc1 = new Tone.Oscillator(65, 'sine').connect(this.motorFilter).start();
    this.motorOsc2 = new Tone.Oscillator(97.5, 'triangle').connect(this.motorFilter).start();

    this.washGain = new Tone.Gain(0).connect(this.waterBus);
    this.washFilter = new Tone.Filter({ type: 'bandpass', frequency: 520, Q: 0.9 }).connect(
      this.washGain,
    );
    new Tone.Noise('pink').connect(this.washFilter).start();

    // Living pond ambience: gentle filtered breeze through reeds
    this.breezeGain = new Tone.Gain(0.025).connect(this.natureBus);
    this.breezeFilter = new Tone.Filter({
      type: 'bandpass',
      frequency: 640,
      Q: this.currentBiome ? BIOME_BREEZE_Q[this.currentBiome] : 1.4,
    }).connect(this.breezeGain);
    new Tone.Noise('brown').connect(this.breezeFilter).start();

    // Soft rain bed routed cleanly through natureBus
    this.rainGain = new Tone.Gain(0).connect(this.natureBus);
    this.rainFilter = new Tone.Filter({
      type: 'bandpass',
      frequency: this.rainBaffled ? 440 : 1120,
      Q: 0.65,
    }).connect(this.rainGain);
    new Tone.Noise('pink').connect(this.rainFilter).start();

    // Layer 0 (Hushed): Subtle low root drone following the active Water's modal root
    this.droneGain = new Tone.Gain(0.045).connect(this.musicBus);
    this.droneFilter = new Tone.Filter({ type: 'lowpass', frequency: 185, Q: 0.8 }).connect(
      this.droneGain,
    );
    this.droneOsc = new Tone.Oscillator(this.getActiveScale().root, 'sine')
      .connect(this.droneFilter)
      .start();

    // Layer 1 (Stirring): Pulse-locked sparse plucked harmonic intervals
    this.pluckGain = new Tone.Gain(0).connect(this.musicBus);
    this.pluckSynth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.015, decay: 0.95, sustain: 0.04, release: 0.8 },
    }).connect(this.pluckGain);
    this.pluckSynth.volume.value = -16;

    // Layer 2 (Awakened): Soft harmonizing third/fifth response when player chimes
    this.harmonySynth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'sine' },
      envelope: { attack: 0.14, decay: 1.8, sustain: 0.18, release: 2.2 },
    }).connect(this.musicBus);
    this.harmonySynth.volume.value = -21;

    // Evolving airy ambient pad
    this.padSynth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'sine' },
      envelope: { attack: 3.4, decay: 1.8, sustain: 0.5, release: 5.0 },
    }).connect(this.musicBus);
    this.padSynth.volume.value = -19;

    // Pre-allocate voice pools
    for (let i = 0; i < 3; i++) {
      const p = this.createPanner(this.waterBus);
      const f = new Tone.Filter({ type: 'bandpass', frequency: 360, Q: 1.25 }).connect(p);
      const s = new Tone.NoiseSynth({
        noise: { type: 'brown' },
        envelope: { attack: 0.03, decay: 0.28, sustain: 0.04, release: 0.16 },
      }).connect(f);
      s.volume.value = -11;
      this.catchPool.push({ panner: p, filter: f, synth: s });
    }

    for (let i = 0; i < 4; i++) {
      const p = this.createPanner(this.waterBus);
      const s = new Tone.Synth({
        oscillator: { type: 'sine' },
        envelope: { attack: 0.006, decay: 0.09, sustain: 0, release: 0.05 },
      }).connect(p);
      s.volume.value = -21;
      this.dripPool.push({ panner: p, synth: s });
    }

    const timbreCfg = CHIME_TIMBRE_CONFIGS[this.activeTimbre];
    for (let i = 0; i < 4; i++) {
      const p = this.createPanner(this.natureBus);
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
      this.chimePool.push({ panner: p, synth: s, notes2: [0, 0], notes3: [0, 0, 0] });
    }

    for (let i = 0; i < 2; i++) {
      const p = this.createPanner(this.musicBus);
      const s = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'sine' },
        envelope: { attack: 0.55, decay: 2.2, sustain: 0.35, release: 3.2 },
      }).connect(p);
      s.volume.value = -15;
      this.swellPool.push({ panner: p, synth: s });
    }

    for (let i = 0; i < 3; i++) {
      const p = this.createPanner(this.natureBus);
      const f = new Tone.Filter({ type: 'bandpass', frequency: 520, Q: 2.6 }).connect(p);
      const s = new Tone.FMSynth({
        harmonicity: 2.2,
        modulationIndex: 6.5,
        oscillator: { type: 'sawtooth' },
        envelope: { attack: 0.02, decay: 0.11, sustain: 0.04, release: 0.08 },
      }).connect(f);
      s.volume.value = -20;
      this.frogPool.push({ panner: p, filter: f, synth: s });
    }

    for (let i = 0; i < 4; i++) {
      const p = this.createPanner(this.natureBus);
      const f = new Tone.Filter({ type: 'bandpass', frequency: 740, Q: 1.5 }).connect(p);
      const s = new Tone.NoiseSynth({
        noise: { type: 'white' },
        envelope: { attack: 0.008, decay: 0.18, sustain: 0, release: 0.09 },
      }).connect(f);
      s.volume.value = -17;
      this.splashPool.push({ panner: p, filter: f, synth: s });
    }

    for (let i = 0; i < 4; i++) {
      const p = this.createPanner(this.natureBus);
      const s = new Tone.Synth({
        oscillator: { type: 'sine' },
        envelope: { attack: 0.004, decay: 0.065, sustain: 0, release: 0.04 },
      }).connect(p);
      s.volume.value = -26;
      this.plinkPool.push({ panner: p, synth: s });
    }

    for (let i = 0; i < 2; i++) {
      const p = this.createPanner(this.natureBus);
      const f = new Tone.Filter({ type: 'highpass', frequency: 1900 }).connect(p);
      const s = new Tone.NoiseSynth({
        noise: { type: 'pink' },
        envelope: { attack: 0.08, decay: 0.28, sustain: 0, release: 0.14 },
      }).connect(f);
      s.volume.value = -22;
      this.reedPool.push({ panner: p, filter: f, synth: s });
    }

    for (let i = 0; i < 2; i++) {
      const p = this.createPanner(this.waterBus);
      const f = new Tone.Filter({ type: 'highpass', frequency: 1400 }).connect(p);
      const s = new Tone.NoiseSynth({
        noise: { type: 'pink' },
        envelope: { attack: 0.008, decay: 0.12, sustain: 0, release: 0.055 },
      }).connect(f);
      s.volume.value = -24;
      this.paperPool.push({ panner: p, filter: f, synth: s });
    }

    const buoyPanner = this.createPanner(this.natureBus);
    const buoySynth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.015, decay: 1.45, sustain: 0.06, release: 1.2 },
    }).connect(buoyPanner);
    buoySynth.volume.value = -13;
    this.buoyVoice = { panner: buoyPanner, synth: buoySynth };

    const heronPanner = this.createPanner(this.natureBus);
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
    this.heronVoice = { panner: heronPanner, filter: heronFilter, synth: heronSynth };

    const bp = this.createPanner(this.waterBus);
    const bs = new Tone.MembraneSynth({
      pitchDecay: 0.06,
      octaves: 3,
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.005, decay: 0.18, sustain: 0, release: 0.08 },
    }).connect(bp);
    bs.volume.value = -14;
    this.bumpVoice = { panner: bp, synth: bs };
  }

  public setVolume(channel: VolumeChannel, normalized: number): void {
    this.volumes[channel] = Math.max(0, Math.min(1, normalized));
    this.applyMix();
  }

  private applyMix(): void {
    if (!this.initialized) return;
    const now = Tone.now();
    this.masterGain.gain.rampTo(
      this.enabled ? this.volumes.master * MASTER_GAIN_BOOST : 0,
      0.14,
      now,
    );
    this.waterBus.gain.rampTo(this.volumes.water, 0.1, now);
    this.natureBus.gain.rampTo(this.volumes.nature, 0.1, now);
    this.musicBus.gain.rampTo(this.volumes.music, 0.1, now);
  }

  /** Gently shifts reed breeze brightness & harmonic pad voicings to match the active theme. */
  public setThemeMood(theme: TimeOfDay, breezeFreq: number): void {
    this.themeMood = theme;
    this.themeBreezeFreq = breezeFreq;
    if (this.initialized && this.breezeFilter) {
      this.breezeFilter.frequency.rampTo(breezeFreq, 1.2);
    }
  }

  /** Selects the active unlockable chime timbre and updates all pooled chime voices. */
  public setChimeTimbre(timbre: ChimeTimbre): void {
    this.activeTimbre = timbre;
    if (!this.initialized) return;
    const cfg = CHIME_TIMBRE_CONFIGS[timbre];
    for (const v of this.chimePool) {
      v.synth.set({
        oscillator: { type: cfg.oscillatorType },
        envelope: {
          attack: cfg.attack,
          decay: cfg.decay,
          sustain: cfg.sustain,
          release: cfg.release,
        },
      });
    }
  }

  /** Mutes high rain frequencies when sheltered under willow canopy during rain. */
  public setRainBaffle(active: boolean): void {
    if (this.rainBaffled === active) return;
    this.rainBaffled = active;
    if (this.initialized && this.rainFilter) {
      this.rainFilter.frequency.rampTo(active ? 440 : 1120, 0.55);
    }
  }

  /** Smoothly crossfades the root drone pitch and reed breeze resonance per Water. */
  public setBiomeAudio(biomeId: BiomeId): void {
    if (this.currentBiome === biomeId) return;
    this.currentBiome = biomeId;
    if (!this.initialized) return;
    if (this.breezeFilter) {
      this.breezeFilter.Q.rampTo(BIOME_BREEZE_Q[biomeId], 1.2);
    }
    if (this.droneOsc) {
      const rootFreq = Tone.Frequency(BIOME_SCALE_CONFIG[biomeId].root).toFrequency();
      this.droneOsc.frequency.rampTo(rootFreq, 2.2);
    }
  }

  /** Controls the 3 evolving regional stems (0 = Hushed, >0 = Stirring, >0.6 = Awakened). */
  public setRegionAwakeningRatio(ratio: number): void {
    const clamped = Math.max(0, Math.min(1, ratio));
    this.regionAwakeningRatio = clamped;
    if (!this.initialized) return;
    // Layer 0 (drone) stays subtly warm and breathes slightly richer as the region awakens
    this.droneGain.gain.rampTo(0.04 + clamped * 0.035, 1.4);
    // Layer 1 (sparse pulse-locked plucks) scales smoothly with awakening ratio
    this.pluckGain.gain.rampTo(clamped > 0 ? 0.25 + clamped * 0.75 : 0, 0.9);
  }

  /** Offsets listener and all pooled 3D panner coordinates seamlessly across toroidal wraps. */
  public shiftOrigin(dx: number, dz: number): void {
    if (!this.initialized) return;
    const ox = dx / 95;
    const oz = dz / 95;
    const listener = Tone.getListener();
    listener.positionX.value += ox;
    listener.positionZ.value += oz;

    const shiftPool = (pool: SpatialVoice<unknown>[]) => {
      for (const v of pool) {
        v.panner.positionX.value += ox;
        v.panner.positionZ.value += oz;
      }
    };

    shiftPool(this.catchPool);
    shiftPool(this.dripPool);
    shiftPool(this.chimePool);
    shiftPool(this.swellPool);
    shiftPool(this.frogPool);
    shiftPool(this.splashPool);
    shiftPool(this.plinkPool);
    shiftPool(this.reedPool);
    shiftPool(this.paperPool);
    this.buoyVoice.panner.positionX.value += ox;
    this.buoyVoice.panner.positionZ.value += oz;
    this.heronVoice.panner.positionX.value += ox;
    this.heronVoice.panner.positionZ.value += oz;
    this.bumpVoice.panner.positionX.value += ox;
    this.bumpVoice.panner.positionZ.value += oz;
  }

  public update(
    dt: number,
    listenerX: number,
    listenerZ: number,
    boatSpeed: number,
    weather: WeatherMode,
  ): void {
    // Advance shared 66 BPM pulse clock even if muted so rhythmic queries stay continuous
    this.pulseSec += Math.max(0, dt);

    if (!this.initialized || !this.enabled) return;

    const listener = Tone.getListener();
    listener.positionX.value = listenerX / 95;
    listener.positionY.value = 0.5;
    listener.positionZ.value = listenerZ / 95;

    const nowMs = performance.now();

    // Velocity-scaled bow-lap & hull glide loop (guarded against 60fps rampTo storms)
    const normSpeed = Math.min(1, boatSpeed / 120);
    this.hullGainGuard.update(this.hullGain.gain, normSpeed * 0.11, 0.15, nowMs);
    this.hullFilterGuard.update(this.hullFilter.frequency, 240 + normSpeed * 540, 0.15, nowMs);

    // Living undulating reed breeze modulated by weather mode
    this.breezeLfoPhase += dt * (weather === 'breeze' ? 0.42 : 0.28);
    const lfoWave = 0.5 + 0.5 * Math.sin(this.breezeLfoPhase);
    let breezeLevel = 0.018 + lfoWave * 0.022;
    let breezeFreqTarget = this.themeBreezeFreq;
    if (weather === 'breeze') {
      breezeLevel = 0.036 + lfoWave * 0.038;
      breezeFreqTarget = this.themeBreezeFreq * 1.18;
    } else if (weather === 'mist') {
      breezeLevel = 0.012 + lfoWave * 0.012;
      breezeFreqTarget = this.themeBreezeFreq * 0.58;
    }
    this.breezeGainGuard.update(this.breezeGain.gain, breezeLevel, 0.4, nowMs);
    this.breezeFilterGuard.update(this.breezeFilter.frequency, breezeFreqTarget, 0.85, nowMs);

    // Crossfade soft rain bed (respects willow canopy baffle via setRainBaffle)
    this.rainGainGuard.update(this.rainGain.gain, weather === 'rain' ? 0.14 : 0, 0.6, nowMs);

    const activeScale = this.getActiveScale();

    // Layer 1 (Stirring): Pulse-locked sparse plucked harmonic intervals on 66 BPM bar subdivisions
    if (this.regionAwakeningRatio > 0) {
      const halfBeatStep = Math.floor(this.pulseSec / (BEAT_SEC * 2));
      if (halfBeatStep !== this.lastPluckStep) {
        this.lastPluckStep = halfBeatStep;
        if (Math.random() < 0.45 + this.regionAwakeningRatio * 0.35) {
          const noteA = activeScale.notes[Math.floor(Math.random() * 5)];
          const noteB = activeScale.notes[2 + Math.floor(Math.random() * 4)];
          const at = this.getQuantizedTime(0.11);
          const vel = 0.22 + this.regionAwakeningRatio * 0.3;
          this.pluckSynth.triggerAttackRelease(noteA, '2n', at, vel);
          if (Math.random() < 0.55) {
            this.pluckSynth.triggerAttackRelease(noteB, '2n', at + BEAT_SEC, vel * 0.72);
          }
        }
      }
    }

    // Layer 2 / Ambient: Sparse evolving airy pad swells voiced in active Water's modal scale
    this.padTimer -= dt;
    if (this.padTimer <= 0) {
      const isAwakened = this.regionAwakeningRatio > 0.6;
      const voicings = activeScale.padVoicings;
      const chord = voicings[Math.floor(Math.random() * voicings.length)];
      const moodVel = this.themeMood === 'dawn' ? 0.52 : this.themeMood === 'jade' ? 0.48 : 0.42;
      const swellVel = isAwakened ? moodVel * 1.18 : moodVel * 0.75;
      this.padSynth.triggerAttackRelease([...chord], 6.2, this.getQuantizedTime(0.11), swellVel);
      this.padTimer = isAwakened ? 9.0 + Math.random() * 4.5 : 11.5 + Math.random() * 5.5;
    }
  }

  public playOarCatch(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    const v = this.catchPool[this.catchIdx++ % this.catchPool.length];
    this.positionPanner(v.panner, wx, wz);
    const now = Tone.now();
    v.filter?.frequency.setValueAtTime(320, now);
    v.filter?.frequency.rampTo(620, 0.22, now);
    v.synth.triggerAttackRelease('8n', now);
  }

  public playOarExit(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    const v = this.dripPool[this.dripIdx++ % this.dripPool.length];
    this.positionPanner(v.panner, wx, wz);
    const now = Tone.now();
    v.synth.triggerAttackRelease(520 + Math.random() * 140, 0.07, now);
    v.synth.frequency.exponentialRampTo(940 + Math.random() * 160, 0.07, now);
  }

  /** Tiny soft water-tap confirmation when clicking a floating drift bottle. */
  public playWaterTap(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    const v = this.plinkPool[this.plinkIdx++ % this.plinkPool.length];
    this.positionPanner(v.panner, wx, wz);
    const now = Tone.now();
    v.synth.triggerAttackRelease(640, 0.055, now, 0.55);
  }

  /** Spatial foley beats for the live gunwale reach, water lift, glass clink, and cork. */
  public playBottlePickupSequence(
    wx: number,
    wz: number,
    beat: 'reach' | 'lift' | 'clink' | 'cork',
  ): void {
    if (!this.initialized || !this.enabled) return;
    if (beat === 'reach') {
      this.playWoodBump(wx, wz, 0.18);
      this.playReedRustle(wx, wz);
    } else if (beat === 'lift') {
      const v = this.dripPool[this.dripIdx++ % this.dripPool.length];
      this.positionPanner(v.panner, wx, wz);
      v.synth.triggerAttackRelease(520, 0.09, Tone.now(), 0.3);
    } else if (beat === 'clink') {
      const v = this.plinkPool[this.plinkIdx++ % this.plinkPool.length];
      this.positionPanner(v.panner, wx, wz);
      v.synth.triggerAttackRelease(820, 0.11, Tone.now(), 0.28);
    } else {
      this.playWoodBump(wx, wz, 0.16);
    }
  }

  /** Filtered short pink-noise brush for the letter's paper unfurl. */
  public playPaperUnfold(wx: number, wz: number): void {
    this.playPaperBrush(wx, wz);
  }

  /** Short filtered paper fold with a muted wooden tuck at the letter close. */
  public playPaperFold(wx: number, wz: number): void {
    this.playPaperBrush(wx, wz);
    this.playWoodBump(wx, wz, 0.12);
  }

  private playPaperBrush(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    const v = this.paperPool[this.paperIdx++ % this.paperPool.length];
    this.positionPanner(v.panner, wx, wz);
    v.synth.triggerAttackRelease('16n');
  }

  public playWoodBump(wx: number, wz: number, intensity = 0.7): void {
    if (!this.initialized || !this.enabled) return;
    this.positionPanner(this.bumpVoice.panner, wx, wz);
    this.bumpVoice.synth.volume.value = -17 + Math.min(7, intensity * 7);
    this.bumpVoice.synth.triggerAttackRelease('G2', '16n');
  }

  public playFrogCroak(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    const v = this.frogPool[this.frogIdx++ % this.frogPool.length];
    this.positionPanner(v.panner, wx, wz);
    const scale = this.getActiveScale();
    const noteA = scale.notes[0];
    const noteB = scale.notes[Math.random() < 0.5 ? 2 : 3];
    const freqA = Tone.Frequency(noteA).toFrequency() * 0.5;
    const freqB = Tone.Frequency(noteB).toFrequency() * 0.5;
    const at = this.getQuantizedTime(0.11);
    v.synth.triggerAttackRelease(freqA, 0.11, at, 0.72);
    v.synth.triggerAttackRelease(freqB, 0.12, at + BEAT_SEC * 0.25, 0.6);
  }

  public playReedRustle(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    const v = this.reedPool[this.reedIdx++ % this.reedPool.length];
    this.positionPanner(v.panner, wx, wz);
    v.synth.triggerAttackRelease('8n');
  }

  public playRaindropPlink(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    const v = this.plinkPool[this.plinkIdx++ % this.plinkPool.length];
    this.positionPanner(v.panner, wx, wz);
    v.synth.triggerAttackRelease(1120 + Math.random() * 880, 0.05);
  }

  public playChime(wx: number, wz: number, pitchIdx?: number): void {
    if (!this.initialized || !this.enabled) return;
    const v = this.chimePool[this.chimeIdx++ % this.chimePool.length];
    this.positionPanner(v.panner, wx, wz);
    const scale = this.getActiveScale();
    const idx =
      pitchIdx !== undefined
        ? Math.abs(pitchIdx) % scale.notes.length
        : Math.floor(Math.random() * scale.notes.length);
    const baseFreq = Tone.Frequency(scale.notes[idx]).toFrequency();
    const cfg = CHIME_TIMBRE_CONFIGS[this.activeTimbre];
    const notes = cfg.partials.length === 2 ? v.notes2 : v.notes3;
    for (let i = 0; i < cfg.partials.length; i++) {
      notes[i] = baseFreq * cfg.partials[i];
    }
    const at = this.getQuantizedTime(0.11);
    v.synth.triggerAttackRelease(notes, cfg.duration, at);

    // Layer 2 (Awakened): soft harmonizing third/fifth response on the off-beat
    if (this.regionAwakeningRatio > 0.6) {
      const thirdIdx = (idx + 2) % scale.notes.length;
      const fifthIdx = (idx + 3) % scale.notes.length;
      const respNote = Math.random() < 0.5 ? scale.notes[thirdIdx] : scale.notes[fifthIdx];
      this.harmonySynth.triggerAttackRelease(respNote, 1.8, at + BEAT_SEC * 0.5, 0.35);
    }
  }

  /** Plays a gentle ethereal chime ping panned in 3D as a soft spatial navigation beacon. */
  public playSpatialBeacon(wx: number, wz: number, pitchIdx?: number): void {
    if (!this.initialized || !this.enabled) return;
    const v = this.chimePool[this.chimeIdx++ % this.chimePool.length];
    this.positionPanner(v.panner, wx, wz);
    const scale = this.getActiveScale();
    const idx =
      pitchIdx !== undefined
        ? Math.abs(pitchIdx) % scale.notes.length
        : 5 + Math.floor(Math.random() * 4);
    const baseFreq = Tone.Frequency(scale.notes[idx]).toFrequency();
    v.notes2[0] = baseFreq;
    v.notes2[1] = baseFreq * 2;
    v.synth.triggerAttackRelease(v.notes2, 1.4, this.getQuantizedTime(0.11), 0.25);
  }

  /** Plays a warm modal pentatonic chord swell panned in 3D for completed rituals & blooms. */
  public playChordSwell(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    const v = this.swellPool[this.swellIdx++ % this.swellPool.length];
    this.positionPanner(v.panner, wx, wz);
    const scale = this.getActiveScale();
    v.synth.triggerAttackRelease([...scale.chord], 2.4, this.getQuantizedTime(0.11), 0.65);
  }

  /** Soft harmonic dyad shimmer when a stamp watermark blooms on the water. */
  public playWaterStampShimmer(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    const v = this.chimePool[this.chimeIdx++ % this.chimePool.length];
    this.positionPanner(v.panner, wx, wz);
    const scale = this.getActiveScale();
    v.notes2[0] = Tone.Frequency(scale.notes[5]).toFrequency();
    v.notes2[1] = Tone.Frequency(scale.notes[scale.notes.length - 1]).toFrequency();
    v.synth.triggerAttackRelease(v.notes2, 1.02, this.getQuantizedTime(0.11), 0.14);
  }

  /** Brass buoy 1-2-3-[rest] rhythmic toll on the 66 BPM pulse. */
  public playBuoyToll(wx: number, wz: number, beatIndex: number): void {
    if (!this.initialized || !this.enabled) return;
    const step = ((Math.floor(beatIndex) % BAR_BEATS) + BAR_BEATS) % BAR_BEATS;
    if (step === 3) return;
    this.positionPanner(this.buoyVoice.panner, wx, wz);
    const scale = this.getActiveScale();
    const degreeIdx = step === 0 ? 0 : step === 1 ? 3 : 2;
    const baseFreq = Tone.Frequency(scale.notes[degreeIdx]).toFrequency();
    const at = this.getQuantizedTime(0.11);
    const vel = step === 0 ? 0.62 : 0.44;
    this.buoyVoice.synth.triggerAttackRelease([baseFreq, baseFreq * 2.01], 1.35, at, vel);
  }

  /** Root / fifth / octave resonant post tone for Whispering Reeds Stamp 01. */
  public playReedPostNote(wx: number, wz: number, degreeIdx: 0 | 1 | 2): void {
    if (!this.initialized || !this.enabled) return;
    const v = this.chimePool[this.chimeIdx++ % this.chimePool.length];
    this.positionPanner(v.panner, wx, wz);
    const scale = this.getActiveScale();
    const noteIndex = degreeIdx === 0 ? 0 : degreeIdx === 1 ? 3 : 5;
    const baseFreq = Tone.Frequency(scale.notes[noteIndex]).toFrequency();
    v.notes2[0] = baseFreq;
    v.notes2[1] = baseFreq * 2;
    v.synth.triggerAttackRelease(v.notes2, 1.6, this.getQuantizedTime(0.11), 0.58);
  }

  /** Subtle alert telegraph tone for Quiet Marsh wading heron (Stamp 07). */
  public playHeronCall(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    this.positionPanner(this.heronVoice.panner, wx, wz);
    const scale = this.getActiveScale();
    const hiFreq = Tone.Frequency(scale.notes[4]).toFrequency();
    const loFreq = Tone.Frequency(scale.notes[2]).toFrequency();
    const at = this.getQuantizedTime(0.11);
    this.heronVoice.synth.triggerAttackRelease(hiFreq, 0.22, at, 0.48);
    this.heronVoice.synth.frequency.exponentialRampTo(loFreq, 0.22, at);
  }

  /** Soft pencil-on-paper rustle for Global Phenomena sightings (distinct from Stamps). */
  public playSketchbookRustle(wx?: number, wz?: number): void {
    if (!this.initialized || !this.enabled) return;
    const listener = Tone.getListener();
    const targetX = wx ?? listener.positionX.value * 95;
    const targetZ = wz ?? listener.positionZ.value * 95;
    const v = this.paperPool[this.paperIdx++ % this.paperPool.length];
    this.positionPanner(v.panner, targetX, targetZ);
    const at = this.getQuantizedTime(0.11);
    v.filter?.frequency.setValueAtTime(1650, at);
    v.synth.triggerAttackRelease('16n', at, 0.5);
    v.synth.triggerAttackRelease('16n', at + 0.14, 0.32);
  }

  /** Warm ascending paper-lantern replenish chime. */
  public playLanternRefill(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    const v = this.chimePool[this.chimeIdx++ % this.chimePool.length];
    this.positionPanner(v.panner, wx, wz);
    const scale = this.getActiveScale();
    const at = this.getQuantizedTime(0.11);
    const n0 = Tone.Frequency(scale.notes[2]).toFrequency();
    const n1 = Tone.Frequency(scale.notes[4]).toFrequency();
    const n2 = Tone.Frequency(scale.notes[5]).toFrequency();
    v.synth.triggerAttackRelease(n0, 0.9, at, 0.38);
    v.synth.triggerAttackRelease(n1, 1.0, at + 0.08, 0.42);
    v.synth.triggerAttackRelease(n2, 1.35, at + 0.16, 0.5);
  }

  /** Rich cascading finale chord across all registers for Stamp 10 convergence. */
  public playConvergenceChord(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    const scale = this.getActiveScale();
    const at = this.getQuantizedTime(0.11);
    const swell = this.swellPool[this.swellIdx++ % this.swellPool.length];
    this.positionPanner(swell.panner, wx, wz);
    swell.synth.triggerAttackRelease([scale.root, ...scale.chord], 4.8, at, 0.78);

    const chime = this.chimePool[this.chimeIdx++ % this.chimePool.length];
    this.positionPanner(chime.panner, wx, wz);
    scale.notes.forEach((note, i) => {
      const freq = Tone.Frequency(note).toFrequency();
      chime.synth.triggerAttackRelease(freq, 2.8, at + i * (BEAT_SEC * 0.25), 0.36 + i * 0.02);
    });

    this.harmonySynth.triggerAttackRelease(
      [scale.notes[0], scale.notes[3], scale.notes[5]],
      5.2,
      at + BEAT_SEC * 0.5,
      0.55,
    );
  }

  /** Short paper-air brush + muted wooden thump when the mote tucks into the Journal. */
  public playJournalTuck(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    this.playPaperBrush(wx, wz);
    this.playWoodBump(wx, wz, 0.5);
  }

  public playSplash(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    const v = this.splashPool[this.splashIdx++ % this.splashPool.length];
    this.positionPanner(v.panner, wx, wz);
    v.synth.triggerAttackRelease('16n');
  }

  /** Smoothly drives the Quiet Launch whisper-quiet electric propulsion synth and stern prop-wash bed. */
  public updateMotor(throttle: number, active: boolean): void {
    if (!this.initialized || !this.enabled) return;

    const clamped = Math.max(0, Math.min(1, throttle));
    if (active && clamped > 0.05) {
      const fundamental = 65 + clamped * 24;
      this.motorOsc1.frequency.rampTo(fundamental, 0.18);
      this.motorOsc2.frequency.rampTo(fundamental * 1.5, 0.18);
      this.motorFilter.frequency.rampTo(140 + clamped * 220, 0.18);
      this.motorGain.gain.rampTo(0.025 + clamped * 0.055, 0.18);
      this.washFilter.frequency.rampTo(420 + clamped * 320, 0.18);
      this.washGain.gain.rampTo(clamped * 0.048, 0.18);
    } else {
      this.motorFilter.frequency.rampTo(95, 0.8);
      this.motorGain.gain.rampTo(0, 0.8);
      this.washGain.gain.rampTo(0, 0.8);
    }
  }
}
