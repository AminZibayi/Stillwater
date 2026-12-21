import { describe, expect, it, vi } from 'vitest';
import { type SimEvent, SimEventQueue } from './worldEvents';

describe('SimEventQueue', () => {
  it('drains queued events in insertion order and empties the queue', () => {
    const queue = new SimEventQueue();
    const a: SimEvent = { kind: 'dragonflyPerched' };
    const b: SimEvent = { kind: 'frogLeaped', x: 12, z: -4 };
    queue.push(a);
    queue.push(b);

    expect(queue.size).toBe(2);
    const seen: SimEvent[] = [];
    queue.drain((event) => seen.push(event));

    expect(seen).toEqual([a, b]);
    expect(queue.size).toBe(0);
  });

  it('does not deliver events pushed while draining', () => {
    const queue = new SimEventQueue();
    const handler = vi.fn((event: SimEvent) => {
      if (event.kind === 'dragonflyPerched') {
        queue.push({ kind: 'fishBreached', x: 1, z: 2 });
      }
    });
    queue.push({ kind: 'dragonflyPerched' });

    queue.drain(handler);

    expect(handler).toHaveBeenCalledTimes(1);
    expect(queue.size).toBe(1);
  });

  it('clear discards pending events', () => {
    const queue = new SimEventQueue();
    queue.push({ kind: 'dragonflyPerched' });
    queue.clear();
    expect(queue.size).toBe(0);
  });
});
