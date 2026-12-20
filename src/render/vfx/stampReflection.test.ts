import { describe, expect, it, vi } from 'vitest';
import { type EvictableStampReflection, evictOverflowStampReflections } from './stampReflection';

function makeEntry(id: string, order: string[]): EvictableStampReflection & { id: string } {
  return {
    id,
    wx: 10,
    wz: 20,
    handoffFired: false,
    onHandoff: () => {
      order.push(`handoff:${id}`);
    },
    destroy: () => {
      order.push(`destroy:${id}`);
    },
  };
}

describe('evictOverflowStampReflections', () => {
  it('destroys GPU sprites before calling onHandoff and caps length at maxCount', () => {
    const order: string[] = [];
    const list = ['a', 'b', 'c', 'd', 'e'].map((id) => makeEntry(id, order));
    const removed: string[] = [];

    const evicted = evictOverflowStampReflections(
      list,
      (entry) => {
        removed.push(entry.id);
        order.push(`remove:${entry.id}`);
      },
      4,
    );

    expect(evicted).toBe(1);
    expect(list.map((e) => e.id)).toEqual(['b', 'c', 'd', 'e']);
    expect(removed).toEqual(['a']);
    expect(order).toEqual(['remove:a', 'destroy:a', 'handoff:a']);
  });

  it('still removes and destroys sprites when onHandoff throws', () => {
    const destroy = vi.fn();
    const remove = vi.fn();
    const list: EvictableStampReflection[] = [
      {
        wx: 0,
        wz: 0,
        handoffFired: false,
        onHandoff: () => {
          throw new Error('handoff boom');
        },
        destroy,
      },
      {
        wx: 0,
        wz: 0,
        handoffFired: false,
        onHandoff: vi.fn(),
        destroy: vi.fn(),
      },
    ];

    expect(() => evictOverflowStampReflections(list, remove, 1)).toThrow('handoff boom');
    expect(remove).toHaveBeenCalledTimes(1);
    expect(destroy).toHaveBeenCalledTimes(1);
  });
});
