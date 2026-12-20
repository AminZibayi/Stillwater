export type OverlayId =
  | 'none'
  | 'journal'
  | 'wardrobe'
  | 'bottle_letter'
  | 'settings'
  | 'help'
  | 'chart'
  | 'scenario_modal'
  | 'clock_popover'
  | 'weather_popover';

type OverlayListener = (next: OverlayId, prev: OverlayId) => void;

/** Explicit finite state machine for mutually-exclusive HUD overlays. */
export class OverlayManager {
  private active: OverlayId = 'none';
  private readonly listeners = new Set<OverlayListener>();

  public get current(): OverlayId {
    return this.active;
  }

  public isOpen(): boolean {
    return this.active !== 'none';
  }

  public open(id: Exclude<OverlayId, 'none'>): void {
    if (this.active === id) return;
    const prev = this.active;
    this.active = id;
    for (const listener of this.listeners) {
      listener(id, prev);
    }
  }

  public close(id?: OverlayId): void {
    if (this.active === 'none') return;
    if (id && this.active !== id) return;
    const prev = this.active;
    this.active = 'none';
    for (const listener of this.listeners) {
      listener('none', prev);
    }
  }

  public onChange(listener: OverlayListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
