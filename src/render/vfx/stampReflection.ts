import { type Container, type Graphics, Sprite, type Texture } from 'pixi.js';
import { ISO_SQUASH, worldToIso } from '../../content/palettes';
import { clamp } from '../../sim/physics/rowingSim';
import { loadGoldenLineArtStampTexture } from '../textures';

export const MAX_WATER_STAMP_REFLECTIONS = 4;

export interface EvictableStampReflection {
  wx: number;
  wz: number;
  handoffFired: boolean;
  onHandoff: (wx: number, wz: number) => void;
  destroy: () => void;
}

/**
 * Evicts oldest stamp reflections beyond `maxCount`, always destroying GPU sprites
 * BEFORE invoking `onHandoff` so throwing or re-entrant callbacks cannot leak sprites.
 */
export function evictOverflowStampReflections<T extends EvictableStampReflection>(
  reflections: T[],
  removeFromLayer: (entry: T) => void,
  maxCount = MAX_WATER_STAMP_REFLECTIONS,
): number {
  let evicted = 0;
  while (reflections.length > maxCount) {
    const oldest = reflections.shift();
    if (!oldest) break;
    removeFromLayer(oldest);
    oldest.destroy();
    evicted++;
    if (!oldest.handoffFired) {
      oldest.handoffFired = true;
      oldest.onHandoff(oldest.wx, oldest.wz);
    }
  }
  return evicted;
}

interface WaterStampReflection extends EvictableStampReflection {
  id: string;
  age: number;
  duration: number;
  sprite: Sprite;
  glowSprite: Sprite;
  baseScaleX: number;
  baseScaleY: number;
  sized: boolean;
}

/** Owns the soft golden stamp-shaped reflections beneath the boat and their handoff timing. */
export class StampReflectionSystem {
  private readonly reflections: WaterStampReflection[] = [];

  constructor(
    private readonly glowTex: Texture,
    private readonly waterStampLayer: Container,
    private readonly waterStampGfx: Graphics,
  ) {}

  /** Adds a stamp-shaped golden reflection beneath the boat, then hands it to the HUD. */
  public spawn(
    id: string,
    assetPath: string | null | undefined,
    wx: number,
    wz: number,
    tint: number,
    onHandoff: (wx: number, wz: number) => void,
  ): void {
    const glowSprite = new Sprite(this.glowTex);
    glowSprite.anchor.set(0.5);
    glowSprite.blendMode = 'screen';
    glowSprite.tint = tint;
    glowSprite.alpha = 0;

    const sprite = new Sprite();
    sprite.anchor.set(0.5);
    sprite.blendMode = 'screen';
    sprite.alpha = 0;
    sprite.tint = tint;
    this.waterStampLayer.addChild(glowSprite, sprite);
    const reflection: WaterStampReflection = {
      id,
      wx,
      wz,
      age: 0,
      duration: 3.35,
      sprite,
      glowSprite,
      // Stamp art loads asynchronously; base scales resolve once the texture arrives.
      baseScaleX: 0,
      baseScaleY: 0,
      sized: false,
      handoffFired: false,
      onHandoff,
      destroy: () => {
        glowSprite.destroy();
        sprite.destroy();
      },
    };
    if (assetPath) {
      void loadGoldenLineArtStampTexture(assetPath)
        .then((tex) => {
          if (tex && this.reflections.includes(reflection)) {
            sprite.texture = tex;
            sprite.tint = 0xffffff;
            reflection.sized = false;
          }
        })
        .catch(() => {
          // Missing stamp art degrades to the golden ring alone; ritual timing is unaffected.
        });
    }
    this.reflections.push(reflection);
    evictOverflowStampReflections(this.reflections, (oldest) => {
      this.waterStampLayer.removeChild(oldest.glowSprite, oldest.sprite);
    });
  }

  public updateAndRender(dt: number): void {
    for (let i = this.reflections.length - 1; i >= 0; i--) {
      const stamp = this.reflections[i];
      stamp.age = Math.min(stamp.duration, stamp.age + dt);
      if (stamp.age >= stamp.duration) {
        this.waterStampLayer.removeChild(stamp.glowSprite, stamp.sprite);
        stamp.glowSprite.destroy();
        stamp.sprite.destroy();
        this.reflections.splice(i, 1);
        continue;
      }

      const iso = worldToIso(stamp.wx, stamp.wz);
      const tex = stamp.sprite.texture;
      if (!stamp.sized && tex.width > 4) {
        stamp.baseScaleX = 156 / tex.width;
        stamp.baseScaleY = (156 * ISO_SQUASH) / tex.height;
        stamp.sized = true;
      }
      const bloom = clamp(stamp.age / 0.65, 0, 1);
      const bloomEase = 1 - (1 - bloom) ** 3;
      const lift = clamp((stamp.age - 2.8) / 0.55, 0, 1);
      const liftEase = lift * lift;
      const shimmer = 0.88 + Math.sin(stamp.age * 3.2) * 0.12;
      const envelope = Math.min(bloomEase, 1 - liftEase);

      // Soft warm light wash beneath the water-surface watermark
      stamp.glowSprite.position.set(iso.x, iso.y);
      stamp.glowSprite.scale.set(
        (3.8 + Math.sin(stamp.age * 2.0) * 0.18) * (1 - liftEase * 0.6),
        (3.8 * ISO_SQUASH + Math.cos(stamp.age * 2.0) * 0.1) * (1 - liftEase * 0.6),
      );
      stamp.glowSprite.alpha = 0.38 * envelope * shimmer;

      stamp.sprite.position.set(iso.x, iso.y - liftEase * 12);
      stamp.sprite.alpha = 0.78 * envelope * shimmer;
      stamp.sprite.scale.set(
        stamp.baseScaleX * (1 + Math.sin(stamp.age * 2.4) * 0.03) * (1 - liftEase * 0.74),
        stamp.baseScaleY * (1 + Math.cos(stamp.age * 2.1) * 0.036) * (1 - liftEase * 0.74),
      );
      stamp.sprite.skew.x = Math.sin(stamp.age * 1.9) * 0.032;

      const ringAge = stamp.age - 0.35;
      for (let ring = 0; ring < 2; ring++) {
        const p = clamp((ringAge - ring * 0.38) / 1.75, 0, 1);
        if (ringAge < ring * 0.38 || p >= 1) continue;
        const pEase = 1 - (1 - p) ** 2;
        const radius = 26 + pEase * 86;
        this.waterStampGfx.ellipse(iso.x, iso.y, radius, radius * ISO_SQUASH).stroke({
          width: 1.25 - p * 0.65,
          color: 0xf4d896,
          alpha: 0.4 * (1 - p),
        });
      }

      if (!stamp.handoffFired && stamp.age >= 2.8) {
        stamp.handoffFired = true;
        stamp.onHandoff(stamp.wx, stamp.wz);
      }
    }
  }

  public shiftOrigin(shiftX: number, shiftZ: number): void {
    for (const stamp of this.reflections) {
      stamp.wx += shiftX;
      stamp.wz += shiftZ;
    }
  }
}
