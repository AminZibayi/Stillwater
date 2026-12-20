export interface DomainEventMap {
  'wildlife:frogLeaped': { wx: number; wz: number };
  'wildlife:frogCroaked': { wx: number; wz: number };
  'wildlife:fishBreached': { wx: number; wz: number; inRain: boolean };
  'wildlife:fishSplashed': { wx: number; wz: number };
  'wildlife:dragonflyPerched': { wx: number; wz: number };
  'world:reedRustled': { wx: number; wz: number };
  'world:lanternLit': { sanctuaryId: string; wx: number; wz: number; pitchIdx: number };
  'world:wishLanternReclaim': { lx: number; lz: number };
  'world:originShifted': { dx: number; dz: number };
  'save:dirty': { reason: string; immediate?: boolean };
}

type EventHandler<T> = (payload: T) => void;

export class EventBus {
  private readonly listeners = new Map<keyof DomainEventMap, Set<EventHandler<unknown>>>();

  public on<K extends keyof DomainEventMap>(
    event: K,
    handler: EventHandler<DomainEventMap[K]>,
  ): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(handler as EventHandler<unknown>);
    return () => set.delete(handler as EventHandler<unknown>);
  }

  public emit<K extends keyof DomainEventMap>(event: K, payload: DomainEventMap[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const handler of set) {
      handler(payload);
    }
  }

  public clear(): void {
    this.listeners.clear();
  }
}
