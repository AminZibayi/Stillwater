export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Appends `value` to `arr` only if not already present; returns true when added. */
export function addUnique(arr: string[], value: string): boolean {
  if (arr.includes(value)) return false;
  arr.push(value);
  return true;
}
