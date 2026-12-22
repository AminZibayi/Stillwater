import type { AudioGraph, AudioState } from '@/audio/types';

/** Smoothly drives the Quiet Launch whisper-quiet electric propulsion synth and stern prop-wash bed. */
export function updateMotor(
  graph: AudioGraph,
  _state: AudioState,
  throttle: number,
  active: boolean,
): void {
  const clamped = Math.max(0, Math.min(1, throttle));
  if (active && clamped > 0.05) {
    const fundamental = 65 + clamped * 24;
    graph.motorOsc1.frequency.rampTo(fundamental, 0.18);
    graph.motorOsc2.frequency.rampTo(fundamental * 1.5, 0.18);
    graph.motorFilter.frequency.rampTo(140 + clamped * 220, 0.18);
    graph.motorGain.gain.rampTo(0.025 + clamped * 0.055, 0.18);
    graph.washFilter.frequency.rampTo(420 + clamped * 320, 0.18);
    graph.washGain.gain.rampTo(clamped * 0.048, 0.18);
  } else {
    graph.motorFilter.frequency.rampTo(95, 0.8);
    graph.motorGain.gain.rampTo(0, 0.8);
    graph.washGain.gain.rampTo(0, 0.8);
  }
}
