import type RAPIER from '@dimforge/rapier2d-compat';
import alea from 'alea';
import { GlowFilter } from 'pixi-filters/glow';
import { Container, type Filter, Graphics, Sprite, type Texture } from 'pixi.js';
import {
  type BiomeId,
  type SignaturePropType,
  getBiomeShrineAct,
  getChunkSignaturePropWorldPos,
  hasFixedWeatherVane,
  hasPierSundial,
} from '../../content/biomes';
import { CHUNK_SIZE, ISO_SQUASH, worldToIso } from '../../content/palettes';
import type { DriftBottlePlacement } from '../../sim/missions/missionController';
import { clamp } from '../../sim/physics/rowingSim';
import {
  BOATHOUSE_LAYOUT,
  type ChunkTopology,
  SIGNATURE_PROP_PHYSICS,
} from '../../sim/world/chunkTopology';
import type { WorldSim } from '../../sim/world/worldSim';
import { DisposableBag } from '../disposable';
import { GraphicsContextRegistry } from '../graphicsContextRegistry';
import { type BottleVisualVariant, getBottleTexture } from '../textures';
import { traceSmoothClosedLoop } from './geometryHelpers';
import { drawProceduralBottle } from './proceduralArt';
import type {
  BiomeSignatureProp,
  Dragonfly,
  DriftBottleActor,
  DriftingLeaf,
  Island,
  LilyPad,
  MooringPier,
  PondChunk,
  PondFish,
  ReedCluster,
} from './worldTypes';

/** Recursively destroys all Pixi filters attached to a container subtree and clears `filters`. */
export function destroyFiltersRecursive(node: Container): void {
  const filters = node.filters;
  if (Array.isArray(filters)) {
    for (const f of filters) {
      if (typeof f?.destroy === 'function') {
        f.destroy();
      }
    }
    node.filters = null;
  } else if (filters) {
    const single = filters as unknown as Filter;
    if (typeof single.destroy === 'function') {
      single.destroy();
    }
    node.filters = null;
  }
  for (const child of node.children) {
    if (child instanceof Container) {
      destroyFiltersRecursive(child);
    }
  }
}

/**
 * Releases all Pixi display objects, filters, and Rapier bodies owned by a streamed chunk
 * through a `DisposableBag` so disposal completes in LIFO order even if a child destroy throws.
 */
export function unloadChunkView(
  ch: PondChunk,
  physicsWorld: RAPIER.World | null,
  disposeDriftBottle: (db: DriftBottleActor) => void,
): void {
  const bag = new DisposableBag();
  const bodies: RAPIER.RigidBody[] = [];

  bag.add({ destroy: () => ch.depthContainer.destroy({ children: true }) });
  for (const isl of ch.islands) {
    bag.add({ destroy: () => isl.container.destroy({ children: true }) });
    if (isl.body) bodies.push(isl.body);
  }
  for (const pad of ch.pads) {
    bag.add({ destroy: () => pad.container.destroy({ children: true }) });
  }
  for (const reed of ch.reeds) {
    bag.add({ destroy: () => reed.container.destroy({ children: true }) });
  }
  for (const f of ch.fish) {
    bag.add({ destroy: () => f.container.destroy({ children: true }) });
  }
  bag.add({
    destroy: () => {
      ch.lantern.container.destroy({ children: true });
      ch.lantern.lightPool.destroy();
    },
  });
  bag.add({ destroy: () => destroyFiltersRecursive(ch.lantern.container) });
  if (ch.lantern.body) bodies.push(ch.lantern.body);

  if (ch.signatureProp) {
    const prop = ch.signatureProp;
    bag.add({
      destroy: () => {
        prop.container.destroy({ children: true });
        prop.surfaceGfx?.destroy();
        prop.airContainer?.destroy({ children: true });
        if (prop.extraContainers) {
          for (const extra of prop.extraContainers) {
            extra.container.destroy({ children: true });
          }
        }
        prop.lightPool?.destroy();
      },
    });
    bag.add({ destroy: () => destroyFiltersRecursive(prop.container) });
    for (const col of prop.colliders) {
      if (col.body) bodies.push(col.body);
    }
  }

  if (ch.pier) {
    const pier = ch.pier;
    bag.add({
      destroy: () => {
        pier.container.destroy({ children: true });
        pier.isletContainer?.destroy({ children: true });
        pier.cabinContainer?.destroy({ children: true });
        pier.slipGfx.destroy();
        pier.lightPool.destroy();
      },
    });
    bag.add({ destroy: () => destroyFiltersRecursive(pier.container) });
    for (const col of pier.colliders) {
      if (col.body) bodies.push(col.body);
    }
  }

  if (ch.driftBottle) {
    const bottle = ch.driftBottle;
    bag.add({ destroy: () => disposeDriftBottle(bottle) });
  }

  try {
    bag.disposeAll();
  } finally {
    if (physicsWorld) {
      for (const body of bodies) {
        physicsWorld.removeRigidBody(body);
      }
    }
  }
}

