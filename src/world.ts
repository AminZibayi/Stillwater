import type RAPIER from '@dimforge/rapier2d-compat';
import alea from 'alea';
import { GlowFilter } from 'pixi-filters';
import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import { createNoise2D } from 'simplex-noise';
import {
  type BiomeDefinition,
  type SignaturePropType,
  getBiomeAt,
  getBiomeAtWorld,
  getBiomeCurrentAt,
  hasOutpostPier,
} from './biomes';
import { type IslandObstacle, clamp, lerp } from './rowing';
import { createRadialGlowTexture } from './textures';
import { CHUNK_SIZE, ISO_SQUASH, type PondPalette, rgbToHex, worldToIso } from './theme';
import type { WakeSample } from './vfx';

const INK = 0x10161b;

export interface FrogState {
  present: boolean;
  returnTimer: number;
  blinkTimer: number;
  croakTimer: number;
  eatCooldown: number;
  tongueActive: boolean;
  tongueT: number;
  tongueDur: number;
  tongueTargetX: number;
  tongueTargetZ: number;
  tongueTargetH: number;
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
  r: number;
  lit: boolean;
  glowBoost: number;
  pitchIdx: number;
  body?: RAPIER.RigidBody;
  container: Container;
  gfx: Graphics;
  bulbGfx: Graphics;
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
  nextJumpTimer: number;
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

type DragonflyBehavior = 'hover' | 'glide' | 'perched_pad' | 'perched';

export interface Dragonfly {
  x: number;
  z: number;
  h: number;
  vx: number;
  vz: number;
  angle: number;
  homeX: number;
  homeZ: number;
  targetX: number;
  targetZ: number;
  padIndex: number;
  landingPadIndex: number;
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

export interface BiomeSignatureProp {
  type: SignaturePropType;
  x: number;
  z: number;
  phase: number;
  colliders: { x: number; z: number; r: number; body?: RAPIER.RigidBody }[];
  container: Container;
  gfx: Graphics;
  lightPool?: Sprite;
}

export interface MooringPier {
  id: string;
  kind: 'boathouse' | 'outpost';
  name: string;
  x: number;
  z: number;
  slipX: number;
  slipZ: number;
  slipRadius: number;
  restored: boolean;
  colliders: { x: number; z: number; r: number; body?: RAPIER.RigidBody }[];
  container: Container;
  gfx: Graphics;
  bulbGfx: Graphics;
  glow: GlowFilter;
  lightPool: Sprite;
}

export interface MooringPierInfo {
  id: string;
  kind: 'boathouse' | 'outpost';
  name: string;
  x: number;
  z: number;
  slipX: number;
  slipZ: number;
  dist: number;
  inSlip: boolean;
}

export interface PondChunk {
  key: string;
  cx: number;
  cz: number;
  landmark: string;
  biome: BiomeDefinition;
  depthContainer: Container;
  islands: Island[];
  pads: LilyPad[];
  reeds: ReedCluster[];
  lantern: StoneLantern;
  signatureProp?: BiomeSignatureProp;
  pier?: MooringPier;
  fish: PondFish[];
  leaves: DriftingLeaf[];
  dragonflies: Dragonfly[];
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
  public boathouseRestored = false;

  private readonly noise2D = createNoise2D(alea('stillwater-pond-v8'));
  private readonly horizonGfx = new Graphics();
  private readonly depthGroup = new Container();
  private readonly waveStrokesGfx = new Graphics();
  private readonly surfaceGfx = new Graphics();
  private readonly dragonflyGfx = new Graphics();
  private readonly glowPoolTex: Texture;

  constructor() {
    this.horizonLayer.addChild(this.horizonGfx);
    this.waterLayer.addChild(this.depthGroup);
    this.waterLayer.addChild(this.waveStrokesGfx);
    this.surfaceLayer.addChild(this.surfaceGfx);
    this.entityLayer.sortableChildren = true;
    this.airLayer.addChild(this.dragonflyGfx);

    // True continuous exponential-falloff radial gradient texture (zero banding!)
    this.glowPoolTex = createRadialGlowTexture(160);
  }

  public getActiveIslands(): IslandObstacle[] {
    const out: IslandObstacle[] = [];
    for (const ch of this.chunks.values()) {
      for (const isl of ch.islands) {
        out.push({ x: isl.x, z: isl.z, r: isl.r });
      }
      // Stone lanterns are solid objects — include them in steering/target avoidance
      out.push({ x: ch.lantern.x, z: ch.lantern.z, r: ch.lantern.r });
      if (ch.signatureProp) {
        for (const col of ch.signatureProp.colliders) {
          out.push({ x: col.x, z: col.z, r: col.r });
        }
      }
      if (ch.pier) {
        for (const col of ch.pier.colliders) {
          out.push({ x: col.x, z: col.z, r: col.r });
        }
      }
    }
    return out;
  }

  public getBiomeAtBoat(boatX: number, boatZ: number): BiomeDefinition {
    return getBiomeAtWorld(boatX, boatZ);
  }

  public hydrateSavedState(
    litSanctuaries: readonly string[],
    discoveredChunks: readonly string[],
    boathouseRestored = false,
  ): void {
    this.litSanctuaries.clear();
    this.litSanctuaries.add('lan:0,0');
    for (const id of litSanctuaries) {
      this.litSanctuaries.add(id);
    }
    this.discovered.clear();
    this.discovered.add('0,0');
    for (const key of discoveredChunks) {
      this.discovered.add(key);
    }
    this.boathouseRestored = boathouseRestored;

    for (const ch of this.chunks.values()) {
      ch.lantern.lit = this.litSanctuaries.has(ch.lantern.id);
      if (ch.pier?.kind === 'boathouse') {
        ch.pier.restored = boathouseRestored;
      }
    }
  }

