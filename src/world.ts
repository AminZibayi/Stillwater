import type RAPIER from '@dimforge/rapier2d-compat';
import alea from 'alea';
import { GlowFilter } from 'pixi-filters';
import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { createNoise2D } from 'simplex-noise';
import {
  type BiomeDefinition,
  type BiomeId,
  type ShrineActType,
  type SignaturePropType,
  getBiomeAt,
  getBiomeAtWorld,
  getBiomeCurrentAt,
  getBiomeShrineAct,
  getChunkLanternWorldPos,
  getChunkSignaturePropWorldPos,
  getWaterAwakeningThreshold,
  getWaterChunks,
  hasFixedWeatherVane,
  hasOutpostPier,
  hasPierSundial,
  toroidalDeltaX,
  toroidalDeltaZ,
  toroidalDistance,
  wrapChunkX,
  wrapChunkZ,
} from './biomes';
import {
  type DriftBottlePlacement,
  type NearbySanctuaryInfo,
  type NearbySignaturePropInfo,
  getDriftBottleSpawnPlan,
} from './missions';
import { type IslandObstacle, clamp, lerp } from './rowing';
import { type BottleVisualVariant, createRadialGlowTexture, getBottleTexture } from './textures';
import {
  CHUNK_SIZE,
  ISO_SQUASH,
  type PondPalette,
  type RGB,
  type TimeOfDay,
  type WeatherMode,
  lerpRgb,
  rgbToHex,
  worldToIso,
} from './theme';
import type { WakeSample } from './vfx';

const INK = 0x10161b;

function mixColor(baseHex: number, tintRgb: RGB, t: number): number {
  const r = (baseHex >> 16) & 255;
  const g = (baseHex >> 8) & 255;
  const b = baseHex & 255;
  return rgbToHex(lerpRgb([r, g, b], tintRgb, t));
}

export interface ChunkTopology {
  renderKey: string;
  cx: number;
  cz: number;
  canonicalCx: number;
  canonicalCz: number;
  canonKey: string;
  biome: BiomeDefinition;
  isOrigin: boolean;
  lanternId: string;
  lanternPos: { x: number; z: number };
  pitchIdx: number;
  hasPier: boolean;
}

/** Resolves render-space chunk coords onto the periodic 12x6 closed-loop torus. */
export function resolveChunkTopology(cx: number, cz: number): ChunkTopology {
  const canonicalCx = wrapChunkX(cx);
  const canonicalCz = wrapChunkZ(cz);
  const canonKey = `${canonicalCx},${canonicalCz}`;
  const biome = getBiomeAt(canonicalCx, canonicalCz);
  const isOrigin = canonicalCx === 0 && canonicalCz === 0;
  return {
    renderKey: `${cx},${cz}`,
    cx,
    cz,
    canonicalCx,
    canonicalCz,
    canonKey,
    biome,
    isOrigin,
    lanternId: `lan:${canonKey}`,
    lanternPos: getChunkLanternWorldPos(cx, cz),
    pitchIdx: Math.abs(canonicalCx * 3 + canonicalCz * 5) % 9,
    hasPier: !isOrigin && hasOutpostPier(canonicalCx, canonicalCz),
  };
}

export interface ChunkRange {
  minCx: number;
  maxCx: number;
  minCz: number;
  maxCz: number;
}

export interface ChunkStreamWindow {
  load: ChunkRange;
  keep: ChunkRange;
}

export interface ChunkStreamView {
  camX: number;
  camZ: number;
  viewW: number;
  viewH: number;
  zoom: number;
}

const CHUNK_STREAM_VIEW_MARGIN = 180;
const CHUNK_STREAM_KEEP_MARGIN = 420;
const CHUNK_STREAM_MIN_ZOOM = 0.25;

/**
 * Converts the zoomed camera viewport into render-space chunk bounds.
 * `load` includes preload overscan; `keep` adds extra hysteresis before unloading.
 */
export function computeChunkStreamWindow(
  camX: number,
  camZ: number,
  viewW: number,
  viewH: number,
  zoom: number,
): ChunkStreamWindow {
  const safeZoom = Number.isFinite(zoom) ? Math.max(CHUNK_STREAM_MIN_ZOOM, zoom) : 1;
  const safeW = Number.isFinite(viewW) ? Math.max(0, viewW) : 0;
  const safeH = Number.isFinite(viewH) ? Math.max(0, viewH) : 0;
  const worldHalfW = safeW / (2 * safeZoom);
  const worldHalfZ = safeH / (2 * safeZoom * ISO_SQUASH);
  const toRange = (halfW: number, halfZ: number): ChunkRange => ({
    minCx: Math.floor((camX - halfW) / CHUNK_SIZE),
    maxCx: Math.floor((camX + halfW) / CHUNK_SIZE),
    minCz: Math.floor((camZ - halfZ) / CHUNK_SIZE),
    maxCz: Math.floor((camZ + halfZ) / CHUNK_SIZE),
  });
  return {
    load: toRange(worldHalfW + CHUNK_STREAM_VIEW_MARGIN, worldHalfZ + CHUNK_STREAM_VIEW_MARGIN),
    keep: toRange(worldHalfW + CHUNK_STREAM_KEEP_MARGIN, worldHalfZ + CHUNK_STREAM_KEEP_MARGIN),
  };
}

/**
 * Unions the zoomed viewport stream window with the legacy boat-centric rings:
 * a 3x3 load neighborhood and a +/-2 chunk retention margin.
 */
export function computeChunkCoverage(
  boatX: number,
  boatZ: number,
  streamView?: ChunkStreamView,
): ChunkStreamWindow {
  const pcx = Math.floor(boatX / CHUNK_SIZE);
  const pcz = Math.floor(boatZ / CHUNK_SIZE);
  const viewWindow = streamView
    ? computeChunkStreamWindow(
        streamView.camX,
        streamView.camZ,
        streamView.viewW,
        streamView.viewH,
        streamView.zoom,
      )
    : null;
  return {
    load: {
      minCx: Math.min(pcx - 1, viewWindow?.load.minCx ?? pcx - 1),
      maxCx: Math.max(pcx + 1, viewWindow?.load.maxCx ?? pcx + 1),
      minCz: Math.min(pcz - 1, viewWindow?.load.minCz ?? pcz - 1),
      maxCz: Math.max(pcz + 1, viewWindow?.load.maxCz ?? pcz + 1),
    },
    keep: {
      minCx: Math.min(pcx - 2, viewWindow?.keep.minCx ?? pcx - 2),
      maxCx: Math.max(pcx + 2, viewWindow?.keep.maxCx ?? pcx + 2),
      minCz: Math.min(pcz - 2, viewWindow?.keep.minCz ?? pcz - 2),
      maxCz: Math.max(pcz + 2, viewWindow?.keep.maxCz ?? pcz + 2),
    },
  };
}

export const SIGNATURE_PROP_PHYSICS: Record<
  SignaturePropType,
  {
    solid: boolean;
    colliderRadius: number;
    pillarOffsetX?: number;
    trunkOffsetX?: number;
    trunkOffsetZ?: number;
  }
> = {
  wind_chime_post: { solid: false, colliderRadius: 0 },
  willow_canopy: { solid: true, colliderRadius: 22, trunkOffsetX: -56, trunkOffsetZ: -18 },
  giant_lotus_altar: { solid: false, colliderRadius: 0 },
  bell_buoy: { solid: false, colliderRadius: 0 },
  shrine_plinth: { solid: true, colliderRadius: 24 },
  offering_rock: { solid: true, colliderRadius: 28 },
  ruined_boardwalk: { solid: true, colliderRadius: 22, pillarOffsetX: 18 },
  sun_cairn: { solid: true, colliderRadius: 22 },
  mirror_torii: { solid: true, colliderRadius: 13, pillarOffsetX: 62 },
  hollow_stump: { solid: true, colliderRadius: 26 },
};

export const BOATHOUSE_LAYOUT = {
  x: -195,
  z: -180,
  isletX: -192,
  isletZ: -182,
  cabinX: -192,
  cabinZ: -182,
  pierX: -129,
  pierZ: -127,
  slipX: -54,
  slipZ: -56,
  slipRadius: 68,
  colliders: [
    { x: -192, z: -182, r: 56 },
    { x: -142, z: -140, r: 24 },
    { x: -120, z: -118, r: 18 },
  ],
} as const;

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
  shrineAct: ShrineActType;
  stillnessT: number;
  hasWeatherVane: boolean;
  body?: RAPIER.RigidBody;
  container: Container;
  gfx: Graphics;
  bulbGfx: Graphics;
  glow: GlowFilter;
  lightPool: Sprite;
  weatherVaneGfx?: Graphics;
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
  id: number;
  x: number;
  z: number;
  releasedX: number;
  releasedZ: number;
  hullTouched: boolean;
  vx: number;
  vz: number;
  age: number;
  phase: number;
  orbitTarget?: { x: number; z: number; angle: number };
  container: Container;
  gfx: Graphics;
  lightPool: Sprite;
}

export interface GoldenKoiVisitor {
  x: number;
  z: number;
  vx: number;
  vz: number;
  age: number;
  maxAge: number;
  phase: number;
  glow: Sprite;
}

export type HeronPuzzlePhase = 'idle' | 'watch' | 'flight';

export interface BiomeSignatureProp {
  type: SignaturePropType;
  x: number;
  z: number;
  canonicalCx?: number;
  canonicalCz?: number;
  ox: number;
  oz: number;
  vx: number;
  vz: number;
  bend: number;
  bendVel: number;
  phase: number;
  lotusAwakenedCount?: number;
  heronPresent?: boolean;
  heronState?: HeronPuzzlePhase;
  heronStateTimer?: number;
  heronWatchCallFired?: boolean;
  heronFlushed?: boolean;
  heronFlightT?: number;
  heronFlightDir?: number;
  heronReturnTimer?: number;
  reedPostCooldowns?: [number, number, number];
  lastBuoyBeatIdx?: number;
  colliders: { x: number; z: number; r: number; body?: RAPIER.RigidBody }[];
  container: Container;
  gfx: Graphics;
  surfaceGfx?: Graphics;
  airContainer?: Container;
  airGfx?: Graphics;
  extraContainers?: { container: Container; gfx: Graphics; x: number; z: number }[];
  lightPool?: Sprite;
}

export interface MooringPier {
  id: string;
  kind: 'boathouse' | 'outpost';
  biomeId: BiomeId;
  x: number;
  z: number;
  slipX: number;
  slipZ: number;
  slipRadius: number;
  restored: boolean;
  hasSundial?: boolean;
  colliders: { x: number; z: number; r: number; body?: RAPIER.RigidBody }[];
  container: Container;
  gfx: Graphics;
  bulbGfx: Graphics;
  glow: GlowFilter;
  lightPool: Sprite;
  slipGfx: Graphics;
  sundialGfx?: Graphics;
  isletContainer?: Container;
  isletGfx?: Graphics;
  isletPts?: { x: number; y: number }[];
  isletRocks?: { dx: number; dy: number; rx: number; ry: number }[];
  isletTufts?: { dx: number; dy: number; h: number; phase: number }[];
  cabinContainer?: Container;
  cabinGfx?: Graphics;
}

export interface MooringPierInfo {
  id: string;
  kind: 'boathouse' | 'outpost';
  biomeId: BiomeId;
  x: number;
  z: number;
  slipX: number;
  slipZ: number;
  dist: number;
  inSlip: boolean;
}

export type DriftBottlePickupState = 'floating' | 'lifting' | 'collected';

export interface DriftBottleActor {
  id: string;
  x: number;
  z: number;
  baseX: number;
  baseZ: number;
  phase: number;
  variant: BottleVisualVariant;
  // Buoyancy & wake coupling
  driftOx: number;
  driftOz: number;
  vx: number;
  vz: number;
  angularVel: number;
  extraTilt: number;
  prevBobDeriv: number;
  glintTimer: number;
  glintPlay: number;
  hovered: boolean;
  // Pickup lift state (shared with the gunwale pickup beat)
  pickupState: DriftBottlePickupState;
  pickupProgress: number;
  pickupStartX: number;
  pickupStartZ: number;
  pickupTargetX: number;
  pickupTargetZ: number;
  // Five-layer waterline composite
  container: Container;
  rig: Container;
  shadowGfx: Graphics;
  bottleSprite: Sprite;
  submergedSprite: Sprite;
  fallbackGfx: Graphics;
  fallbackVariant: BottleVisualVariant | null;
  upperMaskGfx: Graphics;
  lowerMaskGfx: Graphics;
  meniscusGfx: Graphics;
  glintGfx: Graphics;
  glintMaskGfx: Graphics;
  hoverRingGfx: Graphics;
  glow: Sprite;
}

/** Maps the active pond mood/biome to sea-green daytime glass or warm lantern amber. */
export function resolveBottleVisualVariant(
  paletteName: string,
  biomeId?: BiomeId,
): BottleVisualVariant {
  if (
    biomeId === 'lantern_cove' ||
    paletteName === 'Amber Dusk' ||
    paletteName === 'Midnight Pond'
  ) {
    return 'amber-glass';
  }
  return 'sea-glass';
}

/** Coupled dual-frequency heave and its analytic derivative (rad/s amplitude units). */
export function computeBottleHeave(
  nowSec: number,
  phase: number,
): { heave: number; bobDeriv: number } {
  return {
    heave: Math.sin(nowSec * 1.35 + phase) * 2.1 + Math.sin(nowSec * 0.62 + phase * 1.7) * 1.05,
    bobDeriv:
      Math.cos(nowSec * 1.35 + phase) * 1.35 * 2.1 +
      Math.cos(nowSec * 0.62 + phase * 1.7) * 0.62 * 1.05,
  };
}

interface ArticulatedFishStyle {
  bodyColor: number;
  bellyColor?: number;
  finColor: number;
  outlineColor: number;
  outlineAlpha: number;
  bodyAlpha: number;
  finAlpha: number;
  isKoi?: boolean;
  rippleColor: number;
}

/**
 * Renders an editorial hand-inked 6-node S-curve articulated fish (used for both
 * Golden Koi visitors and underwater PondFish) with traveling-wave spine motion,
 * feathering pectoral & pelvic fins, a silk-lagged forked veil tail, dorsal ridge,
 * and Kohaku/Yamabuki koi markings.
 */
function drawArticulatedFish(
  g: Graphics,
  cx: number,
  cy: number,
  ang: number,
  size: number,
  phase: number,
  style: ArticulatedFishStyle,
): void {
  const ca = Math.cos(ang);
  const sa = Math.sin(ang);
  const nx = -sa;
  const ny = ca;

  // 6 spine nodes from snout (0) to tail peduncle (5) with progressive S-curve undulation
  const totalLen = size * 2.1;
  // Koi carry a rounder, fuller profile; pond fish keep the slimmer teardrop
  const widths = style.isKoi
    ? [0.14, 0.4, 0.42, 0.32, 0.18, 0.08]
    : [0.06, 0.34, 0.37, 0.25, 0.12, 0.05];
  const waveAmp = style.isKoi ? size * 0.24 : size * 0.2;
  const spineX: number[] = [];
  const spineY: number[] = [];
  const leftX: number[] = [];
  const leftY: number[] = [];
  const rightX: number[] = [];
  const rightY: number[] = [];

  for (let i = 0; i < 6; i++) {
    const s = i / 5;
    const along = size * 0.92 - s * totalLen;
    // Snout stays poised; mid-body and peduncle carry the traveling S-wave
    const lat = Math.sin(phase - s * 3.1) * (s * s) * waveAmp;
    const px = cx + ca * along + nx * lat;
    const py = cy + sa * along + ny * lat;
    spineX.push(px);
    spineY.push(py);
    const halfW = size * widths[i];
    leftX.push(px + nx * halfW);
    leftY.push(py + ny * halfW);
    rightX.push(px - nx * halfW);
    rightY.push(py - ny * halfW);
  }

  // Soft underwater cast shadow offset below the swimming fish
  const shOffX = 2.6;
  const shOffY = 4.2;
  g.moveTo(spineX[0] + shOffX, spineY[0] + shOffY);
  for (let i = 1; i < 6; i++) {
    g.lineTo(leftX[i] + shOffX, leftY[i] + shOffY);
  }
  for (let i = 5; i >= 1; i--) {
    g.lineTo(rightX[i] + shOffX, rightY[i] + shOffY);
  }
  g.closePath().fill({ color: 0x060b10, alpha: style.bodyAlpha * 0.22 });

  // Silk-lagged flowing veil tail extending from peduncle (node 5)
  const tailLag = Math.sin(phase - 3.9) * waveAmp * 1.35;
  const tailLen = size * (style.isKoi ? 0.8 : 0.64);
  const tailSpread = size * (style.isKoi ? 0.36 : 0.3);
  const tBaseX = spineX[5];
  const tBaseY = spineY[5];
  const tMidX = tBaseX - ca * tailLen * 0.52 + nx * tailLag * 0.55;
  const tMidY = tBaseY - sa * tailLen * 0.52 + ny * tailLag * 0.55;
  const tForkX = tBaseX - ca * tailLen * 0.62 + nx * tailLag * 0.75;
  const tForkY = tBaseY - sa * tailLen * 0.62 + ny * tailLag * 0.75;
  let tTipX: number;
  let tTipY: number;
  if (style.isKoi) {
    // Koi: single soft rounded silk-veil lobe (no sharp fork)
    tTipX = tBaseX - ca * tailLen * 0.92 + nx * tailLag * 0.9;
    tTipY = tBaseY - sa * tailLen * 0.92 + ny * tailLag * 0.9;
    g.moveTo(tBaseX, tBaseY)
      .quadraticCurveTo(tMidX + nx * tailSpread * 0.8, tMidY + ny * tailSpread * 0.8, tTipX, tTipY)
      .quadraticCurveTo(
        tMidX - nx * tailSpread * 0.8,
        tMidY - ny * tailSpread * 0.8,
        tBaseX,
        tBaseY,
      )
      .closePath()
      .fill({ color: style.finColor, alpha: style.finAlpha * 0.85 })
      .stroke({ width: 0.8, color: style.outlineColor, alpha: style.outlineAlpha * 0.55 });
  } else {
    // Pond fish: forked veil tail with crisp notches
    const tLeftX = tBaseX - ca * tailLen + nx * (tailLag + tailSpread);
    const tLeftY = tBaseY - sa * tailLen + ny * (tailLag + tailSpread);
    const tRightX = tBaseX - ca * tailLen + nx * (tailLag - tailSpread);
    const tRightY = tBaseY - sa * tailLen + ny * (tailLag - tailSpread);
    tTipX = tForkX;
    tTipY = tForkY;
    g.moveTo(tBaseX, tBaseY)
      .quadraticCurveTo(
        tMidX + nx * tailSpread * 0.5,
        tMidY + ny * tailSpread * 0.5,
        tLeftX,
        tLeftY,
      )
      .quadraticCurveTo(tForkX, tForkY, tRightX, tRightY)
      .quadraticCurveTo(
        tMidX - nx * tailSpread * 0.5,
        tMidY - ny * tailSpread * 0.5,
        tBaseX,
        tBaseY,
      )
      .closePath()
      .fill({ color: style.finColor, alpha: style.finAlpha })
      .stroke({ width: 0.8, color: style.outlineColor, alpha: style.outlineAlpha * 0.7 });
  }

  // Sculpted smooth fish body contour tracing left & right spine walls
  g.moveTo(spineX[0], spineY[0])
    .quadraticCurveTo(leftX[1], leftY[1], leftX[2], leftY[2])
    .quadraticCurveTo(leftX[3], leftY[3], leftX[4], leftY[4])
    .lineTo(spineX[5], spineY[5])
    .lineTo(rightX[4], rightY[4])
    .quadraticCurveTo(rightX[3], rightY[3], rightX[2], rightY[2])
    .quadraticCurveTo(rightX[1], rightY[1], spineX[0], spineY[0])
    .closePath()
    .fill({ color: style.bodyColor, alpha: style.bodyAlpha })
    .stroke({
      width: style.isKoi ? 1.15 : 0.9,
      color: style.outlineColor,
      alpha: style.outlineAlpha,
    });

  if (style.isKoi) {
    // Luminous cream belly shimmer + vermilion Kohaku saddle patches along the spine
    if (style.bellyColor !== undefined) {
      g.moveTo(spineX[0] - ca * size * 0.12, spineY[0] - sa * size * 0.12)
        .quadraticCurveTo(
          (spineX[1] + leftX[1]) * 0.5,
          (spineY[1] + leftY[1]) * 0.5,
          spineX[3],
          spineY[3],
        )
        .quadraticCurveTo(
          (spineX[1] + rightX[1]) * 0.5,
          (spineY[1] + rightY[1]) * 0.5,
          spineX[0] - ca * size * 0.12,
          spineY[0] - sa * size * 0.12,
        )
        .closePath()
        .fill({ color: style.bellyColor, alpha: style.bodyAlpha * 0.55 });
    }

    // Two organic vermilion-red Nishikigoi markings
    g.circle(spineX[1] - ca * size * 0.08, spineY[1] - sa * size * 0.08, size * 0.24).fill({
      color: 0xd95638,
      alpha: style.bodyAlpha * 0.85,
    });
    g.circle(spineX[3], spineY[3], size * 0.16).fill({
      color: 0xd95638,
      alpha: style.bodyAlpha * 0.78,
    });

    // Translucent undulating dorsal fin ridge along spine nodes 1 -> 4
    g.moveTo(spineX[1], spineY[1])
      .quadraticCurveTo(
        spineX[2] + nx * Math.sin(phase - 1.5) * 1.4,
        spineY[2] + ny * Math.sin(phase - 1.5) * 1.4,
        spineX[4],
        spineY[4],
      )
      .stroke({ width: 1.45, color: 0xfbf1d8, alpha: style.bodyAlpha * 0.72, cap: 'round' });
  } else {
    // Subtle dorsal spine line on regular pond fish
    g.moveTo(spineX[1], spineY[1])
      .quadraticCurveTo(spineX[2], spineY[2], spineX[4], spineY[4])
      .stroke({
        width: 0.9,
        color: style.outlineColor,
        alpha: style.outlineAlpha * 0.45,
        cap: 'round',
      });
  }

  // Delicate trailing wake shimmer behind the tail tip
  g.moveTo(tTipX - ca * 2.5, tTipY - sa * 2.5)
    .quadraticCurveTo(
      tTipX - ca * 7.5 + nx * tailLag * 0.3,
      tTipY - sa * 7.5 + ny * tailLag * 0.3,
      tTipX - ca * 13,
      tTipY - sa * 13,
    )
    .stroke({ width: 0.85, color: style.rippleColor, alpha: style.bodyAlpha * 0.3, cap: 'round' });
}

/**
 * Draws a properly proportioned editorial Wading Heron (~44px tall) perched on a
 * boardwalk plank with bent tarsus joints, layered folded wing coverts, graceful
 * S-curved neck, crown crest plume, golden dagger beak, live inverted water
 * reflection, and distinct watch posture telegraph (erect neck, golden eye glint, alert ripple).
 */
