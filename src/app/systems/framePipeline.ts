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

const STEP_ONCE_DT = 1 / 60;
const MIN_TIME_SCALE = 0.05;
const MAX_TIME_SCALE = 4;

/**
 * Orchestrates one frame in the canonical Stillwater update order:
 * input -> fixed-step simulation -> origin shift -> world/boat/VFX render -> audio
 * -> HUD/telemetry -> persistence. Fixed stepping is enabled by default; `?fixedStep=0`
 * switches to one variable-dt simulation step per frame.
 */
export class FramePipeline {
  private readonly simLoop = new FixedStepLoop();
  private paused = false;
  private timeScale = 1;

  constructor(
    private readonly systems: FramePipelineSystems,
    private readonly fixedStepEnabled = true,
  ) {}

  public setPaused(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    if (!paused) this.simLoop.reset();
  }

  public isPaused(): boolean {
    return this.paused;
  }

  public setTimeScale(scale: number): void {
    this.timeScale = Number.isFinite(scale)
      ? Math.max(MIN_TIME_SCALE, Math.min(MAX_TIME_SCALE, scale))
      : 1;
  }

  public getTimeScale(): number {
    return this.timeScale;
  }

  /** Advances exactly one fixed 1/60s simulation step (used while paused for frame-by-frame debugging). */
  public stepOnce(): void {
    const fixedDt = STEP_ONCE_DT;
    this.systems.input(fixedDt);
    this.systems.simulation(fixedDt);
    this.systems.originShift(fixedDt);
    this.systems.render(fixedDt, 0);
    this.systems.audio(fixedDt);
    this.systems.hud(fixedDt);
    this.systems.persistence(fixedDt);
  }

  public tick(rawDtSec: number): { steps: number; alpha: number } {
    const dt = Number.isFinite(rawDtSec) && rawDtSec > 0 ? Math.min(rawDtSec, MAX_FRAME_DT_SEC) : 0;

    if (this.paused) {
      this.systems.render(0, 0);
      return { steps: 0, alpha: 0 };
    }

    const scaledDt = dt * this.timeScale;

    if (!this.fixedStepEnabled) {
      this.systems.input(scaledDt);
      this.systems.simulation(scaledDt);
      this.systems.originShift(scaledDt);
      this.systems.render(scaledDt, 1);
      this.systems.audio(scaledDt);
      this.systems.hud(scaledDt);
      this.systems.persistence(scaledDt);
      return { steps: scaledDt > 0 ? 1 : 0, alpha: 0 };
    }

    this.systems.input(scaledDt);
    const res = this.simLoop.advance(scaledDt, (stepDt) => {
      this.systems.simulation(stepDt);
    });
    this.systems.originShift(scaledDt);
    this.systems.render(scaledDt, res.alpha);
    this.systems.audio(scaledDt);
    this.systems.hud(scaledDt);
    this.systems.persistence(scaledDt);
    return res;
  }

  public reset(): void {
    this.simLoop.reset();
  }
}
