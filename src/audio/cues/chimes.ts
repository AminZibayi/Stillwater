import { CHIME_TIMBRE_CONFIGS } from '@/audio/chimeTimbres';
import { BAR_BEATS, BEAT_SEC, getActiveScale, getQuantizedTime } from '@/audio/scales';
import type { AudioGraph, AudioState, ChimeTimbre } from '@/audio/types';
import type { ShrineActType } from '@/content/biomes';
import * as Tone from 'tone';
import { positionPanner } from './shared';

export function applyChimeTimbre(
  graph: AudioGraph,
  state: AudioState,
  timbre: ChimeTimbre,
  initialized: boolean,
): void {
  state.activeTimbre = timbre;
  if (!initialized) return;
  const cfg = CHIME_TIMBRE_CONFIGS[timbre];
  for (const v of graph.chimePool) {
    v.synth.set({
      oscillator: { type: cfg.oscillatorType },
      envelope: {
        attack: cfg.attack,
        decay: cfg.decay,
        sustain: cfg.sustain,
        release: cfg.release,
      },
    });
  }
}

export function setRegionAwakeningRatio(
  graph: AudioGraph,
  state: AudioState,
  ratio: number,
  initialized: boolean,
): void {
  const clamped = Math.max(0, Math.min(1, ratio));
  state.regionAwakeningRatio = clamped;
  if (!initialized) return;
  // Layer 0 (drone) stays subtly warm and breathes slightly richer as the region awakens
  graph.droneGain.gain.rampTo(0.04 + clamped * 0.035, 1.4);
  // Layer 1 (sparse pulse-locked plucks) scales smoothly with awakening ratio
  graph.pluckGain.gain.rampTo(clamped > 0 ? 0.25 + clamped * 0.75 : 0, 0.9);
}

export function updateAmbientMusic(graph: AudioGraph, state: AudioState, dt: number): void {
  const activeScale = getActiveScale(state.currentBiome);

  // Layer 1 (Stirring): Pulse-locked sparse plucked harmonic intervals on 66 BPM bar subdivisions
  if (state.regionAwakeningRatio > 0) {
    const halfBeatStep = Math.floor(state.pulseSec / (BEAT_SEC * 2));
    if (halfBeatStep !== state.lastPluckStep) {
      state.lastPluckStep = halfBeatStep;
      if (Math.random() < 0.45 + state.regionAwakeningRatio * 0.35) {
        const noteA = activeScale.notes[Math.floor(Math.random() * 5)];
        const noteB = activeScale.notes[2 + Math.floor(Math.random() * 4)];
        const at = getQuantizedTime(state.pulseSec, 0.11);
        const vel = 0.22 + state.regionAwakeningRatio * 0.3;
        graph.pluckSynth.triggerAttackRelease(noteA, '2n', at, vel);
        if (Math.random() < 0.55) {
          graph.pluckSynth.triggerAttackRelease(noteB, '2n', at + BEAT_SEC, vel * 0.72);
        }
      }
    }
  }

  // Layer 2 / Ambient: Sparse evolving airy pad swells voiced in active Water's modal scale
  state.padTimer -= dt;
  if (state.padTimer <= 0) {
    const isAwakened = state.regionAwakeningRatio > 0.6;
    const voicings = activeScale.padVoicings;
    const chord = voicings[Math.floor(Math.random() * voicings.length)];
    const moodVel = state.themeMood === 'dawn' ? 0.52 : state.themeMood === 'jade' ? 0.48 : 0.42;
    const swellVel = isAwakened ? moodVel * 1.18 : moodVel * 0.75;
    graph.padSynth.triggerAttackRelease(
      [...chord],
      6.2,
      getQuantizedTime(state.pulseSec, 0.11),
      swellVel,
    );
    state.padTimer = isAwakened ? 9.0 + Math.random() * 4.5 : 11.5 + Math.random() * 5.5;
  }
}

