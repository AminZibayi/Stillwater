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
  private generation = 0;
  private pumpTimer: ReturnType<typeof setTimeout> | null = null;
  private watchdogTimer: ReturnType<typeof setTimeout> | null = null;
  private reducedMotionTimer: ReturnType<typeof setTimeout> | null = null;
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
    const gen = this.generation;
    this.pumpTimer = globalThis.setTimeout(() => {
      this.pumpTimer = null;
      if (gen !== this.generation) return;
      this.pump();
    }, 0);
  }

  public dispose(): void {
    this.generation++;
    if (this.pumpTimer !== null) {
      globalThis.clearTimeout(this.pumpTimer);
      this.pumpTimer = null;
    }
    if (this.watchdogTimer !== null) {
      globalThis.clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    if (this.reducedMotionTimer !== null) {
      globalThis.clearTimeout(this.reducedMotionTimer);
      this.reducedMotionTimer = null;
    }
    this.queue.length = 0;
    this.active = false;
  }

  private pump(): void {
    if (this.active || this.queue.length === 0 || this.deps.isOverlayOpen()) return;
    const task = this.queue.shift();
    if (!task) return;
    this.active = true;

    const gen = this.generation;
    let completed = false;
    let received = false;

    const receiveOnce = (): void => {
      if (received || gen !== this.generation) return;
      received = true;
      this.deps.onReceiveInJournal();
    };

    const complete = (): void => {
      if (completed || gen !== this.generation) return;
      completed = true;
      if (this.watchdogTimer !== null) {
        globalThis.clearTimeout(this.watchdogTimer);
        this.watchdogTimer = null;
      }
      if (this.reducedMotionTimer !== null) {
        globalThis.clearTimeout(this.reducedMotionTimer);
        this.reducedMotionTimer = null;
      }
      this.active = false;
      this.schedulePump();
    };

    this.watchdogTimer = globalThis.setTimeout(() => {
      this.watchdogTimer = null;
      if (gen !== this.generation || completed) return;
      receiveOnce();
      complete();
    }, this.watchdogMs);

    const reduced =
      this.deps.prefersReducedMotion?.() ??
      (typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    if (reduced) {
      receiveOnce();
      this.reducedMotionTimer = globalThis.setTimeout(() => {
        this.reducedMotionTimer = null;
        complete();
      }, this.reducedMotionHoldMs);
    } else {
      task.start(complete, receiveOnce);
    }
  }
}
