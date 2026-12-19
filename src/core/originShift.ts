export interface OriginShiftable {
  shiftOrigin(dx: number, dz: number): void;
}

export class OriginShiftRegistry {
  private readonly targets = new Set<OriginShiftable>();

  public register(target: OriginShiftable): () => void {
    this.targets.add(target);
    return () => this.targets.delete(target);
  }

  public shiftAll(dx: number, dz: number): void {
    for (const target of this.targets) {
      target.shiftOrigin(dx, dz);
    }
  }
}
