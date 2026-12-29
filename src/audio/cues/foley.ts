import { getQuantizedTime } from '@/audio/scales';
import type { AudioGraph, AudioState } from '@/audio/types';
import * as Tone from 'tone';
import { positionPanner, triggerNoiseVoice } from './shared';

export function playWoodBump(
  graph: AudioGraph,
  _state: AudioState,
  wx: number,
  wz: number,
  intensity = 0.7,
): void {
  positionPanner(graph.bumpVoice.panner, wx, wz);
  graph.bumpVoice.synth.volume.value = -17 + Math.min(7, intensity * 7);
  graph.bumpVoice.synth.triggerAttackRelease('G2', '16n');
}

export function playReedRustle(
  graph: AudioGraph,
  _state: AudioState,
  wx: number,
  wz: number,
): void {
  const v = graph.reedPool.next();
  positionPanner(v.panner, wx, wz);
  triggerNoiseVoice(v.synth, '8n');
}

function playPaperBrush(graph: AudioGraph, _state: AudioState, wx: number, wz: number): void {
  const v = graph.paperPool.next();
  positionPanner(v.panner, wx, wz);
  triggerNoiseVoice(v.synth, '16n');
}

/** Spatial foley beats for the live gunwale reach, water lift, glass clink, and cork. */
export function playBottlePickupSequence(
  graph: AudioGraph,
  state: AudioState,
  wx: number,
  wz: number,
  beat: 'reach' | 'lift' | 'clink' | 'cork',
): void {
  if (beat === 'reach') {
    playWoodBump(graph, state, wx, wz, 0.18);
    playReedRustle(graph, state, wx, wz);
  } else if (beat === 'lift') {
    const v = graph.dripPool.next();
    positionPanner(v.panner, wx, wz);
    v.synth.triggerAttackRelease(520, 0.09, Tone.now(), 0.3);
  } else if (beat === 'clink') {
    const v = graph.plinkPool.next();
    positionPanner(v.panner, wx, wz);
    v.synth.triggerAttackRelease(820, 0.11, Tone.now(), 0.28);
  } else {
    playWoodBump(graph, state, wx, wz, 0.16);
  }
}

/** Filtered short pink-noise brush for the letter's paper unfurl. */
export function playPaperUnfold(
  graph: AudioGraph,
  state: AudioState,
  wx: number,
  wz: number,
): void {
  playPaperBrush(graph, state, wx, wz);
}

/** Short filtered paper fold with a muted wooden tuck at the letter close. */
export function playPaperFold(graph: AudioGraph, state: AudioState, wx: number, wz: number): void {
  playPaperBrush(graph, state, wx, wz);
  playWoodBump(graph, state, wx, wz, 0.12);
}

/** Soft pencil-on-paper rustle for Global Phenomena sightings (distinct from Stamps). */
export function playSketchbookRustle(
  graph: AudioGraph,
  state: AudioState,
  wx?: number,
  wz?: number,
): void {
  const listener = Tone.getListener();
  const targetX = wx ?? listener.positionX.value * 95;
  const targetZ = wz ?? listener.positionZ.value * 95;
  const v = graph.paperPool.next();
  positionPanner(v.panner, targetX, targetZ);
  const at = getQuantizedTime(state.pulseSec, 0.11);
  const startAt = triggerNoiseVoice(v.synth, '16n', at, 0.5);
  v.filter?.frequency.setValueAtTime(1650, startAt);
  triggerNoiseVoice(v.synth, '16n', startAt + 0.14, 0.32);
}

/** Short paper-air brush + muted wooden thump when the mote tucks into the Journal. */
export function playJournalTuck(
  graph: AudioGraph,
  state: AudioState,
  wx: number,
  wz: number,
): void {
  playPaperBrush(graph, state, wx, wz);
  playWoodBump(graph, state, wx, wz, 0.5);
}

/**
 * Multi-beat filtered noise sequence for the Organic Crumple Ball ceremony.
 * Fires 6 staggered `paperPool` crinkle bursts descending from `2800 Hz → 1700 Hz`
 * followed by a muted wood-bump tuck at settle.
 */
export function playPaperCrumpleSequence(
  graph: AudioGraph,
  state: AudioState,
  direction: 'close' | 'open',
  wx?: number,
  wz?: number,
): void {
  const listener = Tone.getListener();
  const targetX = wx ?? listener.positionX.value * 95;
  const targetZ = wz ?? listener.positionZ.value * 95;
  const baseAt = getQuantizedTime(state.pulseSec, 0.04);
  const offsets =
    direction === 'close' ? [0, 0.08, 0.17, 0.28, 0.41, 0.55] : [0, 0.07, 0.16, 0.27, 0.39];
  const freqs =
    direction === 'close' ? [2800, 2580, 2360, 2120, 1900, 1700] : [1750, 1980, 2240, 2500, 2740];

  for (let i = 0; i < offsets.length; i++) {
    const v = graph.paperPool.next();
    positionPanner(v.panner, targetX, targetZ);
    const startAt = triggerNoiseVoice(v.synth, '32n', baseAt + offsets[i], 0.42 - i * 0.03);
    v.filter?.frequency.setValueAtTime(freqs[i], startAt);
  }
  playWoodBump(graph, state, targetX, targetZ, direction === 'close' ? 0.22 : 0.14);
}

/**
 * Stage-timed 6-beat foley sequence for the Continuous Origami Boat ceremony:
 * crisp `paperPool` brushes aligned to each fold stage, a delicate pentatonic chime
 * on boat bloom (`~1.70s`), and a soft water-tuck bump at arrival.
 */
export function playOrigamiBoatSequence(
  graph: AudioGraph,
  state: AudioState,
  direction: 'close' | 'open',
  wx?: number,
  wz?: number,
): void {
  const listener = Tone.getListener();
  const targetX = wx ?? listener.positionX.value * 95;
  const targetZ = wz ?? listener.positionZ.value * 95;
  const baseAt = getQuantizedTime(state.pulseSec, 0.05);
  const offsets =
    direction === 'close'
      ? [0.05, 0.36, 0.46, 0.78, 1.08, 1.38, 1.62]
      : [0.04, 0.26, 0.52, 0.78, 1.02, 1.24];
  const freqs =
    direction === 'close'
      ? [2100, 2350, 2450, 1950, 2200, 2550, 1850]
      : [1850, 2150, 2400, 2200, 2000, 2300];

  for (let i = 0; i < offsets.length; i++) {
    const v = graph.paperPool.next();
    positionPanner(v.panner, targetX, targetZ);
    const startAt = triggerNoiseVoice(v.synth, '16n', baseAt + offsets[i], 0.36);
    v.filter?.frequency.setValueAtTime(freqs[i], startAt);
  }

  // Delicate pentatonic bloom chime when the origami skiff opens into water
  const chimeOffset = direction === 'close' ? 1.7 : 0.14;
  const plink = graph.plinkPool.next();
  positionPanner(plink.panner, targetX, targetZ);
  plink.synth.triggerAttackRelease(587.33, 0.24, baseAt + chimeOffset, 0.22);

  if (direction === 'close') {
    playWoodBump(graph, state, targetX, targetZ, 0.16);
  }
}