export interface ChunkViewDeps {
  depthGroup: Container;
  entityLayer: Container;
  surfaceLayer: Container;
  airLayer: Container;
  lightLayer: Container;
  glowPoolTex: Texture;
  noise2D: (x: number, y: number) => number;
  sim: WorldSim;
  bottlePlanByChunk: ReadonlyMap<string, DriftBottlePlacement>;
  graphicsContextRegistry: GraphicsContextRegistry;
}

/**
 * Constructs streamed chunk display hierarchies (islands, pads, reeds, lanterns, fish,
 * birds, signature props, piers, and drift bottles) from a parsed chunk topology.
 */
export class ChunkView {
  constructor(private readonly deps: ChunkViewDeps) {}

  public createDriftBottleActor(
    id: string,
    bx: number,
    bz: number,
    phase: number,
    biomeId: BiomeId,
  ): DriftBottleActor {
    const container = new Container();
    const shadowGfx = new Graphics();
    const hoverRingGfx = new Graphics();
    const meniscusGfx = new Graphics();
    const rig = new Container();

    // 2. Lower submerged hull & 3. emergent glass body wrapped in horizontal waterline masks
    const lowerWrap = new Container();
    const upperWrap = new Container();
    const submergedSprite = new Sprite();
    const bottleSprite = new Sprite();
    for (const sprite of [submergedSprite, bottleSprite]) {
      sprite.anchor.set(0.5, 0.55);
    }
    submergedSprite.alpha = 0.55;
    lowerWrap.addChild(submergedSprite);
    upperWrap.addChild(bottleSprite);

    const registry = this.deps.graphicsContextRegistry;
    const upperMaskGfx = registry.instantiate('bottle:upper-mask', (ctx) => {
      ctx.rect(-30, -34, 60, 38.5).fill(0xffffff);
    });
    const lowerMaskGfx = registry.instantiate('bottle:lower-mask', (ctx) => {
      ctx.rect(-30, 4.5, 60, 30).fill(0xffffff);
    });
    upperWrap.mask = upperMaskGfx;
    lowerWrap.mask = lowerMaskGfx;

    // 5a. Soft caustic shoulder sparkle (replaces hard-edged geometric sheen)
    const glintWrap = new Container();
    const glintGfx = new Graphics();
    const glintMaskGfx = registry.instantiate('bottle:glint-mask', (ctx) => {
      ctx.ellipse(0, -7, 18, 12).fill(0xffffff);
    });
    glintWrap.addChild(glintGfx, glintMaskGfx);
    glintWrap.mask = glintMaskGfx;
    glintWrap.visible = false;

    // Procedural fallback if sprites have not loaded yet (shared per visual variant)
    const variant: BottleVisualVariant = biomeId === 'lantern_cove' ? 'amber-glass' : 'sea-glass';
    const fallbackGfx = registry.instantiate(`bottle:fallback:${variant}`, (ctx) => {
      drawProceduralBottle(ctx, variant);
    });

    rig.addChild(lowerWrap, upperWrap, glintWrap, fallbackGfx);
    // Waterline masks live in container-local coordinates so the water plane stays horizontal
    container.addChild(shadowGfx, hoverRingGfx, rig, meniscusGfx, upperMaskGfx, lowerMaskGfx);
    container.zIndex = Math.round(bz);
    this.deps.entityLayer.addChild(container);

    const glow = new Sprite(this.deps.glowPoolTex);
    glow.anchor.set(0.5);
    glow.blendMode = 'screen';
    glow.scale.set(0.62, 0.38);
    glow.alpha = 0.1;
    this.deps.lightLayer.addChild(glow);

    const actor: DriftBottleActor = {
      id,
      x: bx,
      z: bz,
      baseX: bx,
      baseZ: bz,
      phase,
      variant,
      driftOx: 0,
      driftOz: 0,
      vx: 0,
      vz: 0,
      angularVel: 0,
      extraTilt: 0,
      prevBobDeriv: 0,
      glintTimer: 1.6 + (phase % 1) * 2.8,
      glintPlay: -1,
      hovered: false,
      pickupState: 'floating',
      pickupProgress: 0,
      pickupStartX: bx,
      pickupStartZ: bz,
      pickupTargetX: bx,
      pickupTargetZ: bz,
      container,
      rig,
      shadowGfx,
      bottleSprite,
      submergedSprite,
      fallbackGfx,
      fallbackVariant: variant,
      upperMaskGfx,
      lowerMaskGfx,
      meniscusGfx,
      glintGfx,
      glintMaskGfx,
      hoverRingGfx,
      glow,
    };
    this.syncDriftBottleVisual(actor);
    return actor;
  }

