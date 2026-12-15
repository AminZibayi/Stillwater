import type RAPIER from '@dimforge/rapier2d-compat';
import alea from 'alea';
import { GlowFilter } from 'pixi-filters';
import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import { createNoise2D } from 'simplex-noise';
import { type IslandObstacle, clamp, lerp } from './rowing';
import { createRadialGlowTexture } from './textures';
import { CHUNK_SIZE, ISO_SQUASH, type PondPalette, rgbToHex, worldToIso } from './theme';
import type { WakeSample } from './vfx';

const INK = 0x10161b;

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

type DragonflyBehavior = 'hover' | 'dart' | 'pause' | 'perched';

export interface Dragonfly {
  x: number;
  z: number;
  h: number;
  vx: number;
  vz: number;
  homeOffX: number;
  homeOffZ: number;
  targetX: number;
  targetZ: number;
  orbitFreq: number;
  phase: number;
  wingPhase: number;
  state: DragonflyBehavior;
  stateTimer: number;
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
  onWishLanternReclaim?: (wx: number, wz: number) => void;
}

export class PondWorld {
  public readonly horizonLayer = new Container();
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
  private readonly horizonGfx = new Graphics();
  private readonly depthGroup = new Container();
  private readonly waveStrokesGfx = new Graphics();
  private readonly surfaceGfx = new Graphics();
  private readonly dragonflyGfx = new Graphics();
  private readonly glowPoolTex: Texture;
  private readonly dragonflies: Dragonfly[] = [];

