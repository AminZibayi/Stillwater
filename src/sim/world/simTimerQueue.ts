export interface ScheduledChimeLit {
  dueAtSec: number;
  chunkKey: string;
  lanternId: string;
}

/** Deterministic simulation-clock timer queue replacing raw setTimeout in world logic. */
export class SimTimerQueue {
  private readonly pending: ScheduledChimeLit[] = [];

  public schedule(dueAtSec: number, chunkKey: string, lanternId: string): void {
    this.pending.push({ dueAtSec, chunkKey, lanternId });
  }

  public drainDue(nowSec: number, onDue: (item: ScheduledChimeLit) => void): void {
    const due: ScheduledChimeLit[] = [];
    for (let i = this.pending.length - 1; i >= 0; i--) {
      if (this.pending[i].dueAtSec <= nowSec) {
        due.push(this.pending[i]);
        this.pending.splice(i, 1);
      }
    }
    due.sort((a, b) => a.dueAtSec - b.dueAtSec);
    for (const item of due) {
      onDue(item);
    }
  }

  public get size(): number {
    return this.pending.length;
  }

  public clear(): void {
    this.pending.length = 0;
  }
}