function drawPerchedHeron(
  g: Graphics,
  ox: number,
  oy: number,
  nowSec: number,
  phase: number,
  hState: HeronPuzzlePhase = 'idle',
  palette?: PondPalette,
): void {
  const isWatching = hState === 'watch';
  const breath = Math.sin(nowSec * (isWatching ? 2.4 : 1.45) + phase) * 0.55;
  // Occasional gentle peer downward when idle; attentive erect poise when watching
  const scanCycle = Math.sin(nowSec * 0.55 + phase * 1.3);
  const peer = isWatching ? 0 : clamp((scanCycle - 0.55) / 0.45, 0, 1);
  const watchLift = isWatching ? 1 : 0;
  const plumeSway = Math.sin(nowSec * (isWatching ? 3.8 : 2.1) + phase) * (isWatching ? 1.8 : 1.3);

  // Live inverted shimmering water reflection directly beneath the boardwalk plank
  const refColor = palette ? mixColor(0x8ea3b2, palette.waveStroke, 0.35) : 0x7b93a2;
  const refY = oy + 12;
  const refShimmer1 = Math.sin(nowSec * 2.8 + phase) * 1.6;
  const refShimmer2 = Math.sin(nowSec * 3.4 + phase + 1.3) * 1.9;
  const refShimmer3 = Math.sin(nowSec * 2.3 + phase + 2.5) * 1.4;
  // Reflected slender legs
  g.moveTo(ox - 2.2 + refShimmer1 * 0.4, refY)
    .lineTo(ox - 3.6 + refShimmer1 * 0.6, refY + 6.5)
    .moveTo(ox + 2.2 + refShimmer1 * 0.4, refY)
    .lineTo(ox + 0.8 + refShimmer1 * 0.6, refY + 6.8)
    .stroke({ width: 1.0, color: refColor, alpha: 0.18, cap: 'round' });
  // Reflected slate torso shimmer bands
  g.ellipse(ox - 0.5 + refShimmer2, refY + 11.5, 9.2, 3.6).fill({
    color: refColor,
    alpha: 0.19,
  });
  g.ellipse(ox + 1.2 - refShimmer2 * 0.7, refY + 15.2, 6.8, 2.2).fill({
    color: 0xcbd8e0,
    alpha: 0.14,
  });
  // Reflected inverted S-neck & head shimmer
  const refHeadX = ox + 8.5 + peer * 3.2 - watchLift * 1.6 + refShimmer3;
  const refHeadY = refY + 22.5 + watchLift * 4.0 - peer * 2.5;
  g.moveTo(ox + 5.2 + refShimmer2 * 0.6, refY + 12.5)
    .quadraticCurveTo(ox + 10.2 + refShimmer3 * 0.8, refY + 17.5, refHeadX, refHeadY)
    .stroke({ width: 2.2, color: 0xd6e1e7, alpha: 0.17, cap: 'round' });
  g.ellipse(refHeadX + 1.8, refHeadY + 0.8, 4.6, 1.5).fill({
    color: refColor,
    alpha: 0.14,
  });

  // Alert water ripple ring beneath the heron while watching
  if (isWatching) {
    const alertPhase = (nowSec * 1.35 + phase) % 1;
    const alertR = 14 + alertPhase * 18;
    const alertA = (1 - alertPhase) * 0.58;
    g.ellipse(ox + 1, oy + 9.5, alertR, alertR * ISO_SQUASH).stroke({
      width: 1.25,
      color: 0xf4cf76,
      alpha: alertA,
    });
    const alertPhase2 = (nowSec * 1.35 + phase + 0.5) % 1;
    const alertR2 = 14 + alertPhase2 * 18;
    g.ellipse(ox + 1, oy + 9.5, alertR2, alertR2 * ISO_SQUASH).stroke({
      width: 0.9,
      color: 0xffe8a8,
      alpha: (1 - alertPhase2) * 0.36,
    });
  }

  // Soft cast shadow on the boardwalk plank
  g.ellipse(ox + 1.5, oy + 0.8, 10.5, 3.2).fill({ color: 0x060b10, alpha: 0.25 });

  // Slender wading legs with realistic backward-bending ankle ("knee") joints & splayed toes
  const legColor = 0x5c5b4e;
  // Back leg (slightly stepped aft)
  g.moveTo(ox - 1.5, oy - 16.5)
    .lineTo(ox - 4.2, oy - 8.5)
    .lineTo(ox - 2.6, oy)
    .stroke({ width: 1.3, color: INK, cap: 'round', join: 'round' });
  g.moveTo(ox - 1.5, oy - 16.5)
    .lineTo(ox - 4.2, oy - 8.5)
    .lineTo(ox - 2.6, oy)
    .stroke({ width: 0.85, color: legColor, cap: 'round', join: 'round' });
  // Front leg (poised weight-bearing)
  g.moveTo(ox + 2.2, oy - 16.5)
    .lineTo(ox + 0.2, oy - 8.2)
    .lineTo(ox + 2.4, oy)
    .stroke({ width: 1.35, color: INK, cap: 'round', join: 'round' });
  g.moveTo(ox + 2.2, oy - 16.5)
    .lineTo(ox + 0.2, oy - 8.2)
    .lineTo(ox + 2.4, oy)
    .stroke({ width: 0.9, color: legColor, cap: 'round', join: 'round' });
  // Delicate splayed toes gripping the timber
  g.moveTo(ox - 5.2, oy + 0.2)
    .lineTo(ox - 0.4, oy + 0.2)
    .moveTo(ox + 0.2, oy + 0.3)
    .lineTo(ox + 5.8, oy + 0.3)
    .stroke({ width: 1.0, color: INK, cap: 'round' });

  // Tapered tail feathers extending down-left
  g.moveTo(ox - 7.5, oy - 17.5)
    .lineTo(ox - 15.2, oy - 11.8)
    .lineTo(ox - 11.4, oy - 11.1)
    .lineTo(ox - 5.5, oy - 15.2)
    .closePath()
    .fill(0x4e5d6a)
    .stroke({ width: 1.05, color: INK, join: 'round' });

  // Sculpted teardrop torso (pale slate-grey & cream breast plumage)
  const wingLift = watchLift * 1.4;
  g.moveTo(ox - 9.5, oy - 16.2)
    .quadraticCurveTo(ox - 3.5, oy - 25.8 - breath - wingLift, ox + 6.8, oy - 23.0 - breath)
    .quadraticCurveTo(ox + 10.6, oy - 18.8 - breath * 0.5, ox + 5.2, oy - 14.8)
    .quadraticCurveTo(ox - 2.8, oy - 13.4, ox - 9.5, oy - 16.2)
    .closePath()
    .fill(0xa9bac7)
    .stroke({ width: 1.25, color: INK, join: 'round' });
  // Warm cream breast feather sheen
  g.ellipse(ox + 3.4, oy - 17.6 - breath * 0.3, 4.4, 2.5).fill({
    color: 0xe6e8e4,
    alpha: 0.62,
  });

  // Layered folded wing coverts (deep blue-slate + mid-slate + pale primary feather highlight)
  g.moveTo(ox - 9.4, oy - 16.2)
    .quadraticCurveTo(
      ox - 2.4,
      oy - 24.0 - breath - wingLift,
      ox + 5.0,
      oy - 20.8 - breath - wingLift * 0.5,
    )
    .quadraticCurveTo(ox + 0.6, oy - 15.4, ox - 9.4, oy - 16.2)
    .closePath()
    .fill(0x6b7e8e)
    .stroke({ width: 1.15, color: INK, join: 'round' });
  // Secondary feather scalloped layering lines
  g.moveTo(ox - 6.8, oy - 17.4)
    .quadraticCurveTo(ox - 1.5, oy - 21.0 - breath - wingLift * 0.7, ox + 2.8, oy - 19.6 - breath)
    .stroke({ width: 0.95, color: 0xc9d6df, alpha: 0.78, cap: 'round' });
  g.moveTo(ox - 8.2, oy - 15.8)
    .lineTo(ox - 4.2, oy - 16.5)
    .moveTo(ox - 5.2, oy - 15.6)
    .lineTo(ox - 1.4, oy - 16.6)
    .stroke({ width: 0.85, color: 0x394754, alpha: 0.7, cap: 'round' });

  // Graceful S-curved neck (tilts & stretches visibly taller during `watch`)
  const watchTurn = isWatching ? Math.sin(nowSec * 3.2 + phase) * 1.4 : 0;
  const headX = ox + 8.5 + peer * 3.8 - watchLift * 2.4 + watchTurn;
  const headY = oy - 38.2 - breath * 0.6 + peer * 5.2 - watchLift * 6.4;
  const neckCtrl1X = ox + 12.2 + peer * 1.4 - watchLift * 2.2;
  const neckCtrl1Y = oy - 26.5 - watchLift * 2.8;
  const neckCtrl2X = ox + 4.8 + peer * 2.4 - watchLift * 0.8;
  const neckCtrl2Y = oy - 34.5 + peer * 2.5 - watchLift * 4.5;
  g.moveTo(ox + 5.6, oy - 21.8 - breath)
    .bezierCurveTo(neckCtrl1X, neckCtrl1Y, neckCtrl2X, neckCtrl2Y, headX, headY)
    .stroke({ width: 4.6, color: INK, cap: 'round' });
  g.moveTo(ox + 5.6, oy - 21.8 - breath)
    .bezierCurveTo(neckCtrl1X, neckCtrl1Y, neckCtrl2X, neckCtrl2Y, headX, headY)
    .stroke({ width: 2.8, color: 0xd9e1e6, cap: 'round' });
  // Subtle dark neck-plume streak
  g.moveTo(ox + 6.4, oy - 22.8 - breath)
    .quadraticCurveTo(neckCtrl1X - 1.2, neckCtrl1Y + 0.5, headX - 0.6, headY + 2.4)
    .stroke({ width: 0.85, color: 0x4b5b69, alpha: 0.55, cap: 'round' });

  // Sculpted head + trailing dark slate crown crest plumes (bristled upright in `watch`)
  const plumeLift = watchLift * 3.2;
  g.moveTo(headX - 1.5, headY - 1.5)
    .quadraticCurveTo(
      headX - 6.4,
      headY - 2.8 - plumeLift + plumeSway * 0.4,
      headX - 10.4,
      headY + 0.2 - plumeLift + plumeSway,
    )
    .stroke({ width: 1.4, color: 0x222e38, cap: 'round' });
  g.moveTo(headX - 1.8, headY - 0.6)
    .quadraticCurveTo(
      headX - 5.2,
      headY - 1.4 - plumeLift * 0.7 + plumeSway * 0.3,
      headX - 8.2,
      headY + 1.3 - plumeLift * 0.6 + plumeSway * 0.8,
    )
    .stroke({ width: 0.95, color: 0x3b4956, cap: 'round' });

  g.ellipse(headX + 0.6, headY, 3.9, 2.8)
    .fill(0xe8ecee)
    .stroke({ width: 1.15, color: INK });
  // Dark crown stripe
  g.arc(headX + 0.2, headY - 0.4, 3.1, Math.PI * 1.05, Math.PI * 1.92).stroke({
    width: 1.4,
    color: 0x222e38,
    cap: 'round',
  });

  // Sharp golden-ochre dagger beak (angled level/alert during watch, downward when scanning)
  const beakTipX = headX + 12.6 - watchLift * 0.6;
  const beakTipY = headY + 0.8 + peer * 4.4 - watchLift * 2.6;
  g.moveTo(headX + 3.4, headY - 1.2)
    .lineTo(beakTipX, beakTipY)
    .lineTo(headX + 3.4, headY + 1.1)
    .closePath()
    .fill(0xdba752)
    .stroke({ width: 1.0, color: INK, join: 'round' });

  // Bright amber eye with dark pupil + luminous golden eye glint when watching
  const eyeX = headX + 1.9;
  const eyeY = headY - 0.4;
  g.circle(eyeX, eyeY, isWatching ? 1.3 : 1.05).fill(isWatching ? 0xffe47a : 0xf2cf68);
  g.circle(eyeX + 0.1, eyeY, 0.55).fill(INK);
  if (isWatching) {
    const glint = 0.65 + Math.sin(nowSec * 8.5) * 0.35;
    const arm = 3.2 + glint * 2.4;
    g.circle(eyeX, eyeY, 2.8 + glint * 1.2).fill({ color: 0xffe68a, alpha: 0.34 * glint });
    g.moveTo(eyeX - arm, eyeY)
      .lineTo(eyeX + arm, eyeY)
      .moveTo(eyeX, eyeY - arm)
      .lineTo(eyeX, eyeY + arm)
      .stroke({ width: 1.0, color: 0xfff8dc, alpha: 0.88 * glint, cap: 'round' });
  }
}

/**
 * Draws a majestic, two-jointed articulated Heron in flight (rendered on airLayer):
 * - True S-tucked neck & long straight trailing legs behind the tail
 * - Layered unfolding wing strokes (coverts + secondary + splayed primary tips)
 *   with realistic wrist phase lag and alternating slow beats + soaring glides.
 */
function drawFlyingHeron(
  g: Graphics,
  fx: number,
  fy: number,
  dir: number,
  ft: number,
  alpha: number,
): void {
  if (alpha <= 0.01) return;

  // Alternate between 3 slow, powerful beats (~2.3 Hz) and serene soaring glides
  const cycle = ft % 2.4;
  const isGliding = ft > 0.95 && cycle > 1.55;
  const flapPhase = ft * 14.2;
  const glideBlend = isGliding
    ? clamp((cycle - 1.55) / 0.25, 0, 1) * clamp((2.4 - cycle) / 0.25, 0, 1)
    : 0;

  // Inner wing angle & phase-lagged outer primary wing angle (heavy downstroke, folded upstroke)
  const innerFlap = lerp(Math.sin(flapPhase) * 0.92, -0.18, glideBlend);
  const outerFlap = lerp(Math.sin(flapPhase - 0.65) * 1.24, 0.14, glideBlend);
  const bodyBob = lerp(-Math.sin(flapPhase) * 2.2, 0, glideBlend);

  const bx = fx;
  const by = fy + bodyBob;
  const legTuck = clamp((ft - 0.12) / 0.48, 0, 1);

  const drawWing = (isNear: boolean): void => {
    const shX = bx + dir * (isNear ? 1.5 : 3.2);
    const shY = by - (isNear ? 1.0 : 2.6);
    const scale = isNear ? 1.0 : 0.86;
    const innerY = shY + innerFlap * 15 * scale - (isNear ? 0 : 2);
    const wristX = shX - dir * 10.5 * scale;
    const tipX = wristX - dir * 16.5 * scale;
    const tipY = innerY + outerFlap * 17.5 * scale;
    const trailX = shX - dir * 9.5 * scale;
    const trailY = by + 2.8 + innerFlap * 5.2 * scale;

    const fillCol = isNear ? 0x9ab0bf : 0x677989;
    const midCol = isNear ? 0x6f8394 : 0x4f6170;
    const primaryCol = isNear ? 0x354452 : 0x293540;

    // Full wing silhouette
    g.moveTo(shX + dir * 2.5, shY)
      .quadraticCurveTo((shX + wristX) * 0.5, (shY + innerY) * 0.5 - 2.6, wristX, innerY)
      .lineTo(tipX, tipY)
      .quadraticCurveTo((tipX + trailX) * 0.5, (tipY + trailY) * 0.5 + 3.4, trailX, trailY)
      .closePath()
      .fill({ color: fillCol, alpha })
      .stroke({ width: 1.15, color: INK, alpha: alpha * 0.92, join: 'round' });

    // Layered secondary covert band across mid-wing
    g.moveTo(shX + dir * 0.8, shY + 0.6)
      .quadraticCurveTo(
        (shX + wristX) * 0.5,
        (shY + innerY) * 0.5,
        wristX + dir * 1.2,
        innerY + 1.4,
      )
      .lineTo(lerp(wristX, trailX, 0.55), lerp(innerY, trailY, 0.55) + 1.2)
      .lineTo(trailX + dir * 2.2, trailY - 0.8)
      .closePath()
      .fill({ color: midCol, alpha: alpha * 0.72 });

    // Darker outer primary feathers + splayed individual primary tip strokes
    g.moveTo(wristX, innerY)
      .lineTo(tipX, tipY)
      .lineTo(tipX + dir * 4.2, tipY + (outerFlap >= 0 ? -2.4 : 2.4))
      .lineTo(wristX + dir * 2.4, innerY + 3.4)
      .closePath()
      .fill({ color: primaryCol, alpha: alpha * 0.88 });
    for (let f = 0; f < 3; f++) {
      const ff = 0.72 + f * 0.14;
      const fx0 = lerp(wristX, tipX, ff);
      const fy0 = lerp(innerY, tipY, ff);
      const splayY = (outerFlap >= 0 ? -1 : 1) * (1.2 + f * 1.1);
      g.moveTo(fx0, fy0)
        .lineTo(fx0 - dir * (3.2 + f * 0.9), fy0 + splayY)
        .stroke({ width: 1.0, color: primaryCol, alpha: alpha * 0.86, cap: 'round' });
    }
  };

  drawWing(false);

  // Long slender trailing legs (dangle briefly during push-off, then stream straight aft)
  const legDrop = (1 - legTuck) * 14;
  const legBack = lerp(8, 22, legTuck);
  g.moveTo(bx - dir * 6, by + 1.5)
    .lineTo(bx - dir * (legBack + 1), by + 2.2 + legDrop)
    .moveTo(bx - dir * 5, by + 2.4)
    .lineTo(bx - dir * (legBack - 1.5), by + 3.6 + legDrop)
    .stroke({ width: 1.15, color: INK, alpha: alpha * 0.85, cap: 'round' });

  // Streamlined flying torso with cream under-breast highlight
  g.ellipse(bx, by, 10.8, 4.3)
    .fill({ color: 0xa6b6c2, alpha })
    .stroke({ width: 1.2, color: INK, alpha });
  g.ellipse(bx + dir * 1.8, by + 1.1, 6.2, 1.8).fill({ color: 0xe3e8ea, alpha: alpha * 0.55 });

  // Characteristic S-tucked heron neck + head + trailing crest plume + golden dagger beak
  const headX = bx + dir * 12.2;
  const headY = by - 2.2;
  g.moveTo(bx + dir * 7.5, by - 0.5)
    .quadraticCurveTo(bx + dir * 5.2, by - 5.2, headX, headY)
    .stroke({ width: 3.8, color: INK, alpha, cap: 'round' });
  g.moveTo(bx + dir * 7.5, by - 0.5)
    .quadraticCurveTo(bx + dir * 5.2, by - 5.2, headX, headY)
    .stroke({ width: 2.3, color: 0xd8e0e6, alpha, cap: 'round' });

  g.ellipse(headX, headY, 3.4, 2.3)
    .fill({ color: 0xe6ebee, alpha })
    .stroke({ width: 1.1, color: INK, alpha });
  g.moveTo(headX - dir * 2.2, headY - 1.2)
    .lineTo(headX - dir * 8.4, headY - 1.6)
    .stroke({ width: 1.15, color: 0x26323d, alpha, cap: 'round' });
  g.moveTo(headX + dir * 2.8, headY - 1.0)
    .lineTo(headX + dir * 11.8, headY + 0.2)
    .lineTo(headX + dir * 2.8, headY + 1.0)
    .closePath()
    .fill({ color: 0xdba752, alpha })
    .stroke({ width: 0.95, color: INK, alpha, join: 'round' });

  drawWing(true);
}

/**
 * Draws a hand-inked procedural floating Wish Lantern on a cedar raft base,
 * with crisp folded-paper crease lines, flickering flame core, and shimmering water reflection.
 */
function drawProceduralWishLantern(
  g: Graphics,
  nowSec: number,
  phase: number,
  lanHex: number,
  lanRefHex: number,
  rippleHex: number,
  isDaylightSunBreak: boolean,
): void {
  const flicker =
    0.9 + Math.sin(nowSec * 7.2 + phase) * 0.06 + Math.sin(nowSec * 13.7 + phase * 1.9) * 0.04;
  const refSway1 = Math.sin(nowSec * 3.1 + phase) * 1.4;
  const refSway2 = Math.sin(nowSec * 3.9 + phase + 1.4) * 1.9;

  // Delicate expanding surface ripple around the cedar raft
  const ringP = (nowSec * 0.48 + phase) % 1;
  g.ellipse(0, 3.2, 9.5 + ringP * 11, (9.5 + ringP * 11) * ISO_SQUASH).stroke({
    width: 0.85,
    color: isDaylightSunBreak ? 0xf6de9a : rippleHex,
    alpha: (1 - ringP) * 0.34,
  });

  // Live shimmering inverted water reflection below the raft
  g.ellipse(refSway1 * 0.4, 7.2, 10.5, 4.2).fill({
    color: lanRefHex,
    alpha: 0.3 * flicker,
  });
  g.ellipse(refSway1, 11.2, 7.2 * flicker, 2.4).fill({
    color: 0xffdf94,
    alpha: 0.22 * flicker,
  });
  g.ellipse(refSway2, 14.8, 4.6, 1.5).fill({
    color: lanRefHex,
    alpha: 0.14 * flicker,
  });

  // Chamfered cedar raft base with plank seam lines
  g.poly([-8.5, 2.2, -5.8, -0.8, 5.8, -0.8, 8.5, 2.2, 5.8, 4.8, -5.8, 4.8], true)
    .fill(0x6e472c)
    .stroke({ width: 1.15, color: INK, join: 'round' });
  g.poly([-7.0, 1.8, -4.8, -0.2, 4.8, -0.2, 7.0, 1.8, 4.8, 3.6, -4.8, 3.6], true).fill(0x8e603d);
  g.moveTo(-6.2, 1.8).lineTo(6.2, 1.8).stroke({ width: 0.75, color: 0x4d311e, alpha: 0.7 });

  // Folded translucent washi paper body (slightly flared upper mouth, 3 faceted panels)
  const paperOuter = mixColor(lanHex, [242, 206, 148], 0.25);
  const paperCenter = mixColor(lanHex, [255, 240, 198], 0.42);
  g.poly([-5.6, 1.2, -6.8, -11.4, 6.8, -11.4, 5.6, 1.2], true)
    .fill(paperOuter)
    .stroke({ width: 1.2, color: INK, join: 'round' });
  // Brighter lit front center facet
  g.poly([-2.8, 1.4, -3.4, -11.0, 3.4, -11.0, 2.8, 1.4], true).fill({
    color: paperCenter,
    alpha: 0.82 * flicker,
  });
  // Crisp folded paper corner creases & top rim lip
  g.moveTo(-2.8, 1.4)
    .lineTo(-3.4, -11.4)
    .moveTo(2.8, 1.4)
    .lineTo(3.4, -11.4)
    .stroke({ width: 0.9, color: INK, alpha: 0.72, cap: 'round' });
  g.poly([-6.8, -11.4, -3.4, -13.0, 3.4, -13.0, 6.8, -11.4, 3.4, -10.2, -3.4, -10.2], true)
    .fill({ color: 0xf7e4ba, alpha: 0.82 })
    .stroke({ width: 1.0, color: INK, join: 'round' });

  // Flickering inner flame core shining through paper
  const flameH = 3.8 * flicker;
  g.ellipse(0, -5.2, 3.4 * flicker, 4.2 * flicker).fill({
    color: 0xffd77c,
    alpha: 0.52 * flicker,
  });
  g.moveTo(0, -5.2 - flameH)
    .quadraticCurveTo(2.1, -5.2, 0, -2.6)
    .quadraticCurveTo(-2.1, -5.2, 0, -5.2 - flameH)
    .closePath()
    .fill({ color: 0xfff9e4, alpha: 0.96 });
}

/**
 * Draws a mossy carved Stone Sundial with a bronze gnomon casting a live shadow
 * that rotates dynamically with `timeOfDay` (Dawn west, Jade short north, Dusk east, Midnight pale moon-shadow).
 */
function drawProceduralSundial(
  g: Graphics,
  nowSec: number,
  timeOfDay: TimeOfDay,
  palette: PondPalette,
): void {
  g.clear();
  const stoneDark = mixColor(0x424d56, palette.bank, 0.28);
  const stoneMid = mixColor(0x5d6a74, palette.bank, 0.22);
  const stoneHi = mixColor(0x7c8a92, palette.bankRim, 0.18);
  const mossHex = rgbToHex(palette.bankMoss);

  // Carved octagonal plinth shadow & base
  g.ellipse(0, 2.2, 9.6, 4.6).fill({ color: 0x060b10, alpha: 0.26 });
  g.ellipse(0, 0.8, 8.6, 4.2).fill(stoneDark).stroke({ width: 1.15, color: INK });
  g.ellipse(0, -0.4, 6.8, 3.2).fill(stoneMid).stroke({ width: 0.95, color: INK });

  // Fluted stone pedestal column + moss patches
  g.roundRect(-4.4, -11.5, 8.8, 11.4, 1.3).fill(stoneMid).stroke({ width: 1.15, color: INK });
  g.moveTo(-1.6, -10.5)
    .lineTo(-1.6, -1.2)
    .moveTo(1.6, -10.5)
    .lineTo(1.6, -1.2)
    .stroke({ width: 0.75, color: stoneDark, alpha: 0.65 });
  // Moss cushions nestled on the pedestal base & shoulder
  g.ellipse(-4.6, 0.2, 2.8, 1.3).fill(mossHex).stroke({ width: 0.7, color: INK, alpha: 0.6 });
  g.ellipse(3.6, -9.8, 2.2, 1.0).fill(mossHex);

  // Stone dial table cap & engraved bronze dial plate
  g.ellipse(0, -12.4, 9.4, 4.9).fill(stoneHi).stroke({ width: 1.2, color: INK });
  g.ellipse(0, -12.9, 7.6, 3.8).fill(0xc9a45b).stroke({ width: 0.95, color: INK });
  // Delicate radial hour engravings along the upper arc
  for (let t = -3; t <= 3; t++) {
    const a = -Math.PI * 0.5 + t * 0.36;
    g.moveTo(Math.cos(a) * 4.8, -12.9 + Math.sin(a) * 2.4)
      .lineTo(Math.cos(a) * 6.8, -12.9 + Math.sin(a) * 3.4)
      .stroke({ width: 0.7, color: 0x5c4620, alpha: 0.65 });
  }

  // Live dynamic shadow cast by the gnomon according to TimeOfDay
  const shadowSpec: Record<
    TimeOfDay,
    { angle: number; len: number; color: number; alpha: number }
  > = {
    dawn: { angle: Math.PI * 0.94, len: 7.4, color: 0x1a222e, alpha: 0.58 },
    jade: { angle: -Math.PI * 0.48, len: 4.1, color: 0x152528, alpha: 0.64 },
    dusk: { angle: 0.06, len: 7.5, color: 0x201726, alpha: 0.6 },
    midnight: { angle: -Math.PI * 0.74, len: 6.1, color: 0xa2c0dc, alpha: 0.38 },
  };
  const sh = shadowSpec[timeOfDay];
  const tipX = Math.cos(sh.angle) * sh.len;
  const tipY = -12.9 + Math.sin(sh.angle) * sh.len * 0.52;
  const perpX = -Math.sin(sh.angle) * 1.15;
  const perpY = Math.cos(sh.angle) * 0.6;
  g.poly([perpX, -12.9 + perpY, tipX, tipY, -perpX, -12.9 - perpY], true).fill({
    color: sh.color,
    alpha: sh.alpha,
  });

  // Subtle moonlight rim glint at midnight
  if (timeOfDay === 'midnight') {
    const glint = 0.35 + Math.sin(nowSec * 1.8) * 0.15;
    g.arc(0, -12.9, 7.2, -Math.PI * 0.85, -Math.PI * 0.25).stroke({
      width: 0.95,
      color: 0xdceeff,
      alpha: glint,
    });
  }

  // Sculpted triangular bronze gnomon fin
  g.poly([-1.0, -12.6, 0.2, -19.6, 3.2, -12.4], true)
    .fill(0x9a7538)
    .stroke({ width: 1.0, color: INK, join: 'round' });
  g.moveTo(0.2, -19.4)
    .lineTo(2.7, -12.7)
    .stroke({ width: 0.9, color: 0xf0cc7d, alpha: 0.85, cap: 'round' });
}

/**
 * Draws a slender oxidized-brass Shrine Weather-Vane with a spinning directional
 * brass arrow and fluttering silk ribbon driven live by `weather`.
 */
function drawProceduralWeatherVane(
  g: Graphics,
  nowSec: number,
  seedX: number,
  weather: WeatherMode,
): void {
  g.clear();

  // Weather-driven heading & ribbon aerodynamics
  let vaneAngle = Math.sin(nowSec * 0.45 + seedX * 0.01) * 0.28;
  let ribbonLen = 13;
  let ribbonDroop = 10.5;
  let flutterFreq = 1.6;
  let flutterAmp = 1.1;
  let ribbonColor = 0xc96b54;

  if (weather === 'breeze') {
    vaneAngle =
      -0.22 + Math.sin(nowSec * 2.8 + seedX * 0.01) * 0.34 + Math.sin(nowSec * 6.4) * 0.08;
    ribbonLen = 17.5;
    ribbonDroop = 1.4;
    flutterFreq = 7.4;
    flutterAmp = 2.6;
    ribbonColor = 0xd96e52;
  } else if (weather === 'mist') {
    vaneAngle = Math.sin(nowSec * 0.72 + seedX * 0.015) * 0.82;
    ribbonLen = 14.5;
    ribbonDroop = 7.8;
    flutterFreq = 2.1;
    flutterAmp = 1.4;
    ribbonColor = 0xc8cfc9;
  } else if (weather === 'rain') {
    vaneAngle = nowSec * 1.75 + Math.sin(nowSec * 4.2 + seedX * 0.01) * 0.42;
    ribbonLen = 15.5;
    ribbonDroop = 4.2;
    flutterFreq = 11.2;
    flutterAmp = 2.9;
    ribbonColor = 0xb54f40;
  }

  // Stone socket & slender oxidized-brass vertical post
  g.ellipse(0, 1.4, 5.8, 2.7).fill(0x3a444d).stroke({ width: 1.05, color: INK });
  g.moveTo(0, 0.5).lineTo(0, -30).stroke({ width: 2.6, color: INK, cap: 'round' });
  g.moveTo(0, 0.5).lineTo(0, -30).stroke({ width: 1.45, color: 0x628076, cap: 'round' });
  // Warm brass collars & cardinal crossbars
  g.ellipse(0, -14, 2.2, 1.1).fill(0xb8934b).stroke({ width: 0.75, color: INK });
  g.moveTo(-5.5, -21.2)
    .lineTo(5.5, -21.2)
    .moveTo(-3.4, -22.8)
    .lineTo(3.4, -19.6)
    .stroke({ width: 0.95, color: 0x7e948a, cap: 'round' });

  // Fluttering silk ribbon tied just below the arrow pivot
  const ribDir = Math.cos(vaneAngle) >= 0 ? -1 : 1;
  const rx0 = 0;
  const ry0 = -22.2;
  const w1 = Math.sin(nowSec * flutterFreq + seedX * 0.02) * flutterAmp;
  const w2 = Math.sin(nowSec * flutterFreq - 1.5 + seedX * 0.02) * flutterAmp * 1.35;
  const rx1 = rx0 + ribDir * ribbonLen * 0.52;
  const ry1 = ry0 + ribbonDroop * 0.45 + w1;
  const rx2 = rx0 + ribDir * ribbonLen;
  const ry2 = ry0 + ribbonDroop + w2;
  g.moveTo(rx0, ry0)
    .quadraticCurveTo(rx1, ry1, rx2, ry2)
    .stroke({ width: 2.9, color: INK, cap: 'round' });
  g.moveTo(rx0, ry0)
    .quadraticCurveTo(rx1, ry1, rx2, ry2)
    .stroke({ width: 1.85, color: ribbonColor, cap: 'round' });
  g.moveTo(rx0, ry0 - 0.3)
    .quadraticCurveTo(rx1, ry1 - 0.5, rx2, ry2 - 0.4)
    .stroke({ width: 0.65, color: 0xf4dfba, alpha: 0.55, cap: 'round' });

  // Spinning directional brass arrow projected into 2.5D isometric horizontal plane
  const pivotY = -26.5;
  const ax = Math.cos(vaneAngle) * 11.5;
  const ay = Math.sin(vaneAngle) * 3.8;
  const tailX = -ax * 0.85;
  const tailY = pivotY - ay * 0.85;
  const headX = ax;
  const headY = pivotY + ay;

  // Tail vane fin (trapezoid fletching)
  g.poly(
    [
      tailX,
      tailY - 3.2,
      tailX + ax * 0.38,
      tailY + ay * 0.38 - 1.5,
      tailX + ax * 0.38,
      tailY + ay * 0.38 + 1.6,
      tailX,
      tailY + 3.0,
    ],
    true,
  )
    .fill(0xc49a4c)
    .stroke({ width: 0.9, color: INK, join: 'round' });

  // Arrow shaft
  g.moveTo(tailX, tailY).lineTo(headX, headY).stroke({ width: 2.3, color: INK, cap: 'round' });
  g.moveTo(tailX, tailY)
    .lineTo(headX, headY)
    .stroke({ width: 1.35, color: 0xe3b962, cap: 'round' });

  // Directional brass arrowhead
  const tipSign = ax >= 0 ? 1 : -1;
  const nx = -ay * 0.22;
  const ny = ax * 0.22;
  const lenNorm = Math.hypot(nx, ny) || 1;
  const px = (nx / lenNorm) * 2.4;
  const py = (ny / lenNorm) * 2.4;
  g.poly(
    [
      headX + tipSign * 4.2,
      headY + ay * 0.25,
      headX - tipSign * 1.2 + px,
      headY - ay * 0.1 + py,
      headX - tipSign * 1.2 - px,
      headY - ay * 0.1 - py,
    ],
    true,
  )
    .fill(0xf0cb76)
    .stroke({ width: 0.95, color: INK, join: 'round' });

  // Top brass finial sphere
  g.circle(0, -30.5, 2.0).fill(0xe4b862).stroke({ width: 0.95, color: INK });
}

