import { type Container, Graphics, Sprite, type Texture } from 'pixi.js';
import { ISO_SQUASH, type WeatherMode, worldToIso } from '../../content/palettes';
import { clamp, lerp } from '../../sim/physics/rowingSim';

interface ScreenRainDrop {
  x: number;
  y: number;
  len: number;
  speed: number;
  alpha: number;
}

interface BreezeWisp {
  x: number;
  z: number;
  h: number;
  vx: number;
  vz: number;
  age: number;
  maxAge: number;
  phase: number;
  size: number;
  tailLen: number;
  isFluff: boolean;
}

interface MistPool {
  sprite: Sprite;
  x: number;
  z: number;
  driftX: number;
  driftZ: number;
  scaleX: number;
  scaleY: number;
  baseAlpha: number;
  phase: number;
  isOver: boolean;
}

type SpawnRippleFn = (
  x: number,
  z: number,
  maxR?: number,
  maxAge?: number,
  width?: number,
  alpha?: number,
  colorOverride?: number,
) => void;

export interface WeatherSystemDeps {
  glowTex: Texture;
  underMistLayer: Container;
  overMistLayer: Container;
  screenRainLayer: Container;
}

export interface WeatherUpdateArgs {
  dt: number;
  nowSec: number;
  weather: WeatherMode;
  camX: number;
  camZ: number;
  worldViewW: number;
  worldViewH: number;
  viewW: number;
  viewH: number;
  wakeHex: number;
  overGfx: Graphics;
  spawnRipple: SpawnRippleFn;
  onRaindropPlink?: (wx: number, wz: number) => void;
}

/** Screen-space rain streaks, drifting breeze fluff/wisps and low silver mist pools. */
export class WeatherSystem {
  private readonly screenRainGfx = new Graphics();
  private readonly screenRain: ScreenRainDrop[] = [];
  private readonly breezeWisps: BreezeWisp[] = [];
  private readonly mistPools: MistPool[] = [];
  private rainRingTimer = 0;
  private rainPlinkTimer = 0;
  private rainOvercastAlpha = 0;
  private breezeWispTimer = 0;
  private breezeAlpha = 0;
  private mistAlpha = 0;

  constructor(deps: WeatherSystemDeps) {
    deps.screenRainLayer.addChild(this.screenRainGfx);

    // Soft low silver mist pools (radial-gradient textures, never hard-edged stacked circles)
    for (let i = 0; i < 12; i++) {
      const isOver = i >= 8;
      const sprite = new Sprite(deps.glowTex);
      sprite.anchor.set(0.5);
      sprite.blendMode = 'screen';
      sprite.tint = isOver ? 0xd2e0ea : 0xbdcdd9;
      sprite.alpha = 0;
      if (isOver) {
        deps.overMistLayer.addChild(sprite);
      } else {
        deps.underMistLayer.addChild(sprite);
      }
      const scaleX = isOver ? 6.5 + Math.random() * 4.5 : 8.5 + Math.random() * 6.0;
      this.mistPools.push({
        sprite,
        x: (Math.random() - 0.5) * 1500,
        z: (Math.random() - 0.5) * 1200,
        driftX: (isOver ? 16 : 11) + Math.random() * 10,
        driftZ: (Math.random() - 0.5) * 4,
        scaleX,
        scaleY: scaleX * ISO_SQUASH * (0.72 + Math.random() * 0.25),
        baseAlpha: isOver ? 0.08 + Math.random() * 0.05 : 0.11 + Math.random() * 0.06,
        phase: Math.random() * Math.PI * 2,
        isOver,
      });
    }

    // 115 ultra-fine screen-space diagonal rain streaks
    for (let i = 0; i < 115; i++) {
      this.screenRain.push({
        x: Math.random() * 1920,
        y: Math.random() * 1080,
        len: 14 + Math.random() * 14,
        speed: 620 + Math.random() * 220,
        alpha: 0.14 + Math.random() * 0.16,
      });
    }
  }

