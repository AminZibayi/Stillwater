import { describe, expect, it, vi } from 'vitest';

vi.mock('pixi.js', () => {
  class MockGraphicsContext {
    public destroyed = false;
    public destroy(): void {
      this.destroyed = true;
    }
  }
  class MockGraphics {
    public destroyOpts: unknown = null;
    constructor(public readonly context: MockGraphicsContext) {}
    public destroy(opts?: unknown): void {
      this.destroyOpts = opts;
    }
  }
  return {
    Graphics: MockGraphics,
    GraphicsContext: MockGraphicsContext,
  };
});

import { GraphicsContextRegistry } from './graphicsContextRegistry';

describe('src/render/GraphicsContextRegistry (PixiJS v8.24+ safe)', () => {
  it('reuses shared GraphicsContext by key and releases instances without destroying template', () => {
    const reg = new GraphicsContextRegistry();
    const build = vi.fn();
    const g1 = reg.instantiate('stone_shrine', build);
    const g2 = reg.instantiate('stone_shrine', build);

    expect(build).toHaveBeenCalledTimes(1);
    expect(g1.context).toBe(g2.context);
    expect(reg.size).toBe(1);

    GraphicsContextRegistry.releaseInstance(g1);
    expect((g1 as unknown as { destroyOpts: unknown }).destroyOpts).toEqual({ context: false });
    expect((g1.context as unknown as { destroyed: boolean }).destroyed).toBe(false);

    reg.destroyAll();
    expect((g1.context as unknown as { destroyed: boolean }).destroyed).toBe(true);
    expect(reg.size).toBe(0);
  });
});
