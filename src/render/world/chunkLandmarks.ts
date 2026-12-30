import { type BiomeId, type SignaturePropType, getChunkPierWorldPos } from '@/content/biomes';
import { CHUNK_SIZE, ISO_SQUASH } from '@/content/palettes';
import type { ColliderHandle, StaticColliderRegistry } from '@/sim/physics/staticColliders';
import {
  BOATHOUSE_LAYOUT,
  FINALE_PLINTH_OFFSETS,
  RUINED_BOARDWALK_OFFSETS,
  SIGNATURE_PROP_PHYSICS,
} from '@/sim/world/chunkTopology';
import alea from 'alea';
import { GlowFilter } from 'pixi-filters/glow';
import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import {
  OUTPOST_PIER_DECK_HULL,
  addEllipticalCollider,
  buildHexHull,
  isoPtsToWorldHull,
} from './chunkPlacement';
import { MooringRopeView } from './mooringRopeView';
import type { BiomeSignatureProp, ColliderEntry, MooringPier } from './worldTypes';

/** Shared render layers and texture inputs required to build streamed chunk landmarks. */
interface ChunkLandmarkDeps {
  terrainLayer: Container;
  entityLayer: Container;
  surfaceLayer: Container;
  airLayer: Container;
  lightLayer: Container;
  glowPoolTex: Texture;
}

