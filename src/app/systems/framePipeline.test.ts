import { describe, expect, it, vi } from 'vitest';
import { FRAME_SYSTEM_ORDER, FramePipeline, type FramePipelineSystems } from './framePipeline';

function createSpies(): { order: string[]; systems: FramePipelineSystems } {
  const order: string[] = [];
  const systems: FramePipelineSystems = {
    input: vi.fn(() => order.push('input')),
    originShift: vi.fn(() => order.push('originShift')),
    physics: vi.fn(() => order.push('physics')),
    camera: vi.fn(() => order.push('camera')),
    mission: vi.fn(() => order.push('mission')),
    audio: vi.fn(() => order.push('audio')),
    render: vi.fn(() => order.push('render')),
  };
  return { order, systems };
}

describe('src/app/systems/FramePipeline', () => {
  it('executes systems in exact canonical order in variable-dt mode', () => {
    const { order, systems } = createSpies();
    const pipeline = new FramePipeline(systems, false);

    const res = pipeline.tick(1 / 60);
    expect(res).toEqual({ steps: 1, alpha: 0 });
    expect(order).toEqual(FRAME_SYSTEM_ORDER);
  });

  it('steps simulation systems via FixedStepLoop and renders once per frame when enabled', () => {
    const { order, systems } = createSpies();
    const pipeline = new FramePipeline(systems, true);

    const res = pipeline.tick(1 / 30);
    expect(res.steps).toBe(2);
    expect(res.alpha).toBeGreaterThanOrEqual(0);
    expect(res.alpha).toBeLessThan(1);
    expect(systems.physics).toHaveBeenCalledTimes(2);
    expect(systems.audio).toHaveBeenCalledTimes(1);
    expect(systems.render).toHaveBeenCalledTimes(1);
    expect(order.slice(-2)).toEqual(['audio', 'render']);
  });
});
