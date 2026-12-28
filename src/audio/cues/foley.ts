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
