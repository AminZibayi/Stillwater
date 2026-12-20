import { describe, expect, it } from 'vitest';
import { findLotusTriangleCornerIndex, isSlackTideNow, isWellInsideChunk } from './worldQueries';

describe('src/app/systems/worldQueries', () => {
  it('isWellInsideChunk rejects boundary skims and accepts chunk interiors', () => {
    expect(isWellInsideChunk(5, 470, 18)).toBe(false);
    expect(isWellInsideChunk(935, 470, 18)).toBe(false);
    expect(isWellInsideChunk(470, 470, 18)).toBe(true);
    expect(isWellInsideChunk(-470, -470, 18)).toBe(true);
  });

  it('isSlackTideNow is true near sin(nowSec * 0.22) == 0 and false at peaks', () => {
    expect(isSlackTideNow(0)).toBe(true);
    expect(isSlackTideNow(Math.PI / (2 * 0.22))).toBe(false);
  });

  it('findLotusTriangleCornerIndex detects all 3 vertices around a giant_lotus_altar', () => {
    const altar = {
      type: 'giant_lotus_altar' as const,
      biomeId: 'lotus_basin' as const,
      x: 1000,
      z: 500,
      dist: 180,
    };
    expect(findLotusTriangleCornerIndex(1000, 320, [altar])).toBe(0);
    expect(findLotusTriangleCornerIndex(1000, 500, [altar])).toBeUndefined();
    expect(findLotusTriangleCornerIndex(1000, 320, [])).toBeUndefined();
  });
});