  public getNearestMooringPier(boatX: number, boatZ: number): MooringPierInfo | null {
    let best: MooringPierInfo | null = null;
    for (const ch of this.chunks.values()) {
      const pier = ch.pier;
      if (!pier) continue;
      const dist = Math.hypot(boatX - pier.slipX, boatZ - pier.slipZ);
      if (!best || dist < best.dist) {
        best = {
          id: pier.id,
          kind: pier.kind,
          name: pier.name,
          x: pier.x,
          z: pier.z,
          slipX: pier.slipX,
          slipZ: pier.slipZ,
          dist,
          inSlip: dist <= pier.slipRadius,
        };
      }
    }
    return best;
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
    if (physicsWorld && ch.lantern.body) {
      physicsWorld.removeRigidBody(ch.lantern.body);
    }
    if (ch.signatureProp) {
      ch.signatureProp.container.destroy({ children: true });
      ch.signatureProp.lightPool?.destroy();
      if (physicsWorld) {
        for (const col of ch.signatureProp.colliders) {
          if (col.body) physicsWorld.removeRigidBody(col.body);
        }
      }
    }
    if (ch.pier) {
      ch.pier.container.destroy({ children: true });
      ch.pier.lightPool.destroy();
      if (physicsWorld) {
        for (const col of ch.pier.colliders) {
          if (col.body) physicsWorld.removeRigidBody(col.body);
        }
      }
    }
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
    const biome = getBiomeAt(cx, cz);
    const weights = biome.entityWeights;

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
      const xStretch = biome.id === 'whispering_reeds' ? 1.42 : 1;
      const zStretch = biome.id === 'whispering_reeds' ? 0.68 : 1;
      const pointCount = biome.id === 'moonlit_inlet' ? 9 : 12;
      for (let k = 0; k < pointCount; k++) {
        const a = (k / pointCount) * Math.PI * 2;
        const wob = (biome.id === 'moonlit_inlet' ? 0.74 : 0.84) + rng() * 0.3;
        pts.push({
          x: Math.cos(a) * r * xStretch * wob,
          y: Math.sin(a) * r * ISO_SQUASH * zStretch * wob,
        });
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
    const islandCount = Math.max(1, Math.round(2 * weights.islands));
    for (let i = 0; i < islandCount; i++) {
      const x = ox + 150 + rng() * (CHUNK_SIZE - 300);
      const z = oz + 150 + rng() * (CHUNK_SIZE - 300);
      if (Math.hypot(x, z) < 240) continue;
      if (cx === 0 && cz === 0 && Math.hypot(x + 155, z + 145) < 220) continue;
      if (cx === 0 && cz === 0 && Math.hypot(x - 340, z + 210) < 180) continue;
      if (islands.some((isl) => Math.hypot(x - isl.x, z - isl.z) < isl.r + 125)) continue;
      makeIsland(x, z, 40 + rng() * 26);
    }

    // 3. Biome-weighted notched lily pad clusters
    const pads: LilyPad[] = [];
    const padClusterCount = Math.max(1, Math.round(4 * weights.lilyPads));
    const frogChance = clamp(0.42 * weights.frogs, 0.05, 0.85);
    for (let c = 0; c < padClusterCount; c++) {
      const cxp = ox + 110 + rng() * (CHUNK_SIZE - 220);
      const czp = oz + 110 + rng() * (CHUNK_SIZE - 220);
      const n = 2 + Math.floor(rng() * 2);
      for (let i = 0; i < n; i++) {
        const px = cxp + (rng() - 0.5) * 68;
        const pz = czp + (rng() - 0.5) * 56;
        if (islands.some((isl) => Math.hypot(px - isl.x, pz - isl.z) < isl.r + 28)) continue;
        if (cx === 0 && cz === 0 && Math.hypot(px + 155, pz + 145) < 130) continue;

        const container = new Container();
        const gfx = new Graphics();
        container.addChild(gfx);
        container.zIndex = Math.round(pz);
        this.entityLayer.addChild(container);

        const hasFrog = i === 1 && rng() < frogChance;
        pads.push({
          x: px,
          z: pz,
          ox: 0,
          oz: 0,
          vx: 0,
          vz: 0,
          r: 14 + rng() * 8,
          notchAngle: rng() * Math.PI * 2,
          hasLotus: rng() < weights.lotusChance,
          frog: hasFrog
            ? {
                present: true,
                returnTimer: 0,
                blinkTimer: 1.5 + rng() * 4,
                croakTimer: 3.5 + rng() * 7,
                eatCooldown: 6 + rng() * 8,
                tongueActive: false,
                tongueT: 0,
                tongueDur: 0.24,
                tongueTargetX: px,
                tongueTargetZ: pz,
                tongueTargetH: 14,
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

    // 4. Biome-weighted swaying cattail reed clusters
    const reeds: ReedCluster[] = [];
    const reedCount = Math.round(5 * weights.reeds);
    for (let r = 0; r < reedCount; r++) {
      const rx = ox + 85 + rng() * (CHUNK_SIZE - 170);
      const rz = oz + 85 + rng() * (CHUNK_SIZE - 170);
      if (cx === 0 && cz === 0 && Math.hypot(rx + 155, rz + 145) < 130) continue;
      if (islands.some((isl) => Math.hypot(rx - isl.x, rz - isl.z) < isl.r + 18)) continue;
      const count = 3 + Math.floor(rng() * 3);
      const stalks = Array.from({ length: count }, (_, idx) => ({
        dx: (idx - count * 0.5) * 4.8 + (rng() - 0.5) * 2.2,
        h: 22 + rng() * 14,
        lean: (rng() - 0.5) * 7,
        hasCattail: rng() < weights.cattailRatio,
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
    const glow = new GlowFilter({ distance: 14, outerStrength: 0, color: 0xf2c27c });
    const lanContainer = new Container();
    const lanGfx = new Graphics();
    const lanBulbGfx = new Graphics();
    // Apply glow filter strictly to the lantern bulb — stone/metal frame stays crisp & unlit
    lanBulbGfx.filters = [glow];
    lanContainer.addChild(lanGfx);
    lanContainer.addChild(lanBulbGfx);
    lanContainer.zIndex = Math.round(lanZ + 8);
    this.entityLayer.addChild(lanContainer);

    const lanR = 16;
    let lanBody: RAPIER.RigidBody | undefined;
    if (rapier && physicsWorld) {
      const insideIsland = islands.some(
        (isl) => Math.hypot(lanX - isl.x, lanZ - isl.z) < isl.r * 0.8,
      );
      if (!insideIsland) {
        lanBody = physicsWorld.createRigidBody(
          rapier.RigidBodyDesc.fixed().setTranslation(lanX, lanZ),
        );
        physicsWorld.createCollider(rapier.ColliderDesc.ball(lanR), lanBody);
      }
    }

    const lightPool = new Sprite(this.glowPoolTex);
    lightPool.anchor.set(0.5);
    lightPool.blendMode = 'add';
    lightPool.scale.set(2.2, 1.45);
    lightPool.alpha = 0;
    this.lightLayer.addChild(lightPool);

    // 6. Biome-weighted silhouetted pond fish
    const fishCount = Math.max(2, Math.round(6 * weights.fish));
    const fish: PondFish[] = Array.from({ length: fishCount }, () => {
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
        nextJumpTimer: 4 + rng() * 11,
        container: fc,
        gfx: fg,
      };
    });

    // 7. Biome-weighted drifting leaves
    const leafCount = Math.max(2, Math.round(4 * weights.leaves));
    const leaves: DriftingLeaf[] = Array.from({ length: leafCount }, () => ({
      x: ox + rng() * CHUNK_SIZE,
      z: oz + rng() * CHUNK_SIZE,
      vx: 2.8 + rng() * 3.5,
      vz: (rng() - 0.5) * 2.5,
      rot: rng() * Math.PI * 2,
      rotSpeed: (rng() - 0.5) * 0.5,
      size: 2.8 + rng() * 1.8,
    }));

    // 8. Chunk-resident calm dragonflies (never perched on a pad occupied by a frog!)
    const lotusIndices = pads
      .map((p, idx) => (p.hasLotus && !p.frog?.present ? idx : -1))
      .filter((idx) => idx >= 0);
    const freePadIndices = pads
      .map((p, idx) => (!p.frog?.present ? idx : -1))
      .filter((idx) => idx >= 0);
    const dfCount = Math.max(1, Math.round(2.5 * weights.dragonflies));
    const dragonflies: Dragonfly[] = Array.from({ length: dfCount }, (_, i) => {
      const preferredPad =
        lotusIndices.length > 0
          ? lotusIndices[i % lotusIndices.length]
          : freePadIndices.length > 0
            ? freePadIndices[Math.floor(rng() * freePadIndices.length)]
            : -1;
      const startPad = preferredPad >= 0 ? pads[preferredPad] : null;
      const dx = startPad ? startPad.x : ox + 120 + rng() * (CHUNK_SIZE - 240);
      const dz = startPad ? startPad.z : oz + 120 + rng() * (CHUNK_SIZE - 240);
      const a = -0.6 + (rng() - 0.5) * 2.2;
      return {
        x: dx,
        z: dz,
        h: startPad ? (startPad.hasLotus ? 8 : 5.5) : 18,
        vx: 0,
        vz: 0,
        angle: a,
        homeX: dx,
        homeZ: dz,
        targetX: dx,
        targetZ: dz,
        padIndex: preferredPad,
        landingPadIndex: -1,
        orbitFreq: 0.28 + rng() * 0.24,
        phase: rng() * Math.PI * 2,
        wingPhase: rng() * Math.PI * 2,
        state: startPad ? 'perched_pad' : 'hover',
        stateTimer: 2.5 + rng() * 4.5,
        perchCooldown: 3 + rng() * 5,
      };
    });

    // 9. Biome signature landmark prop (with Rapier2D collider & navigation parity)
    const signatureProp = this.createSignatureProp(
      biome.signatureProp,
      ox,
      oz,
      isOrigin,
      lanX,
      lanZ,
      islands,
      rng,
      rapier,
      physicsWorld,
    );

    // 10. Origin Boathouse & Old Pier at (0,0) or deterministic Outpost Mooring Pier
    const pier = isOrigin
      ? this.createOriginBoathouse(rapier, physicsWorld)
      : hasOutpostPier(cx, cz)
        ? this.createOutpostPier(
            key,
            biome.name,
            ox,
            oz,
            lanX,
            lanZ,
            islands,
            signatureProp,
            rng,
            rapier,
            physicsWorld,
          )
        : undefined;

    return {
      key,
      cx,
      cz,
      landmark: biome.name,
      biome,
      depthContainer,
      islands,
      pads,
      reeds,
      lantern: {
        id: lanId,
        x: lanX,
        z: lanZ,
        r: lanR,
        lit: this.litSanctuaries.has(lanId),
        glowBoost: isOrigin ? 0.5 : 0,
        pitchIdx: Math.abs(cx * 3 + cz * 5) % 9,
        body: lanBody,
        container: lanContainer,
        gfx: lanGfx,
        bulbGfx: lanBulbGfx,
        glow,
        lightPool,
      },
      signatureProp,
      pier,
      fish,
      leaves,
      dragonflies,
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
    lanternGlowMul = 1.0,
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
      // Drifting leaves carried gently by biome current
      for (const lf of ch.leaves) {
        const lCur = getBiomeCurrentAt(lf.x, lf.z, nowSec);
        lf.x += (lf.vx + lCur.vx * 0.45 + Math.sin(nowSec * 0.7 + lf.rot) * 2.5) * dt;
        lf.z += (lf.vz + lCur.vz * 0.45 + Math.cos(nowSec * 0.6 + lf.rot) * 1.8) * dt;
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
            fg.eatCooldown = Math.max(0, fg.eatCooldown - dt);
            if (fg.tongueActive) {
              fg.tongueT += dt;
              if (fg.tongueT >= fg.tongueDur) {
                fg.tongueActive = false;
                fg.tongueT = 0;
              }
            } else if (fg.eatCooldown <= 0 && d < 480) {
              // Occasionally catch a nearby airborne dragonfly with a quick tongue flick
              for (let di = ch.dragonflies.length - 1; di >= 0; di--) {
                const df = ch.dragonflies[di];
                if (df.state === 'perched_pad' || df.state === 'perched') continue;
                const dfDist = Math.hypot(df.x - px, df.z - pz);
                if (dfDist < 68 && df.h < 28 && Math.random() < dt * 0.55) {
                  fg.tongueActive = true;
                  fg.tongueT = 0;
                  fg.tongueTargetX = df.x;
                  fg.tongueTargetZ = df.z;
                  fg.tongueTargetH = df.h;
                  fg.eatCooldown = 10 + Math.random() * 9;
                  ch.dragonflies.splice(di, 1);
                  cb.onFrogCroak(px, pz);
                  break;
                }
              }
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
          // Quick pink tongue flick when catching a nearby dragonfly
          if (fg.tongueActive) {
            const tp = clamp(fg.tongueT / fg.tongueDur, 0, 1);
            const ext = Math.sin(tp * Math.PI);
            const tgtIso = worldToIso(fg.tongueTargetX, fg.tongueTargetZ);
            const tx = lerp(fx, tgtIso.x - iso.x, ext);
            const ty = lerp(fy - h - 1.2, tgtIso.y - iso.y - fg.tongueTargetH, ext);
            g.moveTo(fx, fy - h - 1.2)
              .lineTo(tx, ty)
              .stroke({ width: 1.8, color: 0xe38a96, cap: 'round' });
            g.circle(tx, ty, 1.6 * ext).fill(0xf2a7b1);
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
          ? clamp((0.34 + lan.glowBoost * 0.22) * breath * lanternGlowMul, 0, 0.78)
          : beckon * 0.18 * lanternGlowMul;

        lan.glow.color = lanHex;
        lan.glow.outerStrength = lan.lit
          ? (2.1 + lan.glowBoost * 1.2) * breath * lanternGlowMul
          : beckon * 1.5 * lanternGlowMul;

        const g = lan.gfx;
        const bg = lan.bulbGfx;
        g.clear();
        bg.clear();

        if (lan.lit || beckon > 0.1) {
          const refA = lan.lit ? 0.28 * breath : beckon * 0.14;
          g.ellipse(0, 10, 20 + Math.sin(nowSec * 2.2) * 1.6, 7.6).fill({
            color: lanRefHex,
            alpha: refA,
          });
        }

        // Crisp unlit stone/metal frame & roof (no glow filter!)
        g.ellipse(0, 1.5, 11, 4.8).fill(0x3a444d).stroke({ width: 1.25, color: INK });
        g.roundRect(-4.6, -13.5, 9.2, 13.5, 1.5).fill(0x4b5660).stroke({ width: 1.25, color: INK });
        g.roundRect(-8, -16.5, 16, 3.4, 1.2).fill(0x5b6772).stroke({ width: 1.2, color: INK });

        // Dark chamber casing backing (unlit)
        g.rect(-6, -27.5, 12, 11).fill(0x2a333b).stroke({ width: 1.25, color: INK });

        // Glowing inner bulb ONLY (filtered with GlowFilter!)
        if (lan.lit || beckon > 0.1) {
          const bulbAlpha = lan.lit ? 0.92 : beckon * 0.5;
          bg.roundRect(-4.2, -26.2, 8.4, 8.4, 2.2).fill({ color: lanHex, alpha: bulbAlpha });
          if (lan.lit) {
            bg.ellipse(0, -22, 2.6 * breath, 3.4 * breath).fill({ color: 0xfff8df, alpha: 0.95 });
          }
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
          f.nextJumpTimer -= dt;
          if (dist < 135 && dist > 1) {
            f.vx += (dx / dist) * 115 * dt;
            f.vz += (dz / dist) * 85 * dt;
            if (dist < 82 && Math.random() < dt * 1.8) {
              f.nextJumpTimer = 7 + Math.random() * 13;
              this.triggerFishBreach(f, cb);
            }
          } else {
            f.vx += ((f.homeX - f.x) * 0.14 + Math.cos(nowSec * 0.55 + f.phase * 0.1) * 14) * dt;
            f.vz += ((f.homeZ - f.z) * 0.14 + Math.sin(nowSec * 0.48 + f.phase * 0.1) * 10) * dt;
            // Occasional autonomous flip-flop breach while visible on the pond
            if (f.nextJumpTimer <= 0 && isVisible(f.x, f.z) && dist < 520) {
              f.nextJumpTimer = 7 + Math.random() * 13;
              this.triggerFishBreach(f, cb);
            }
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

      if (ch.signatureProp) {
        this.renderSignatureProp(
          ch.signatureProp,
          nowSec,
          isVisible(ch.signatureProp.x, ch.signatureProp.z),
          palette,
          lanternGlowMul,
        );
      }

      if (ch.pier) {
        this.renderMooringPier(
          ch.pier,
          nowSec,
          boatX,
          boatZ,
          isVisible(ch.pier.x, ch.pier.z),
          palette,
          lanternGlowMul,
        );
      }
    }

    // 3. Floating Paper Wish Lanterns with fluid boat sweep/push & solid collision separation
    const solids = this.getActiveIslands();
    for (let i = 0; i < this.wishLanterns.length; i++) {
      const wl = this.wishLanterns[i];
      wl.age += dt;

      // Biome water current + gentle decay of boat-imparted sweep velocity
      const wlCur = getBiomeCurrentAt(wl.x, wl.z, nowSec);
      const baseVx = 1.8 + wlCur.vx * 0.55 + Math.sin(nowSec * 0.65 + wl.phase) * 2.2;
      const baseVz = -0.8 + wlCur.vz * 0.55 + Math.cos(nowSec * 0.55 + wl.phase) * 1.8;
      wl.vx = lerp(wl.vx, baseVx, Math.min(1, dt * 1.4));
      wl.vz = lerp(wl.vz, baseVz, Math.min(1, dt * 1.4));

      // Boat wake gently nudges nearby wish lanterns
      if (Math.hypot(boatX - wl.x, boatZ - wl.z) < 220) {
        for (let wi = 0; wi < wake.length; wi += 3) {
          const wk = wake[wi];
          const spread = 10 + wk.age * (24 + wk.speed * 0.22);
          const wd = Math.hypot(wl.x - wk.x, wl.z - wk.z);
          if (Math.abs(wd - spread) < 22 && wd > 1) {
            const push = (1 - wk.age / wk.maxAge) * clamp(wk.speed / 55, 0.2, 1.2) * 26;
            wl.vx += ((wl.x - wk.x) / wd) * push * dt;
            wl.vz += ((wl.z - wk.z) / wd) * push * dt;
            break;
          }
        }
      }

      wl.x += wl.vx * dt;
      wl.z += wl.vz * dt;

      // Prevent boat from passing through wish lanterns: smoothly sweep/push them aside
      const bdx = wl.x - boatX;
      const bdz = wl.z - boatZ;
      const bDist = Math.hypot(bdx, bdz);
      const boatMinDist = 42;
      if (bDist < boatMinDist) {
        const nx = bDist > 0.01 ? bdx / bDist : boatFacing;
        const nz = bDist > 0.01 ? bdz / bDist : 1;
        const pen = boatMinDist - bDist;
        wl.x += nx * pen;
        wl.z += nz * pen;
        // Impart smooth sweeping momentum from the hull
        wl.vx += nx * (36 + pen * 3.5) + boatVx * 0.35;
        wl.vz += nz * (36 + pen * 3.5) + boatVz * 0.35;
      }

      // Slide wish lanterns cleanly around islands & stone lanterns (never overlap!)
      for (const s of solids) {
        const sdx = wl.x - s.x;
        const sdz = wl.z - s.z;
        const sDist = Math.hypot(sdx, sdz);
        const sMin = s.r + 12;
        if (sDist < sMin && sDist > 0.01) {
          const nx = sdx / sDist;
          const nz = sdz / sDist;
          wl.x = s.x + nx * sMin;
          wl.z = s.z + nz * sMin;
          const vn = wl.vx * nx + wl.vz * nz;
          if (vn < 0) {
            wl.vx -= nx * vn * 1.15;
            wl.vz -= nz * vn * 1.15;
          }
        }
      }

      // Separate wish lanterns from each other so they never stack
      for (let j = i + 1; j < this.wishLanterns.length; j++) {
        const other = this.wishLanterns[j];
        const odx = other.x - wl.x;
        const odz = other.z - wl.z;
        const oDist = Math.hypot(odx, odz);
        const oMin = 22;
        if (oDist < oMin && oDist > 0.01) {
          const nx = odx / oDist;
          const nz = odz / oDist;
          const push = (oMin - oDist) * 0.5;
          wl.x -= nx * push;
          wl.z -= nz * push;
          other.x += nx * push;
          other.z += nz * push;
        }
      }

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

    let anyPerched = false;
    for (const ch of this.chunks.values()) {
      if (ch.dragonflies.some((d) => d.state === 'perched')) {
        anyPerched = true;
        break;
      }
    }

    const lerpAngle = (a: number, b: number, t: number): number => {
      let diff = b - a;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      return a + diff * t;
    };

    const pickNextPad = (ch: PondChunk, currentPad: number): number => {
      if (ch.pads.length === 0) return -1;
      // Favor unoccupied lotus flowers gently — never land on a pad with a frog!
      const candidates: number[] = [];
      for (let i = 0; i < ch.pads.length; i++) {
        if (i === currentPad) continue;
        const p = ch.pads[i];
        if (p.frog?.present || p.frog?.leaping) continue;
        const homeDist = Math.hypot(
          p.x - ch.pads[Math.max(0, currentPad)].x,
          p.z - ch.pads[Math.max(0, currentPad)].z,
        );
        if (homeDist < 340) {
          candidates.push(i);
          if (p.hasLotus) candidates.push(i);
        }
      }
      if (candidates.length === 0) {
        const anyFree = ch.pads
          .map((p, idx) => (!p.frog?.present && !p.frog?.leaping && idx !== currentPad ? idx : -1))
          .filter((idx) => idx >= 0);
        return anyFree.length > 0 ? anyFree[Math.floor(Math.random() * anyFree.length)] : -1;
      }
      return candidates[Math.floor(Math.random() * candidates.length)];
    };

    const cullX = 880;
    const cullZ = 720;

    for (const ch of this.chunks.values()) {
      for (const df of ch.dragonflies) {
        const resting = df.state === 'perched_pad' || df.state === 'perched';
        df.wingPhase += dt * (resting ? 0 : 28);
        df.perchCooldown = Math.max(0, df.perchCooldown - dt);
        df.stateTimer -= dt;

        if (df.state === 'perched') {
          df.x = lerp(df.x, bowX, Math.min(1, dt * 10));
          df.z = lerp(df.z, bowZ, Math.min(1, dt * 10));
          df.h = lerp(df.h, 13, Math.min(1, dt * 8));
          if (boatSpeed > 32) {
            df.state = 'glide';
            df.landingPadIndex = pickNextPad(ch, df.padIndex);
            const np = df.landingPadIndex >= 0 ? ch.pads[df.landingPadIndex] : null;
            df.targetX = np ? np.x + np.ox : df.homeX + (Math.random() - 0.5) * 160;
            df.targetZ = np ? np.z + np.oz : df.homeZ + (Math.random() - 0.5) * 120;
            df.stateTimer = 3.2;
            df.perchCooldown = 10;
            anyPerched = false;
          }
        } else if (df.state === 'perched_pad') {
          const pad = df.padIndex >= 0 ? ch.pads[df.padIndex] : null;
          if (pad) {
            df.x = pad.x + pad.ox;
            df.z = pad.z + pad.oz;
            df.h = lerp(df.h, pad.hasLotus ? 8 : 5.5, Math.min(1, dt * 8));
          }
          const distBoat = Math.hypot(boatX - df.x, boatZ - df.z);
          const frogOnPad = Boolean(pad?.frog?.present);
          if (df.stateTimer <= 0 || frogOnPad || (distBoat < 58 && boatSpeed > 18)) {
            // Calm takeoff: lift off softly if timer expires, frog returns, or boat approaches
            df.state = 'glide';
            const nextIdx = pickNextPad(ch, df.padIndex);
            const toPad = Math.random() < 0.72 && nextIdx >= 0;
            df.landingPadIndex = toPad ? nextIdx : -1;
            const np = toPad ? ch.pads[nextIdx] : null;
            df.targetX = np ? np.x + np.ox : df.x + (Math.random() - 0.5) * 200;
            df.targetZ = np ? np.z + np.oz : df.z + (Math.random() - 0.5) * 140;
            df.stateTimer = 2.8 + Math.random() * 2.4;
          }
        } else {
          const distBow = Math.hypot(bowX - df.x, bowZ - df.z);
          if (!anyPerched && boatSpeed < 16 && df.perchCooldown <= 0 && distBow < 88) {
            const dx = bowX - df.x;
            const dz = bowZ - df.z;
            df.vx += (dx / (distBow || 1)) * 42 * dt;
            df.vz += (dz / (distBow || 1)) * 42 * dt;
            if (distBow < 14) {
              df.state = 'perched';
              anyPerched = true;
              cb.onDragonflyPerch();
            }
          } else if (df.state === 'hover') {
            // Gentle stationary bobbing & flutter
            df.vx += Math.sin(nowSec * df.orbitFreq * 2.6 + df.phase) * 8 * dt;
            df.vz += Math.cos(nowSec * df.orbitFreq * 2.0 + df.phase) * 6 * dt;
            df.h = lerp(df.h, 19 + Math.sin(nowSec * 1.9 + df.phase) * 3.2, Math.min(1, dt * 4));
            if (df.stateTimer <= 0) {
              df.state = 'glide';
              const nextIdx = pickNextPad(ch, df.padIndex);
              const toPad = nextIdx >= 0 && Math.random() < 0.78;
              df.landingPadIndex = toPad ? nextIdx : -1;
              const np = toPad ? ch.pads[nextIdx] : null;
              df.targetX = np ? np.x + np.ox : df.homeX + (Math.random() - 0.5) * 220;
              df.targetZ = np ? np.z + np.oz : df.homeZ + (Math.random() - 0.5) * 160;
              df.stateTimer = 3.2 + Math.random() * 2.4;
            }
          } else {
            // Calm, unhurried glide toward target pad or open-water point
            const lp = df.landingPadIndex >= 0 ? ch.pads[df.landingPadIndex] : null;
            if (lp) {
              df.targetX = lp.x + lp.ox;
              df.targetZ = lp.z + lp.oz;
            }
            const dx = df.targetX - df.x;
            const dz = df.targetZ - df.z;
            const dist = Math.hypot(dx, dz);
            const cruiseSpeed = clamp(dist * 0.65, 16, 44);
            if (dist > 6) {
              const tvx = (dx / dist) * cruiseSpeed;
              const tvz = (dz / dist) * cruiseSpeed;
              df.vx = lerp(df.vx, tvx, Math.min(1, dt * 2.6));
              df.vz = lerp(df.vz, tvz, Math.min(1, dt * 2.6));
              df.h = lerp(
                df.h,
                dist < 42 && lp
                  ? lp.hasLotus
                    ? 8.5
                    : 6
                  : 20 + Math.sin(nowSec * 1.4 + df.phase) * 3.5,
                Math.min(1, dt * 3.0),
              );
            }
            if (dist < 10) {
              if (lp && !lp.frog?.present && !lp.frog?.leaping) {
                df.state = 'perched_pad';
                df.padIndex = df.landingPadIndex;
                df.landingPadIndex = -1;
                df.vx = 0;
                df.vz = 0;
                df.stateTimer = 3.5 + Math.random() * 4.5;
              } else {
                df.landingPadIndex = -1;
                df.state = 'hover';
                df.stateTimer = 1.8 + Math.random() * 2.4;
              }
            } else if (df.stateTimer <= 0) {
              df.state = 'hover';
              df.stateTimer = 1.6 + Math.random() * 2.0;
            }
          }

          if (df.state === 'hover') {
            df.vx *= Math.exp(-4.2 * dt);
            df.vz *= Math.exp(-4.2 * dt);
          }
          df.x += df.vx * dt;
          df.z += df.vz * dt;
          const spd = Math.hypot(df.vx, df.vz);
          if (spd > 3) {
            const desiredAngle = Math.atan2(df.vz * ISO_SQUASH, df.vx);
            df.angle = lerpAngle(df.angle, desiredAngle, Math.min(1, dt * 4.2));
          }
        }

        if (Math.abs(df.x - boatX) > cullX || Math.abs(df.z - boatZ) > cullZ) continue;

        // Reference-matched delicate dragonfly: segmented light-blue body + 4 sleek swept wings
        const iso = worldToIso(df.x, df.z);
        const cx = iso.x;
        const cy = iso.y - df.h;
        const a = df.state === 'perched' ? -0.45 : df.angle;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const flap = resting ? 0 : Math.sin(df.wingPhase) * 0.22;

        // Draw two pairs of slender translucent teardrop wings swept back together
        const drawWing = (
          side: number,
          spread: number,
          len: number,
          wid: number,
          attach: number,
        ): void => {
          const wa = a + Math.PI + side * (spread + flap);
          const wca = Math.cos(wa);
          const wsa = Math.sin(wa);
          const ox = cx + ca * attach;
          const oy = cy + sa * attach;
          const wx = ox + wca * (len * 0.92);
          const wy = oy + wsa * (len * 0.92);
          const pts: number[] = [];
          for (let i = 0; i < 10; i++) {
            const t = (i / 10) * Math.PI * 2;
            const lx = Math.cos(t) * len;
            const ly = Math.sin(t) * wid;
            pts.push(wx + lx * wca - ly * wsa, wy + lx * wsa + ly * wca);
          }
          g.poly(pts, true)
            .fill({ color: dfHex, alpha: 0.14 })
            .stroke({ width: 0.95, color: dfHex, alpha: 0.85 });
        };

        // Fore-wings (longer, sleekly angled back) & hind-wings (slightly shorter & tucked)
        drawWing(-1, resting ? 0.36 : 0.56, 5.4, 1.35, 1.8);
        drawWing(1, resting ? 0.36 : 0.56, 5.4, 1.35, 1.8);
        drawWing(-1, resting ? 0.18 : 0.32, 4.1, 1.05, 0.2);
        drawWing(1, resting ? 0.18 : 0.32, 4.1, 1.05, 0.2);

        // Dark hairline body contour for clean storybook readability against pink lotuses
        g.moveTo(cx - ca * 5.8, cy - sa * 5.8)
          .lineTo(cx + ca * 4.8, cy + sa * 4.8)
          .stroke({ width: 2.7, color: INK, alpha: 0.65, cap: 'round' });

        // Thin light-blue abdomen & thorax
        g.moveTo(cx - ca * 5.8, cy - sa * 5.8)
          .lineTo(cx + ca * 4.8, cy + sa * 4.8)
          .stroke({ width: 1.55, color: dfHex, cap: 'round' });

        // Delicate abdomen segment ticks
        for (const seg of [-3.8, -1.8, 0.2]) {
          const sx = cx + ca * seg;
          const sy = cy + sa * seg;
          g.moveTo(sx - sa * 0.9, sy + ca * 0.9)
            .lineTo(sx + sa * 0.9, sy - ca * 0.9)
            .stroke({ width: 0.65, color: INK, alpha: 0.55 });
        }

        // Tiny rounded head tip
        g.circle(cx + ca * 5.1, cy + sa * 5.1, 1.35)
          .fill(dfHex)
          .stroke({ width: 0.75, color: INK, alpha: 0.75 });
      }
    }
  }

  private createOriginBoathouse(
    rapier: typeof RAPIER | null,
    physicsWorld: RAPIER.World | null,
  ): MooringPier {
    const x = -155;
    const z = -145;
    const slipX = -82;
    const slipZ = -78;
    const container = new Container();
    const gfx = new Graphics();
    const bulbGfx = new Graphics();
    const glow = new GlowFilter({ distance: 12, outerStrength: 1.9, color: 0xf2c27c });
    bulbGfx.filters = [glow];
    container.addChild(gfx);
    container.addChild(bulbGfx);
    container.zIndex = Math.round(z);
    this.entityLayer.addChild(container);

    const lightPool = new Sprite(this.glowPoolTex);
    lightPool.anchor.set(0.5);
    lightPool.blendMode = 'add';
    lightPool.scale.set(2.3, 1.5);
    lightPool.alpha = 0.36;
    this.lightLayer.addChild(lightPool);

    const colliders: { x: number; z: number; r: number; body?: RAPIER.RigidBody }[] = [];
    const addBoxCollider = (cx: number, cz: number, hw: number, hh: number, r: number): void => {
      let body: RAPIER.RigidBody | undefined;
      if (rapier && physicsWorld) {
        body = physicsWorld.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(cx, cz));
        physicsWorld.createCollider(rapier.ColliderDesc.cuboid(hw, hh), body);
      }
      colliders.push({ x: cx, z: cz, r, body });
    };

    // Boathouse foundation & L-pier gangway colliders (registered in getActiveIslands too)
    addBoxCollider(-162, -152, 26, 18, 30);
    addBoxCollider(-126, -118, 12, 22, 22);

    return {
      id: 'pier:boathouse',
      kind: 'boathouse',
      name: 'Origin Boathouse',
      x,
      z,
      slipX,
      slipZ,
      slipRadius: 64,
      restored: this.boathouseRestored,
      colliders,
      container,
      gfx,
      bulbGfx,
      glow,
      lightPool,
    };
  }

  private createOutpostPier(
    key: string,
    biomeName: string,
    ox: number,
    oz: number,
    lanX: number,
    lanZ: number,
    islands: Island[],
    signatureProp: BiomeSignatureProp | undefined,
    rng: () => number,
    rapier: typeof RAPIER | null,
    physicsWorld: RAPIER.World | null,
  ): MooringPier | undefined {
    let px = ox + CHUNK_SIZE * 0.5;
    let pz = oz + CHUNK_SIZE * 0.5;
    let placed = false;

    for (let attempt = 0; attempt < 18; attempt++) {
      const candX = ox + 200 + rng() * (CHUNK_SIZE - 400);
      const candZ = oz + 200 + rng() * (CHUNK_SIZE - 400);
      if (Math.hypot(candX - lanX, candZ - lanZ) < 120) continue;
      if (signatureProp && Math.hypot(candX - signatureProp.x, candZ - signatureProp.z) < 110) {
        continue;
      }
      if (islands.some((isl) => Math.hypot(candX - isl.x, candZ - isl.z) < isl.r + 80)) continue;
      px = candX;
      pz = candZ;
      placed = true;
      break;
    }
    if (!placed) return undefined;

    const container = new Container();
    const gfx = new Graphics();
    const bulbGfx = new Graphics();
    const glow = new GlowFilter({ distance: 10, outerStrength: 1.6, color: 0xf2c27c });
    bulbGfx.filters = [glow];
    container.addChild(gfx);
    container.addChild(bulbGfx);
    container.zIndex = Math.round(pz);
    this.entityLayer.addChild(container);

    const lightPool = new Sprite(this.glowPoolTex);
    lightPool.anchor.set(0.5);
    lightPool.blendMode = 'add';
    lightPool.scale.set(1.65, 1.1);
    lightPool.alpha = 0.28;
    this.lightLayer.addChild(lightPool);

    let body: RAPIER.RigidBody | undefined;
    if (rapier && physicsWorld) {
      body = physicsWorld.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(px, pz));
      physicsWorld.createCollider(rapier.ColliderDesc.cuboid(18, 12), body);
    }

    return {
      id: `pier:${key}`,
      kind: 'outpost',
      name: `${biomeName} Pier`,
      x: px,
      z: pz,
      slipX: px + 44,
      slipZ: pz + 32,
      slipRadius: 58,
      restored: false,
      colliders: [{ x: px, z: pz, r: 24, body }],
      container,
      gfx,
      bulbGfx,
      glow,
      lightPool,
    };
  }

  private renderMooringPier(
    pier: MooringPier,
    nowSec: number,
    boatX: number,
    boatZ: number,
    vis: boolean,
    palette: PondPalette,
    lanternGlowMul: number,
  ): void {
    pier.container.visible = vis;
    pier.lightPool.visible = vis;
    if (!vis) return;

    const iso = worldToIso(pier.x, pier.z);
    const slipIso = worldToIso(pier.slipX, pier.slipZ);
    pier.container.position.set(iso.x, iso.y);
    pier.container.zIndex = Math.round(pier.z);

    const lanHex = rgbToHex(palette.lanternGlow);
    const bankHex = rgbToHex(palette.bank);
    const mossHex = rgbToHex(palette.bankMoss);
    const rimHex = rgbToHex(palette.bankRim);
    const rippleHex = rgbToHex(palette.ripple);
    const breath = 0.94 + Math.sin(nowSec * 2.0 + pier.x * 0.02) * 0.06;

    pier.glow.color = lanHex;
    pier.glow.outerStrength = (pier.kind === 'boathouse' ? 1.85 : 1.55) * breath * lanternGlowMul;
    pier.lightPool.position.set(iso.x + 14, iso.y - 6);
    pier.lightPool.tint = lanHex;
    pier.lightPool.alpha = (pier.kind === 'boathouse' ? 0.34 : 0.25) * breath * lanternGlowMul;

    const g = pier.gfx;
    const bg = pier.bulbGfx;
    g.clear();
    bg.clear();

    // Subtle docking slip water ring when skiff approaches within 240 units
    const slipDist = Math.hypot(boatX - pier.slipX, boatZ - pier.slipZ);
    if (slipDist < 240) {
      const sx = slipIso.x - iso.x;
      const sy = slipIso.y - iso.y;
      const pulse = 1 + Math.sin(nowSec * 2.2) * 0.06;
      const slipAlpha = clamp(1 - slipDist / 240, 0.15, 0.55);
      g.ellipse(sx, sy, 22 * pulse, 12.5 * pulse).stroke({
        width: 1.05,
        color: slipDist <= pier.slipRadius ? lanHex : rippleHex,
        alpha: slipAlpha,
      });
    }

    if (pier.kind === 'boathouse') {
      // Crescent mossy islet behind the boathouse
      g.ellipse(-18, -14, 46, 25).fill(bankHex).stroke({ width: 1.5, color: rimHex, alpha: 0.78 });
      g.ellipse(-20, -16, 33, 17).fill(mossHex).stroke({ width: 1.05, color: INK, alpha: 0.55 });

      // L-shaped weathered cedar pier planks extending SE toward docking slip
      g.ellipse(18, 12, 18, 9).stroke({ width: 0.9, color: rippleHex, alpha: 0.34 });
      g.poly([10, -2, 34, 10, 22, 22, -2, 10], true)
        .fill(0x7c593e)
        .stroke({ width: 1.35, color: INK, join: 'round' });
      g.poly([22, 8, 44, 20, 35, 29, 13, 17], true)
        .fill(0x886245)
        .stroke({ width: 1.3, color: INK, join: 'round' });

      // Plank seams & submerged pilings with gentle lapping rings
      for (const [px, py] of [
        [8, 11],
        [24, 19],
        [36, 26],
      ]) {
        g.ellipse(px, py + 4, 6.5, 3).stroke({ width: 0.85, color: rippleHex, alpha: 0.36 });
        g.roundRect(px - 2, py - 4, 4, 7, 1)
          .fill(0x563c29)
          .stroke({ width: 1.0, color: INK });
      }

      // Boathouse timber cabin & pitched shingle roof
      g.roundRect(-30, -28, 36, 22, 2).fill(0x6e4f38).stroke({ width: 1.4, color: INK });
      // Warm open slip doorway
      g.roundRect(-8, -22, 11, 14, 1.5).fill(0x2a221c).stroke({ width: 1.1, color: INK });
      // Canvas awning (brighter sage-cream trim when restored)
      g.poly([-33, -27, 9, -27, 14, -20, -28, -20], true)
        .fill(pier.restored ? 0xd8cdb2 : 0x9b8f78)
        .stroke({ width: 1.2, color: INK, join: 'round' });
      // Pitched shingle roof
      g.poly([-34, -28, -12, -45, 11, -28], true)
        .fill(0x414a52)
        .stroke({ width: 1.45, color: INK, join: 'round' });

      // Two warm iron lantern posts on pier (GlowFilter strictly on bulbGfx!)
      for (const [lx, ly] of [
        [10, -4],
        [36, 15],
      ]) {
        g.moveTo(lx, ly + 4)
          .lineTo(lx, ly - 15)
          .stroke({ width: 1.4, color: INK, cap: 'round' });
        g.rect(lx - 3, ly - 19, 6, 5)
          .fill(0x2a333b)
          .stroke({ width: 1.05, color: INK });
        bg.roundRect(lx - 2, ly - 18, 4, 3.5, 1).fill({ color: lanHex, alpha: 0.94 });
      }
    } else {
      // Outpost Mooring Pier: weathered wooden dock on pilings + single warm lantern
      g.ellipse(0, 6, 26, 12).stroke({ width: 0.9, color: rippleHex, alpha: 0.34 });
      for (const [px, py] of [
        [-14, 6],
        [0, 10],
        [15, 7],
      ]) {
        g.roundRect(px - 2, py - 2, 4, 8, 1)
          .fill(0x523927)
          .stroke({ width: 1.0, color: INK });
      }
      g.poly([-20, -4, 18, -8, 24, 5, -14, 9], true)
        .fill(0x7c593e)
        .stroke({ width: 1.35, color: INK, join: 'round' });
      for (const ox of [-10, 0, 10]) {
        g.moveTo(ox, -5)
          .lineTo(ox + 4, 7)
          .stroke({ width: 0.85, color: INK, alpha: 0.55 });
      }
      // Bollard + lantern post
      g.roundRect(-12, -8, 4.5, 6, 1.2).fill(0x4a3525).stroke({ width: 1.0, color: INK });
      g.moveTo(14, -4)
        .lineTo(14, -22)
        .lineTo(19, -22)
        .stroke({ width: 1.35, color: INK, join: 'round', cap: 'round' });
      g.rect(16, -21, 5.5, 5).fill(0x2a333b).stroke({ width: 1.0, color: INK });
      bg.roundRect(17, -20, 3.5, 3.2, 1).fill({ color: lanHex, alpha: 0.92 });
    }
  }

  private createSignatureProp(
    type: SignaturePropType,
    ox: number,
    oz: number,
    isOrigin: boolean,
    lanX: number,
    lanZ: number,
    islands: Island[],
    rng: () => number,
    rapier: typeof RAPIER | null,
    physicsWorld: RAPIER.World | null,
  ): BiomeSignatureProp | undefined {
    let px = ox + CHUNK_SIZE * 0.5;
    let pz = oz + CHUNK_SIZE * 0.5;
    let placed = false;

    for (let attempt = 0; attempt < 16; attempt++) {
      const candX = isOrigin && attempt === 0 ? 195 : ox + 210 + rng() * (CHUNK_SIZE - 420);
      const candZ = isOrigin && attempt === 0 ? 165 : oz + 210 + rng() * (CHUNK_SIZE - 420);
      if (isOrigin && Math.hypot(candX, candZ) < 210) continue;
      if (isOrigin && Math.hypot(candX + 155, candZ + 145) < 240) continue;
      if (Math.hypot(candX - lanX, candZ - lanZ) < 115) continue;
      if (islands.some((isl) => Math.hypot(candX - isl.x, candZ - isl.z) < isl.r + 75)) continue;
      px = candX;
      pz = candZ;
      placed = true;
      break;
    }
    if (!placed) return undefined;

    const container = new Container();
    const gfx = new Graphics();
    container.addChild(gfx);
    if (type === 'willow_canopy') {
      this.airLayer.addChild(container);
    } else {
      container.zIndex = Math.round(pz);
      this.entityLayer.addChild(container);
    }

    const colliders: { x: number; z: number; r: number; body?: RAPIER.RigidBody }[] = [];
    const addCollider = (cx: number, cz: number, r: number): void => {
      let body: RAPIER.RigidBody | undefined;
      if (rapier && physicsWorld) {
        body = physicsWorld.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(cx, cz));
        physicsWorld.createCollider(rapier.ColliderDesc.ball(r), body);
      }
      colliders.push({ x: cx, z: cz, r, body });
    };

    if (type === 'mirror_torii') {
      addCollider(px - 28, pz, 11);
      addCollider(px + 28, pz, 11);
    } else if (type !== 'willow_canopy') {
      const radii: Record<Exclude<SignaturePropType, 'willow_canopy' | 'mirror_torii'>, number> = {
        wind_chime_post: 16,
        shrine_plinth: 22,
        offering_rock: 24,
        giant_lotus_altar: 20,
        bell_buoy: 16,
        ruined_boardwalk: 24,
        sun_cairn: 18,
        hollow_stump: 22,
      };
      addCollider(px, pz, radii[type]);
    }

    let lightPool: Sprite | undefined;
    if (
      type === 'giant_lotus_altar' ||
      type === 'hollow_stump' ||
      type === 'shrine_plinth' ||
      type === 'mirror_torii'
    ) {
      lightPool = new Sprite(this.glowPoolTex);
      lightPool.anchor.set(0.5);
      lightPool.blendMode = 'add';
      lightPool.scale.set(1.85, 1.2);
      lightPool.alpha = 0.24;
      this.lightLayer.addChild(lightPool);
    }

    return { type, x: px, z: pz, phase: rng() * Math.PI * 2, colliders, container, gfx, lightPool };
  }

  private renderSignatureProp(
    prop: BiomeSignatureProp,
    nowSec: number,
    vis: boolean,
    palette: PondPalette,
    lanternGlowMul: number,
  ): void {
    prop.container.visible = vis;
    if (prop.lightPool) prop.lightPool.visible = vis;
    if (!vis) return;

    const iso = worldToIso(prop.x, prop.z);
    prop.container.position.set(iso.x, iso.y);
    if (prop.type !== 'willow_canopy') {
      prop.container.zIndex = Math.round(prop.z);
    }
    const g = prop.gfx;
    g.clear();

    const rippleHex = rgbToHex(palette.ripple);
    const reedHex = rgbToHex(palette.reedStem);
    const mossHex = rgbToHex(palette.bankMoss);
    const lilyHex = rgbToHex(palette.lily);
    const lotusHex = rgbToHex(palette.lotus);
    const lotusInnerHex = rgbToHex(palette.lotusInner);
    const lanHex = rgbToHex(palette.lanternGlow);
    const sway = Math.sin(nowSec * 1.5 + prop.phase) * 2.8;

    if (prop.lightPool) {
      prop.lightPool.position.set(iso.x, iso.y - 8);
      prop.lightPool.tint = prop.type === 'mirror_torii' ? rgbToHex(palette.waveStroke) : lanHex;
      prop.lightPool.alpha = (0.2 + Math.sin(nowSec * 1.8 + prop.phase) * 0.04) * lanternGlowMul;
    }

    switch (prop.type) {
      case 'wind_chime_post': {
        g.ellipse(0, 2, 16, 7).stroke({ width: 0.9, color: rippleHex, alpha: 0.35 });
        for (const dx of [-7, 0, 7]) {
          g.moveTo(dx, 2)
            .quadraticCurveTo(dx + sway * 0.4, -15, dx + sway, -30)
            .stroke({ width: 1.7, color: reedHex, cap: 'round' });
          g.roundRect(dx + sway - 1.6, -24, 3.2, 8.5, 1)
            .fill(0xd6c39a)
            .stroke({ width: 0.95, color: INK });
        }
        break;
      }
      case 'shrine_plinth': {
        g.ellipse(0, 2, 24, 13).stroke({ width: 1.0, color: rippleHex, alpha: 0.35 });
        g.ellipse(0, 0, 19, 10)
          .fill({ color: 0x3b4752, alpha: 0.85 })
          .stroke({ width: 1.35, color: INK });
        g.ellipse(0, -4, 12, 6.5).fill(mossHex).stroke({ width: 1.2, color: INK });
        g.roundRect(-5, -13, 10, 9, 1.5).fill(0x525e68).stroke({ width: 1.2, color: INK });
        break;
      }
      case 'offering_rock': {
        g.ellipse(0, 2, 23, 12.5).stroke({ width: 1.0, color: rippleHex, alpha: 0.32 });
        g.ellipse(0, 0, 20, 10.5).fill(0x4b565e).stroke({ width: 1.45, color: INK });
        g.ellipse(-2, -4.5, 14, 7.2).fill(mossHex).stroke({ width: 1.15, color: INK });
        g.ellipse(3, -5, 5, 2.6).fill(0x3a434a).stroke({ width: 0.95, color: INK });
        break;
      }
      case 'willow_canopy': {
        const breeze = Math.sin(nowSec * 1.1 + prop.phase) * 5;
        for (let i = -4; i <= 4; i++) {
          const bx = i * 9;
          const by = -44 + Math.abs(i) * 2.2;
          g.moveTo(bx, by)
            .quadraticCurveTo(bx + breeze * 0.5, by + 20, bx + breeze + i * 1.2, by + 40)
            .stroke({ width: 1.5, color: mossHex, alpha: 0.72, cap: 'round' });
          g.ellipse(bx + breeze * 0.65, by + 22, 3.5, 1.8).fill({ color: lilyHex, alpha: 0.55 });
        }
        break;
      }
      case 'giant_lotus_altar': {
        g.ellipse(0, 2, 26, 15).fill(lilyHex).stroke({ width: 1.35, color: INK });
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + nowSec * 0.04;
          g.ellipse(Math.cos(a) * 10, -3 + Math.sin(a) * 5.2, 7.5, 4.0)
            .fill(lotusHex)
            .stroke({ width: 1.05, color: INK });
        }
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2 + 0.3;
          g.ellipse(Math.cos(a) * 5, -5.5 + Math.sin(a) * 2.8, 4.6, 2.6)
            .fill(lotusInnerHex)
            .stroke({ width: 0.95, color: INK });
        }
        g.circle(0, -6.5, 3.2).fill(0xf4d272).stroke({ width: 0.9, color: INK });
        break;
      }
      case 'bell_buoy': {
        const tilt = Math.sin(nowSec * 2.0 + prop.phase) * 2.4;
        g.ellipse(0, 2, 15, 7.5).stroke({ width: 1.0, color: rippleHex, alpha: 0.38 });
        g.ellipse(0, 0, 12, 6.2).fill(0x7c5338).stroke({ width: 1.35, color: INK });
        g.moveTo(-6, -1)
          .lineTo(tilt, -22)
          .lineTo(6, -1)
          .stroke({ width: 1.4, color: INK, join: 'round' });
        g.circle(tilt, -14, 3.2).fill(0xd8a852).stroke({ width: 1.05, color: INK });
        break;
      }
      case 'ruined_boardwalk': {
        g.ellipse(0, 2, 26, 13).stroke({ width: 0.95, color: rippleHex, alpha: 0.3 });
        for (let i = -2; i <= 2; i++) {
          const px = i * 9;
          const pz = (i % 2) * 3;
          g.roundRect(px - 2.2, pz - 14, 4.4, 15, 1)
            .fill(0x5c4738)
            .stroke({ width: 1.15, color: INK });
        }
        g.roundRect(-20, -6, 38, 5, 1.5).fill(0x6e5442).stroke({ width: 1.2, color: INK });
        break;
      }
      case 'sun_cairn': {
        g.ellipse(0, 2, 18, 9).stroke({ width: 0.95, color: rippleHex, alpha: 0.35 });
        g.ellipse(0, 0, 14, 7.2).fill(0x525d66).stroke({ width: 1.35, color: INK });
        g.ellipse(0, -5.5, 9.5, 4.6).fill(0x64707a).stroke({ width: 1.2, color: INK });
        g.ellipse(0, -10.5, 6.2, 3.2).fill(0x76838d).stroke({ width: 1.1, color: INK });
        g.ellipse(0, -14.5, 3.5, 2.0).fill(0x8896a0).stroke({ width: 1.0, color: INK });
        break;
      }
      case 'mirror_torii': {
        g.ellipse(0, 2, 24, 11).stroke({ width: 0.95, color: rippleHex, alpha: 0.38 });
        for (const px of [-24, 24]) {
          g.roundRect(px - 3.5, -34, 7, 36, 1.5)
            .fill(0x3a434c)
            .stroke({ width: 1.35, color: INK });
        }
        g.roundRect(-30, -28, 60, 4.5, 1.5).fill(0x4b555f).stroke({ width: 1.25, color: INK });
        g.moveTo(-34, -35)
          .quadraticCurveTo(0, -39, 34, -35)
          .lineTo(31, -31)
          .quadraticCurveTo(0, -34, -31, -31)
          .closePath()
          .fill(0x323b44)
          .stroke({ width: 1.35, color: INK });
        break;
      }
      case 'hollow_stump': {
        g.ellipse(0, 2, 22, 11).stroke({ width: 0.95, color: rippleHex, alpha: 0.32 });
        g.ellipse(0, 0, 18, 9.5).fill(0x5d4534).stroke({ width: 1.4, color: INK });
        g.roundRect(-12, -16, 24, 17, 4).fill(0x6c513d).stroke({ width: 1.35, color: INK });
        g.ellipse(0, -15.5, 11, 5.2).fill(0x463327).stroke({ width: 1.2, color: INK });
        g.ellipse(0, -15, 5.5, 2.6).fill({ color: lanHex, alpha: 0.72 });
        g.ellipse(-10, -4, 6, 3).fill(mossHex).stroke({ width: 0.95, color: INK });
        break;
      }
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