  public updateAndRender(args: WeatherUpdateArgs): void {
    const {
      dt,
      nowSec,
      weather,
      camX,
      camZ,
      worldViewW,
      worldViewH,
      viewW,
      viewH,
      wakeHex,
      overGfx: og,
      spawnRipple,
      onRaindropPlink,
    } = args;

    // Weather effects: Rain, Breeze cottony seed-fluff wisps, and Mist silver pools
    const isRaining = weather === 'rain';
    this.rainOvercastAlpha = lerp(
      this.rainOvercastAlpha,
      isRaining ? 0.16 : 0,
      Math.min(1, dt * 2.5),
    );
    const srg = this.screenRainGfx;
    srg.clear();

    if (this.rainOvercastAlpha > 0.005) {
      srg.rect(0, 0, viewW, viewH).fill({ color: 0x0d161e, alpha: this.rainOvercastAlpha });
    }

    if (isRaining) {
      for (const drop of this.screenRain) {
        drop.x -= drop.speed * 0.18 * dt;
        drop.y += drop.speed * dt;
        if (drop.y > viewH + 24 || drop.x < -24) {
          drop.x = Math.random() * (viewW + 180);
          drop.y = -20 - Math.random() * 80;
        }
        srg
          .moveTo(drop.x, drop.y)
          .lineTo(drop.x + drop.len * 0.18, drop.y - drop.len)
          .stroke({ width: 0.9, color: wakeHex, alpha: drop.alpha, cap: 'round' });
      }

      // World-space concentric surface impact rings across visible pond
      this.rainRingTimer -= dt;
      if (this.rainRingTimer <= 0) {
        const rx = camX + (Math.random() - 0.5) * worldViewW * 0.95;
        const rz = camZ + (Math.random() - 0.5) * (worldViewH / ISO_SQUASH) * 0.9;
        spawnRipple(rx, rz, 14 + Math.random() * 10, 0.72 + Math.random() * 0.35, 0.85, 0.34);
        this.rainRingTimer = 0.055;
      }

      this.rainPlinkTimer -= dt;
      if (this.rainPlinkTimer <= 0) {
        const px = camX + (Math.random() - 0.5) * worldViewW * 0.7;
        const pz = camZ + (Math.random() - 0.5) * (worldViewH / ISO_SQUASH) * 0.7;
        onRaindropPlink?.(px, pz);
        this.rainPlinkTimer = 0.28 + Math.random() * 0.34;
      }
    }

    // Breeze: pale cottony seed-fluff & drifting wisp particles gliding across the pond
    const isBreezing = weather === 'breeze';
    this.breezeAlpha = lerp(this.breezeAlpha, isBreezing ? 1 : 0, Math.min(1, dt * 1.8));
    if (isBreezing) {
      this.breezeWispTimer -= dt;
      if (this.breezeWispTimer <= 0 && this.breezeWisps.length < 28) {
        const isFluff = Math.random() < 0.62;
        this.breezeWisps.push({
          x: camX - worldViewW * 0.6 - Math.random() * 140,
          z: camZ + (Math.random() - 0.5) * (worldViewH / ISO_SQUASH) * 1.15,
          h: 18 + Math.random() * 42,
          vx: (isFluff ? 56 : 118) + Math.random() * (isFluff ? 28 : 48),
          vz: 8 + Math.random() * 16,
          age: 0,
          maxAge: isFluff ? 7.5 + Math.random() * 3.5 : 3.2 + Math.random() * 1.8,
          phase: Math.random() * Math.PI * 2,
          size: isFluff ? 1.5 + Math.random() * 1.3 : 1.0,
          tailLen: isFluff ? 6 + Math.random() * 5 : 34 + Math.random() * 28,
          isFluff,
        });
        this.breezeWispTimer = 0.22 + Math.random() * 0.24;
      }
    }
    for (let i = this.breezeWisps.length - 1; i >= 0; i--) {
      const bw = this.breezeWisps[i];
      bw.age += dt;
      if (bw.age >= bw.maxAge) {
        this.breezeWisps.splice(i, 1);
        continue;
      }
      const gust = Math.sin(nowSec * 1.35 + bw.phase);
      bw.x += (bw.vx + gust * 14) * dt;
      bw.z += (bw.vz + Math.cos(nowSec * 1.1 + bw.phase) * 9) * dt;
      const lifeFrac = clamp(bw.age / bw.maxAge, 0, 1);
      const env = Math.sin(lifeFrac * Math.PI) * this.breezeAlpha;
      if (env <= 0.005) continue;
      const bobY = Math.sin(nowSec * 2.1 + bw.phase) * (bw.isFluff ? 6 : 2.5);
      const iso = worldToIso(bw.x, bw.z);
      const py = iso.y - bw.h + bobY;
      if (bw.isFluff) {
        // Delicate drifting cotton seed-fluff with a faint trailing filament
        og.moveTo(iso.x, py)
          .lineTo(iso.x - bw.tailLen, py - 1.5 + gust * 1.8)
          .stroke({ width: 0.7, color: 0xe6ece2, alpha: env * 0.36, cap: 'round' });
        og.circle(iso.x, py, bw.size).fill({ color: 0xf4f5ec, alpha: env * 0.62 });
      } else {
        // Fine sweeping breeze wisp gliding across the pond
        og.moveTo(iso.x - bw.tailLen, py - gust * 3)
          .quadraticCurveTo(iso.x - bw.tailLen * 0.45, py + gust * 4, iso.x, py)
          .stroke({ width: 0.9, color: 0xdce6e0, alpha: env * 0.24, cap: 'round' });
      }
    }

    // Mist: gentle drifting low silver mist pools on underLayer & overLayer
    const isMisty = weather === 'mist';
    this.mistAlpha = lerp(this.mistAlpha, isMisty ? 1 : 0, Math.min(1, dt * 1.2));
    const mistWrapW = Math.max(1520, worldViewW * 1.45);
    const mistWrapH = Math.max(1120, (worldViewH / ISO_SQUASH) * 1.45);
    for (const mp of this.mistPools) {
      if (this.mistAlpha <= 0.004) {
        mp.sprite.alpha = 0;
        continue;
      }
      mp.x += mp.driftX * dt;
      mp.z += (mp.driftZ + Math.sin(nowSec * 0.28 + mp.phase) * 3.5) * dt;
      // Keep mist pools smoothly wrapped around the active camera view
      while (mp.x - camX > mistWrapW * 0.5) mp.x -= mistWrapW;
      while (mp.x - camX < -mistWrapW * 0.5) mp.x += mistWrapW;
      while (mp.z - camZ > mistWrapH * 0.5) mp.z -= mistWrapH;
      while (mp.z - camZ < -mistWrapH * 0.5) mp.z += mistWrapH;
      const iso = worldToIso(mp.x, mp.z);
      const breathe = 0.86 + Math.sin(nowSec * 0.42 + mp.phase) * 0.14;
      mp.sprite.position.set(iso.x, iso.y - (mp.isOver ? 16 : 2));
      mp.sprite.scale.set(
        mp.scaleX * (0.95 + Math.sin(nowSec * 0.22 + mp.phase) * 0.08),
        mp.scaleY * (0.95 + Math.cos(nowSec * 0.2 + mp.phase) * 0.06),
      );
      mp.sprite.alpha = mp.baseAlpha * breathe * this.mistAlpha;
    }
  }

  public shiftOrigin(shiftX: number, shiftZ: number): void {
    for (const bw of this.breezeWisps) {
      bw.x += shiftX;
      bw.z += shiftZ;
    }
    for (const mp of this.mistPools) {
      mp.x += shiftX;
      mp.z += shiftZ;
    }
  }
}
