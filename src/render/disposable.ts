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
    const snapshot = this.items.splice(0, this.items.length);
    let firstError: unknown;
    let hasError = false;
    for (let i = snapshot.length - 1; i >= 0; i--) {
      const item = snapshot[i];
      if (typeof item.destroy === 'function') {
        try {
          item.destroy();
        } catch (err) {
          if (!hasError) {
            hasError = true;
            firstError = err;
          }
        }
      }
    }
    if (hasError) {
      throw firstError;
    }
  }
}
