import alea from 'alea';
import {
  type BiomeDefinition,
  type BiomeId,
  getBiomeAt,
  getChunkLanternWorldPos,
  getChunkPierWorldPos,
  hasOutpostPier,
} from './biomes';
import type { StillwaterSaveV1 } from './persistence';
import { CHUNK_SIZE } from './theme';

export const CHART_W = 960;
export const CHART_H = 540;
export const CHART_PAD_X = 128;
export const CHART_PAD_Y = 74;

const BOATHOUSE_WORLD_POS = getChunkPierWorldPos(0, 0);
const CHUNK_KEY_RE = /^(-?\d+),(-?\d+)$/;
const SANCTUARY_KEY_RE = /^lan:(-?\d+),(-?\d+)$/;

const ORTHOGONAL_DIRS: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export interface ChartChunkCell {
  key: string;
  cx: number;
  cz: number;
  biomeId: BiomeId;
  biomeName: string;
  tintRgb: [number, number, number];
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ChartBorderEdge {
  kind: 'biome_border' | 'frontier';
  x1: number;
  y1: number;
  cx: number;
  cy: number;
  x2: number;
  y2: number;
}

export interface ChartBiomeLabel {
  biomeId: BiomeId;
  biomeName: string;
  x: number;
  y: number;
}

export interface ChartSanctuaryPoint {
  id: string;
  cx: number;
  cz: number;
  x: number;
  y: number;
}

export interface ChartPierPoint {
  kind: 'boathouse' | 'outpost';
  x: number;
  y: number;
  label?: string;
}

export interface SanctuaryChartData {
  cells: ChartChunkCell[];
  borders: ChartBorderEdge[];
  labels: ChartBiomeLabel[];
  sanctuaries: ChartSanctuaryPoint[];
  piers: ChartPierPoint[];
  boathousePos: { x: number; y: number };
}

interface ParsedChunk {
  key: string;
  cx: number;
  cz: number;
  biome: BiomeDefinition;
}

interface ParsedSanctuary {
  id: string;
  cx: number;
  cz: number;
  wx: number;
  wz: number;
}

function parseDiscoveredChunks(rawChunks: readonly string[]): Map<string, ParsedChunk> {
  const chunks = new Map<string, ParsedChunk>();
  for (const entry of rawChunks) {
    const match = CHUNK_KEY_RE.exec(entry);
    if (!match) continue;
    const cx = Number.parseInt(match[1], 10) || 0;
    const cz = Number.parseInt(match[2], 10) || 0;
    const key = `${cx},${cz}`;
    if (!chunks.has(key)) {
      chunks.set(key, { key, cx, cz, biome: getBiomeAt(cx, cz) });
    }
  }

  if (chunks.size === 0) {
    chunks.set('0,0', { key: '0,0', cx: 0, cz: 0, biome: getBiomeAt(0, 0) });
  }
  return chunks;
}

function parseLitSanctuaries(rawSanctuaries: readonly string[]): ParsedSanctuary[] {
  const seen = new Set<string>();
  const result: ParsedSanctuary[] = [];

  for (const entry of rawSanctuaries) {
    const match = SANCTUARY_KEY_RE.exec(entry);
    if (!match) continue;
    const cx = Number.parseInt(match[1], 10) || 0;
    const cz = Number.parseInt(match[2], 10) || 0;
    const id = `lan:${cx},${cz}`;
    if (seen.has(id)) continue;
    seen.add(id);

    const pos = getChunkLanternWorldPos(cx, cz);
    result.push({ id, cx, cz, wx: pos.x, wz: pos.z });
  }

  return result;
}

function computeChartScale(
  chunks: Iterable<ParsedChunk>,
  sanctuaries: readonly ParsedSanctuary[],
): number {
  let maxAbsX = Math.max(2.4 * CHUNK_SIZE, Math.abs(BOATHOUSE_WORLD_POS.x));
  let maxAbsZ = Math.max(2.4 * CHUNK_SIZE, Math.abs(BOATHOUSE_WORLD_POS.z));

  for (const chunk of chunks) {
    maxAbsX = Math.max(
      maxAbsX,
      Math.abs(chunk.cx * CHUNK_SIZE),
      Math.abs((chunk.cx + 1) * CHUNK_SIZE),
    );
    maxAbsZ = Math.max(
      maxAbsZ,
      Math.abs(chunk.cz * CHUNK_SIZE),
      Math.abs((chunk.cz + 1) * CHUNK_SIZE),
    );
  }

  for (const sanctuary of sanctuaries) {
    maxAbsX = Math.max(maxAbsX, Math.abs(sanctuary.wx));
    maxAbsZ = Math.max(maxAbsZ, Math.abs(sanctuary.wz));
  }

  return Math.min((CHART_W * 0.5 - CHART_PAD_X) / maxAbsX, (CHART_H * 0.5 - CHART_PAD_Y) / maxAbsZ);
}

function getEdgeGridCoords(
  cx: number,
  cz: number,
  dx: number,
  dz: number,
): [number, number, number, number] {
  if (dx === 1) return [cx + 1, cz, cx + 1, cz + 1];
  if (dx === -1) return [cx, cz, cx, cz + 1];
  if (dz === 1) return [cx, cz + 1, cx + 1, cz + 1];
  return [cx, cz, cx + 1, cz];
}

function buildBorders(
  chunks: ReadonlyMap<string, ParsedChunk>,
  project: (wx: number, wz: number) => { x: number; y: number },
): ChartBorderEdge[] {
  const borders: ChartBorderEdge[] = [];
  const seenEdges = new Set<string>();

  for (const chunk of chunks.values()) {
    for (const [dx, dz] of ORTHOGONAL_DIRS) {
      const neighbor = chunks.get(`${chunk.cx + dx},${chunk.cz + dz}`);
      if (neighbor && neighbor.biome.id === chunk.biome.id) {
        continue;
      }

      const [gx1, gz1, gx2, gz2] = getEdgeGridCoords(chunk.cx, chunk.cz, dx, dz);
      const edgeKey = `${gx1},${gz1}|${gx2},${gz2}`;
      if (seenEdges.has(edgeKey)) continue;
      seenEdges.add(edgeKey);

      const p1 = project(gx1 * CHUNK_SIZE, gz1 * CHUNK_SIZE);
      const p2 = project(gx2 * CHUNK_SIZE, gz2 * CHUNK_SIZE);
      const mx = (p1.x + p2.x) * 0.5;
      const my = (p1.y + p2.y) * 0.5;

      if (!neighbor) {
        borders.push({
          kind: 'frontier',
          x1: p1.x,
          y1: p1.y,
          cx: mx,
          cy: my,
          x2: p2.x,
          y2: p2.y,
        });
        continue;
      }

      const ex = p2.x - p1.x;
      const ey = p2.y - p1.y;
      const len = Math.hypot(ex, ey) || 1;
      const nx = -ey / len;
      const ny = ex / len;
      const rng = alea(`border-wobble:${edgeKey}`);
      const wobble = (rng() * 2 - 1) * 3.5;

      borders.push({
        kind: 'biome_border',
        x1: p1.x,
        y1: p1.y,
        cx: mx + nx * wobble,
        cy: my + ny * wobble,
        x2: p2.x,
        y2: p2.y,
      });
    }
  }

  return borders;
}

function buildBiomeLabels(
  chunks: ReadonlyMap<string, ParsedChunk>,
  project: (wx: number, wz: number) => { x: number; y: number },
  boathousePos: { x: number; y: number },
): ChartBiomeLabel[] {
  const labels: ChartBiomeLabel[] = [];
  const visited = new Set<string>();

  for (const start of chunks.values()) {
    if (visited.has(start.key)) continue;

    const queue: ParsedChunk[] = [start];
    visited.add(start.key);
    let sumWorldX = 0;
    let sumWorldZ = 0;
    let count = 0;

    while (queue.length > 0) {
      const curr = queue.shift();
      if (!curr) break;

      sumWorldX += (curr.cx + 0.5) * CHUNK_SIZE;
      sumWorldZ += (curr.cz + 0.5) * CHUNK_SIZE;
      count++;

      for (const [dx, dz] of ORTHOGONAL_DIRS) {
        const nextKey = `${curr.cx + dx},${curr.cz + dz}`;
        if (visited.has(nextKey)) continue;
        const next = chunks.get(nextKey);
        if (next && next.biome.id === start.biome.id) {
          visited.add(nextKey);
          queue.push(next);
        }
      }
    }

    const pos = project(sumWorldX / count, sumWorldZ / count);
    labels.push({
      biomeId: start.biome.id,
      biomeName: start.biome.name,
      x: pos.x,
      y: pos.y,
    });
  }

  repelLabels(labels, boathousePos);
  return labels;
}

function repelLabels(labels: ChartBiomeLabel[], boathousePos: { x: number; y: number }): void {
  const minX = 72;
  const maxX = CHART_W - 72;
  const minY = 40;
  const maxY = CHART_H - 40;
  const boatRx = 60;
  const boatRy = 26;
  const labelRx = 86;
  const labelRy = 22;

  for (let iter = 0; iter < 8; iter++) {
    for (const label of labels) {
      const dx = label.x - boathousePos.x;
      const dy = label.y - boathousePos.y;
      const nx = dx / boatRx;
      const ny = dy / boatRy;
      const dist = Math.hypot(nx, ny);
      if (dist < 1) {
        if (dist < 1e-4) {
          label.y += boatRy * 0.6;
        } else {
          const push = (1 - dist) * 0.75;
          label.x += (nx / dist) * boatRx * push;
          label.y += (ny / dist) * boatRy * push;
        }
      }
    }

    for (let i = 0; i < labels.length; i++) {
      for (let j = i + 1; j < labels.length; j++) {
        const a = labels[i];
        const b = labels[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const nx = dx / labelRx;
        const ny = dy / labelRy;
        const dist = Math.hypot(nx, ny);
        if (dist < 1) {
          if (dist < 1e-4) {
            a.y -= labelRy * 0.35;
            b.y += labelRy * 0.35;
          } else {
            const push = (1 - dist) * 0.45;
            const ox = (nx / dist) * labelRx * push;
            const oy = (ny / dist) * labelRy * push;
            a.x -= ox;
            a.y -= oy;
            b.x += ox;
            b.y += oy;
          }
        }
      }
    }

    for (const label of labels) {
      label.x = Math.min(maxX, Math.max(minX, label.x));
      label.y = Math.min(maxY, Math.max(minY, label.y));
    }
  }
}

/**
 * Projects discovered chunks, biomes, sanctuaries, and piers onto a calm,
 * aspect-ratio-accurate cartography chart with strict Fog-of-War.
 */
export function buildSanctuaryChartData(save: StillwaterSaveV1): SanctuaryChartData {
  const chunks = parseDiscoveredChunks(save.discoveredChunks);
  const parsedSanctuaries = parseLitSanctuaries(save.litSanctuaries);
  const scale = computeChartScale(chunks.values(), parsedSanctuaries);

  const project = (wx: number, wz: number): { x: number; y: number } => ({
    x: CHART_W * 0.5 + wx * scale,
    y: CHART_H * 0.5 + wz * scale,
  });

  const boathousePos = project(BOATHOUSE_WORLD_POS.x, BOATHOUSE_WORLD_POS.z);
  const chunkPixelSize = CHUNK_SIZE * scale;

  const cells: ChartChunkCell[] = [];
  const piers: ChartPierPoint[] = [
    {
      kind: 'boathouse',
      x: boathousePos.x,
      y: boathousePos.y,
      label: 'Origin Boathouse',
    },
  ];

  for (const chunk of chunks.values()) {
    const topLeft = project(chunk.cx * CHUNK_SIZE, chunk.cz * CHUNK_SIZE);
    cells.push({
      key: chunk.key,
      cx: chunk.cx,
      cz: chunk.cz,
      biomeId: chunk.biome.id,
      biomeName: chunk.biome.name,
      tintRgb: [chunk.biome.waterTint[0], chunk.biome.waterTint[1], chunk.biome.waterTint[2]],
      x: topLeft.x,
      y: topLeft.y,
      width: chunkPixelSize,
      height: chunkPixelSize,
    });

    if (hasOutpostPier(chunk.cx, chunk.cz)) {
      const pierWorld = getChunkPierWorldPos(chunk.cx, chunk.cz);
      const pierScreen = project(pierWorld.x, pierWorld.z);
      piers.push({
        kind: 'outpost',
        x: pierScreen.x,
        y: pierScreen.y,
        label: 'Outpost Pier',
      });
    }
  }

  const sanctuaries: ChartSanctuaryPoint[] = parsedSanctuaries.map((sanctuary) => {
    const pos = project(sanctuary.wx, sanctuary.wz);
    return {
      id: sanctuary.id,
      cx: sanctuary.cx,
      cz: sanctuary.cz,
      x: pos.x,
      y: pos.y,
    };
  });

  const borders = buildBorders(chunks, project);
  const labels = buildBiomeLabels(chunks, project, boathousePos);

  return {
    cells,
    borders,
    labels,
    sanctuaries,
    piers,
    boathousePos,
  };
}
