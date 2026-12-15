import * as Tone from 'tone';
import type { WeatherMode } from './theme';

export type VolumeChannel = 'master' | 'water' | 'nature' | 'music';

const PENTATONIC_NOTES = ['D4', 'E4', 'F#4', 'A4', 'B4', 'D5', 'E5', 'F#5', 'A5'];
const MAX_SPATIAL_VOICES = 14;

/**
 * 100% procedural pooled 3D HRTF spatial audio engine built on Tone.js.
 * Features parallel dry/wet reverb routing, continuous velocity-scaled hull water loop,
 * and full 3D wildlife/interaction soundscape with strict voice pooling.
 */
export class PondAudioEngine {
  public enabled = false;
  private initialized = false;
  private activeVoices = 0;

  private masterGain!: Tone.Gain;
  private reverbSend!: Tone.Reverb;
  private waterBus!: Tone.Gain;
  private natureBus!: Tone.Gain;
  private musicBus!: Tone.Gain;

  private hullFilter!: Tone.Filter;
  private hullGain!: Tone.Gain;
  private rainGain!: Tone.Gain;
  private padSynth!: Tone.PolySynth;
  private padTimer = 0;

  private readonly volumes: Record<VolumeChannel, number> = {
    master: 0.8,
    water: 0.85,
    nature: 0.9,
    music: 0.55,
  };

  public async toggle(): Promise<boolean> {
    if (!this.initialized) {
      await Tone.start();
      this.setupGraph();
      this.initialized = true;
      this.enabled = true;
      this.applyMix();
      return true;
    }
    this.enabled = !this.enabled;
    this.applyMix();
    return this.enabled;
  }

