import { describe, expect, it, vi } from 'vitest';
import type { AudioGraph, AudioState } from '@/audio/types';

vi.mock('tone', () => ({
  now: vi.fn(() => 1.0),
  getListener: vi.fn(() => ({
    positionX: { value: 1 },
    positionZ: { value: 2 },
  })),
}));

import { playOrigamiBoatSequence, playPaperCrumpleSequence } from './foley';

function makeFoleyGraph() {
  const triggerNoise = vi.fn();
  const setFreq = vi.fn();
  const triggerPlink = vi.fn();
  const triggerBump = vi.fn();
  const setPos = vi.fn();

  const makePool = (trigger: ReturnType<typeof vi.fn>) => {
    const voice = {
      panner: {
        positionX: { value: 0, setValueAtTime: setPos },
        positionY: { value: 0, setValueAtTime: setPos },
        positionZ: { value: 0, setValueAtTime: setPos },
      },
      synth: {
        volume: { value: 0 },
        triggerAttackRelease: trigger,
      },
      filter: {
        frequency: { setValueAtTime: setFreq },
      },
    };
    return { next: () => voice };
  };

  const graph = {
    paperPool: makePool(triggerNoise),
    plinkPool: makePool(triggerPlink),
    bumpVoice: {
      panner: {
        positionX: { value: 0, setValueAtTime: setPos },
        positionY: { value: 0, setValueAtTime: setPos },
        positionZ: { value: 0, setValueAtTime: setPos },
      },
      synth: {
        volume: { value: 0 },
        triggerAttackRelease: triggerBump,
      },
    },
  } as unknown as AudioGraph;

  const state = { pulseSec: 0 } as AudioState;
  return { graph, state, triggerNoise, setFreq, triggerPlink, triggerBump };
}

describe('paper motion foley cues', () => {
  it('schedules 6 descending crinkle bursts and a wood bump for crumple close', () => {
    const { graph, state, triggerNoise, setFreq, triggerBump } = makeFoleyGraph();
    playPaperCrumpleSequence(graph, state, 'close', 100, 200);

    expect(triggerNoise).toHaveBeenCalledTimes(6);
    expect(setFreq).toHaveBeenCalledTimes(6);
    expect(setFreq.mock.calls[0][0]).toBeGreaterThan(setFreq.mock.calls[5][0]);
    expect(triggerBump).toHaveBeenCalledTimes(1);
  });

  it('schedules stage-timed brushes, bloom chime, and tuck bump for origami close', () => {
    const { graph, state, triggerNoise, triggerPlink, triggerBump } = makeFoleyGraph();
    playOrigamiBoatSequence(graph, state, 'close', 120, 240);

    expect(triggerNoise).toHaveBeenCalledTimes(7);
    expect(triggerPlink).toHaveBeenCalledTimes(1);
    expect(triggerBump).toHaveBeenCalledTimes(1);
  });
});
