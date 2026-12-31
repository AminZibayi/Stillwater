/**
 * Discriminated union of gameplay/world state changes emitted by `WorldSim` and
 * mirrored by `WorldView`. Cosmetic audio/VFX-only reactions stay on
 * `WorldCallbacks`; anything that changes save/mission/journal state travels
 * through this queue so the fixed-step `SimulationSystem` can handle it with an
 * exhaustive switch.
 */
import type { ShrineActType } from '@/content/biomes';

export type ShrineInspectReason = 'click' | 'wrong_chime';

export type SimEvent =
  | { kind: 'lanternLit'; lanternId: string; x: number; z: number; pitchIdx: number }
  | {
      kind: 'shrineInspected';
      lanternId: string;
      shrineAct: ShrineActType;
      x: number;
      z: number;
      reason: ShrineInspectReason;
    }
  | { kind: 'approachedFirstShrine'; x: number; z: number }
  | { kind: 'reedPostBrushed'; postIdx: 0 | 1 | 2; x: number; z: number }
  | { kind: 'finalePlinthLit'; plinthIdx: 0 | 1 | 2; x: number; z: number }
  | { kind: 'wishLanternReclaimed'; x: number; z: number }
  | { kind: 'bottleCollected'; bottleId: string; x: number; z: number }
  | { kind: 'frogLeaped'; x: number; z: number }
  | { kind: 'fishBreached'; x: number; z: number }
  | { kind: 'dragonflyPerched' };

type SimEventHandler = (event: SimEvent) => void;

/** Tiny FIFO queue drained once per fixed simulation step. */
export class SimEventQueue {
  private readonly events: SimEvent[] = [];

  public push(event: SimEvent): void {
    this.events.push(event);
  }

  public get size(): number {
    return this.events.length;
  }

  public drain(handler: SimEventHandler): void {
    if (this.events.length === 0) return;
    const batch = this.events.splice(0, this.events.length);
    for (const event of batch) handler(event);
  }

  public clear(): void {
    this.events.length = 0;
  }
}
