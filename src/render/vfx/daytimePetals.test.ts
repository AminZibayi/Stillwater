import type { Graphics } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { DaytimePetalsLayer } from './daytimePetals';

interface FakeGfx {
  calls: string[];
  moveTo: () => FakeGfx;
  bezierCurveTo: () => FakeGfx;
  quadraticCurveTo: () => FakeGfx;
  ellipse: () => FakeGfx;
  closePath: () => FakeGfx;
  fill: () => FakeGfx;
  stroke: () => FakeGfx;
}

function createFakeGfx(): FakeGfx {
  const calls: string[] = [];
  const gfx: FakeGfx = {
    calls,
    moveTo: () => {
      calls.push('moveTo');
      return gfx;
    },
    bezierCurveTo: () => {
      calls.push('bezierCurveTo');
      return gfx;
    },
    quadraticCurveTo: () => {
      calls.push('quadraticCurveTo');
      return gfx;
    },
    ellipse: () => {
      calls.push('ellipse');
      return gfx;
    },
    closePath: () => {
      calls.push('closePath');
      return gfx;
    },
    fill: () => {
      calls.push('fill');
      return gfx;
    },
    stroke: () => {
      calls.push('stroke');
      return gfx;
    },
  };
  return gfx;
}

function runFrames(
  layer: DaytimePetalsLayer,
  gfx: FakeGfx,
  daylightFactor: number,
  frames: number,
): void {
  for (let i = 0; i < frames; i++) {
    layer.updateAndRender(
      1 / 30,
      i / 30,
      0,
      0,
      0,
      0,
      1280,
      720,
      daylightFactor,
      { x: 400, z: 0, passiveStrength: 0.75 },
      gfx as unknown as Graphics,
    );
  }
}

describe('DaytimePetalsLayer', () => {
  it('stays invisible through midnight (no draw calls)', () => {
    const layer = new DaytimePetalsLayer();
    const gfx = createFakeGfx();
    runFrames(layer, gfx, 0, 40);
    expect(gfx.calls).toEqual([]);
  });

  it('draws floating petals and sunlit glints at jade daylight', () => {
    const layer = new DaytimePetalsLayer();
    const gfx = createFakeGfx();
    // 2.5s at 30fps: crossfade reaches full weight, particles seed, glints shimmer
    runFrames(layer, gfx, 1, 75);
    expect(gfx.calls.filter((c) => c === 'fill').length).toBeGreaterThan(0);
    expect(gfx.calls.filter((c) => c === 'stroke').length).toBeGreaterThan(0);
  });

  it('crossfades back out and stops drawing when the Hour turns to midnight', () => {
    const layer = new DaytimePetalsLayer();
    const gfx = createFakeGfx();
    runFrames(layer, gfx, 1, 60);
    // ~4s of midnight frames lets dayWeight decay below the visibility threshold
    runFrames(layer, gfx, 0, 125);
    gfx.calls.length = 0;
    runFrames(layer, gfx, 0, 40);
    expect(gfx.calls).toEqual([]);
  });

  it('decays the Water Bell nudge window even while hidden at night', () => {
    const layer = new DaytimePetalsLayer();
    const gfx = createFakeGfx();
    layer.triggerBellNudge(0, 0);
    // 4.5s at midnight (> 4.0s bell nudge window)
    runFrames(layer, gfx, 0, 135);
    expect((layer as unknown as { bellNudgeTimer: number }).bellNudgeTimer).toBe(0);
  });

  it('drifts corridor petals and glints toward target and accelerates on bell nudge', () => {
    const makeSeeded = () => {
      const layer = new DaytimePetalsLayer();
      const gfx = createFakeGfx();
      runFrames(layer, gfx, 1, 5);
      const particles = (
        layer as unknown as {
          particles: Array<{ x: number; z: number; vx: number; vz: number; kind: string }>;
        }
      ).particles;
      expect(particles.length).toBe(12);
      for (let i = 0; i < particles.length; i++) {
        particles[i].vx = 0;
        particles[i].vz = 0;
        if (i < 6) {
          particles[i].x = 40 + i * 45;
          particles[i].z = (i % 2 === 0 ? 1 : -1) * 18;
        } else {
          particles[i].x = -450 - i * 10;
          particles[i].z = 420;
        }
      }
      return { layer, gfx, particles };
    };

    const passive = makeSeeded();
    const startPassiveX = passive.particles.slice(0, 6).map((p) => p.x);
    runFrames(passive.layer, passive.gfx, 1, 45);
    const passiveMoved = passive.particles
      .slice(0, 6)
      .reduce((sum, p, i) => sum + (p.x - startPassiveX[i]), 0);
    expect(passiveMoved / 6).toBeGreaterThan(20);

    const bell = makeSeeded();
    const startBellX = bell.particles.slice(0, 6).map((p) => p.x);
    bell.layer.triggerBellNudge(0, 0);
    runFrames(bell.layer, bell.gfx, 1, 45);
    const bellMoved = bell.particles
      .slice(0, 6)
      .reduce((sum, p, i) => sum + (p.x - startBellX[i]), 0);
    expect(bellMoved).toBeGreaterThan(passiveMoved * 1.4);
  });

  it('deflects petals outside solid island colliders and the boat hull', () => {
    const layer = new DaytimePetalsLayer();
    const gfx = createFakeGfx();
    const island = { x: 180, z: 0, r: 48 };
    runFrames(layer, gfx, 1, 5);
    const particles = (
      layer as unknown as {
        particles: Array<{ x: number; z: number; vx: number; vz: number }>;
      }
    ).particles;
    // Place one petal inside the island and one inside the boat hull
    particles[0].x = 180;
    particles[0].z = 0;
    particles[1].x = 4;
    particles[1].z = 2;

    for (let i = 0; i < 6; i++) {
      layer.updateAndRender(
        1 / 30,
        i / 30,
        0,
        0,
        0,
        0,
        1280,
        720,
        1,
        { x: 400, z: 0, passiveStrength: 0.75 },
        gfx as unknown as Graphics,
        [island],
        20,
        0,
      );
    }

    expect(Math.hypot(particles[0].x - island.x, particles[0].z - island.z)).toBeGreaterThanOrEqual(
      island.r + 7,
    );
    const hullNorm = Math.hypot(particles[1].x / 36, particles[1].z / 20);
    expect(hullNorm).toBeGreaterThanOrEqual(1);
  });
});
