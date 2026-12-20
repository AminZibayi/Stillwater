import type { UiController } from './types';

export interface UnlockRitualControllerTask<TPayload extends { dedupeKey?: string }> {
  payload: TPayload;
  start: (complete: () => void, receive: () => void) => void;
}

export interface UnlockRitualControllerDeps {
  isOverlayOpen: () => boolean;
  onReceiveInJournal: () => void;
  prefersReducedMotion?: () => boolean;
  watchdogMs?: number;
  reducedMotionHoldMs?: number;
}

/**
 * FIFO unlock-ritual queue with overlay gating, dedupe keys, reduced-motion shortcut,
 * and a single-settle watchdog so hidden tabs never deadlock or double-fire journal receipts.
 */
export class UnlockRitualController<TPayload extends { dedupeKey?: string }>
  implements UiController
{
  private readonly queue: Array<UnlockRitualControllerTask<TPayload>> = [];
  private readonly seenKeys = new Set<string>();
  private active = false;
  private pumpTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly watchdogMs: number;
  private readonly reducedMotionHoldMs: number;

  constructor(private readonly deps: UnlockRitualControllerDeps) {
    this.watchdogMs = deps.watchdogMs ?? 6000;
    this.reducedMotionHoldMs = deps.reducedMotionHoldMs ?? 900;
  }

  public enqueue(
    payload: TPayload,
    start: (complete: () => void, receive: () => void) => void,
  ): void {
    if (payload.dedupeKey) {
      if (this.seenKeys.has(payload.dedupeKey)) return;
      this.seenKeys.add(payload.dedupeKey);
    }
    this.queue.push({ payload, start });
    this.schedulePump();
  }

  public schedulePump(): void {
    if (this.pumpTimer !== null) {
      globalThis.clearTimeout(this.pumpTimer);
    }
    this.pumpTimer = globalThis.setTimeout(() => {
      this.pumpTimer = null;
      this.pump();
    }, 0);
  }

  public dispose(): void {
    if (this.pumpTimer !== null) {
      globalThis.clearTimeout(this.pumpTimer);
      this.pumpTimer = null;
    }
    this.queue.length = 0;
    this.active = false;
  }

  private pump(): void {
    if (this.active || this.queue.length === 0 || this.deps.isOverlayOpen()) return;
    const task = this.queue.shift();
    if (!task) return;
    this.active = true;

    let completed = false;
    let received = false;
    let watchdogTimer: ReturnType<typeof setTimeout> | null = null;

    const receiveOnce = (): void => {
      if (received) return;
      received = true;
      this.deps.onReceiveInJournal();
    };

    const complete = (): void => {
      if (completed) return;
      completed = true;
      if (watchdogTimer !== null) {
        globalThis.clearTimeout(watchdogTimer);
        watchdogTimer = null;
      }
      this.active = false;
      this.schedulePump();
    };

    watchdogTimer = globalThis.setTimeout(() => {
      if (!completed) {
        receiveOnce();
        complete();
      }
    }, this.watchdogMs);

    const reduced =
      this.deps.prefersReducedMotion?.() ??
      (typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    if (reduced) {
      receiveOnce();
      globalThis.setTimeout(complete, this.reducedMotionHoldMs);
    } else {
      task.start(complete, receiveOnce);
    }
  }
}
