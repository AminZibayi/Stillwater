import * as Tone from 'tone';
import type { BiomeId } from './biomes';
import type { TimeOfDay, WeatherMode } from './theme';

export type VolumeChannel = 'master' | 'water' | 'nature' | 'music';
export type ChimeTimbre = 'default_bell' | 'bamboo_chime' | 'singing_bowl' | 'warm_kalimba';

const PENTATONIC_NOTES = ['D4', 'E4', 'F#4', 'A4', 'B4', 'D5', 'E5', 'F#5', 'A5'];
const CHORD_SWELL_NOTES = ['D4', 'F#4', 'A4', 'D5'];
const MASTER_GAIN_BOOST = 2.2;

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
  private themeMood: TimeOfDay = 'midnight';
  private activeTimbre: ChimeTimbre = 'default_bell';
  private currentBiome: BiomeId | null = null;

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
  }

  public async toggle(): Promise<boolean> {
    if (!this.initialized) {
      this.userMuted = false;
      this.setupGraph();
      this.initialized = true;
      this.enabled = true;
      await Tone.start();
      this.applyMix();
      return true;
    }
    this.enabled = !this.enabled;
    this.userMuted = !this.enabled;
    if (this.enabled && Tone.getContext().state !== 'running') {
      await Tone.start();
    }
    this.applyMix();
    return this.enabled;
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

  /** Shapes reed breeze resonance per biome mood without altering theme frequency. */
  public setBiomeAudio(biomeId: BiomeId): void {
    if (this.currentBiome === biomeId) return;
    this.currentBiome = biomeId;
    if (this.initialized && this.breezeFilter) {
      this.breezeFilter.Q.rampTo(BIOME_BREEZE_Q[biomeId], 1.2);
    }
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
    if (!this.initialized || !this.enabled) return;

    const listener = Tone.getListener();
    listener.positionX.value = listenerX / 95;
    listener.positionY.value = 0.5;
    listener.positionZ.value = listenerZ / 95;

    // Velocity-scaled bow-lap & hull glide loop
    const normSpeed = Math.min(1, boatSpeed / 120);
    this.hullGain.gain.rampTo(normSpeed * 0.11, 0.15);
    this.hullFilter.frequency.rampTo(240 + normSpeed * 540, 0.15);

    // Living undulating reed breeze
    this.breezeLfoPhase += dt * 0.28;
    const breezeLevel = 0.018 + (0.5 + 0.5 * Math.sin(this.breezeLfoPhase)) * 0.022;
    this.breezeGain.gain.rampTo(breezeLevel, 0.4);

    // Crossfade soft rain bed
    this.rainGain.gain.rampTo(weather === 'rain' ? 0.14 : 0, 0.6);

    // Sparse, evolving airy ambient harmonic swells tinted by theme mood
    this.padTimer -= dt;
    if (this.padTimer <= 0) {
      const moodVoicings: Record<TimeOfDay, string[][]> = {
        midnight: [
          ['D3', 'A3', 'E4'],
          ['B2', 'F#3', 'D4'],
          ['G2', 'D3', 'A3'],
          ['A2', 'E3', 'B3'],
        ],
        dawn: [
          ['D3', 'F#3', 'A3', 'E4'],
          ['G3', 'B3', 'D4', 'F#4'],
          ['A3', 'E4', 'F#4'],
          ['B3', 'D4', 'A4'],
        ],
        jade: [
          ['D3', 'A3', 'G4'],
          ['E3', 'B3', 'F#4'],
          ['G2', 'D3', 'A3'],
          ['A2', 'E3', 'D4'],
        ],
        dusk: [
          ['D2', 'A2', 'F#3'],
          ['B2', 'F#3', 'D4'],
          ['G2', 'B2', 'E3'],
          ['A2', 'E3', 'C#4'],
        ],
      };
      const voicings = moodVoicings[this.themeMood];
      const chord = voicings[Math.floor(Math.random() * voicings.length)];
      this.padSynth.triggerAttackRelease(chord, 6.2);
      this.padTimer = 10.5 + Math.random() * 5.5;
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
    const now = Tone.now();
    v.synth.triggerAttackRelease(138 + Math.random() * 24, 0.11, now);
    v.synth.triggerAttackRelease(154 + Math.random() * 24, 0.12, now + 0.16);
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
    const idx =
      pitchIdx !== undefined
        ? Math.abs(pitchIdx) % PENTATONIC_NOTES.length
        : Math.floor(Math.random() * PENTATONIC_NOTES.length);
    const baseFreq = Tone.Frequency(PENTATONIC_NOTES[idx]).toFrequency();
    const cfg = CHIME_TIMBRE_CONFIGS[this.activeTimbre];
    const notes = cfg.partials.length === 2 ? v.notes2 : v.notes3;
    for (let i = 0; i < cfg.partials.length; i++) {
      notes[i] = baseFreq * cfg.partials[i];
    }
    v.synth.triggerAttackRelease(notes, cfg.duration);
  }

  /** Plays a gentle ethereal chime ping panned in 3D as a soft spatial navigation beacon. */
  public playSpatialBeacon(wx: number, wz: number, pitchIdx?: number): void {
    if (!this.initialized || !this.enabled) return;
    const v = this.chimePool[this.chimeIdx++ % this.chimePool.length];
    this.positionPanner(v.panner, wx, wz);
    const idx =
      pitchIdx !== undefined
        ? Math.abs(pitchIdx) % PENTATONIC_NOTES.length
        : 5 + Math.floor(Math.random() * 4);
    const baseFreq = Tone.Frequency(PENTATONIC_NOTES[idx]).toFrequency();
    v.notes2[0] = baseFreq;
    v.notes2[1] = baseFreq * 2;
    v.synth.triggerAttackRelease(v.notes2, 1.4, Tone.now(), 0.25);
  }

  /** Plays a warm pentatonic chord swell panned in 3D for completed rituals & blooms. */
  public playChordSwell(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    const v = this.swellPool[this.swellIdx++ % this.swellPool.length];
    this.positionPanner(v.panner, wx, wz);
    v.synth.triggerAttackRelease(CHORD_SWELL_NOTES, 2.4, Tone.now(), 0.65);
  }

  /** Soft D5+A5 harmonic dyad shimmer when a stamp watermark blooms on the water. */
  public playWaterStampShimmer(wx: number, wz: number): void {
    if (!this.initialized || !this.enabled) return;
    const v = this.chimePool[this.chimeIdx++ % this.chimePool.length];
    this.positionPanner(v.panner, wx, wz);
    v.notes2[0] = Tone.Frequency('D5').toFrequency();
    v.notes2[1] = Tone.Frequency('A5').toFrequency();
    v.synth.triggerAttackRelease(v.notes2, 1.02, Tone.now(), 0.12);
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
