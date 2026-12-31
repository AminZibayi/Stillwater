import { beforeEach, describe, expect, it, vi } from 'vitest';

const tone = vi.hoisted(() => {
  const makeParam = (initial = 0) => ({
    value: initial,
    setValueAtTime: vi.fn(),
    rampTo: vi.fn(),
    exponentialRampTo: vi.fn(),
  });
  type Param = ReturnType<typeof makeParam>;
  const mockNow = vi.fn(() => 0);

  const synths: Array<{
    kind: string;
    volume: { value: number };
    frequency: Param;
    triggerAttackRelease: ReturnType<typeof vi.fn>;
    set: ReturnType<typeof vi.fn>;
  }> = [];

  class FakeNode {
    connect = vi.fn((_target: unknown) => this);
  }

  class Limiter extends FakeNode {
    toDestination = vi.fn(() => this);
  }

  class Gain extends FakeNode {
    gain: Param;
    constructor(value = 0) {
      super();
      this.gain = makeParam(value);
    }
  }

  class Filter extends FakeNode {
    frequency: Param;
    Q: Param;
    constructor(options: { frequency?: number; Q?: number } = {}) {
      super();
      this.frequency = makeParam(options.frequency ?? 0);
      this.Q = makeParam(options.Q ?? 0);
    }
  }

  class Reverb extends FakeNode {}
  class Noise extends FakeNode {
    start = vi.fn(() => this);
  }

  class Oscillator extends FakeNode {
    frequency: Param;
    start = vi.fn(() => this);
    constructor(frequency: string | number = 0) {
      super();
      this.frequency = makeParam(typeof frequency === 'number' ? frequency : 0);
    }
  }

  class Panner3D extends FakeNode {
    positionX = makeParam();
    positionY = makeParam();
    positionZ = makeParam();
  }

  class SynthBase extends FakeNode {
    kind: string;
    volume = { value: 0 };
    frequency = makeParam();
    triggerAttackRelease = vi.fn();
    set = vi.fn();
    constructor(kind: string) {
      super();
      this.kind = kind;
      synths.push(this);
    }
  }

  class Synth extends SynthBase {
    constructor(_options?: unknown) {
      super('Synth');
    }
  }

  class NoiseSynth extends SynthBase {
    private lastStartSec: number | undefined;

    constructor(_options?: unknown) {
      super('NoiseSynth');
      // Mirror Tone.Source.start: retriggering a still-running noise voice at or before
      // its previous start time throws (e.g. a pooled splash burst in one audio quantum).
      this.triggerAttackRelease.mockImplementation(
        (_duration: unknown, time?: number, _velocity?: number) => {
          const at = time ?? mockNow();
          if (this.lastStartSec !== undefined && at <= this.lastStartSec) {
            throw new Error('Start time must be strictly greater than previous start time');
          }
          this.lastStartSec = at;
        },
      );
    }
  }

  class PolySynth extends SynthBase {
    constructor(_voice?: unknown, _options?: unknown) {
      super('PolySynth');
    }
  }

  class FMSynth extends SynthBase {
    constructor(_options?: unknown) {
      super('FMSynth');
    }
  }

  class MembraneSynth extends SynthBase {
    constructor(_options?: unknown) {
      super('MembraneSynth');
    }
  }

  const listener = {
    positionX: makeParam(),
    positionY: makeParam(),
    positionZ: makeParam(),
  };
  const raw = {
    state: 'running' as 'running' | 'suspended' | 'closed',
    suspend: vi.fn(),
    resume: vi.fn(),
  };
  const context = {
    get state() {
      return raw.state;
    },
    rawContext: raw,
  };

  return {
    synths,
    listener,
    raw,
    Limiter,
    Gain,
    Filter,
    Reverb,
    Noise,
    Oscillator,
    Panner3D,
    Synth,
    NoiseSynth,
    PolySynth,
    FMSynth,
    MembraneSynth,
    Frequency: vi.fn((note: string | number) => ({
      toFrequency: () => (typeof note === 'number' ? note : 440),
    })),
    now: mockNow,
    getContext: vi.fn(() => context),
    getListener: vi.fn(() => listener),
    start: vi.fn(async () => {
      raw.state = 'running';
    }),
  };
});

vi.mock('tone', () => ({
  Limiter: tone.Limiter,
  Gain: tone.Gain,
  Filter: tone.Filter,
  Reverb: tone.Reverb,
  Noise: tone.Noise,
  Oscillator: tone.Oscillator,
  Panner3D: tone.Panner3D,
  Synth: tone.Synth,
  NoiseSynth: tone.NoiseSynth,
  PolySynth: tone.PolySynth,
  FMSynth: tone.FMSynth,
  MembraneSynth: tone.MembraneSynth,
  Frequency: tone.Frequency,
  now: tone.now,
  getContext: tone.getContext,
  getListener: tone.getListener,
  start: tone.start,
}));

