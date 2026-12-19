import { Assets, Texture } from 'pixi.js';

export type BottleVisualVariant = 'sea-glass' | 'amber-glass';

export type PropTextureKey =
  | 'stone_sundial'
  | 'shrine_weather_vane'
  | 'three_flame_plinth'
  | 'submerged_slate_marker'
  | 'bow_wish_lantern';

export type WildlifeTextureKey =
  | 'grey_heron_idle'
  | 'grey_heron_watch'
  | 'grey_heron_flight'
  | 'gunwale_frog';

const BOTTLE_ASSET_URLS: Record<BottleVisualVariant, string> = {
  'sea-glass': '/assets/bottles/bottle_sea_glass.png',
  'amber-glass': '/assets/bottles/bottle_amber_glass.png',
};

const PROP_ASSET_URLS: Record<PropTextureKey, string> = {
  stone_sundial: '/assets/props/stone_sundial.png',
  shrine_weather_vane: '/assets/props/shrine_weather_vane.png',
  three_flame_plinth: '/assets/props/three_flame_plinth.png',
  submerged_slate_marker: '/assets/props/submerged_slate_marker.png',
  bow_wish_lantern: '/assets/props/bow_wish_lantern.png',
};

const WILDLIFE_ASSET_URLS: Record<WildlifeTextureKey, string> = {
  grey_heron_idle: '/assets/wildlife/grey_heron_idle.png',
  grey_heron_watch: '/assets/wildlife/grey_heron_watch.png',
  grey_heron_flight: '/assets/wildlife/grey_heron_flight.png',
  gunwale_frog: '/assets/wildlife/gunwale_frog.png',
};

const bottleTextures: Partial<Record<BottleVisualVariant, Texture>> = {};
const propTextures: Partial<Record<PropTextureKey, Texture>> = {};
const wildlifeTextures: Partial<Record<WildlifeTextureKey, Texture>> = {};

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

/** Preloads overhaul prop and wildlife sprites; failures gracefully fall back to procedural art. */
export async function preloadOverhaulTextures(): Promise<void> {
  await Promise.all([
    ...(Object.keys(PROP_ASSET_URLS) as PropTextureKey[]).map(async (key) => {
      try {
        const tex = await Assets.load<Texture>(PROP_ASSET_URLS[key]);
        if (tex) propTextures[key] = tex;
      } catch {
        // Procedural prop fallback handles missing or blocked assets.
      }
    }),
    ...(Object.keys(WILDLIFE_ASSET_URLS) as WildlifeTextureKey[]).map(async (key) => {
      try {
        const tex = await Assets.load<Texture>(WILDLIFE_ASSET_URLS[key]);
        if (tex) wildlifeTextures[key] = tex;
      } catch {
        // Procedural wildlife fallback handles missing or blocked assets.
      }
    }),
  ]);
}

export function getPropTexture(key: PropTextureKey): Texture | null {
  return propTextures[key] ?? null;
}

export function getWildlifeTexture(key: WildlifeTextureKey): Texture | null {
  return wildlifeTextures[key] ?? null;
}

const goldenLineArtCache = new Map<string, Texture>();

/**
 * Extracts dark hand-inked linework from a stamp PNG and remaps it into luminous
 * warm gold (#F6D992) while fading interior watercolor fills to a gossamer wash.
 * Results are cached per asset URL so pond reflections read as golden line-art.
 */
export async function loadGoldenLineArtStampTexture(assetPath: string): Promise<Texture | null> {
  const cached = goldenLineArtCache.get(assetPath);
  if (cached) return cached;
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    try {
      return await Assets.load<Texture>(assetPath);
    } catch {
      return null;
    }
  }

  return await new Promise<Texture | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (w <= 0 || h <= 0) {
          resolve(null);
          return;
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const imageData = ctx.getImageData(0, 0, w, h);
        const d = imageData.data;
        for (let i = 0; i < d.length; i += 4) {
          const a = d[i + 3];
          if (a < 10) {
            d[i + 3] = 0;
            continue;
          }
          const lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
          // Dark ink lines -> crisp warm gold; lighter interior wash -> faint translucent shimmer
          const lineStrength = Math.max(0, Math.min(1, (0.7 - lum) / 0.52));
          const boosted = lineStrength ** 0.72;
          d[i] = 250;
          d[i + 1] = 224;
          d[i + 2] = 156;
          d[i + 3] = Math.round(a * (0.07 + boosted * 0.93));
        }
        ctx.putImageData(imageData, 0, 0);
        const generated = Texture.from(canvas);
        goldenLineArtCache.set(assetPath, generated);
        resolve(generated);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = assetPath;
  });
}
