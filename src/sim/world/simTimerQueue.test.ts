import { describe, expect, it } from 'vitest';
import { SimTimerQueue } from './simTimerQueue';

describe('src/sim/world/SimTimerQueue', () => {
  it('pins: fires due timers in ascending dueAtSec order', () => {
    const q = new SimTimerQueue();
    q.schedule(3.0, '0,0', 'c');
    q.schedule(1.0, '0,0', 'a');
    q.schedule(2.0, '0,0', 'b');
    q.schedule(5.0, '0,0', 'future');

    const fired: string[] = [];
    q.drainDue(3.5, (item) => fired.push(item.lanternId));

    expect(fired).toEqual(['a', 'b', 'c']);
    expect(q.size).toBe(1);
  });
});
