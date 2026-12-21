import { FixedStepLoop, MAX_FRAME_DT_SEC } from './simLoop';

type FrameSystemName =
  | 'input'
  | 'simulation'
  | 'originShift'
  | 'render'
  | 'audio'
  | 'hud'
  | 'persistence';

export interface FramePipelineSystems {
  input: (dtSec: number) => void;
  simulation: (dtSec: number) => void;
  originShift: (dtSec: number) => void;
  render: (dtSec: number, alpha: number) => void;
  audio: (dtSec: number) => void;
  hud: (dtSec: number) => void;
  persistence: (dtSec: number) => void;
}

export const FRAME_SYSTEM_ORDER: readonly FrameSystemName[] = [
  'input',
  'simulation',
  'originShift',
  'render',
  'audio',
  'hud',
  'persistence',
];

/**
 * Orchestrates one frame in the canonical Stillwater update order:
 * input -> fixed-step simulation -> origin shift -> world/boat/VFX render -> audio
 * -> HUD/telemetry -> persistence. Fixed stepping is enabled by default; `?fixedStep=0`
 * switches to one variable-dt simulation step per frame.
 */
export class FramePipeline {
  private readonly simLoop = new FixedStepLoop();

  constructor(
    private readonly systems: FramePipelineSystems,
    private readonly fixedStepEnabled = true,
  ) {}

  public tick(rawDtSec: number): { steps: number; alpha: number } {
    const dt = Number.isFinite(rawDtSec) && rawDtSec > 0 ? Math.min(rawDtSec, MAX_FRAME_DT_SEC) : 0;

    if (!this.fixedStepEnabled) {
      this.systems.input(dt);
      this.systems.simulation(dt);
      this.systems.originShift(dt);
      this.systems.render(dt, 0);
      this.systems.audio(dt);
      this.systems.hud(dt);
      this.systems.persistence(dt);
      return { steps: dt > 0 ? 1 : 0, alpha: 0 };
    }

    this.systems.input(dt);
    const res = this.simLoop.advance(dt, (stepDt) => {
      this.systems.simulation(stepDt);
    });
    this.systems.originShift(dt);
    this.systems.render(dt, res.alpha);
    this.systems.audio(dt);
    this.systems.hud(dt);
    this.systems.persistence(dt);
    return res;
  }

  public reset(): void {
    this.simLoop.reset();
  }
}
