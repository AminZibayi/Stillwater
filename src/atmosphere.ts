import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import { createRadialGlowTexture } from './textures';
import type { AtmosphereParams, PondPalette } from './theme';
import { rgbToHex } from './theme';

interface MistRibbon {
  sprite: Sprite;
  nx: number;
  ny: number;
  speed: number;
  phase: number;
  baseScaleX: number;
  baseScaleY: number;
  baseAlpha: number;
}

interface StarDot {
  nx: number;
  y: number;
  r: number;
  phase: number;
  freq: number;
}

interface AmbientMote {
  nx: number;
  ny: number;
  vx: number;
  vy: number;
  rot: number;
  rotSpeed: number;
  size: number;
  phase: number;
}

/**
 * Theme-specific atmospheric details layer (screen-space):
 * - Midnight: delicate twinkling micro-stars tucked along the upper horizon bank
 * - Dawn: soft translucent drifting morning mist ribbons
 * - Jade: floating pale-emerald spores gliding gently over the pond
 * - Dusk: warm tumbling autumn petals drifting on diagonal air currents
 */
export class PondAtmosphere {
  public readonly bgLayer = new Container();
  public readonly airLayer = new Container();

  private readonly mistTex: Texture;
  private readonly airGfx = new Graphics();
  private readonly mistRibbons: MistRibbon[] = [];
  private readonly stars: StarDot[] = [];
  private readonly spores: AmbientMote[] = [];
  private readonly petals: AmbientMote[] = [];

  constructor() {
    this.mistTex = createRadialGlowTexture(160);
    this.airLayer.addChild(this.airGfx);

    // 6 soft horizontal mist ribbons for Misty Dawn (and subtle haze in Jade/Dusk)
    for (let i = 0; i < 6; i++) {
      const sprite = new Sprite(this.mistTex);
      sprite.anchor.set(0.5);
      sprite.alpha = 0;
      this.bgLayer.addChild(sprite);
      this.mistRibbons.push({
        sprite,
        nx: (i + 0.5) / 6 + (Math.random() - 0.5) * 0.1,
        ny: 0.16 + (i % 3) * 0.24 + (Math.random() - 0.5) * 0.08,
        speed: 0.008 + Math.random() * 0.008,
        phase: Math.random() * Math.PI * 2,
        baseScaleX: 3.1 + Math.random() * 1.9,
        baseScaleY: 0.65 + Math.random() * 0.45,
        baseAlpha: 0.11 + Math.random() * 0.06,
      });
    }

    // 18 delicate upper-horizon stars for Midnight Pond
    for (let i = 0; i < 18; i++) {
      this.stars.push({
        nx: (i + 0.5) / 18 + (Math.random() - 0.5) * 0.035,
        y: 4 + Math.random() * 14,
        r: 0.7 + Math.random() * 0.85,
        phase: Math.random() * Math.PI * 2,
        freq: 0.9 + Math.random() * 1.5,
      });
    }

    // 14 pale-emerald floating spores for Jade Shallows
    for (let i = 0; i < 14; i++) {
      this.spores.push({
        nx: Math.random(),
        ny: 0.08 + Math.random() * 0.88,
        vx: 0.004 + Math.random() * 0.006,
        vy: -0.003 - Math.random() * 0.004,
        rot: 0,
        rotSpeed: 0,
        size: 1.5 + Math.random() * 1.8,
        phase: Math.random() * Math.PI * 2,
      });
    }

    // 14 tumbling autumn petals for Amber Dusk
    for (let i = 0; i < 14; i++) {
      this.petals.push({
        nx: Math.random(),
        ny: Math.random(),
        vx: -0.018 - Math.random() * 0.016,
        vy: 0.01 + Math.random() * 0.012,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 1.6,
        size: 3.0 + Math.random() * 2.2,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  public update(
    dt: number,
    nowSec: number,
    viewW: number,
    viewH: number,
    atmo: AtmosphereParams,
    palette: PondPalette,
  ): void {
    // 1. Dawn / Jade / Dusk drifting mist ribbons
    const mistTint = rgbToHex(palette.wake);
    for (const m of this.mistRibbons) {
      m.nx += m.speed * dt;
      if (m.nx > 1.32) m.nx = -0.32;
      m.sprite.position.set(m.nx * viewW, m.ny * viewH + Math.sin(nowSec * 0.25 + m.phase) * 14);
      m.sprite.scale.set(m.baseScaleX, m.baseScaleY);
      m.sprite.tint = mistTint;
      m.sprite.alpha = Math.min(0.28, m.baseAlpha * atmo.mistAlpha);
      m.sprite.visible = m.sprite.alpha > 0.006;
    }

    // 2. Screen-space micro-stars, jade spores & dusk petals
    const g = this.airGfx;
    g.clear();

    if (atmo.starAlpha > 0.02) {
      const starHex = rgbToHex(palette.horizonRim);
      for (const s of this.stars) {
        const twinkle = 0.45 + 0.55 * Math.sin(nowSec * s.freq + s.phase);
        const alpha = atmo.starAlpha * twinkle * 0.72;
        if (alpha > 0.03) {
          g.circle(s.nx * viewW, s.y, s.r).fill({ color: starHex, alpha });
        }
      }
    }

    if (atmo.sporeAlpha > 0.02) {
      const sporeHex = rgbToHex(palette.dragonfly);
      for (const sp of this.spores) {
        sp.nx += (sp.vx + Math.sin(nowSec * 0.6 + sp.phase) * 0.004) * dt;
        sp.ny += (sp.vy + Math.cos(nowSec * 0.5 + sp.phase) * 0.003) * dt;
        if (sp.nx > 1.05) sp.nx = -0.05;
        if (sp.ny < 0.04) sp.ny = 0.98;
        const glow = 0.4 + 0.6 * Math.sin(nowSec * 1.4 + sp.phase);
        const alpha = Math.min(0.68, atmo.sporeAlpha * glow * 0.42);
        if (alpha > 0.02) {
          g.circle(sp.nx * viewW, sp.ny * viewH, sp.size).fill({ color: sporeHex, alpha });
        }
      }
    }

    if (atmo.petalAlpha > 0.02) {
      const petalHex = rgbToHex(palette.leaf);
      const petalHiHex = rgbToHex(palette.lotus);
      for (let i = 0; i < this.petals.length; i++) {
        const pt = this.petals[i];
        pt.nx += (pt.vx + Math.sin(nowSec * 0.7 + pt.phase) * 0.006) * dt;
        pt.ny += pt.vy * dt;
        pt.rot += pt.rotSpeed * dt;
        if (pt.nx < -0.05 || pt.ny > 1.05) {
          pt.nx = 0.2 + Math.random() * 0.9;
          pt.ny = -0.05 - Math.random() * 0.08;
        }
        const sx = pt.nx * viewW;
        const sy = pt.ny * viewH;
        const ca = Math.cos(pt.rot);
        const sa = Math.sin(pt.rot);
        const alpha = Math.min(0.65, atmo.petalAlpha * 0.48);
        const color = i % 3 === 0 ? petalHiHex : petalHex;
        g.moveTo(sx - ca * pt.size, sy - sa * pt.size * 0.6)
          .quadraticCurveTo(
            sx - sa * pt.size * 0.55,
            sy + ca * pt.size * 0.45,
            sx + ca * pt.size,
            sy + sa * pt.size * 0.6,
          )
          .quadraticCurveTo(
            sx + sa * pt.size * 0.55,
            sy - ca * pt.size * 0.45,
            sx - ca * pt.size,
            sy - sa * pt.size * 0.6,
          )
          .closePath()
          .fill({ color, alpha });
      }
    }
  }
}