import { PondAudioEngine } from '@/audio';
import { BAR_BEATS, BEAT_SEC } from '@/audio/scales';

type TrackedSynth = (typeof tone.synths)[number];

function count(voice: TrackedSynth | undefined): number {
  if (!voice) throw new Error('Expected a tracked synth voice');
  return voice.triggerAttackRelease.mock.calls.length;
}

function voiceGroups() {
  const byKind = (kind: string) => tone.synths.filter((synth) => synth.kind === kind);
  const poly = byKind('PolySynth');
  const noise = byKind('NoiseSynth');
  const synth = byKind('Synth');
  const fm = byKind('FMSynth');
  const membrane = byKind('MembraneSynth');
  if (
    poly.length !== 10 ||
    noise.length !== 11 ||
    synth.length !== 8 ||
    fm.length !== 4 ||
    membrane.length !== 1
  ) {
    throw new Error('Unexpected voice allocation order');
  }
  return {
    pluck: poly[0],
    harmony: poly[1],
    pad: poly[2],
    chime: poly.slice(3, 7),
    swell: poly.slice(7, 9),
    buoy: poly[9],
    catchVoices: noise.slice(0, 3),
    splash: noise.slice(3, 7),
    reed: noise.slice(7, 9),
    paper: noise.slice(9, 11),
    drip: synth.slice(0, 4),
    plink: synth.slice(4, 8),
    frog: fm.slice(0, 3),
    heron: fm[3],
    bump: membrane[0],
  };
}

async function readyEngine(): Promise<{
  engine: PondAudioEngine;
  voices: ReturnType<typeof voiceGroups>;
}> {
  const engine = new PondAudioEngine();
  await expect(engine.startByDefault()).resolves.toBe(true);
  return { engine, voices: voiceGroups() };
}

const PROTOTYPE_METHODS = [
  'applyMix',
  'constructor',
  'getPulseBeatIndex',
  'getPulseBeatPhase',
  'getVolume',
  'performToggle',
  'playBottlePickupSequence',
  'playBuoyToll',
  'playChime',
  'playChordSwell',
  'playConvergenceChord',
  'playFrogCroak',
  'playHeronCall',
  'playJournalTuck',
  'playLanternRefill',
  'playOarCatch',
  'playOarExit',
  'playPaperFold',
  'playPaperMotionCue',
  'playPaperUnfold',
  'playRaindropPlink',
  'playReedPostNote',
  'playReedRustle',
  'playShrineInspection',
  'playSketchbookRustle',
  'playSpatialBeacon',
  'playSplash',
  'playWaterStampShimmer',
  'playWaterTap',
  'playWoodBump',
  'resetRampGuards',
  'setBiomeAudio',
  'setChimeTimbre',
  'setRainBaffle',
  'setRegionAwakeningRatio',
  'setThemeMood',
  'setVolume',
  'setupGraph',
  'shiftOrigin',
  'startByDefault',
  'toggle',
  'unlockOnFirstGesture',
  'update',
  'updateMotor',
];