  public syncDriftBottleVisual(db: DriftBottleActor): void {
    const tex = getBottleTexture(db.variant);
    const upperWrap = db.bottleSprite.parent;
    const lowerWrap = db.submergedSprite.parent;
    const hasTex = Boolean(tex);
    if (upperWrap) upperWrap.visible = hasTex;
    if (lowerWrap) lowerWrap.visible = hasTex;
    db.fallbackGfx.visible = !hasTex;
    if (tex) {
      if (db.bottleSprite.texture !== tex) {
        db.bottleSprite.texture = tex;
        db.submergedSprite.texture = tex;
        const sx = 44 / tex.width;
        const sy = 44 / tex.height;
        db.bottleSprite.scale.set(sx, sy);
        db.submergedSprite.scale.set(sx, sy);
      }
    }
    if (db.fallbackVariant !== db.variant) {
      // Templates are immutable and shared across chunks: switch to the registry entry for the
      // new variant instead of redrawing into the previously borrowed shared context.
      const variant = db.variant;
      db.fallbackGfx.context = this.deps.graphicsContextRegistry.getOrCreate(
        `bottle:fallback:${variant}`,
        (ctx) => {
          drawProceduralBottle(ctx, variant);
        },
      );
      db.fallbackVariant = variant;
    }
  }

  public disposeDriftBottleActor(db: DriftBottleActor): void {
    if (db.bottleSprite.parent) db.bottleSprite.parent.mask = null;
    if (db.submergedSprite.parent) db.submergedSprite.parent.mask = null;
    if (db.glintGfx.parent) db.glintGfx.parent.mask = null;
    if (db.glintMaskGfx.parent) db.glintMaskGfx.parent.mask = null;
    // These instances borrow shared contexts owned by GraphicsContextRegistry; detach and
    // release them with `{ context: false }` before the container tree is destroyed.
    for (const shared of [db.upperMaskGfx, db.lowerMaskGfx, db.glintMaskGfx, db.fallbackGfx]) {
      shared.removeFromParent();
      GraphicsContextRegistry.releaseInstance(shared);
    }
    db.container.destroy({ children: true });
    db.glow.destroy();
  }

