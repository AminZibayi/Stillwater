import { Container } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_MOORING_ROPE_CONFIG, MooringRopeView, type PilingTarget } from './mooringRopeView';
import { BOATHOUSE_BOLLARDS, getPierPilingTargets, OUTPOST_BOLLARDS } from './pierView';

const TEST_PILINGS: PilingTarget[] = [
  { id: 'pier:boathouse:piling:0', x: -14, y: 5, radius: 3.1, waterY: 19.5 },
  { id: 'pier:boathouse:piling:1', x: 14, y: 6, radius: 3.1, waterY: 19.5 },
  { id: 'pier:boathouse:piling:2', x: 41, y: 6, radius: 3.1, waterY: 19.5 },
];

describe('src/render/world/MooringRopeView', () => {
  it('reuses boathouse and outpost bollard coordinates as PilingTarget anchors', () => {
    const boathouseTargets = getPierPilingTargets({ id: 'pier:boathouse', kind: 'boathouse' });
    expect(boathouseTargets).toHaveLength(BOATHOUSE_BOLLARDS.length);
    expect(boathouseTargets.map((t) => [t.x, t.y])).toEqual(BOATHOUSE_BOLLARDS);
    expect(boathouseTargets.every((t) => t.radius > 0 && t.waterY > t.y)).toBe(true);

    const outpostTargets = getPierPilingTargets({ id: 'pier:1,0', kind: 'outpost' });
    expect(outpostTargets).toHaveLength(OUTPOST_BOLLARDS.length);
    expect(outpostTargets.map((t) => [t.x, t.y])).toEqual(OUTPOST_BOLLARDS);
  });

  it('transitions idle -> prepare -> toss -> wrap -> moored -> unmooring -> idle', () => {
    const rope = new MooringRopeView();
    const onWrapLand = vi.fn();
    let nowSec = 0;

    const step = (dt: number, moored = true) => {
      nowSec += dt;
      rope.update({ dt, nowSec, bowX: 68, bowY: 34, moored, pilings: TEST_PILINGS, onWrapLand });
    };

    // Not moored: stays idle and draws nothing
    step(0.016, false);
    expect(rope.phase).toBe('idle');

    // Sim reports moored -> prepare, locked onto the nearest piling (x: 41, y: 6)
    step(0.016);
    expect(rope.phase).toBe('prepare');
    expect(rope.activeTarget?.id).toBe('pier:boathouse:piling:2');

    step(0.1);
    expect(rope.phase).toBe('prepare');
    step(0.15);
    expect(rope.phase).toBe('toss');

    step(0.24);
    expect(rope.phase).toBe('toss');
    expect(onWrapLand).not.toHaveBeenCalled();
    step(0.25);
    expect(rope.phase).toBe('wrap');

    // Wrap lands -> water ripple callback fires exactly once
    step(0.2);
    expect(rope.phase).toBe('wrap');
    expect(onWrapLand).toHaveBeenCalledTimes(1);
    expect(onWrapLand).toHaveBeenCalledWith(TEST_PILINGS[2]);

    step(0.25);
    expect(rope.phase).toBe('moored');
    expect(onWrapLand).toHaveBeenCalledTimes(1);

    // Settle (tightenDuration) then hold
    step(0.2);
    expect(rope.phaseProgress).toBeGreaterThan(0);
    expect(rope.phaseProgress).toBeLessThan(1);
    step(0.25);
    expect(rope.phase).toBe('moored');
    expect(rope.phaseProgress).toBe(1);

    // Sim reports the boat is no longer moored -> unmooring, then idle
    step(0.016, false);
    expect(rope.phase).toBe('unmooring');
    step(0.15, false);
    expect(rope.phase).toBe('unmooring');
    step(DEFAULT_MOORING_ROPE_CONFIG.unmoorDuration, false);
    expect(rope.phase).toBe('idle');
    expect(rope.activeTarget).toBeNull();

    rope.destroy();
  });

  it('aborts cleanly when mooring ends before or during the throw', () => {
    const cfg = DEFAULT_MOORING_ROPE_CONFIG;
    const run = (moored: boolean, dt: number, rope: MooringRopeView) =>
      rope.update({ dt, nowSec: 0, bowX: 68, bowY: 34, moored, pilings: TEST_PILINGS });

    // Aborting during prepare drops straight back to idle (nothing has been thrown yet)
    const early = new MooringRopeView();
    run(true, 0.016, early);
    expect(early.phase).toBe('prepare');
    run(false, 0.016, early);
    expect(early.phase).toBe('idle');
    expect(early.activeTarget).toBeNull();

    // Aborting mid-toss retracts through unmooring instead of snapping
    const toss = new MooringRopeView();
    run(true, 0.016, toss);
    run(true, cfg.prepareDuration, toss);
    run(true, cfg.tossDuration * 0.5, toss);
    expect(toss.phase).toBe('toss');
    run(false, 0.016, toss);
    expect(toss.phase).toBe('unmooring');

    // Aborting mid-wrap does too, and no ripple is owed after the abort
    const wrap = new MooringRopeView();
    const onWrapLand = vi.fn();
    const update = (moored: boolean, dt: number) =>
      wrap.update({ dt, nowSec: 0, bowX: 68, bowY: 34, moored, pilings: TEST_PILINGS, onWrapLand });
    update(true, 0.016);
    update(true, cfg.prepareDuration);
    update(true, cfg.tossDuration);
    expect(wrap.phase).toBe('wrap');
    update(false, 0.016);
    expect(wrap.phase).toBe('unmooring');
    expect(onWrapLand).not.toHaveBeenCalled();

    early.destroy();
    toss.destroy();
    wrap.destroy();
  });

  it('disposes back and front containers cleanly and is idempotent on destroy()', () => {
    const pierContainer = new Container();
    const entityLayer = new Container();
    const rope = new MooringRopeView();

    pierContainer.addChild(rope.backContainer);
    entityLayer.addChild(rope.frontContainer);

    const input = { dt: 0.016, nowSec: 0.016, bowX: 55, bowY: 25, pilings: TEST_PILINGS };
    rope.update({ ...input, moored: true });
    expect(rope.phase).toBe('prepare');

    rope.destroy();

    expect(rope.isDestroyed).toBe(true);
    expect(rope.phase).toBe('idle');
    expect(rope.backContainer.destroyed).toBe(true);
    expect(rope.frontContainer.destroyed).toBe(true);
    expect(pierContainer.children).toHaveLength(0);
    expect(entityLayer.children).toHaveLength(0);

    // Repeat destroy and update after destroy must be safe no-ops
    expect(() => rope.destroy()).not.toThrow();
    expect(() => rope.update({ ...input, moored: true })).not.toThrow();

    pierContainer.destroy({ children: true });
    entityLayer.destroy({ children: true });
  });
});