describe('PondAudioEngine characterization', () => {
  beforeEach(() => {
    tone.synths.length = 0;
    tone.raw.state = 'running';
    tone.listener.positionX.value = 0;
    tone.listener.positionY.value = 0;
    tone.listener.positionZ.value = 0;
    tone.now.mockClear();
    tone.getContext.mockClear();
    tone.getListener.mockClear();
    tone.start.mockClear();
  });

  it('pins the full PondAudioEngine.prototype method list', () => {
    expect(Object.getOwnPropertyNames(PondAudioEngine.prototype).sort()).toEqual(PROTOTYPE_METHODS);
  });

  it('plays water cues with exact pooled voice round-robin counts', async () => {
    const { engine, voices } = await readyEngine();

    for (let i = 0; i < 7; i++) engine.playOarCatch(i, i);
    expect(voices.catchVoices.map(count)).toEqual([3, 2, 2]);

    for (let i = 0; i < 5; i++) engine.playOarExit(i, i);
    expect(voices.drip.map(count)).toEqual([2, 1, 1, 1]);

    for (let i = 0; i < 5; i++) engine.playSplash(i, i);
    expect(voices.splash.map(count)).toEqual([2, 1, 1, 1]);

    engine.playWaterTap(1, 2);
    engine.playWaterTap(3, 4);
    for (let i = 0; i < 5; i++) engine.playRaindropPlink(i, i);
    expect(voices.plink.map(count)).toEqual([2, 2, 2, 1]);

    for (let i = 0; i < 3; i++) engine.playReedRustle(i, i);
    expect(voices.reed.map(count)).toEqual([2, 1]);
  });

  it('plays foley and bottle cues with exact pooled and single-voice counts', async () => {
    const { engine, voices } = await readyEngine();

    engine.playPaperUnfold(1, 2);
    engine.playPaperFold(1, 2);
    engine.playJournalTuck(1, 2);
    engine.playSketchbookRustle(1, 2);
    engine.playSketchbookRustle();
    expect(voices.paper.map(count)).toEqual([4, 3]);

    engine.playWoodBump(1, 2);
    engine.playWoodBump(3, 4);
    engine.playWoodBump(5, 6);
    expect(count(voices.bump)).toBe(5);

    engine.playBottlePickupSequence(1, 2, 'reach');
    engine.playBottlePickupSequence(1, 2, 'lift');
    engine.playBottlePickupSequence(1, 2, 'clink');
    engine.playBottlePickupSequence(1, 2, 'cork');
    expect(count(voices.bump)).toBe(7);
    expect(voices.reed.map(count)).toEqual([1, 0]);
    expect(voices.drip.map(count)).toEqual([1, 0, 0, 0]);
    expect(voices.plink.map(count)).toEqual([1, 0, 0, 0]);
  });

  it('plays chime and fauna cues with exact voice trigger counts', async () => {
    const { engine, voices } = await readyEngine();

    engine.playChime(1, 2, 0);
    engine.playSpatialBeacon(1, 2, 1);
    engine.playWaterStampShimmer(1, 2);
    engine.playReedPostNote(1, 2, 1);
    engine.playLanternRefill(1, 2);
    expect(voices.chime.map(count)).toEqual([4, 1, 1, 1]);
    expect(count(voices.harmony)).toBe(0);

    engine.setRegionAwakeningRatio(0.8);
    engine.playChime(1, 2, 2);
    expect(voices.chime.map(count)).toEqual([4, 2, 1, 1]);
    expect(count(voices.harmony)).toBe(1);

    for (let i = 0; i < 3; i++) engine.playChordSwell(i, i);
    expect(voices.swell.map(count)).toEqual([2, 1]);

    engine.playConvergenceChord(1, 2);
    expect(voices.swell.map(count)).toEqual([2, 2]);
    expect(voices.chime.map(count)).toEqual([4, 2, 10, 1]);
    expect(count(voices.harmony)).toBe(2);

    engine.playBuoyToll(1, 2, 3);
    expect(count(voices.buoy)).toBe(0);
    engine.playBuoyToll(1, 2, 0);
    engine.playBuoyToll(1, 2, 1);
    engine.playBuoyToll(1, 2, 2);
    expect(count(voices.buoy)).toBe(3);

    for (let i = 0; i < 4; i++) engine.playFrogCroak(i, i);
    expect(voices.frog.map(count)).toEqual([4, 2, 2]);

    engine.playHeronCall(1, 2);
    engine.playHeronCall(3, 4);
    expect(count(voices.heron)).toBe(2);
  });

  it('keeps the shared 66 BPM pulse phase continuous within the 4/4 bar', async () => {
    const engine = new PondAudioEngine();
    engine.update(0, 0, 0, 0, 'still');
    expect(engine.getPulseBeatPhase()).toBe(0);
    expect(engine.getPulseBeatIndex()).toBe(0);

    engine.update(BEAT_SEC * 1.25, 0, 0, 40, 'breeze');
    expect(engine.getPulseBeatPhase()).toBeCloseTo(1.25, 6);
    expect(engine.getPulseBeatIndex()).toBe(1);

    engine.update(BEAT_SEC * 3, 0, 0, 40, 'rain');
    const phase = engine.getPulseBeatPhase();
    expect(phase).toBeGreaterThanOrEqual(0);
    expect(phase).toBeLessThan(BAR_BEATS);
    expect(phase / BAR_BEATS).toBeGreaterThanOrEqual(0);
    expect(phase / BAR_BEATS).toBeLessThan(1);
    expect(engine.getPulseBeatIndex()).toBe(0);

    engine.update(-5, 0, 0, 0, 'still');
    expect(engine.getPulseBeatPhase()).toBeCloseTo(0.25, 6);
  });

  it('routes ambience, motor, mix, and origin updates without throwing', async () => {
    const { engine } = await readyEngine();
    expect(() => {
      engine.setVolume('water', 0.4);
      engine.setThemeMood('dawn', 520);
      engine.setChimeTimbre('singing_bowl');
      engine.setRainBaffle(true);
      engine.setBiomeAudio('whispering_reeds');
      engine.setRegionAwakeningRatio(0.75);
      engine.update(1 / 60, 12, 34, 56, 'rain');
      engine.shiftOrigin(190, -95);
      engine.updateMotor(0.8, true);
      engine.updateMotor(0, false);
    }).not.toThrow();
  });
});
