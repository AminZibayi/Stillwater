export const MAX_WATER_STAMP_REFLECTIONS = 4;

export interface EvictableStampReflection {
  wx: number;
  wz: number;
  handoffFired: boolean;
  onHandoff: (wx: number, wz: number) => void;
  destroy: () => void;
}

/**
 * Evicts oldest stamp reflections beyond `maxCount`, always destroying GPU sprites
 * BEFORE invoking `onHandoff` so throwing or re-entrant callbacks cannot leak sprites.
 */
export function evictOverflowStampReflections<T extends EvictableStampReflection>(
  reflections: T[],
  removeFromLayer: (entry: T) => void,
  maxCount = MAX_WATER_STAMP_REFLECTIONS,
): number {
  let evicted = 0;
  while (reflections.length > maxCount) {
    const oldest = reflections.shift();
    if (!oldest) break;
    removeFromLayer(oldest);
    oldest.destroy();
    evicted++;
    if (!oldest.handoffFired) {
      oldest.handoffFired = true;
      oldest.onHandoff(oldest.wx, oldest.wz);
    }
  }
  return evicted;
}
