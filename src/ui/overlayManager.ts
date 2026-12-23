export type OverlayId =
  | 'none'
  | 'journal'
  | 'journal_reveal'
  | 'wardrobe'
  | 'bottle_letter'
  | 'settings'
  | 'help'
  | 'clock_popover'
  | 'weather_popover';

export type ActiveOverlayId = Exclude<OverlayId, 'none'>;

type OverlayListener = (next: OverlayId, prev: OverlayId) => void;

/**
 * Set-backed overlay state tracker supporting coexisting overlays (e.g., bottle letter
 * open alongside a drawer or dial popover) while preserving most-recent `current` semantics.
 */
export class OverlayManager {
  private readonly activeSet = new Set<ActiveOverlayId>();
  private readonly listeners = new Set<OverlayListener>();

  public get current(): OverlayId {
    let last: OverlayId = 'none';
    for (const id of this.activeSet) {
      last = id;
    }
    return last;
  }

  public has(id: ActiveOverlayId): boolean {
    return this.activeSet.has(id);
  }

  public isOpen(): boolean {
    return this.activeSet.size > 0;
  }

  public open(id: ActiveOverlayId): void {
    const prev = this.current;
    if (this.activeSet.has(id)) {
      if (prev === id) return;
      this.activeSet.delete(id);
    }
    this.activeSet.add(id);
    this.notify(this.current, prev);
  }

  public close(id?: OverlayId): void {
    if (this.activeSet.size === 0) return;
    const prev = this.current;
    if (!id || id === 'none') {
      this.activeSet.clear();
      this.notify('none', prev);
      return;
    }
    if (!this.activeSet.delete(id)) return;
    this.notify(this.current, prev);
  }

  public closeMany(ids: readonly ActiveOverlayId[]): void {
    if (this.activeSet.size === 0) return;
    const prev = this.current;
    let changed = false;
    for (const id of ids) {
      if (this.activeSet.delete(id)) {
        changed = true;
      }
    }
    if (changed) {
      this.notify(this.current, prev);
    }
  }

  public onChange(listener: OverlayListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(next: OverlayId, prev: OverlayId): void {
    for (const listener of this.listeners) {
      listener(next, prev);
    }
  }
}
