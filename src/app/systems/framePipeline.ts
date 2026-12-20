import { FixedStepLoop } from './simLoop';

export type FrameSystemName =
  | 'input'
  | 'originShift'
  | 'physics'
  | 'camera'
  | 'mission'
  | 'audio'
  | 'render';

export interface FramePipelineSystems {
  input: (dtSec: number) => void;
  originShift: (dtSec: number) => void;
  physics: (dtSec: number) => void;
  camera: (dtSec: number) => void;
  mission: (dtSec: number) => void;
  audio: (dtSec: number) => void;
  render: (dtSec: number, alpha: number) => void;
}

export const FRAME_SYSTEM_ORDER: readonly FrameSystemName[] = [
  'input',
  'originShift',
  'physics',
  'camera',
  'mission',
  'audio',
  'render',
];

/**
 * Orchestrates one frame in the canonical Stillwater update order.
 * When `fixedStep` is enabled, simulation systems (`input`..`mission`) step in deterministic
 * `1/60 s` substeps through `FixedStepLoop` while `audio` and `render` run once per frame.
 */
export class FramePipeline {
  private readonly simLoop = new FixedStepLoop();

  constructor(
    private readonly systems: FramePipelineSystems,
    private readonly fixedStepEnabled = false,
  ) {}

  public tick(rawDtSec: number): { steps: number; alpha: number } {
    const dt = Number.isFinite(rawDtSec) && rawDtSec > 0 ? Math.min(rawDtSec, 0.05) : 0;

    if (!this.fixedStepEnabled) {
      this.systems.input(dt);
      this.systems.originShift(dt);
      this.systems.physics(dt);
      this.systems.camera(dt);
      this.systems.mission(dt);
      this.systems.audio(dt);
      this.systems.render(dt, 0);
      return { steps: dt > 0 ? 1 : 0, alpha: 0 };
    }

    const res = this.simLoop.advance(dt, (stepDt) => {
      this.systems.input(stepDt);
      this.systems.originShift(stepDt);
      this.systems.physics(stepDt);
      this.systems.camera(stepDt);
      this.systems.mission(stepDt);
    });
    this.systems.audio(dt);
    this.systems.render(dt, res.alpha);
    return res;
  }

  public reset(): void {
    this.simLoop.reset();
  }
}
