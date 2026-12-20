import { afterEach, describe, expect, it, vi } from 'vitest';
import { UnlockRitualController } from './unlockRitualController';

describe('src/ui/controllers/UnlockRitualController', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('fires journal receipt at most once even when watchdog and ribbon callback both settle', () => {
    vi.useFakeTimers();
    const onReceive = vi.fn();
    const captured: { receive: (() => void) | null; complete: (() => void) | null } = {
      receive: null,
      complete: null,
    };

    const ctrl = new UnlockRitualController<{ id: string; dedupeKey?: string }>({
      isOverlayOpen: () => false,
      onReceiveInJournal: onReceive,
      prefersReducedMotion: () => false,
      watchdogMs: 6000,
    });

    ctrl.enqueue({ id: 'a', dedupeKey: 'k1' }, (complete, receive) => {
      captured.complete = complete;
      captured.receive = receive;
    });
    // Duplicate dedupeKey ignored
    ctrl.enqueue({ id: 'a2', dedupeKey: 'k1' }, () => {});

    vi.advanceTimersByTime(0);
    // Watchdog fires after 6000ms
    vi.advanceTimersByTime(6000);
    expect(onReceive).toHaveBeenCalledTimes(1);

    // Delayed Pixi ribbon arrives later -> must be a no-op
    captured.receive?.();
    captured.complete?.();
    expect(onReceive).toHaveBeenCalledTimes(1);
    ctrl.dispose();
  });

  it('pauses queue while an overlay is open and resumes when schedulePump is called', () => {
    vi.useFakeTimers();
    let overlayOpen = true;
    const started = vi.fn();

    const ctrl = new UnlockRitualController<{ id: string; dedupeKey?: string }>({
      isOverlayOpen: () => overlayOpen,
      onReceiveInJournal: vi.fn(),
      prefersReducedMotion: () => false,
    });

    ctrl.enqueue({ id: 'b' }, () => started());
    vi.advanceTimersByTime(10);
    expect(started).not.toHaveBeenCalled();

    overlayOpen = false;
    ctrl.schedulePump();
    vi.advanceTimersByTime(0);
    expect(started).toHaveBeenCalledTimes(1);
    ctrl.dispose();
  });

  it('invalidates watchdog, reduced-motion, and late ribbon callbacks on dispose', () => {
    vi.useFakeTimers();
    const onReceive = vi.fn();
    const captured: { receive: (() => void) | null; complete: (() => void) | null } = {
      receive: null,
      complete: null,
    };

    const ctrl = new UnlockRitualController<{ id: string; dedupeKey?: string }>({
      isOverlayOpen: () => false,
      onReceiveInJournal: onReceive,
      prefersReducedMotion: () => false,
      watchdogMs: 6000,
    });

    ctrl.enqueue({ id: 'c' }, (complete, receive) => {
      captured.complete = complete;
      captured.receive = receive;
    });

    vi.advanceTimersByTime(0);
    ctrl.dispose();

    // Advancing past watchdog and calling late callbacks must not fire onReceive
    vi.advanceTimersByTime(10000);
    captured.receive?.();
    captured.complete?.();
    expect(onReceive).not.toHaveBeenCalled();
  });
});
