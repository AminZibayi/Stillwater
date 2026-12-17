import { Assets, Texture } from 'pixi.js';

export type BottleVisualVariant = 'sea-glass' | 'amber-glass';

const BOTTLE_ASSET_URLS: Record<BottleVisualVariant, string> = {
  'sea-glass': '/assets/bottles/bottle_sea_glass.png',
  'amber-glass': '/assets/bottles/bottle_amber_glass.png',
};

const bottleTextures: Partial<Record<BottleVisualVariant, Texture>> = {};

/**
 * Bakes a true continuous exponential-falloff radial glow texture via offscreen Canvas2D.
 * Eliminates concentric banding rings on both lantern light pools and fireflies.
 */
export function createRadialGlowTexture(size = 128): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.18, 'rgba(255, 255, 255, 0.62)');
    grad.addColorStop(0.42, 'rgba(255, 255, 255, 0.22)');
    grad.addColorStop(0.72, 'rgba(255, 255, 255, 0.045)');
    grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  return Texture.from(canvas);
}

/** Preloads illustrated drift-bottle sprites; failures gracefully fall back to procedural art. */
export async function preloadBottleTextures(): Promise<void> {
  await Promise.all(
    (Object.keys(BOTTLE_ASSET_URLS) as BottleVisualVariant[]).map(async (variant) => {
      try {
        const tex = await Assets.load<Texture>(BOTTLE_ASSET_URLS[variant]);
        if (tex) bottleTextures[variant] = tex;
      } catch {
        // Procedural drift-bottle fallback handles missing or blocked assets.
      }
    }),
  );
}

export function getBottleTexture(variant: BottleVisualVariant): Texture | null {
  return bottleTextures[variant] ?? null;
}
