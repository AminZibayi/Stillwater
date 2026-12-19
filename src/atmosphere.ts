import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import { createRadialGlowTexture } from './textures';
import type { AtmosphereParams, PondPalette, TimeOfDay, WeatherMode } from './theme';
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

interface CloudPuff {
  sprite: Sprite;
  nx: number;
  ny: number;
  speed: number;
  phase: number;
  scaleX: number;
  scaleY: number;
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
 * - Midnight: crisp twinkling upper-horizon stars + subtle moon-glint shimmer
 * - Dawn: warm rose-peach drifting morning mist ribbons
 * - Jade: sunlit watercolor cloud puffs, subtle diagonal dappled sun-shafts, floating pale-emerald spores
 * - Dusk: warm tumbling autumn petals drifting on diagonal air currents
 * - Weather overlays: silver overcast veil ('mist'), darkened slate storm wash ('rain'), drifting clouds/seed-fluff ('breeze')
 */
export class PondAtmosphere {
  public readonly bgLayer = new Container();
  public readonly airLayer = new Container();

  private readonly mistTex: Texture;
  private readonly canopyGfx = new Graphics();
  private readonly mistCanopySprite: Sprite;
  private readonly rainCanopySprite: Sprite;
  private readonly dawnCanopySprite: Sprite;
  private readonly airGfx = new Graphics();
  private readonly mistRibbons: MistRibbon[] = [];
  private readonly cloudPuffs: CloudPuff[] = [];
  private readonly stars: StarDot[] = [];
  private readonly spores: AmbientMote[] = [];
  private readonly petals: AmbientMote[] = [];
  private readonly seedFluff: AmbientMote[] = [];

  private mistWeatherBlend = 0;
  private breezeWeatherBlend = 0;
  private rainWeatherBlend = 0;
  private awakeningBlend = 1;
  private initialized = false;

