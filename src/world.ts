import type RAPIER from '@dimforge/rapier2d-compat';
import alea from 'alea';
import { GlowFilter } from 'pixi-filters';
import { Container, Graphics, type Renderer, Sprite, type Texture } from 'pixi.js';
import { createNoise2D } from 'simplex-noise';
import { clamp, lerp } from './rowing';
import { CHUNK_SIZE, ISO_SQUASH, type PondPalette, rgbToHex, worldToIso } from './theme';
import type { WakeSample } from './vfx';

const INK = 0x0d1216;

const LANDMARKS = [
  'Whispering Reeds',
  'Lantern Cove',
  'Mossy Shallows',
  'Willow Drift',
  'Lotus Basin',
  'Silver Bend',
  'Quiet Marsh',
  'Dragonfly Reach',
  'Moonlit Inlet',
  'Cattail Hollow',
];

export interface FrogState {
  present: boolean;
  returnTimer: number;
  blinkTimer: number;
  croakTimer: number;
  leaping: boolean;
  leapT: number;
  leapDur: number;
  startX: number;
  startZ: number;
  targetX: number;
  targetZ: number;
}

export interface LilyPad {
  x: number;
  z: number;
  ox: number;
  oz: number;
  vx: number;
  vz: number;
  r: number;
  notchAngle: number;
  hasLotus: boolean;
  frog: FrogState | null;
  container: Container;
  gfx: Graphics;
}

export interface ReedCluster {
  x: number;
  z: number;
  bend: number;
  bendVel: number;
  stalks: { dx: number; h: number; lean: number; hasCattail: boolean }[];
  rustleCooldown: number;
  container: Container;
  gfx: Graphics;
}

export interface Island {
  x: number;
  z: number;
  r: number;
  pts: { x: number; y: number }[];
  rocks: { dx: number; dy: number; rx: number; ry: number }[];
  tufts: { dx: number; dy: number; h: number; phase: number }[];
  collider?: RAPIER.Collider;
  body?: RAPIER.RigidBody;
  container: Container;
  gfx: Graphics;
}

export interface StoneLantern {
  id: string;
  x: number;
  z: number;
  lit: boolean;
  glowBoost: number;
  pitchIdx: number;
  container: Container;
  gfx: Graphics;
  glow: GlowFilter;
  lightPool: Sprite;
}

export interface PondFish {
  x: number;
  z: number;
  vx: number;
  vz: number;
  homeX: number;
  homeZ: number;
  size: number;
  phase: number;
  breaching: boolean;
  breachT: number;
  breachDur: number;
  arcH: number;
  container: Container;
  gfx: Graphics;
}

export interface DriftingLeaf {
  x: number;
  z: number;
  vx: number;
  vz: number;
  rot: number;
  rotSpeed: number;
  size: number;
}

export interface Dragonfly {
  x: number;
  z: number;
  h: number;
  vx: number;
  vz: number;
  phase: number;
  perched: boolean;
  perchCooldown: number;
}

export interface WishLantern {
  x: number;
  z: number;
  vx: number;
  vz: number;
  age: number;
  phase: number;
  container: Container;
  gfx: Graphics;
  lightPool: Sprite;
}

export interface PondChunk {
  key: string;
  cx: number;
  cz: number;
  landmark: string;
  depthContainer: Container;
  islands: Island[];
  pads: LilyPad[];
  reeds: ReedCluster[];
  lantern: StoneLantern;
  fish: PondFish[];
  leaves: DriftingLeaf[];
}

export interface WorldCallbacks {
  onLanternLit: (lan: StoneLantern) => void;
  onFrogLeap: (wx: number, wz: number) => void;
  onFrogCroak: (wx: number, wz: number) => void;
  onFishBreach: (wx: number, wz: number) => void;
  onFishSplash: (wx: number, wz: number) => void;
  onReedRustle: (wx: number, wz: number) => void;
  onDragonflyPerch: () => void;
}

export class PondWorld {
  public readonly waterLayer = new Container();
  public readonly surfaceLayer = new Container();
  public readonly entityLayer = new Container();
  public readonly airLayer = new Container();
  public readonly lightLayer = new Container();

  public readonly chunks = new Map<string, PondChunk>();
  public readonly discovered = new Set<string>(['0,0']);
  public readonly litSanctuaries = new Set<string>(['lan:0,0']);
  public readonly wishLanterns: WishLantern[] = [];

  private readonly noise2D = createNoise2D(alea('stillwater-pond-v8'));
  private readonly depthGroup = new Container();
  private readonly waveStrokesGfx = new Graphics();
  private readonly surfaceGfx = new Graphics();
  private readonly dragonflyGfx = new Graphics();
  private readonly glowPoolTex: Texture;
  private readonly dragonflies: Dragonfly[] = [];