/**
 * Draws a weathered hexagonal carved stone harbor plinth with a stone offering basin,
 * mossy cracks, and layered warm flickering flames when lit.
 */
function drawProceduralPlinth(
  g: Graphics,
  rx: number,
  ry: number,
  lit: boolean,
  nowSec: number,
  idx: number,
  stoneTone: number,
  stoneHiTone: number,
  slateDarkTone: number,
  mossHex: number,
  lanHex: number,
): void {
  const hexPts = (cx: number, cy: number, r: number): number[] => {
    const out: number[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      out.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r * ISO_SQUASH);
    }
    return out;
  };

  // Wide weathered hexagonal stone apron at waterline
  g.poly(hexPts(rx, ry + 1, 18.5), true)
    .fill(slateDarkTone)
    .stroke({ width: 1.3, color: INK, join: 'round' });
  g.poly(hexPts(rx, ry - 1.5, 16.0), true)
    .fill(stoneTone)
    .stroke({ width: 1.15, color: INK, join: 'round' });

  // Three visible carved hexagonal column facets (left lit, center mid, right shaded)
  const topY = ry - 15.5;
  const baseY = ry - 1.5;
  const colR = 11.4;
  const c0x = rx - colR;
  const c0y = baseY;
  const c1x = rx - colR * 0.5;
  const c1y = baseY + colR * 0.866 * ISO_SQUASH;
  const c2x = rx + colR * 0.5;
  const c2y = baseY + colR * 0.866 * ISO_SQUASH;
  const c3x = rx + colR;
  const c3y = baseY;

  g.poly([c0x, c0y, c1x, c1y, c1x, c1y - 14, c0x, c0y - 14], true)
    .fill(stoneHiTone)
    .stroke({ width: 1.05, color: INK, join: 'round' });
  g.poly([c1x, c1y, c2x, c2y, c2x, c2y - 14, c1x, c1y - 14], true)
    .fill(stoneTone)
    .stroke({ width: 1.05, color: INK, join: 'round' });
  g.poly([c2x, c2y, c3x, c3y, c3x, c3y - 14, c2x, c2y - 14], true)
    .fill(slateDarkTone)
    .stroke({ width: 1.05, color: INK, join: 'round' });

  // Weathered cracks & moss patches tucked along seams
  g.moveTo(rx - 2.2, baseY - 2)
    .lineTo(rx - 0.6, baseY - 7.5)
    .lineTo(rx + 1.6, baseY - 10.5)
    .moveTo(rx + 5.4, baseY - 3)
    .lineTo(rx + 7.2, baseY - 8.2)
    .stroke({ width: 0.85, color: 0x1a2229, alpha: 0.72, cap: 'round' });
  g.ellipse(rx - 9.5, baseY + 1.4, 4.2, 1.9)
    .fill(mossHex)
    .stroke({ width: 0.8, color: INK, alpha: 0.65 });
  g.ellipse(rx + 8.2, baseY + 0.8, 3.6, 1.6).fill(mossHex);
  g.ellipse(rx - 3.6, topY + 2.8, 2.8, 1.2).fill({ color: mossHex, alpha: 0.85 });

  // Carved hexagonal crown & recessed stone offering basin
  g.poly(hexPts(rx, topY, 12.6), true)
    .fill(stoneHiTone)
    .stroke({ width: 1.2, color: INK, join: 'round' });
  g.ellipse(rx, topY, 8.2, 4.4)
    .fill(lit ? 0xc46b28 : 0x252d34)
    .stroke({ width: 1.0, color: INK });

  if (lit) {
    const fl = 0.88 + Math.sin(nowSec * 5.2 + idx * 1.9) * 0.12;
    const sway = Math.sin(nowSec * 3.8 + idx * 2.3) * 1.4;
    // Warm basin ember bed
    g.ellipse(rx, topY, 6.2, 3.2).fill({ color: lanHex, alpha: 0.85 });
    // Outer warm flame aura
    g.ellipse(rx + sway * 0.4, topY - 5.2, 6.8 * fl, 7.6 * fl).fill({
      color: lanHex,
      alpha: 0.34,
    });
    // Mid golden teardrop flame
    g.moveTo(rx + sway, topY - 14.5 * fl)
      .quadraticCurveTo(rx + 5.2, topY - 4.5, rx, topY + 0.5)
      .quadraticCurveTo(rx - 5.2, topY - 4.5, rx + sway, topY - 14.5 * fl)
      .closePath()
      .fill({ color: 0xffc656, alpha: 0.94 });
    // Bright white-gold core
    g.moveTo(rx + sway * 0.7, topY - 9.8 * fl)
      .quadraticCurveTo(rx + 2.5, topY - 3.6, rx, topY - 0.5)
      .quadraticCurveTo(rx - 2.5, topY - 3.6, rx + sway * 0.7, topY - 9.8 * fl)
      .closePath()
      .fill({ color: 0xfff8de, alpha: 0.96 });
    // Rising golden ember sparks
    for (let e = 0; e < 2; e++) {
      const ep = (nowSec * 0.75 + idx * 0.37 + e * 0.5) % 1;
      const ex = rx + Math.sin(nowSec * 2.5 + e * 3 + idx) * 3.5;
      const ey = topY - 8 - ep * 16;
      g.circle(ex, ey, 1.15 * (1 - ep * 0.5)).fill({
        color: 0xffe8a6,
        alpha: (1 - ep) * 0.82,
      });
    }
  }
}

/**
 * Draws a mossy submerged underwater slate waystone on `surfaceGfx`, with a carved
 * directional arrow pointing cleanly toward `sun_cairn` and depth-softened underwater outline.
 */
function drawProceduralSubmergedSlate(
  sg: Graphics,
  cx: number,
  cy: number,
  dirX: number,
  dirY: number,
  alpha: number,
  nowSec: number,
  idx: number,
): void {
  const len = Math.hypot(dirX, dirY) || 1;
  const ux = dirX / len;
  const uy = dirY / len;
  const vx = -uy;
  const vy = ux;
  const pt = (f: number, s: number): [number, number] => [
    cx + ux * f + vx * s,
    cy + uy * f + vy * s,
  ];

  // Depth-softened underwater shadow halo
  sg.ellipse(cx + 1.5, cy + 2.2, 16.5, 9.2).fill({
    color: 0x0e2328,
    alpha: alpha * 0.34,
  });

  // Irregular chamfered mossy slate waystone slab oriented toward sun_cairn
  const slab: number[] = [
    ...pt(14.5, 0),
    ...pt(8.5, 7.2),
    ...pt(-10.5, 6.2),
    ...pt(-13.5, 0.6),
    ...pt(-10.0, -6.4),
    ...pt(8.0, -7.0),
  ];
  sg.poly(slab, true)
    .fill({ color: 0x2c5254, alpha: alpha * 0.84 })
    .stroke({ width: 1.35, color: 0x153136, alpha: alpha * 0.72, join: 'round' });

  // Inner beveled slate face
  const bevel: number[] = [
    ...pt(11.2, 0),
    ...pt(6.2, 4.8),
    ...pt(-8.2, 4.2),
    ...pt(-9.8, 0),
    ...pt(-8.0, -4.4),
    ...pt(6.0, -4.8),
  ];
  sg.poly(bevel, true).fill({ color: 0x3f6e6e, alpha: alpha * 0.66 });

  // Soft underwater moss patches on the stone edges
  const [m1x, m1y] = pt(-5.5, 4.4);
  const [m2x, m2y] = pt(3.2, -4.8);
  sg.ellipse(m1x, m1y, 4.2, 2.2).fill({ color: 0x3b6e58, alpha: alpha * 0.65 });
  sg.ellipse(m2x, m2y, 3.4, 1.8).fill({ color: 0x3b6e58, alpha: alpha * 0.58 });

  // Carved directional arrow pointing directly toward sun_cairn
  const [tailX, tailY] = pt(-7.2, 0);
  const [tipX, tipY] = pt(8.6, 0);
  const [wLx, wLy] = pt(2.6, -4.2);
  const [wRx, wRy] = pt(2.6, 4.2);
  // Subtle recessed chisel shadow
  sg.moveTo(tailX, tailY + 1.0)
    .lineTo(tipX, tipY + 1.0)
    .moveTo(wLx, wLy + 1.0)
    .lineTo(tipX, tipY + 1.0)
    .lineTo(wRx, wRy + 1.0)
    .stroke({ width: 1.9, color: 0x142e32, alpha: alpha * 0.58, cap: 'round', join: 'round' });
  // Luminous jade-chalk carved arrow revealed under Jade clarity
  sg.moveTo(tailX, tailY)
    .lineTo(tipX, tipY)
    .moveTo(wLx, wLy)
    .lineTo(tipX, tipY)
    .lineTo(wRx, wRy)
    .stroke({ width: 1.45, color: 0xbaf0e2, alpha: alpha * 0.94, cap: 'round', join: 'round' });

  // Gentle underwater caustic shimmer passing over the slate
  const shim = Math.sin(nowSec * 1.9 + idx * 1.7) * 3.5;
  const [sx1, sy1] = pt(shim - 3, -2.5);
  const [sx2, sy2] = pt(shim + 3, 2.2);
  sg.moveTo(sx1, sy1)
    .lineTo(sx2, sy2)
    .stroke({ width: 0.9, color: 0xd8f8ef, alpha: alpha * 0.34, cap: 'round' });
}

function drawProceduralBottle(g: Graphics, variant: BottleVisualVariant): void {
  g.clear();
  const glass = variant === 'amber-glass' ? 0xb9864f : 0x72a99f;
  const glassHi = variant === 'amber-glass' ? 0xe3b77a : 0xa8d3c8;
  const glassLow = variant === 'amber-glass' ? 0x845a32 : 0x4e7d76;

  // Tilted editorial glass silhouette around the waterline
  g.roundRect(-7.5, -9, 15, 22, 5.5)
    .fill({ color: glass, alpha: 0.92 })
    .stroke({ width: 1.35, color: INK, join: 'round' });
  g.moveTo(-3.2, -9)
    .lineTo(-2.6, -15)
    .lineTo(2.6, -15)
    .lineTo(3.2, -9)
    .fill({ color: glass, alpha: 0.95 })
    .stroke({ width: 1.25, color: INK, join: 'round' });
  // Rolled parchment scroll & twine
  g.roundRect(-4.2, -4.2, 8.4, 13.8, 4.2)
    .fill({ color: 0xf0e4ca, alpha: 0.94 })
    .stroke({ width: 1.05, color: 0x6d5d48, join: 'round' });
  g.moveTo(-4, 1.2).lineTo(4, 1.2).stroke({ width: 1.2, color: 0xb0a080, cap: 'round' });
  // Cork + shoulder glint
  g.roundRect(-2.7, -18.4, 5.4, 3.8, 1.4)
    .fill({ color: 0xba8652 })
    .stroke({ width: 1.05, color: INK });
  g.moveTo(-4.4, -6.5)
    .lineTo(-4.4, 5.5)
    .stroke({ width: 1.35, color: glassHi, alpha: 0.55, cap: 'round' });
  g.ellipse(1.6, 10.5, 5.5, 3.2).fill({ color: glassLow, alpha: 0.45 });
}

export interface PondChunk {
  key: string;
  cx: number;
  cz: number;
  canonicalCx: number;
  canonicalCz: number;
  canonKey: string;
  biomeId: BiomeId;
  biome: BiomeDefinition;
  depthContainer: Container;
  islands: Island[];
  pads: LilyPad[];
  reeds: ReedCluster[];
  lantern: StoneLantern;
  signatureProp?: BiomeSignatureProp;
  pier?: MooringPier;
  driftBottle?: DriftBottleActor;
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
  onBottleCollected?: (bottleId: string, wx: number, wz: number) => void;
  onBottleTroughRipple?: (wx: number, wz: number) => void;
  onApproachedFirstShrine?: (lanX: number, lanZ: number) => void;
  onReedPostBrushed?: (postIdx: 0 | 1 | 2, wx: number, wz: number) => void;
  onBuoyToll?: (wx: number, wz: number, beatIdx: number) => void;
  onHeronCall?: (wx: number, wz: number) => void;
  onFinalePlinthLit?: (idx: 0 | 1 | 2, px: number, pz: number) => void;
}

export interface WorldFrameOptions {
  weather?: WeatherMode;
  timeOfDay?: TimeOfDay;
  awakenedWaters?: ReadonlySet<BiomeId> | readonly BiomeId[];
  showWeatherVanes?: boolean;
  mooredPierActive?: boolean;
  boathouseRestored?: boolean;
  jadeClarity?: number;
  isSlackTide?: boolean;
  pulseBeatPhase?: number;
  playerHull?: 'skiff' | 'launch';
  awakeningRatio?: number;
}

export interface HeronPuzzleState {
  heronState: HeronPuzzlePhase;
  heronWatching: boolean;
  flushed: boolean;
  spans: { x: number; z: number }[];
}

export interface FireflyAnchor {
  x: number;
  z: number;
  kind: 'shrine' | 'reed' | 'willow' | 'bank';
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
  public readonly litSanctuaries = new Set<string>();
  public readonly wishLanterns: WishLantern[] = [];
  public readonly goldenKoi: GoldenKoiVisitor[] = [];
  private readonly ambientBirds: {
    x: number;
    z: number;
    vx: number;
    vz: number;
    alt: number;
    phase: number;
    scale: number;
    container: Container;
    gfx: Graphics;
  }[] = [
    {
      x: -340,
      z: -260,
      vx: 34,
      vz: 9,
      alt: 118,
      phase: 0.4,
      scale: 0.78,
      container: new Container(),
      gfx: new Graphics(),
    },
    {
      x: 420,
      z: 210,
      vx: -30,
      vz: -11,
      alt: 136,
      phase: 2.7,
      scale: 0.72,
      container: new Container(),
      gfx: new Graphics(),
    },
  ];
  public boathouseRestored = false;

  private readonly noise2D = createNoise2D(alea('stillwater-pond-v8'));
  private readonly horizonGfx = new Graphics();
  private readonly depthGroup = new Container();
  private readonly waveStrokesGfx = new Graphics();
  private readonly surfaceGfx = new Graphics();
  private readonly dragonflyGfx = new Graphics();
  private readonly glowPoolTex: Texture;
  private readonly bottlePlanByChunk = new Map<string, DriftBottlePlacement>();
  private readonly collectedBottles = new Set<string>();
  private readonly bloomedLotusIds = new Set<string>();
  private readonly activeAwakenedWaters = new Set<BiomeId>();
  private nextWishLanternId = 1;
  private finaleBottleUnlocked = false;
  private firstShrineApproached = false;
  private lastShowWeatherVanes = false;
  private lotusTriangleLit: [boolean, boolean, boolean] = [false, false, false];
  private finalePlinthsLit: [boolean, boolean, boolean] = [false, false, false];
  private finalePlinthLitFired: [boolean, boolean, boolean] = [false, false, false];
  private lastHeronPuzzleState: HeronPuzzleState = {
    heronState: 'idle',
    heronWatching: false,
    flushed: false,
    spans: [],
  };

  constructor() {
    this.horizonLayer.addChild(this.horizonGfx);
    this.waterLayer.addChild(this.depthGroup);
    this.waterLayer.addChild(this.waveStrokesGfx);
    this.surfaceLayer.addChild(this.surfaceGfx);
    this.entityLayer.sortableChildren = true;
    this.airLayer.addChild(this.dragonflyGfx);
    for (const bird of this.ambientBirds) {
      bird.container.addChild(bird.gfx);
      this.airLayer.addChild(bird.container);
    }

    // True continuous exponential-falloff radial gradient texture (zero banding!)
    this.glowPoolTex =
      typeof document === 'undefined' ? Texture.EMPTY : createRadialGlowTexture(160);

    for (const plan of getDriftBottleSpawnPlan()) {
      this.bottlePlanByChunk.set(`${plan.cx},${plan.cz}`, plan);
    }
  }

  public setCollectedBottles(ids: readonly string[]): void {
    this.collectedBottles.clear();
    for (const id of ids) {
      this.collectedBottles.add(id);
    }
    for (const ch of this.chunks.values()) {
      if (ch.driftBottle && this.collectedBottles.has(ch.driftBottle.id)) {
        this.disposeDriftBottleActor(ch.driftBottle);
        ch.driftBottle = undefined;
      }
    }
  }

  /**
   * Finds the nearest visible, floating drift bottle within `hitRadius` world units.
   * Used for generous pointer hover/click hit-testing (30px desktop, 43.5px touch).
   */
  public findDriftBottleAt(
    worldX: number,
    worldZ: number,
    hitRadius: number,
  ): { id: string; x: number; z: number } | null {
    if (!Number.isFinite(hitRadius) || hitRadius <= 0) return null;
    let best: { id: string; x: number; z: number; dist: number } | null = null;
    for (const ch of this.chunks.values()) {
      const db = ch.driftBottle;
      if (!db || db.pickupState !== 'floating' || !db.container.visible) continue;
      const bx = db.x + db.driftOx;
      const bz = db.z + db.driftOz;
      const dist = Math.hypot(bx - worldX, bz - worldZ);
      if (dist <= hitRadius && (!best || dist < best.dist)) {
        best = { id: db.id, x: bx, z: bz, dist };
      }
    }
    return best ? { id: best.id, x: best.x, z: best.z } : null;
  }

  /** Marks one bottle id as hovered (or clears hover with null) across wrapped chunk copies. */
  public setHoveredBottle(bottleId: string | null): void {
    for (const ch of this.chunks.values()) {
      const db = ch.driftBottle;
      if (!db) continue;
      db.hovered =
        bottleId !== null &&
        db.id === bottleId &&
        db.pickupState === 'floating' &&
        db.container.visible;
    }
  }

  /** Returns the current drifted position of a bottle nearest to `(nearX, nearZ)` for live approach tracking. */
  public getDriftBottlePositionNear(
    bottleId: string,
    nearX: number,
    nearZ: number,
  ): { x: number; z: number } | null {
    let best: { x: number; z: number; d: number } | null = null;
    for (const ch of this.chunks.values()) {
      const db = ch.driftBottle;
      if (!db || db.id !== bottleId || db.pickupState !== 'floating') continue;
      const bx = db.x + db.driftOx;
      const bz = db.z + db.driftOz;
      const d = Math.hypot(bx - nearX, bz - nearZ);
      if (!best || d < best.d) best = { x: bx, z: bz, d };
    }
    return best ? { x: best.x, z: best.z } : null;
  }

  /** Finalizes collection of a drift bottle id in any chunk, firing `onBottleCollected` once. */
  public collectDriftBottleById(bottleId: string, cb: WorldCallbacks): boolean {
    for (const ch of this.chunks.values()) {
      if (ch.driftBottle?.id === bottleId) {
        this.collectDriftBottleActor(ch, cb);
        return true;
      }
    }
    return false;
  }

  /** Starts the shared 0.85s visual pickup lift and returns the bottle's current world anchor. */
  public beginDriftBottlePickupById(
    bottleId: string,
    boatX: number,
    boatZ: number,
    boatFacing: number,
  ): { x: number; z: number } | null {
    for (const ch of this.chunks.values()) {
      const db = ch.driftBottle;
      if (!db || db.id !== bottleId || db.pickupState !== 'floating') continue;
      const x = db.x + db.driftOx;
      const z = db.z + db.driftOz;
      db.pickupState = 'lifting';
      db.pickupProgress = 0;
      db.pickupStartX = x;
      db.pickupStartZ = z;
      db.pickupTargetX = boatX + boatFacing * 9;
      db.pickupTargetZ = boatZ + 3;
      db.hovered = false;
      return { x, z };
    }
    return null;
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
    for (const id of litSanctuaries) {
      const m = /^lan:(-?\d+),(-?\d+)$/.exec(id);
      if (m) {
        const cx = wrapChunkX(Number.parseInt(m[1], 10) || 0);
        const cz = wrapChunkZ(Number.parseInt(m[2], 10) || 0);
        this.litSanctuaries.add(`lan:${cx},${cz}`);
      } else {
        this.litSanctuaries.add(id);
      }
    }
    this.discovered.clear();
    this.discovered.add('0,0');
    for (const key of discoveredChunks) {
      const m = /^(-?\d+),(-?\d+)$/.exec(key);
      if (m) {
        const cx = wrapChunkX(Number.parseInt(m[1], 10) || 0);
        const cz = wrapChunkZ(Number.parseInt(m[2], 10) || 0);
        this.discovered.add(`${cx},${cz}`);
      }
    }
    this.boathouseRestored = boathouseRestored;

    for (const ch of this.chunks.values()) {
      ch.lantern.lit = this.litSanctuaries.has(ch.lantern.id);
      if (ch.pier?.kind === 'boathouse') {
        ch.pier.restored = boathouseRestored;
      }
    }
  }

  public setBoathouseRestored(restored: boolean): void {
    this.boathouseRestored = restored;
    for (const ch of this.chunks.values()) {
      if (ch.pier?.kind === 'boathouse') {
        ch.pier.restored = restored;
      }
    }
  }

  public shiftForWrap(shiftX: number, shiftZ: number): void {
    for (const wl of this.wishLanterns) {
      wl.x += shiftX;
      wl.z += shiftZ;
      if (wl.orbitTarget) {
        wl.orbitTarget.x += shiftX;
        wl.orbitTarget.z += shiftZ;
      }
    }
    for (const koi of this.goldenKoi) {
      koi.x += shiftX;
      koi.z += shiftZ;
    }
    for (const bird of this.ambientBirds) {
      bird.x += shiftX;
      bird.z += shiftZ;
    }
  }

  /** Spawns a serene golden koi gliding alongside the skiff for stillness/rain encounters. */
  public spawnGoldenKoi(boatX: number, boatZ: number): void {
    if (this.goldenKoi.length >= 2) {
      const oldest = this.goldenKoi.shift();
      oldest?.glow.destroy();
    }
    const angle = Math.random() * Math.PI * 2;
    // Soft additive golden aura riding just beneath the koi on the water surface
    const glow = new Sprite(this.glowPoolTex);
    glow.anchor.set(0.5);
    glow.blendMode = 'add';
    glow.tint = 0xffc46a;
    glow.scale.set(0.68, 0.4);
    glow.alpha = 0;
    this.surfaceLayer.addChildAt(glow, 0);
    this.goldenKoi.push({
      x: boatX + Math.cos(angle) * 58,
      z: boatZ + Math.sin(angle) * 44,
      vx: Math.cos(angle + 1.4) * 18,
      vz: Math.sin(angle + 1.4) * 14,
      age: 0,
      maxAge: 11,
      phase: Math.random() * Math.PI * 2,
      glow,
    });
  }

  /** Guides the nearest free dragonfly to perch smoothly on the boat's bow during stillness. */
  public triggerStillnessDragonfly(boatX: number, boatZ: number, boatFacing: number): boolean {
    const bowX = boatX + boatFacing * 40;
    const bowZ = boatZ - 2;
    for (const ch of this.chunks.values()) {
      for (const df of ch.dragonflies) {
        if (df.state === 'perched') return false;
      }
    }
    let nearest: Dragonfly | null = null;
    let bestDist = 420;
    for (const ch of this.chunks.values()) {
      for (const df of ch.dragonflies) {
        const d = Math.hypot(df.x - bowX, df.z - bowZ);
        if (d < bestDist) {
          bestDist = d;
          nearest = df;
        }
      }
    }
    if (!nearest) return false;
    nearest.state = 'glide';
    nearest.landingPadIndex = -1;
    nearest.targetX = bowX;
    nearest.targetZ = bowZ;
    nearest.perchCooldown = 0;
    nearest.stateTimer = 5.0;
    return true;
  }

  /** Anchors a drifting wish lantern into a calm circular orbit around an altar or stump. */
  public orbitWishLantern(wl: WishLantern, centerX: number, centerZ: number): void {
    if (wl.orbitTarget) return;
    wl.orbitTarget = {
      x: centerX,
      z: centerZ,
      angle: Math.atan2(wl.z - centerZ, wl.x - centerX),
    };
  }

