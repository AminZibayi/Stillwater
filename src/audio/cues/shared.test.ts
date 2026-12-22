import type * as Tone from 'tone';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const tone = vi.hoisted(() => ({
  now: vi.fn(() => 10),
}));

vi.mock('tone', () => ({
  now: tone.now,
}));

import { triggerNoiseVoice } from './shared';

/** Test double that enforces Tone.Source.start's strictly-increasing start-time assertion. */
class StrictNoiseSynth {
  public readonly starts: number[] = [];
  public readonly velocities: Array<number | undefined> = [];

  public triggerAttackRelease(_duration: unknown, time: number, velocity?: number): void {
    const last = this.starts[this.starts.length - 1];
    if (last !== undefined && time <= last) {
      throw new Error('Start time must be strictly greater than previous start time');
    }
    this.starts.push(time);
    this.velocities.push(velocity);
  }
}

function makeVoice(): { voice: StrictNoiseSynth; synth: Tone.NoiseSynth } {
  const voice = new StrictNoiseSynth();
  return { voice, synth: voice as unknown as Tone.NoiseSynth };
}

describe('src/audio/cues/shared triggerNoiseVoice', () => {
  beforeEach(() => {
    tone.now.mockReset();
    tone.now.mockReturnValue(10);
  });

  it('keeps pooled noise bursts strictly monotonic within one audio-clock quantum', () => {
    const voices = Array.from({ length: 4 }, () => makeVoice());

    expect(() => {
      for (let i = 0; i < 24; i++) {
        const slot = voices[i % voices.length];
        if (!slot) throw new Error('Expected pooled noise voices');
        triggerNoiseVoice(slot.synth, '16n');
      }
    }).not.toThrow();

    for (const { voice } of voices) {
      expect(voice.starts).toHaveLength(6);
      for (let i = 1; i < voice.starts.length; i++) {
        const previous = voice.starts[i - 1];
        const current = voice.starts[i];
        if (previous === undefined || current === undefined) {
          throw new Error('Expected at least two starts');
        }
        expect(current).toBeGreaterThan(previous);
      }
      expect(voice.velocities.every((v) => v === undefined)).toBe(true);
    }
  });

  it('honors future requested times, bumps stale ones, and preserves velocity', () => {
    const { voice, synth } = makeVoice();

    const resolved = [
      triggerNoiseVoice(synth, '8n', 12, 0.5),
      triggerNoiseVoice(synth, '8n', 12.001, 0.25),
      triggerNoiseVoice(synth, '8n', 11),
      triggerNoiseVoice(synth, '8n', 14, 0.75),
    ];

    expect(voice.starts[0]).toBe(12);
    const bumpedFirst = voice.starts[1] ?? Number.NaN;
    const bumpedSecond = voice.starts[2] ?? Number.NaN;
    expect(bumpedFirst).toBeGreaterThan(12);
    expect(bumpedSecond).toBeGreaterThan(bumpedFirst);
    expect(voice.starts[3]).toBe(14);
    expect(resolved).toEqual(voice.starts);
    expect(voice.velocities).toEqual([0.5, 0.25, undefined, 0.75]);
  });

  it('tracks the audio clock when it advances between triggers', () => {
    const { voice, synth } = makeVoice();

    triggerNoiseVoice(synth, '16n');
    expect(voice.starts).toEqual([10]);

    tone.now.mockReturnValue(20);
    triggerNoiseVoice(synth, '16n');
    expect(voice.starts).toEqual([10, 20]);
  });
});
