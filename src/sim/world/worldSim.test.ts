import { describe, expect, it } from 'vitest';
import { WorldSim } from './worldSim';

function runReplay(frames: number): {
  finalTimeSec: number;
  activeCount: number;
  totalLoaded: number;
  totalUnloaded: number;
  litOrder: string[];
  activeKeys: string[];
} {
  const sim = new WorldSim();
  sim.timers.schedule(1.5, '0,0', 'lantern-a');
  sim.timers.schedule(4.2, '1,0', 'lantern-b');
  sim.timers.schedule(7.8, '2,1', 'lantern-c');

  let totalLoaded = 0;
  let totalUnloaded = 0;
  const litOrder: string[] = [];
  const dt = 1 / 60;

  for (let i = 0; i < frames; i++) {
    const t = i * dt;
    const boatX = Math.sin(t * 0.4) * 1400 + t * 220;
    const boatZ = Math.cos(t * 0.3) * 900;
    const step = sim.stepStreaming(dt, boatX, boatZ, {
      camX: boatX,
      camZ: boatZ,
      viewW: 1280,
      viewH: 720,
      zoom: 1.0,
    });
    totalLoaded += step.loaded.length;
    totalUnloaded += step.unloaded.length;
    for (const evt of step.chimesLit) {
      litOrder.push(evt.lanternId);
    }
  }

  return {
    finalTimeSec: Number(sim.timeSec.toFixed(6)),
    activeCount: sim.activeChunks.size,
    totalLoaded,
    totalUnloaded,
    litOrder,
    activeKeys: Array.from(sim.activeChunks).sort(),
  };
}

describe('src/sim/world/WorldSim 600-frame deterministic replay', () => {
  it('reproduces identical chunk streaming and timer drains across repeated 600-frame runs', () => {
    const a = runReplay(600);
    const b = runReplay(600);

    expect(a).toEqual(b);
    expect(a.finalTimeSec).toBeCloseTo(10, 5);
    expect(a.litOrder).toEqual(['lantern-a', 'lantern-b', 'lantern-c']);
    expect(a.activeCount).toBeGreaterThan(0);
    expect(a.totalLoaded).toBeGreaterThanOrEqual(a.activeCount);
  });
});
