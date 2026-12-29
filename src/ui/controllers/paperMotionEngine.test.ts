import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PaperMotionEngine,
  buildCrumpleGeometry,
  buildOrigamiGeometry,
  getPaperMotionDurationMs,
} from './paperMotionEngine';
import type { PaperMotionPlayOptions } from './paperMotionTypes';

function makeCanvasMock(): HTMLCanvasElement {
  const ctx = {
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    clip: vi.fn(),
    transform: vi.fn(),
    drawImage: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    ellipse: vi.fn(),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
  };
  return {
    width: 0,
    height: 0,
    classList: {
      add: vi.fn(),
      remove: vi.fn(),
    },
    getContext: vi.fn(() => ctx),
  } as unknown as HTMLCanvasElement;
}

function makePlayOptions(overrides: Partial<PaperMotionPlayOptions> = {}): PaperMotionPlayOptions {
  return {
    mode: 'origami',
    direction: 'close',
    frontTexture: {} as CanvasImageSource,
    backTexture: {} as CanvasImageSource,
    textureWidth: 320,
    textureHeight: 400,
    bounds: {
      centerX: 640,
      centerY: 360,
      width: 320,
      height: 400,
      targetX: 1120,
      targetY: 42,
    },
    timeOfDay: 'dusk',
    ...overrides,
  };
}

describe('PaperMotionEngine', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reports expected durations for both modes and directions', () => {
    expect(getPaperMotionDurationMs('crumple', 'close')).toBe(1150);
    expect(getPaperMotionDurationMs('crumple', 'open')).toBe(880);
    expect(getPaperMotionDurationMs('origami', 'close')).toBe(2150);
    expect(getPaperMotionDurationMs('origami', 'open')).toBe(1550);
  });

  it('fast-paths reducedMotion synchronously without starting rAF', () => {
    const canvas = makeCanvasMock();
    const engine = new PaperMotionEngine(canvas);
    const onComplete = vi.fn();
    const onSoundCue = vi.fn();

    engine.play(makePlayOptions({ reducedMotion: true, onComplete, onSoundCue }));

    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onSoundCue).not.toHaveBeenCalled();
    expect(engine.isActive()).toBe(false);
    engine.dispose();
  });

  it('keeps cancelAndSettle idempotent so onComplete fires at most once', () => {
    const canvas = makeCanvasMock();
    const engine = new PaperMotionEngine(canvas);
    const onComplete = vi.fn();

    engine.play(makePlayOptions({ mode: 'crumple', onComplete }));
    expect(engine.isActive()).toBe(true);

    engine.cancelAndSettle();
    engine.cancelAndSettle();
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(engine.isActive()).toBe(false);
    engine.dispose();
  });

  it('produces finite, valid 3D origami geometry across every stage boundary', () => {
    const boundaries = [0, 0.08, 0.16, 0.25, 0.34, 0.42, 0.48, 0.56, 0.62, 0.68, 0.72, 0.86, 1];
    for (const p of boundaries) {
      const frame = buildOrigamiGeometry(p, 320, 400);
      expect(frame.triangles.length).toBeGreaterThan(0);
      for (const tri of frame.triangles) {
        for (const v of [tri.v0, tri.v1, tri.v2]) {
          expect(Number.isFinite(v.x)).toBe(true);
          expect(Number.isFinite(v.y)).toBe(true);
          expect(Number.isFinite(v.z)).toBe(true);
        }
      }
      expect(Number.isFinite(frame.rotX)).toBe(true);
      expect(Number.isFinite(frame.rotY)).toBe(true);
      expect(Number.isFinite(frame.rotZ)).toBe(true);
    }
  });

  it('generates a deterministic 10x12 triangulated crumple mesh', () => {
    const a = buildCrumpleGeometry(0.45, 300, 360, 7);
    const b = buildCrumpleGeometry(0.45, 300, 360, 7);
    expect(a).toHaveLength(240);
    expect(a).toEqual(b);
  });
});
