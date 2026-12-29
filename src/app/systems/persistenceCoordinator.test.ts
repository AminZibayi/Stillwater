import { createDefaultSave } from '@/platform/persistence';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PersistenceCoordinator } from './persistenceCoordinator';

describe('src/app/systems/PersistenceCoordinator', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('coalesces rapid schedulePersist calls into a single debounced write', () => {
    vi.useFakeTimers();
    const syncStatsBeforeSave = vi.fn();
    const evaluateUnlocks = vi.fn();
    const coord = new PersistenceCoordinator({
      save: createDefaultSave(),
      syncStatsBeforeSave,
      evaluateUnlocks,
      debounceMs: 3000,
    });

    coord.schedulePersist();
    coord.schedulePersist();
    coord.schedulePersist();
    expect(syncStatsBeforeSave).not.toHaveBeenCalled();

    vi.advanceTimersByTime(3000);
    expect(syncStatsBeforeSave).toHaveBeenCalledTimes(1);
    expect(evaluateUnlocks).toHaveBeenCalledTimes(1);
    coord.dispose();
  });

  it('persistNow flushes immediately and cancels any pending debounce timer', () => {
    vi.useFakeTimers();
    const syncStatsBeforeSave = vi.fn();
    const coord = new PersistenceCoordinator({
      save: createDefaultSave(),
      syncStatsBeforeSave,
      evaluateUnlocks: vi.fn(),
      debounceMs: 3000,
    });

    coord.schedulePersist();
    coord.persistNow();
    expect(syncStatsBeforeSave).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(5000);
    expect(syncStatsBeforeSave).toHaveBeenCalledTimes(1);
    coord.dispose();
  });

  it('cancelAndDispose clears dirty state and blocks unload/pagehide timers', () => {
    vi.useFakeTimers();
    const persistFn = vi.fn().mockReturnValue(true);
    const coord = new PersistenceCoordinator({
      save: createDefaultSave(),
      syncStatsBeforeSave: vi.fn(),
      evaluateUnlocks: vi.fn(),
      persistFn,
      debounceMs: 3000,
    });

    coord.schedulePersist();
    coord.cancelAndDispose();
    vi.advanceTimersByTime(5000);

    expect(persistFn).not.toHaveBeenCalled();
  });

  it('keeps dirty flag and records lastSaveError when persistFn fails', () => {
    const persistFn = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
    const onPostSave = vi.fn();
    const coord = new PersistenceCoordinator({
      save: createDefaultSave(),
      syncStatsBeforeSave: vi.fn(),
      evaluateUnlocks: vi.fn(),
      onPostSave,
      persistFn,
    });

    expect(coord.persistNow()).toBe(false);
    expect(coord.lastSaveError).toBe(true);
    expect(onPostSave).not.toHaveBeenCalled();

    expect(coord.persistNow()).toBe(true);
    expect(coord.lastSaveError).toBe(false);
    expect(onPostSave).toHaveBeenCalledTimes(1);
    coord.dispose();
  });
});
