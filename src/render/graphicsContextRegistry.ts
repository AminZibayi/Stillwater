import { Graphics, GraphicsContext } from 'pixi.js';

/**
 * Central owner for shared PixiJS v8 GraphicsContext templates.
 * Protects against the PixiJS v8.24+ behavior where `destroy({ children: true })`
 * destroys owned GraphicsContexts by default: callers must release instances via
 * `releaseInstance(gfx)` (which passes `{ context: false }`).
 */
export class GraphicsContextRegistry {
  private readonly contexts = new Map<string, GraphicsContext>();

  public getOrCreate(key: string, build: (ctx: GraphicsContext) => void): GraphicsContext {
    let ctx = this.contexts.get(key);
    if (!ctx) {
      ctx = new GraphicsContext();
      build(ctx);
      this.contexts.set(key, ctx);
    }
    return ctx;
  }

  public instantiate(key: string, build: (ctx: GraphicsContext) => void): Graphics {
    return new Graphics(this.getOrCreate(key, build));
  }

  public has(key: string): boolean {
    return this.contexts.has(key);
  }

  public get size(): number {
    return this.contexts.size;
  }

  public static releaseInstance(gfx: Graphics): void {
    gfx.destroy({ context: false });
  }

  public destroyAll(): void {
    for (const ctx of this.contexts.values()) {
      ctx.destroy();
    }
    this.contexts.clear();
  }
}
