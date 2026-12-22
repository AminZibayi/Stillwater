import { BEAT_SEC, getActiveScale, getQuantizedTime } from '@/audio/scales';
import type { AudioGraph, AudioState } from '@/audio/types';
import * as Tone from 'tone';
import { positionPanner } from './shared';

export function playFrogCroak(graph: AudioGraph, state: AudioState, wx: number, wz: number): void {
  const v = graph.frogPool.next();
  positionPanner(v.panner, wx, wz);
  const scale = getActiveScale(state.currentBiome);
  const noteA = scale.notes[0];
  const noteB = scale.notes[Math.random() < 0.5 ? 2 : 3];
  const freqA = Tone.Frequency(noteA).toFrequency() * 0.5;
  const freqB = Tone.Frequency(noteB).toFrequency() * 0.5;
  const at = getQuantizedTime(state.pulseSec, 0.11);
  v.synth.triggerAttackRelease(freqA, 0.11, at, 0.72);
  v.synth.triggerAttackRelease(freqB, 0.12, at + BEAT_SEC * 0.25, 0.6);
}

/** Subtle alert telegraph tone for Quiet Marsh wading heron (Stamp 07). */
export function playHeronCall(graph: AudioGraph, state: AudioState, wx: number, wz: number): void {
  positionPanner(graph.heronVoice.panner, wx, wz);
  const scale = getActiveScale(state.currentBiome);
  const hiFreq = Tone.Frequency(scale.notes[4]).toFrequency();
  const loFreq = Tone.Frequency(scale.notes[2]).toFrequency();
  const at = getQuantizedTime(state.pulseSec, 0.11);
  graph.heronVoice.synth.triggerAttackRelease(hiFreq, 0.22, at, 0.48);
  graph.heronVoice.synth.frequency.exponentialRampTo(loFreq, 0.22, at);
}