export function playChime(
  graph: AudioGraph,
  state: AudioState,
  wx: number,
  wz: number,
  pitchIdx?: number,
): void {
  const v = graph.chimePool.next();
  positionPanner(v.panner, wx, wz);
  const scale = getActiveScale(state.currentBiome);
  const idx =
    pitchIdx !== undefined
      ? Math.abs(pitchIdx) % scale.notes.length
      : Math.floor(Math.random() * scale.notes.length);
  const baseFreq = Tone.Frequency(scale.notes[idx]).toFrequency();
  const cfg = CHIME_TIMBRE_CONFIGS[state.activeTimbre];
  const notes = cfg.partials.length === 2 ? v.notes2 : v.notes3;
  for (let i = 0; i < cfg.partials.length; i++) {
    notes[i] = baseFreq * cfg.partials[i];
  }
  const at = getQuantizedTime(state.pulseSec, 0.11);
  v.synth.triggerAttackRelease(notes, cfg.duration, at);

  // Layer 2 (Awakened): soft harmonizing third/fifth response on the off-beat
  if (state.regionAwakeningRatio > 0.6) {
    const thirdIdx = (idx + 2) % scale.notes.length;
    const fifthIdx = (idx + 3) % scale.notes.length;
    const respNote = Math.random() < 0.5 ? scale.notes[thirdIdx] : scale.notes[fifthIdx];
    graph.harmonySynth.triggerAttackRelease(respNote, 1.8, at + BEAT_SEC * 0.5, 0.35);
  }
}

/** Plays a gentle ethereal chime ping panned in 3D as a soft spatial navigation beacon. */
export function playSpatialBeacon(
  graph: AudioGraph,
  state: AudioState,
  wx: number,
  wz: number,
  pitchIdx?: number,
): void {
  const v = graph.chimePool.next();
  positionPanner(v.panner, wx, wz);
  const scale = getActiveScale(state.currentBiome);
  const idx =
    pitchIdx !== undefined
      ? Math.abs(pitchIdx) % scale.notes.length
      : 5 + Math.floor(Math.random() * 4);
  const baseFreq = Tone.Frequency(scale.notes[idx]).toFrequency();
  v.notes2[0] = baseFreq;
  v.notes2[1] = baseFreq * 2;
  v.synth.triggerAttackRelease(v.notes2, 1.4, getQuantizedTime(state.pulseSec, 0.11), 0.25);
}

/** Plays a warm modal pentatonic chord swell panned in 3D for completed rituals & blooms. */
export function playChordSwell(graph: AudioGraph, state: AudioState, wx: number, wz: number): void {
  const v = graph.swellPool.next();
  positionPanner(v.panner, wx, wz);
  const scale = getActiveScale(state.currentBiome);
  v.synth.triggerAttackRelease([...scale.chord], 2.4, getQuantizedTime(state.pulseSec, 0.11), 0.65);
}

/** Soft harmonic dyad shimmer when a stamp watermark blooms on the water. */
export function playWaterStampShimmer(
  graph: AudioGraph,
  state: AudioState,
  wx: number,
  wz: number,
): void {
  const v = graph.chimePool.next();
  positionPanner(v.panner, wx, wz);
  const scale = getActiveScale(state.currentBiome);
  v.notes2[0] = Tone.Frequency(scale.notes[5]).toFrequency();
  v.notes2[1] = Tone.Frequency(scale.notes[scale.notes.length - 1]).toFrequency();
  v.synth.triggerAttackRelease(v.notes2, 1.02, getQuantizedTime(state.pulseSec, 0.11), 0.14);
}

/**
 * Purely non-verbal shrine inspection cue: a hollow damped bronze tap for
 * `acoustic`, a warm low wooden/amber shimmer for `offering`, and a soft
 * filtered water-hush glass swell for `stillness` — spatialized through the
 * shared HRTF voice pool.
 */
export function playShrineInspection(
  graph: AudioGraph,
  state: AudioState,
  wx: number,
  wz: number,
  shrineAct: ShrineActType,
): void {
  const v = graph.chimePool.next();
  positionPanner(v.panner, wx, wz);
  const scale = getActiveScale(state.currentBiome);
  const at = getQuantizedTime(state.pulseSec, 0.11);
  if (shrineAct === 'acoustic') {
    const baseFreq = Tone.Frequency(scale.notes[0]).toFrequency();
    v.notes2[0] = baseFreq;
    v.notes2[1] = baseFreq * 2.76;
    v.synth.triggerAttackRelease(v.notes2, 0.55, at, 0.3);
  } else if (shrineAct === 'offering') {
    const baseFreq = Tone.Frequency(scale.notes[2]).toFrequency() * 0.5;
    v.notes2[0] = baseFreq;
    v.notes2[1] = baseFreq * 2;
    v.synth.triggerAttackRelease(v.notes2, 1.2, at, 0.22);
  } else {
    v.notes2[0] = Tone.Frequency(scale.notes[4]).toFrequency();
    v.notes2[1] = Tone.Frequency(scale.notes[5]).toFrequency();
    v.synth.triggerAttackRelease(v.notes2, 1.8, at, 0.14);
  }
}

