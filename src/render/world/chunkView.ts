import {
  type BiomeId,
  getBiomeShrineAct,
  getChunkSignaturePropWorldPos,
  hasFixedWeatherVane,
  hasPierSundial,
} from '@/content/biomes';
import { CHUNK_SIZE, ISO_SQUASH, worldToIso } from '@/content/palettes';
import { clamp } from '@/core/math';
import { GraphicsContextRegistry } from '@/render/graphicsContextRegistry';
import { type BottleVisualVariant, getBottleTexture } from '@/render/textures';
import type { DriftBottlePlacement } from '@/sim/missions/missionController';
import type { ColliderHandle, StaticColliderRegistry } from '@/sim/physics/staticColliders';
import { BOATHOUSE_LAYOUT, type ChunkTopology } from '@/sim/world/chunkTopology';
import {
  type SpatialFootprint,
  computeIslandExtents,
  computeNeighborLandmarkFootprints,
  evaluateShrineIslandRelation,
  isPointClearOfFootprints,
  nudgePointToOpenWater,
  shouldMountShrineOnIsland,
} from '@/sim/world/spatialRules';
import type { WorldSim } from '@/sim/world/worldSim';
import alea from 'alea';
import { GlowFilter } from 'pixi-filters/glow';
import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import { createOriginBoathouse, createOutpostPier, createSignatureProp } from './chunkLandmarks';
import { addEllipticalCollider, isoPtsToWorldHull } from './chunkPlacement';
import { traceSmoothClosedLoop } from './geometryHelpers';
import { drawProceduralBottle } from './proceduralArt';
import type {
  Dragonfly,
  DriftBottleActor,
  DriftingLeaf,
  Island,
  LilyPad,
  PondChunk,
  PondFish,
  ReedCluster,
} from './worldTypes';

interface ChunkViewDeps {
  depthGroup: Container;
  terrainLayer: Container;
  entityLayer: Container;
  surfaceLayer: Container;
  padLayer: Container;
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

