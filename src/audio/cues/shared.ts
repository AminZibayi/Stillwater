import type * as Tone from 'tone';

export function positionPanner(panner: Tone.Panner3D, wx: number, wz: number): void {
  panner.positionX.value = wx / 95;
  panner.positionY.value = 0;
  panner.positionZ.value = wz / 95;
}
