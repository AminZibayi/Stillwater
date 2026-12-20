import { describe, expect, it } from 'vitest';
import {
  WORLD_MAX_CHUNK_X,
  WORLD_MAX_CHUNK_Z,
  WORLD_MIN_CHUNK_X,
  WORLD_MIN_CHUNK_Z,
  getBiomeAt,
  getChunkLanternWorldPos,
  getChunkPierWorldPos,
  hasOutpostPier,
} from './content/biomes';
import { CHUNK_SIZE } from './content/palettes';
import { type StillwaterSaveV1, createDefaultSave } from './platform/persistence';
import { CHART_H, CHART_W, buildSanctuaryChartData } from './sanctuaryChart';

function makeSave(overrides: Partial<StillwaterSaveV1>): StillwaterSaveV1 {
  return {
    ...createDefaultSave(),
    ...overrides,
  };
}

describe('Sanctuary Cartography Chart Projection', () => {
  it('renders Run-1 default save with strict Fog-of-War and NE lantern separation', () => {
    const save = createDefaultSave();
    const chart = buildSanctuaryChartData(save);

    expect(chart.cells).toHaveLength(1);
    expect(chart.cells[0].key).toBe('0,0');
    expect(chart.cells[0].biomeId).toBe('lantern_cove');

    expect(chart.labels).toHaveLength(1);
    expect(chart.labels[0].biomeId).toBe('lantern_cove');

    // All 4 outer edges of chunk (0,0) are frontiers; zero biome borders yet
    expect(chart.borders).toHaveLength(4);
    expect(chart.borders.every((edge) => edge.kind === 'frontier')).toBe(true);

    // Run-1 starts with zero lit sanctuaries (strict organic onboarding)
    expect(chart.sanctuaries).toHaveLength(0);

    // Origin Boathouse (-195, -180) and lan:0,0 (340, -210)
    expect(getChunkPierWorldPos(0, 0)).toEqual({ x: -195, z: -180 });
    expect(getChunkLanternWorldPos(0, 0)).toEqual({ x: 340, z: -210 });

    const litChart = buildSanctuaryChartData(makeSave({ litSanctuaries: ['lan:0,0'] }));
    expect(litChart.sanctuaries).toHaveLength(1);
    const lantern = litChart.sanctuaries[0];
    const dist = Math.hypot(
      lantern.x - litChart.boathousePos.x,
      lantern.y - litChart.boathousePos.y,
    );
    expect(dist).toBeGreaterThan(12);
    expect(lantern.x).toBeGreaterThan(litChart.boathousePos.x);
    expect(lantern.y).toBeLessThan(litChart.boathousePos.y);
  });

  it('projects N/NE travel sanctuaries and N/NE labels strictly into N/NE quadrant', () => {
    const save = makeSave({
      discoveredChunks: ['0,0', '0,-1', '1,-1', '1,-2'],
      litSanctuaries: ['lan:0,0', 'lan:0,-1', 'lan:1,-2'],
    });
    const chart = buildSanctuaryChartData(save);

    expect(chart.cells).toHaveLength(4);
    expect(chart.sanctuaries).toHaveLength(3);

    for (const sanctuary of chart.sanctuaries) {
      expect(sanctuary.x).toBeGreaterThanOrEqual(CHART_W * 0.5);
      expect(sanctuary.y).toBeLessThan(CHART_H * 0.5);
    }

    // Check labels of N/NE biome regions (excluding Origin chunk (0,0)-only Lantern Cove if isolated)
    const originBiome = getBiomeAt(0, 0).id;
    const neChunksShareOrigin = getBiomeAt(0, -1).id === originBiome;
    for (const label of chart.labels) {
      if (!neChunksShareOrigin && label.biomeId === originBiome) {
        continue;
      }
      expect(label.x).toBeGreaterThanOrEqual(CHART_W * 0.5);
      expect(label.y).toBeLessThan(CHART_H * 0.5);
    }
  });

  it('detects biome borders, suppresses intra-biome borders, and emits frontiers on undiscovered edges', () => {
    // Find an adjacent orthogonal pair with the same biome and one with a different biome
    let samePair: [[number, number], [number, number]] | null = null;
    let diffPair: [[number, number], [number, number]] | null = null;

    for (let cz = -6; cz <= 6 && (!samePair || !diffPair); cz++) {
      for (let cx = -6; cx <= 6 && (!samePair || !diffPair); cx++) {
        const b = getBiomeAt(cx, cz).id;
        const right = getBiomeAt(cx + 1, cz).id;
        if (!samePair && right === b) {
          samePair = [
            [cx, cz],
            [cx + 1, cz],
          ];
        }
        if (!diffPair && right !== b) {
          diffPair = [
            [cx, cz],
            [cx + 1, cz],
          ];
        }
      }
    }

    expect(samePair).not.toBeNull();
    expect(diffPair).not.toBeNull();

    if (samePair) {
      const [a, b] = samePair;
      const chart = buildSanctuaryChartData(
        makeSave({ discoveredChunks: [`${a[0]},${a[1]}`, `${b[0]},${b[1]}`] }),
      );
      const biomeBorders = chart.borders.filter((e) => e.kind === 'biome_border');
      const frontiers = chart.borders.filter((e) => e.kind === 'frontier');
      expect(biomeBorders).toHaveLength(0);
      expect(frontiers).toHaveLength(6);
    }

    if (diffPair) {
      const [a, b] = diffPair;
      const chart = buildSanctuaryChartData(
        makeSave({ discoveredChunks: [`${a[0]},${a[1]}`, `${b[0]},${b[1]}`] }),
      );
      const biomeBorders = chart.borders.filter((e) => e.kind === 'biome_border');
      const frontiers = chart.borders.filter((e) => e.kind === 'frontier');
      expect(biomeBorders).toHaveLength(1);
      expect(frontiers).toHaveLength(6);
    }
  });

  it('fills the rectangular chart cleanly when all 128 chunks are discovered and wraps legacy keys', () => {
    const legacySave = makeSave({
      discoveredChunks: ['0,0', '16,-7', '-15,5'],
      litSanctuaries: ['lan:0,0', 'lan:16,-7', 'lan:-15,5'],
    });
    const chart = buildSanctuaryChartData(legacySave);
    const baseChart = buildSanctuaryChartData(createDefaultSave());

    expect(chart.boathousePos).toEqual(baseChart.boathousePos);
    expect(chart.cells.some((c) => c.key === '0,1')).toBe(true);
    expect(chart.cells.some((c) => c.key === '1,-3')).toBe(true);

    const all128: string[] = [];
    for (let cz = WORLD_MIN_CHUNK_Z; cz <= WORLD_MAX_CHUNK_Z; cz++) {
      for (let cx = WORLD_MIN_CHUNK_X; cx <= WORLD_MAX_CHUNK_X; cx++) {
        all128.push(`${cx},${cz}`);
      }
    }
    const fullChart = buildSanctuaryChartData(makeSave({ discoveredChunks: all128 }));
    expect(fullChart.cells).toHaveLength(128);

    const minX = Math.min(...fullChart.cells.map((c) => c.x));
    const maxX = Math.max(...fullChart.cells.map((c) => c.x + c.width));
    const minY = Math.min(...fullChart.cells.map((c) => c.y));
    const maxY = Math.max(...fullChart.cells.map((c) => c.y + c.height));
    const spanW = maxX - minX;
    const spanH = maxY - minY;

    expect(spanW).toBeGreaterThan(spanH * 1.9);
    expect(spanW).toBeGreaterThan(780);
    expect(minX).toBeGreaterThanOrEqual(55);
    expect(maxX).toBeLessThanOrEqual(905);
    expect(minY).toBeGreaterThanOrEqual(45);
    expect(maxY).toBeLessThanOrEqual(495);
  });

  it('adds deterministic ±3.5px perpendicular wobble to biome borders and reveals outpost piers only in discovered chunks', () => {
    // Locate one outpost pier chunk and one adjacent chunk with a different biome
    let outpostChunk: [number, number] | null = null;
    let diffChunk: [number, number] | null = null;
    for (let cz = -4; cz <= 4 && !outpostChunk; cz++) {
      for (let cx = -4; cx <= 4 && !outpostChunk; cx++) {
        if (hasOutpostPier(cx, cz)) {
          outpostChunk = [cx, cz];
        }
      }
    }
    for (let cz = -4; cz <= 4 && !diffChunk; cz++) {
      for (let cx = -4; cx <= 4 && !diffChunk; cx++) {
        if (getBiomeAt(cx, cz).id !== getBiomeAt(cx + 1, cz).id) {
          diffChunk = [cx, cz];
        }
      }
    }

    expect(outpostChunk).not.toBeNull();
    expect(diffChunk).not.toBeNull();

    // Without discovering outpostChunk, only boathouse pier appears
    const hiddenChart = buildSanctuaryChartData(createDefaultSave());
    expect(hiddenChart.piers).toHaveLength(1);
    expect(hiddenChart.piers[0].kind).toBe('boathouse');

    if (outpostChunk && diffChunk) {
      const [ox, oz] = outpostChunk;
      const [dx, dz] = diffChunk;
      const chart1 = buildSanctuaryChartData(
        makeSave({
          discoveredChunks: ['0,0', `${ox},${oz}`, `${dx},${dz}`, `${dx + 1},${dz}`],
        }),
      );
      const chart2 = buildSanctuaryChartData(
        makeSave({
          discoveredChunks: ['0,0', `${ox},${oz}`, `${dx},${dz}`, `${dx + 1},${dz}`],
        }),
      );

      expect(chart1.piers.some((p) => p.kind === 'outpost')).toBe(true);
      const biomeBorder1 = chart1.borders.find((b) => b.kind === 'biome_border');
      const biomeBorder2 = chart2.borders.find((b) => b.kind === 'biome_border');
      expect(biomeBorder1).toBeDefined();
      expect(biomeBorder1).toEqual(biomeBorder2);

      if (biomeBorder1) {
        const mx = (biomeBorder1.x1 + biomeBorder1.x2) * 0.5;
        const my = (biomeBorder1.y1 + biomeBorder1.y2) * 0.5;
        const offset = Math.hypot(biomeBorder1.cx - mx, biomeBorder1.cy - my);
        expect(offset).toBeLessThanOrEqual(3.5001);
      }
    }
  });

  it('repels biome labels away from the Boathouse badge and falls back to 0,0 when empty', () => {
    const emptySave = makeSave({ discoveredChunks: [] });
    const emptyChart = buildSanctuaryChartData(emptySave);
    expect(emptyChart.cells).toHaveLength(1);
    expect(emptyChart.cells[0].key).toBe('0,0');

    // Keep non-origin lantern and pier coordinates well inside their chunk bounds
    for (const [cx, cz] of [
      [1, -2],
      [-3, 4],
      [0, -1],
    ]) {
      const lan = getChunkLanternWorldPos(cx, cz);
      expect(lan.x).toBeGreaterThanOrEqual(cx * CHUNK_SIZE + 170);
      expect(lan.x).toBeLessThanOrEqual((cx + 1) * CHUNK_SIZE - 170);
      expect(lan.z).toBeGreaterThanOrEqual(cz * CHUNK_SIZE + 170);
      expect(lan.z).toBeLessThanOrEqual((cz + 1) * CHUNK_SIZE - 170);

      const pier = getChunkPierWorldPos(cx, cz);
      expect(pier.x).toBeGreaterThanOrEqual(cx * CHUNK_SIZE + 220);
      expect(pier.x).toBeLessThanOrEqual((cx + 1) * CHUNK_SIZE - 220);
      expect(pier.z).toBeGreaterThanOrEqual(cz * CHUNK_SIZE + 220);
      expect(pier.z).toBeLessThanOrEqual((cz + 1) * CHUNK_SIZE - 220);
    }

    // Surrounding chunks around Boathouse should keep labels clear of boathousePos
    const ringChart = buildSanctuaryChartData(
      makeSave({ discoveredChunks: ['0,0', '-1,0', '0,-1', '-1,-1'] }),
    );
    for (const label of ringChart.labels) {
      const nx = (label.x - ringChart.boathousePos.x) / 60;
      const ny = (label.y - ringChart.boathousePos.y) / 26;
      expect(Math.hypot(nx, ny)).toBeGreaterThanOrEqual(0.95);
    }
  });
});
