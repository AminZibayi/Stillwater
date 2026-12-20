import type { ActiveOverlayId, OverlayManager } from '../overlayManager';
import type { UiController } from './types';

export interface DrawerDomTarget {
  element: HTMLElement;
  backdrop?: HTMLElement | null;
  trigger?: HTMLElement | null;
}

/**
 * Coordinates mutually exclusive drawer overlays (`settings`, `help`, `wardrobe`, `journal`)
 * through `OverlayManager`, keeping `.open` classes and `aria-expanded` in sync.
 */
export class DrawerController implements UiController {
  private readonly drawers = new Map<ActiveOverlayId, DrawerDomTarget>();

  constructor(private readonly overlays: OverlayManager) {}

  public register(id: ActiveOverlayId, target: DrawerDomTarget): void {
    this.drawers.set(id, target);
  }

  public isOpen(id: ActiveOverlayId): boolean {
    return this.overlays.has(id);
  }

  public open(id: ActiveOverlayId): void {
    const target = this.drawers.get(id);
    if (!target) return;
    this.closeAll();
    this.overlays.open(id);
    target.element.classList.add('open');
    target.backdrop?.classList.add('open');
    target.trigger?.setAttribute('aria-expanded', 'true');
  }

  public close(id: ActiveOverlayId): void {
    const target = this.drawers.get(id);
    if (!target) return;
    this.overlays.close(id);
    target.element.classList.remove('open');
    target.backdrop?.classList.remove('open');
    target.trigger?.setAttribute('aria-expanded', 'false');
  }

  public toggle(id: ActiveOverlayId, force?: boolean): boolean {
    const next = force ?? !this.isOpen(id);
    if (next) {
      this.open(id);
    } else {
      this.close(id);
    }
    return next;
  }

  public closeAll(): void {
    for (const id of this.drawers.keys()) {
      this.close(id);
    }
  }

  public dispose(): void {
    this.closeAll();
    this.drawers.clear();
  }
}