  constructor() {
    this.horizonLayer.addChild(this.horizonGfx);
    this.waterLayer.addChild(this.depthGroup);
    this.waterLayer.addChild(this.waveStrokesGfx);
    this.surfaceLayer.addChild(this.surfaceGfx);
    this.entityLayer.sortableChildren = true;
    this.airLayer.addChild(this.dragonflyGfx);

    // True continuous exponential-falloff radial gradient texture (zero banding!)
    this.glowPoolTex = createRadialGlowTexture(160);

    // Seed 5 independent dragonflies with distinct home anchors & frequencies
    const anchors = [
      { x: -240, z: -150, f: 0.41 },
      { x: 260, z: -120, f: 0.57 },
      { x: -190, z: 185, f: 0.33 },
      { x: 220, z: 160, f: 0.49 },
      { x: 40, z: -230, f: 0.63 },
    ];
    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i];
      this.dragonflies.push({
        x: a.x,
        z: a.z,
        h: 24 + i * 3,
        vx: 0,
        vz: 0,
        homeOffX: a.x,
        homeOffZ: a.z,
        targetX: a.x,
        targetZ: a.z,
        orbitFreq: a.f,
        phase: i * 1.9 + 0.7,
        wingPhase: i * 2.4,
        state: 'hover',
        stateTimer: 1.4 + i * 0.6,
        perchCooldown: 2 + i,
      });
    }
  }

  public getActiveIslands(): IslandObstacle[] {
    const out: IslandObstacle[] = [];
    for (const ch of this.chunks.values()) {
      for (const isl of ch.islands) {
        out.push({ x: isl.x, z: isl.z, r: isl.r });
      }
    }
    return out;
  }

  public spawnWishLantern(wx: number, wz: number): WishLantern {
    const container = new Container();
    const gfx = new Graphics();
    container.addChild(gfx);
    this.entityLayer.addChild(container);

    const lightPool = new Sprite(this.glowPoolTex);
    lightPool.anchor.set(0.5);
    lightPool.blendMode = 'add';
    lightPool.scale.set(1.15, 0.75);
    lightPool.alpha = 0.44;
    this.lightLayer.addChild(lightPool);

    const wl: WishLantern = {
      x: wx,
      z: wz,
      vx: 6.5 + (Math.random() - 0.5) * 4,
      vz: -3.5 + (Math.random() - 0.5) * 4,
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

  /** Renders the quiet, hand-inked distant upper shoreline anchored to the top of the viewport. */
  public renderHorizon(nowSec: number, camX: number, viewW: number, palette: PondPalette): void {
    const g = this.horizonGfx;
    g.clear();
    const bankHex = rgbToHex(palette.horizonBank);
    const rimHex = rgbToHex(palette.horizonRim);
    const parallaxX = camX * 0.14;
    const baseH = 22;

    const sampleY = (sx: number): number => {
      const wx = sx + parallaxX;
      return (
        baseH +
        Math.sin(wx * 0.0055) * 6.5 +
        Math.sin(wx * 0.014 + 1.4) * 2.8 +
        Math.cos(wx * 0.0026) * 3.5
      );
    };

    // Dark distant shore silhouette
    g.moveTo(0, 0);
    g.lineTo(viewW, 0);
    for (let sx = viewW; sx >= 0; sx -= 28) {
      g.lineTo(sx, sampleY(sx));
    }
    g.lineTo(0, sampleY(0));
    g.closePath().fill(bankHex);

    // Crisp cream-white hand-inked shoreline edge
    g.moveTo(0, sampleY(0));
    for (let sx = 24; sx <= viewW + 24; sx += 24) {
      g.lineTo(sx, sampleY(sx));
    }
    g.stroke({ width: 1.45, color: rimHex, alpha: 0.78 });

    // Subtle soft water ripple right under the distant bank
    g.moveTo(0, sampleY(0) + 6);
    for (let sx = 32; sx <= viewW + 32; sx += 32) {
      g.lineTo(sx, sampleY(sx) + 6 + Math.sin(nowSec * 0.8 + sx * 0.03) * 0.8);
    }
    g.stroke({ width: 0.9, color: rgbToHex(palette.waveStroke), alpha: 0.35 });

    // Sparse delicate grass tufts along the upper bank
    const step = 190;
    const firstIdx = Math.floor(parallaxX / step) - 1;
    const lastIdx = Math.ceil((parallaxX + viewW) / step) + 1;
    for (let idx = firstIdx; idx <= lastIdx; idx++) {
      const hash = Math.sin(idx * 91.7) * 43758.5453;
      const frac = hash - Math.floor(hash);
      if (frac < 0.38) continue;
      const sx = idx * step + frac * 110 - parallaxX;
      if (sx < -20 || sx > viewW + 20) continue;
      const sy = sampleY(sx) - 1;
      const sway = Math.sin(nowSec * 1.4 + idx) * 1.6;
      for (let b = -1; b <= 1; b++) {
        g.moveTo(sx + b * 2.4, sy)
          .lineTo(sx + b * 4.2 + sway, sy - (6.5 + (b === 0 ? 3.5 : 0)))
          .stroke({ width: 1.05, color: rimHex, alpha: 0.68, cap: 'round' });
      }
    }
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

    // 1. Subtle 10-point organic quadratic-bezier depth clouds (cached as GPU texture)
    const depthContainer = new Container();
    const depthGfx = new Graphics();
    for (let i = 0; i < 4; i++) {
      const px = ox + 90 + rng() * (CHUNK_SIZE - 180);
      const pz = oz + 90 + rng() * (CHUNK_SIZE - 180);
      const rx = 82 + rng() * 88;
      const rz = 48 + rng() * 54;
      const iso = worldToIso(px, pz);
      const lighter = this.noise2D(px * 0.002, pz * 0.002) > 0;
      const pts: { x: number; y: number }[] = [];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        const wob = 0.78 + rng() * 0.4;
        pts.push({
          x: iso.x + Math.cos(a) * rx * wob,
          y: iso.y + Math.sin(a) * rz * ISO_SQUASH * wob,
        });
      }
      this.traceSmoothClosedLoop(depthGfx, pts);
      depthGfx.fill({
        color: lighter ? 0xffffff : 0x000000,
        alpha: lighter ? 0.032 : 0.11,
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
        const wob = 0.84 + rng() * 0.3;
        pts.push({ x: Math.cos(a) * r * wob, y: Math.sin(a) * r * ISO_SQUASH * wob });
      }
      const rocks = Array.from({ length: 2 + Math.floor(rng() * 2) }, () => ({
        dx: (rng() - 0.5) * r * 0.85,
        dy: (rng() - 0.5) * r * ISO_SQUASH * 0.65,
        rx: 5 + rng() * 6,
        ry: 3.2 + rng() * 4,
      }));
      const tufts = Array.from({ length: 3 + Math.floor(rng() * 3) }, () => ({
        dx: (rng() - 0.5) * r * 0.98,
        dy: (rng() - 0.5) * r * ISO_SQUASH * 0.7,
        h: 11 + rng() * 12,
        phase: rng() * Math.PI * 2,
      }));

      let body: RAPIER.RigidBody | undefined;
      let collider: RAPIER.Collider | undefined;
      if (rapier && physicsWorld) {
        body = physicsWorld.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(x, z));
        collider = physicsWorld.createCollider(rapier.ColliderDesc.ball(r * 0.94), body);
      }

      const container = new Container();
      const gfx = new Graphics();
      container.addChild(gfx);
      container.zIndex = Math.round(z);
      this.entityLayer.addChild(container);
      islands.push({ x, z, r, pts, rocks, tufts, collider, body, container, gfx });
    };

    if (cx === 0 && cz === 0) {
      makeIsland(340, -210, 58);
    }
    for (let i = 0; i < 2; i++) {
      const x = ox + 150 + rng() * (CHUNK_SIZE - 300);
      const z = oz + 150 + rng() * (CHUNK_SIZE - 300);
      if (Math.hypot(x, z) < 220) continue;
      if (cx === 0 && cz === 0 && Math.hypot(x - 340, z + 210) < 180) continue;
      makeIsland(x, z, 42 + rng() * 28);
    }

    // 3. Restrained, well-spaced notched lily pad clusters (4 per chunk for generous negative space)
    const pads: LilyPad[] = [];
    for (let c = 0; c < 4; c++) {
      const cxp = ox + 110 + rng() * (CHUNK_SIZE - 220);
      const czp = oz + 110 + rng() * (CHUNK_SIZE - 220);
      const n = 2 + Math.floor(rng() * 2);
      for (let i = 0; i < n; i++) {
        const px = cxp + (rng() - 0.5) * 68;
        const pz = czp + (rng() - 0.5) * 56;
        if (islands.some((isl) => Math.hypot(px - isl.x, pz - isl.z) < isl.r + 28)) continue;

        const container = new Container();
        const gfx = new Graphics();
        container.addChild(gfx);
        container.zIndex = Math.round(pz);
        this.entityLayer.addChild(container);

        const hasFrog = i === 1 && rng() < 0.48;
        pads.push({
          x: px,
          z: pz,
          ox: 0,
          oz: 0,
          vx: 0,
          vz: 0,
          r: 14 + rng() * 8,
          notchAngle: rng() * Math.PI * 2,
          hasLotus: i === 0 && rng() < 0.42,
          frog: hasFrog
            ? {
                present: true,
                returnTimer: 0,
                blinkTimer: 1.5 + rng() * 4,
                croakTimer: 3.5 + rng() * 7,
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

    // 4. Wispy ultra-thin swaying cattail reed clusters (5 per chunk)
    const reeds: ReedCluster[] = [];
    for (let r = 0; r < 5; r++) {
      const rx = ox + 85 + rng() * (CHUNK_SIZE - 170);
      const rz = oz + 85 + rng() * (CHUNK_SIZE - 170);
      const count = 3 + Math.floor(rng() * 3);
      const stalks = Array.from({ length: count }, (_, idx) => ({
        dx: (idx - count * 0.5) * 4.8 + (rng() - 0.5) * 2.2,
        h: 22 + rng() * 14,
        lean: (rng() - 0.5) * 7,
        hasCattail: idx % 2 === 0 || rng() < 0.45,
      }));
      const container = new Container();
      const gfx = new Graphics();
      container.addChild(gfx);
      container.zIndex = Math.round(rz);
      this.entityLayer.addChild(container);
      reeds.push({ x: rx, z: rz, bend: 0, bendVel: 0, stalks, rustleCooldown: 0, container, gfx });
    }

    // 5. Multi-tier stone tōrō lantern sanctuary with smooth continuous radial glow pool
    const isOrigin = cx === 0 && cz === 0;
    const lanX = isOrigin ? 340 : ox + 170 + rng() * (CHUNK_SIZE - 340);
    const lanZ = isOrigin ? -210 : oz + 170 + rng() * (CHUNK_SIZE - 340);
    const lanId = `lan:${key}`;
    const glow = new GlowFilter({ distance: 16, outerStrength: 0, color: 0xf2c27c });
    const lanContainer = new Container();
    const lanGfx = new Graphics();
    lanGfx.filters = [glow];
    lanContainer.addChild(lanGfx);
    lanContainer.zIndex = Math.round(lanZ + 8);
    this.entityLayer.addChild(lanContainer);

    const lightPool = new Sprite(this.glowPoolTex);
    lightPool.anchor.set(0.5);
    lightPool.blendMode = 'add';
    lightPool.scale.set(2.2, 1.45);
    lightPool.alpha = 0;
    this.lightLayer.addChild(lightPool);

    // 6. Readable silhouetted pond fish (6 per chunk!)
    const fish: PondFish[] = Array.from({ length: 6 }, () => {
      const fx = ox + 100 + rng() * (CHUNK_SIZE - 200);
      const fz = oz + 100 + rng() * (CHUNK_SIZE - 200);
      const a = rng() * Math.PI * 2;
      const fc = new Container();
      const fg = new Graphics();
      fc.addChild(fg);
      fc.visible = false;
      this.entityLayer.addChild(fc);
      return {
        x: fx,
        z: fz,
        vx: Math.cos(a) * 26,
        vz: Math.sin(a) * 18,
        homeX: fx,
        homeZ: fz,
        size: 8.5 + rng() * 4.2,
        phase: rng() * Math.PI * 2,
        breaching: false,
        breachT: 0,
        breachDur: 0.92,
        arcH: 24 + rng() * 14,
        container: fc,
        gfx: fg,
      };
    });

    // 7. Tiny drifting autumn leaves
    const leaves: DriftingLeaf[] = Array.from({ length: 4 }, () => ({
      x: ox + rng() * CHUNK_SIZE,
      z: oz + rng() * CHUNK_SIZE,
      vx: 2.8 + rng() * 3.5,
      vz: (rng() - 0.5) * 2.5,
      rot: rng() * Math.PI * 2,
      rotSpeed: (rng() - 0.5) * 0.5,
      size: 2.8 + rng() * 1.8,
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
        glowBoost: isOrigin ? 0.5 : 0,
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

  /** Direct click hit-testing against nearby wish lanterns (reclaim), stone lanterns, frogs, and fish. */
  public tryInteractAt(
    wx: number,
    wz: number,
    boatX: number,
    boatZ: number,
    cb: WorldCallbacks,
  ): boolean {
    // 0. Nearby drifting wish lantern click -> reclaim back into boat!
    for (let i = this.wishLanterns.length - 1; i >= 0; i--) {
      const wl = this.wishLanterns[i];
      if (Math.hypot(wx - wl.x, wz - wl.z) < 34 && Math.hypot(boatX - wl.x, boatZ - wl.z) < 135) {
        const lx = wl.x;
        const lz = wl.z;
        wl.container.destroy({ children: true });
        wl.lightPool.destroy();
        this.wishLanterns.splice(i, 1);
        cb.onWishLanternReclaim?.(lx, lz);
        return true;
      }
    }

    for (const ch of this.chunks.values()) {
      // 1. Stone lantern click
      const lan = ch.lantern;
      if (Math.hypot(wx - lan.x, wz - lan.z) < 52) {
        lan.lit = true;
        lan.glowBoost = 1.2;
        this.litSanctuaries.add(lan.id);
        cb.onLanternLit(lan);
        return true;
      }

      // 2. Frog click -> leap & croak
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

      // 3. Swimming fish click -> breach & splash
      for (const f of ch.fish) {
        if (!f.breaching && Math.hypot(wx - f.x, wz - f.z) < 42) {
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
          lan.glowBoost = 1.15;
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

    // 1. Parallax upper horizon shoreline + delicate hand-drawn water strokes
    this.renderHorizon(nowSec, camX, viewW, palette);
    this.renderWaterStrokes(nowSec, camX, camZ, viewW, viewH, palette);

    // 2. Surface layer (readable underwater fish silhouettes + tiny drifting leaves)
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
    const fishBodyHex = rgbToHex(palette.fishBody);
    const fishBreachHex = rgbToHex(palette.fishBreach);
    const leafHex = rgbToHex(palette.leaf);
    const rippleHex = rgbToHex(palette.ripple);

    for (const ch of this.chunks.values()) {
      // Drifting autumn leaves
      for (const lf of ch.leaves) {
        lf.x += (lf.vx + Math.sin(nowSec * 0.7 + lf.rot) * 2.5) * dt;
        lf.z += (lf.vz + Math.cos(nowSec * 0.6 + lf.rot) * 1.8) * dt;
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
          .fill({ color: leafHex, alpha: 0.78 })
          .stroke({ width: 0.8, color: INK, alpha: 0.65 });
      }

      // Organic mossy islands
      for (const isl of ch.islands) {
        const vis = isVisible(isl.x, isl.z);
        isl.container.visible = vis;
        if (!vis) continue;
        const iso = worldToIso(isl.x, isl.z);
        isl.container.position.set(iso.x, iso.y);
        const g = isl.gfx;
        g.clear();

        const rimPulse = 1.07 + Math.sin(nowSec * 1.3 + isl.x * 0.02) * 0.018;
        this.traceSmoothClosedLoop(
          g,
          isl.pts.map((p) => ({ x: p.x * rimPulse, y: p.y * rimPulse + 2 })),
        );
        g.stroke({ width: 1.15, color: rippleHex, alpha: 0.34 });

        this.traceSmoothClosedLoop(g, isl.pts);
        g.fill(bankHex).stroke({ width: 1.65, color: rimHex, alpha: 0.82 });

        this.traceSmoothClosedLoop(
          g,
          isl.pts.map((p) => ({ x: p.x * 0.75, y: p.y * 0.72 - 2.2 })),
        );
        g.fill(mossHex).stroke({ width: 1.1, color: INK, alpha: 0.55 });

        for (const rk of isl.rocks) {
          g.ellipse(rk.dx, rk.dy - 2, rk.rx, rk.ry)
            .fill(0x4c5860)
            .stroke({ width: 1.05, color: INK });
        }

        const wind = Math.sin(nowSec * 1.6 + isl.x * 0.01) * 2.2;
        for (const tf of isl.tufts) {
          const tipX = tf.dx + wind + Math.sin(nowSec * 1.9 + tf.phase) * 1.2;
          const tipY = tf.dy - tf.h;
          g.moveTo(tf.dx, tf.dy)
            .quadraticCurveTo(tf.dx + wind * 0.4, tf.dy - tf.h * 0.55, tipX, tipY)
            .stroke({ width: 1.25, color: reedHiHex, cap: 'round' });
        }
      }

      // Clean notched lily pads + lotuses + frogs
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
            const spread = 10 + wk.age * (24 + wk.speed * 0.22);
            const wd = Math.hypot(px - wk.x, pz - wk.z);
            if (Math.abs(wd - spread) < 22 && wd > 1) {
              const push = (1 - wk.age / wk.maxAge) * clamp(wk.speed / 55, 0.2, 1.2) * 16;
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

        g.ellipse(0, 2.6, pad.r * 1.04, pad.r * ISO_SQUASH * 1.04).fill({
          color: 0x060b10,
          alpha: 0.26,
        });

        const notchA = pad.notchAngle;
        const gap = 0.26;
        g.moveTo(0, 0);
        for (let s = 0; s <= 18; s++) {
          const a = notchA + gap + ((Math.PI * 2 - gap * 2) * s) / 18;
          const wob = 1 + Math.sin(a * 3 + pad.r) * 0.035;
          g.lineTo(Math.cos(a) * pad.r * wob, Math.sin(a) * pad.r * ISO_SQUASH * wob);
        }
        g.closePath().fill(lilyHex).stroke({ width: 1.25, color: INK });

        g.ellipse(
          -pad.r * 0.14,
          -pad.r * ISO_SQUASH * 0.12,
          pad.r * 0.52,
          pad.r * ISO_SQUASH * 0.44,
        ).fill({ color: lilyHiHex, alpha: 0.34 });

        for (let v = 0; v < 4; v++) {
          const va = notchA + 1.1 + v * 1.25;
          g.moveTo(0, 0)
            .lineTo(Math.cos(va) * pad.r * 0.68, Math.sin(va) * pad.r * ISO_SQUASH * 0.68)
            .stroke({ width: 0.85, color: lilyDarkHex, alpha: 0.55 });
        }

        if (pad.hasLotus) {
          for (let p = 0; p < 6; p++) {
            const pa = (p / 6) * Math.PI * 2 + 0.2;
            g.ellipse(Math.cos(pa) * 4.8, -3.0 + Math.sin(pa) * 2.4, 4.0, 2.2)
              .fill(lotusHex)
              .stroke({ width: 0.85, color: INK });
          }
          for (let p = 0; p < 4; p++) {
            const pa = (p / 4) * Math.PI * 2 + 0.5;
            g.ellipse(Math.cos(pa) * 2.4, -4.1 + Math.sin(pa) * 1.4, 2.5, 1.6)
              .fill(lotusInnerHex)
              .stroke({ width: 0.75, color: INK });
          }
          g.circle(0, -4.2, 1.9).fill(0xf0cb68).stroke({ width: 0.75, color: INK });
        }

        if (pad.frog && (pad.frog.present || pad.frog.leaping)) {
          const fg = pad.frog;
          let fx = 0;
          let fy = -3.6;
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
            g.ellipse(fx, fy + 2, 5.8 * (1 - h / 70), 3.1 * (1 - h / 70)).fill({
              color: 0x060b10,
              alpha: 0.3,
            });
          }
          const breath = Math.sin(nowSec * 3.0 + pad.x) * 0.4;
          g.ellipse(fx - 4.4, fy - h + 1.4, 3.0, 1.8)
            .fill(frogHex)
            .stroke({ width: 1.0, color: INK });
          g.ellipse(fx + 4.4, fy - h + 1.4, 3.0, 1.8)
            .fill(frogHex)
            .stroke({ width: 1.0, color: INK });
          g.ellipse(fx, fy - h, 6.2 + breath, 4.6 - breath * 0.3)
            .fill(frogHex)
            .stroke({ width: 1.1, color: INK });
          const blinking = fg.blinkTimer < 0;
          for (const ex of [-3.0, 3.0]) {
            g.circle(fx + ex, fy - h - 3.3, 2.0)
              .fill(frogHex)
              .stroke({ width: 0.95, color: INK });
            if (blinking) {
              g.moveTo(fx + ex - 1.2, fy - h - 3.3)
                .lineTo(fx + ex + 1.2, fy - h - 3.3)
                .stroke({ width: 1.0, color: INK });
            } else {
              g.circle(fx + ex, fy - h - 3.3, 1.2).fill(0xf0d274);
              g.circle(fx + ex + 0.3, fy - h - 3.3, 0.6).fill(INK);
            }
          }
        }
      }

      // Wispy ultra-thin swaying cattail reed clusters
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

        // Soft concentric surface ovals at reed base
        g.ellipse(0, 1.5, 14, 6.2).stroke({ width: 0.9, color: rippleHex, alpha: 0.34 });
        g.ellipse(0, 1.5, 8.5, 3.8).stroke({ width: 0.8, color: rippleHex, alpha: 0.26 });

        const wind = Math.sin(nowSec * 1.55 + reed.x * 0.03) * 2.8;
        for (const st of reed.stalks) {
          const tipX = st.dx + st.lean + reed.bend + wind;
          const tipY = -st.h;
          const ctrlX = st.dx + (st.lean + reed.bend + wind) * 0.38;
          const ctrlY = -st.h * 0.52;
          g.moveTo(st.dx, 0)
            .quadraticCurveTo(ctrlX, ctrlY, tipX, tipY)
            .stroke({ width: 1.45, color: reedHex, cap: 'round' });
          if (st.hasCattail) {
            g.moveTo(tipX, tipY - 2)
              .lineTo(tipX + (reed.bend + wind) * 0.05, tipY - 8)
              .stroke({ width: 0.95, color: reedHiHex, cap: 'round' });
            g.ellipse(tipX, tipY + 2, 2.2, 5.0)
              .fill(catHex)
              .stroke({ width: 1.0, color: INK });
          }
        }
      }

      // Multi-tier stone tōrō lantern sanctuary + smooth continuous radial glow halo
      const lan = ch.lantern;
      if (lan.glowBoost > 0) lan.glowBoost = Math.max(0, lan.glowBoost - dt * 0.45);
      const dLan = Math.hypot(boatX - lan.x, boatZ - lan.z);
      if (dLan < 200 && !lan.lit) {
        lan.lit = true;
        lan.glowBoost = 1.05;
        this.litSanctuaries.add(lan.id);
        cb.onLanternLit(lan);
      }

      const prox = clamp(1 - dLan / 340, 0, 1);
      const hover =
        hoverWorld && Math.hypot(hoverWorld.x - lan.x, hoverWorld.z - lan.z) < 58 ? 0.58 : 0;
      const beckon = Math.max(prox * 0.52, hover);
      // Smooth, jitter-free breathing flicker
      const breath = 0.94 + Math.sin(nowSec * 2.1 + lan.x * 0.01) * 0.06;

      const lanVis = isVisible(lan.x, lan.z);
      lan.container.visible = lanVis;
      lan.lightPool.visible = lanVis && (lan.lit || beckon > 0.12);
      if (lanVis) {
        const iso = worldToIso(lan.x, lan.z);
        lan.container.position.set(iso.x, iso.y);
        lan.lightPool.position.set(iso.x, iso.y - 14);
        lan.lightPool.tint = lanHex;
        lan.lightPool.alpha = lan.lit
          ? clamp((0.34 + lan.glowBoost * 0.22) * breath, 0, 0.65)
          : beckon * 0.18;

        lan.glow.color = lanHex;
        lan.glow.outerStrength = lan.lit ? (2.1 + lan.glowBoost * 1.2) * breath : beckon * 1.5;

        const g = lan.gfx;
        g.clear();

        if (lan.lit || beckon > 0.1) {
          const refA = lan.lit ? 0.28 * breath : beckon * 0.14;
          g.ellipse(0, 10, 20 + Math.sin(nowSec * 2.2) * 1.6, 7.6).fill({
            color: lanRefHex,
            alpha: refA,
          });
        }

        g.ellipse(0, 1.5, 11, 4.8).fill(0x3a444d).stroke({ width: 1.25, color: INK });
        g.roundRect(-4.6, -13.5, 9.2, 13.5, 1.5).fill(0x4b5660).stroke({ width: 1.25, color: INK });
        g.roundRect(-8, -16.5, 16, 3.4, 1.2).fill(0x5b6772).stroke({ width: 1.2, color: INK });

        const chamberColor = lan.lit ? lanHex : beckon > 0.1 ? lanHex : 0x525d66;
        const chamberAlpha = lan.lit ? 0.95 : beckon > 0.1 ? 0.35 + beckon * 0.45 : 1;
        g.rect(-6, -27.5, 12, 11)
          .fill({ color: chamberColor, alpha: chamberAlpha })
          .stroke({ width: 1.25, color: INK });
        if (lan.lit) {
          g.ellipse(0, -22, 2.9 * breath, 3.8 * breath).fill({ color: 0xfff8df, alpha: 0.92 });
        }

        g.moveTo(-12, -26.8)
          .quadraticCurveTo(0, -38.2, 12, -26.8)
          .closePath()
          .fill(0x3e4952)
          .stroke({ width: 1.35, color: INK });
        g.circle(0, -34.6, 2.0).fill(0x5e6b75).stroke({ width: 1.1, color: INK });
      }

      // Readable silhouetted underwater pond fish & breaching arcs
      for (const f of ch.fish) {
        f.phase += dt * 4.8;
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
            const wag = Math.sin(p * Math.PI * 6) * 2.4;
            fg.ellipse(0, 2, f.size * (1 - h / 75), f.size * 0.34).fill({
              color: 0x060b10,
              alpha: 0.28,
            });
            fg.ellipse(0, -h, f.size, f.size * 0.44)
              .fill(fishBreachHex)
              .stroke({ width: 1.2, color: INK });
            fg.moveTo(-dir * f.size * 0.85, -h)
              .lineTo(-dir * f.size * 1.5, -h - 3.4 + wag)
              .lineTo(-dir * f.size * 1.5, -h + 3.4 + wag)
              .closePath()
              .fill(0xc97250)
              .stroke({ width: 1.0, color: INK });
            fg.circle(dir * f.size * 0.46, -h - 0.7, 1.0).fill(INK);
          }
        } else {
          f.container.visible = false;
          const dx = f.x - boatX;
          const dz = f.z - boatZ;
          const dist = Math.hypot(dx, dz);
          if (dist < 135 && dist > 1) {
            f.vx += (dx / dist) * 115 * dt;
            f.vz += (dz / dist) * 85 * dt;
            if (dist < 82 && Math.random() < dt * 1.8) {
              this.triggerFishBreach(f, cb);
            }
          } else {
            f.vx += ((f.homeX - f.x) * 0.14 + Math.cos(nowSec * 0.55 + f.phase * 0.1) * 14) * dt;
            f.vz += ((f.homeZ - f.z) * 0.14 + Math.sin(nowSec * 0.48 + f.phase * 0.1) * 10) * dt;
          }
          const spd = Math.hypot(f.vx, f.vz);
          if (spd > 56) {
            f.vx = (f.vx / spd) * 56;
            f.vz = (f.vz / spd) * 56;
          }
          f.x += f.vx * dt;
          f.z += f.vz * dt;

          // Draw readable silhouetted teardrop fish body + wagging forked tail + subtle motion ripple
          if (isVisible(f.x, f.z)) {
            const iso = worldToIso(f.x, f.z);
            const ang = Math.atan2(f.vz * ISO_SQUASH, f.vx);
            const ca = Math.cos(ang);
            const sa = Math.sin(ang);
            const wag = Math.sin(f.phase * 2.2) * 3.0;
            const noseX = iso.x + ca * f.size;
            const noseY = iso.y + sa * f.size;
            const midLeftX = iso.x + ca * (f.size * 0.2) - sa * (f.size * 0.36);
            const midLeftY = iso.y + sa * (f.size * 0.2) + ca * (f.size * 0.36);
            const midRightX = iso.x + ca * (f.size * 0.2) + sa * (f.size * 0.36);
            const midRightY = iso.y + sa * (f.size * 0.2) - ca * (f.size * 0.36);
            const tailBaseX = iso.x - ca * f.size * 0.85 + sa * wag * 0.35;
            const tailBaseY = iso.y - sa * f.size * 0.85 - ca * wag * 0.35;
            const tailTipX = iso.x - ca * f.size * 1.55 + sa * wag;
            const tailTipY = iso.y - sa * f.size * 1.55 - ca * wag;

            // Tapered teardrop silhouette
            sg.moveTo(noseX, noseY)
              .quadraticCurveTo(midLeftX, midLeftY, tailBaseX, tailBaseY)
              .quadraticCurveTo(midRightX, midRightY, noseX, noseY)
              .closePath()
              .fill({ color: fishBodyHex, alpha: 0.76 })
              .stroke({ width: 0.9, color: rgbToHex(palette.waveStroke), alpha: 0.55 });

            // Wagging tail fin
            sg.moveTo(tailBaseX, tailBaseY)
              .lineTo(tailTipX - sa * 3.2, tailTipY + ca * 3.2)
              .lineTo(tailTipX + sa * 3.2, tailTipY - ca * 3.2)
              .closePath()
              .fill({ color: fishBodyHex, alpha: 0.68 });

            // Subtle trailing motion ripple
            sg.moveTo(tailTipX - ca * 3, tailTipY - sa * 3)
              .lineTo(tailTipX - ca * 11, tailTipY - sa * 11)
              .stroke({ width: 0.85, color: rippleHex, alpha: 0.28, cap: 'round' });
          }
        }
      }
    }

    // 3. Floating Paper Wish Lanterns with smooth radial glow
    for (const wl of this.wishLanterns) {
      wl.age += dt;
      wl.x += (wl.vx + Math.sin(nowSec * 0.65 + wl.phase) * 3.0) * dt;
      wl.z += (wl.vz + Math.cos(nowSec * 0.55 + wl.phase) * 2.2) * dt;
      const iso = worldToIso(wl.x, wl.z);
      const bob = Math.sin(nowSec * 2.2 + wl.phase) * 1.5;
      wl.container.position.set(iso.x, iso.y + bob);
      wl.container.zIndex = Math.round(wl.z);
      wl.lightPool.position.set(iso.x, iso.y - 5);
      wl.lightPool.tint = lanHex;
      wl.lightPool.alpha = 0.34 + Math.sin(nowSec * 2.6 + wl.phase) * 0.04;

      const g = wl.gfx;
      g.clear();
      g.ellipse(0, 5.5, 11, 4.4).fill({ color: lanRefHex, alpha: 0.28 });
      g.ellipse(0, 1.4, 7.2, 3.2).fill(0x8a5b3b).stroke({ width: 1.1, color: INK });
      g.roundRect(-5, -10, 10, 11, 2.2).fill(lanHex).stroke({ width: 1.15, color: INK });
      g.circle(0, -4.5, 2.5).fill({ color: 0xfff8df, alpha: 0.92 });
    }

    // 4. Independent non-clumping dragonflies with hover-dart-pause & single bow-perch guard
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
    const stepX = 148;
    const stepZ = 158;
    const minX = Math.floor((camX - viewW * 0.6) / stepX) * stepX;
    const maxX = camX + viewW * 0.6;
    const minZ = Math.floor((camZ - (viewH / ISO_SQUASH) * 0.6) / stepZ) * stepZ;
    const maxZ = camZ + (viewH / ISO_SQUASH) * 0.6;

    for (let wz = minZ; wz <= maxZ; wz += stepZ) {
      for (let wx = minX; wx <= maxX; wx += stepX) {
        const hash = Math.sin(wx * 12.9898 + wz * 78.233) * 43758.5453;
        const frac = hash - Math.floor(hash);
        const sx = wx + (frac - 0.5) * 90;
        const sz = wz + (((frac * 7.3) % 1) - 0.5) * 94;
        const drift = Math.sin(nowSec * 0.75 + frac * 12) * 6;
        const iso = worldToIso(sx + drift, sz);
        const len = 12 + frac * 14;
        g.moveTo(iso.x - len * 0.5, iso.y)
          .quadraticCurveTo(iso.x, iso.y - 1.8, iso.x + len * 0.5, iso.y)
          .stroke({ width: 1.05, color: strokeHex, alpha: 0.22 + frac * 0.14, cap: 'round' });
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

    let anyPerched = this.dragonflies.some((d) => d.state === 'perched');

    for (const df of this.dragonflies) {
      df.wingPhase += dt * 22;
      df.perchCooldown = Math.max(0, df.perchCooldown - dt);
      df.stateTimer -= dt;

      if (df.state === 'perched') {
        df.x = lerp(df.x, bowX, Math.min(1, dt * 12));
        df.z = lerp(df.z, bowZ, Math.min(1, dt * 12));
        df.h = lerp(df.h, 13.5, Math.min(1, dt * 10));
        if (boatSpeed > 40) {
          df.state = 'dart';
          df.stateTimer = 1.1;
          df.perchCooldown = 8;
          anyPerched = false;
          df.targetX = boatX + df.homeOffX;
          df.targetZ = boatZ + df.homeOffZ;
          df.vx = boatFacing * 56 + (Math.random() - 0.5) * 40;
          df.vz = -38 + (Math.random() - 0.5) * 35;
        }
      } else {
        // Single-perch guard: only allow ONE dragonfly to land on the bow when boat slows
        const distBow = Math.hypot(bowX - df.x, bowZ - df.z);
        if (!anyPerched && boatSpeed < 20 && df.perchCooldown <= 0 && distBow < 130) {
          df.vx += ((bowX - df.x) / (distBow || 1)) * 105 * dt;
          df.vz += ((bowZ - df.z) / (distBow || 1)) * 105 * dt;
          if (distBow < 15) {
            df.state = 'perched';
            anyPerched = true;
            cb.onDragonflyPerch();
          }
        } else {
          // Independent erratic hover -> dart -> pause state machine around unique home anchor
          if (df.stateTimer <= 0) {
            if (df.state === 'hover' || df.state === 'pause') {
              df.state = 'dart';
              df.stateTimer = 0.85 + Math.random() * 0.9;
              const ang = Math.random() * Math.PI * 2;
              const rad = 75 + Math.random() * 145;
              df.targetX = boatX + df.homeOffX + Math.cos(ang) * rad;
              df.targetZ = boatZ + df.homeOffZ + Math.sin(ang) * rad * 0.78;
            } else {
              df.state = Math.random() < 0.55 ? 'hover' : 'pause';
              df.stateTimer = 1.4 + Math.random() * 2.2;
            }
          }

          if (df.state === 'dart') {
            df.vx += (df.targetX - df.x) * 2.4 * dt;
            df.vz += (df.targetZ - df.z) * 2.4 * dt;
          } else {
            // Subtle independent hover figure-eight
            const hx = Math.sin(nowSec * df.orbitFreq * 2.4 + df.phase) * 12;
            const hz = Math.cos(nowSec * df.orbitFreq * 1.8 + df.phase) * 8;
            df.vx += hx * dt;
            df.vz += hz * dt;
          }
        }

        const drag = df.state === 'dart' ? 2.4 : 4.8;
        df.vx *= Math.exp(-drag * dt);
        df.vz *= Math.exp(-drag * dt);
        df.x += df.vx * dt;
        df.z += df.vz * dt;
        df.h = 24 + Math.sin(nowSec * (1.6 + df.orbitFreq) + df.phase) * 6;
      }

      const iso = worldToIso(df.x, df.z);
      const wingFlap = df.state === 'perched' ? 0.25 : Math.sin(df.wingPhase) * 4.8;
      g.ellipse(iso.x - 3.6, iso.y - df.h - wingFlap * 0.28, 5.4, 1.7).fill({
        color: 0xe6f4fb,
        alpha: 0.44,
      });
      g.ellipse(iso.x + 3.6, iso.y - df.h + wingFlap * 0.28, 5.4, 1.7).fill({
        color: 0xe6f4fb,
        alpha: 0.44,
      });
      g.moveTo(iso.x - 4.8, iso.y - df.h)
        .lineTo(iso.x + 4.8, iso.y - df.h)
        .stroke({ width: 1.65, color: dfHex, cap: 'round' });
      g.circle(iso.x + 4.8, iso.y - df.h, 1.25).fill(INK);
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
