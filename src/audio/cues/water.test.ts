import type * as Tone from 'tone';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const tone = vi.hoisted(() => ({
  now: vi.fn(() => 10),
}));

vi.mock('tone', () => ({
  now: tone.now,
}));

import type { AudioGraph, AudioState } from '@/audio/types';
import { playOarCatch } from './water';

/** Test double that enforces Tone.Source.start's strictly-increasing start-time assertion. */
class StrictNoiseSynth {
  public readonly starts: number[] = [];

  public triggerAttackRelease(_duration: unknown, time: number): void {
    const last = this.starts[this.starts.length - 1];
    if (last !== undefined && time <= last) {
      throw new Error('Start time must be strictly greater than previous start time');
    }
    this.starts.push(time);
  }
}

describe('playOarCatch envelope alignment', () => {
  beforeEach(() => {
    tone.now.mockReset();
    tone.now.mockReturnValue(10);
  });

  it('schedules the filter sweep on the bumped voice start during rapid pool wraps', () => {
    const voices = Array.from({ length: 3 }, () => new StrictNoiseSynth());
    const setValueAtTime = vi.fn();
    const rampTo = vi.fn();
    const panner = { positionX: { value: 0 }, positionY: { value: 0 }, positionZ: { value: 0 } };
    let nextIndex = 0;

    const graph = {
      catchPool: {
        next: () => {
          const voice = voices[nextIndex % voices.length];
          if (!voice) throw new Error('Expected pooled catch voice');
          nextIndex++;
          return {
            panner,
            filter: { frequency: { setValueAtTime, rampTo } },
            synth: voice as unknown as Tone.NoiseSynth,
          };
        },
      },
    } as unknown as AudioGraph;

    // Three full wraps at one audio-clock instant force every retrigger to bump forward.
    for (let i = 0; i < 9; i++) {
      playOarCatch(graph, {} as AudioState, 0, 0);
      const voice = voices[i % voices.length];
      const start = voice?.starts.at(-1);
      const setAt = setValueAtTime.mock.calls.at(-1)?.[1];
      const rampAt = rampTo.mock.calls.at(-1)?.[2];
      if (start === undefined || typeof setAt !== 'number' || typeof rampAt !== 'number') {
        throw new Error('Expected voice start and filter schedule timestamps');
      }
      expect(setAt).toBe(start);
      expect(rampAt).toBe(start);
    }

    for (const voice of voices) {
      expect(voice.starts).toHaveLength(3);
      const [first, second, third] = voice.starts;
      if (first === undefined || second === undefined || third === undefined) {
        throw new Error('Expected three starts per voice');
      }
      expect(first).toBe(10);
      expect(second).toBeGreaterThan(first);
      expect(third).toBeGreaterThan(second);
    }
  });
});
