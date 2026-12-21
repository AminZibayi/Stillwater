export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function easeInOutCubic(t: number): number {
  const c = clamp(t, 0, 1);
  return c < 0.5 ? 4 * c * c * c : 1 - (-2 * c + 2) ** 3 / 2;
}

/** Appends `value` to `arr` only if not already present; returns true when added. */
export function addUnique(arr: string[], value: string): boolean {
  if (arr.includes(value)) return false;
  arr.push(value);
  return true;
}
