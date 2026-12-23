import { describe, expect, it, vi } from 'vitest';
import { FRAME_SYSTEM_ORDER, FramePipeline, type FramePipelineSystems } from './framePipeline';

function createSpies(): { order: string[]; systems: FramePipelineSystems } {
  const order: string[] = [];
  const systems: FramePipelineSystems = {
    input: vi.fn(() => order.push('input')),
    simulation: vi.fn(() => order.push('simulation')),
    originShift: vi.fn(() => order.push('originShift')),
    render: vi.fn(() => order.push('render')),
    audio: vi.fn(() => order.push('audio')),
    hud: vi.fn(() => order.push('hud')),
    persistence: vi.fn(() => order.push('persistence')),
  };
  return { order, systems };
}

describe('src/app/systems/FramePipeline', () => {
  it('runs exact canonical phase order with fixed stepping enabled by default', () => {
    const { order, systems } = createSpies();
    const pipeline = new FramePipeline(systems);

    const res = pipeline.tick(1 / 60);
    expect(res).toEqual({ steps: 1, alpha: 0 });
    expect(order).toEqual(FRAME_SYSTEM_ORDER);
    expect(order).toEqual([
      'input',
      'simulation',
      'originShift',
      'render',
      'audio',
      'hud',
      'persistence',
    ]);
  });

  it('substeps only simulation via FixedStepLoop and renders/audio/hud/persistence once per frame', () => {
    const { order, systems } = createSpies();
    const pipeline = new FramePipeline(systems);

    const res = pipeline.tick(1 / 30);
    expect(res.steps).toBe(2);
    expect(res.alpha).toBeGreaterThanOrEqual(0);
    expect(res.alpha).toBeLessThan(1);
    expect(systems.input).toHaveBeenCalledTimes(1);
    expect(systems.simulation).toHaveBeenCalledTimes(2);
    expect(systems.originShift).toHaveBeenCalledTimes(1);
    expect(systems.render).toHaveBeenCalledTimes(1);
    expect(systems.audio).toHaveBeenCalledTimes(1);
    expect(systems.hud).toHaveBeenCalledTimes(1);
    expect(systems.persistence).toHaveBeenCalledTimes(1);
    expect(order).toEqual([
      'input',
      'simulation',
      'simulation',
      'originShift',
      'render',
      'audio',
      'hud',
      'persistence',
    ]);
  });

  it('supports variable-dt mode when fixed stepping is explicitly disabled', () => {
    const { order, systems } = createSpies();
    const pipeline = new FramePipeline(systems, false);

    const res = pipeline.tick(1 / 60);
    expect(res).toEqual({ steps: 1, alpha: 0 });
    expect(systems.render).toHaveBeenCalledWith(1 / 60, 1);
    expect(order).toEqual(FRAME_SYSTEM_ORDER);
  });

  it('clamps oversized frames to 0.1s / 5 fixed substeps', () => {
    const { systems } = createSpies();
    const pipeline = new FramePipeline(systems);

    const res = pipeline.tick(2.5);
    expect(res.steps).toBe(5);
    expect(systems.simulation).toHaveBeenCalledTimes(5);
    expect(systems.render).toHaveBeenCalledTimes(1);
  });

  it('pauses simulation and still renders a frozen frame with zero steps', () => {
    const { systems } = createSpies();
    const pipeline = new FramePipeline(systems);
    pipeline.setPaused(true);
    expect(pipeline.isPaused()).toBe(true);

    const res = pipeline.tick(1 / 60);
    expect(res).toEqual({ steps: 0, alpha: 0 });
    expect(systems.input).not.toHaveBeenCalled();
    expect(systems.simulation).not.toHaveBeenCalled();
    expect(systems.audio).not.toHaveBeenCalled();
    expect(systems.render).toHaveBeenCalledWith(0, 0);
  });

  it('advances exactly one 1/60s simulation step on stepOnce even while paused', () => {
    const { order, systems } = createSpies();
    const pipeline = new FramePipeline(systems);
    pipeline.setPaused(true);
    pipeline.stepOnce();

    expect(order).toEqual(FRAME_SYSTEM_ORDER);
    expect(systems.simulation).toHaveBeenCalledTimes(1);
    expect(systems.simulation).toHaveBeenCalledWith(1 / 60);
    expect(systems.render).toHaveBeenCalledWith(1 / 60, 0);
  });

  it('scales simulation time by timeScale and clamps out-of-range values', () => {
    const { systems } = createSpies();
    const pipeline = new FramePipeline(systems);
    expect(pipeline.getTimeScale()).toBe(1);

    pipeline.setTimeScale(0.5);
    expect(pipeline.getTimeScale()).toBe(0.5);
    const res = pipeline.tick(1 / 30);
    expect(res.steps).toBe(1);
    expect(systems.simulation).toHaveBeenCalledWith(1 / 60);

    pipeline.setTimeScale(999);
    expect(pipeline.getTimeScale()).toBe(4);
    pipeline.setTimeScale(0);
    expect(pipeline.getTimeScale()).toBe(0.05);
    pipeline.setTimeScale(Number.NaN);
    expect(pipeline.getTimeScale()).toBe(1);
  });

  it('resets the fixed-step accumulator when resuming from pause', () => {
    const { systems } = createSpies();
    const pipeline = new FramePipeline(systems);
    pipeline.tick(0.05);
    expect(systems.simulation).toHaveBeenCalledTimes(3);
    pipeline.setPaused(true);
    pipeline.setPaused(false);
    pipeline.tick(0.01);
    expect(systems.simulation).toHaveBeenCalledTimes(3);
  });
});
