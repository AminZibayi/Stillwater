import type { StillwaterSaveV1 } from '../../core/saveTypes';
import { saveState } from '../../platform/persistence';

export interface PersistenceCoordinatorDeps {
  save: StillwaterSaveV1;
  syncStatsBeforeSave: () => void;
  evaluateUnlocks: () => void;
  onPostSave?: () => void;
  debounceMs?: number;
}

/**
 * Coordinates debounced vs immediate localStorage persistence and guarantees a final flush
 * on `pagehide` and `visibilitychange` (hidden).
 */
export class PersistenceCoordinator {
  private timer: number | null = null;
  private dirty = false;
  private readonly debounceMs: number;
  private readonly handlePageHide: () => void;
  private readonly handleVisibilityChange: () => void;

  constructor(private readonly deps: PersistenceCoordinatorDeps) {
    this.debounceMs = deps.debounceMs ?? 3000;
    this.handlePageHide = () => {
      if (this.dirty) this.persistNow();
    };
    this.handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden' && this.dirty) {
        this.persistNow();
      }
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', this.handlePageHide);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
  }

  public persistNow(): void {
    this.dirty = false;
    if (this.timer !== null) {
      globalThis.clearTimeout(this.timer);
      this.timer = null;
    }
    this.deps.syncStatsBeforeSave();
    this.deps.evaluateUnlocks();
    saveState(this.deps.save);
    this.deps.onPostSave?.();
  }

  public schedulePersist(): void {
    this.dirty = true;
    if (this.timer !== null) return;
    this.timer = globalThis.setTimeout(() => {
      this.timer = null;
      if (this.dirty) this.persistNow();
    }, this.debounceMs) as unknown as number;
  }

  public dispose(): void {
    if (this.timer !== null) {
      globalThis.clearTimeout(this.timer);
      this.timer = null;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('pagehide', this.handlePageHide);
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
  }
}