  constructor(renderer: Renderer) {
    this.waterLayer.addChild(this.depthGroup);
    this.waterLayer.addChild(this.waveStrokesGfx);
    this.surfaceLayer.addChild(this.surfaceGfx);
    this.entityLayer.sortableChildren = true;
    this.airLayer.addChild(this.dragonflyGfx);

    // Pre-bake soft radial glow texture for additive lantern light pools
    const g = new Graphics();
    for (let r = 64; r >= 8; r -= 8) {
      g.circle(64, 64, r).fill({ color: 0xffffff, alpha: 0.045 });
    }
    this.glowPoolTex = renderer.generateTexture(g);
    g.destroy();

    // Seed 5 lively pond dragonflies
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      this.dragonflies.push({
        x: Math.cos(a) * 190,
        z: Math.sin(a) * 140,
        h: 26 + i * 4,
        vx: 0,
        vz: 0,
        phase: i * 1.3,
        perched: false,
        perchCooldown: 0,
      });
    }
  }

  public spawnWishLantern(wx: number, wz: number): WishLantern {
    const container = new Container();
    const gfx = new Graphics();
    container.addChild(gfx);
    this.entityLayer.addChild(container);

    const lightPool = new Sprite(this.glowPoolTex);
    lightPool.anchor.set(0.5);
    lightPool.blendMode = 'add';
    lightPool.scale.set(1.25);
    lightPool.alpha = 0.45;
    this.lightLayer.addChild(lightPool);

    const wl: WishLantern = {
      x: wx,
      z: wz,
      vx: 7 + (Math.random() - 0.5) * 4,
      vz: -4 + (Math.random() - 0.5) * 5,
      age: 0,
      phase: Math.random() * Math.PI * 2,
      container,
      gfx,
      lightPool,
    };
    this.wishLanterns.push(wl);
    if (this.wishLanterns.length > 16) {
      const old = this.wishLanterns.shift();
      if (old) {
        old.container.destroy({ children: true });
        old.lightPool.destroy();
      }
    }
    return wl;
  }

  public ensureChunks(
    boatX: number,
    boatZ: number,
    rapier: typeof RAPIER | null,
    physicsWorld: RAPIER.World | null,
    onDiscoverArea: (name: string) => void,
  ): void {
    const pcx = Math.floor(boatX / CHUNK_SIZE);
    const pcz = Math.floor(boatZ / CHUNK_SIZE);

    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const cx = pcx + dx;
        const cz = pcz + dz;
        const key = `${cx},${cz}`;
        if (!this.chunks.has(key)) {
          const ch = this.generateChunk(cx, cz, key, rapier, physicsWorld);
          this.chunks.set(key, ch);
        }
        if (dx === 0 && dz === 0 && !this.discovered.has(key)) {
          this.discovered.add(key);
          const ch = this.chunks.get(key);
          if (ch) onDiscoverArea(ch.landmark);
        }
      }
    }

    // Unload distant chunks beyond 2 rings to keep memory & Rapier bodies bounded
    for (const [key, ch] of this.chunks.entries()) {
      if (Math.abs(ch.cx - pcx) > 2 || Math.abs(ch.cz - pcz) > 2) {
        this.unloadChunk(ch, physicsWorld);
        this.chunks.delete(key);
      }
    }
  }

  private unloadChunk(ch: PondChunk, physicsWorld: RAPIER.World | null): void {
    ch.depthContainer.destroy({ children: true });
    for (const isl of ch.islands) {
      isl.container.destroy({ children: true });
      if (physicsWorld && isl.body) {
        physicsWorld.removeRigidBody(isl.body);
      }
    }
    for (const pad of ch.pads) pad.container.destroy({ children: true });
    for (const reed of ch.reeds) reed.container.destroy({ children: true });
    for (const f of ch.fish) f.container.destroy({ children: true });
    ch.lantern.container.destroy({ children: true });
    ch.lantern.lightPool.destroy();
  }

  private generateChunk(
    cx: number,
    cz: number,
    key: string,
    rapier: typeof RAPIER | null,
    physicsWorld: RAPIER.World | null,
  ): PondChunk {
    const rng = alea(`chunk:${key}`);
    const ox = cx * CHUNK_SIZE;
    const oz = cz * CHUNK_SIZE;

    // 1. Static 10-point organic quadratic-bezier depth clouds (cached as GPU texture!)
    const depthContainer = new Container();
    const depthGfx = new Graphics();
    for (let i = 0; i < 5; i++) {
      const px = ox + 80 + rng() * (CHUNK_SIZE - 160);
      const pz = oz + 80 + rng() * (CHUNK_SIZE - 160);
      const rx = 75 + rng() * 80;
      const rz = 46 + rng() * 52;
      const iso = worldToIso(px, pz);
      const lighter = this.noise2D(px * 0.002, pz * 0.002) > 0;
      const pts: { x: number; y: number }[] = [];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        const wob = 0.78 + rng() * 0.42;
        pts.push({
          x: iso.x + Math.cos(a) * rx * wob,
          y: iso.y + Math.sin(a) * rz * ISO_SQUASH * wob,
        });
      }
      this.traceSmoothClosedLoop(depthGfx, pts);
      depthGfx.fill({
        color: lighter ? 0xffffff : 0x000000,
        alpha: lighter ? 0.048 : 0.14,
      });
    }
    depthContainer.addChild(depthGfx);
    depthContainer.cacheAsTexture(true);
    this.depthGroup.addChild(depthContainer);

    // 2. Organic mossy islands (+ guaranteed scenic origin sanctuary at (340, -210))
    const islands: Island[] = [];
    const makeIsland = (x: number, z: number, r: number): void => {
      const pts: { x: number; y: number }[] = [];
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const wob = 0.84 + rng() * 0.32;
        pts.push({ x: Math.cos(a) * r * wob, y: Math.sin(a) * r * ISO_SQUASH * wob });
      }
      const rocks = Array.from({ length: 2 + Math.floor(rng() * 3) }, () => ({
        dx: (rng() - 0.5) * r * 0.9,
        dy: (rng() - 0.5) * r * ISO_SQUASH * 0.7,
        rx: 5 + rng() * 7,
        ry: 3.5 + rng() * 4.5,
      }));
      const tufts = Array.from({ length: 4 + Math.floor(rng() * 4) }, () => ({
        dx: (rng() - 0.5) * r * 1.05,
        dy: (rng() - 0.5) * r * ISO_SQUASH * 0.75,
        h: 12 + rng() * 14,
        phase: rng() * Math.PI * 2,
      }));

      let body: RAPIER.RigidBody | undefined;
      let collider: RAPIER.Collider | undefined;
      if (rapier && physicsWorld) {
        body = physicsWorld.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(x, z));
        collider = physicsWorld.createCollider(rapier.ColliderDesc.ball(r * 0.95), body);
      }

      const container = new Container();
      const gfx = new Graphics();
      container.addChild(gfx);
      container.zIndex = Math.round(z);
      this.entityLayer.addChild(container);
      islands.push({ x, z, r, pts, rocks, tufts, collider, body, container, gfx });
    };

    if (cx === 0 && cz === 0) {
      makeIsland(340, -210, 62);
    }
    for (let i = 0; i < 2; i++) {
      const x = ox + 140 + rng() * (CHUNK_SIZE - 280);
      const z = oz + 140 + rng() * (CHUNK_SIZE - 280);
      if (Math.hypot(x, z) < 210) continue;
      if (cx === 0 && cz === 0 && Math.hypot(x - 340, z + 210) < 170) continue;
      makeIsland(x, z, 44 + rng() * 32);
    }

    // 3. Individual Z-sorted notched lily pads with lotuses & breathing/leaping frogs
    const pads: LilyPad[] = [];
    for (let c = 0; c < 6; c++) {
      const cxp = ox + 90 + rng() * (CHUNK_SIZE - 180);
      const czp = oz + 90 + rng() * (CHUNK_SIZE - 180);
      const n = 2 + Math.floor(rng() * 3);
      for (let i = 0; i < n; i++) {
        const px = cxp + (rng() - 0.5) * 74;
        const pz = czp + (rng() - 0.5) * 62;
        if (islands.some((isl) => Math.hypot(px - isl.x, pz - isl.z) < isl.r + 24)) continue;

        const container = new Container();
        const gfx = new Graphics();
        container.addChild(gfx);
        container.zIndex = Math.round(pz);
        this.entityLayer.addChild(container);

        const hasFrog = i === 1 && rng() < 0.44;
        pads.push({
          x: px,
          z: pz,
          ox: 0,
          oz: 0,
          vx: 0,
          vz: 0,
          r: 15 + rng() * 10,
          notchAngle: rng() * Math.PI * 2,
          hasLotus: i === 0 && rng() < 0.48,
          frog: hasFrog
            ? {
                present: true,
                returnTimer: 0,
                blinkTimer: 1.5 + rng() * 4,
                croakTimer: 3 + rng() * 7,
                leaping: false,
                leapT: 0,
                leapDur: 0.72,
                startX: px,
                startZ: pz,
                targetX: px,
                targetZ: pz,
              }
            : null,
          container,
          gfx,
        });
      }
    }

    // 4. Individual Z-sorted curved swaying cattail reed clusters
    const reeds: ReedCluster[] = [];
    for (let r = 0; r < 7; r++) {
      const rx = ox + 75 + rng() * (CHUNK_SIZE - 150);
      const rz = oz + 75 + rng() * (CHUNK_SIZE - 150);
      const count = 3 + Math.floor(rng() * 3);
      const stalks = Array.from({ length: count }, (_, idx) => ({
        dx: (idx - count * 0.5) * 5.2 + (rng() - 0.5) * 2.5,
        h: 24 + rng() * 14,
        lean: (rng() - 0.5) * 8,
        hasCattail: idx % 2 === 0 || rng() < 0.55,
      }));
      const container = new Container();
      const gfx = new Graphics();
      container.addChild(gfx);
      container.zIndex = Math.round(rz);
      this.entityLayer.addChild(container);
      reeds.push({ x: rx, z: rz, bend: 0, bendVel: 0, stalks, rustleCooldown: 0, container, gfx });
    }

    // 5. Multi-tier stone tōrō lantern sanctuary (pre-lit at origin sanctuary!)
    const isOrigin = cx === 0 && cz === 0;
    const lanX = isOrigin ? 340 : ox + 170 + rng() * (CHUNK_SIZE - 340);
    const lanZ = isOrigin ? -210 : oz + 170 + rng() * (CHUNK_SIZE - 340);
    const lanId = `lan:${key}`;
    const glow = new GlowFilter({ distance: 20, outerStrength: 0, color: 0xf6c276 });
    const lanContainer = new Container();
    const lanGfx = new Graphics();
    lanGfx.filters = [glow];
    lanContainer.addChild(lanGfx);
    lanContainer.zIndex = Math.round(lanZ + 8);
    this.entityLayer.addChild(lanContainer);

    const lightPool = new Sprite(this.glowPoolTex);
    lightPool.anchor.set(0.5);
    lightPool.blendMode = 'add';
    lightPool.scale.set(2.35, 1.55);
    lightPool.alpha = 0;
    this.lightLayer.addChild(lightPool);

    // 6. Chunk-resident swimming underwater & breaching fish
    const fish: PondFish[] = Array.from({ length: 3 }, () => {
      const fx = ox + 120 + rng() * (CHUNK_SIZE - 240);
      const fz = oz + 120 + rng() * (CHUNK_SIZE - 240);
      const a = rng() * Math.PI * 2;
      const fc = new Container();
      const fg = new Graphics();
      fc.addChild(fg);
      fc.visible = false;
      this.entityLayer.addChild(fc);
      return {
        x: fx,
        z: fz,
        vx: Math.cos(a) * 24,
        vz: Math.sin(a) * 18,
        homeX: fx,
        homeZ: fz,
        size: 7.5 + rng() * 3.8,
        phase: rng() * Math.PI * 2,
        breaching: false,
        breachT: 0,
        breachDur: 0.92,
        arcH: 24 + rng() * 14,
        container: fc,
        gfx: fg,
      };
    });

    // 7. Drifting autumn leaves
    const leaves: DriftingLeaf[] = Array.from({ length: 5 }, () => ({
      x: ox + rng() * CHUNK_SIZE,
      z: oz + rng() * CHUNK_SIZE,
      vx: 3 + rng() * 4,
      vz: (rng() - 0.5) * 3,
      rot: rng() * Math.PI * 2,
      rotSpeed: (rng() - 0.5) * 0.6,
      size: 3.4 + rng() * 2.4,
    }));

    return {
      key,
      cx,
      cz,
      landmark: isOrigin
        ? 'Lantern Cove'
        : LANDMARKS[Math.abs(cx * 7 + cz * 13) % LANDMARKS.length],
      depthContainer,
      islands,
      pads,
      reeds,
      lantern: {
        id: lanId,
        x: lanX,
        z: lanZ,
        lit: this.litSanctuaries.has(lanId),
        glowBoost: isOrigin ? 0.6 : 0,
        pitchIdx: Math.abs(cx * 3 + cz * 5) % 9,
        container: lanContainer,
        gfx: lanGfx,
        glow,
        lightPool,
      },
      fish,
      leaves,
    };
  }

  /** Direct click hit-testing against nearby lanterns, frogs, and fish. */
  public tryInteractAt(wx: number, wz: number, cb: WorldCallbacks): boolean {
    for (const ch of this.chunks.values()) {
      // 1. Stone lantern click
      const lan = ch.lantern;
      if (Math.hypot(wx - lan.x, wz - lan.z) < 52) {
        lan.lit = true;
        lan.glowBoost = 1.25;
        this.litSanctuaries.add(lan.id);
        cb.onLanternLit(lan);
        return true;
      }

      // 2. Frog click -> leap & croak!
      for (const pad of ch.pads) {
        if (pad.frog?.present && !pad.frog.leaping) {
          const fx = pad.x + pad.ox;
          const fz = pad.z + pad.oz;
          if (Math.hypot(wx - fx, wz - fz) < pad.r + 18) {
            this.triggerFrogLeap(pad, fx - wx, fz - wz, cb);
            return true;
          }
        }
      }

      // 3. Swimming fish click -> breach & splash!
      for (const f of ch.fish) {
        if (!f.breaching && Math.hypot(wx - f.x, wz - f.z) < 40) {
          this.triggerFishBreach(f, cb);
          return true;
        }
      }
    }
    return false;
  }

  /** Water chime echoes off nearby lanterns & startles fish into leaping. */
  public triggerChimeWave(wx: number, wz: number, cb: WorldCallbacks): void {
    for (const ch of this.chunks.values()) {
      const lan = ch.lantern;
      const dist = Math.hypot(lan.x - wx, lan.z - wz);
      if (dist < 480) {
        const delayMs = Math.round(clamp(dist * 1.4, 140, 720));
        setTimeout(() => {
          if (!this.chunks.has(ch.key)) return;
          lan.lit = true;
          lan.glowBoost = 1.2;
          this.litSanctuaries.add(lan.id);
          cb.onLanternLit(lan);
        }, delayMs);
      }

      for (const f of ch.fish) {
        const fd = Math.hypot(f.x - wx, f.z - wz);
        if (!f.breaching && fd < 280) {
          this.triggerFishBreach(f, cb);
        }
      }
    }
  }

  public getNearestLanternWarmth(boatX: number, boatZ: number): number {
    let best = 0;
    for (const ch of this.chunks.values()) {
      if (!ch.lantern.lit) continue;
      const d = Math.hypot(ch.lantern.x - boatX, ch.lantern.z - boatZ);
      best = Math.max(best, clamp(1 - d / 260, 0, 1));
    }
    for (const wl of this.wishLanterns) {
      const d = Math.hypot(wl.x - boatX, wl.z - boatZ);
      best = Math.max(best, clamp(1 - d / 190, 0, 0.8));
    }
    return best;
  }

  public countNearbySources(boatX: number, boatZ: number): number {
    let count = 0;
    for (const ch of this.chunks.values()) {
      if (ch.lantern.lit && Math.hypot(ch.lantern.x - boatX, ch.lantern.z - boatZ) < 520) count++;
      for (const p of ch.pads) {
        if (p.frog?.present && Math.hypot(p.x - boatX, p.z - boatZ) < 420) count++;
      }
      for (const f of ch.fish) {
        if (Math.hypot(f.x - boatX, f.z - boatZ) < 380) count++;
      }
    }
    return count + this.wishLanterns.length;
  }

  private triggerFrogLeap(pad: LilyPad, dx: number, dz: number, cb: WorldCallbacks): void {
    const frog = pad.frog;
    if (!frog) return;
    const len = Math.hypot(dx, dz) || 1;
    const fx = pad.x + pad.ox;
    const fz = pad.z + pad.oz;
    frog.leaping = true;
    frog.leapT = 0;
    frog.startX = fx;
    frog.startZ = fz;
    frog.targetX = fx + (dx / len) * 68;
    frog.targetZ = fz + (dz / len) * 52;
    cb.onFrogCroak(fx, fz);
    cb.onFrogLeap(fx, fz);
  }

  private triggerFishBreach(f: PondFish, cb: WorldCallbacks): void {
    f.breaching = true;
    f.breachT = 0;
    f.breachDur = 0.88 + Math.random() * 0.25;
    const spd = Math.hypot(f.vx, f.vz) || 1;
    f.vx = (f.vx / spd) * 64;
    f.vz = (f.vz / spd) * 44;
    cb.onFishBreach(f.x, f.z);
  }

  public updateAndRender(
    dt: number,
    nowSec: number,
    boatX: number,
    boatZ: number,
    boatVx: number,
    boatVz: number,
    boatFacing: number,
    camX: number,
    camZ: number,
    viewW: number,
    viewH: number,
    hoverWorld: { x: number; z: number } | null,
    wake: WakeSample[],
    palette: PondPalette,
    cb: WorldCallbacks,
  ): void {
    const cullX = viewW * 0.65 + 160;
    const cullZ = (viewH * 0.65) / ISO_SQUASH + 200;
    const isVisible = (wx: number, wz: number): boolean =>
      Math.abs(wx - camX) < cullX && Math.abs(wz - camZ) < cullZ;

    // 1. Animated hand-drawn water strokes parallax grid
    this.renderWaterStrokes(nowSec, camX, camZ, viewW, viewH, palette);

    // 2. Clear surface layer (underwater fish silhouettes + drifting leaves)
    const sg = this.surfaceGfx;
    sg.clear();

    const bankHex = rgbToHex(palette.bank);
    const mossHex = rgbToHex(palette.bankMoss);
    const rimHex = rgbToHex(palette.bankRim);
    const lilyHex = rgbToHex(palette.lily);
    const lilyHiHex = rgbToHex(palette.lilyHi);
    const lilyDarkHex = rgbToHex(palette.lilyDark);
    const lotusHex = rgbToHex(palette.lotus);
    const lotusInnerHex = rgbToHex(palette.lotusInner);
    const frogHex = rgbToHex(palette.frog);
    const reedHex = rgbToHex(palette.reedStem);
    const reedHiHex = rgbToHex(palette.reedHi);
    const catHex = rgbToHex(palette.cattail);
    const lanHex = rgbToHex(palette.lanternGlow);
    const lanRefHex = rgbToHex(palette.lanternReflect);
    const fishStrokeHex = rgbToHex(palette.fishStroke);
    const fishBreachHex = rgbToHex(palette.fishBreach);
    const leafHex = rgbToHex(palette.leaf);
    const rippleHex = rgbToHex(palette.ripple);

    for (const ch of this.chunks.values()) {
      // Drifting autumn leaves
      for (const lf of ch.leaves) {
        lf.x += (lf.vx + Math.sin(nowSec * 0.7 + lf.rot) * 3) * dt;
        lf.z += (lf.vz + Math.cos(nowSec * 0.6 + lf.rot) * 2) * dt;
        lf.rot += lf.rotSpeed * dt;
        if (!isVisible(lf.x, lf.z)) continue;
        const iso = worldToIso(lf.x, lf.z);
        const ca = Math.cos(lf.rot);
        const sa = Math.sin(lf.rot);
        sg.moveTo(iso.x - ca * lf.size, iso.y - sa * lf.size * 0.6)
          .quadraticCurveTo(
            iso.x - sa * lf.size * 0.7,
            iso.y + ca * lf.size * 0.5,
            iso.x + ca * lf.size,
            iso.y + sa * lf.size * 0.6,
          )
          .quadraticCurveTo(
            iso.x + sa * lf.size * 0.7,
            iso.y - ca * lf.size * 0.5,
            iso.x - ca * lf.size,
            iso.y - sa * lf.size * 0.6,
          )
          .closePath()
          .fill({ color: leafHex, alpha: 0.82 })
          .stroke({ width: 0.9, color: INK, alpha: 0.7 });
      }

      // Organic mossy islands (each in its own Z-sorted container)
      for (const isl of ch.islands) {
        const vis = isVisible(isl.x, isl.z);
        isl.container.visible = vis;
        if (!vis) continue;
        const iso = worldToIso(isl.x, isl.z);
        isl.container.position.set(iso.x, iso.y);
        const g = isl.gfx;
        g.clear();

        // Water ripple rim around bank
        const rimPulse = 1.07 + Math.sin(nowSec * 1.4 + isl.x * 0.02) * 0.02;
        this.traceSmoothClosedLoop(
          g,
          isl.pts.map((p) => ({ x: p.x * rimPulse, y: p.y * rimPulse + 2 })),
        );
        g.stroke({ width: 1.4, color: rippleHex, alpha: 0.42 });

        // Dark bank base + cream ink contour
        this.traceSmoothClosedLoop(g, isl.pts);
        g.fill(bankHex).stroke({ width: 2.2, color: rimHex, alpha: 0.84 });

        // Inner mossy plateau
        this.traceSmoothClosedLoop(
          g,
          isl.pts.map((p) => ({ x: p.x * 0.76, y: p.y * 0.72 - 2.5 })),
        );
        g.fill(mossHex).stroke({ width: 1.3, color: INK, alpha: 0.65 });

        // River stones
        for (const rk of isl.rocks) {
          g.ellipse(rk.dx, rk.dy - 2, rk.rx, rk.ry)
            .fill(0x525d64)
            .stroke({ width: 1.2, color: INK });
        }

        // Swaying grass & cattail tufts
        const wind = Math.sin(nowSec * 1.7 + isl.x * 0.01) * 2.5;
        for (const tf of isl.tufts) {
          const tipX = tf.dx + wind + Math.sin(nowSec * 2 + tf.phase) * 1.4;
          const tipY = tf.dy - tf.h;
          g.moveTo(tf.dx, tf.dy)
            .quadraticCurveTo(tf.dx + wind * 0.4, tf.dy - tf.h * 0.55, tipX, tipY)
            .stroke({ width: 1.6, color: reedHiHex, cap: 'round' });
        }
      }

      // Notched lily pads + lotuses + breathing/blinking/leaping frogs
      for (const pad of ch.pads) {
        const px = pad.x + pad.ox;
        const pz = pad.z + pad.oz;
        const d = Math.hypot(boatX - px, boatZ - pz);
        const pushR = pad.r + 40;
        if (d < pushR && d > 0.1) {
          const f = (pushR - d) * 3.8;
          pad.vx += ((px - boatX) / d) * f * dt;
          pad.vz += ((pz - boatZ) / d) * f * dt;
          if (pad.frog?.present && !pad.frog.leaping && d < pad.r + 52) {
            this.triggerFrogLeap(pad, px - boatX, pz - boatZ, cb);
          }
        }
        if (d < 240) {
          for (let i = 0; i < wake.length; i += 3) {
            const wk = wake[i];
            const spread = 10 + wk.age * (26 + wk.speed * 0.25);
            const wd = Math.hypot(px - wk.x, pz - wk.z);
            if (Math.abs(wd - spread) < 22 && wd > 1) {
              const push = (1 - wk.age / wk.maxAge) * clamp(wk.speed / 55, 0.2, 1.2) * 18;
              pad.vx += ((px - wk.x) / wd) * push * dt;
              pad.vz += ((pz - wk.z) / wd) * push * dt;
              break;
            }
          }
        }
        pad.vx += (-pad.ox * 5.2 - pad.vx * 3.4) * dt;
        pad.vz += (-pad.oz * 5.2 - pad.vz * 3.4) * dt;
        pad.ox += pad.vx * dt;
        pad.oz += pad.vz * dt;

        // Frog idle croak, leap & return updates
        if (pad.frog) {
          const fg = pad.frog;
          if (fg.leaping) {
            fg.leapT += dt;
            if (fg.leapT >= fg.leapDur) {
              fg.leaping = false;
              fg.present = false;
              fg.returnTimer = 8.0 + Math.random() * 5.0;
              cb.onFrogLeap(fg.targetX, fg.targetZ);
            }
          } else if (!fg.present) {
            fg.returnTimer -= dt;
            if (fg.returnTimer <= 0) {
              fg.present = true;
            }
          } else {
            fg.blinkTimer -= dt;
            if (fg.blinkTimer < -0.14) fg.blinkTimer = 2.4 + Math.random() * 4.5;
            fg.croakTimer -= dt;
            if (fg.croakTimer <= 0 && d < 360) {
              cb.onFrogCroak(px, pz);
              fg.croakTimer = 5.5 + Math.random() * 8;
            }
          }
        }

        const vis = isVisible(px, pz);
        pad.container.visible = vis;
        if (!vis) continue;

        const iso = worldToIso(px, pz);
        pad.container.position.set(iso.x, iso.y);
        pad.container.zIndex = Math.round(pz);
        const g = pad.gfx;
        g.clear();

        // Drop shadow
        g.ellipse(0, 3.0, pad.r * 1.06, pad.r * ISO_SQUASH * 1.06).fill({
          color: 0x060b10,
          alpha: 0.32,
        });

        // Notched lily pad body
        const notchA = pad.notchAngle;
        const gap = 0.26;
        g.moveTo(0, 0);
        for (let s = 0; s <= 18; s++) {
          const a = notchA + gap + ((Math.PI * 2 - gap * 2) * s) / 18;
          const wob = 1 + Math.sin(a * 3 + pad.r) * 0.04;
          g.lineTo(Math.cos(a) * pad.r * wob, Math.sin(a) * pad.r * ISO_SQUASH * wob);
        }
        g.closePath().fill(lilyHex).stroke({ width: 1.5, color: INK });

        // Highlight & dark underside rim
        g.ellipse(
          -pad.r * 0.16,
          -pad.r * ISO_SQUASH * 0.14,
          pad.r * 0.56,
          pad.r * ISO_SQUASH * 0.48,
        ).fill({ color: lilyHiHex, alpha: 0.42 });

        // Branched radial veins
        for (let v = 0; v < 5; v++) {
          const va = notchA + 0.9 + v * 1.05;
          g.moveTo(0, 0)
            .lineTo(Math.cos(va) * pad.r * 0.72, Math.sin(va) * pad.r * ISO_SQUASH * 0.72)
            .stroke({ width: 0.95, color: lilyDarkHex, alpha: 0.65 });
        }
        // Gleaming dewdrop
        g.circle(-pad.r * 0.24, -pad.r * ISO_SQUASH * 0.18, 1.5).fill({
          color: 0xf4fafc,
          alpha: 0.78,
        });

        // Multi-layered lotus blossom
        if (pad.hasLotus) {
          for (let p = 0; p < 6; p++) {
            const pa = (p / 6) * Math.PI * 2 + 0.2;
            g.ellipse(Math.cos(pa) * 5.2, -3.2 + Math.sin(pa) * 2.6, 4.4, 2.5)
              .fill(lotusHex)
              .stroke({ width: 0.95, color: INK });
          }
          for (let p = 0; p < 4; p++) {
            const pa = (p / 4) * Math.PI * 2 + 0.5;
            g.ellipse(Math.cos(pa) * 2.6, -4.4 + Math.sin(pa) * 1.5, 2.8, 1.8)
              .fill(lotusInnerHex)
              .stroke({ width: 0.85, color: INK });
          }
          g.circle(0, -4.5, 2.1).fill(0xf4cf6b).stroke({ width: 0.8, color: INK });
        }

        // Breathing, blinking, or leaping frog
        if (pad.frog && (pad.frog.present || pad.frog.leaping)) {
          const fg = pad.frog;
          let fx = 0;
          let fy = -3.8;
          let h = 0;
          if (fg.leaping) {
            const lp = clamp(fg.leapT / fg.leapDur, 0, 1);
            const curIso = worldToIso(
              lerp(fg.startX, fg.targetX, lp),
              lerp(fg.startZ, fg.targetZ, lp),
            );
            fx = curIso.x - iso.x;
            fy = curIso.y - iso.y;
            h = Math.sin(lp * Math.PI) * 34;
            g.ellipse(fx, fy + 2, 6.2 * (1 - h / 70), 3.4 * (1 - h / 70)).fill({
              color: 0x060b10,
              alpha: 0.34,
            });
          }
          const breath = Math.sin(nowSec * 3.2 + pad.x) * 0.45;
          // Hind legs
          g.ellipse(fx - 4.8, fy - h + 1.5, 3.2, 2.0)
            .fill(frogHex)
            .stroke({ width: 1.1, color: INK });
          g.ellipse(fx + 4.8, fy - h + 1.5, 3.2, 2.0)
            .fill(frogHex)
            .stroke({ width: 1.1, color: INK });
          // Body + belly
          g.ellipse(fx, fy - h, 6.6 + breath, 5.0 - breath * 0.3)
            .fill(frogHex)
            .stroke({ width: 1.25, color: INK });
          g.ellipse(fx, fy - h + 1.5, 3.6, 2.2).fill({ color: 0xe6e4c4, alpha: 0.72 });
          // Golden eyes (with periodic blink)
          const blinking = fg.blinkTimer < 0;
          for (const ex of [-3.2, 3.2]) {
            g.circle(fx + ex, fy - h - 3.6, 2.2)
              .fill(frogHex)
              .stroke({ width: 1.0, color: INK });
            if (blinking) {
              g.moveTo(fx + ex - 1.3, fy - h - 3.6)
                .lineTo(fx + ex + 1.3, fy - h - 3.6)
                .stroke({ width: 1.1, color: INK });
            } else {
              g.circle(fx + ex, fy - h - 3.6, 1.3).fill(0xf3d474);
              g.circle(fx + ex + 0.3, fy - h - 3.6, 0.65).fill(INK);
            }
          }
        }
      }

      // Curved swaying cattail reed clusters
      for (const reed of ch.reeds) {
        const d = Math.hypot(boatX - reed.x, boatZ - reed.z);
        reed.rustleCooldown = Math.max(0, reed.rustleCooldown - dt);
        let targetBend = 0;
        if (d < 96) {
          targetBend = (boatX < reed.x ? 1 : -1) * (96 - d) * 0.28;
          if (reed.rustleCooldown <= 0 && Math.hypot(boatVx, boatVz) > 16) {
            cb.onReedRustle(reed.x, reed.z);
            reed.rustleCooldown = 1.4;
          }
        } else if (d < 240 && wake.length > 0) {
          for (let wi = 0; wi < wake.length; wi += 3) {
            const wk = wake[wi];
            const spread = 10 + wk.age * (26 + wk.speed * 0.25);
            const wDist = Math.hypot(reed.x - wk.x, reed.z - wk.z);
            if (Math.abs(wDist - spread) < 24) {
              const dir = wk.x < reed.x ? 1 : -1;
              targetBend = dir * (1 - wk.age / wk.maxAge) * clamp(wk.speed / 50, 0.2, 1.0) * 6.5;
              break;
            }
          }
        }
        reed.bendVel += ((targetBend - reed.bend) * 24 - reed.bendVel * 4.2) * dt;
        reed.bend += reed.bendVel * dt;

        const vis = isVisible(reed.x, reed.z);
        reed.container.visible = vis;
        if (!vis) continue;

        const iso = worldToIso(reed.x, reed.z);
        reed.container.position.set(iso.x, iso.y);
        reed.container.zIndex = Math.round(reed.z);
        const g = reed.gfx;
        g.clear();

        // Concentric base ripple
        g.ellipse(0, 1, 13, 6.5).stroke({ width: 1.0, color: rippleHex, alpha: 0.36 });

        const wind = Math.sin(nowSec * 1.65 + reed.x * 0.03) * 3.0;
        for (const st of reed.stalks) {
          const tipX = st.dx + st.lean + reed.bend + wind;
          const tipY = -st.h;
          const ctrlX = st.dx + (st.lean + reed.bend + wind) * 0.38;
          const ctrlY = -st.h * 0.52;
          g.moveTo(st.dx, 0)
            .quadraticCurveTo(ctrlX, ctrlY, tipX, tipY)
            .stroke({ width: 2.1, color: reedHex, cap: 'round' });
          if (st.hasCattail) {
            g.moveTo(tipX, tipY - 3)
              .lineTo(tipX + (reed.bend + wind) * 0.06, tipY - 9)
              .stroke({ width: 1.2, color: reedHiHex, cap: 'round' });
            g.ellipse(tipX, tipY + 2, 2.7, 5.8)
              .fill(catHex)
              .stroke({ width: 1.2, color: INK });
          }
        }
      }

      // Multi-tier stone tōrō lantern sanctuary + water reflection + additive light pool
      const lan = ch.lantern;
      if (lan.glowBoost > 0) lan.glowBoost = Math.max(0, lan.glowBoost - dt * 0.45);
      const dLan = Math.hypot(boatX - lan.x, boatZ - lan.z);
      if (dLan < 200 && !lan.lit) {
        lan.lit = true;
        lan.glowBoost = 1.1;
        this.litSanctuaries.add(lan.id);
        cb.onLanternLit(lan);
      }

      const prox = clamp(1 - dLan / 340, 0, 1);
      const hover =
        hoverWorld && Math.hypot(hoverWorld.x - lan.x, hoverWorld.z - lan.z) < 58 ? 0.6 : 0;
      const beckon = Math.max(prox * 0.55, hover);
      const flicker = 0.92 + Math.sin(nowSec * 6.5 + lan.x) * 0.08;

      const lanVis = isVisible(lan.x, lan.z);
      lan.container.visible = lanVis;
      lan.lightPool.visible = lanVis && (lan.lit || beckon > 0.12);
      if (lanVis) {
        const iso = worldToIso(lan.x, lan.z);
        lan.container.position.set(iso.x, iso.y);
        lan.lightPool.position.set(iso.x, iso.y - 16);
        lan.lightPool.tint = lanHex;
        lan.lightPool.alpha = lan.lit
          ? clamp((0.36 + lan.glowBoost * 0.25) * flicker, 0, 0.72)
          : beckon * 0.22;

        lan.glow.color = lanHex;
        lan.glow.outerStrength = lan.lit ? (2.5 + lan.glowBoost * 1.5) * flicker : beckon * 1.8;

        const g = lan.gfx;
        g.clear();

        // Warm shimmering water reflection beneath lantern
        if (lan.lit || beckon > 0.1) {
          const refA = lan.lit ? 0.34 * flicker : beckon * 0.18;
          g.ellipse(0, 10, 22 + Math.sin(nowSec * 3.1) * 2.2, 8.5).fill({
            color: lanRefHex,
            alpha: refA,
          });
        }

        // Base plinth & carved pedestal
        g.ellipse(0, 1.5, 11.5, 5.2).fill(0x3a444d).stroke({ width: 1.5, color: INK });
        g.roundRect(-5, -14, 10, 14, 1.5).fill(0x4b5660).stroke({ width: 1.5, color: INK });
        g.roundRect(-8.5, -17, 17, 3.8, 1.2).fill(0x5b6772).stroke({ width: 1.4, color: INK });

        // Glowing fire chamber
        const chamberColor = lan.lit ? lanHex : beckon > 0.1 ? lanHex : 0x525d66;
        const chamberAlpha = lan.lit ? 0.96 : beckon > 0.1 ? 0.35 + beckon * 0.45 : 1;
        g.rect(-6.5, -28.5, 13, 11.5)
          .fill({ color: chamberColor, alpha: chamberAlpha })
          .stroke({ width: 1.5, color: INK });
        if (lan.lit) {
          g.ellipse(0, -22.8, 3.2 * flicker, 4.2 * flicker).fill({ color: 0xfff8df, alpha: 0.92 });
        }

        // Curved pagoda roof + finial jewel
        g.moveTo(-12.5, -27.5)
          .quadraticCurveTo(0, -39.5, 12.5, -27.5)
          .lineTo(8.5, -27.5)
          .lineTo(-8.5, -27.5)
          .closePath()
          .fill(0x3e4952)
          .stroke({ width: 1.6, color: INK });
        g.circle(0, -35.8, 2.3).fill(0x5e6b75).stroke({ width: 1.2, color: INK });
      }

      // Chunk-resident swimming & breaching fish
      for (const f of ch.fish) {
        f.phase += dt * 4.5;
        if (f.breaching) {
          f.breachT += dt;
          f.x += f.vx * dt;
          f.z += f.vz * dt;
          const p = f.breachT / f.breachDur;
          if (p >= 1) {
            f.breaching = false;
            f.container.visible = false;
            cb.onFishSplash(f.x, f.z);
          } else if (isVisible(f.x, f.z)) {
            f.container.visible = true;
            const iso = worldToIso(f.x, f.z);
            const h = Math.sin(p * Math.PI) * f.arcH;
            f.container.position.set(iso.x, iso.y);
            f.container.zIndex = Math.round(f.z);
            const fg = f.gfx;
            fg.clear();
            const dir = f.vx >= 0 ? 1 : -1;
            const wag = Math.sin(p * Math.PI * 6) * 2.5;
            // Water shadow
            fg.ellipse(0, 2, f.size * (1 - h / 75), f.size * 0.35).fill({
              color: 0x060b10,
              alpha: 0.32,
            });
            // Curved body + flip-flopping tail + eye
            fg.ellipse(0, -h, f.size, f.size * 0.45)
              .fill(fishBreachHex)
              .stroke({ width: 1.35, color: INK });
            fg.moveTo(-dir * f.size * 0.85, -h)
              .lineTo(-dir * f.size * 1.55, -h - 3.6 + wag)
              .lineTo(-dir * f.size * 1.55, -h + 3.6 + wag)
              .closePath()
              .fill(0xcf7450)
              .stroke({ width: 1.1, color: INK });
            fg.circle(dir * f.size * 0.48, -h - 0.8, 1.1).fill(INK);
          }
        } else {
          f.container.visible = false;
          // Gentle meandering + flee from boat
          const dx = f.x - boatX;
          const dz = f.z - boatZ;
          const dist = Math.hypot(dx, dz);
          if (dist < 130 && dist > 1) {
            f.vx += (dx / dist) * 110 * dt;
            f.vz += (dz / dist) * 85 * dt;
            if (dist < 78 && Math.random() < dt * 1.8) {
              this.triggerFishBreach(f, cb);
            }
          } else {
            f.vx += ((f.homeX - f.x) * 0.14 + Math.cos(nowSec * 0.5 + f.phase) * 14) * dt;
            f.vz += ((f.homeZ - f.z) * 0.14 + Math.sin(nowSec * 0.5 + f.phase) * 10) * dt;
          }
          const spd = Math.hypot(f.vx, f.vz);
          if (spd > 52) {
            f.vx = (f.vx / spd) * 52;
            f.vz = (f.vz / spd) * 52;
          }
          f.x += f.vx * dt;
          f.z += f.vz * dt;

          if (isVisible(f.x, f.z)) {
            const iso = worldToIso(f.x, f.z);
            const ang = Math.atan2(f.vz * ISO_SQUASH, f.vx);
            const ca = Math.cos(ang);
            const sa = Math.sin(ang);
            const wag = Math.sin(f.phase * 2.4) * 2.2;
            sg.moveTo(iso.x + ca * f.size, iso.y + sa * f.size)
              .quadraticCurveTo(
                iso.x - sa * 3.5,
                iso.y + ca * 3.5,
                iso.x - ca * f.size * 1.2 + sa * wag,
                iso.y - sa * f.size * 1.2 - ca * wag,
              )
              .stroke({ width: 2.6, color: fishStrokeHex, alpha: 0.45, cap: 'round' });
          }
        }
      }
    }

    // 3. Floating Paper Wish Lanterns
    for (const wl of this.wishLanterns) {
      wl.age += dt;
      wl.x += (wl.vx + Math.sin(nowSec * 0.7 + wl.phase) * 3.5) * dt;
      wl.z += (wl.vz + Math.cos(nowSec * 0.6 + wl.phase) * 2.5) * dt;
      const iso = worldToIso(wl.x, wl.z);
      const bob = Math.sin(nowSec * 2.4 + wl.phase) * 1.6;
      wl.container.position.set(iso.x, iso.y + bob);
      wl.container.zIndex = Math.round(wl.z);
      wl.lightPool.position.set(iso.x, iso.y - 6);
      wl.lightPool.tint = lanHex;
      wl.lightPool.alpha = 0.34 + Math.sin(nowSec * 5 + wl.phase) * 0.06;

      const g = wl.gfx;
      g.clear();
      g.ellipse(0, 6, 12, 4.8).fill({ color: lanRefHex, alpha: 0.32 });
      g.ellipse(0, 1.5, 8, 3.6).fill(0x8d5b3a).stroke({ width: 1.2, color: INK });
      g.roundRect(-5.5, -11, 11, 12, 2.5).fill(lanHex).stroke({ width: 1.3, color: INK });
      g.circle(0, -5, 2.8).fill({ color: 0xfff8df, alpha: 0.9 });
    }

    // 4. Hovering & bow-perching dragonflies
    this.updateDragonflies(dt, nowSec, boatX, boatZ, boatVx, boatVz, boatFacing, palette, cb);
  }

  private renderWaterStrokes(
    nowSec: number,
    camX: number,
    camZ: number,
    viewW: number,
    viewH: number,
    palette: PondPalette,
  ): void {
    const g = this.waveStrokesGfx;
    g.clear();
    const strokeHex = rgbToHex(palette.waveStroke);
    const stepX = 140;
    const stepZ = 150;
    const minX = Math.floor((camX - viewW * 0.6) / stepX) * stepX;
    const maxX = camX + viewW * 0.6;
    const minZ = Math.floor((camZ - (viewH / ISO_SQUASH) * 0.6) / stepZ) * stepZ;
    const maxZ = camZ + (viewH / ISO_SQUASH) * 0.6;

    for (let wz = minZ; wz <= maxZ; wz += stepZ) {
      for (let wx = minX; wx <= maxX; wx += stepX) {
        const hash = Math.sin(wx * 12.9898 + wz * 78.233) * 43758.5453;
        const frac = hash - Math.floor(hash);
        const sx = wx + (frac - 0.5) * 85;
        const sz = wz + (((frac * 7.3) % 1) - 0.5) * 90;
        const drift = Math.sin(nowSec * 0.9 + frac * 12) * 8;
        const iso = worldToIso(sx + drift, sz);
        const len = 14 + frac * 16;
        g.moveTo(iso.x - len * 0.5, iso.y)
          .quadraticCurveTo(iso.x, iso.y - 2.2, iso.x + len * 0.5, iso.y)
          .stroke({ width: 1.25, color: strokeHex, alpha: 0.24 + frac * 0.16, cap: 'round' });
      }
    }
  }

  private updateDragonflies(
    dt: number,
    nowSec: number,
    boatX: number,
    boatZ: number,
    boatVx: number,
    boatVz: number,
    boatFacing: number,
    palette: PondPalette,
    cb: WorldCallbacks,
  ): void {
    const g = this.dragonflyGfx;
    g.clear();
    const dfHex = rgbToHex(palette.dragonfly);
    const boatSpeed = Math.hypot(boatVx, boatVz);
    const bowX = boatX + boatFacing * 40;
    const bowZ = boatZ - 2;

    for (const df of this.dragonflies) {
      df.phase += dt * 16;
      df.perchCooldown = Math.max(0, df.perchCooldown - dt);

      if (df.perched) {
        df.x = lerp(df.x, bowX, Math.min(1, dt * 12));
        df.z = lerp(df.z, bowZ, Math.min(1, dt * 12));
        df.h = lerp(df.h, 14, Math.min(1, dt * 10));
        if (boatSpeed > 44) {
          df.perched = false;
          df.perchCooldown = 6;
          df.vx = boatFacing * 48 + (Math.random() - 0.5) * 35;
          df.vz = -35 + (Math.random() - 0.5) * 30;
        }
      } else {
        // Orbit gently around pond / boat; attempt bow perch when gliding slowly
        const distBow = Math.hypot(bowX - df.x, bowZ - df.z);
        if (boatSpeed < 22 && df.perchCooldown <= 0 && distBow < 140) {
          df.vx += ((bowX - df.x) / (distBow || 1)) * 95 * dt;
          df.vz += ((bowZ - df.z) / (distBow || 1)) * 95 * dt;
          if (distBow < 16) {
            df.perched = true;
            cb.onDragonflyPerch();
          }
        } else {
          const targetX = boatX + Math.cos(nowSec * 0.35 + df.phase * 0.05) * 240;
          const targetZ = boatZ + Math.sin(nowSec * 0.42 + df.phase * 0.05) * 180;
          df.vx += (targetX - df.x) * 0.45 * dt;
          df.vz += (targetZ - df.z) * 0.45 * dt;
        }
        df.vx *= Math.exp(-1.8 * dt);
        df.vz *= Math.exp(-1.8 * dt);
        df.x += df.vx * dt;
        df.z += df.vz * dt;
        df.h = 26 + Math.sin(nowSec * 2.2 + df.phase * 0.1) * 7;
      }

      const iso = worldToIso(df.x, df.z);
      const wingFlap = df.perched ? 0.3 : Math.sin(df.phase * 2.2) * 5.2;
      // Translucent fluttering wings
      g.ellipse(iso.x - 4, iso.y - df.h - wingFlap * 0.3, 6.2, 2.0).fill({
        color: 0xe6f6ff,
        alpha: 0.48,
      });
      g.ellipse(iso.x + 4, iso.y - df.h + wingFlap * 0.3, 6.2, 2.0).fill({
        color: 0xe6f6ff,
        alpha: 0.48,
      });
      // Iridescent slender body
      g.moveTo(iso.x - 5.5, iso.y - df.h)
        .lineTo(iso.x + 5.5, iso.y - df.h)
        .stroke({ width: 2.0, color: dfHex, cap: 'round' });
      g.circle(iso.x + 5.5, iso.y - df.h, 1.5).fill(INK);
    }
  }

  private traceSmoothClosedLoop(g: Graphics, pts: { x: number; y: number }[]): void {
    const n = pts.length;
    if (n < 3) return;
    const firstMidX = (pts[n - 1].x + pts[0].x) * 0.5;
    const firstMidY = (pts[n - 1].y + pts[0].y) * 0.5;
    g.moveTo(firstMidX, firstMidY);
    for (let i = 0; i < n; i++) {
      const next = pts[(i + 1) % n];
      const midX = (pts[i].x + next.x) * 0.5;
      const midY = (pts[i].y + next.y) * 0.5;
      g.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
    }
    g.closePath();
  }
}