/** Brass buoy 1-2-3-[rest] rhythmic toll on the 66 BPM pulse. */
export function playBuoyToll(
  graph: AudioGraph,
  state: AudioState,
  wx: number,
  wz: number,
  beatIndex: number,
): void {
  const step = ((Math.floor(beatIndex) % BAR_BEATS) + BAR_BEATS) % BAR_BEATS;
  if (step === 3) return;
  positionPanner(graph.buoyVoice.panner, wx, wz);
  const scale = getActiveScale(state.currentBiome);
  const degreeIdx = step === 0 ? 0 : step === 1 ? 3 : 2;
  const baseFreq = Tone.Frequency(scale.notes[degreeIdx]).toFrequency();
  const at = getQuantizedTime(state.pulseSec, 0.11);
  const vel = step === 0 ? 0.62 : 0.44;
  graph.buoyVoice.synth.triggerAttackRelease([baseFreq, baseFreq * 2.01], 1.35, at, vel);
}

/** Root / fifth / octave resonant post tone for Whispering Reeds Stamp 01. */
export function playReedPostNote(
  graph: AudioGraph,
  state: AudioState,
  wx: number,
  wz: number,
  degreeIdx: 0 | 1 | 2,
): void {
  const v = graph.chimePool.next();
  positionPanner(v.panner, wx, wz);
  const scale = getActiveScale(state.currentBiome);
  const noteIndex = degreeIdx === 0 ? 0 : degreeIdx === 1 ? 3 : 5;
  const baseFreq = Tone.Frequency(scale.notes[noteIndex]).toFrequency();
  v.notes2[0] = baseFreq;
  v.notes2[1] = baseFreq * 2;
  v.synth.triggerAttackRelease(v.notes2, 1.6, getQuantizedTime(state.pulseSec, 0.11), 0.58);
}

/** Warm ascending paper-lantern replenish chime. */
export function playLanternRefill(
  graph: AudioGraph,
  state: AudioState,
  wx: number,
  wz: number,
): void {
  const v = graph.chimePool.next();
  positionPanner(v.panner, wx, wz);
  const scale = getActiveScale(state.currentBiome);
  const at = getQuantizedTime(state.pulseSec, 0.11);
  const n0 = Tone.Frequency(scale.notes[2]).toFrequency();
  const n1 = Tone.Frequency(scale.notes[4]).toFrequency();
  const n2 = Tone.Frequency(scale.notes[5]).toFrequency();
  v.synth.triggerAttackRelease(n0, 0.9, at, 0.38);
  v.synth.triggerAttackRelease(n1, 1.0, at + 0.08, 0.42);
  v.synth.triggerAttackRelease(n2, 1.35, at + 0.16, 0.5);
}

/** Rich cascading finale chord across all registers for Stamp 10 convergence. */
export function playConvergenceChord(
  graph: AudioGraph,
  state: AudioState,
  wx: number,
  wz: number,
): void {
  const scale = getActiveScale(state.currentBiome);
  const at = getQuantizedTime(state.pulseSec, 0.11);
  const swell = graph.swellPool.next();
  positionPanner(swell.panner, wx, wz);
  swell.synth.triggerAttackRelease([scale.root, ...scale.chord], 4.8, at, 0.78);

  const chime = graph.chimePool.next();
  positionPanner(chime.panner, wx, wz);
  scale.notes.forEach((note, i) => {
    const freq = Tone.Frequency(note).toFrequency();
    chime.synth.triggerAttackRelease(freq, 2.8, at + i * (BEAT_SEC * 0.25), 0.36 + i * 0.02);
  });

  graph.harmonySynth.triggerAttackRelease(
    [scale.notes[0], scale.notes[3], scale.notes[5]],
    5.2,
    at + BEAT_SEC * 0.5,
    0.55,
  );
}