  public generateChunk(topo: ChunkTopology, colliders: StaticColliderRegistry): PondChunk {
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

    // 2. Deterministic spatial reservation pass: fixed landmarks first, then terrain, then flora/fauna
    const footprints: SpatialFootprint[] = computeNeighborLandmarkFootprints(cx, cz);
    const lanX = lanPos.x;
    const lanZ = lanPos.z;
    const lanR = 11;
    const lanRx = 12;
    const lanRz = 9.5;
    const sigPos = getChunkSignaturePropWorldPos(cx, cz);

    // 2a. Reserve Origin Boathouse & Old Pier at the wrapped origin chunk offset
    if (isOrigin) {
      for (const col of BOATHOUSE_LAYOUT.colliders) {
        footprints.push({
          x: col.x + ox,
          z: col.z + oz,
          rx: col.rx ?? col.r,
          rz: col.rz ?? col.r,
          kind: 'pier',
          solid: true,
        });
      }
      footprints.push({
        x: BOATHOUSE_LAYOUT.slipX + ox,
        z: BOATHOUSE_LAYOUT.slipZ + oz,
        rx: BOATHOUSE_LAYOUT.slipRadius,
        rz: BOATHOUSE_LAYOUT.slipRadius,
        kind: 'slip',
        solid: false,
      });
    }

    // 2b. Biome signature landmark prop (reserved before islands, pads, reeds, and fish)
    const signatureProp = createSignatureProp(
      this.deps,
      biome.signatureProp,
      ox,
      oz,
      rng,
      colliders,
      sigPos,
      canonicalCx,
      canonicalCz,
    );
    if (signatureProp) {
      if (
        signatureProp.type === 'giant_lotus_altar' &&
        this.deps.sim.bloomedLotusIds.has(canonKey)
      ) {
        signatureProp.lotusAwakenedCount = 5;
      }
      for (const col of signatureProp.colliders) {
        footprints.push({
          x: col.x,
          z: col.z,
          rx: col.rx ?? col.r,
          rz: col.rz ?? col.r,
          kind: 'solid_prop',
          solid: true,
        });
      }
      if (signatureProp.type === 'giant_lotus_altar') {
        footprints.push({
          x: signatureProp.x,
          z: signatureProp.z,
          rx: 58,
          rz: 58,
          kind: 'soft_prop',
          solid: false,
        });
      } else if (signatureProp.colliders.length === 0) {
        footprints.push({
          x: signatureProp.x,
          z: signatureProp.z,
          rx: 30,
          rz: 30,
          kind: 'soft_prop',
          solid: false,
        });
      }
    }

    // 2c. Origin Boathouse or Outpost Mooring Pier (reserved before random islands & flora)
    const pier = isOrigin
      ? createOriginBoathouse(this.deps, colliders, this.deps.sim.boathouseRestored, ox, oz)
      : hasPier
        ? createOutpostPier(
            this.deps,
            canonKey,
            biome.id,
            cx,
            cz,
            lanX,
            lanZ,
            signatureProp,
            colliders,
            hasPierSundial(canonicalCx, canonicalCz),
          )
        : undefined;
    if (pier && pier.kind === 'outpost') {
      for (const col of pier.colliders) {
        footprints.push({
          x: col.x,
          z: col.z,
          rx: col.rx ?? col.r,
          rz: col.rz ?? col.r,
          kind: 'pier',
          solid: true,
        });
      }
      footprints.push({
        x: pier.slipX,
        z: pier.slipZ,
        rx: pier.slipRadius,
        rz: pier.slipRadius,
        kind: 'slip',
        solid: false,
      });
    }

    // 3. Organic mossy islands on `terrainLayer` (above fish & lotus pads, strictly below shrines)
    const islands: Island[] = [];
    const makeIsland = (x: number, z: number, r: number, excludeCenterR = 0): void => {
      const extents = computeIslandExtents(biome.id, r);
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
      const rocks: { dx: number; dy: number; rx: number; ry: number }[] = [];
      const rockCount = 2 + Math.floor(rng() * 2);
      for (let i = 0; i < rockCount; i++) {
        const dx = (rng() - 0.5) * r * 0.85;
        const dy = (rng() - 0.5) * r * ISO_SQUASH * 0.65;
        if (excludeCenterR > 0 && Math.hypot(dx, dy / ISO_SQUASH) < excludeCenterR) continue;
        rocks.push({ dx, dy, rx: 5 + rng() * 6, ry: 3.2 + rng() * 4 });
      }
      const tufts: { dx: number; dy: number; h: number; phase: number }[] = [];
      const tuftCount = 3 + Math.floor(rng() * 3);
      for (let i = 0; i < tuftCount; i++) {
        const dx = (rng() - 0.5) * r * 0.98;
        const dy = (rng() - 0.5) * r * ISO_SQUASH * 0.7;
        if (excludeCenterR > 0 && Math.hypot(dx, dy / ISO_SQUASH) < excludeCenterR) continue;
        tufts.push({ dx, dy, h: 11 + rng() * 12, phase: rng() * Math.PI * 2 });
      }

      const colliderHandle = colliders.addConvexHull(x, z, isoPtsToWorldHull(pts, 0.96), r * 0.9);

      const container = new Container();
      const gfx = new Graphics();
      container.addChild(gfx);
      container.zIndex = Math.round(z);
      this.deps.terrainLayer.addChild(container);
      islands.push({
        x,
        z,
        r,
        rx: extents.rx,
        rz: extents.rz,
        steerRx: r * xStretch,
        steerRz: r * zStretch,
        maxVisualR: extents.maxVisualR,
        pts,
        rocks,
        tufts,
        colliderHandle,
        container,
        gfx,
      });
      footprints.push({
        x,
        z,
        rx: extents.rx,
        rz: extents.rz,
        kind: 'island',
        solid: true,
      });
    };

    // 3a. Shrine mounting decision: either centered on a safe interior island plateau OR water-anchored
    let mountedOnIsland = false;
    if (shouldMountShrineOnIsland(canonicalCx, canonicalCz, biome.id)) {
      const mountR = isOrigin
        ? 58
        : biome.id === 'whispering_reeds'
          ? 62 + rng() * 6
          : 54 + rng() * 8;
      const mountExtents = computeIslandExtents(biome.id, mountR);
      const canMount =
        isOrigin ||
        (Math.hypot(lanX, lanZ) >= 240 &&
          isPointClearOfFootprints(lanX, lanZ, mountExtents.maxVisualR + 36, footprints));
      if (canMount) {
        makeIsland(lanX, lanZ, mountR, 26);
        mountedOnIsland = true;
      }
    }
    if (!mountedOnIsland) {
      footprints.push({ x: lanX, z: lanZ, rx: lanRx, rz: lanRz, kind: 'shrine', solid: true });
    }

    // 3b. Additional biome-weighted scenic islands — strictly clear of shrines, piers, props & seams
    const islandCount = Math.max(1, Math.round(2 * weights.islands));
    for (let i = 0; i < islandCount; i++) {
      const x = ox + 150 + rng() * (CHUNK_SIZE - 300);
      const z = oz + 150 + rng() * (CHUNK_SIZE - 300);
      const r = 40 + rng() * 26;
      const candExtents = computeIslandExtents(biome.id, r);
      if (Math.hypot(x, z) < 240 || (isOrigin && Math.hypot(x - ox, z - oz) < 240)) continue;
      if (
        isOrigin &&
        Math.hypot(x - (BOATHOUSE_LAYOUT.isletX + ox), z - (BOATHOUSE_LAYOUT.isletZ + oz)) < 245
      ) {
        continue;
      }
      if (isOrigin && Math.hypot(x - (ox + 340), z - (oz - 210)) < 180) continue;
      // Never allow an island edge or body to collide with the chunk's Stone Lantern Shrine
      if (
        evaluateShrineIslandRelation(lanX, lanZ, lanR, {
          x,
          z,
          r,
          rx: candExtents.rx,
          rz: candExtents.rz,
          safePlateauRx: candExtents.safePlateauRx,
          safePlateauRz: candExtents.safePlateauRz,
        }) !== 'clear'
      ) {
        continue;
      }
      if (Math.hypot(x - sigPos.x, z - sigPos.z) < candExtents.maxVisualR + 100) continue;
      if (
        !isPointClearOfFootprints(
          x,
          z,
          candExtents.maxVisualR + 48,
          footprints,
          (fp) => fp.kind !== 'island',
        )
      ) {
        continue;
      }
      if (
        islands.some(
          (isl) => Math.hypot(x - isl.x, z - isl.z) < isl.maxVisualR + candExtents.maxVisualR + 55,
        )
      ) {
        continue;
      }
      makeIsland(x, z, r);
    }

    // 4. Multi-tier stone tōrō lantern sanctuary (`entityLayer` — always renders above `terrainLayer`)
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

    const lanColliderHandle: ColliderHandle | undefined = mountedOnIsland
      ? undefined
      : addEllipticalCollider(colliders, lanX, lanZ, lanRx, lanRz);

    const lightPool = new Sprite(this.deps.glowPoolTex);
    lightPool.anchor.set(0.5);
    lightPool.blendMode = 'add';
    lightPool.scale.set(2.2, 1.45);
    lightPool.alpha = 0;
    this.deps.lightLayer.addChild(lightPool);

    // 5. Biome-weighted notched lily pad & lotus clusters (`surfaceLayer`: above fish, below terrain/boat)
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
        const padR = 14 + rng() * 8;
        if (!isPointClearOfFootprints(px, pz, padR + 18, footprints)) continue;
        if (
          isOrigin &&
          (Math.hypot(px - (BOATHOUSE_LAYOUT.isletX + ox), pz - (BOATHOUSE_LAYOUT.isletZ + oz)) <
            145 ||
            Math.hypot(px - (BOATHOUSE_LAYOUT.slipX + ox), pz - (BOATHOUSE_LAYOUT.slipZ + oz)) < 75)
        ) {
          continue;
        }

        const wantsLotus = rng() < weights.lotusChance;
        const hasLotus =
          wantsLotus &&
          !pads.some((other) => other.hasLotus && Math.hypot(px - other.x, pz - other.z) < 18);

        const container = new Container();
        const gfx = new Graphics();
        container.addChild(gfx);
        container.zIndex = Math.round(pz);
        this.deps.padLayer.addChild(container);

        const hasFrog = i === 1 && rng() < frogChance;
        pads.push({
          x: px,
          z: pz,
          ox: 0,
          oz: 0,
          vx: 0,
          vz: 0,
          r: padR,
          notchAngle: rng() * Math.PI * 2,
          hasLotus,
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

    // 6. Biome-weighted swaying cattail reed clusters (`entityLayer`, clear of all solids & slips)
    const reeds: ReedCluster[] = [];
    const reedCount = Math.round(5 * weights.reeds);
    for (let r = 0; r < reedCount; r++) {
      const rx = ox + 85 + rng() * (CHUNK_SIZE - 170);
      const rz = oz + 85 + rng() * (CHUNK_SIZE - 170);
      if (
        isOrigin &&
        (Math.hypot(rx - (BOATHOUSE_LAYOUT.isletX + ox), rz - (BOATHOUSE_LAYOUT.isletZ + oz)) <
          145 ||
          Math.hypot(rx - (BOATHOUSE_LAYOUT.slipX + ox), rz - (BOATHOUSE_LAYOUT.slipZ + oz)) < 75)
      ) {
        continue;
      }
      if (!isPointClearOfFootprints(rx, rz, 20, footprints)) continue;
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

    // 7. Biome-weighted silhouetted pond fish (strictly spawned in open water outside solids)
    const fishCount = Math.max(2, Math.round(6 * weights.fish));
    const isSolidFootprint = (fp: SpatialFootprint): boolean => fp.solid;
    const fish: PondFish[] = Array.from({ length: fishCount }, () => {
      let fx = ox + 100 + rng() * (CHUNK_SIZE - 200);
      let fz = oz + 100 + rng() * (CHUNK_SIZE - 200);
      for (let attempt = 0; attempt < 12; attempt++) {
        if (isPointClearOfFootprints(fx, fz, 22, footprints, isSolidFootprint)) break;
        fx = ox + 100 + rng() * (CHUNK_SIZE - 200);
        fz = oz + 100 + rng() * (CHUNK_SIZE - 200);
      }
      const openWater = nudgePointToOpenWater(fx, fz, 22, footprints);
      fx = openWater.x;
      fz = openWater.z;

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

    // 8. Biome-weighted drifting leaves (nudged clear of solid terrain at spawn)
    const leafCount = Math.max(2, Math.round(4 * weights.leaves));
    const leaves: DriftingLeaf[] = Array.from({ length: leafCount }, () => {
      const rawX = ox + rng() * CHUNK_SIZE;
      const rawZ = oz + rng() * CHUNK_SIZE;
      const open = nudgePointToOpenWater(rawX, rawZ, 10, footprints);
      return {
        x: open.x,
        z: open.z,
        vx: 2.8 + rng() * 3.5,
        vz: (rng() - 0.5) * 2.5,
        rot: rng() * Math.PI * 2,
        rotSpeed: (rng() - 0.5) * 0.5,
        size: 2.8 + rng() * 1.8,
      };
    });

    // 9. Chunk-resident calm dragonflies (never perched on a pad occupied by a frog!)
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

    // 10. Drift-Bottle Story Relic (validated to open water outside all solid footprints)
    let driftBottle: DriftBottleActor | undefined;
    const bottlePlan = this.deps.bottlePlanByChunk.get(canonKey);
    if (
      isOrigin &&
      this.deps.sim.finaleBottleUnlocked &&
      !this.deps.sim.collectedBottles.has('bottle_02_bells')
    ) {
      const open = nudgePointToOpenWater(ox - 110, oz - 120, 18, footprints);
      driftBottle = this.createDriftBottleActor(
        'bottle_02_bells',
        open.x,
        open.z,
        rng() * Math.PI * 2,
        biome.id,
      );
    } else if (
      bottlePlan &&
      bottlePlan.bottleId !== 'bottle_02_bells' &&
      !this.deps.sim.collectedBottles.has(bottlePlan.bottleId)
    ) {
      const rawBx = ox + (bottlePlan.x - canonicalCx * CHUNK_SIZE);
      const rawBz = oz + (bottlePlan.z - canonicalCz * CHUNK_SIZE);
      const open = nudgePointToOpenWater(rawBx, rawBz, 18, footprints);
      driftBottle = this.createDriftBottleActor(
        bottlePlan.bottleId,
        open.x,
        open.z,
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
        rx: lanRx,
        rz: lanRz,
        lit: this.deps.sim.litSanctuaries.has(lanId),
        glowBoost: isOrigin ? 0.5 : 0,
        pitchIdx,
        shrineAct: getBiomeShrineAct(biome.id),
        stillnessT: 0,
        hasWeatherVane,
        mountedOnIsland,
        colliderHandle: lanColliderHandle,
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
}
