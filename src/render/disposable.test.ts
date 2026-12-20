import { describe, expect, it, vi } from 'vitest';
import { DisposableBag } from './disposable';

describe('src/render/DisposableBag', () => {
  it('destroys registered resources in LIFO order and clears the bag', () => {
    const bag = new DisposableBag();
    const order: string[] = [];
    bag.add({ destroy: vi.fn(() => order.push('first')) });
    bag.add({ destroy: vi.fn(() => order.push('second')) });

    expect(bag.size).toBe(2);
    bag.disposeAll();
    expect(order).toEqual(['second', 'first']);
    expect(bag.size).toBe(0);
  });
});
