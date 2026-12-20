import { type ChunkStreamView, computeChunkCoverage, resolveChunkTopology } from './chunkTopology';
import { type ScheduledChimeLit, SimTimerQueue } from './simTimerQueue';

export interface WorldSimChunkStep {
  loaded: string[];
  unloaded: string[];
  chimesLit: ScheduledChimeLit[];
}

/**
 * Pure, Pixi-free headless world simulation state.
 * Manages deterministic sim clock, chunk streaming sets, and scheduled acoustic timers.
 */
export class WorldSim {
  public timeSec = 0;
  public readonly activeChunks = new Set<string>();
  public readonly timers = new SimTimerQueue();

  public stepStreaming(
    dtSec: number,
    boatX: number,
    boatZ: number,
    view?: ChunkStreamView,
  ): WorldSimChunkStep {
    if (Number.isFinite(dtSec) && dtSec > 0) {
      this.timeSec += dtSec;
    }

    const { load, keep } = computeChunkCoverage(boatX, boatZ, view);
    const loaded: string[] = [];
    const unloaded: string[] = [];

    for (let cz = load.minCz; cz <= load.maxCz; cz++) {
      for (let cx = load.minCx; cx <= load.maxCx; cx++) {
        const topo = resolveChunkTopology(cx, cz);
        if (!this.activeChunks.has(topo.renderKey)) {
          this.activeChunks.add(topo.renderKey);
          loaded.push(topo.renderKey);
        }
      }
    }

    for (const key of this.activeChunks) {
      const [cxStr, czStr] = key.split(',');
      const cx = Number(cxStr);
      const cz = Number(czStr);
      if (cx < keep.minCx || cx > keep.maxCx || cz < keep.minCz || cz > keep.maxCz) {
        this.activeChunks.delete(key);
        unloaded.push(key);
      }
    }

    const chimesLit: ScheduledChimeLit[] = [];
    this.timers.drainDue(this.timeSec, (evt) => {
      chimesLit.push(evt);
    });

    return { loaded, unloaded, chimesLit };
  }

  public reset(): void {
    this.timeSec = 0;
    this.activeChunks.clear();
    this.timers.clear();
  }
}
