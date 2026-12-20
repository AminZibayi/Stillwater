export interface RampableAudioParam {
  rampTo(value: number, rampTime: number): unknown;
}

/**
 * Epsilon- and interval-guarded wrapper for Tone.js AudioParam `rampTo()` calls.
 * Prevents 60fps render loops from flooding Web Audio with ~720-900 automation events/sec.
 */
export class ParamRampGuard {
  private lastValue = Number.NaN;
  private lastTimeMs = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly epsilon: number,
    private readonly minIntervalMs = 50,
  ) {}

  public update(
    param: RampableAudioParam,
    target: number,
    rampSec: number,
    nowMs: number,
  ): boolean {
    if (!Number.isFinite(target) || !Number.isFinite(rampSec) || !Number.isFinite(nowMs)) {
      return false;
    }
    if (Number.isFinite(this.lastValue) && Math.abs(target - this.lastValue) < this.epsilon) {
      return false;
    }
    if (nowMs - this.lastTimeMs < this.minIntervalMs) {
      return false;
    }
    this.lastValue = target;
    this.lastTimeMs = nowMs;
    param.rampTo(target, rampSec);
    return true;
  }

  public reset(): void {
    this.lastValue = Number.NaN;
    this.lastTimeMs = Number.NEGATIVE_INFINITY;
  }
}