  public getNearestUnlitLantern(wx: number, wz: number): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null;
    let bestDist = Number.POSITIVE_INFINITY;
    for (const ch of this.chunks.values()) {
      if (ch.lantern.lit) continue;
      const d = Math.hypot(ch.lantern.x - wx, ch.lantern.z - wz);
      if (d < bestDist) {
        bestDist = d;
        best = { x: ch.lantern.x, z: ch.lantern.z };
      }
    }
    return best;
  }

  public getNearbySignatureProp(
    wx: number,
    wz: number,
    maxDist = 175,
  ): {
    type: SignaturePropType;
    canonKey: string;
    x: number;
    z: number;
    dist: number;
  } | null {
    let best: {
      type: SignaturePropType;
      canonKey: string;
      x: number;
      z: number;
      dist: number;
    } | null = null;
    for (const ch of this.chunks.values()) {
      const prop = ch.signatureProp;
      if (!prop) continue;
      const dist = Math.hypot(prop.x - wx, prop.z - wz);
      if (dist <= maxDist && (!best || dist < best.dist)) {
        best = { type: prop.type, canonKey: ch.canonKey, x: prop.x, z: prop.z, dist };
      }
    }
    return best;
  }

  public getNearbySignatureProps(wx: number, wz: number, maxDist = 260): NearbySignaturePropInfo[] {
    const out: NearbySignaturePropInfo[] = [];
    for (const ch of this.chunks.values()) {
      const prop = ch.signatureProp;
      if (!prop) continue;
      if (Math.hypot(prop.x - wx, prop.z - wz) <= maxDist) {
        out.push({
          type: prop.type,
          x: prop.x,
          z: prop.z,
          biomeId: ch.biome.id,
          chunkKey: ch.canonKey,
        });
      }
    }
    return out;
  }

  public getNearestSanctuaryInfo(
    wx: number,
    wz: number,
    maxDist = 480,
  ): NearbySanctuaryInfo | null {
    let best: NearbySanctuaryInfo | null = null;
    let bestDist = maxDist;
    for (const ch of this.chunks.values()) {
      const d = Math.hypot(ch.lantern.x - wx, ch.lantern.z - wz);
      if (d <= bestDist) {
        bestDist = d;
        best = {
          id: ch.lantern.id,
          x: ch.lantern.x,
          z: ch.lantern.z,
          biomeId: ch.biome.id,
        };
      }
    }
    return best;
  }

  /** Ratio (0..1) of lit Shrines in the given Water relative to its awakening threshold. */
  public getWaterAwakeningRatio(biomeId: BiomeId): number {
    const threshold = Math.max(1, getWaterAwakeningThreshold(biomeId));
    const chunks = getWaterChunks(biomeId);
    let litCount = 0;
    for (const c of chunks) {
      if (this.litSanctuaries.has(`lan:${c.cx},${c.cz}`)) {
        litCount++;
      }
    }
    return clamp(litCount / threshold, 0, 1);
  }

  /** Finds the nearest unawakened Water's centroid using toroidal distance. */
  public getNearestDarkenedWaterCenter(
    fromX: number,
    fromZ: number,
    awakenedWaters: readonly BiomeId[],
  ): { x: number; z: number; biomeId: BiomeId } | null {
    const awakenedSet = new Set<BiomeId>(awakenedWaters);
    const allBiomes: BiomeId[] = [
      'lantern_cove',
      'whispering_reeds',
      'mossy_shallows',
      'willow_drift',
      'lotus_basin',
      'silver_bend',
      'quiet_marsh',
      'dragonfly_reach',
      'moonlit_inlet',
      'cattail_hollow',
    ];
    let best: { x: number; z: number; biomeId: BiomeId; dist: number } | null = null;
    for (const biomeId of allBiomes) {
      if (awakenedSet.has(biomeId)) continue;
      const chunks = getWaterChunks(biomeId);
      if (chunks.length === 0) continue;
      // Anchor to the first chunk and average unwrapped toroidal offsets for a true centroid
      const refX = (chunks[0].cx + 0.5) * CHUNK_SIZE;
      const refZ = (chunks[0].cz + 0.5) * CHUNK_SIZE;
      let sumDx = 0;
      let sumDz = 0;
      for (const c of chunks) {
        const cx = (c.cx + 0.5) * CHUNK_SIZE;
        const cz = (c.cz + 0.5) * CHUNK_SIZE;
        sumDx += toroidalDeltaX(refX, cx);
        sumDz += toroidalDeltaZ(refZ, cz);
      }
      const centerX = refX + sumDx / chunks.length;
      const centerZ = refZ + sumDz / chunks.length;
      const dist = toroidalDistance(fromX, fromZ, centerX, centerZ);
      if (!best || dist < best.dist) {
        best = { x: centerX, z: centerZ, biomeId, dist };
      }
    }
    return best ? { x: best.x, z: best.z, biomeId: best.biomeId } : null;
  }

  /** True when the boat is within 145u of any lit Shrine or any Mooring Pier. */
  public isNearLanternRefillPoint(boatX: number, boatZ: number): boolean {
    for (const ch of this.chunks.values()) {
      if (ch.lantern.lit && Math.hypot(ch.lantern.x - boatX, ch.lantern.z - boatZ) <= 145) {
        return true;
      }
      if (ch.pier && Math.hypot(ch.pier.x - boatX, ch.pier.z - boatZ) <= 145) {
        return true;
      }
    }
    return false;
  }

  /** Returns the nearest fixed world instrument (pier sundial or shrine weather vane) within 140u. */
  public getNearbyWorldInstrument(
    boatX: number,
    boatZ: number,
  ): { kind: 'sundial' | 'weather_vane'; x: number; z: number; biomeId: BiomeId } | null {
    let best: {
      kind: 'sundial' | 'weather_vane';
      x: number;
      z: number;
      biomeId: BiomeId;
      dist: number;
    } | null = null;
    for (const ch of this.chunks.values()) {
      if (
        ch.pier &&
        ch.pier.kind === 'outpost' &&
        ch.pier.hasSundial &&
        hasPierSundial(ch.cx, ch.cz)
      ) {
        const d = Math.hypot(ch.pier.x - boatX, ch.pier.z - boatZ);
        if (d <= 140 && (!best || d < best.dist)) {
          best = {
            kind: 'sundial',
            x: ch.pier.x,
            z: ch.pier.z,
            biomeId: ch.biome.id,
            dist: d,
          };
        }
      }
      const isWaterAwakened =
        this.activeAwakenedWaters.has(ch.biome.id) || this.getWaterAwakeningRatio(ch.biome.id) >= 1;
      const vaneActive =
        ch.lantern.hasWeatherVane &&
        hasFixedWeatherVane(ch.cx, ch.cz) &&
        (Boolean(ch.lantern.weatherVaneGfx?.visible) ||
          this.lastShowWeatherVanes ||
          isWaterAwakened);
      if (vaneActive) {
        const vx = ch.lantern.x + 28;
        const vz = ch.lantern.z - 6;
        const d = Math.hypot(vx - boatX, vz - boatZ);
        if (d <= 140 && (!best || d < best.dist)) {
          best = {
            kind: 'weather_vane',
            x: vx,
            z: vz,
            biomeId: ch.biome.id,
            dist: d,
          };
        }
      }
    }
    return best ? { kind: best.kind, x: best.x, z: best.z, biomeId: best.biomeId } : null;
  }

  /**
   * Returns up to 48 nearby world-space anchors (lit Shrines, reed beds, willow canopies,
   * and island banks) within 900u of the boat so world-space fireflies drift around living landmarks.
   */
  public getFireflyAnchors(boatX: number, boatZ: number): FireflyAnchor[] {
    const maxDist = 900;
    const candidates: { anchor: FireflyAnchor; score: number }[] = [];

    const consider = (
      x: number,
      z: number,
      kind: FireflyAnchor['kind'],
      priorityBias: number,
    ): void => {
      const dist = Math.hypot(x - boatX, z - boatZ);
      if (dist <= maxDist) {
        candidates.push({
          anchor: { x, z, kind },
          score: dist - priorityBias,
        });
      }
    };

    for (const ch of this.chunks.values()) {
      if (ch.lantern.lit) {
        consider(ch.lantern.x, ch.lantern.z, 'shrine', 260);
      }
      if (ch.signatureProp?.type === 'willow_canopy') {
        consider(ch.signatureProp.x, ch.signatureProp.z, 'willow', 210);
      }
      for (const reed of ch.reeds) {
        consider(reed.x, reed.z, 'reed', 20);
      }
      for (const isl of ch.islands) {
        consider(isl.x, isl.z, 'bank', 45);
      }
      if (ch.pier?.kind === 'boathouse') {
        consider(BOATHOUSE_LAYOUT.isletX, BOATHOUSE_LAYOUT.isletZ, 'bank', 60);
      }
    }

    candidates.sort((a, b) => a.score - b.score);
    const limit = Math.min(48, candidates.length);
    const out: FireflyAnchor[] = new Array(limit);
    for (let i = 0; i < limit; i++) {
      out[i] = candidates[i].anchor;
    }
    return out;
  }

  /** Exposes current canonical Heron boardwalk puzzle state for mission checks. */
  public getHeronPuzzleState(): HeronPuzzleState {
    return {
      heronState: this.lastHeronPuzzleState.heronState,
      heronWatching: this.lastHeronPuzzleState.heronWatching,
      flushed: this.lastHeronPuzzleState.flushed,
      spans: this.lastHeronPuzzleState.spans.map((s) => ({ x: s.x, z: s.z })),
    };
  }

  /** Deterministic world position for the glowing target lily cluster ~210u from a sun_cairn. */
  public getSunCairnClusterPos(cx: number, cz: number): { x: number; z: number } {
    const cairn = getChunkSignaturePropWorldPos(cx, cz);
    const angle = Math.atan2(0.42, 0.91);
    return {
      x: cairn.x + Math.cos(angle) * 210,
      z: cairn.z + Math.sin(angle) * 210,
    };
  }

  public setLotusTriangleLit(lit: readonly [boolean, boolean, boolean]): void {
    this.lotusTriangleLit = [lit[0], lit[1], lit[2]];
  }

  public hydrateBloomedLotuses(ids: readonly string[]): void {
    this.bloomedLotusIds.clear();
    for (const id of ids) {
      this.bloomedLotusIds.add(id);
    }
    for (const ch of this.chunks.values()) {
      const prop = ch.signatureProp;
      if (prop && prop.type === 'giant_lotus_altar' && this.bloomedLotusIds.has(ch.canonKey)) {
        prop.lotusAwakenedCount = 5;
      }
    }
  }

  public setFinalePlinthsLit(lit: readonly [boolean, boolean, boolean]): void {
    this.finalePlinthsLit = [lit[0], lit[1], lit[2]];
    for (let i = 0; i < 3; i++) {
      if (!lit[i]) this.finalePlinthLitFired[i] = false;
    }
  }

  /** Gates spawning of Finale Bottle #10 (`bottle_02_bells`) beside the restored Boathouse slip. */
  public setFinaleBottleUnlocked(unlocked: boolean): void {
    this.finaleBottleUnlocked = unlocked;
    if (!unlocked) {
      for (const ch of this.chunks.values()) {
        if (ch.driftBottle?.id === 'bottle_02_bells') {
          this.disposeDriftBottleActor(ch.driftBottle);
          ch.driftBottle = undefined;
        }
      }
      return;
    }
    if (this.collectedBottles.has('bottle_02_bells')) return;
    for (const ch of this.chunks.values()) {
      if (ch.canonicalCx === 0 && ch.canonicalCz === 0 && !ch.driftBottle) {
        const ox = ch.cx * CHUNK_SIZE;
        const oz = ch.cz * CHUNK_SIZE;
        ch.driftBottle = this.createDriftBottleActor(
          'bottle_02_bells',
          ox - 110,
          oz - 120,
          1.15,
          ch.biome.id,
        );
      }
    }
  }

  /** Awakens one concentric lotus bud near (wx, wz) inside Lotus Basin; returns bloom info. */
  public awakenLotusBudNear(
    wx: number,
    wz: number,
    radius = 165,
  ): {
    id: string;
    canonKey: string;
    count: number;
    newlyBloomed: boolean;
    x: number;
    z: number;
  } | null {
    for (const ch of this.chunks.values()) {
      const prop = ch.signatureProp;
      if (!prop || prop.type !== 'giant_lotus_altar') continue;
      if (Math.hypot(prop.x - wx, prop.z - wz) <= radius) {
        const prev = prop.lotusAwakenedCount ?? 0;
        if (prev < 5) {
          prop.lotusAwakenedCount = prev + 1;
          const newlyBloomed = prop.lotusAwakenedCount === 5;
          if (newlyBloomed) {
            this.bloomedLotusIds.add(ch.canonKey);
          }
          return {
            id: ch.canonKey,
            canonKey: ch.canonKey,
            count: prop.lotusAwakenedCount,
            newlyBloomed,
            x: prop.x,
            z: prop.z,
          };
        }
        return {
          id: ch.canonKey,
          canonKey: ch.canonKey,
          count: 5,
          newlyBloomed: false,
          x: prop.x,
          z: prop.z,
        };
      }
    }
    return null;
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
          biomeId: pier.biomeId,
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
      id: this.nextWishLanternId++,
      x: wx,
      z: wz,
      releasedX: wx,
      releasedZ: wz,
      hullTouched: false,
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

  /**
   * Renders the reactive upper sky canopy (~54px tall, modulated by TimeOfDay, WeatherMode,
   * and Water awakening) transitioning cleanly into the hand-inked distant shoreline silhouette.
   */
  public renderHorizon(
    nowSec: number,
    camX: number,
    viewW: number,
    palette: PondPalette,
    weather: WeatherMode = 'still',
    timeOfDay: TimeOfDay = 'dusk',
    awakeningRatio = 1,
  ): void {
    const g = this.horizonGfx;
    g.clear();
    const safeW = Math.max(1, viewW);
    const awake = clamp(awakeningRatio, 0, 1);
    const dormant = 1 - awake;
    const bankHex = rgbToHex(palette.horizonBank);
    const rimHex = rgbToHex(palette.horizonRim);
    const parallaxX = camX * 0.14;
    const skyParallaxX = camX * 0.04;
    const shoreBaseY = 60;

    // 1. Reactive upper sky canopy (~54px tall -> transitions cleanly behind distant bank)
    let skyTop: RGB = [...palette.skyTop];
    let skyHorizon: RGB = [...palette.skyHorizon];
    let cloudRgb: RGB = [...palette.cloudTint];

    // Dormant Waters carry a subtle cool overcast mute until awakened
    if (dormant > 0.01) {
      const overcastSlate: RGB = [66, 78, 90];
      skyTop = lerpRgb(skyTop, overcastSlate, dormant * 0.26);
      skyHorizon = lerpRgb(skyHorizon, [118, 132, 142], dormant * 0.24);
      cloudRgb = lerpRgb(cloudRgb, [154, 166, 174], dormant * 0.28);
    }

    // Weather sky tinting
    if (weather === 'mist') {
      skyTop = lerpRgb(skyTop, [148, 162, 172], 0.34);
      skyHorizon = lerpRgb(skyHorizon, [196, 206, 212], 0.44);
      cloudRgb = lerpRgb(cloudRgb, [218, 226, 230], 0.5);
    } else if (weather === 'rain') {
      skyTop = lerpRgb(skyTop, [28, 36, 48], 0.56);
      skyHorizon = lerpRgb(skyHorizon, [64, 78, 92], 0.48);
      cloudRgb = lerpRgb(cloudRgb, [84, 98, 114], 0.62);
    }

    const skyFillBottom = shoreBaseY + 10;
    const bandCount = 10;
    const bandH = skyFillBottom / bandCount;
    for (let i = 0; i < bandCount; i++) {
      const t = (i + 0.5) / bandCount;
      // Smooth non-linear sky wash so horizon glow feels warm and painterly
      const eased = t * t * (3 - 2 * t);
      const col = rgbToHex(lerpRgb(skyTop, skyHorizon, eased));
      g.rect(0, i * bandH, safeW, bandH + 1).fill(col);
    }

    // Hour-specific sky luminescence & celestial accents
    const weatherVeil = weather === 'rain' ? 0.35 : weather === 'mist' ? 0.55 : 1.0;
    if (timeOfDay === 'dawn') {
      // Soft rose-apricot sunrise glow just above the distant trees
      g.rect(0, 32, safeW, 26).fill({ color: 0xf0ad8c, alpha: 0.24 * weatherVeil });
      g.ellipse(safeW * 0.52, 52, safeW * 0.34, 18).fill({
        color: 0xffd1b2,
        alpha: 0.22 * weatherVeil,
      });
    } else if (timeOfDay === 'jade') {
      // Bright luminous sky-blue/emerald midday wash near the horizon
      g.rect(0, 26, safeW, 30).fill({ color: 0xc2ebe0, alpha: 0.16 * weatherVeil });
    } else if (timeOfDay === 'dusk') {
      // Rich burnt-amber sunset band glowing low over the treeline
      g.rect(0, 34, safeW, 26).fill({ color: 0xe48046, alpha: 0.28 * weatherVeil });
      g.ellipse(safeW * 0.46, 54, safeW * 0.38, 17).fill({
        color: 0xf7b26b,
        alpha: 0.24 * weatherVeil,
      });
    } else {
      // Midnight deep indigo + subtle twinkling upper stars + delicate crescent moon-glint
      const starStep = 130;
      const firstStar = Math.floor(skyParallaxX / starStep) - 1;
      const lastStar = Math.ceil((skyParallaxX + safeW) / starStep) + 1;
      for (let idx = firstStar; idx <= lastStar; idx++) {
        const h1 = Math.sin(idx * 127.1 + 19.3) * 43758.5453;
        const f1 = h1 - Math.floor(h1);
        const h2 = Math.sin(idx * 269.5 + 7.1) * 43758.5453;
        const f2 = h2 - Math.floor(h2);
        const sx = idx * starStep + f1 * 105 - skyParallaxX;
        if (sx < 8 || sx > safeW - 8) continue;
        const sy = 5 + f2 * 28;
        const twinkle = 0.4 + Math.sin(nowSec * (1.8 + f1 * 2.2) + idx) * 0.35;
        g.circle(sx, sy, 0.9 + f2 * 0.7).fill({
          color: 0xeef5ff,
          alpha: twinkle * 0.65 * weatherVeil,
        });
      }
      // Subtle crescent moon-glint
      const moonSpan = Math.max(960, safeW + 180);
      const rawMoonX =
        ((((safeW * 0.74 - skyParallaxX * 0.35) % moonSpan) + moonSpan) % moonSpan) - 60;
      const moonY = 20;
      if (rawMoonX > -24 && rawMoonX < safeW + 24) {
        g.circle(rawMoonX, moonY, 15).fill({ color: 0xcbe0f8, alpha: 0.1 * weatherVeil });
        g.circle(rawMoonX, moonY, 8.5).fill({ color: 0xe6f2ff, alpha: 0.16 * weatherVeil });
        g.circle(rawMoonX, moonY, 5.2).fill({ color: 0xf4f7ff, alpha: 0.86 * weatherVeil });
        g.circle(rawMoonX + 2.3, moonY - 1.0, 4.7).fill({
          color: rgbToHex(lerpRgb(skyTop, skyHorizon, 0.32)),
          alpha: 0.96,
        });
      }
    }

    // Weather-driven clouds, storm banks, wispy breeze ribbons & mist veils
    const cloudHex = rgbToHex(cloudRgb);
    if (weather === 'rain') {
      // Heavy dark slate storm cloud banks rolling across upper sky
      const stormDrift = nowSec * 11 + skyParallaxX;
      const stormStep = 175;
      const sStart = Math.floor(stormDrift / stormStep) - 1;
      const sEnd = Math.ceil((stormDrift + safeW) / stormStep) + 1;
      for (let i = sStart; i <= sEnd; i++) {
        const h = Math.sin(i * 53.7) * 43758.5453;
        const f = h - Math.floor(h);
        const cx = i * stormStep + f * 75 - stormDrift;
        const cy = 12 + f * 18;
        const rx = 56 + f * 38;
        const ry = 10 + f * 6;
        g.ellipse(cx, cy, rx, ry).fill({ color: 0x24303e, alpha: 0.62 });
        g.ellipse(cx + 22, cy + 5, rx * 0.72, ry * 0.72).fill({ color: 0x354556, alpha: 0.54 });
      }
    } else if (weather === 'breeze') {
      // Airy wispy drifting cloud ribbons pulled swiftly across the sky
      const breezeDrift = nowSec * 18 + skyParallaxX;
      const wispStep = 210;
      const wStart = Math.floor(breezeDrift / wispStep) - 1;
      const wEnd = Math.ceil((breezeDrift + safeW) / wispStep) + 1;
      for (let i = wStart; i <= wEnd; i++) {
        const h = Math.sin(i * 77.3) * 43758.5453;
        const f = h - Math.floor(h);
        const sx = i * wispStep + f * 90 - breezeDrift;
        const sy = 11 + f * 26;
        const len = 68 + f * 58;
        g.moveTo(sx, sy)
          .quadraticCurveTo(sx + len * 0.45, sy - 4.5, sx + len, sy - 1)
          .stroke({ width: 3.4, color: cloudHex, alpha: 0.3, cap: 'round' });
        g.moveTo(sx + 14, sy + 4.5)
          .quadraticCurveTo(sx + len * 0.55, sy + 1.5, sx + len * 0.9, sy + 4)
          .stroke({ width: 2.0, color: cloudHex, alpha: 0.22, cap: 'round' });
      }
    } else {
      // Soft drifting watercolor cloud puffs (prominent in Jade/Dawn/Dusk, hushed at Midnight)
      const cloudBaseAlpha =
        timeOfDay === 'jade'
          ? 0.44
          : timeOfDay === 'dawn'
            ? 0.34
            : timeOfDay === 'dusk'
              ? 0.32
              : 0.14;
      const cloudDrift = nowSec * 4.5 + skyParallaxX;
      const cStep = 230;
      const cStart = Math.floor(cloudDrift / cStep) - 1;
      const cEnd = Math.ceil((cloudDrift + safeW) / cStep) + 1;
      for (let i = cStart; i <= cEnd; i++) {
        const h = Math.sin(i * 41.9) * 43758.5453;
        const f = h - Math.floor(h);
        if (f < 0.22 && timeOfDay !== 'jade') continue;
        const cx = i * cStep + f * 95 - cloudDrift;
        const cy = 15 + f * 20;
        const rx = 38 + f * 30;
        const ry = 7.5 + f * 4.5;
        g.ellipse(cx, cy, rx, ry).fill({ color: cloudHex, alpha: cloudBaseAlpha });
        g.ellipse(cx + rx * 0.42, cy + 2.2, rx * 0.62, ry * 0.72).fill({
          color: cloudHex,
          alpha: cloudBaseAlpha * 0.78,
        });
        g.ellipse(cx - rx * 0.36, cy + 2.6, rx * 0.54, ry * 0.68).fill({
          color: cloudHex,
          alpha: cloudBaseAlpha * 0.72,
        });
      }
    }

    // Silver overcast veil hugging the low horizon during Mist
    if (weather === 'mist') {
      g.rect(0, 26, safeW, 34).fill({ color: 0xc8d4da, alpha: 0.24 });
      for (let m = 0; m < 4; m++) {
        const mx = ((nowSec * 8 + m * 310) % (safeW + 320)) - 160;
        g.ellipse(mx, 44 + (m % 2) * 5, 130, 9).fill({ color: 0xdfe7ea, alpha: 0.24 });
      }
    }

    // 2. Crisp hand-inked distant shoreline silhouette right beneath the sky band
    const sampleY = (sx: number): number => {
      const wx = sx + parallaxX;
      return (
        shoreBaseY +
        Math.sin(wx * 0.0055) * 5.2 +
        Math.sin(wx * 0.014 + 1.4) * 2.2 +
        Math.cos(wx * 0.0026) * 2.8
      );
    };
    const sampleBankTopY = (sx: number): number => {
      const wx = sx + parallaxX;
      const ridge =
        11.5 +
        Math.sin(wx * 0.0085 + 0.7) * 4.4 +
        Math.cos(wx * 0.021 + 2.1) * 2.4 +
        Math.sin(wx * 0.0034) * 2.6;
      return sampleY(sx) - Math.max(6, ridge);
    };

    g.moveTo(0, sampleBankTopY(0));
    for (let sx = 24; sx <= safeW + 24; sx += 24) {
      g.lineTo(sx, sampleBankTopY(sx));
    }
    for (let sx = safeW + 24; sx >= 0; sx -= 24) {
      g.lineTo(sx, sampleY(sx));
    }
    g.closePath().fill(bankHex);

    // Crisp cream-white hand-inked shoreline edge
    g.moveTo(0, sampleY(0));
    for (let sx = 24; sx <= safeW + 24; sx += 24) {
      g.lineTo(sx, sampleY(sx));
    }
    g.stroke({ width: 1.45, color: rimHex, alpha: 0.78 });

    // Subtle soft water ripple right under the distant bank
    g.moveTo(0, sampleY(0) + 6);
    for (let sx = 32; sx <= safeW + 32; sx += 32) {
      g.lineTo(sx, sampleY(sx) + 6 + Math.sin(nowSec * 0.8 + sx * 0.03) * 0.8);
    }
    g.stroke({ width: 0.9, color: rgbToHex(palette.waveStroke), alpha: 0.35 });

    // Sparse delicate grass tufts along the upper bank (reacting to wind/weather)
    const swayFreq = weather === 'breeze' ? 3.2 : weather === 'rain' ? 2.6 : 1.4;
    const swayAmp = weather === 'breeze' ? 3.4 : weather === 'rain' ? 2.4 : 1.6;
    const step = 190;
    const firstIdx = Math.floor(parallaxX / step) - 1;
    const lastIdx = Math.ceil((parallaxX + safeW) / step) + 1;
    for (let idx = firstIdx; idx <= lastIdx; idx++) {
      const hash = Math.sin(idx * 91.7) * 43758.5453;
      const frac = hash - Math.floor(hash);
      if (frac < 0.38) continue;
      const sx = idx * step + frac * 110 - parallaxX;
      if (sx < -20 || sx > safeW + 20) continue;
      const sy = sampleY(sx) - 1;
      const sway = Math.sin(nowSec * swayFreq + idx) * swayAmp;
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
    onDiscoverArea: (biomeId: BiomeId) => void,
    streamView?: ChunkStreamView,
  ): void {
    const pcx = Math.floor(boatX / CHUNK_SIZE);
    const pcz = Math.floor(boatZ / CHUNK_SIZE);
    const { load, keep } = computeChunkCoverage(boatX, boatZ, streamView);

    // Keep the existing 3x3 boat neighborhood and expand to cover the zoomed viewport.
    for (let cz = load.minCz; cz <= load.maxCz; cz++) {
      for (let cx = load.minCx; cx <= load.maxCx; cx++) {
        const topo = resolveChunkTopology(cx, cz);
        if (!this.chunks.has(topo.renderKey)) {
          const ch = this.generateChunk(topo, rapier, physicsWorld);
          this.chunks.set(topo.renderKey, ch);
        }
      }
    }

    const boatTopo = resolveChunkTopology(pcx, pcz);
    if (!this.discovered.has(boatTopo.canonKey)) {
      this.discovered.add(boatTopo.canonKey);
      const ch = this.chunks.get(boatTopo.renderKey);
      if (ch) onDiscoverArea(ch.biomeId);
    }

    // Retain the existing 2-ring boat history plus viewport hysteresis before unloading.
    for (const [key, ch] of this.chunks.entries()) {
      if (ch.cx < keep.minCx || ch.cx > keep.maxCx || ch.cz < keep.minCz || ch.cz > keep.maxCz) {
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
      ch.signatureProp.surfaceGfx?.destroy();
      ch.signatureProp.airContainer?.destroy({ children: true });
      if (ch.signatureProp.extraContainers) {
        for (const extra of ch.signatureProp.extraContainers) {
          extra.container.destroy({ children: true });
        }
      }
      ch.signatureProp.lightPool?.destroy();
      if (physicsWorld) {
        for (const col of ch.signatureProp.colliders) {
          if (col.body) physicsWorld.removeRigidBody(col.body);
        }
      }
    }
    if (ch.pier) {
      ch.pier.container.destroy({ children: true });
      ch.pier.isletContainer?.destroy({ children: true });
      ch.pier.cabinContainer?.destroy({ children: true });
      ch.pier.slipGfx.destroy();
      ch.pier.lightPool.destroy();
      if (physicsWorld) {
        for (const col of ch.pier.colliders) {
          if (col.body) physicsWorld.removeRigidBody(col.body);
        }
      }
    }
    if (ch.driftBottle) {
      this.disposeDriftBottleActor(ch.driftBottle);
    }
  }

  private createDriftBottleActor(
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

    const upperMaskGfx = new Graphics().rect(-30, -34, 60, 38.5).fill(0xffffff);
    const lowerMaskGfx = new Graphics().rect(-30, 4.5, 60, 30).fill(0xffffff);
    upperWrap.mask = upperMaskGfx;
    lowerWrap.mask = lowerMaskGfx;

    // 5a. Soft caustic shoulder sparkle (replaces hard-edged geometric sheen)
    const glintWrap = new Container();
    const glintGfx = new Graphics();
    const glintMaskGfx = new Graphics().ellipse(0, -7, 18, 12).fill(0xffffff);
    glintWrap.addChild(glintGfx, glintMaskGfx);
    glintWrap.mask = glintMaskGfx;
    glintWrap.visible = false;

    // Procedural fallback if sprites have not loaded yet
    const fallbackGfx = new Graphics();
    drawProceduralBottle(fallbackGfx, 'sea-glass');

    rig.addChild(lowerWrap, upperWrap, glintWrap, fallbackGfx);
    // Waterline masks live in container-local coordinates so the water plane stays horizontal
    container.addChild(shadowGfx, hoverRingGfx, rig, meniscusGfx, upperMaskGfx, lowerMaskGfx);
    container.zIndex = Math.round(bz);
    this.entityLayer.addChild(container);

    const glow = new Sprite(this.glowPoolTex);
    glow.anchor.set(0.5);
    glow.blendMode = 'screen';
    glow.scale.set(0.62, 0.38);
    glow.alpha = 0.1;
    this.lightLayer.addChild(glow);

    const variant: BottleVisualVariant = biomeId === 'lantern_cove' ? 'amber-glass' : 'sea-glass';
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
      fallbackVariant: null,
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

  private syncDriftBottleVisual(db: DriftBottleActor): void {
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
    } else if (db.fallbackVariant !== db.variant) {
      drawProceduralBottle(db.fallbackGfx, db.variant);
      db.fallbackVariant = db.variant;
    }
  }

  private disposeDriftBottleActor(db: DriftBottleActor): void {
    if (db.bottleSprite.parent) db.bottleSprite.parent.mask = null;
    if (db.submergedSprite.parent) db.submergedSprite.parent.mask = null;
    if (db.glintGfx.parent) db.glintGfx.parent.mask = null;
    db.container.destroy({ children: true });
    db.glow.destroy();
  }

  private generateChunk(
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
      const lighter = this.noise2D((canonOx + localX) * 0.002, (canonOz + localZ) * 0.002) > 0;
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
      this.entityLayer.addChild(container);
      reeds.push({ x: rx, z: rz, bend: 0, bendVel: 0, stalks, rustleCooldown: 0, container, gfx });
    }

    // 5. Multi-tier stone tōrō lantern sanctuary with smooth continuous radial glow pool
    const lanX = lanPos.x;
    const lanZ = lanPos.z;
    const glow = new GlowFilter({ distance: 14, outerStrength: 0, color: 0xf2c27c });
    const lanContainer = new Container();
    const lanGfx = new Graphics();
    const lanBulbGfx = new Graphics();
    // Apply glow filter strictly to the lantern bulb — stone/metal frame stays crisp & unlit
    lanBulbGfx.filters = [glow];
    lanContainer.addChild(lanGfx);
    lanContainer.addChild(lanBulbGfx);

    const hasWeatherVane = hasFixedWeatherVane(canonicalCx, canonicalCz);
    let weatherVaneGfx: Graphics | undefined;
    if (hasWeatherVane) {
      weatherVaneGfx = new Graphics();
      weatherVaneGfx.position.set(28, -4);
      weatherVaneGfx.visible = false;
      lanContainer.addChild(weatherVaneGfx);
    }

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
      sigPos,
      canonicalCx,
      canonicalCz,
    );
    if (
      signatureProp &&
      signatureProp.type === 'giant_lotus_altar' &&
      this.bloomedLotusIds.has(canonKey)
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
    const bottlePlan = this.bottlePlanByChunk.get(canonKey);
    if (isOrigin && this.finaleBottleUnlocked && !this.collectedBottles.has('bottle_02_bells')) {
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
      !this.collectedBottles.has(bottlePlan.bottleId)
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
        lit: this.litSanctuaries.has(lanId),
        glowBoost: isOrigin ? 0.5 : 0,
        pitchIdx,
        shrineAct: getBiomeShrineAct(biome.id),
        stillnessT: 0,
        hasWeatherVane,
        body: lanBody,
        container: lanContainer,
        gfx: lanGfx,
        bulbGfx: lanBulbGfx,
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

  /** Direct click hit-testing against nearby wish lanterns (reclaim), stone lanterns, frogs, and fish. */
  public tryInteractAt(
    wx: number,
    wz: number,
    boatX: number,
    boatZ: number,
    cb: WorldCallbacks,
    hitScale = 1,
  ): boolean {
    const scale = Number.isFinite(hitScale) && hitScale > 0 ? hitScale : 1;

    // 0. Nearby drifting wish lantern click -> reclaim back into boat!
    for (let i = this.wishLanterns.length - 1; i >= 0; i--) {
      const wl = this.wishLanterns[i];
      if (
        Math.hypot(wx - wl.x, wz - wl.z) < 34 * scale &&
        Math.hypot(boatX - wl.x, boatZ - wl.z) < 135
      ) {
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
      if (Math.hypot(wx - lan.x, wz - lan.z) < 52 * scale) {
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
          if (Math.hypot(wx - fx, wz - fz) < (pad.r + 18) * scale) {
            this.triggerFrogLeap(pad, fx - wx, fz - wz, cb);
            return true;
          }
        }
      }

      // 3. Swimming fish click -> breach & splash
      for (const f of ch.fish) {
        if (!f.breaching && Math.hypot(wx - f.x, wz - f.z) < 42 * scale) {
          this.triggerFishBreach(f, cb);
          return true;
        }
      }
    }
    return false;
  }

  /** Water chime echoes off acoustic Shrines (within 220 * rangeMul) & startles fish into leaping. */
  public triggerChimeWave(wx: number, wz: number, cb: WorldCallbacks, rangeMul = 1.0): void {
    const echoRadius = 220 * rangeMul;
    for (const ch of this.chunks.values()) {
      const lan = ch.lantern;
      const dist = Math.hypot(lan.x - wx, lan.z - wz);
      if (lan.shrineAct === 'acoustic' && dist < echoRadius) {
        const delayMs = Math.round(clamp(dist * 1.4, 140, 720));
        setTimeout(() => {
          if (!this.chunks.has(ch.key)) return;
          for (const other of this.chunks.values()) {
            if (other.lantern.id === lan.id) {
              other.lantern.lit = true;
              other.lantern.glowBoost = 1.15;
            }
          }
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

  private collectDriftBottleActor(ch: PondChunk, cb: WorldCallbacks): void {
    const db = ch.driftBottle;
    if (!db) return;
    const { id } = db;
    const x = db.x + db.driftOx;
    const z = db.z + db.driftOz;
    this.collectedBottles.add(id);
    this.disposeDriftBottleActor(db);
    ch.driftBottle = undefined;
    for (const other of this.chunks.values()) {
      if (other.driftBottle?.id === id) {
        this.disposeDriftBottleActor(other.driftBottle);
        other.driftBottle = undefined;
      }
    }
    cb.onBottleCollected?.(id, x, z);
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
    horizonCamX = camX,
    fishVisibilityMul = 1.0,
    fishBreachFreqMul = 1.0,
    motorActive = false,
    cameraZoom = 1.0,
    options?: WorldFrameOptions,
  ): void {
    const weather: WeatherMode = options?.weather ?? 'still';
    const timeOfDay: TimeOfDay = options?.timeOfDay ?? 'dusk';
    const showWeatherVanes = options?.showWeatherVanes ?? false;
    this.lastShowWeatherVanes = showWeatherVanes;
    const mooredPierActive = options?.mooredPierActive ?? false;
    const jadeClarity = clamp(options?.jadeClarity ?? 0, 0, 1);
    const isSlackTide = options?.isSlackTide ?? false;
    const pulseBeatPhase = options?.pulseBeatPhase ?? nowSec * 1.4;
    const playerHull = options?.playerHull ?? 'skiff';
    const isDaylight = timeOfDay === 'dawn' || timeOfDay === 'jade';
    if (options?.boathouseRestored !== undefined) {
      this.boathouseRestored = options.boathouseRestored;
    }
    this.activeAwakenedWaters.clear();
    if (options?.awakenedWaters) {
      for (const b of options.awakenedWaters) {
        this.activeAwakenedWaters.add(b);
      }
    }

    const boatBiome = getBiomeAtWorld(boatX, boatZ);
    const horizonAwakeningRatio =
      options?.awakeningRatio !== undefined
        ? clamp(options.awakeningRatio, 0, 1)
        : this.activeAwakenedWaters.has(boatBiome.id)
          ? 1
          : this.getWaterAwakeningRatio(boatBiome.id);

    const boatSpeed = Math.hypot(boatVx, boatVz);
    const safeZoom = Math.max(0.25, cameraZoom);
    const worldViewW = viewW / safeZoom;
    const worldViewH = viewH / safeZoom;
    const alertMul = motorActive ? 2.2 : 1.0;
    const cullX = worldViewW * 0.65 + 160;
    const cullZ = (worldViewH * 0.65) / ISO_SQUASH + 200;
    const isVisible = (wx: number, wz: number): boolean =>
      Math.abs(wx - camX) < cullX && Math.abs(wz - camZ) < cullZ;

    // 1. Reactive upper sky canopy & distant shoreline + delicate hand-drawn water strokes
    this.renderHorizon(
      nowSec,
      horizonCamX,
      viewW,
      palette,
      weather,
      timeOfDay,
      horizonAwakeningRatio,
    );
    this.renderWaterStrokes(nowSec, camX, camZ, worldViewW, worldViewH, palette);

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
    const dormantMistRgb: RGB = [104, 122, 134];

    for (const ch of this.chunks.values()) {
      const isWaterAwakened =
        this.activeAwakenedWaters.has(ch.biome.id) || this.getWaterAwakeningRatio(ch.biome.id) >= 1;
      const chunkAwakeRatio = isWaterAwakened ? 1 : this.getWaterAwakeningRatio(ch.biome.id);
      const dormantFactor = clamp(1 - chunkAwakeRatio, 0, 1);
      const floraMute = dormantFactor * 0.24;
      const chMossHex = floraMute > 0.01 ? mixColor(mossHex, dormantMistRgb, floraMute) : mossHex;
      const chLilyHex = floraMute > 0.01 ? mixColor(lilyHex, dormantMistRgb, floraMute) : lilyHex;
      const chLilyHiHex =
        floraMute > 0.01 ? mixColor(lilyHiHex, dormantMistRgb, floraMute) : lilyHiHex;
      const chLotusHex =
        floraMute > 0.01 ? mixColor(lotusHex, dormantMistRgb, floraMute * 0.78) : lotusHex;
      const chReedHex = floraMute > 0.01 ? mixColor(reedHex, dormantMistRgb, floraMute) : reedHex;
      const chReedHiHex =
        floraMute > 0.01 ? mixColor(reedHiHex, dormantMistRgb, floraMute) : reedHiHex;

      // Subtle cool desaturated mist veil over dormant Waters (parts near lit Shrines / Wish Lanterns)
      if (dormantFactor > 0.05) {
        const cxMid = ch.cx * CHUNK_SIZE + CHUNK_SIZE * 0.5;
        const czMid = ch.cz * CHUNK_SIZE + CHUNK_SIZE * 0.5;
        if (isVisible(cxMid, czMid)) {
          const veilBase = (isDaylight ? 0.068 : 0.036) * dormantFactor;
          for (let m = 0; m < 2; m++) {
            const mx =
              cxMid + (m === 0 ? -155 : 165) + Math.sin(nowSec * 0.28 + ch.cx + m * 2.1) * 28;
            const mz =
              czMid + (m === 0 ? -115 : 125) + Math.cos(nowSec * 0.22 + ch.cz + m * 1.7) * 22;
            const nearLitShrine =
              ch.lantern.lit && Math.hypot(mx - ch.lantern.x, mz - ch.lantern.z) < 230;
            const nearWishLantern = this.wishLanterns.some(
              (wl) => Math.hypot(mx - wl.x, mz - wl.z) < 165,
            );
            if (nearLitShrine || nearWishLantern) continue;
            const mIso = worldToIso(mx, mz);
            sg.ellipse(mIso.x, mIso.y, 128, 56).fill({
              color: 0x7e95a4,
              alpha: veilBase,
            });
          }
        }
      }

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
        g.fill(chMossHex).stroke({ width: 1.1, color: INK, alpha: 0.55 });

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
            .stroke({ width: 1.25, color: chReedHiHex, cap: 'round' });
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
          if (pad.frog?.present && !pad.frog.leaping && d < (pad.r + 52) * alertMul) {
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
        g.closePath().fill(chLilyHex).stroke({ width: 1.25, color: INK });

        g.ellipse(
          -pad.r * 0.14,
          -pad.r * ISO_SQUASH * 0.12,
          pad.r * 0.52,
          pad.r * ISO_SQUASH * 0.44,
        ).fill({ color: chLilyHiHex, alpha: 0.34 });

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
              .fill(chLotusHex)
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
            .stroke({ width: 1.45, color: chReedHex, cap: 'round' });
          if (st.hasCattail) {
            g.moveTo(tipX, tipY - 2)
              .lineTo(tipX + (reed.bend + wind) * 0.05, tipY - 8)
              .stroke({ width: 0.95, color: chReedHiHex, cap: 'round' });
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
      const waterWildlifeScale = lerp(0.35, 1.0, chunkAwakeRatio);
      const isOpeningShrine = !lan.lit && ch.canonicalCx === 0 && ch.canonicalCz === 0;

      // Stage 2 Water Bell unlock callback when approaching Lantern Cove's canonical Shrine while unlit
      if (!this.firstShrineApproached && isOpeningShrine && dLan < 150) {
        this.firstShrineApproached = true;
        cb.onApproachedFirstShrine?.(lan.x, lan.z);
      }

      // Earned Stillness Shrine act: hold still (<12 u/s) within 145u for 2.5s
      if (!lan.lit && lan.shrineAct === 'stillness') {
        if (dLan < 145 && boatSpeed < 12) {
          lan.stillnessT = Math.min(2.5, lan.stillnessT + dt);
          if (lan.stillnessT >= 2.5) {
            for (const other of this.chunks.values()) {
              if (other.lantern.id === lan.id) {
                other.lantern.lit = true;
                other.lantern.glowBoost = 1.15;
                other.lantern.stillnessT = 2.5;
              }
            }
            this.litSanctuaries.add(lan.id);
            cb.onLanternLit(lan);
          }
        } else {
          lan.stillnessT = Math.max(0, lan.stillnessT - dt * 0.45);
        }
      }

      // Curated Scarcity: Weather-Vane only exists on the 3 landmark Shrines
      const vaneVisible =
        lan.hasWeatherVane &&
        hasFixedWeatherVane(ch.cx, ch.cz) &&
        (showWeatherVanes || isWaterAwakened);
      if (lan.weatherVaneGfx) {
        lan.weatherVaneGfx.visible = vaneVisible;
      }

      const prox = clamp(1 - dLan / 340, 0, 1);
      const hover =
        hoverWorld && Math.hypot(hoverWorld.x - lan.x, hoverWorld.z - lan.z) < 58 ? 0.58 : 0;
      const beckon = Math.max(prox * 0.52, hover);
      // Smooth, jitter-free breathing flicker
      const breath = 0.94 + Math.sin(nowSec * 2.1 + lan.x * 0.01) * 0.06;
      const invitePulse = 0.5 + Math.sin(nowSec * 1.9) * 0.5;
      const sunBreakActive = isDaylight && lan.lit;

      const lanVis = isVisible(lan.x, lan.z);
      lan.container.visible = lanVis;
      lan.lightPool.visible = lanVis && (lan.lit || beckon > 0.12 || isOpeningShrine);
      if (lanVis) {
        const iso = worldToIso(lan.x, lan.z);
        lan.container.position.set(iso.x, iso.y);
        lan.lightPool.position.set(iso.x, iso.y - 14);
        // Daylight golden sun-break pools part the overcast veil around lit Shrines
        if (sunBreakActive) {
          lan.lightPool.scale.set(2.85, 1.85);
          lan.lightPool.tint = timeOfDay === 'jade' ? 0xfff0b8 : 0xffe49e;
          const baseLitA = clamp((0.36 + lan.glowBoost * 0.22) * breath * lanternGlowMul, 0, 0.8);
          lan.lightPool.alpha = Math.max(baseLitA, 0.38 * breath);
        } else {
          lan.lightPool.scale.set(2.2, 1.45);
          lan.lightPool.tint = isOpeningShrine ? 0xffdf94 : lanHex;
          const baseAlpha = lan.lit
            ? clamp((0.34 + lan.glowBoost * 0.22) * breath * lanternGlowMul, 0, 0.78)
            : beckon * 0.18 * lanternGlowMul;
          lan.lightPool.alpha = isOpeningShrine
            ? Math.max(baseAlpha, (0.2 + invitePulse * 0.16) * Math.max(0.85, lanternGlowMul))
            : baseAlpha;
        }

        lan.glow.color = isOpeningShrine ? 0xffdf94 : lanHex;
        const baseGlow = lan.lit
          ? (2.1 + lan.glowBoost * 1.2) * breath * lanternGlowMul
          : beckon * 1.5 * lanternGlowMul;
        lan.glow.outerStrength = isOpeningShrine
          ? Math.max(baseGlow, (1.15 + invitePulse * 0.85) * Math.max(0.85, lanternGlowMul))
          : baseGlow;

        const g = lan.gfx;
        const bg = lan.bulbGfx;
        g.clear();
        bg.clear();

        // Warm golden sun-break surface shimmer around lit Shrines during Dawn / Jade
        if (sunBreakActive) {
          const sunR = 32 + Math.sin(nowSec * 1.6 + lan.x * 0.02) * 2.5;
          g.ellipse(0, 9, sunR, sunR * ISO_SQUASH).fill({
            color: 0xffe8a6,
            alpha: 0.14 * breath,
          });
          g.ellipse(0, 9, sunR * 0.65, sunR * 0.65 * ISO_SQUASH).stroke({
            width: 0.9,
            color: 0xfff2c2,
            alpha: 0.24 * breath,
          });
        }

        // Opening First Shrine Pulse (Lantern Cove (0, 0) while unlit): warm golden invitation halo
        if (isOpeningShrine) {
          const haloR = 28 + invitePulse * 7.5;
          g.ellipse(0, 8, 22 + invitePulse * 3, 9.5).fill({
            color: 0xf8d786,
            alpha: 0.13 + invitePulse * 0.1,
          });
          g.ellipse(0, 6, haloR, haloR * ISO_SQUASH).stroke({
            width: 1.45,
            color: 0xf6d478,
            alpha: 0.28 + invitePulse * 0.36,
          });
          const outerP = (nowSec * 0.55) % 1;
          const outerR = 26 + outerP * 22;
          g.ellipse(0, 6, outerR, outerR * ISO_SQUASH).stroke({
            width: 1.0,
            color: 0xffe8a6,
            alpha: (1 - outerP) * 0.42,
          });
        }

        // Diegetic unlit Shrine act halo cues (Acoustic / Offering / Stillness)
        if (!lan.lit) {
          const pulse = 0.5 + Math.sin(nowSec * 2.1 + lan.x * 0.02) * 0.5;
          if (lan.shrineAct === 'acoustic') {
            // Pale teal expanding chime arc hint
            const r = 22 + ((nowSec * 14) % 18);
            const a = clamp(1 - (r - 22) / 18, 0, 1) * (0.28 + beckon * 0.28);
            g.ellipse(0, 6, r, r * ISO_SQUASH).stroke({
              width: 1.05,
              color: 0xaad8d8,
              alpha: a,
            });
          } else if (lan.shrineAct === 'offering') {
            // Soft amber drifting ember ring hint
            g.ellipse(0, 6, 26 + pulse * 3, (26 + pulse * 3) * ISO_SQUASH).stroke({
              width: 1.0,
              color: lanHex,
              alpha: 0.22 + beckon * 0.24,
            });
            for (let k = 0; k < 3; k++) {
              const ang = nowSec * 0.65 + (k * Math.PI * 2) / 3;
              g.circle(Math.cos(ang) * 26, 6 + Math.sin(ang) * 26 * ISO_SQUASH, 1.8).fill({
                color: 0xffe4ad,
                alpha: 0.45 + pulse * 0.25,
              });
            }
          } else {
            // Stillness Shrine: calm concentric water ring + filling golden arc while holding still
            g.ellipse(0, 6, 24, 24 * ISO_SQUASH).stroke({
              width: 1.0,
              color: rippleHex,
              alpha: 0.22 + beckon * 0.22,
            });
            const pct = clamp(lan.stillnessT / 2.5, 0, 1);
            if (pct > 0.01) {
              const segs = Math.max(2, Math.round(pct * 24));
              g.moveTo(28, 6);
              for (let s = 1; s <= segs; s++) {
                const a = (s / 24) * Math.PI * 2 * (pct / (segs / 24));
                g.lineTo(Math.cos(a) * 28, 6 + Math.sin(a) * 28 * ISO_SQUASH);
              }
              g.stroke({ width: 2.0, color: 0xf4cf76, alpha: 0.85, cap: 'round' });
            }
          }
        }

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
        if (lan.lit || beckon > 0.1 || isOpeningShrine) {
          const bulbAlpha = lan.lit
            ? 0.92
            : Math.max(beckon * 0.5, isOpeningShrine ? 0.34 + invitePulse * 0.24 : 0);
          bg.roundRect(-4.2, -26.2, 8.4, 8.4, 2.2).fill({
            color: isOpeningShrine ? 0xffdfa0 : lanHex,
            alpha: bulbAlpha,
          });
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

        // Subtle hanging bronze bell & sparkling golden glint on the unlit Opening Shrine
        if (isOpeningShrine) {
          const bellX = 8.4;
          const bellY = -23.6;
          const bellSway = Math.sin(nowSec * 2.2) * 0.7;
          g.moveTo(8.2, -27.2)
            .lineTo(bellX + bellSway, bellY - 2.2)
            .stroke({ width: 0.9, color: INK });
          g.poly(
            [
              bellX - 1.6 + bellSway,
              bellY - 2.0,
              bellX + 1.6 + bellSway,
              bellY - 2.0,
              bellX + 2.5 + bellSway,
              bellY + 1.4,
              bellX - 2.5 + bellSway,
              bellY + 1.4,
            ],
            true,
          )
            .fill(0xd9ab54)
            .stroke({ width: 0.9, color: INK, join: 'round' });
          const glintSpark = (0.5 + Math.sin(nowSec * 2.7) * 0.5) ** 2.4;
          if (glintSpark > 0.08) {
            const gx = bellX + 0.6 + bellSway;
            const gy = bellY - 0.8;
            const arm = 2.6 + glintSpark * 4.2;
            g.circle(gx, gy, 2.2 + glintSpark * 1.8).fill({
              color: 0xffe9a3,
              alpha: 0.34 * glintSpark,
            });
            g.moveTo(gx - arm, gy)
              .lineTo(gx + arm, gy)
              .moveTo(gx, gy - arm)
              .lineTo(gx, gy + arm)
              .stroke({ width: 1.0, color: 0xfff8dc, alpha: 0.9 * glintSpark, cap: 'round' });
          }
        }

        // Fixed World Instrument: procedural oxidized-brass Shrine Weather-Vane
        if (lan.weatherVaneGfx && vaneVisible) {
          drawProceduralWeatherVane(lan.weatherVaneGfx, nowSec, lan.x, weather);
        }
      }

      // Readable silhouetted underwater pond fish & breaching arcs (scaled 35%->100% by Water awakening)
      for (const f of ch.fish) {
        f.phase += dt * 4.8 * (0.7 + waterWildlifeScale * 0.3);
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
            // Pitch naturally along the parabolic leap arc (nose up on ascent, nose down on dive)
            const arcPitch = (0.5 - p) * 1.15;
            const bAng = dir === 1 ? -arcPitch : Math.PI + arcPitch;
            const bca = Math.cos(bAng);
            const bsa = Math.sin(bAng);
            const bnx = -bsa * dir;
            const bny = bca * dir;
            const wag = Math.sin(p * Math.PI * 7) * 2.8;
            const sz = f.size * 1.08;

            // Shrinking water shadow directly beneath the leaping fish
            fg.ellipse(0, 2, sz * (1 - h / 82), sz * 0.32).fill({
              color: 0x060b10,
              alpha: 0.26 * (1 - h / 90),
            });

            // Forked vermilion tail fin flexing in mid-air
            const tBaseX = -bca * sz * 0.78;
            const tBaseY = -h - bsa * sz * 0.78;
            const tTipX = -bca * sz * 1.52 + bnx * wag * 0.45;
            const tTipY = -h - bsa * sz * 1.52 + bny * wag * 0.45;
            fg.moveTo(tBaseX, tBaseY)
              .lineTo(tTipX + bnx * 3.8, tTipY + bny * 3.8)
              .lineTo(tBaseX - bca * sz * 0.42, tBaseY - bsa * sz * 0.42)
              .lineTo(tTipX - bnx * 3.8, tTipY - bny * 3.8)
              .closePath()
              .fill(0xd96b48)
              .stroke({ width: 0.95, color: INK, join: 'round' });

            // Curved arched body silhouette with bright belly highlight & dorsal fin
            const noseX = bca * sz * 0.92;
            const noseY = -h + bsa * sz * 0.92;
            const backX = bnx * sz * 0.44;
            const backY = -h + bny * sz * 0.44;
            const bellyX = -bnx * sz * 0.38;
            const bellyY = -h - bny * sz * 0.38;
            fg.moveTo(noseX, noseY)
              .quadraticCurveTo(backX, backY, tBaseX, tBaseY)
              .quadraticCurveTo(bellyX, bellyY, noseX, noseY)
              .closePath()
              .fill(fishBreachHex)
              .stroke({ width: 1.2, color: INK, join: 'round' });
            // Eye
            fg.circle(
              bca * sz * 0.5 + bnx * sz * 0.08,
              -h + bsa * sz * 0.5 + bny * sz * 0.08,
              1.05,
            ).fill(INK);
          }
        } else {
          f.container.visible = false;
          const dx = f.x - boatX;
          const dz = f.z - boatZ;
          const dist = Math.hypot(dx, dz);
          f.nextJumpTimer -= dt;
          if (dist < 135 * alertMul && dist > 1) {
            f.vx += (dx / dist) * 115 * dt;
            f.vz += (dz / dist) * 85 * dt;
            if (dist < 82 * alertMul && Math.random() < dt * 1.8) {
              f.nextJumpTimer = 7 + Math.random() * 13;
              this.triggerFishBreach(f, cb);
            }
          } else {
            f.vx += ((f.homeX - f.x) * 0.14 + Math.cos(nowSec * 0.55 + f.phase * 0.1) * 14) * dt;
            f.vz += ((f.homeZ - f.z) * 0.14 + Math.sin(nowSec * 0.48 + f.phase * 0.1) * 10) * dt;
            // Occasional autonomous flip-flop breach while visible on the pond
            if (
              f.nextJumpTimer <= 0 &&
              isVisible(f.x, f.z) &&
              dist < 520 &&
              Math.random() < fishBreachFreqMul * waterWildlifeScale * 0.85
            ) {
              f.nextJumpTimer = (7 + Math.random() * 13) / Math.max(0.5, fishBreachFreqMul);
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

          // Draw articulated S-curve pond fish with pectoral fins, forked tail & wake shimmer
          if (isVisible(f.x, f.z)) {
            const iso = worldToIso(f.x, f.z);
            const ang = Math.atan2(f.vz * ISO_SQUASH, f.vx);
            const bodyAlpha = clamp(0.78 * fishVisibilityMul * waterWildlifeScale, 0.24, 0.94);
            drawArticulatedFish(sg, iso.x, iso.y, ang, f.size, f.phase * 1.35, {
              bodyColor: fishBodyHex,
              finColor: mixColor(fishBodyHex, palette.waveStroke, 0.28),
              outlineColor: rgbToHex(palette.waveStroke),
              outlineAlpha: 0.52 * waterWildlifeScale,
              bodyAlpha,
              finAlpha: bodyAlpha * 0.72,
              isKoi: false,
              rippleColor: rippleHex,
            });
          }
        }
      }

      // All 10 Biome Moments (living atmospheric spectacles in awakened Waters)
      if (
        isWaterAwakened &&
        isVisible(ch.cx * CHUNK_SIZE + CHUNK_SIZE * 0.5, ch.cz * CHUNK_SIZE + CHUNK_SIZE * 0.5)
      ) {
        const cxMid = ch.cx * CHUNK_SIZE + CHUNK_SIZE * 0.5;
        const czMid = ch.cz * CHUNK_SIZE + CHUNK_SIZE * 0.5;
        const midIso = worldToIso(cxMid, czMid);
        switch (ch.biome.id) {
          case 'silver_bend': {
            // Silver Surge shimmer streaks
            for (let s = 0; s < 3; s++) {
              const drift = ((nowSec * 36 + s * 160) % 480) - 240;
              sg.moveTo(midIso.x + drift - 28, midIso.y - 40 + s * 44)
                .lineTo(midIso.x + drift + 28, midIso.y - 44 + s * 44)
                .stroke({ width: 1.4, color: 0xd8eef5, alpha: 0.24, cap: 'round' });
            }
            break;
          }
          case 'cattail_hollow': {
            // Seed Drift cattail fluff in Breeze
            if (weather === 'breeze') {
              for (let k = 0; k < 4; k++) {
                const fx = midIso.x + (((nowSec * 28 + k * 140) % 520) - 260);
                const fy = midIso.y + Math.sin(nowSec * 1.4 + k * 2.1) * 48 + (k - 1.5) * 32;
                sg.circle(fx, fy, 2.2).fill({ color: 0xf6efe0, alpha: 0.36 });
              }
            }
            break;
          }
          case 'dragonfly_reach': {
            // Sunlit Glass dappled shafts
            for (let k = 0; k < 3; k++) {
              const sx = midIso.x + (k - 1) * 150 + Math.sin(nowSec * 0.4 + k) * 18;
              const sy = midIso.y + (k % 2 === 0 ? -24 : 34);
              sg.ellipse(sx, sy, 46, 20).fill({ color: 0xf6e6b8, alpha: 0.085 });
            }
            break;
          }
          case 'lotus_basin': {
            // Petal Tide concentric drifting petals
            for (let k = 0; k < 6; k++) {
              const a = nowSec * 0.14 + (k * Math.PI * 2) / 6;
              const rr = 140 + Math.sin(nowSec * 0.5 + k) * 28;
              sg.ellipse(
                midIso.x + Math.cos(a) * rr,
                midIso.y + Math.sin(a) * rr * ISO_SQUASH,
                4.2,
                2.0,
              ).fill({ color: lotusHex, alpha: 0.44 });
            }
            break;
          }
          default: {
            // Gentle awakened shimmer arc for Harbor Wake, Reed Chorus, Tidal Breath, Pebble Chorus, Rain Canopy, Patient Heron
            const rr = 82 + Math.sin(nowSec * 1.2 + ch.cx) * 14;
            sg.ellipse(midIso.x, midIso.y, rr, rr * ISO_SQUASH).stroke({
              width: 0.9,
              color: lanHex,
              alpha: 0.1,
            });
            break;
          }
        }
      }

      if (ch.signatureProp) {
        this.updateAndRenderSignatureProp(
          ch.signatureProp,
          dt,
          nowSec,
          boatX,
          boatZ,
          boatVx,
          boatVz,
          wake,
          isVisible(ch.signatureProp.x, ch.signatureProp.z),
          palette,
          lanternGlowMul,
          motorActive,
          cb,
          weather,
          timeOfDay,
          jadeClarity,
          isSlackTide,
          pulseBeatPhase,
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
          mooredPierActive,
          playerHull,
          timeOfDay,
        );
      }

      if (ch.driftBottle) {
        const db = ch.driftBottle;
        if (db.pickupState === 'collected') {
          db.container.visible = false;
          db.glow.visible = false;
          continue;
        }
        if (db.pickupState === 'lifting') {
          db.pickupProgress = Math.min(1, db.pickupProgress + dt / 0.85);
          if (db.pickupProgress >= 1) {
            this.collectDriftBottleActor(ch, cb);
            continue;
          }
        }

        const amber = resolveBottleVisualVariant(palette.name, ch.biomeId) === 'amber-glass';
        if ((db.variant === 'amber-glass') !== amber) {
          db.variant = amber ? 'amber-glass' : 'sea-glass';
        }
        this.syncDriftBottleVisual(db);

        // Coupled spring-pocket drift + boat-wake impulse coupling
        if (db.pickupState === 'floating') {
          const curBottleX = db.x + db.driftOx;
          const curBottleZ = db.z + db.driftOz;
          const relX = curBottleX - boatX;
          const relZ = curBottleZ - boatZ;
          const dist = Math.hypot(relX, relZ);
          const boatSpd = Math.hypot(boatVx, boatVz);
          if (dist > 0.5 && dist < 150 && boatSpd > 0.5) {
            const w = Math.max(0, 1 - dist / 150);
            const nx = relX / dist;
            const nz = relZ / dist;
            db.vx += nx * w * boatSpd * 0.18 * dt;
            db.vz += nz * w * boatSpd * 0.18 * dt;
            const cross = boatVx * relZ - boatVz * relX;
            const crossSign = cross >= 0 ? 1 : -1;
            db.angularVel += crossSign * w * boatSpd * 0.02 * dt;
          }
          // Soft spring-back toward its quiet pocket of water (k = 0.45)
          db.vx += -db.driftOx * 0.45 * dt;
          db.vz += -db.driftOz * 0.45 * dt;
          db.angularVel += -db.extraTilt * 0.9 * dt;
          const damping = 0.92 ** (Math.min(dt, 0.05) * 60);
          db.vx *= damping;
          db.vz *= damping;
          db.angularVel *= damping;
          db.driftOx += db.vx * dt;
          db.driftOz += db.vz * dt;
          db.extraTilt = clamp(db.extraTilt + db.angularVel * dt, -0.3, 0.3);

          // Clamp to a calm drift pocket and keep clear of solid shoals
          const driftLen = Math.hypot(db.driftOx, db.driftOz);
          if (driftLen > 44) {
            const k = 44 / driftLen;
            db.driftOx *= k;
            db.driftOz *= k;
            db.vx *= 0.5;
            db.vz *= 0.5;
          }
          if (driftLen > 0.01 || Math.abs(db.vx) > 0.01 || Math.abs(db.vz) > 0.01) {
            const bxNow = db.x + db.driftOx;
            const bzNow = db.z + db.driftOz;
            for (const otherChunk of this.chunks.values()) {
              for (const isl of otherChunk.islands) {
                const diX = bxNow - isl.x;
                const diZ = bzNow - isl.z;
                const di = Math.hypot(diX, diZ);
                const minClear = isl.r + 16;
                if (di < minClear && di > 0.01) {
                  const push = minClear - di;
                  db.driftOx += (diX / di) * push;
                  db.driftOz += (diZ / di) * push;
                  db.vx *= 0.5;
                  db.vz *= 0.5;
                }
              }
            }
          }
        }

        const { heave, bobDeriv } = computeBottleHeave(nowSec, db.phase);
        const pickup = db.pickupState === 'lifting';
        // Sync bottle lift directly to the rower's 3-beat grasp (0.38..0.56) and cradle (0.56..1.00)
        const liftRaw = pickup ? clamp((db.pickupProgress - 0.38) / 0.22, 0, 1) : 0;
        const liftProgress = liftRaw < 0.5 ? 4 * liftRaw ** 3 : 1 - (-2 * liftRaw + 2) ** 3 / 2;
        const moveProgress = pickup ? clamp((db.pickupProgress - 0.38) / 0.62, 0, 1) : 0;
        const moveEase = 1 - (1 - moveProgress) ** 3;
        const curX = pickup ? lerp(db.pickupStartX, db.pickupTargetX, moveEase) : db.x + db.driftOx;
        const curZ = pickup ? lerp(db.pickupStartZ, db.pickupTargetZ, moveEase) : db.z + db.driftOz;
        const pickupAlpha = pickup
          ? clamp(1 - Math.max(0, db.pickupProgress - 0.72) / 0.28, 0, 1)
          : 1;
        db.container.alpha = pickupAlpha;
        const vis = isVisible(curX, curZ);
        db.container.visible = vis;
        db.glow.visible = vis;
        if (!vis) {
          db.prevBobDeriv = bobDeriv;
          continue;
        }

        if (db.pickupState === 'floating' && db.prevBobDeriv < 0 && bobDeriv >= 0) {
          cb.onBottleTroughRipple?.(curX, curZ);
        }
        db.prevBobDeriv = bobDeriv;

        const iso = worldToIso(curX, curZ);
        db.container.position.set(iso.x, iso.y);
        db.container.zIndex = Math.round(curZ) + (pickup ? 1 : 0);

        const waterFade = pickup ? clamp(1 - liftProgress * 1.4, 0, 1) : 1;

        // 1. Submerged shadow + refraction tint swaying out-of-phase with the bob (fades on lift)
        const shadowGfx = db.shadowGfx;
        shadowGfx.clear();
        if (waterFade > 0.01) {
          const shadowSway = Math.sin(nowSec * 1.35 + db.phase + 0.65) * 1.5;
          shadowGfx
            .ellipse(
              4 + shadowSway * 0.65,
              6 + Math.cos(nowSec * 1.05 + db.phase + 0.65) * 1.1,
              15.5,
              15.5 * 0.44,
            )
            .fill({ color: mixColor(0x0b181d, palette.water, 0.35), alpha: 0.2 * waterFade });
          shadowGfx
            .ellipse(4.4 + shadowSway * 0.3, 5.2, 10.5, 10.5 * 0.37)
            .fill({ color: rgbToHex(palette.patchDark), alpha: 0.18 * waterFade });
        }

        // Hover cue: slow-breathing warm ripple ring
        const hoverGfx = db.hoverRingGfx;
        hoverGfx.clear();
        if (db.hovered && db.pickupState === 'floating') {
          const ringR = 20 + Math.sin(nowSec * 2.4) * 2.2;
          const ringColor = mixColor(lanHex, [244, 234, 212], 0.4);
          hoverGfx.ellipse(0, 3.5, ringR, ringR * ISO_SQUASH).stroke({
            width: 1.15,
            color: ringColor,
            alpha: 0.38,
            cap: 'round',
          });
        }

        // Release waterline clipping masks as soon as the bottle lifts out of the pond
        const upperWrap = db.bottleSprite.parent;
        const lowerWrap = db.submergedSprite.parent;
        if (pickup && liftProgress > 0.02) {
          if (upperWrap && upperWrap.mask !== null) {
            upperWrap.mask = null;
            // An unassigned mask Graphics becomes a normal child and would flash as a white rectangle.
            db.upperMaskGfx.visible = false;
          }
          if (lowerWrap) {
            if (lowerWrap.mask !== null) {
              lowerWrap.mask = null;
              db.lowerMaskGfx.visible = false;
            }
            lowerWrap.visible = false;
          }
        } else if (!pickup && Boolean(getBottleTexture(db.variant))) {
          if (upperWrap && upperWrap.mask === null) {
            db.upperMaskGfx.visible = true;
            upperWrap.mask = db.upperMaskGfx;
          }
          if (lowerWrap) {
            if (lowerWrap.mask === null) {
              db.lowerMaskGfx.visible = true;
              lowerWrap.mask = db.lowerMaskGfx;
            }
            lowerWrap.visible = true;
          }
        }

        // 2/3/5. Bottle rig: illustrated PNGs already sit at ~30deg tilt, so only add subtle wave pitch
        db.rig.position.set(0, lerp(heave, 0, moveProgress) - liftProgress * 16);
        const baseTilt = Math.sin(db.phase * 0.7) * 0.04;
        const liftUpright = liftProgress * 0.42;
        db.rig.rotation =
          baseTilt * (1 - liftProgress) +
          (bobDeriv * 0.045 + db.extraTilt) * (1 - liftProgress) +
          liftUpright;
        const bottleScale = lerp(1, 0.86, liftProgress);
        db.rig.scale.set(bottleScale);
        const lightTint = mixColor(0xffffff, palette.lanternGlow, 0.14);
        db.bottleSprite.tint = lightTint;
        db.submergedSprite.tint = mixColor(0xffffff, palette.water, 0.66);
        db.submergedSprite.alpha = 0.55 * waterFade;

        // 4. Delicate foam meniscus arc lapping the glass-water intersection (fades on lift)
        const mg = db.meniscusGfx;
        mg.clear();
        if (waterFade > 0.01) {
          const waterlineY = 4.5 + Math.sin(nowSec * 1.8 + db.phase) * 0.45;
          const meniscusColor = mixColor(rippleHex, [244, 239, 226], 0.5);
          mg.moveTo(-14.5, waterlineY)
            .quadraticCurveTo(0, waterlineY + 4.2, 14.5, waterlineY)
            .stroke({ width: 1.05, color: meniscusColor, alpha: 0.48 * waterFade, cap: 'round' });
          mg.moveTo(-9.5, waterlineY + 0.35)
            .quadraticCurveTo(-4.5, waterlineY + 2.4, -0.5, waterlineY + 2.85)
            .stroke({ width: 0.68, color: 0xf4efe2, alpha: 0.28 * waterFade, cap: 'round' });
        }

        // 5b. Quiet caustic sparkle breathing on the upper glass shoulder
        const glintWrap = db.glintGfx.parent;
        if (db.glintPlay >= 0 && !pickup) {
          db.glintPlay += dt;
          const gp = db.glintPlay / 1.15;
          if (gp >= 1) {
            db.glintPlay = -1;
            db.glintTimer = 5.2 + Math.random() * 2.4;
            db.glintGfx.clear();
            if (glintWrap) glintWrap.visible = false;
          } else {
            if (glintWrap) glintWrap.visible = true;
            const ga = Math.sin(gp * Math.PI) ** 1.6 * 0.55;
            const gr = 1.6 + Math.sin(gp * Math.PI) * 2.2;
            const gx = -4.5 + gp * 5.0;
            const gy = -9.5 + gp * 1.8;
            db.glintGfx.clear();
            db.glintGfx
              .circle(gx, gy, gr * 1.8)
              .fill({ color: 0xfff8e6, alpha: ga * 0.28 })
              .moveTo(gx - gr * 1.5, gy)
              .lineTo(gx + gr * 1.5, gy)
              .moveTo(gx, gy - gr * 1.5)
              .lineTo(gx, gy + gr * 1.5)
              .stroke({ width: 0.85, color: 0xfffcf2, alpha: ga, cap: 'round' });
          }
        } else if (pickup) {
          db.glintGfx.clear();
          if (glintWrap) glintWrap.visible = false;
        } else {
          db.glintTimer -= dt;
          if (db.glintTimer <= 0) {
            db.glintPlay = 0;
          }
        }

        // Soft radial aura following the water surface (fades cleanly on lift)
        db.glow.position.set(iso.x, iso.y - 1 + heave * 0.22);
        db.glow.tint = lanHex;
        db.glow.alpha =
          ((db.hovered ? 0.22 : 0.14) + Math.sin(nowSec * 2.2 + db.phase) * 0.04) *
          lanternGlowMul *
          pickupAlpha;
      }
    }

    // 2.5 Transient Golden Koi visitors (from Stillness / Raindrop Sanctuary encounters)
    for (let i = this.goldenKoi.length - 1; i >= 0; i--) {
      const koi = this.goldenKoi[i];
      koi.age += dt;
      if (koi.age >= koi.maxAge) {
        koi.glow.destroy();
        this.goldenKoi.splice(i, 1);
        continue;
      }
      // Graceful slow orbit around the skiff
      const relX = koi.x - boatX;
      const relZ = koi.z - boatZ;
      const rDist = Math.hypot(relX, relZ) || 1;
      const tangX = -relZ / rDist;
      const tangZ = relX / rDist;
      const radPull = (64 - rDist) * 0.35;
      koi.vx = lerp(koi.vx, tangX * 24 + (relX / rDist) * radPull, Math.min(1, dt * 2.4));
      koi.vz = lerp(koi.vz, tangZ * 18 + (relZ / rDist) * radPull, Math.min(1, dt * 2.4));
      koi.x += koi.vx * dt;
      koi.z += koi.vz * dt;
      koi.phase += dt * 4.2;

      const life = Math.min(1, koi.age * 1.2) * clamp((koi.maxAge - koi.age) / 1.8, 0, 1);
      const iso = worldToIso(koi.x, koi.z);
      const koiVisible = isVisible(koi.x, koi.z);
      koi.glow.position.set(iso.x, iso.y);
      koi.glow.alpha = koiVisible ? 0.3 * life * (0.85 + Math.sin(koi.phase * 0.55) * 0.15) : 0;
      if (koiVisible) {
        const ang = Math.atan2(koi.vz * ISO_SQUASH, koi.vx);
        drawArticulatedFish(sg, iso.x, iso.y, ang, 18.5, koi.phase * 1.45, {
          bodyColor: 0xeca844,
          bellyColor: 0xf9ebd0,
          finColor: 0xf7e2b2,
          outlineColor: INK,
          outlineAlpha: 0.78 * life,
          bodyAlpha: 0.94 * life,
          finAlpha: 0.78 * life,
          isKoi: true,
          rippleColor: 0xf6deaa,
        });
      }
    }

    // 3. Floating Paper Wish Lanterns with fluid boat sweep/push & solid collision separation
    const solids = this.getActiveIslands();
    for (let i = 0; i < this.wishLanterns.length; i++) {
      const wl = this.wishLanterns[i];
      wl.age += dt;

      if (wl.orbitTarget) {
        // Gentle tranquil spiral orbit around offering rock / hollow stump
        wl.orbitTarget.angle += dt * 0.65;
        const ox = wl.orbitTarget.x + Math.cos(wl.orbitTarget.angle) * 44;
        const oz = wl.orbitTarget.z + Math.sin(wl.orbitTarget.angle) * 36;
        wl.x = lerp(wl.x, ox, Math.min(1, dt * 2.2));
        wl.z = lerp(wl.z, oz, Math.min(1, dt * 2.2));
        wl.vx = 0;
        wl.vz = 0;
      } else {
        // Biome water current + gentle directional Breeze drift + decay of boat-imparted sweep velocity
        const wlCur = getBiomeCurrentAt(wl.x, wl.z, nowSec);
        const breezeVx = weather === 'breeze' ? 14.5 : 0;
        const breezeVz = weather === 'breeze' ? -6.5 : 0;
        const baseVx = 1.8 + breezeVx + wlCur.vx * 0.55 + Math.sin(nowSec * 0.65 + wl.phase) * 2.2;
        const baseVz = -0.8 + breezeVz + wlCur.vz * 0.55 + Math.cos(nowSec * 0.55 + wl.phase) * 1.8;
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

        // Earned Offering Shrine ignition: floating Wish Lantern drifts within 115u
        for (const ch of this.chunks.values()) {
          const lan = ch.lantern;
          if (
            !lan.lit &&
            lan.shrineAct === 'offering' &&
            Math.hypot(wl.x - lan.x, wl.z - lan.z) < 115
          ) {
            for (const other of this.chunks.values()) {
              if (other.lantern.id === lan.id) {
                other.lantern.lit = true;
                other.lantern.glowBoost = 1.2;
              }
            }
            this.litSanctuaries.add(lan.id);
            cb.onLanternLit(lan);
            this.orbitWishLantern(wl, lan.x, lan.z);
            break;
          }
        }

        // Stamp 10 Finale: check 3 sunken hexagonal plinths around Origin harbor triangle (195, 165)
        for (const ch of this.chunks.values()) {
          if (ch.canonicalCx !== 0 || ch.canonicalCz !== 0 || !ch.signatureProp) continue;
          const basePx = ch.signatureProp.x;
          const basePz = ch.signatureProp.z;
          const offsets: readonly [number, number][] = [
            [0, -48],
            [-54, 34],
            [54, 34],
          ];
          for (let pi = 0; pi < 3; pi++) {
            const pIdx = pi as 0 | 1 | 2;
            const px = basePx + offsets[pi][0];
            const pz = basePz + offsets[pi][1];
            if (Math.hypot(wl.x - px, wl.z - pz) < 48) {
              if (!this.finalePlinthsLit[pIdx] && !this.finalePlinthLitFired[pIdx]) {
                this.finalePlinthLitFired[pIdx] = true;
                this.finalePlinthsLit[pIdx] = true;
                cb.onFinalePlinthLit?.(pIdx, px, pz);
              }
              this.orbitWishLantern(wl, px, pz);
              break;
            }
          }
        }

        // Smooth suction into tranquil orbit when approaching an offering rock or hollow stump
        for (const ch of this.chunks.values()) {
          const prop = ch.signatureProp;
          if (!prop || (prop.type !== 'offering_rock' && prop.type !== 'hollow_stump')) continue;
          if (Math.hypot(wl.x - prop.x, wl.z - prop.z) < 65) {
            this.orbitWishLantern(wl, prop.x, prop.z);
            break;
          }
        }
      }

      // Prevent boat from passing through wish lanterns: smoothly sweep/push them aside
      if (!wl.orbitTarget) {
        const bdx = wl.x - boatX;
        const bdz = wl.z - boatZ;
        const bDist = Math.hypot(bdx, bdz);
        const boatMinDist = 42;
        if (bDist < boatMinDist) {
          wl.hullTouched = true;
          const nx = bDist > 0.01 ? bdx / bDist : boatFacing;
          const nz = bDist > 0.01 ? bdz / bDist : 1;
          const pen = boatMinDist - bDist;
          wl.x += nx * pen;
          wl.z += nz * pen;
          // Impart smooth sweeping momentum from the hull
          wl.vx += nx * (36 + pen * 3.5) + boatVx * 0.35;
          wl.vz += nz * (36 + pen * 3.5) + boatVz * 0.35;
        }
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
      if (isDaylight) {
        wl.lightPool.scale.set(1.48, 0.96);
        wl.lightPool.tint = timeOfDay === 'jade' ? 0xfff0b8 : 0xffe6a4;
        wl.lightPool.alpha = 0.38 + Math.sin(nowSec * 2.6 + wl.phase) * 0.05;
      } else {
        wl.lightPool.scale.set(1.15, 0.75);
        wl.lightPool.tint = lanHex;
        wl.lightPool.alpha = 0.34 + Math.sin(nowSec * 2.6 + wl.phase) * 0.04;
      }

      const g = wl.gfx;
      g.clear();
      drawProceduralWishLantern(g, nowSec, wl.phase, lanHex, lanRefHex, rippleHex, isDaylight);
    }

    // 4. Independent non-clumping dragonflies with hover-dart-pause & single bow-perch guard
    this.updateDragonflies(
      dt,
      nowSec,
      boatX,
      boatZ,
      boatVx,
      boatVz,
      boatFacing,
      palette,
      cb,
      motorActive,
    );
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
    motorActive = false,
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
          if (boatSpeed > 32 || motorActive) {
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
          if (
            df.stateTimer <= 0 ||
            frogOnPad ||
            (distBoat < 58 * (motorActive ? 2.2 : 1.0) && (boatSpeed > 18 || motorActive))
          ) {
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
          if (
            !anyPerched &&
            !motorActive &&
            boatSpeed < 16 &&
            df.perchCooldown <= 0 &&
            distBow < 88
          ) {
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

    // Serene high-altitude ambient pond egrets soaring gently across the sky
    for (const bird of this.ambientBirds) {
      bird.x += bird.vx * dt;
      bird.z += (bird.vz + Math.sin(nowSec * 0.35 + bird.phase) * 4.5) * dt;
      // Softly recycle birds well outside the viewport so they appear periodically
      const relX = bird.x - boatX;
      const relZ = bird.z - boatZ;
      if (Math.abs(relX) > 1250 || Math.abs(relZ) > 950) {
        const dir = bird.vx >= 0 ? 1 : -1;
        bird.x = boatX - dir * 1050;
        bird.z = boatZ + Math.sin(nowSec * 0.7 + bird.phase) * 340;
      }
      if (Math.abs(bird.x - boatX) > cullX || Math.abs(bird.z - boatZ) > cullZ) {
        bird.container.visible = false;
        continue;
      }

      const iso = worldToIso(bird.x, bird.z);
      const dir = bird.vx >= 0 ? 1 : -1;
      const edgeFade =
        clamp((cullX - Math.abs(bird.x - boatX)) / 140, 0, 1) *
        clamp((cullZ - Math.abs(bird.z - boatZ)) / 120, 0, 1);
      const birdAlpha = 0.78 * edgeFade;
      bird.container.visible = birdAlpha > 0.02;
      if (birdAlpha > 0.02) {
        // High-altitude soarers render slightly smaller than the foreground boardwalk heron
        bird.container.position.set(iso.x, iso.y - bird.alt);
        bird.container.scale.set(bird.scale);
        bird.gfx.clear();
        drawFlyingHeron(bird.gfx, 0, 0, dir, nowSec * 0.85 + bird.phase, birdAlpha);
      }
    }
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
    this.entityLayer.addChild(isletContainer);

    const cabinContainer = new Container();
    const cabinGfx = new Graphics();
    cabinContainer.addChild(cabinGfx);
    cabinContainer.zIndex = Math.round(BOATHOUSE_LAYOUT.cabinZ + 6);
    this.entityLayer.addChild(cabinContainer);

    const container = new Container();
    const gfx = new Graphics();
    const bulbGfx = new Graphics();
    const glow = new GlowFilter({ distance: 12, outerStrength: 1.9, color: 0xf2c27c });
    bulbGfx.filters = [glow];
    container.addChild(gfx);
    container.addChild(bulbGfx);
    container.zIndex = Math.round(BOATHOUSE_LAYOUT.pierZ + 12);
    this.entityLayer.addChild(container);

    const slipGfx = new Graphics();
    this.surfaceLayer.addChild(slipGfx);

    const lightPool = new Sprite(this.glowPoolTex);
    lightPool.anchor.set(0.5);
    lightPool.blendMode = 'add';
    lightPool.scale.set(2.4, 1.55);
    lightPool.alpha = 0.36;
    this.lightLayer.addChild(lightPool);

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
      restored: this.boathouseRestored,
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
    this.entityLayer.addChild(container);

    const slipGfx = new Graphics();
    this.surfaceLayer.addChild(slipGfx);

    const lightPool = new Sprite(this.glowPoolTex);
    lightPool.anchor.set(0.5);
    lightPool.blendMode = 'add';
    lightPool.scale.set(1.75, 1.15);
    lightPool.alpha = 0.28;
    this.lightLayer.addChild(lightPool);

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

  private renderMooringPier(
    pier: MooringPier,
    nowSec: number,
    boatX: number,
    boatZ: number,
    vis: boolean,
    palette: PondPalette,
    lanternGlowMul: number,
    mooredPierActive = false,
    playerHull: 'skiff' | 'launch' = 'skiff',
    timeOfDay: TimeOfDay = 'dusk',
  ): void {
    pier.container.visible = vis;
    pier.lightPool.visible = vis;
    pier.slipGfx.visible = vis;
    if (pier.isletContainer) pier.isletContainer.visible = vis;
    if (pier.cabinContainer) pier.cabinContainer.visible = vis;
    if (!vis) return;

    const iso = worldToIso(pier.x, pier.z);
    const slipIso = worldToIso(pier.slipX, pier.slipZ);
    pier.container.position.set(iso.x, iso.y);
    pier.container.zIndex = Math.round(
      pier.kind === 'boathouse' ? BOATHOUSE_LAYOUT.pierZ + 12 : pier.z + 4,
    );

    const lanHex = rgbToHex(palette.lanternGlow);
    const bankHex = rgbToHex(palette.bank);
    const mossHex = rgbToHex(palette.bankMoss);
    const rimHex = rgbToHex(palette.bankRim);
    const reedHiHex = rgbToHex(palette.reedHi);
    const rippleHex = rgbToHex(palette.ripple);
    const breath = 0.94 + Math.sin(nowSec * 2.0 + pier.x * 0.02) * 0.06;

    // Theme-harmonized architectural tones (warmer repaired cedar when boathouse is restored)
    const isRestored = pier.restored || (pier.kind === 'boathouse' && this.boathouseRestored);
    const cedarMain = mixColor(isRestored ? 0x8f6342 : 0x7d583e, palette.bank, 0.24);
    const cedarLight = mixColor(isRestored ? 0xa67752 : 0x956c4d, palette.bankRim, 0.16);
    const cedarDark = mixColor(0x523927, palette.bank, 0.34);
    const shingleRoof = mixColor(isRestored ? 0x6b4735 : 0x3f4954, palette.bank, 0.32);
    const slateTrim = mixColor(0x2d3640, palette.water, 0.28);
    const awningColor = mixColor(isRestored ? 0xe6dac0 : 0x9c927d, palette.bankRim, 0.22);

    const slipDist = Math.hypot(boatX - pier.slipX, boatZ - pier.slipZ);
    const mooredHere = mooredPierActive && slipDist <= pier.slipRadius + 40;
    const haloBoost = mooredHere ? 1.45 : isRestored ? 1.18 : 1.0;

    pier.glow.color = lanHex;
    pier.glow.outerStrength =
      (pier.kind === 'boathouse' ? 1.85 : 1.55) * breath * lanternGlowMul * haloBoost;
    pier.lightPool.position.set(iso.x + 12, iso.y - 6);
    pier.lightPool.tint = lanHex;
    pier.lightPool.alpha =
      (pier.kind === 'boathouse' ? 0.34 : 0.26) * breath * lanternGlowMul * haloBoost;

    // Docking slip indicator stays flat on surfaceLayer underneath the boat hull
    const sg = pier.slipGfx;
    sg.clear();
    if (slipDist < 260) {
      const pulse = 1 + Math.sin(nowSec * 2.2) * 0.06;
      const slipAlpha = mooredHere ? 0.68 : clamp(1 - slipDist / 260, 0.18, 0.56);
      sg.ellipse(slipIso.x, slipIso.y, 24 * pulse, 13.5 * pulse).stroke({
        width: mooredHere ? 1.6 : 1.15,
        color: slipDist <= pier.slipRadius || mooredHere ? lanHex : rippleHex,
        alpha: slipAlpha,
      });
      if (mooredHere) {
        const outerP = 1 + Math.sin(nowSec * 1.4) * 0.09;
        sg.ellipse(slipIso.x, slipIso.y, 34 * outerP, 19 * outerP).stroke({
          width: 1.0,
          color: lanHex,
          alpha: 0.36,
        });
      }
    }

    const g = pier.gfx;
    const bg = pier.bulbGfx;
    g.clear();
    bg.clear();

    if (pier.kind === 'boathouse') {
      // 1. Organic crescent islet matching pond island language (zIndex behind cabin & boat)
      if (pier.isletContainer && pier.isletGfx && pier.isletPts) {
        const iIso = worldToIso(BOATHOUSE_LAYOUT.isletX, BOATHOUSE_LAYOUT.isletZ);
        pier.isletContainer.position.set(iIso.x, iIso.y);
        pier.isletContainer.zIndex = Math.round(BOATHOUSE_LAYOUT.isletZ - 24);
        const ig = pier.isletGfx;
        ig.clear();
        const rimPulse = 1.07 + Math.sin(nowSec * 1.3 + BOATHOUSE_LAYOUT.isletX * 0.02) * 0.016;
        this.traceSmoothClosedLoop(
          ig,
          pier.isletPts.map((p) => ({ x: p.x * rimPulse, y: p.y * rimPulse + 2 })),
        );
        ig.stroke({ width: 1.15, color: rippleHex, alpha: 0.34 });
        this.traceSmoothClosedLoop(ig, pier.isletPts);
        ig.fill(bankHex).stroke({ width: 1.65, color: rimHex, alpha: 0.82 });
        this.traceSmoothClosedLoop(
          ig,
          pier.isletPts.map((p) => ({ x: p.x * 0.76, y: p.y * 0.74 - 2.2 })),
        );
        ig.fill(mossHex).stroke({ width: 1.1, color: INK, alpha: 0.55 });
        for (const rk of pier.isletRocks ?? []) {
          ig.ellipse(rk.dx, rk.dy - 2, rk.rx, rk.ry)
            .fill(mixColor(0x4c5860, palette.bank, 0.25))
            .stroke({ width: 1.05, color: INK });
        }
        const wind = Math.sin(nowSec * 1.5) * 2.1;
        for (const tf of pier.isletTufts ?? []) {
          const tipX = tf.dx + wind + Math.sin(nowSec * 1.9 + tf.phase) * 1.1;
          ig.moveTo(tf.dx, tf.dy)
            .quadraticCurveTo(tf.dx + wind * 0.4, tf.dy - tf.h * 0.55, tipX, tf.dy - tf.h)
            .stroke({ width: 1.25, color: reedHiHex, cap: 'round' });
        }
      }

      // 2. Proportioned timber Boathouse Cabin (68px wide, pitched roof -54px)
      if (pier.cabinContainer && pier.cabinGfx) {
        const cIso = worldToIso(BOATHOUSE_LAYOUT.cabinX, BOATHOUSE_LAYOUT.cabinZ);
        pier.cabinContainer.position.set(cIso.x, cIso.y);
        pier.cabinContainer.zIndex = Math.round(BOATHOUSE_LAYOUT.cabinZ + 6);
        const cg = pier.cabinGfx;
        cg.clear();

        // Foundation shadow & timber sills
        cg.ellipse(0, 3, 38, 12).fill({ color: 0x060b10, alpha: 0.26 });
        cg.roundRect(-34, -34, 68, 34, 2.5)
          .fill(cedarMain)
          .stroke({ width: 1.5, color: INK, join: 'round' });
        for (const sy of [-25, -16, -7]) {
          cg.moveTo(-33, sy).lineTo(33, sy).stroke({ width: 0.9, color: cedarDark, alpha: 0.65 });
        }
        // Open boat-slip doorway & warm lantern-lit window
        cg.roundRect(-6, -26, 20, 25, 2).fill(0x1f1916).stroke({ width: 1.25, color: INK });
        cg.roundRect(-26, -24, 12, 10, 1.5).fill(slateTrim).stroke({ width: 1.15, color: INK });
        cg.roundRect(-24, -22, 8, 6, 1).fill({ color: lanHex, alpha: 0.78 });

        // Sloped canvas porch awning
        cg.poly([-38, -33, 38, -33, 44, -23, -32, -23], true)
          .fill(awningColor)
          .stroke({ width: 1.3, color: INK, join: 'round' });

        // Pitched shingle roof with ridge beam
        cg.poly([-40, -34, 0, -56, 40, -34], true)
          .fill(shingleRoof)
          .stroke({ width: 1.55, color: INK, join: 'round' });
        cg.moveTo(-18, -44)
          .lineTo(18, -44)
          .stroke({ width: 1.0, color: rimHex, alpha: 0.35, cap: 'round' });

        if (isRestored) {
          // Brass roof pennant, second warm glowing window & porch eave lantern celebrating the restored Boathouse
          const wave = Math.sin(nowSec * 3.1) * 1.4;
          cg.roundRect(-24, -22, 8, 6, 1).fill({ color: 0xffe49e, alpha: 0.94 });
          cg.roundRect(14, -24, 10, 8, 1.5).fill(slateTrim).stroke({ width: 1.1, color: INK });
          cg.roundRect(16, -22, 6, 4.5, 1).fill({ color: 0xffe49e, alpha: 0.88 });
          cg.moveTo(0, -56).lineTo(0, -70).stroke({ width: 1.35, color: 0xd8a852, cap: 'round' });
          cg.poly([0, -70, 12, -67 + wave, 0, -64], true)
            .fill(0xe4b862)
            .stroke({ width: 1.0, color: INK, join: 'round' });
          cg.circle(26, -21, 3.1).fill(lanHex).stroke({ width: 1.0, color: INK });
          cg.circle(26, -21, 1.5).fill({ color: 0xfff8df, alpha: 0.92 });
        }
      }

      // 3. Sturdy L-shaped Cedar Pier Decking (~24px wide, 4 pilings, 3 bollards, 2 lanterns)
      const relX = (wx: number): number => wx - BOATHOUSE_LAYOUT.pierX;
      const relY = (wz: number): number => (wz - BOATHOUSE_LAYOUT.pierZ) * ISO_SQUASH;
      const neckX = relX(-146);
      const neckY = relY(-144);
      const elbowX = relX(-124);
      const elbowY = relY(-122);
      const headX = relX(-106);
      const headY = relY(-112);

      // Submerged pilings & lapping water rings
      for (const [px, py] of [
        [neckX - 6, neckY + 9],
        [elbowX - 8, elbowY + 11],
        [headX - 6, headY + 11],
        [headX + 12, headY + 6],
      ]) {
        g.ellipse(px, py + 4, 7.5, 3.4).stroke({ width: 0.9, color: rippleHex, alpha: 0.38 });
        g.roundRect(px - 2.4, py - 6, 4.8, 10, 1.2)
          .fill(cedarDark)
          .stroke({ width: 1.1, color: INK });
      }

      // Pier deck polygons
      g.poly(
        [
          neckX - 10,
          neckY - 8,
          elbowX + 8,
          elbowY - 12,
          elbowX + 12,
          elbowY + 8,
          neckX - 6,
          neckY + 10,
        ],
        true,
      )
        .fill(cedarMain)
        .stroke({ width: 1.45, color: INK, join: 'round' });
      g.poly(
        [
          elbowX - 6,
          elbowY - 8,
          headX + 14,
          headY - 8,
          headX + 16,
          headY + 10,
          elbowX - 4,
          elbowY + 10,
        ],
        true,
      )
        .fill(cedarLight)
        .stroke({ width: 1.45, color: INK, join: 'round' });

      // Individual deck plank lines
      for (let t = 0.2; t <= 0.85; t += 0.22) {
        const px = lerp(elbowX - 2, headX + 12, t);
        const py = lerp(elbowY - 8, headY - 8, t);
        g.moveTo(px, py)
          .lineTo(px + 2, py + 17)
          .stroke({ width: 0.9, color: cedarDark, alpha: 0.65 });
      }

      // 3 Cedar mooring bollards
      for (const [bx, by] of [
        [elbowX - 2, elbowY - 5],
        [headX + 2, headY - 4],
        [headX + 12, headY + 4],
      ]) {
        g.roundRect(bx - 2.4, by - 7, 4.8, 7.5, 1.4)
          .fill(cedarDark)
          .stroke({ width: 1.05, color: INK });
        if (mooredHere) {
          const ringP = 6.5 + Math.sin(nowSec * 2.1) * 1.1;
          g.ellipse(bx, by + 1, ringP, ringP * 0.5).stroke({
            width: 0.95,
            color: lanHex,
            alpha: 0.48,
          });
        }
      }

      // Moored Quiet Launch silhouette in the side slip when boathouse is restored & player is in skiff
      if (isRestored && playerHull === 'skiff') {
        const lBob = Math.sin(nowSec * 1.7 + 0.8) * 1.1;
        const lx = headX + 34;
        const ly = headY - 10 + lBob;
        g.ellipse(lx, ly + 4, 24, 9).fill({ color: 0x060b10, alpha: 0.22 });
        g.poly(
          [lx - 22, ly, lx + 16, ly - 2, lx + 25, ly + 2, lx + 14, ly + 7, lx - 20, ly + 6],
          true,
        )
          .fill(mixColor(0x6b7c88, palette.bank, 0.22))
          .stroke({ width: 1.25, color: INK, join: 'round' });
        g.roundRect(lx - 12, ly - 7, 16, 7.5, 2)
          .fill(mixColor(0xdccbb0, palette.bankRim, 0.22))
          .stroke({ width: 1.05, color: INK });
        // Mooring line to pier bollard
        g.moveTo(headX + 12, headY + 2)
          .quadraticCurveTo(lx - 16, ly + 2, lx - 20, ly + 1)
          .stroke({ width: 0.9, color: 0xc5b293, alpha: 0.72 });
      }

      // 2 Iron lantern posts (GlowFilter strictly on bulbGfx!)
      for (const [lx, ly] of [
        [neckX + 4, neckY - 4],
        [headX + 11, headY - 5],
      ]) {
        g.moveTo(lx, ly + 4)
          .lineTo(lx, ly - 18)
          .stroke({ width: 1.5, color: INK, cap: 'round' });
        g.rect(lx - 3.2, ly - 22, 6.4, 5.2)
          .fill(slateTrim)
          .stroke({ width: 1.05, color: INK });
        bg.roundRect(lx - 2.1, ly - 21, 4.2, 3.6, 1).fill({ color: lanHex, alpha: 0.95 });
      }
    } else {
      // Outpost Mooring Pier: proportional 60px wide x 22px deep deck on 4 pilings
      g.ellipse(0, 7, 36, 15).stroke({ width: 0.95, color: rippleHex, alpha: 0.34 });
      for (const [px, py] of [
        [-22, 8],
        [-6, 12],
        [10, 10],
        [24, 6],
      ]) {
        g.ellipse(px, py + 4, 6.5, 3).stroke({ width: 0.85, color: rippleHex, alpha: 0.34 });
        g.roundRect(px - 2.4, py - 5, 4.8, 10, 1.2)
          .fill(cedarDark)
          .stroke({ width: 1.05, color: INK });
      }
      g.poly([-30, -5, 26, -10, 32, 7, -24, 12], true)
        .fill(cedarMain)
        .stroke({ width: 1.45, color: INK, join: 'round' });
      g.poly([-28, -5, 26, -10, 27, -6, -27, -1], true)
        .fill(cedarLight)
        .stroke({ width: 1.0, color: INK, alpha: 0.65 });
      for (const ox of [-18, -8, 2, 12, 21]) {
        g.moveTo(ox, -7)
          .lineTo(ox + 4, 9)
          .stroke({ width: 0.9, color: cedarDark, alpha: 0.6 });
      }
      // 2 Bollards + overhanging iron lantern post (bulb-only glow!)
      for (const [bx, by] of [
        [-20, -4],
        [22, 2],
      ]) {
        g.roundRect(bx - 2.4, by - 7, 4.8, 7.5, 1.4)
          .fill(cedarDark)
          .stroke({ width: 1.05, color: INK });
        if (mooredHere) {
          const ringP = 6.2 + Math.sin(nowSec * 2.1) * 1.1;
          g.ellipse(bx, by + 1, ringP, ringP * 0.5).stroke({
            width: 0.95,
            color: lanHex,
            alpha: 0.48,
          });
        }
      }
      // Fixed World Instrument: mossy carved Stone Sundial (only on curated hasPierSundial piers)
      if (pier.sundialGfx) {
        pier.sundialGfx.visible = Boolean(pier.hasSundial);
        if (pier.hasSundial) {
          drawProceduralSundial(pier.sundialGfx, nowSec, timeOfDay, palette);
        }
      }
      g.moveTo(18, -6)
        .lineTo(18, -26)
        .lineTo(25, -26)
        .stroke({ width: 1.45, color: INK, join: 'round', cap: 'round' });
      g.rect(22, -25, 6, 5.2).fill(slateTrim).stroke({ width: 1.05, color: INK });
      bg.roundRect(23, -24, 4, 3.5, 1).fill({ color: lanHex, alpha: 0.94 });
    }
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
      this.surfaceLayer.addChild(surfaceGfx);
      this.airLayer.addChild(container);
      const specWillow = SIGNATURE_PROP_PHYSICS.willow_canopy;
      const tx = px + (specWillow.trunkOffsetX ?? -56);
      const tz = pz + (specWillow.trunkOffsetZ ?? -18);
      const tc = new Container();
      const tg = new Graphics();
      tc.addChild(tg);
      tc.zIndex = Math.round(tz);
      this.entityLayer.addChild(tc);
      extraContainers = [{ container: tc, gfx: tg, x: tx, z: tz }];
    } else if (type === 'giant_lotus_altar') {
      // Floating surface altar stays cleanly beneath boat hull
      surfaceGfx = new Graphics();
      this.surfaceLayer.addChild(surfaceGfx);
      container.visible = false;
      this.entityLayer.addChild(container);
    } else if (type === 'mirror_torii') {
      // Reflection pool on surfaceLayer, twin pillars z-sorted independently, lintel overhead on airLayer
      surfaceGfx = new Graphics();
      this.surfaceLayer.addChild(surfaceGfx);
      container.visible = false;
      this.entityLayer.addChild(container);

      const offset = SIGNATURE_PROP_PHYSICS.mirror_torii.pillarOffsetX ?? 62;
      extraContainers = [-offset, offset].map((dx) => {
        const pc = new Container();
        const pg = new Graphics();
        pc.addChild(pg);
        pc.zIndex = Math.round(pz);
        this.entityLayer.addChild(pc);
        return { container: pc, gfx: pg, x: px + dx, z: pz };
      });

      airContainer = new Container();
      airGfx = new Graphics();
      airContainer.addChild(airGfx);
      this.airLayer.addChild(airContainer);
    } else {
      if (type === 'shrine_plinth' || type === 'sun_cairn') {
        surfaceGfx = new Graphics();
        this.surfaceLayer.addChild(surfaceGfx);
      }
      if (type === 'ruined_boardwalk') {
        airContainer = new Container();
        airGfx = new Graphics();
        airContainer.addChild(airGfx);
        this.airLayer.addChild(airContainer);
      }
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
      lightPool = new Sprite(this.glowPoolTex);
      lightPool.anchor.set(0.5);
      lightPool.blendMode = 'add';
      lightPool.scale.set(1.9, 1.25);
      lightPool.alpha = 0.24;
      this.lightLayer.addChild(lightPool);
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

  private updateAndRenderSignatureProp(
    prop: BiomeSignatureProp,
    dt: number,
    nowSec: number,
    boatX: number,
    boatZ: number,
    boatVx: number,
    boatVz: number,
    wake: WakeSample[],
    vis: boolean,
    palette: PondPalette,
    lanternGlowMul: number,
    motorActive = false,
    cb?: WorldCallbacks,
    weather: WeatherMode = 'still',
    timeOfDay: TimeOfDay = 'dusk',
    jadeClarity = 0,
    isSlackTide = false,
    pulseBeatPhase = nowSec * 1.4,
  ): void {
    // Non-blocking floating / flexible spring physics
    if (prop.type === 'giant_lotus_altar' || prop.type === 'bell_buoy') {
      const px = prop.x + prop.ox;
      const pz = prop.z + prop.oz;
      const d = Math.hypot(boatX - px, boatZ - pz);
      const pushR = prop.type === 'bell_buoy' ? 54 : 46;
      if (d < pushR && d > 0.1) {
        const nx = (px - boatX) / d;
        const nz = (pz - boatZ) / d;
        const pen = pushR - d;
        const f = prop.type === 'bell_buoy' ? pen * 8.5 : pen * 3.5;
        prop.vx += nx * f * dt + (prop.type === 'bell_buoy' ? boatVx * 0.8 * dt : 0);
        prop.vz += nz * f * dt + (prop.type === 'bell_buoy' ? boatVz * 0.8 * dt : 0);
        if (prop.type === 'bell_buoy') {
          prop.bendVel += (nx >= 0 ? 1 : -1) * pen * 0.45 * dt;
        }
      }
      if (d < 230) {
        for (let i = 0; i < wake.length; i += 3) {
          const wk = wake[i];
          const spread = 10 + wk.age * (24 + wk.speed * 0.22);
          const wd = Math.hypot(px - wk.x, pz - wk.z);
          if (Math.abs(wd - spread) < 24 && wd > 1) {
            const push = (1 - wk.age / wk.maxAge) * clamp(wk.speed / 55, 0.2, 1.2) * 22;
            prop.vx += ((px - wk.x) / wd) * push * dt;
            prop.vz += ((pz - wk.z) / wd) * push * dt;
            prop.bendVel += (wk.x < px ? 1 : -1) * push * 0.12 * dt;
            break;
          }
        }
      }
      const k = prop.type === 'bell_buoy' ? 4.5 : 5.2;
      const damp = prop.type === 'bell_buoy' ? 2.8 : 3.4;
      prop.vx += (-prop.ox * k - prop.vx * damp) * dt;
      prop.vz += (-prop.oz * k - prop.vz * damp) * dt;
      prop.ox += prop.vx * dt;
      prop.oz += prop.vz * dt;
      prop.bendVel += (-prop.bend * 18 - prop.bendVel * 3.8) * dt;
      prop.bend += prop.bendVel * dt;
    } else if (prop.type === 'wind_chime_post' || prop.type === 'willow_canopy') {
      const d = Math.hypot(boatX - prop.x, boatZ - prop.z);
      let targetBend = 0;
      if (d < 92) {
        targetBend = (boatX < prop.x ? 1 : -1) * (92 - d) * 0.24;
      } else if (d < 240 && wake.length > 0) {
        for (let wi = 0; wi < wake.length; wi += 3) {
          const wk = wake[wi];
          const spread = 10 + wk.age * (26 + wk.speed * 0.25);
          if (Math.abs(Math.hypot(prop.x - wk.x, prop.z - wk.z) - spread) < 24) {
            targetBend = (wk.x < prop.x ? 1 : -1) * (1 - wk.age / wk.maxAge) * 6.5;
            break;
          }
        }
      }
      prop.bendVel += ((targetBend - prop.bend) * 24 - prop.bendVel * 4.2) * dt;
      prop.bend += prop.bendVel * dt;
    }

    const curX = prop.x + prop.ox;
    const curZ = prop.z + prop.oz;

    prop.container.visible =
      vis && prop.type !== 'giant_lotus_altar' && prop.type !== 'mirror_torii';
    if (prop.surfaceGfx) prop.surfaceGfx.visible = vis;
    if (prop.airContainer) prop.airContainer.visible = vis;
    if (prop.extraContainers) {
      for (const extra of prop.extraContainers) {
        extra.container.visible = vis;
      }
    }
    if (prop.lightPool) prop.lightPool.visible = vis;
    if (!vis) return;

    const iso = worldToIso(curX, curZ);
    prop.container.position.set(iso.x, iso.y);
    if (prop.type !== 'willow_canopy') {
      prop.container.zIndex = Math.round(curZ);
    }
    const g = prop.gfx;
    g.clear();

    const rippleHex = rgbToHex(palette.ripple);
    const reedHex = rgbToHex(palette.reedStem);
    const reedHiHex = rgbToHex(palette.reedHi);
    const mossHex = rgbToHex(palette.bankMoss);
    const rimHex = rgbToHex(palette.bankRim);
    const lilyHex = rgbToHex(palette.lily);
    const lilyHiHex = rgbToHex(palette.lilyHi);
    const lotusHex = rgbToHex(palette.lotus);
    const lotusInnerHex = rgbToHex(palette.lotusInner);
    const lanHex = rgbToHex(palette.lanternGlow);

    const woodTone = mixColor(0x6d4f39, palette.bank, 0.25);
    const woodDarkTone = mixColor(0x4a3526, palette.bank, 0.34);
    const stoneTone = mixColor(0x4a5660, palette.bank, 0.28);
    const stoneHiTone = mixColor(0x62707a, palette.waveStroke, 0.25);
    const slateDarkTone = mixColor(0x323b44, palette.bank, 0.32);
    const brassTone = mixColor(0xd8a852, palette.lanternGlow, 0.3);
    const bambooTone = mixColor(0xb8a678, palette.reedHi, 0.32);
    const sway = Math.sin(nowSec * 1.5 + prop.phase) * 2.6;

    if (prop.lightPool) {
      prop.lightPool.position.set(iso.x, iso.y - 8);
      prop.lightPool.tint = prop.type === 'mirror_torii' ? rgbToHex(palette.waveStroke) : lanHex;
      prop.lightPool.alpha = (0.2 + Math.sin(nowSec * 1.8 + prop.phase) * 0.04) * lanternGlowMul;
    }

    switch (prop.type) {
      case 'wind_chime_post': {
        // 3 leaning bamboo posts spaced ~115u apart along the stream; waking past each triggers onReedPostBrushed
        const postOffsets: readonly [number, number][] = [
          [-115, -18],
          [0, 0],
          [115, 18],
        ];
        if (!prop.reedPostCooldowns) prop.reedPostCooldowns = [0, 0, 0];
        for (let pi = 0; pi < 3; pi++) {
          prop.reedPostCooldowns[pi] = Math.max(0, prop.reedPostCooldowns[pi] - dt);
          const wx = prop.x + postOffsets[pi][0];
          const wz = prop.z + postOffsets[pi][1];
          const dBoat = Math.hypot(boatX - wx, boatZ - wz);
          const hit = dBoat < 64;
          if (hit && prop.reedPostCooldowns[pi] <= 0) {
            prop.reedPostCooldowns[pi] = 2.4;
            cb?.onReedPostBrushed?.(pi as 0 | 1 | 2, wx, wz);
          }
          const rx = postOffsets[pi][0];
          const ry = postOffsets[pi][1] * ISO_SQUASH;
          const activeGlow = prop.reedPostCooldowns[pi] > 1.2 ? 0.65 : 0.34;
          g.ellipse(rx, ry + 2, 17, 7.5).stroke({
            width: prop.reedPostCooldowns[pi] > 1.2 ? 1.5 : 0.9,
            color: prop.reedPostCooldowns[pi] > 1.2 ? 0xf4cf76 : rippleHex,
            alpha: activeGlow,
          });
          const h = 34 + (pi === 1 ? 7 : 0);
          const tip = rx + prop.bend + sway;
          g.moveTo(rx, ry + 2)
            .quadraticCurveTo(rx + (prop.bend + sway) * 0.4, ry - h * 0.5, tip, ry - h)
            .stroke({ width: 1.6, color: reedHex, cap: 'round' });
          g.roundRect(tip - 1.8, ry - h + 5, 3.6, 9, 1)
            .fill(bambooTone)
            .stroke({ width: 0.95, color: INK });
          g.moveTo(tip, ry - h + 2)
            .lineTo(tip, ry - h + 5)
            .stroke({ width: 0.8, color: reedHiHex });
        }
        break;
      }
      case 'shrine_plinth': {
        const isOriginPlinth = prop.canonicalCx === 0 && prop.canonicalCz === 0;
        if (isOriginPlinth) {
          // Stamp 10 Finale: 3 weathered hexagonal carved stone harbor plinths around (195, 165)
          const offsets: readonly [number, number][] = [
            [0, -48],
            [-54, 34],
            [54, 34],
          ];
          if (prop.surfaceGfx) {
            const sg = prop.surfaceGfx;
            sg.clear();
            // Subtle connecting triangle watermark
            const pts = offsets.map(([ox, oz]) => worldToIso(prop.x + ox, prop.z + oz));
            sg.moveTo(pts[0].x, pts[0].y)
              .lineTo(pts[1].x, pts[1].y)
              .lineTo(pts[2].x, pts[2].y)
              .closePath()
              .stroke({
                width: 1.15,
                color: this.finalePlinthsLit.every(Boolean) ? 0xf6d982 : rippleHex,
                alpha: this.finalePlinthsLit.every(Boolean) ? 0.52 : 0.22,
              });
            for (let pi = 0; pi < 3; pi++) {
              const pIso = pts[pi];
              const lit = this.finalePlinthsLit[pi];
              // Live animated concentric water rings rippling softly outward from each plinth
              for (let ring = 0; ring < 2; ring++) {
                const rp = (nowSec * 0.42 + pi * 0.31 + ring * 0.5) % 1;
                const rr = 21 + rp * 16;
                sg.ellipse(pIso.x, pIso.y + 2, rr, rr * ISO_SQUASH).stroke({
                  width: lit ? 1.35 : 0.95,
                  color: lit ? 0xf4cf76 : rippleHex,
                  alpha: (1 - rp) * (lit ? 0.62 : 0.34),
                });
              }
              if (lit) {
                sg.ellipse(pIso.x, pIso.y + 1, 22, 11.5).fill({
                  color: lanHex,
                  alpha: 0.26 + Math.sin(nowSec * 2.4 + pi) * 0.06,
                });
              }
            }
          }
          for (let pi = 0; pi < 3; pi++) {
            const rx = offsets[pi][0];
            const ry = offsets[pi][1] * ISO_SQUASH;
            const lit = this.finalePlinthsLit[pi];
            drawProceduralPlinth(
              g,
              rx,
              ry,
              lit,
              nowSec,
              pi,
              stoneTone,
              stoneHiTone,
              slateDarkTone,
              mossHex,
              lanHex,
            );
          }
        } else {
          if (prop.surfaceGfx) {
            const sg = prop.surfaceGfx;
            sg.clear();
            const rp = (nowSec * 0.36 + prop.phase) % 1;
            const rr = 24 + rp * 14;
            sg.ellipse(iso.x, iso.y + 2, rr, rr * ISO_SQUASH).stroke({
              width: 0.95,
              color: rippleHex,
              alpha: (1 - rp) * 0.34,
            });
            sg.ellipse(iso.x, iso.y + 2, 30, 16.5).stroke({
              width: 1.0,
              color: rippleHex,
              alpha: 0.3,
            });
          }
          drawProceduralPlinth(
            g,
            0,
            0,
            false,
            nowSec,
            0,
            stoneTone,
            stoneHiTone,
            slateDarkTone,
            mossHex,
            lanHex,
          );
        }
        break;
      }
      case 'offering_rock': {
        const boatDist = Math.hypot(boatX - prop.x, boatZ - prop.z);
        if (boatDist < 75 && cb) {
          for (const ch of this.chunks.values()) {
            for (const pad of ch.pads) {
              if (
                pad.frog?.present &&
                !pad.frog.leaping &&
                Math.hypot(pad.x - prop.x, pad.z - prop.z) < 120
              ) {
                this.triggerFrogLeap(pad, pad.x - prop.x, pad.z - prop.z, cb);
              }
            }
          }
        }
        g.ellipse(0, 2, 29, 16).stroke({ width: 1.0, color: rippleHex, alpha: 0.34 });
        g.ellipse(0, 0, 26, 14).fill(stoneTone).stroke({ width: 1.5, color: INK });
        g.ellipse(-2, -5.5, 18, 9.2).fill(mossHex).stroke({ width: 1.2, color: INK });
        g.ellipse(4, -6, 6.5, 3.3).fill(slateDarkTone).stroke({ width: 1.0, color: INK });
        break;
      }
      case 'willow_canopy': {
        // Dry circular eddy rings beneath canopy during Rain
        if (prop.surfaceGfx) {
          const sg = prop.surfaceGfx;
          sg.clear();
          if (weather === 'rain') {
            sg.ellipse(iso.x, iso.y + 4, 52, 52 * ISO_SQUASH).fill({
              color: 0x0b161b,
              alpha: 0.14,
            });
            sg.ellipse(iso.x, iso.y + 4, 54, 54 * ISO_SQUASH).stroke({
              width: 1.25,
              color: rippleHex,
              alpha: 0.48,
            });
            sg.ellipse(iso.x, iso.y + 4, 42, 42 * ISO_SQUASH).stroke({
              width: 0.9,
              color: rippleHex,
              alpha: 0.28,
            });
          }
        }
        // Grounded mossy islet & gnarled trunk anchored to the side so water under (px, pz) stays clear
        const trunkIso = prop.extraContainers?.[0]
          ? worldToIso(prop.extraContainers[0].x, prop.extraContainers[0].z)
          : { x: iso.x - 56, y: iso.y - 10 };
        const trunkRelX = trunkIso.x - iso.x;
        const trunkRelY = trunkIso.y - iso.y;
        if (prop.extraContainers?.[0]) {
          const tc = prop.extraContainers[0];
          tc.container.position.set(trunkIso.x, trunkIso.y);
          tc.container.zIndex = Math.round(tc.z);
          const tg = tc.gfx;
          tg.clear();
          tg.ellipse(0, 2, 26, 14).stroke({ width: 1.0, color: rippleHex, alpha: 0.34 });
          tg.ellipse(0, 0, 22, 12.2)
            .fill(rgbToHex(palette.bank))
            .stroke({ width: 1.5, color: rimHex, alpha: 0.8 });
          tg.ellipse(-1, -2.5, 16, 8.6)
            .fill(mossHex)
            .stroke({ width: 1.05, color: INK, alpha: 0.55 });
          // Leaning gnarled willow trunk rising up to the canopy bough
          tg.moveTo(-6, -2)
            .quadraticCurveTo(3, -24, 18, -42)
            .lineTo(26, -39)
            .quadraticCurveTo(12, -20, 6, -1)
            .closePath()
            .fill(woodDarkTone)
            .stroke({ width: 1.45, color: INK, join: 'round' });
        }

        // Overhead arching bough + layered leafy crown + varied drooping weeping fronds (airLayer)
        const breeze = Math.sin(nowSec * 1.15 + prop.phase) * 4.2 + clamp(prop.bend * 0.25, -4, 4);
        g.moveTo(trunkRelX + 18, trunkRelY - 40)
          .quadraticCurveTo(trunkRelX * 0.35, -62, 18, -50)
          .stroke({ width: 5.5, color: INK, cap: 'round' });
        g.moveTo(trunkRelX + 18, trunkRelY - 40)
          .quadraticCurveTo(trunkRelX * 0.35, -62, 18, -50)
          .stroke({ width: 3.2, color: woodTone, cap: 'round' });

        // Soft layered foliage crown clusters
        for (const [cx, cy, rx, ry, col] of [
          [-24, -54, 22, 11, mossHex],
          [4, -60, 26, 13, lilyHex],
          [24, -52, 18, 10, mossHex],
          [-4, -54, 19, 9.5, lilyHiHex],
        ] as const) {
          g.ellipse(cx + breeze * 0.2, cy, rx, ry)
            .fill({ color: col, alpha: 0.88 })
            .stroke({ width: 1.25, color: INK, alpha: 0.78 });
        }

        // Clustered, varied-length weeping tendrils with angled willow leaves (no rigid grid!)
        const strands: [number, number, number, number][] = [
          [-38, -50, 24, -0.3],
          [-29, -52, 34, -0.15],
          [-18, -54, 29, 0.1],
          [-8, -55, 39, -0.2],
          [2, -55, 31, 0.2],
          [13, -53, 37, 0.15],
          [23, -50, 27, 0.3],
          [32, -48, 21, 0.4],
        ];
        for (const [idx, [sx, sy, len, curve]] of strands.entries()) {
          const localSway = breeze * (0.7 + (idx % 3) * 0.18) + Math.sin(nowSec * 1.6 + idx) * 1.4;
          const midX = sx + localSway * 0.45 + curve * 5;
          const midY = sy + len * 0.52;
          const tipX = sx + localSway + curve * 9;
          const tipY = sy + len;
          g.moveTo(sx, sy)
            .quadraticCurveTo(midX, midY, tipX, tipY)
            .stroke({ width: 1.25, color: mossHex, alpha: 0.78, cap: 'round' });
          for (const frac of [0.35, 0.65, 0.92]) {
            const lx = lerp(sx, tipX, frac);
            const ly = lerp(sy, tipY, frac);
            g.ellipse(lx + (idx % 2 === 0 ? 1.5 : -1.5), ly, 2.8, 1.2).fill({
              color: frac > 0.7 ? reedHiHex : lilyHex,
              alpha: 0.72,
            });
          }
        }
        break;
      }
      case 'giant_lotus_altar': {
        if (prop.surfaceGfx) {
          const sg = prop.surfaceGfx;
          sg.clear();
          const lilyDarkHex = rgbToHex(palette.lilyDark);
          const notchA = 0.4 + (prop.phase % 1.2);
          const gap = 0.22;
          const padR = 36;

          // Stamp 09: 3 equilateral pale breathing rings (r = 180u) during Dawn + (Still or Mist)
          const showTriangle = timeOfDay === 'dawn' && (weather === 'still' || weather === 'mist');
          if (showTriangle || this.lotusTriangleLit.some(Boolean)) {
            const triR = 180;
            const corners = [0, 1, 2].map((i) => {
              const a = -Math.PI / 2 + (i * Math.PI * 2) / 3;
              return worldToIso(prop.x + Math.cos(a) * triR, prop.z + Math.sin(a) * triR);
            });
            for (let i = 0; i < 3; i++) {
              const next = (i + 1) % 3;
              if (this.lotusTriangleLit[i] && this.lotusTriangleLit[next]) {
                sg.moveTo(corners[i].x, corners[i].y)
                  .lineTo(corners[next].x, corners[next].y)
                  .stroke({ width: 2.0, color: 0xf4cf76, alpha: 0.68, cap: 'round' });
              }
            }
            for (let i = 0; i < 3; i++) {
              const c = corners[i];
              const lit = this.lotusTriangleLit[i];
              const pulse = 1 + Math.sin(nowSec * 2.1 + i * 2.1) * 0.08;
              sg.ellipse(c.x, c.y, 26 * pulse, 26 * ISO_SQUASH * pulse).stroke({
                width: lit ? 2.0 : 1.15,
                color: lit ? 0xf6d982 : 0xe9eef0,
                alpha: lit ? 0.8 : 0.36,
              });
            }
          }

          // Water shadow
          sg.ellipse(iso.x, iso.y + 3.2, padR * 1.04, padR * ISO_SQUASH * 1.04).fill({
            color: 0x060b10,
            alpha: 0.26,
          });

          // Notched, 8-lobed scalloped giant lotus pad
          sg.moveTo(iso.x, iso.y);
          for (let s = 0; s <= 32; s++) {
            const a = notchA + gap + ((Math.PI * 2 - gap * 2) * s) / 32;
            const lobe = 1 + Math.abs(Math.sin((a - notchA) * 4)) * 0.085;
            sg.lineTo(
              iso.x + Math.cos(a) * padR * lobe,
              iso.y + Math.sin(a) * padR * ISO_SQUASH * lobe,
            );
          }
          sg.closePath().fill(lilyHex).stroke({ width: 1.4, color: INK });

          // Soft sunlit highlight & 7 radial pad veins
          sg.ellipse(iso.x - 5, iso.y - 2, padR * 0.48, padR * ISO_SQUASH * 0.42).fill({
            color: lilyHiHex,
            alpha: 0.34,
          });
          for (let v = 0; v < 7; v++) {
            const va = notchA + 0.75 + v * 0.78;
            sg.moveTo(iso.x, iso.y)
              .lineTo(
                iso.x + Math.cos(va) * padR * 0.74,
                iso.y + Math.sin(va) * padR * ISO_SQUASH * 0.74,
              )
              .stroke({ width: 0.9, color: lilyDarkHex, alpha: 0.55 });
          }

          // Helper to draw pointed petals oriented radially around the center
          const drawRadialPetal = (
            cx: number,
            cy: number,
            angle: number,
            dist: number,
            len: number,
            wid: number,
            fillHex: number,
          ): void => {
            const dx = Math.cos(angle);
            const dy = Math.sin(angle) * ISO_SQUASH;
            const px = -Math.sin(angle);
            const py = Math.cos(angle) * ISO_SQUASH;
            const bx = cx + dx * dist;
            const by = cy + dy * dist;
            const tx = cx + dx * (dist + len);
            const ty = cy + dy * (dist + len);
            const mx = cx + dx * (dist + len * 0.48);
            const my = cy + dy * (dist + len * 0.48);
            sg.moveTo(bx, by)
              .quadraticCurveTo(mx + px * wid, my + py * wid, tx, ty)
              .quadraticCurveTo(mx - px * wid, my - py * wid, bx, by)
              .closePath()
              .fill(fillHex)
              .stroke({ width: 1.0, color: INK, join: 'round' });
          };

          const blossomY = iso.y - 3.5;
          const awakened = prop.lotusAwakenedCount ?? 0;
          const bloomScale = awakened >= 5 ? 1.24 : 1.0;

          // 5 concentric lotus buds arranged around the Giant Center Lotus
          for (let b = 0; b < 5; b++) {
            const ba = (b / 5) * Math.PI * 2 + prop.phase * 0.4;
            const bx = iso.x + Math.cos(ba) * 60;
            const by = iso.y + Math.sin(ba) * 60 * ISO_SQUASH;
            const isOpen = b < awakened;

            sg.ellipse(bx, by + 1.8, 10.5, 6.2)
              .fill(lilyHex)
              .stroke({ width: 1.0, color: INK });
            if (isOpen) {
              for (let p = 0; p < 5; p++) {
                drawRadialPetal(
                  bx,
                  by - 1.5,
                  (p / 5) * Math.PI * 2 + ba,
                  1.5,
                  6.2,
                  2.3,
                  lotusInnerHex,
                );
              }
              sg.circle(bx, by - 1.8, 2.1)
                .fill(0xf5cf72)
                .stroke({ width: 0.75, color: INK });
            } else {
              // Closed green-tipped pink bud
              sg.moveTo(bx, by - 7.5)
                .quadraticCurveTo(bx + 3.8, by - 2.5, bx, by + 0.5)
                .quadraticCurveTo(bx - 3.8, by - 2.5, bx, by - 7.5)
                .closePath()
                .fill(lotusHex)
                .stroke({ width: 0.9, color: INK });
            }
          }

          if (awakened >= 5) {
            sg.ellipse(iso.x, iso.y, 44, 44 * ISO_SQUASH).stroke({
              width: 1.25,
              color: 0xf4cf76,
              alpha: 0.46 + Math.sin(nowSec * 2.2) * 0.14,
            });
          }

          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * Math.PI * 2 + nowSec * 0.03;
            drawRadialPetal(iso.x, blossomY, a, 3.5, 16.5 * bloomScale, 5.2 * bloomScale, lotusHex);
          }
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2 + 0.3 + nowSec * 0.03;
            drawRadialPetal(
              iso.x,
              blossomY - 1.5,
              a,
              2.2,
              11.2 * bloomScale,
              3.8 * bloomScale,
              lotusInnerHex,
            );
          }
          sg.ellipse(iso.x, blossomY - 2.2, 4.4 * bloomScale, 3.0 * bloomScale)
            .fill(brassTone)
            .stroke({ width: 0.95, color: INK });
        }
        break;
      }
      case 'bell_buoy': {
        // Stamp 02: 2 brass buoys rocking in sync with pulseBeatPhase (1-2-3-[open 4th beat warm ring])
        const beatRaw = ((pulseBeatPhase % 4) + 4) % 4;
        const beatIdx = Math.floor(beatRaw);
        const beatFrac = beatRaw - beatIdx;
        if (prop.lastBuoyBeatIdx !== beatIdx) {
          prop.lastBuoyBeatIdx = beatIdx;
          if (Math.hypot(boatX - prop.x, boatZ - prop.z) < 420) {
            cb?.onBuoyToll?.(prop.x, prop.z, beatIdx);
          }
        }
        const isFourthBeat = beatIdx === 3;
        const beatRock = isFourthBeat ? 0 : Math.sin(beatFrac * Math.PI) * 5.2;
        const buoyOffsets: readonly [number, number][] = [
          [0, 0],
          [72, -26],
        ];
        for (let bi = 0; bi < 2; bi++) {
          const rx = buoyOffsets[bi][0];
          const ry = buoyOffsets[bi][1] * ISO_SQUASH;
          const tilt = clamp(prop.bend * 0.6, -5, 5) + beatRock * (bi === 0 ? 1 : -1);
          const bob = Math.sin(nowSec * 2.4 + prop.phase + bi * 1.4) * 1.4;
          const ringColor = isFourthBeat ? 0xf6d982 : rippleHex;
          const ringAlpha = isFourthBeat ? 0.42 + Math.sin(beatFrac * Math.PI) * 0.35 : 0.38;
          g.ellipse(
            rx,
            ry + 2,
            16.5 + (isFourthBeat ? beatFrac * 10 : 0),
            8.2 + (isFourthBeat ? beatFrac * 5 : 0),
          ).stroke({
            width: isFourthBeat ? 1.4 : 1.0,
            color: ringColor,
            alpha: ringAlpha,
          });
          g.ellipse(rx, ry + bob, 13.5, 6.8)
            .fill(woodTone)
            .stroke({ width: 1.4, color: INK });
          g.ellipse(rx, ry + bob - 1.5, 8.5, 4.0)
            .fill(woodDarkTone)
            .stroke({ width: 0.95, color: INK });
          g.moveTo(rx - 7, ry + bob - 1)
            .lineTo(rx + tilt, ry + bob - 25)
            .lineTo(rx + 7, ry + bob - 1)
            .stroke({ width: 1.5, color: INK, join: 'round' });
          g.circle(rx + tilt, ry + bob - 16, 3.6)
            .fill(isFourthBeat ? 0xffe69c : brassTone)
            .stroke({ width: 1.1, color: INK });
        }
        break;
      }
      case 'ruined_boardwalk': {
        // 3 boardwalk spans + Patient Wading Heron cyclic puzzle state machine
        const spanOffsets: readonly [number, number][] = [
          [-78, -14],
          [0, 0],
          [78, 14],
        ];
        for (const [sx, sz] of spanOffsets) {
          const rx = sx;
          const ry = sz * ISO_SQUASH;
          g.ellipse(rx, ry + 2, 34, 15).stroke({ width: 0.95, color: rippleHex, alpha: 0.32 });
          for (let i = -2; i <= 2; i++) {
            const px = rx + i * 12;
            const pz = ry + (i % 2) * 3;
            g.roundRect(px - 2.6, pz - 16, 5.2, 17, 1.2)
              .fill(woodDarkTone)
              .stroke({ width: 1.2, color: INK });
          }
          g.roundRect(rx - 28, ry - 7, 56, 6.5, 1.5)
            .fill(woodTone)
            .stroke({ width: 1.3, color: INK });
        }

        const bDist = Math.hypot(boatX - prop.x, boatZ - prop.z);
        const bSpd = Math.hypot(boatVx, boatVz);
        let hState: HeronPuzzlePhase = prop.heronState ?? 'idle';
        let hTimer = (prop.heronStateTimer ?? 5.5) - dt;
        const heronFlightMax = 4.8;

        if (hState === 'idle') {
          prop.heronPresent = true;
          if (hTimer <= 0) {
            hState = 'watch';
            hTimer = 2.8;
            prop.heronWatchCallFired = false;
          }
        } else if (hState === 'watch') {
          prop.heronPresent = true;
          if (!prop.heronWatchCallFired && bDist < 360) {
            prop.heronWatchCallFired = true;
            cb?.onHeronCall?.(prop.x, prop.z);
          }
          // Flushed if motor active or fast stroke during watch
          if (bDist < 185 && (motorActive || bSpd >= 28)) {
            hState = 'flight';
            prop.heronPresent = false;
            prop.heronFlushed = true;
            prop.heronFlightT = 0.01;
            prop.heronFlightDir = prop.x >= boatX ? 1 : -1;
            prop.heronReturnTimer = 10.0;
            hTimer = 10.0;
          } else if (hTimer <= 0) {
            hState = 'idle';
            hTimer = 5.5;
          }
        } else {
          // flight
          prop.heronPresent = false;
          if ((prop.heronFlightT ?? 0) > 0 && (prop.heronFlightT ?? 0) < heronFlightMax) {
            prop.heronFlightT = (prop.heronFlightT ?? 0) + dt;
          } else {
            prop.heronFlightT = 0;
          }
          prop.heronReturnTimer = Math.max(0, (prop.heronReturnTimer ?? 0) - dt);
          if ((prop.heronReturnTimer ?? 0) <= 0) {
            hState = 'idle';
            hTimer = 5.5;
            prop.heronPresent = true;
            prop.heronFlushed = false;
            prop.heronFlightT = 0;
          }
        }
        prop.heronState = hState;
        prop.heronStateTimer = hTimer;

        this.lastHeronPuzzleState = {
          heronState: hState,
          heronWatching: hState === 'watch',
          flushed: prop.heronFlushed ?? false,
          spans: spanOffsets.map(([sx, sz]) => ({ x: prop.x + sx, z: prop.z + sz })),
        };

        if (prop.airGfx) prop.airGfx.clear();
        if (prop.heronPresent) {
          drawPerchedHeron(g, 9, -7, nowSec, prop.phase, hState, palette);
        } else if (
          (prop.heronFlightT ?? 0) > 0 &&
          (prop.heronFlightT ?? 0) < heronFlightMax &&
          prop.airContainer &&
          prop.airGfx
        ) {
          const ft = prop.heronFlightT ?? 0;
          const dir = prop.heronFlightDir ?? 1;
          const climbProgress = clamp(ft / heronFlightMax, 0, 1);
          const horiz = dir * (10 + ft * 52 + ft * ft * 6.5);
          const alt = 24 + ft * 34 + Math.sin(climbProgress * Math.PI * 0.8) * 18;
          const fadeOut = clamp((heronFlightMax - ft) / 1.15, 0, 1);

          // Live inverted shimmering water reflection & shadow gliding under the flying heron
          const shadowAlpha = clamp(1 - alt / 160, 0, 1) * 0.22 * fadeOut;
          if (shadowAlpha > 0.01) {
            const refSpan = 13 + Math.sin(ft * 14.2) * 5;
            g.ellipse(horiz, 6 + ft * 3, 14, 5.2).fill({ color: 0x060b10, alpha: shadowAlpha });
            g.ellipse(horiz + Math.sin(nowSec * 3.2) * 1.8, 12 + ft * 3.4, refSpan, 3.6).fill({
              color: mixColor(0x9ab0bf, palette.waveStroke, 0.4),
              alpha: shadowAlpha * 0.82,
            });
          }

          prop.airContainer.position.set(iso.x, iso.y);
          drawFlyingHeron(prop.airGfx, horiz, -alt, dir, ft, fadeOut);
        }
        break;
      }
      case 'sun_cairn': {
        // Stamp 08: 3 submerged mossy slate waystones carved toward sun_cairn + glowing target lily cluster ~210u away
        const clusterAngle = Math.atan2(0.42, 0.91);
        const clusterX = prop.x + Math.cos(clusterAngle) * 210;
        const clusterZ = prop.z + Math.sin(clusterAngle) * 210;
        const markerAlpha = clamp(0.14 + jadeClarity * 0.78, 0.14, 0.92);
        if (prop.surfaceGfx) {
          const sg = prop.surfaceGfx;
          sg.clear();
          const cIso = worldToIso(clusterX, clusterZ);
          const pulse = 1 + Math.sin(nowSec * 2.0) * 0.08;
          sg.ellipse(cIso.x, cIso.y, 26 * pulse, 26 * ISO_SQUASH * pulse).stroke({
            width: 1.3,
            color: 0xa6e8d4,
            alpha: clamp(0.2 + jadeClarity * 0.55, 0.2, 0.75),
          });
          sg.ellipse(cIso.x, cIso.y, 12, 7).fill({
            color: lilyHex,
            alpha: clamp(0.45 + jadeClarity * 0.45, 0.45, 0.9),
          });
          for (let mi = 0; mi < 3; mi++) {
            const t = 0.26 + mi * 0.24;
            const mx = lerp(prop.x, clusterX, t);
            const mz = lerp(prop.z, clusterZ, t);
            const mIso = worldToIso(mx, mz);
            drawProceduralSubmergedSlate(
              sg,
              mIso.x,
              mIso.y,
              prop.x - mx,
              (prop.z - mz) * ISO_SQUASH,
              markerAlpha,
              nowSec,
              mi,
            );
          }
        }
        g.ellipse(0, 2, 22, 11).stroke({ width: 0.95, color: rippleHex, alpha: 0.35 });
        g.ellipse(0, 0, 18, 9.2).fill(stoneTone).stroke({ width: 1.4, color: INK });
        g.ellipse(0, -6.5, 12.5, 6.0).fill(stoneHiTone).stroke({ width: 1.25, color: INK });
        g.ellipse(0, -13, 8.5, 4.2).fill(stoneTone).stroke({ width: 1.15, color: INK });
        g.ellipse(0, -18.5, 5.2, 2.8).fill(stoneHiTone).stroke({ width: 1.05, color: INK });
        g.ellipse(0, -23, 3.0, 1.8).fill(rimHex).stroke({ width: 0.95, color: INK });
        break;
      }
      case 'mirror_torii': {
        if (prop.surfaceGfx) {
          const sg = prop.surfaceGfx;
          sg.clear();
          const mirrorLocked = isSlackTide && timeOfDay === 'midnight' && weather === 'still';
          sg.ellipse(iso.x, iso.y + 2, 54, 22).stroke({
            width: mirrorLocked ? 1.8 : 1.05,
            color: mirrorLocked ? 0xebf4ff : rippleHex,
            alpha: mirrorLocked ? 0.78 : 0.4,
          });
          sg.ellipse(iso.x, iso.y + 1, 44, 17).fill({
            color: mirrorLocked ? 0xdbeaff : rgbToHex(palette.waveStroke),
            alpha: mirrorLocked ? 0.3 : 0.16,
          });
          // Shimmering crescent water reflection between twin pillars
          const shimmer = mirrorLocked ? 0 : Math.sin(nowSec * 2.2) * 2.2;
          sg.ellipse(iso.x + shimmer, iso.y + 1, 14, 7.5).fill({
            color: 0xf4f7ff,
            alpha: mirrorLocked ? 0.82 : 0.28,
          });
          sg.ellipse(iso.x + shimmer + 4.5, iso.y - 0.5, 11.5, 6.5).fill({
            color: rgbToHex(palette.water),
            alpha: mirrorLocked ? 0.92 : 0.55,
          });
        }
        const offset = SIGNATURE_PROP_PHYSICS.mirror_torii.pillarOffsetX ?? 62;
        if (prop.extraContainers) {
          for (const extra of prop.extraContainers) {
            const pIso = worldToIso(extra.x, extra.z);
            extra.container.position.set(pIso.x, pIso.y);
            extra.container.zIndex = Math.round(extra.z);
            const pg = extra.gfx;
            pg.clear();
            pg.ellipse(0, 2, 11, 5.2).stroke({ width: 0.95, color: rippleHex, alpha: 0.38 });
            pg.ellipse(0, 0, 8.5, 4.2).fill(slateDarkTone).stroke({ width: 1.25, color: INK });
            pg.roundRect(-4.2, -42, 8.4, 43, 1.6)
              .fill(stoneTone)
              .stroke({ width: 1.45, color: INK });
          }
        }
        if (prop.airContainer && prop.airGfx) {
          prop.airContainer.position.set(iso.x, iso.y);
          const ag = prop.airGfx;
          ag.clear();
          const span = offset + 12;
          ag.roundRect(-span + 4, -36, (span - 4) * 2, 5.2, 1.5)
            .fill(stoneHiTone)
            .stroke({ width: 1.35, color: INK });
          ag.moveTo(-span - 5, -45)
            .quadraticCurveTo(0, -51, span + 5, -45)
            .lineTo(span + 1, -39.5)
            .quadraticCurveTo(0, -44.5, -span - 1, -39.5)
            .closePath()
            .fill(slateDarkTone)
            .stroke({ width: 1.45, color: INK, join: 'round' });
        }
        break;
      }
      case 'hollow_stump': {
        g.ellipse(0, 2, 26, 13.5).stroke({ width: 0.95, color: rippleHex, alpha: 0.34 });
        g.ellipse(0, 0, 23, 12).fill(woodDarkTone).stroke({ width: 1.45, color: INK });
        g.roundRect(-16, -21, 32, 22, 5).fill(woodTone).stroke({ width: 1.4, color: INK });
        g.ellipse(0, -20.5, 14.5, 6.8).fill(woodDarkTone).stroke({ width: 1.25, color: INK });
        g.ellipse(0, -20, 7.2, 3.4).fill({ color: lanHex, alpha: 0.78 });
        g.ellipse(-13, -5, 7.5, 3.8).fill(mossHex).stroke({ width: 1.0, color: INK });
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
