import { createHash } from 'node:crypto';
import { THEMES } from '@/content/palettes';
import { NullStaticColliders } from '@/sim/physics/staticColliders';
import { WorldSim } from '@/sim/world/worldSim';
import { describe, expect, it, vi } from 'vitest';
import type { WorldFrameInput } from './frameInput';
import { WorldView } from './worldView';

vi.mock('pixi-filters/glow', () => ({
  GlowFilter: class MockGlowFilter {
    public distance: number;
    public outerStrength: number;
    public color: number;
    constructor(opts?: { distance?: number; outerStrength?: number; color?: number }) {
      this.distance = opts?.distance ?? 10;
      this.outerStrength = opts?.outerStrength ?? 0;
      this.color = opts?.color ?? 0xffffff;
    }
  },
}));

const FRAME_DT = 1 / 60;
const CAPTURE_FRAMES = new Set([1, 30, 60, 120]);

interface FingerprintRow {
  label: string;
  x: number;
  y: number;
  alpha: number;
  scaleX: number;
  scaleY: number;
  rotation: number;
}

interface TransformNode {
  x: number;
  y: number;
  alpha: number;
  rotation: number;
  scale?: { x: number; y: number };
  children?: TransformNode[];
}

function collectTransforms(node: TransformNode, label: string, out: FingerprintRow[]): void {
  out.push({
    label,
    x: node.x,
    y: node.y,
    alpha: node.alpha,
    scaleX: node.scale ? node.scale.x : 1,
    scaleY: node.scale ? node.scale.y : 1,
    rotation: node.rotation,
  });
  if (node.children) {
    for (let i = 0; i < node.children.length; i++) {
      collectTransforms(node.children[i], `${label}/${i}`, out);
    }
  }
}

function round(value: number): number {
  return Number(value.toFixed(5));
}

function snapshot(world: WorldView): string {
  const rows: FingerprintRow[] = [];
  collectTransforms(world.entityLayer as unknown as TransformNode, 'entityLayer', rows);
  collectTransforms(world.subsurfaceLayer as unknown as TransformNode, 'subsurfaceLayer', rows);
  collectTransforms(world.surfaceLayer as unknown as TransformNode, 'surfaceLayer', rows);
  collectTransforms(world.terrainLayer as unknown as TransformNode, 'terrainLayer', rows);
  collectTransforms(world.airLayer as unknown as TransformNode, 'airLayer', rows);
  collectTransforms(world.lightLayer as unknown as TransformNode, 'lightLayer', rows);
  rows.sort((a, b) => (a.label < b.label ? -1 : a.label > b.label ? 1 : 0));
  const stable = rows.map((row) => ({
    label: row.label,
    x: round(row.x),
    y: round(row.y),
    alpha: round(row.alpha),
    scaleX: round(row.scaleX),
    scaleY: round(row.scaleY),
    rotation: round(row.rotation),
  }));
  return createHash('sha1').update(JSON.stringify(stable)).digest('hex');
}

function runSeededFrameCapture(): Record<number, string> {
  const world = new WorldView(new WorldSim('stillwater-frame-oracle-v1'));
  const results: Record<number, string> = {};
  try {
    world.ensureChunks(0, 0, new NullStaticColliders(), () => {});
    const callbacks = {};
    let nowSec = 0;
    for (let frame = 1; frame <= 120; frame++) {
      const t = (frame - 1) * FRAME_DT;
      const angle = t * 0.55;
      const boatX = Math.cos(angle) * 140;
      const boatZ = Math.sin(angle) * 140;
      const boatVx = -Math.sin(angle) * 140 * 0.55;
      const boatVz = Math.cos(angle) * 140 * 0.55;
      const boatFacing = Math.atan2(boatVz, boatVx);
      const frameInput: WorldFrameInput = {
        time: { dt: FRAME_DT, nowSec },
        boat: { x: boatX, z: boatZ, vx: boatVx, vz: boatVz, facing: boatFacing },
        camera: { x: boatX, z: boatZ, width: 1280, height: 720, zoom: 1 },
        environment: {
          hoverWorld: null,
          wake: [],
          palette: THEMES.dawn,
          lanternGlowMul: 1,
          fishVisibilityMul: 1,
          fishBreachFreqMul: 1,
          motorActive: false,
        },
        options: { weather: 'breeze', timeOfDay: 'dawn' },
      };
      world.updateAndRender(frameInput, callbacks);
      nowSec += FRAME_DT;
      if (CAPTURE_FRAMES.has(frame)) results[frame] = snapshot(world);
    }
  } finally {
    world.dispose(new NullStaticColliders());
  }
  return results;
}

describe('WorldView frame fingerprints', () => {
  it('produces identical sorted display-object fingerprints across three consecutive seeded runs', () => {
    const a = runSeededFrameCapture();
    const b = runSeededFrameCapture();
    const c = runSeededFrameCapture();

    expect(a).toEqual(b);
    expect(b).toEqual(c);
    for (const frame of [1, 30, 60, 120]) {
      expect(a[frame]).toMatch(/^[a-f0-9]{40}$/);
    }
  }, 60_000);
});
