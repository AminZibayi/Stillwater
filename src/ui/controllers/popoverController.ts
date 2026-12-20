import type { UiController } from './types';

export type DialPopoverKind = 'clock' | 'weather';

/** Coordinates the clock and weather dial popovers so at most one popover stays open. */
export class PopoverController implements UiController {
  private active: DialPopoverKind | null = null;
  private localMode = false;

  constructor(
    private readonly elements: {
      clock: HTMLElement | null;
      weather: HTMLElement | null;
      onOpen?: (kind: DialPopoverKind, local: boolean) => void;
      onClose?: (kind: DialPopoverKind) => void;
    },
  ) {}

  public get current(): DialPopoverKind | null {
    return this.active;
  }

  public get isLocal(): boolean {
    return this.localMode;
  }

  public toggle(kind: DialPopoverKind, local: boolean): DialPopoverKind | null {
    if (this.active === kind && this.localMode === local) {
      this.closeAll();
      return null;
    }
    this.closeAll();
    this.active = kind;
    this.localMode = local;
    const el = this.elements[kind];
    el?.classList.add('open');
    this.elements.onOpen?.(kind, local);
    return kind;
  }

  public closeAll(): void {
    const prev = this.active;
    this.active = null;
    this.localMode = false;
    this.elements.clock?.classList.remove('open');
    this.elements.weather?.classList.remove('open');
    if (prev) {
      this.elements.onClose?.(prev);
    }
  }

  public dispose(): void {
    this.closeAll();
  }
}
