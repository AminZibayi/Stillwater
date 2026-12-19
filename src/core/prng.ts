import alea from 'alea';

export class SeededRng {
  private readonly nextFloat: () => number;

  constructor(seed: string | number) {
    this.nextFloat = alea(String(seed));
  }

  public next(): number {
    return this.nextFloat();
  }

  public range(min: number, max: number): number {
    return min + this.nextFloat() * (max - min);
  }

  public int(minInclusive: number, maxExclusive: number): number {
    return Math.floor(this.range(minInclusive, maxExclusive));
  }
}