  public generateChunk(
    topo: ChunkTopology,
    rapier: typeof RAPIER | null,
    physicsWorld: RAPIER.World | null,
  ): PondChunk {
    const {
      cx,
      cz,
      renderKey: key,
      canonicalCx,
      canonicalCz,
      canonKey,
      biome,
      isOrigin,
      lanternId: lanId,
      lanternPos: lanPos,
      pitchIdx,
      hasPier,
    } = topo;
    const rng = alea(`chunk:${canonKey}`);
    const ox = cx * CHUNK_SIZE;
    const oz = cz * CHUNK_SIZE;
    const canonOx = canonicalCx * CHUNK_SIZE;
    const canonOz = canonicalCz * CHUNK_SIZE;
    const weights = biome.entityWeights;

    // 1. Subtle 10-point organic quadratic-bezier depth clouds (cached as GPU texture)
    const depthContainer = new Container();
    const depthGfx = new Graphics();
    for (let i = 0; i < 4; i++) {
      const localX = 90 + rng() * (CHUNK_SIZE - 180);
      const localZ = 90 + rng() * (CHUNK_SIZE - 180);
      const px = ox + localX;
      const pz = oz + localZ;
      const rx = 82 + rng() * 88;
      const rz = 48 + rng() * 54;
      const iso = worldToIso(px, pz);
      const lighter = this.deps.noise2D((canonOx + localX) * 0.002, (canonOz + localZ) * 0.002) > 0;
      const pts: { x: number; y: number }[] = [];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        const wob = 0.78 + rng() * 0.4;
        pts.push({
          x: iso.x + Math.cos(a) * rx * wob,
          y: iso.y + Math.sin(a) * rz * ISO_SQUASH * wob,
        });
      }
      traceSmoothClosedLoop(depthGfx, pts);
      depthGfx.fill({
        color: lighter ? 0xffffff : 0x000000,
        alpha: lighter ? 0.032 : 0.11,
      });
    }
    depthContainer.addChild(depthGfx);
    depthContainer.cacheAsTexture(true);
    this.deps.depthGroup.addChild(depthContainer);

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
      this.deps.entityLayer.addChild(container);
      islands.push({ x, z, r, pts, rocks, tufts, collider, body, container, gfx });
    };

    if (cx === 0 && cz === 0) {
      makeIsland(340, -210, 58);
    }
    const sigPos = getChunkSignaturePropWorldPos(cx, cz);
    const islandCount = Math.max(1, Math.round(2 * weights.islands));
    for (let i = 0; i < islandCount; i++) {
      const x = ox + 150 + rng() * (CHUNK_SIZE - 300);
      const z = oz + 150 + rng() * (CHUNK_SIZE - 300);
      const r = 40 + rng() * 26;
      if (Math.hypot(x, z) < 240) continue;
      if (
        cx === 0 &&
        cz === 0 &&
        Math.hypot(x - BOATHOUSE_LAYOUT.isletX, z - BOATHOUSE_LAYOUT.isletZ) < 245
      ) {
        continue;
      }
      if (cx === 0 && cz === 0 && Math.hypot(x - 340, z + 210) < 180) continue;
      if (Math.hypot(x - sigPos.x, z - sigPos.z) < r + 100) continue;
      if (islands.some((isl) => Math.hypot(x - isl.x, z - isl.z) < isl.r + 125)) continue;
      makeIsland(x, z, r);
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
        if (
          cx === 0 &&
          cz === 0 &&
          (Math.hypot(px - BOATHOUSE_LAYOUT.isletX, pz - BOATHOUSE_LAYOUT.isletZ) < 145 ||
            Math.hypot(px - BOATHOUSE_LAYOUT.slipX, pz - BOATHOUSE_LAYOUT.slipZ) < 75)
        ) {
          continue;
        }

        const container = new Container();
        const gfx = new Graphics();
        container.addChild(gfx);
        container.zIndex = Math.round(pz);
        this.deps.entityLayer.addChild(container);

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
      if (
        cx === 0 &&
        cz === 0 &&
        (Math.hypot(rx - BOATHOUSE_LAYOUT.isletX, rz - BOATHOUSE_LAYOUT.isletZ) < 145 ||
          Math.hypot(rx - BOATHOUSE_LAYOUT.slipX, rz - BOATHOUSE_LAYOUT.slipZ) < 75)
      ) {
        continue;
      }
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
      this.deps.entityLayer.addChild(container);
      reeds.push({ x: rx, z: rz, bend: 0, bendVel: 0, stalks, rustleCooldown: 0, container, gfx });
    }

    // 5. Multi-tier stone tōrō lantern sanctuary with smooth continuous radial glow pool
    const lanX = lanPos.x;
    const lanZ = lanPos.z;
    const glow = new GlowFilter({ distance: 14, outerStrength: 0, color: 0xf2c27c });
    const lanContainer = new Container();
    const lanGfx = new Graphics();
    const lanBulbGfx = new Graphics();
    const lanFrameGfx = new Graphics();
    // Apply glow filter strictly to the lantern bulb — stone/metal frame stays crisp & unlit
    lanBulbGfx.filters = [glow];
    lanContainer.addChild(lanGfx);
    lanContainer.addChild(lanBulbGfx);
    lanContainer.addChild(lanFrameGfx);

    const hasWeatherVane = hasFixedWeatherVane(canonicalCx, canonicalCz);
    let weatherVaneGfx: Graphics | undefined;
    if (hasWeatherVane) {
      weatherVaneGfx = new Graphics();
      weatherVaneGfx.position.set(28, -4);
      weatherVaneGfx.visible = false;
      lanContainer.addChild(weatherVaneGfx);
    }

    lanContainer.zIndex = Math.round(lanZ + 8);
    this.deps.entityLayer.addChild(lanContainer);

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

    const lightPool = new Sprite(this.deps.glowPoolTex);
    lightPool.anchor.set(0.5);
    lightPool.blendMode = 'add';
    lightPool.scale.set(2.2, 1.45);
    lightPool.alpha = 0;
    this.deps.lightLayer.addChild(lightPool);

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
      this.deps.entityLayer.addChild(fc);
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
      sigPos,
      canonicalCx,
      canonicalCz,
    );
    if (
      signatureProp &&
      signatureProp.type === 'giant_lotus_altar' &&
      this.deps.sim.bloomedLotusIds.has(canonKey)
    ) {
      signatureProp.lotusAwakenedCount = 5;
    }

    // 10. Origin Boathouse & Old Pier at (0,0) or deterministic Outpost Mooring Pier
    const pier = isOrigin
      ? this.createOriginBoathouse(rapier, physicsWorld)
      : hasPier
        ? this.createOutpostPier(
            canonKey,
            biome.id,
            ox,
            oz,
            lanX,
            lanZ,
            islands,
            signatureProp,
            rng,
            rapier,
            physicsWorld,
            hasPierSundial(canonicalCx, canonicalCz),
          )
        : undefined;

    // 11. Drift-Bottle Story Relic (Finale Bottle #10 `bottle_02_bells` is gated behind finaleBottleUnlocked)
    let driftBottle: DriftBottleActor | undefined;
    const bottlePlan = this.deps.bottlePlanByChunk.get(canonKey);
    if (
      isOrigin &&
      this.deps.sim.finaleBottleUnlocked &&
      !this.deps.sim.collectedBottles.has('bottle_02_bells')
    ) {
      driftBottle = this.createDriftBottleActor(
        'bottle_02_bells',
        ox - 110,
        oz - 120,
        rng() * Math.PI * 2,
        biome.id,
      );
    } else if (
      bottlePlan &&
      bottlePlan.bottleId !== 'bottle_02_bells' &&
      !this.deps.sim.collectedBottles.has(bottlePlan.bottleId)
    ) {
      const bx = ox + (bottlePlan.x - canonicalCx * CHUNK_SIZE);
      const bz = oz + (bottlePlan.z - canonicalCz * CHUNK_SIZE);
      driftBottle = this.createDriftBottleActor(
        bottlePlan.bottleId,
        bx,
        bz,
        rng() * Math.PI * 2,
        biome.id,
      );
    }

    return {
      key,
      cx,
      cz,
      canonicalCx,
      canonicalCz,
      canonKey,
      biomeId: biome.id,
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
        lit: this.deps.sim.litSanctuaries.has(lanId),
        glowBoost: isOrigin ? 0.5 : 0,
        pitchIdx,
        shrineAct: getBiomeShrineAct(biome.id),
        stillnessT: 0,
        hasWeatherVane,
        body: lanBody,
        container: lanContainer,
        gfx: lanGfx,
        bulbGfx: lanBulbGfx,
        frameGfx: lanFrameGfx,
        glow,
        lightPool,
        weatherVaneGfx,
      },
      signatureProp,
      pier,
      driftBottle,
      fish,
      leaves,
      dragonflies,
    };
  }

  private createOriginBoathouse(
    rapier: typeof RAPIER | null,
    physicsWorld: RAPIER.World | null,
  ): MooringPier {
    const rng = alea('origin-boathouse-islet-v1');
    const r = 58;
    const isletPts: { x: number; y: number }[] = [];
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const wob = 0.86 + rng() * 0.24;
      isletPts.push({ x: Math.cos(a) * r * wob, y: Math.sin(a) * r * ISO_SQUASH * wob });
    }
    const isletRocks = [
      { dx: -24, dy: -6, rx: 7.5, ry: 4.4 },
      { dx: 18, dy: -9, rx: 6.0, ry: 3.6 },
    ];
    const isletTufts = Array.from({ length: 5 }, (_, i) => ({
      dx: -32 + i * 15 + (rng() - 0.5) * 4,
      dy: -10 + (rng() - 0.5) * 14,
      h: 12 + rng() * 9,
      phase: rng() * Math.PI * 2,
    }));

    const isletContainer = new Container();
    const isletGfx = new Graphics();
    isletContainer.addChild(isletGfx);
    isletContainer.zIndex = Math.round(BOATHOUSE_LAYOUT.isletZ - 24);
    this.deps.entityLayer.addChild(isletContainer);

    const cabinContainer = new Container();
    const cabinGfx = new Graphics();
    cabinContainer.addChild(cabinGfx);
    cabinContainer.zIndex = Math.round(BOATHOUSE_LAYOUT.cabinZ + 6);
    this.deps.entityLayer.addChild(cabinContainer);

    const container = new Container();
    const gfx = new Graphics();
    const bulbGfx = new Graphics();
    const glow = new GlowFilter({ distance: 12, outerStrength: 1.9, color: 0xf2c27c });
    bulbGfx.filters = [glow];
    container.addChild(gfx);
    container.addChild(bulbGfx);
    container.zIndex = Math.round(BOATHOUSE_LAYOUT.pierZ + 12);
    this.deps.entityLayer.addChild(container);

    const slipGfx = new Graphics();
    this.deps.surfaceLayer.addChild(slipGfx);

    const lightPool = new Sprite(this.deps.glowPoolTex);
    lightPool.anchor.set(0.5);
    lightPool.blendMode = 'add';
    lightPool.scale.set(2.4, 1.55);
    lightPool.alpha = 0.36;
    this.deps.lightLayer.addChild(lightPool);

    const colliders: { x: number; z: number; r: number; body?: RAPIER.RigidBody }[] = [];
    for (const c of BOATHOUSE_LAYOUT.colliders) {
      let body: RAPIER.RigidBody | undefined;
      if (rapier && physicsWorld) {
        body = physicsWorld.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(c.x, c.z));
        physicsWorld.createCollider(rapier.ColliderDesc.ball(c.r), body);
      }
      colliders.push({ x: c.x, z: c.z, r: c.r, body });
    }

    return {
      id: 'pier:boathouse',
      kind: 'boathouse',
      biomeId: 'lantern_cove',
      x: BOATHOUSE_LAYOUT.pierX,
      z: BOATHOUSE_LAYOUT.pierZ,
      slipX: BOATHOUSE_LAYOUT.slipX,
      slipZ: BOATHOUSE_LAYOUT.slipZ,
      slipRadius: BOATHOUSE_LAYOUT.slipRadius,
      restored: this.deps.sim.boathouseRestored,
      colliders,
      container,
      gfx,
      bulbGfx,
      glow,
      lightPool,
      slipGfx,
      isletContainer,
      isletGfx,
      isletPts,
      isletRocks,
      isletTufts,
      cabinContainer,
      cabinGfx,
    };
  }

  private createOutpostPier(
    key: string,
    biomeId: BiomeId,
    ox: number,
    oz: number,
    lanX: number,
    lanZ: number,
    islands: Island[],
    signatureProp: BiomeSignatureProp | undefined,
    rng: () => number,
    rapier: typeof RAPIER | null,
    physicsWorld: RAPIER.World | null,
    hasSundial = false,
  ): MooringPier | undefined {
    let px = ox + CHUNK_SIZE * 0.5;
    let pz = oz + CHUNK_SIZE * 0.5;
    let placed = false;

    for (let attempt = 0; attempt < 18; attempt++) {
      const candX = ox + 210 + rng() * (CHUNK_SIZE - 420);
      const candZ = oz + 210 + rng() * (CHUNK_SIZE - 420);
      if (Math.hypot(candX - lanX, candZ - lanZ) < 125) continue;
      if (signatureProp && Math.hypot(candX - signatureProp.x, candZ - signatureProp.z) < 120) {
        continue;
      }
      if (islands.some((isl) => Math.hypot(candX - isl.x, candZ - isl.z) < isl.r + 88)) continue;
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
    container.zIndex = Math.round(pz + 4);
    this.deps.entityLayer.addChild(container);

    const slipGfx = new Graphics();
    this.deps.surfaceLayer.addChild(slipGfx);

    const lightPool = new Sprite(this.deps.glowPoolTex);
    lightPool.anchor.set(0.5);
    lightPool.blendMode = 'add';
    lightPool.scale.set(1.75, 1.15);
    lightPool.alpha = 0.28;
    this.deps.lightLayer.addChild(lightPool);

    let body: RAPIER.RigidBody | undefined;
    const colR = 30;
    if (rapier && physicsWorld) {
      body = physicsWorld.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(px, pz));
      physicsWorld.createCollider(rapier.ColliderDesc.ball(colR), body);
    }

    let sundialGfx: Graphics | undefined;
    if (hasSundial) {
      sundialGfx = new Graphics();
      sundialGfx.position.set(-10, -2);
      container.addChild(sundialGfx);
    }

    return {
      id: `pier:${key}`,
      kind: 'outpost',
      biomeId,
      x: px,
      z: pz,
      slipX: px + 56,
      slipZ: pz + 40,
      slipRadius: 58,
      restored: false,
      hasSundial,
      colliders: [{ x: px, z: pz, r: colR, body }],
      container,
      gfx,
      bulbGfx,
      glow,
      lightPool,
      slipGfx,
      sundialGfx,
    };
  }

  private createSignatureProp(
    type: SignaturePropType,
    ox: number,
    oz: number,
    _isOrigin: boolean,
    _lanX: number,
    _lanZ: number,
    _islands: Island[],
    rng: () => number,
    rapier: typeof RAPIER | null,
    physicsWorld: RAPIER.World | null,
    sigPos?: { x: number; z: number },
    canonicalCx = 0,
    canonicalCz = 0,
  ): BiomeSignatureProp | undefined {
    const px = sigPos ? sigPos.x : ox + CHUNK_SIZE * 0.5;
    const pz = sigPos ? sigPos.z : oz + CHUNK_SIZE * 0.5;

    const container = new Container();
    const gfx = new Graphics();
    container.addChild(gfx);

    let surfaceGfx: Graphics | undefined;
    let airContainer: Container | undefined;
    let airGfx: Graphics | undefined;
    let extraContainers:
      | { container: Container; gfx: Graphics; x: number; z: number }[]
      | undefined;

    if (type === 'willow_canopy') {
      surfaceGfx = new Graphics();
      this.deps.surfaceLayer.addChild(surfaceGfx);
      this.deps.airLayer.addChild(container);
      const specWillow = SIGNATURE_PROP_PHYSICS.willow_canopy;
      const tx = px + (specWillow.trunkOffsetX ?? -56);
      const tz = pz + (specWillow.trunkOffsetZ ?? -18);
      const tc = new Container();
      const tg = new Graphics();
      tc.addChild(tg);
      tc.zIndex = Math.round(tz);
      this.deps.entityLayer.addChild(tc);
      extraContainers = [{ container: tc, gfx: tg, x: tx, z: tz }];
    } else if (type === 'giant_lotus_altar') {
      // Floating surface altar stays cleanly beneath boat hull
      surfaceGfx = new Graphics();
      this.deps.surfaceLayer.addChild(surfaceGfx);
      container.visible = false;
      this.deps.entityLayer.addChild(container);
    } else if (type === 'mirror_torii') {
      // Reflection pool on surfaceLayer, twin pillars z-sorted independently, lintel overhead on airLayer
      surfaceGfx = new Graphics();
      this.deps.surfaceLayer.addChild(surfaceGfx);
      container.visible = false;
      this.deps.entityLayer.addChild(container);

      const offset = SIGNATURE_PROP_PHYSICS.mirror_torii.pillarOffsetX ?? 62;
      extraContainers = [-offset, offset].map((dx) => {
        const pc = new Container();
        const pg = new Graphics();
        pc.addChild(pg);
        pc.zIndex = Math.round(pz);
        this.deps.entityLayer.addChild(pc);
        return { container: pc, gfx: pg, x: px + dx, z: pz };
      });

      airContainer = new Container();
      airGfx = new Graphics();
      airContainer.addChild(airGfx);
      this.deps.airLayer.addChild(airContainer);
    } else {
      if (type === 'shrine_plinth' || type === 'sun_cairn') {
        surfaceGfx = new Graphics();
        this.deps.surfaceLayer.addChild(surfaceGfx);
      }
      if (type === 'ruined_boardwalk') {
        airContainer = new Container();
        airGfx = new Graphics();
        airContainer.addChild(airGfx);
        this.deps.airLayer.addChild(airContainer);
      }
      container.zIndex = Math.round(pz);
      this.deps.entityLayer.addChild(container);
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

    const spec = SIGNATURE_PROP_PHYSICS[type];
    if (spec.solid) {
      if (spec.pillarOffsetX) {
        addCollider(px - spec.pillarOffsetX, pz, spec.colliderRadius);
        addCollider(px + spec.pillarOffsetX, pz, spec.colliderRadius);
      } else if (spec.trunkOffsetX !== undefined && spec.trunkOffsetZ !== undefined) {
        addCollider(px + spec.trunkOffsetX, pz + spec.trunkOffsetZ, spec.colliderRadius);
      } else {
        addCollider(px, pz, spec.colliderRadius);
      }
    }

    let lightPool: Sprite | undefined;
    if (
      type === 'giant_lotus_altar' ||
      type === 'hollow_stump' ||
      type === 'shrine_plinth' ||
      type === 'mirror_torii'
    ) {
      lightPool = new Sprite(this.deps.glowPoolTex);
      lightPool.anchor.set(0.5);
      lightPool.blendMode = 'add';
      lightPool.scale.set(1.9, 1.25);
      lightPool.alpha = 0.24;
      this.deps.lightLayer.addChild(lightPool);
    }

    return {
      type,
      x: px,
      z: pz,
      canonicalCx,
      canonicalCz,
      ox: 0,
      oz: 0,
      vx: 0,
      vz: 0,
      bend: 0,
      bendVel: 0,
      phase: rng() * Math.PI * 2,
      lotusAwakenedCount: type === 'giant_lotus_altar' ? 0 : undefined,
      heronPresent: type === 'ruined_boardwalk' ? true : undefined,
      heronState: type === 'ruined_boardwalk' ? 'idle' : undefined,
      heronStateTimer: type === 'ruined_boardwalk' ? 5.5 : undefined,
      heronWatchCallFired: type === 'ruined_boardwalk' ? false : undefined,
      heronFlushed: type === 'ruined_boardwalk' ? false : undefined,
      heronFlightT: type === 'ruined_boardwalk' ? 0 : undefined,
      heronFlightDir: type === 'ruined_boardwalk' ? 1 : undefined,
      heronReturnTimer: type === 'ruined_boardwalk' ? 0 : undefined,
      reedPostCooldowns: type === 'wind_chime_post' ? [0, 0, 0] : undefined,
      lastBuoyBeatIdx: type === 'bell_buoy' ? -1 : undefined,
      colliders,
      container,
      gfx,
      surfaceGfx,
      airContainer,
      airGfx,
      extraContainers,
      lightPool,
    };
  }
}
