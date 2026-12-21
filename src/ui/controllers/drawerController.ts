import type { ActiveOverlayId, OverlayManager } from '@/ui/overlayManager';
import gsap from 'gsap';
import { prefersReducedMotion } from './hudDom';
import type { UiController } from './types';

export interface DrawerTween {
  from: gsap.TweenVars;
  to: gsap.TweenVars;
}

export interface DrawerConfig {
  element: HTMLElement;
  backdrop?: HTMLElement | null;
  trigger?: HTMLElement | null;
  /** Whether the live open-state class is `open` (default) or `is-open`. */
  openClass?: 'open' | 'is-open';
  backdropOpenClass?: string;
  triggerActiveClass?: string | null;
  /** When true, toggles `aria-hidden` on the drawer element itself. */
  ariaHidden?: boolean;
  tween?: DrawerTween;
  onOpen?: () => void;
  onClose?: () => void;
}

export type DrawerDomTarget = DrawerConfig;

/**
 * Coordinates mutually exclusive drawer overlays (`settings`, `help`, `wardrobe`, `journal`)
 * through `OverlayManager`, keeping open classes, trigger classes, `aria-expanded` /
 * `aria-hidden`, optional GSAP transitions, and reduced-motion behavior in sync.
 */
export class DrawerController implements UiController {
  private readonly drawers = new Map<ActiveOverlayId, DrawerDomTarget>();

  constructor(
    private readonly overlays: OverlayManager,
    private readonly reducedMotion: () => boolean = prefersReducedMotion,
  ) {}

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
    this.applyOpenState(target, true);
    if (target.tween && !this.reducedMotion()) {
      gsap.fromTo(target.element, target.tween.from, target.tween.to);
    }
    target.onOpen?.();
  }

  public close(id: ActiveOverlayId): void {
    const target = this.drawers.get(id);
    if (!target) return;
    const wasOpen = this.overlays.has(id);
    this.overlays.close(id);
    this.applyOpenState(target, false);
    if (wasOpen) {
      target.onClose?.();
    }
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

  private applyOpenState(target: DrawerConfig, open: boolean): void {
    const openClass = target.openClass ?? 'open';
    target.element.classList.toggle(openClass, open);
    target.backdrop?.classList.toggle(target.backdropOpenClass ?? 'open', open);
    target.trigger?.setAttribute('aria-expanded', String(open));
    if (target.triggerActiveClass) {
      target.trigger?.classList.toggle(target.triggerActiveClass, open);
    }
    if (target.ariaHidden) {
      target.element.setAttribute('aria-hidden', String(!open));
    }
  }
}
