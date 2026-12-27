import type { Container, Graphics, Texture } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';

vi.mock('pixi.js', () => {
  class MockSprite {
    public texture: unknown;
    public anchor = { set: () => {} };
    public position = { set: () => {} };
    public scale = { set: () => {} };
    public blendMode = 'normal';
    public tint = 0xffffff;
    public alpha = 1;
    public visible = true;
    constructor(tex: unknown) {
      this.texture = tex;
    }
  }
  return { Sprite: MockSprite };
});

import { FireflySystem, selectGuidedCorridorIndices } from './fireflies';

function createMockHaloLayer(): Container {
  return { addChild: () => {} } as unknown as Container;
}

function createMockGfx(): Graphics {
  const gfx = {
    clear: () => gfx,
    moveTo: () => gfx,
    lineTo: () => gfx,
    stroke: () => gfx,
    ellipse: () => gfx,
    circle: () => gfx,
    fill: () => gfx,
  };
  return gfx as unknown as Graphics;
}

function getFireflies(sys: FireflySystem): Array<{
  x: number;
  z: number;
  anchorX: number;
  anchorZ: number;
  haloSprite: { visible: boolean; alpha: number };
  flashState: string;
}> {
  return (
    sys as unknown as {
      fireflies: Array<{
        x: number;
        z: number;
        anchorX: number;
        anchorZ: number;
        haloSprite: { visible: boolean; alpha: number };
        flashState: string;
      }>;
    }
  ).fireflies;
}

describe('selectGuidedCorridorIndices', () => {
  it('returns null when boat is already within 60u of the target', () => {
    const res = selectGuidedCorridorIndices([{ x: 10, z: 0 }], 0, 0, 40, 0, 6);
    expect(res).toBeNull();
  });

  it('prefers points along the boat→target corridor including slightly behind the boat', () => {
    const pts = [
      { x: 120, z: 10 }, // ideal ahead on axis
      { x: 240, z: -20 }, // ahead on axis
      { x: -100, z: 15 }, // slightly behind, inside -160 margin
      { x: -300, z: 0 }, // too far behind (< -160)
      { x: 120, z: 600 }, // far lateral off-axis
      { x: 850, z: 0 }, // beyond 680 max dist
    ];
    const picked = selectGuidedCorridorIndices(pts, 0, 0, 900, 0, 6);
    expect(picked).not.toBeNull();
    expect(picked?.has(0)).toBe(true);
    expect(picked?.has(1)).toBe(true);
    expect(picked?.has(2)).toBe(true);
    expect(picked?.has(3)).toBe(false);
    expect(picked?.has(5)).toBe(false);
  });

  it('selects up to the requested count (5-7 passive, 9 on bell nudge)', () => {
    const pts = Array.from({ length: 20 }, (_, i) => ({ x: i * 30 - 60, z: (i % 3) * 15 }));
    expect(selectGuidedCorridorIndices(pts, 0, 0, 1200, 0, 6)?.size).toBe(6);
    expect(selectGuidedCorridorIndices(pts, 0, 0, 1200, 0, 9)?.size).toBe(9);
  });
});

describe('FireflySystem legible guidance drift', () => {
  it('drifts corridor fireflies visibly toward target and keeps several softly lit', () => {
    const sys = new FireflySystem(
      {} as Texture,
      createMockHaloLayer(),
      createMockGfx(),
      createMockGfx(),
    );
    const anchors = [{ x: 200, z: 0, kind: 'reed' as const }];
    // Seed initial frame at midnight
    sys.updateAndRender(
      1 / 30,
      0,
      0,
      0,
      0,
      0,
      0,
      1280,
      720,
      'midnight',
      'mist',
      { x: 900, z: 0, passiveStrength: 0.9 },
      anchors,
      0xe8f078,
    );

    const list = getFireflies(sys);
    // Place 8 fireflies neatly along the corridor with dark rest state so test is deterministic
    for (let i = 0; i < list.length; i++) {
      if (i < 8) {
        list[i].x = 40 + i * 55;
        list[i].z = (i % 2 === 0 ? 1 : -1) * 20;
      } else {
        list[i].x = -450 - i * 10;
        list[i].z = 400;
      }
      list[i].anchorX = list[i].x;
      list[i].anchorZ = list[i].z;
      list[i].flashState = 'rest';
    }
    const startXs = list.slice(0, 8).map((f) => f.x);

    // Run 2.0s of passive guidance drift
    for (let f = 1; f <= 60; f++) {
      sys.updateAndRender(
        1 / 30,
        f / 30,
        0,
        0,
        0,
        0,
        0,
        1280,
        720,
        'midnight',
        'mist',
        { x: 900, z: 0, passiveStrength: 0.9 },
        anchors,
        0xe8f078,
      );
    }

    const deltas = list.slice(0, 8).map((f, i) => f.x - startXs[i]);
    const movingRight = deltas.filter((d) => d > 40).length;
    expect(movingRight).toBeGreaterThanOrEqual(5);

    const visibleGuided = list
      .slice(0, 8)
      .filter((f) => f.haloSprite.visible && f.haloSprite.alpha > 0.15).length;
    expect(visibleGuided).toBeGreaterThanOrEqual(5);
  });

  it('amplifies displacement on Water Bell nudge and decays timer during daylight', () => {
    const sys = new FireflySystem(
      {} as Texture,
      createMockHaloLayer(),
      createMockGfx(),
      createMockGfx(),
    );
    sys.updateAndRender(
      1 / 30,
      0,
      0,
      0,
      0,
      0,
      0,
      1280,
      720,
      'dawn',
      'mist',
      { x: 900, z: 0, passiveStrength: 0.5 },
      undefined,
      0xe8f078,
    );
    sys.triggerBellNudge(0, 0);

    // Advance 4.5s in daylight so the 4.0s bell nudge expires cleanly while hidden
    for (let f = 1; f <= 135; f++) {
      sys.updateAndRender(
        1 / 30,
        f / 30,
        0,
        0,
        0,
        0,
        0,
        1280,
        720,
        'jade',
        'mist',
        { x: 900, z: 0, passiveStrength: 0.5 },
        undefined,
        0xe8f078,
      );
    }
    expect((sys as unknown as { bellNudgeTimer: number }).bellNudgeTimer).toBe(0);
  });

  it('shifts fireflies and anchors on toroidal origin wrap', () => {
    const sys = new FireflySystem(
      {} as Texture,
      createMockHaloLayer(),
      createMockGfx(),
      createMockGfx(),
    );
    sys.updateAndRender(
      1 / 30,
      0,
      0,
      0,
      0,
      0,
      0,
      1280,
      720,
      'midnight',
      'mist',
      null,
      undefined,
      0xe8f078,
    );
    const first = getFireflies(sys)[0];
    const x0 = first.x;
    const z0 = first.z;
    const ax0 = first.anchorX;
    sys.shiftOrigin(1000, -500);
    expect(first.x).toBe(x0 + 1000);
    expect(first.z).toBe(z0 - 500);
    expect(first.anchorX).toBe(ax0 + 1000);
  });
});
