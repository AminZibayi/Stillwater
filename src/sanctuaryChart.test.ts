import { describe, expect, it } from 'vitest';
import {
  getBiomeAt,
  getChunkLanternWorldPos,
  getChunkPierWorldPos,
  hasOutpostPier,
} from './biomes';
import { type StillwaterSaveV1, createDefaultSave } from './persistence';
import { CHART_H, CHART_W, buildSanctuaryChartData } from './sanctuaryChart';
import { CHUNK_SIZE } from './theme';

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

    // Origin Boathouse (-195, -180) and lan:0,0 (340, -210)
    expect(getChunkPierWorldPos(0, 0)).toEqual({ x: -195, z: -180 });
    expect(getChunkLanternWorldPos(0, 0)).toEqual({ x: 340, z: -210 });

    expect(chart.sanctuaries).toHaveLength(1);
    const lantern = chart.sanctuaries[0];
    const dist = Math.hypot(lantern.x - chart.boathousePos.x, lantern.y - chart.boathousePos.y);
    expect(dist).toBeGreaterThan(12);
    expect(lantern.x).toBeGreaterThan(chart.boathousePos.x);
    expect(lantern.y).toBeLessThan(chart.boathousePos.y);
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

  it('wraps legacy out-of-bounds chunk keys onto the 8x8 torus with constant chart framing in [100..860] x [50..490]', () => {
    const save = makeSave({
      discoveredChunks: ['0,0', '8,-6', '-7,5'],
      litSanctuaries: ['lan:0,0', 'lan:8,-6', 'lan:-7,5'],
    });
    const chart = buildSanctuaryChartData(save);
    const baseChart = buildSanctuaryChartData(createDefaultSave());

    // Fixed toroidal scale ensures origin boathouse never shifts as more pond is discovered
    expect(chart.boathousePos).toEqual(baseChart.boathousePos);
    expect(chart.cells.some((c) => c.key === '0,2')).toBe(true);
    expect(chart.cells.some((c) => c.key === '1,-3')).toBe(true);

    for (const cell of chart.cells) {
      expect(cell.x).toBeGreaterThanOrEqual(100);
      expect(cell.x + cell.width).toBeLessThanOrEqual(860);
      expect(cell.y).toBeGreaterThanOrEqual(50);
      expect(cell.y + cell.height).toBeLessThanOrEqual(490);
    }

    for (const sanctuary of chart.sanctuaries) {
      expect(sanctuary.x).toBeGreaterThanOrEqual(100);
      expect(sanctuary.x).toBeLessThanOrEqual(860);
      expect(sanctuary.y).toBeGreaterThanOrEqual(50);
      expect(sanctuary.y).toBeLessThanOrEqual(490);
    }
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
