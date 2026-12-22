/**
 * Fixed-capacity round-robin voice pool.
 * `next()` increments its cursor before resolving the voice, matching the
 * original `pool[index++ % pool.length]` semantics even if a caller throws.
 */
export class VoicePool<T> implements Iterable<T> {
  private cursor = 0;
  private readonly voices: T[] = [];

  public push(voice: T): void {
    this.voices.push(voice);
  }

  public next(): T {
    const index = this.cursor++ % this.voices.length;
    return this.voices[index] as T;
  }

  public get length(): number {
    return this.voices.length;
  }

  public [Symbol.iterator](): Iterator<T> {
    return this.voices[Symbol.iterator]();
  }
}
