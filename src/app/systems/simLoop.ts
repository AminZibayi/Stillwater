export const FIXED_STEP_SEC = 1 / 60;
export const MAX_FRAME_DT_SEC = 0.1;
const MAX_SUBSTEPS_PER_FRAME = 5;

interface FixedStepResult {
  steps: number;
  alpha: number;
}

/**
 * Clamped fixed-timestep accumulator (`1/60 s`) for frame-rate-independent simulation.
 * Returns the number of fixed steps executed and the interpolation `alpha` in `[0, 1)`.
 */
export class FixedStepLoop {
  private accumulator = 0;

  constructor(
    public readonly stepSec = FIXED_STEP_SEC,
    private readonly maxFrameDtSec = MAX_FRAME_DT_SEC,
    private readonly maxSubsteps = MAX_SUBSTEPS_PER_FRAME,
  ) {}

  public advance(rawDtSec: number, onStep: (dtSec: number) => void): FixedStepResult {
    const clampedDt =
      Number.isFinite(rawDtSec) && rawDtSec > 0 ? Math.min(rawDtSec, this.maxFrameDtSec) : 0;
    this.accumulator += clampedDt;

    let steps = 0;
    while (this.accumulator >= this.stepSec - 1e-9 && steps < this.maxSubsteps) {
      onStep(this.stepSec);
      this.accumulator = Math.max(0, this.accumulator - this.stepSec);
      steps++;
    }

    // Drop excess remainder if we hit the spiral-of-death cap so alpha stays strictly in [0, 1)
    if (steps === this.maxSubsteps && this.accumulator >= this.stepSec - 1e-9) {
      this.accumulator = 0;
    }

    return { steps, alpha: Math.min(Math.max(this.accumulator / this.stepSec, 0), 1 - 1e-9) };
  }

  public reset(): void {
    this.accumulator = 0;
  }
}

/** Fixed stepping is on by default; `?fixedStep=0` / `false` opts out for comparison runs. */
export function isFixedStepFlagEnabled(search?: string): boolean {
  const raw = search ?? (typeof window !== 'undefined' ? window.location.search : '');
  if (!raw) return true;
  const value = new URLSearchParams(raw).get('fixedStep');
  return value !== '0' && value !== 'false';
}