  constructor() {
    this.mistTex = createRadialGlowTexture(160);

    // True radial-gradient canopy washes (zero hard horizontal seam)
    this.mistCanopySprite = new Sprite(this.mistTex);
    this.mistCanopySprite.anchor.set(0.5, 0.25);
    this.mistCanopySprite.tint = 0xd0dce4;
    this.mistCanopySprite.alpha = 0;

    this.rainCanopySprite = new Sprite(this.mistTex);
    this.rainCanopySprite.anchor.set(0.5, 0.25);
    this.rainCanopySprite.tint = 0x101822;
    this.rainCanopySprite.alpha = 0;

    this.dawnCanopySprite = new Sprite(this.mistTex);
    this.dawnCanopySprite.anchor.set(0.5, 0.25);
    this.dawnCanopySprite.alpha = 0;

    this.bgLayer.addChild(
      this.mistCanopySprite,
      this.rainCanopySprite,
      this.dawnCanopySprite,
      this.canopyGfx,
    );
    this.airLayer.addChild(this.airGfx);

    // 6 soft watercolor cloud puffs drifting across the upper horizon canopy (Jade / Breeze / Rain / Dawn)
    for (let i = 0; i < 6; i++) {
      const sprite = new Sprite(this.mistTex);
      sprite.anchor.set(0.5);
      sprite.alpha = 0;
      this.bgLayer.addChild(sprite);
      this.cloudPuffs.push({
        sprite,
        nx: (i + 0.5) / 6 + (Math.random() - 0.5) * 0.14,
        ny: 0.04 + (i % 2) * 0.055 + (Math.random() - 0.5) * 0.025,
        speed: 0.006 + Math.random() * 0.007,
        phase: Math.random() * Math.PI * 2,
        scaleX: 2.3 + Math.random() * 1.6,
        scaleY: 0.42 + Math.random() * 0.24,
        baseAlpha: 0.13 + Math.random() * 0.07,
      });
    }

    // 6 soft horizontal mist ribbons for Misty Dawn (and silver veil boost in 'mist' weather)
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
        y: 4 + Math.random() * 18,
        r: 0.7 + Math.random() * 0.9,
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

    // 20 pale reed/cattail seed-fluff motes for 'breeze' weather
    for (let i = 0; i < 20; i++) {
      this.seedFluff.push({
        nx: Math.random(),
        ny: 0.06 + Math.random() * 0.88,
        vx: 0.022 + Math.random() * 0.024,
        vy: (Math.random() - 0.5) * 0.004,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 0.8,
        size: 1.6 + Math.random() * 1.9,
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
    weather: WeatherMode = 'still',
    timeOfDay: TimeOfDay = 'dusk',
    awakeningRatio = 1,
  ): void {
    const clampedAwakening = Math.max(0, Math.min(1, awakeningRatio));
    if (!this.initialized) {
      this.mistWeatherBlend = weather === 'mist' ? 1 : 0;
      this.breezeWeatherBlend = weather === 'breeze' ? 1 : 0;
      this.rainWeatherBlend = weather === 'rain' ? 1 : 0;
      this.awakeningBlend = clampedAwakening;
      this.initialized = true;
    } else {
      const smoothRate = Math.min(1, dt * 1.2);
      this.mistWeatherBlend += ((weather === 'mist' ? 1 : 0) - this.mistWeatherBlend) * smoothRate;
      this.breezeWeatherBlend +=
        ((weather === 'breeze' ? 1 : 0) - this.breezeWeatherBlend) * smoothRate;
      this.rainWeatherBlend += ((weather === 'rain' ? 1 : 0) - this.rainWeatherBlend) * smoothRate;
      this.awakeningBlend += (clampedAwakening - this.awakeningBlend) * Math.min(1, dt * 0.9);
    }

    const cloudHex = rgbToHex(palette.cloudTint);
    const skyHorizonHex = rgbToHex(palette.skyHorizon);
    const isJade = timeOfDay === 'jade';
    const isDawn = timeOfDay === 'dawn';
    const isMidnight = timeOfDay === 'midnight';

    // 0. Soft radial-gradient upper sky canopy washes (Mist overcast silver veil / Rain storm slate / Dawn rose-peach)
    const canopyH = Math.max(120, viewH * 0.34);
    const canopyScaleX = (viewW / 160) * 2.1;
    const canopyScaleY = (canopyH * 1.8) / 160;

    this.mistCanopySprite.position.set(viewW * 0.5, 0);
    this.mistCanopySprite.scale.set(canopyScaleX, canopyScaleY * 1.15);
    this.mistCanopySprite.alpha = this.mistWeatherBlend * 0.24;
    this.mistCanopySprite.visible = this.mistCanopySprite.alpha > 0.005;

    this.rainCanopySprite.position.set(viewW * 0.5, 0);
    this.rainCanopySprite.scale.set(canopyScaleX, canopyScaleY * 1.1);
    this.rainCanopySprite.alpha = this.rainWeatherBlend * 0.42;
    this.rainCanopySprite.visible = this.rainCanopySprite.alpha > 0.005;

    this.dawnCanopySprite.position.set(viewW * 0.5, 0);
    this.dawnCanopySprite.scale.set(canopyScaleX, canopyScaleY * 0.95);
    this.dawnCanopySprite.tint = skyHorizonHex;
    this.dawnCanopySprite.alpha = isDawn ? 0.16 * (1 - this.rainWeatherBlend * 0.65) : 0;
    this.dawnCanopySprite.visible = this.dawnCanopySprite.alpha > 0.005;

    // Subtle feathered diagonal dappled sun-shafts dipping softly onto the upper pond during Jade (brighter when awakened!)
    const cg = this.canopyGfx;
    cg.clear();
    if (isJade && this.rainWeatherBlend < 0.85) {
      const sunVis =
        (0.024 + this.awakeningBlend * 0.048) *
        (1 - this.rainWeatherBlend * 0.85) *
        (1 - this.mistWeatherBlend * 0.55);
      for (let i = 0; i < 4; i++) {
        const sway = Math.sin(nowSec * 0.18 + i * 1.7) * 28;
        const x0 = viewW * (0.14 + i * 0.24) + sway;
        const wTop = 34 + (i % 2) * 20;
        const wBot = wTop * 2.2;
        const shaftH = viewH * (0.34 + (i % 2) * 0.08);
        const driftX = shaftH * 0.34;
        const pulse = 0.72 + 0.28 * Math.sin(nowSec * 0.42 + i * 2.1);
        // Outer soft penumbra pass
        cg.moveTo(x0 - 14, 0)
          .lineTo(x0 + wTop + 14, 0)
          .lineTo(x0 + driftX + wBot + 24, shaftH * 1.06)
          .lineTo(x0 + driftX - wBot * 0.34, shaftH * 1.06)
          .closePath()
          .fill({ color: 0xf4ecd0, alpha: sunVis * pulse * 0.45 });
        // Delicate inner beam
        cg.moveTo(x0, 0)
          .lineTo(x0 + wTop, 0)
          .lineTo(x0 + driftX + wBot * 0.88, shaftH * 0.92)
          .lineTo(x0 + driftX - wBot * 0.15, shaftH * 0.92)
          .closePath()
          .fill({ color: 0xf9f2dc, alpha: sunVis * pulse * 0.65 });
      }
    }

    // 1. Drifting watercolor cloud puffs across the upper horizon canopy
    const cloudSpeedMul = 1 + this.breezeWeatherBlend * 1.15 + this.rainWeatherBlend * 0.65;
    const baseCloudVis = isJade ? 0.95 : isDawn ? 0.62 : isMidnight ? 0.18 : 0.45;
    const cloudVis = Math.max(
      baseCloudVis,
      this.breezeWeatherBlend * 0.85,
      this.rainWeatherBlend * 0.9,
    );
    const cloudTint =
      this.rainWeatherBlend > 0.35 ? 0x3b4858 : this.mistWeatherBlend > 0.45 ? 0xdbe3e8 : cloudHex;
    const cloudAlphaMul =
      (isJade ? 0.85 + this.awakeningBlend * 0.3 : 1) * (1 + this.breezeWeatherBlend * 0.28);

    for (const c of this.cloudPuffs) {
      c.nx += c.speed * cloudSpeedMul * dt;
      if (c.nx > 1.28) c.nx = -0.28;
      c.sprite.position.set(c.nx * viewW, c.ny * viewH + Math.sin(nowSec * 0.18 + c.phase) * 5);
      c.sprite.scale.set(
        c.scaleX * (1 + this.rainWeatherBlend * 0.35),
        c.scaleY * (1 + this.rainWeatherBlend * 0.25),
      );
      c.sprite.tint = cloudTint;
      c.sprite.alpha = Math.min(0.38, c.baseAlpha * cloudVis * cloudAlphaMul);
      c.sprite.visible = c.sprite.alpha > 0.008;
    }

    // 2. Dawn / Jade / Dusk drifting mist ribbons + silver fog veil boost during 'mist' weather
    const baseMistTint = isDawn ? rgbToHex(palette.cloudTint) : rgbToHex(palette.wake);
    const mistScaleMul = 1 + this.mistWeatherBlend * 0.65;
    const mistAlphaAdd = this.mistWeatherBlend * 0.14;
    const mistSpeedMul = 1 + this.mistWeatherBlend * 0.45;
    const mistTint = this.mistWeatherBlend > 0.35 ? 0xdde5ea : baseMistTint;
    for (const m of this.mistRibbons) {
      m.nx += m.speed * mistSpeedMul * dt;
      if (m.nx > 1.38) m.nx = -0.38;
      m.sprite.position.set(m.nx * viewW, m.ny * viewH + Math.sin(nowSec * 0.25 + m.phase) * 14);
      m.sprite.scale.set(
        m.baseScaleX * mistScaleMul,
        m.baseScaleY * (1 + this.mistWeatherBlend * 0.55),
      );
      m.sprite.tint = mistTint;
      m.sprite.alpha = Math.min(0.42, m.baseAlpha * atmo.mistAlpha + mistAlphaAdd);
      m.sprite.visible = m.sprite.alpha > 0.006;
    }

    // 3. Screen-space micro-stars, midnight moon-glint, jade spores, dusk petals & breeze seed-fluff
    const g = this.airGfx;
    g.clear();

    if (atmo.starAlpha > 0.02) {
      const starHex = rgbToHex(palette.horizonRim);
      for (const s of this.stars) {
        const twinkle = 0.45 + 0.55 * Math.sin(nowSec * s.freq + s.phase);
        const alpha = atmo.starAlpha * twinkle * 0.78 * (1 - this.rainWeatherBlend * 0.7);
        if (alpha > 0.03) {
          g.circle(s.nx * viewW, s.y, s.r).fill({ color: starHex, alpha });
        }
      }
    }

    // Subtle moon-glint shimmer along upper horizon center-right at Midnight
    if (isMidnight && this.rainWeatherBlend < 0.75) {
      const moonX = viewW * 0.68;
      const moonY = 18;
      const moonAlpha =
        0.24 * (1 - this.rainWeatherBlend * 0.85) * (1 - this.mistWeatherBlend * 0.4);
      const shimmer = 0.82 + 0.18 * Math.sin(nowSec * 1.15);
      g.circle(moonX, moonY, 10).fill({ color: 0xe4eef8, alpha: moonAlpha * 0.28 * shimmer });
      g.circle(moonX, moonY, 4.2).fill({ color: 0xf4f8fc, alpha: moonAlpha * shimmer });
      for (let i = 0; i < 6; i++) {
        const gy = 38 + i * 11;
        const gw = (18 - i * 2) * (0.75 + 0.25 * Math.sin(nowSec * 1.6 + i * 1.4));
        const gx = moonX + Math.sin(nowSec * 0.9 + i * 2.1) * 8;
        g.moveTo(gx - gw * 0.5, gy)
          .lineTo(gx + gw * 0.5, gy)
          .stroke({
            width: 1.1,
            color: 0xdce8f4,
            alpha: moonAlpha * (0.55 - i * 0.07) * shimmer,
            cap: 'round',
          });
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

    if (this.breezeWeatherBlend > 0.02) {
      const fluffHex = 0xf0ece0;
      for (const fl of this.seedFluff) {
        const curlX = Math.sin(nowSec * 1.1 + fl.phase) * 0.005;
        const curlY = Math.sin(nowSec * 0.85 + fl.phase * 1.7) * 0.009;
        fl.nx += (fl.vx + curlX) * dt;
        fl.ny += (fl.vy + curlY) * dt;
        fl.rot += fl.rotSpeed * dt;
        if (fl.nx > 1.06) {
          fl.nx = -0.04;
          fl.ny = 0.06 + Math.random() * 0.88;
        }
        if (fl.ny < 0.02) fl.ny = 0.96;
        if (fl.ny > 0.98) fl.ny = 0.04;

        const sx = fl.nx * viewW;
        const sy = fl.ny * viewH;
        const shimmer = 0.55 + 0.45 * Math.sin(nowSec * 1.9 + fl.phase);
        const alpha = Math.min(0.58, this.breezeWeatherBlend * shimmer * 0.52);
        if (alpha <= 0.02) continue;

        // Delicate reed seed-fluff tuft with trailing silk filament
        g.circle(sx, sy, fl.size * 0.72).fill({ color: fluffHex, alpha: alpha * 0.78 });
        g.circle(sx - 1.2, sy - 0.6, fl.size * 0.42).fill({ color: 0xffffff, alpha });
        const tailLen = fl.size * 2.4;
        g.moveTo(sx, sy)
          .quadraticCurveTo(
            sx - tailLen * 0.5,
            sy + Math.sin(fl.rot) * 2.2,
            sx - tailLen,
            sy + Math.cos(fl.rot) * 1.4,
          )
          .stroke({ width: 0.75, color: fluffHex, alpha: alpha * 0.6, cap: 'round' });
      }
    }
  }
}
