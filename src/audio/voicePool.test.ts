import { describe, expect, it } from 'vitest';
import { VoicePool } from './voicePool';

describe('src/audio/VoicePool', () => {
  it('returns voices in exact round-robin order', () => {
    const pool = new VoicePool<string>();
    pool.push('a');
    pool.push('b');
    pool.push('c');

    expect(pool.length).toBe(3);
    expect([pool.next(), pool.next(), pool.next(), pool.next(), pool.next()]).toEqual([
      'a',
      'b',
      'c',
      'a',
      'b',
    ]);
  });

  it('advances the cursor even when the selected voice throws', () => {
    const used: number[] = [];
    const pool = new VoicePool<number>();
    // Characterize cursor-before-use semantics by advancing via next and throwing after selection.
    pool.push(0);
    pool.push(1);
    const selectThenThrow = (): void => {
      const voice = pool.next();
      used.push(voice);
      throw new Error(`boom ${voice}`);
    };

    expect(() => selectThenThrow()).toThrow('boom 0');
    expect(() => selectThenThrow()).toThrow('boom 1');
    expect(used).toEqual([0, 1]);
    // Next selection wraps to the first voice, proving both failed calls advanced the cursor.
    expect(pool.next()).toBe(0);
  });

  it('is iterable for origin shifts and timbre updates', () => {
    const pool = new VoicePool<number>();
    pool.push(10);
    pool.push(20);
    expect([...pool]).toEqual([10, 20]);
  });
});
