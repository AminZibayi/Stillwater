import * as Tone from 'tone';

/**
 * Minimum spacing between start times on one pooled `Tone.NoiseSynth` voice.
 * Clears a WebAudio render quantum while staying imperceptible in a splash/rustle burst.
 */
const NOISE_VOICE_RETRIGGER_GAP_SEC = 0.008;
const lastNoiseStartSec = new WeakMap<Tone.NoiseSynth, number>();

export function positionPanner(panner: Tone.Panner3D, wx: number, wz: number): void {
  panner.positionX.value = wx / 95;
  panner.positionY.value = 0;
  panner.positionZ.value = wz / 95;
}

/**
 * Triggers a pooled noise voice at a strictly increasing timestamp.
 *
 * `Tone.NoiseSynth` restarts its internal `Tone.Noise` source on every attack, and
 * `Tone.Source.start` throws if a voice is retriggered at (or before) its previous start
 * time. A burst that wraps the round-robin pool inside one audio-clock quantum would
 * otherwise throw out of the simulation drain and stop the game's ticker.
 *
 * Returns the resolved start timestamp so companion envelopes (e.g. a filter sweep)
 * can schedule themselves on the exact same beat when a burst bumps the voice forward.
 */
export function triggerNoiseVoice(
  synth: Tone.NoiseSynth,
  duration: Tone.Unit.Time,
  requestedTimeSec?: number,
  velocity?: number,
): number {
  const now = Tone.now();
  const previous = lastNoiseStartSec.get(synth);
  const earliest =
    previous === undefined ? now : Math.max(now, previous + NOISE_VOICE_RETRIGGER_GAP_SEC);
  const at = requestedTimeSec === undefined ? earliest : Math.max(earliest, requestedTimeSec);
  lastNoiseStartSec.set(synth, at);
  if (velocity === undefined) {
    synth.triggerAttackRelease(duration, at);
  } else {
    synth.triggerAttackRelease(duration, at, velocity);
  }
  return at;
}