  private setupGraph(): void {
    this.masterGain = new Tone.Gain(this.volumes.master).toDestination();

    // Parallel dry + reverb wet send so transients stay crisp and airy
    this.reverbSend = new Tone.Reverb({ decay: 4.2, wet: 1.0 }).connect(this.masterGain);
    this.reverbSend.wet.value = 1;
    const wetGain = new Tone.Gain(0.32).connect(this.reverbSend);

    this.waterBus = new Tone.Gain(this.volumes.water);
    this.waterBus.connect(this.masterGain);
    this.waterBus.connect(wetGain);

    this.natureBus = new Tone.Gain(this.volumes.nature);
    this.natureBus.connect(this.masterGain);
    this.natureBus.connect(wetGain);

    this.musicBus = new Tone.Gain(this.volumes.music);
    this.musicBus.connect(this.masterGain);
    this.musicBus.connect(wetGain);

    // Continuous velocity-scaled hull water glide loop
    this.hullGain = new Tone.Gain(0).connect(this.waterBus);
    this.hullFilter = new Tone.Filter({ type: 'bandpass', frequency: 340, Q: 0.9 }).connect(
      this.hullGain,
    );
    new Tone.Noise('pink').connect(this.hullFilter).start();

    // Soft rain bed routed cleanly through natureBus
    this.rainGain = new Tone.Gain(0).connect(this.natureBus);
    const rainFilter = new Tone.Filter({ type: 'bandpass', frequency: 1180, Q: 0.65 }).connect(
      this.rainGain,
    );
    new Tone.Noise('pink').connect(rainFilter).start();

    // Warm procedural ambient pad
    this.padSynth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'sine' },
      envelope: { attack: 2.8, decay: 1.5, sustain: 0.55, release: 4.2 },
    }).connect(this.musicBus);
    this.padSynth.volume.value = -16;
  }

  public setVolume(channel: VolumeChannel, normalized: number): void {
    this.volumes[channel] = Math.max(0, Math.min(1, normalized));
    this.applyMix();
  }

  private applyMix(): void {
    if (!this.initialized) return;
    const now = Tone.now();
    this.masterGain.gain.rampTo(this.enabled ? this.volumes.master : 0, 0.12, now);
    this.waterBus.gain.rampTo(this.volumes.water, 0.1, now);
    this.natureBus.gain.rampTo(this.volumes.nature, 0.1, now);
    this.musicBus.gain.rampTo(this.volumes.music, 0.1, now);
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

    // Velocity-scaled hull water glide
    const normSpeed = Math.min(1, boatSpeed / 120);
    this.hullGain.gain.rampTo(normSpeed * 0.12, 0.15);
    this.hullFilter.frequency.rampTo(240 + normSpeed * 580, 0.15);

    // Crossfade soft rain bed
    this.rainGain.gain.rampTo(weather === 'rain' ? 0.14 : 0, 0.6);

    // Gentle periodic ambient chord swells
    this.padTimer -= dt;
    if (this.padTimer <= 0) {
      const chords = [
        ['D3', 'A3', 'F#4'],
        ['B2', 'F#3', 'D4'],
        ['G2', 'D3', 'B3'],
        ['A2', 'E3', 'A3'],
      ];
      const chord = chords[Math.floor(Math.random() * chords.length)];
      this.padSynth.triggerAttackRelease(chord, 5.5);
      this.padTimer = 8.5 + Math.random() * 4;
    }
  }

  private tryAcquireVoice(): boolean {
    if (!this.initialized || !this.enabled || this.activeVoices >= MAX_SPATIAL_VOICES) {
      return false;
    }
    this.activeVoices++;
    return true;
  }

  private releaseAfter(nodes: Tone.ToneAudioNode[], ms: number): void {
    setTimeout(() => {
      for (const n of nodes) n.dispose();
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    }, ms);
  }

  private makeSpatialPanner(wx: number, wz: number, target: Tone.ToneAudioNode): Tone.Panner3D {
    return new Tone.Panner3D({
      panningModel: 'HRTF',
      distanceModel: 'inverse',
      refDistance: 1.8,
      rolloffFactor: 1.15,
      positionX: wx / 95,
      positionY: 0,
      positionZ: wz / 95,
    }).connect(target);
  }

  public playOarCatch(wx: number, wz: number): void {
    if (!this.tryAcquireVoice()) return;
    const panner = this.makeSpatialPanner(wx, wz, this.waterBus);
    const filter = new Tone.Filter({ type: 'bandpass', frequency: 380, Q: 1.3 }).connect(panner);
    filter.frequency.rampTo(620, 0.18);
    const synth = new Tone.NoiseSynth({
      noise: { type: 'brown' },
      envelope: { attack: 0.025, decay: 0.24, sustain: 0, release: 0.12 },
    }).connect(filter);
    synth.volume.value = -11;
    synth.triggerAttackRelease('8n');
    this.releaseAfter([synth, filter, panner], 850);
  }

  public playOarExit(wx: number, wz: number): void {
    if (!this.tryAcquireVoice()) return;
    const panner = this.makeSpatialPanner(wx, wz, this.waterBus);
    const drip = new Tone.Synth({
      oscillator: { type: 'sine' },
      envelope: { attack: 0.006, decay: 0.09, sustain: 0, release: 0.05 },
    }).connect(panner);
    drip.volume.value = -20;
    const now = Tone.now();
    drip.triggerAttackRelease(520 + Math.random() * 160, 0.07, now);
    drip.frequency.exponentialRampTo(940 + Math.random() * 180, 0.07, now);
    this.releaseAfter([drip, panner], 450);
  }

  public playWoodBump(wx: number, wz: number, intensity = 0.7): void {
    if (!this.tryAcquireVoice()) return;
    const panner = this.makeSpatialPanner(wx, wz, this.waterBus);
    const thud = new Tone.MembraneSynth({
      pitchDecay: 0.06,
      octaves: 3,
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.005, decay: 0.18, sustain: 0, release: 0.08 },
    }).connect(panner);
    thud.volume.value = -16 + Math.min(8, intensity * 8);
    thud.triggerAttackRelease('G2', '16n');
    this.releaseAfter([thud, panner], 550);
  }

  public playFrogCroak(wx: number, wz: number): void {
    if (!this.tryAcquireVoice()) return;
    const panner = this.makeSpatialPanner(wx, wz, this.natureBus);
    const filter = new Tone.Filter({ type: 'bandpass', frequency: 520, Q: 2.8 }).connect(panner);
    const synth = new Tone.FMSynth({
      harmonicity: 2.2,
      modulationIndex: 7,
      oscillator: { type: 'sawtooth' },
      envelope: { attack: 0.02, decay: 0.12, sustain: 0.05, release: 0.08 },
    }).connect(filter);
    synth.volume.value = -19;
    const now = Tone.now();
    synth.triggerAttackRelease(138 + Math.random() * 26, 0.11, now);
    synth.triggerAttackRelease(154 + Math.random() * 26, 0.13, now + 0.16);
    this.releaseAfter([synth, filter, panner], 750);
  }

  public playReedRustle(wx: number, wz: number): void {
    if (!this.tryAcquireVoice()) return;
    const panner = this.makeSpatialPanner(wx, wz, this.natureBus);
    const filter = new Tone.Filter({ type: 'highpass', frequency: 1950 }).connect(panner);
    const synth = new Tone.NoiseSynth({
      noise: { type: 'pink' },
      envelope: { attack: 0.08, decay: 0.28, sustain: 0, release: 0.14 },
    }).connect(filter);
    synth.volume.value = -21;
    synth.triggerAttackRelease('8n');
    this.releaseAfter([synth, filter, panner], 800);
  }

  public playRaindropPlink(wx: number, wz: number): void {
    if (!this.tryAcquireVoice()) return;
    const panner = this.makeSpatialPanner(wx, wz, this.natureBus);
    const synth = new Tone.Synth({
      oscillator: { type: 'sine' },
      envelope: { attack: 0.004, decay: 0.07, sustain: 0, release: 0.04 },
    }).connect(panner);
    synth.volume.value = -25;
    const freq = 1150 + Math.random() * 900;
    synth.triggerAttackRelease(freq, 0.05);
    this.releaseAfter([synth, panner], 350);
  }

  public playChime(wx: number, wz: number, pitchIdx?: number): void {
    if (!this.tryAcquireVoice()) return;
    const idx =
      pitchIdx !== undefined
        ? Math.abs(pitchIdx) % PENTATONIC_NOTES.length
        : Math.floor(Math.random() * PENTATONIC_NOTES.length);
    const baseFreq = Tone.Frequency(PENTATONIC_NOTES[idx]).toFrequency();
    const panner = this.makeSpatialPanner(wx, wz, this.natureBus);
    const synth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.01, decay: 2.1, sustain: 0.05, release: 1.4 },
    }).connect(panner);
    synth.volume.value = -13;
    // 3-harmonic bell shimmer
    synth.triggerAttackRelease([baseFreq, baseFreq * 2, baseFreq * 3.01], 2.2);
    this.releaseAfter([synth, panner], 4000);
  }

  public playSplash(wx: number, wz: number): void {
    if (!this.tryAcquireVoice()) return;
    const panner = this.makeSpatialPanner(wx, wz, this.natureBus);
    const filter = new Tone.Filter({ type: 'bandpass', frequency: 760, Q: 1.5 }).connect(panner);
    const noise = new Tone.NoiseSynth({
      noise: { type: 'white' },
      envelope: { attack: 0.008, decay: 0.19, sustain: 0, release: 0.09 },
    }).connect(filter);
    noise.volume.value = -16;
    noise.triggerAttackRelease('16n');
    this.releaseAfter([noise, filter, panner], 700);
  }
}