export function createOriginBoathouse(
  deps: ChunkLandmarkDeps,
  colliders: StaticColliderRegistry,
  boathouseRestored: boolean,
  ox = 0,
  oz = 0,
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
  isletContainer.zIndex = Math.round(BOATHOUSE_LAYOUT.isletZ + oz);
  deps.terrainLayer.addChild(isletContainer);

  const cabinContainer = new Container();
  const cabinGfx = new Graphics();
  cabinContainer.addChild(cabinGfx);
  cabinContainer.zIndex = Math.round(BOATHOUSE_LAYOUT.cabinZ + oz + 6);
  deps.entityLayer.addChild(cabinContainer);

  const container = new Container();
  const gfx = new Graphics();
  const bollardGfx = new Graphics();
  const mooringRope = new MooringRopeView();
  const bulbGfx = new Graphics();
  const glow = new GlowFilter({ distance: 12, outerStrength: 1.9, color: 0xf2c27c });
  bulbGfx.filters = [glow];
  container.addChild(gfx);
  container.addChild(mooringRope.backContainer);
  container.addChild(bollardGfx);
  container.addChild(bulbGfx);
  container.zIndex = Math.round(BOATHOUSE_LAYOUT.pierZ + oz + 12);
  deps.entityLayer.addChild(container);
  mooringRope.frontContainer.zIndex = container.zIndex + 1;
  deps.entityLayer.addChild(mooringRope.frontContainer);

  const slipGfx = new Graphics();
  deps.surfaceLayer.addChild(slipGfx);

  const lightPool = new Sprite(deps.glowPoolTex);
  lightPool.anchor.set(0.5);
  lightPool.blendMode = 'add';
  lightPool.scale.set(2.4, 1.55);
  lightPool.alpha = 0.36;
  deps.lightLayer.addChild(lightPool);

  const colliderEntries: ColliderEntry[] = [];
  for (const c of BOATHOUSE_LAYOUT.colliders) {
    const cx = c.x + ox;
    const cz = c.z + oz;
    const colliderHandle =
      c.kind === 'islet'
        ? colliders.addConvexHull(cx, cz, isoPtsToWorldHull(isletPts, 0.96), c.r)
        : addEllipticalCollider(colliders, cx, cz, c.rx, c.rz);
    colliderEntries.push({
      x: cx,
      z: cz,
      r: c.r,
      rx: c.rx,
      rz: c.rz,
      colliderHandle,
    });
  }

  return {
    id: 'pier:boathouse',
    kind: 'boathouse',
    biomeId: 'lantern_cove',
    x: BOATHOUSE_LAYOUT.pierX + ox,
    z: BOATHOUSE_LAYOUT.pierZ + oz,
    slipX: BOATHOUSE_LAYOUT.slipX + ox,
    slipZ: BOATHOUSE_LAYOUT.slipZ + oz,
    slipRadius: BOATHOUSE_LAYOUT.slipRadius,
    restored: boathouseRestored,
    colliders: colliderEntries,
    container,
    gfx,
    bollardGfx,
    mooringRope,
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

export function createOutpostPier(
  deps: ChunkLandmarkDeps,
  key: string,
  biomeId: BiomeId,
  cx: number,
  cz: number,
  lanX: number,
  lanZ: number,
  signatureProp: BiomeSignatureProp | undefined,
  colliders: StaticColliderRegistry,
  hasSundial = false,
): MooringPier | undefined {
  const pierPos = getChunkPierWorldPos(cx, cz);
  const px = pierPos.x;
  const pz = pierPos.z;
  const slipX = px + 56;
  const slipZ = pz + 40;

  if (Math.hypot(px - lanX, pz - lanZ) < 125) return undefined;
  if (signatureProp && Math.hypot(px - signatureProp.x, pz - signatureProp.z) < 120)
    return undefined;
  if (Math.hypot(slipX - lanX, slipZ - lanZ) < 86) return undefined;
  if (signatureProp && Math.hypot(slipX - signatureProp.x, slipZ - signatureProp.z) < 58 + 24) {
    return undefined;
  }

  const container = new Container();
  const gfx = new Graphics();
  const bollardGfx = new Graphics();
  const mooringRope = new MooringRopeView();
  const bulbGfx = new Graphics();
  const glow = new GlowFilter({ distance: 10, outerStrength: 1.6, color: 0xf2c27c });
  bulbGfx.filters = [glow];
  container.addChild(gfx);
  container.addChild(mooringRope.backContainer);
  container.addChild(bollardGfx);
  container.addChild(bulbGfx);
  container.zIndex = Math.round(pz + 4);
  deps.entityLayer.addChild(container);
  mooringRope.frontContainer.zIndex = container.zIndex + 1;
  deps.entityLayer.addChild(mooringRope.frontContainer);

  const slipGfx = new Graphics();
  deps.surfaceLayer.addChild(slipGfx);

  const lightPool = new Sprite(deps.glowPoolTex);
  lightPool.anchor.set(0.5);
  lightPool.blendMode = 'add';
  lightPool.scale.set(1.75, 1.15);
  lightPool.alpha = 0.28;
  deps.lightLayer.addChild(lightPool);

  const colR = 22;
  const colRx = 29;
  const colRz = 16;
  const colliderHandle = colliders.addConvexHull(px, pz, OUTPOST_PIER_DECK_HULL, colR);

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
    colliders: [
      {
        x: px,
        z: pz,
        r: colR,
        rx: colRx,
        rz: colRz,
        colliderHandle,
      },
    ],
    container,
    gfx,
    bollardGfx,
    mooringRope,
    bulbGfx,
    glow,
    lightPool,
    slipGfx,
    sundialGfx,
  };
}

export function createSignatureProp(
  deps: ChunkLandmarkDeps,
  type: SignaturePropType,
  ox: number,
  oz: number,
  rng: () => number,
  colliders: StaticColliderRegistry,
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
  let extraContainers: { container: Container; gfx: Graphics; x: number; z: number }[] | undefined;

  if (type === 'willow_canopy') {
    surfaceGfx = new Graphics();
    deps.surfaceLayer.addChild(surfaceGfx);
    deps.airLayer.addChild(container);
    const specWillow = SIGNATURE_PROP_PHYSICS.willow_canopy;
    const tx = px + (specWillow.trunkOffsetX ?? -56);
    const tz = pz + (specWillow.trunkOffsetZ ?? -18);
    const tc = new Container();
    const tg = new Graphics();
    tc.addChild(tg);
    tc.zIndex = Math.round(tz);
    deps.entityLayer.addChild(tc);
    extraContainers = [{ container: tc, gfx: tg, x: tx, z: tz }];
  } else if (type === 'giant_lotus_altar') {
    // Floating surface altar stays cleanly beneath boat hull
    surfaceGfx = new Graphics();
    deps.surfaceLayer.addChild(surfaceGfx);
    container.visible = false;
    deps.entityLayer.addChild(container);
  } else if (type === 'mirror_torii') {
    // Reflection pool on surfaceLayer, twin pillars z-sorted independently, lintel overhead on airLayer
    surfaceGfx = new Graphics();
    deps.surfaceLayer.addChild(surfaceGfx);
    container.visible = false;
    deps.entityLayer.addChild(container);

    const offset = SIGNATURE_PROP_PHYSICS.mirror_torii.pillarOffsetX ?? 62;
    extraContainers = [-offset, offset].map((dx) => {
      const pc = new Container();
      const pg = new Graphics();
      pc.addChild(pg);
      pc.zIndex = Math.round(pz);
      deps.entityLayer.addChild(pc);
      return { container: pc, gfx: pg, x: px + dx, z: pz };
    });

    airContainer = new Container();
    airGfx = new Graphics();
    airContainer.addChild(airGfx);
    deps.airLayer.addChild(airContainer);
  } else {
    if (type === 'shrine_plinth' || type === 'sun_cairn') {
      surfaceGfx = new Graphics();
      deps.surfaceLayer.addChild(surfaceGfx);
    }
    if (type === 'ruined_boardwalk') {
      airContainer = new Container();
      airGfx = new Graphics();
      airContainer.addChild(airGfx);
      deps.airLayer.addChild(airContainer);
    }
    container.zIndex = Math.round(pz);
    deps.entityLayer.addChild(container);
  }

  const colliderEntries: ColliderEntry[] = [];
  const spec = SIGNATURE_PROP_PHYSICS[type];
  const addPropCollider = (cx: number, cz: number): void => {
    const rx = spec.colliderRx ?? spec.colliderRadius;
    const rz = spec.colliderRz ?? spec.colliderRadius;
    let colliderHandle: ColliderHandle;
    if (spec.shape === 'hex') {
      colliderHandle = colliders.addConvexHull(
        cx,
        cz,
        buildHexHull(spec.colliderRadius),
        spec.colliderRadius,
      );
    } else if (spec.shape === 'roundCuboid') {
      colliderHandle = addEllipticalCollider(colliders, cx, cz, rx, rz);
    } else {
      colliderHandle = colliders.addBall(cx, cz, spec.colliderRadius);
    }
    colliderEntries.push({
      x: cx,
      z: cz,
      r: spec.colliderRadius,
      rx,
      rz,
      colliderHandle,
    });
  };

  if (spec.solid) {
    if (type === 'ruined_boardwalk') {
      for (const [dx, dz] of RUINED_BOARDWALK_OFFSETS) {
        addPropCollider(px + dx, pz + dz);
      }
    } else if (type === 'shrine_plinth' && canonicalCx === 0 && canonicalCz === 0) {
      for (const [dx, dz] of FINALE_PLINTH_OFFSETS) {
        addPropCollider(px + dx, pz + dz);
      }
    } else if (spec.pillarOffsetX) {
      addPropCollider(px - spec.pillarOffsetX, pz);
      addPropCollider(px + spec.pillarOffsetX, pz);
    } else if (spec.trunkOffsetX !== undefined && spec.trunkOffsetZ !== undefined) {
      addPropCollider(px + spec.trunkOffsetX, pz + spec.trunkOffsetZ);
    } else {
      addPropCollider(px, pz);
    }
  }

  let lightPool: Sprite | undefined;
  if (
    type === 'giant_lotus_altar' ||
    type === 'hollow_stump' ||
    type === 'shrine_plinth' ||
    type === 'mirror_torii'
  ) {
    lightPool = new Sprite(deps.glowPoolTex);
    lightPool.anchor.set(0.5);
    lightPool.blendMode = 'add';
    lightPool.scale.set(1.9, 1.25);
    lightPool.alpha = 0.24;
    deps.lightLayer.addChild(lightPool);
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
    colliders: colliderEntries,
    container,
    gfx,
    surfaceGfx,
    airContainer,
    airGfx,
    extraContainers,
    lightPool,
  };
}
