import {
  type BiomeDefinition,
  getBiomeAt,
  getChunkLanternWorldPos,
  hasOutpostPier,
} from '@/content/biomes';
import { CHUNK_SIZE, ISO_SQUASH } from '@/core/iso';
import { wrapChunkX, wrapChunkZ } from '@/core/torus';

export type SignaturePropType =
  | 'wind_chime_post'
  | 'willow_canopy'
  | 'giant_lotus_altar'
  | 'bell_buoy'
  | 'shrine_plinth'
  | 'offering_rock'
  | 'ruined_boardwalk'
  | 'sun_cairn'
  | 'mirror_torii'
  | 'hollow_stump';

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

/** Resolves render-space chunk coords onto the periodic 16x8 closed-loop torus. */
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

interface ChunkRange {
  minCx: number;
  maxCx: number;
  minCz: number;
  maxCz: number;
}

interface ChunkStreamWindow {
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

interface SignaturePropPhysicsSpec {
  solid: boolean;
  colliderRadius: number;
  colliderRx?: number;
  colliderRz?: number;
  shape?: 'ball' | 'roundCuboid' | 'hex';
  pillarOffsetX?: number;
  trunkOffsetX?: number;
  trunkOffsetZ?: number;
}

export const SIGNATURE_PROP_PHYSICS: Record<SignaturePropType, SignaturePropPhysicsSpec> = {
  wind_chime_post: { solid: false, colliderRadius: 0 },
  willow_canopy: {
    solid: true,
    colliderRadius: 20,
    colliderRx: 21,
    colliderRz: 20,
    shape: 'roundCuboid',
    trunkOffsetX: -56,
    trunkOffsetZ: -18,
  },
  giant_lotus_altar: { solid: false, colliderRadius: 0 },
  bell_buoy: { solid: false, colliderRadius: 0 },
  shrine_plinth: {
    solid: true,
    colliderRadius: 18,
    colliderRx: 18,
    colliderRz: 18,
    shape: 'hex',
  },
  offering_rock: {
    solid: true,
    colliderRadius: 24,
    colliderRx: 25,
    colliderRz: 23,
    shape: 'roundCuboid',
  },
  ruined_boardwalk: {
    solid: true,
    colliderRadius: 14,
    colliderRx: 27,
    colliderRz: 10,
    shape: 'roundCuboid',
  },
  sun_cairn: {
    solid: true,
    colliderRadius: 16,
    colliderRx: 17,
    colliderRz: 15,
    shape: 'roundCuboid',
  },
  mirror_torii: {
    solid: true,
    colliderRadius: 8,
    colliderRx: 8.5,
    colliderRz: 7.5,
    shape: 'roundCuboid',
    pillarOffsetX: 62,
  },
  hollow_stump: {
    solid: true,
    colliderRadius: 21,
    colliderRx: 22,
    colliderRz: 20,
    shape: 'roundCuboid',
  },
};

export const FINALE_PLINTH_OFFSETS: readonly [number, number][] = [
  [0, -48],
  [-54, 34],
  [54, 34],
];

export const RUINED_BOARDWALK_OFFSETS: readonly [number, number][] = [
  [-78, -14],
  [0, 0],
  [78, 14],
];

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
    { x: -192, z: -182, r: 55, rx: 56, rz: 54, kind: 'islet' as const },
    { x: -140, z: -138, r: 14, rx: 16, rz: 14, kind: 'deck' as const },
    { x: -112, z: -116, r: 12, rx: 16, rz: 10, kind: 'deck' as const },
  ],
} as const;
