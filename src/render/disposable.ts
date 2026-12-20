export interface Destroyable {
  destroy: (options?: unknown) => void;
}

/** Tracks GPU/Pixi resources (filters, graphics, textures) for deterministic LIFO disposal. */
export class DisposableBag {
  private readonly items: Destroyable[] = [];

  public add<T extends Destroyable>(item: T): T {
    this.items.push(item);
    return item;
  }

  public get size(): number {
    return this.items.length;
  }

  public disposeAll(): void {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      if (typeof item.destroy === 'function') {
        item.destroy();
      }
    }
    this.items.length = 0;
  }
}
