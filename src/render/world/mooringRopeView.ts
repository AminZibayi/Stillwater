import { Container, Graphics } from 'pixi.js';
import { clamp, lerp } from '@/core/math';

export interface PilingTarget {
  id: string;
  x: number;
  y: number;
  radius: number;
  waterY: number;
}

export type MooringPhase = 'idle' | 'prepare' | 'toss' | 'wrap' | 'moored' | 'unmooring';

export interface MooringRopeConfig {
  prepareDuration: number;
  tossDuration: number;
  wrapDuration: number;
  tightenDuration: number;
  unmoorDuration: number;
  wrapCoils: number;
}

export interface MooringRopePalette {
  outline: number;
  body: number;
  highlight: number;
  binding: number;
  shadow: number;
}

export interface MooringRopeUpdateInput {
  dt: number;
  nowSec: number;
  /** Bow attachment point in the same local space as `pilings`. */
  bowX: number;
  bowY: number;
  /**
   * Whether the simulation considers the boat moored at this pier (in its slip, idle, slow).
   * The sim owns that decision, so the rope never second-guesses it with its own distance or speed
   * thresholds.
   */
  moored: boolean;
  pilings: readonly PilingTarget[];
  /** Optional theme-harmonized rope colors (defaults to muted hemp + Stillwater sumi-e ink). */
  palette?: MooringRopePalette;
  onWrapLand?: (piling: PilingTarget) => void;
}

interface Point2D {
  x: number;
  y: number;
}

export const ROPE_OUTLINE_COLOR = 0x10161b;
export const ROPE_BODY_COLOR = 0xc2ab82;
export const ROPE_HIGHLIGHT_COLOR = 0xe4d4b4;
export const ROPE_BINDING_COLOR = 0x56412d;
export const ROPE_SHADOW_COLOR = 0x070d12;

export const DEFAULT_MOORING_ROPE_PALETTE: MooringRopePalette = {
  outline: ROPE_OUTLINE_COLOR,
  body: ROPE_BODY_COLOR,
  highlight: ROPE_HIGHLIGHT_COLOR,
  binding: ROPE_BINDING_COLOR,
  shadow: ROPE_SHADOW_COLOR,
};

export const DEFAULT_MOORING_ROPE_CONFIG: MooringRopeConfig = {
  prepareDuration: 0.24,
  tossDuration: 0.46,
  wrapDuration: 0.44,
  tightenDuration: 0.42,
  unmoorDuration: 0.32,
  wrapCoils: 2.5,
};

const TWIST_SPACING_PX = 4.6;

function easeOutQuad(t: number): number {
  const c = clamp(t, 0, 1);
  return 1 - (1 - c) * (1 - c);
}

function easeOutCubic(t: number): number {
  const c = clamp(t, 0, 1);
  return 1 - (1 - c) ** 3;
}

function easeInOutQuad(t: number): number {
  const c = clamp(t, 0, 1);
  return c < 0.5 ? 2 * c * c : 1 - (-2 * c + 2) ** 2 / 2;
}

/** Traces a smooth quadratic-midpoint curve through `pts` so rope bends stay organic. */
function traceSmoothPolyline(g: Graphics, pts: readonly Point2D[], offsetX = 0, offsetY = 0): void {
  const n = pts.length;
  if (n < 2) return;
  g.moveTo(pts[0].x + offsetX, pts[0].y + offsetY);
  if (n === 2) {
    g.lineTo(pts[1].x + offsetX, pts[1].y + offsetY);
    return;
  }
  for (let i = 1; i < n - 1; i++) {
    const mx = (pts[i].x + pts[i + 1].x) * 0.5;
    const my = (pts[i].y + pts[i + 1].y) * 0.5;
    g.quadraticCurveTo(pts[i].x + offsetX, pts[i].y + offsetY, mx + offsetX, my + offsetY);
  }
  g.lineTo(pts[n - 1].x + offsetX, pts[n - 1].y + offsetY);
}

/**
 * Draws diagonal 3-strand hemp lay ticks spaced evenly along `pts` to give
 * the rope Stillwater's tactile hand-inked braid texture without noisy dithering.
 */
function strokeHempTwistMarks(
  g: Graphics,
  pts: readonly Point2D[],
  widthScale: number,
  alpha: number,
  pal: MooringRopePalette,
  spacing = TWIST_SPACING_PX,
): void {
  const half = 0.92 * widthScale;
  const skew = 0.52 * widthScale;
  let accum = spacing * 0.45;
  let drawn = false;

  for (let i = 1; i < pts.length; i++) {
    const x0 = pts[i - 1].x;
    const y0 = pts[i - 1].y;
    const dx = pts[i].x - x0;
    const dy = pts[i].y - y0;
    const segLen = Math.hypot(dx, dy);
    if (segLen < 0.01) continue;

    const tx = dx / segLen;
    const ty = dy / segLen;
    const nx = -ty;
    const ny = tx;

    let dist = accum;
    while (dist <= segLen) {
      const px = x0 + tx * dist;
      const py = y0 + ty * dist;
      g.moveTo(px - nx * half - tx * skew, py - ny * half - ty * skew);
      g.lineTo(px + nx * half + tx * skew, py + ny * half + ty * skew);
      drawn = true;
      dist += spacing;
    }
    accum = dist - segLen;
  }

  if (drawn) {
    g.stroke({
      width: Math.max(0.55, 0.72 * widthScale),
      color: pal.binding,
      alpha: alpha * 0.56,
      cap: 'round',
    });
  }
}

/**
 * Draws a rope polyline in Stillwater's 4-pass hand-inked hemp aesthetic:
 * sumi-e ink outline, muted hemp body, sunlit upper strand ridge, and braided lay ticks.
 */
function strokeHandDrawnPolyline(
  g: Graphics,
  pts: readonly Point2D[],
  widthScale = 1,
  alpha = 1,
  pal: MooringRopePalette = DEFAULT_MOORING_ROPE_PALETTE,
  drawTwist = true,
): void {
  if (pts.length < 2 || alpha <= 0.01) return;

  traceSmoothPolyline(g, pts);
  g.stroke({
    width: 3.3 * widthScale,
    color: pal.outline,
    alpha,
    cap: 'round',
    join: 'round',
  });

  traceSmoothPolyline(g, pts);
  g.stroke({
    width: 1.9 * widthScale,
    color: pal.body,
    alpha,
    cap: 'round',
    join: 'round',
  });

  traceSmoothPolyline(g, pts, 0, -0.36 * widthScale);
  g.stroke({
    width: 0.68 * widthScale,
    color: pal.highlight,
    alpha: alpha * 0.72,
    cap: 'round',
    join: 'round',
  });

  if (drawTwist) {
    strokeHempTwistMarks(g, pts, widthScale, alpha, pal);
  }
}

/** Draws a soft drop shadow beneath a suspended rope curve to anchor it in 2.5D space. */
function strokeRopeShadow(
  g: Graphics,
  pts: readonly Point2D[],
  offsetY: number,
  widthScale: number,
  alpha: number,
  pal: MooringRopePalette,
): void {
  if (pts.length < 2 || alpha <= 0.01) return;
  traceSmoothPolyline(g, pts, 0, offsetY);
  g.stroke({
    width: 2.6 * widthScale,
    color: pal.shadow,
    alpha,
    cap: 'round',
    join: 'round',
  });
}

/** Draws a small whipped twine collar at the bow hitch or piling exit knot. */
function drawRopeKnotCollar(
  g: Graphics,
  x: number,
  y: number,
  radius: number,
  alpha: number,
  pal: MooringRopePalette,
): void {
  if (alpha <= 0.01) return;
  g.circle(x, y, radius)
    .fill({ color: pal.body, alpha })
    .stroke({ width: 0.95, color: pal.outline, alpha });
  g.moveTo(x - radius * 0.65, y - radius * 0.28)
    .lineTo(x + radius * 0.65, y + radius * 0.28)
    .stroke({ width: 0.75, color: pal.binding, alpha: alpha * 0.85, cap: 'round' });
}

function findNearestPiling(
  bowX: number,
  bowY: number,
  pilings: readonly PilingTarget[],
): { piling: PilingTarget; dist: number } | null {
  let best: PilingTarget | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const p of pilings) {
    const d = Math.hypot(bowX - p.x, bowY - p.y);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best ? { piling: best, dist: bestDist } : null;
}

/**
 * Diegetic 4-phase mooring rope renderer with split depth containers so coils
 * wrap behind and in front of wooden pier pilings naturally, drawn in Stillwater's
 * hand-inked braided hemp aesthetic with subtle cast shadows and knot collars.
 */
export class MooringRopeView {
  public readonly backContainer = new Container();
  public readonly frontContainer = new Container();

  private readonly backGfx = new Graphics();
  private readonly frontGfx = new Graphics();
  private readonly config: MooringRopeConfig;

  private _phase: MooringPhase = 'idle';
  private _phaseTime = 0;
  private _activeTarget: PilingTarget | null = null;
  private wrapRippleEmitted = false;
  private unmoorStartCoils = 0;
  private unmoorStartReach = 1;
  private _destroyed = false;

  constructor(config: Partial<MooringRopeConfig> = {}) {
    this.config = { ...DEFAULT_MOORING_ROPE_CONFIG, ...config };
    this.backContainer.addChild(this.backGfx);
    this.frontContainer.addChild(this.frontGfx);
  }

  public get phase(): MooringPhase {
    return this._phase;
  }

  public get phaseTime(): number {
    return this._phaseTime;
  }

  public get activeTarget(): PilingTarget | null {
    return this._activeTarget;
  }

  public get isDestroyed(): boolean {
    return this._destroyed;
  }

  public get phaseProgress(): number {
    switch (this._phase) {
      case 'prepare':
        return clamp(this._phaseTime / this.config.prepareDuration, 0, 1);
      case 'toss':
        return clamp(this._phaseTime / this.config.tossDuration, 0, 1);
      case 'wrap':
        return clamp(this._phaseTime / this.config.wrapDuration, 0, 1);
      case 'moored':
        return clamp(this._phaseTime / this.config.tightenDuration, 0, 1);
      case 'unmooring':
        return clamp(this._phaseTime / this.config.unmoorDuration, 0, 1);
      default:
        return 0;
    }
  }

  public setVisible(visible: boolean): void {
    if (this._destroyed) return;
    this.backContainer.visible = visible;
    this.frontContainer.visible = visible;
  }

  public update(input: MooringRopeUpdateInput): void {
    if (this._destroyed) return;

    const dt = Math.max(0, input.dt);
    const pal = input.palette ?? DEFAULT_MOORING_ROPE_PALETTE;

    this.advanceState(dt, input.bowX, input.bowY, input.pilings, input);
    this.renderRope(input.nowSec, input.bowX, input.bowY, pal);
  }

  private advanceState(
    dt: number,
    bowX: number,
    bowY: number,
    pilings: readonly PilingTarget[],
    input: MooringRopeUpdateInput,
  ): void {
    const cfg = this.config;

    // Refresh active target coordinates if still present in pilings
    if (this._activeTarget) {
      const updated = pilings.find((p) => p.id === this._activeTarget?.id);
      if (updated) {
        this._activeTarget = updated;
      }
    }

    const targetMissing =
      this._activeTarget !== null && !pilings.some((p) => p.id === this._activeTarget?.id);
    const shouldUnmoor = targetMissing || !input.moored;

    switch (this._phase) {
      case 'idle': {
        if (!input.moored) break;
        const nearest = findNearestPiling(bowX, bowY, pilings);
        if (nearest) {
          this._activeTarget = nearest.piling;
          this._phase = 'prepare';
          this._phaseTime = 0;
          this.wrapRippleEmitted = false;
        }
        break;
      }

      case 'prepare': {
        if (shouldUnmoor) {
          this._phase = 'idle';
          this._phaseTime = 0;
          this._activeTarget = null;
          this.wrapRippleEmitted = false;
          break;
        }
        this._phaseTime += dt;
        if (this._phaseTime >= cfg.prepareDuration) {
          this._phase = 'toss';
          this._phaseTime = 0;
        }
        break;
      }

      case 'toss': {
        if (shouldUnmoor) {
          this.beginUnmoor(0, clamp(this._phaseTime / cfg.tossDuration, 0.15, 1));
          break;
        }
        this._phaseTime += dt;
        if (this._phaseTime >= cfg.tossDuration) {
          this._phase = 'wrap';
          this._phaseTime = 0;
          this.wrapRippleEmitted = false;
        }
        break;
      }

      case 'wrap': {
        if (shouldUnmoor) {
          const wrapP = clamp(this._phaseTime / cfg.wrapDuration, 0, 1);
          this.beginUnmoor(wrapP * cfg.wrapCoils, 1);
          break;
        }
        this._phaseTime += dt;
        const wrapP = clamp(this._phaseTime / cfg.wrapDuration, 0, 1);
        if (!this.wrapRippleEmitted && wrapP >= 0.25 && this._activeTarget) {
          this.wrapRippleEmitted = true;
          input.onWrapLand?.(this._activeTarget);
        }
        if (this._phaseTime >= cfg.wrapDuration) {
          if (!this.wrapRippleEmitted && this._activeTarget) {
            this.wrapRippleEmitted = true;
            input.onWrapLand?.(this._activeTarget);
          }
          this._phase = 'moored';
          this._phaseTime = 0;
        }
        break;
      }

      case 'moored': {
        if (shouldUnmoor) {
          this.beginUnmoor(cfg.wrapCoils, 1);
          break;
        }
        this._phaseTime += dt;
        break;
      }

      case 'unmooring': {
        this._phaseTime += dt;
        if (this._phaseTime >= cfg.unmoorDuration) {
          this._phase = 'idle';
          this._phaseTime = 0;
          this._activeTarget = null;
          this.wrapRippleEmitted = false;
        }
        break;
      }
    }
  }

  private beginUnmoor(startCoils: number, startReach: number): void {
    this._phase = 'unmooring';
    this._phaseTime = 0;
    this.unmoorStartCoils = startCoils;
    this.unmoorStartReach = startReach;
  }

  private renderRope(nowSec: number, bowX: number, bowY: number, pal: MooringRopePalette): void {
    this.backGfx.clear();
    this.frontGfx.clear();

    const target = this._activeTarget;
    if (this._phase === 'idle' || !target) return;

    switch (this._phase) {
      case 'prepare':
        this.drawPrepareCoil(bowX, bowY, target, this.phaseProgress, pal);
        break;
      case 'toss':
        this.drawLineToss(bowX, bowY, target, this.phaseProgress, pal);
        break;
      case 'wrap':
        this.drawLoopAndWrap(bowX, bowY, target, this.phaseProgress, nowSec, pal);
        break;
      case 'moored':
        this.drawMooredLine(bowX, bowY, target, this.phaseProgress, nowSec, pal);
        break;
      case 'unmooring':
        this.drawUnmooring(bowX, bowY, target, this.phaseProgress, pal);
        break;
    }
  }

  /**
   * Phase 1: Anchored braided hemp line gathers at the bow cleat with a draped bight
   * and an angled throwing loop leaning subtly toward the target piling.
   */
  private drawPrepareCoil(
    bowX: number,
    bowY: number,
    target: PilingTarget,
    p: number,
    pal: MooringRopePalette,
  ): void {
    const ease = easeOutCubic(p);
    const dirX = target.x >= bowX ? 1 : -1;

    // 1) Short resting tail draped naturally down from the bow cleat along the gunwale
    const droop = lerp(5.2, 3.0, ease);
    const tailPts: Point2D[] = [
      { x: bowX, y: bowY },
      { x: bowX - dirX * 2.4, y: bowY + droop * 0.65 },
      { x: bowX - dirX * 5.4, y: bowY + droop },
      { x: bowX - dirX * 7.2, y: bowY + droop * 0.55 },
    ];
    strokeHandDrawnPolyline(this.frontGfx, tailPts, 0.84, 1, pal, true);

    // 2) Short leading neck rising smoothly from the bow cleat toward the target piling
    const lift = lerp(1.6, 5.4, ease);
    const leanX = dirX * lerp(1.8, 5.2, ease);
    const neckX = bowX + leanX;
    const neckY = bowY - lift;

    strokeHandDrawnPolyline(
      this.frontGfx,
      [
        { x: bowX, y: bowY },
        { x: lerp(bowX, neckX, 0.52), y: lerp(bowY, neckY, 0.42) + 1.1 * (1 - ease) },
        { x: neckX, y: neckY },
      ],
      0.92,
      1,
      pal,
      true,
    );

    // 3) Single organic teardrop throwing loop tilted along the cast direction
    const loopLen = lerp(6.8, 9.2, ease);
    const loopHalfW = lerp(2.6, 3.3, ease);
    const tilt = dirX > 0 ? lerp(-0.35, -0.58, ease) : Math.PI - lerp(-0.35, -0.58, ease);
    const cosT = Math.cos(tilt);
    const sinT = Math.sin(tilt);

    const loopPts: Point2D[] = [];
    const steps = 18;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const theta = t * Math.PI * 2;
      const pinch = Math.sin(t * Math.PI);
      const localX = (1 - Math.cos(theta)) * 0.5 * loopLen;
      const localY = Math.sin(theta) * loopHalfW * (0.35 + 0.65 * pinch);
      loopPts.push({
        x: neckX + localX * cosT - localY * sinT,
        y: neckY + localX * sinT + localY * cosT,
      });
    }
    strokeHandDrawnPolyline(this.frontGfx, loopPts, 0.88, 1, pal, true);
    drawRopeKnotCollar(this.frontGfx, bowX, bowY, 2.0, 1, pal);
  }

  /**
   * Phase 2: Graceful low ballistic arc from boat bow to piling with subtle
   * traveling wave, cast water shadow, and a tangent-aligned eye-splice loop.
   */
  private drawLineToss(
    bowX: number,
    bowY: number,
    target: PilingTarget,
    p: number,
    pal: MooringRopePalette,
  ): void {
    const reach = easeOutCubic(p);
    const startX = bowX;
    const startY = bowY;
    const endX = target.x;
    const endY = target.y - 4.6;

    const dx = endX - startX;
    const dy = endY - startY;
    const dist = Math.hypot(dx, dy);
    const arcHeight = clamp(dist * 0.19, 10, 22);

    const invLen = dist > 0.001 ? 1 / dist : 0;
    const nx = -dy * invLen;
    const ny = dx * invLen;

    const steps = 22;
    const pts: Point2D[] = [];
    for (let i = 0; i <= steps; i++) {
      const frac = i / steps;
      const s = frac * reach;
      const arc = 4 * s * (1 - s) * (0.85 + 0.3 * s) * arcHeight;
      const envelope = Math.sin(frac * Math.PI);
      const whip =
        Math.sin(frac * Math.PI * 2.0 - p * Math.PI * 2.6) *
        (1 - p * 0.82) *
        envelope *
        envelope *
        2.4;
      pts.push({
        x: lerp(startX, endX, s) + nx * whip,
        y: lerp(startY, endY, s) - arc + ny * whip * 0.45,
      });
    }

    // Soft cast shadow falling onto the water below the airborne arc
    strokeRopeShadow(this.frontGfx, pts, 9.5 + (1 - p) * 3.0, 0.88, 0.16, pal);
    strokeHandDrawnPolyline(this.frontGfx, pts, 0.94, 1, pal, true);

    // Tangent-aligned eye-splice teardrop loop flowing seamlessly from the tip
    const tip = pts[pts.length - 1];
    const prev = pts[Math.max(0, pts.length - 3)];
    const flightAngle = Math.atan2(tip.y - prev.y, tip.x - prev.x);

    const flatten = easeInOutQuad(clamp((p - 0.55) / 0.45, 0, 1));
    const dirX = dx >= 0 ? 1 : -1;
    const flatAngle = dirX >= 0 ? 0 : Math.PI;
    const angleDiff = Math.atan2(
      Math.sin(flatAngle - flightAngle),
      Math.cos(flatAngle - flightAngle),
    );
    const angle = flightAngle + angleDiff * flatten;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    const loopLen = lerp(8.4, (target.radius + 2.3) * 2.0, p);
    const loopHalfW = lerp(2.8, (target.radius + 2.3) * 0.44, p);

    const loopPts: Point2D[] = [];
    const loopSteps = 18;
    for (let i = 0; i <= loopSteps; i++) {
      const t = i / loopSteps;
      const theta = t * Math.PI * 2;
      const pinch = Math.sin(t * Math.PI);
      const localX = (1 - Math.cos(theta)) * 0.5 * loopLen;
      const localY = Math.sin(theta) * loopHalfW * lerp(0.32 + 0.68 * pinch, 1.0, flatten);
      loopPts.push({
        x: tip.x + localX * cosA - localY * sinA,
        y: tip.y + localX * sinA + localY * cosA,
      });
    }
    strokeHandDrawnPolyline(this.frontGfx, loopPts, 0.86, 1, pal, true);
    drawRopeKnotCollar(this.frontGfx, tip.x, tip.y, 1.65, 0.95, pal);
    drawRopeKnotCollar(this.frontGfx, bowX, bowY, 2.0, 1, pal);
  }

  /** Phase 3: Rope wraps ~2.5 coils snugly around piling with back/front occlusion split. */
  private drawLoopAndWrap(
    bowX: number,
    bowY: number,
    target: PilingTarget,
    p: number,
    nowSec: number,
    pal: MooringRopePalette,
  ): void {
    const coils = easeOutCubic(p) * this.config.wrapCoils;
    const sag = lerp(14, 9.2, easeOutQuad(p)) + Math.sin(nowSec * 6.2) * (1 - p) * 1.4;
    const exit = this.getPilingExitPoint(target, bowX);

    this.drawCatenary(bowX, bowY, exit.x, exit.y, sag, 1, pal);
    this.drawSplitPilingCoils(target, coils, 1, pal);
    drawRopeKnotCollar(this.frontGfx, exit.x, exit.y, 1.75, clamp(p * 2, 0, 1), pal);
    drawRopeKnotCollar(this.frontGfx, bowX, bowY, 2.0, 1, pal);
  }

  /** Phase 4: Catenary tightens with damped settle then sways gently with boat idle bob. */
  private drawMooredLine(
    bowX: number,
    bowY: number,
    target: PilingTarget,
    settleP: number,
    nowSec: number,
    pal: MooringRopePalette,
  ): void {
    const dist = Math.hypot(bowX - target.x, bowY - target.y);
    const restSag = clamp(dist * 0.09, 4.0, 9.8);
    // Tiny damped pluck as the line cinches taut around the cedar bollard
    const cinchOsc = settleP < 1 ? Math.sin(settleP * Math.PI * 2.2) * (1 - settleP) * 1.6 : 0;
    const sag =
      lerp(11.4, restSag, easeInOutQuad(settleP)) +
      cinchOsc +
      Math.sin(nowSec * 1.75) * 0.95 +
      Math.sin(nowSec * 1.07 + 0.7) * 0.4;

    const exit = this.getPilingExitPoint(target, bowX);
    this.drawCatenary(bowX, bowY, exit.x, exit.y, sag, 1, pal);
    this.drawSplitPilingCoils(target, this.config.wrapCoils, 1, pal);
    drawRopeKnotCollar(this.frontGfx, exit.x, exit.y, 1.85, 1, pal);
    drawRopeKnotCollar(this.frontGfx, bowX, bowY, 2.0, 1, pal);
  }

  /** Unmooring: Coils unwind and line retracts smoothly back to the boat's bow. */
  private drawUnmooring(
    bowX: number,
    bowY: number,
    target: PilingTarget,
    p: number,
    pal: MooringRopePalette,
  ): void {
    const unwindP = clamp(p / 0.55, 0, 1);
    const remainingCoils = this.unmoorStartCoils * (1 - easeOutQuad(unwindP));
    const fadeAlpha = p > 0.78 ? clamp(1 - (p - 0.78) / 0.22, 0, 1) : 1;

    if (remainingCoils > 0.05) {
      this.drawSplitPilingCoils(target, remainingCoils, fadeAlpha, pal);
    }

    const retractP = easeInOutQuad(clamp((p - 0.22) / 0.78, 0, 1));
    const reach = this.unmoorStartReach * (1 - retractP);
    if (reach <= 0.04) return;

    const exit = this.getPilingExitPoint(target, bowX);
    const curEndX = lerp(bowX, exit.x, reach);
    const curEndY = lerp(bowY, exit.y, reach) - Math.sin(retractP * Math.PI) * 5.2;
    const sag = lerp(9.2, 3.0, retractP);

    this.drawCatenary(bowX, bowY, curEndX, curEndY, sag, fadeAlpha, pal);
    drawRopeKnotCollar(this.frontGfx, bowX, bowY, 1.9, fadeAlpha, pal);
  }

  /** Returns the point on the front/side of the piling where the catenary meets the coils. */
  private getPilingExitPoint(target: PilingTarget, bowX: number): Point2D {
    const side = bowX >= target.x ? 1 : -1;
    const rx = target.radius + 1.3;
    return {
      x: target.x + side * rx * 0.78,
      y: target.y - 2.0,
    };
  }

  private drawCatenary(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    sag: number,
    alpha: number,
    pal: MooringRopePalette,
  ): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dist = Math.hypot(dx, dy);
    // Gentle lateral bow drape when the line drops nearly vertically onto the slip bollard
    const verticalness = dist > 0.01 ? Math.max(0, 1 - Math.abs(dx) / (dist * 0.65)) : 0;
    const swayX = verticalness * (sag * 0.65) * (dx >= 0 ? -1 : 1);
    const steps = 18;
    const pts: Point2D[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const bell = 4 * t * (1 - t);
      pts.push({
        x: lerp(x0, x1, t) + bell * swayX,
        y: lerp(y0, y1, t) + bell * sag * (1 - verticalness * 0.45),
      });
    }
    strokeRopeShadow(this.frontGfx, pts, 5.4 + sag * 0.22, 0.8, alpha * 0.14, pal);
    strokeHandDrawnPolyline(this.frontGfx, pts, 0.94, alpha, pal, true);
  }

  /**
   * Renders helical coils around the piling, splitting back arcs (`sin(theta) < 0`)
   * into `backGfx` (behind the piling sprite) and front arcs (`sin(theta) >= 0`)
   * into `frontGfx` (in front of the piling sprite).
   */
  private drawSplitPilingCoils(
    target: PilingTarget,
    coils: number,
    alpha: number,
    pal: MooringRopePalette,
  ): void {
    if (coils <= 0.02 || alpha <= 0.01) return;

    const rx = target.radius + 1.25;
    const ry = rx * 0.42;
    const topY = target.y - 6.0;
    const pitchPerTurn = 1.45;
    const totalAngle = coils * Math.PI * 2;
    const totalSteps = Math.max(10, Math.ceil(coils * 22));

    let currentFront = true;
    let segment: Point2D[] = [];

    const flush = (isFront: boolean): void => {
      if (segment.length >= 2) {
        // Keep back coils slightly muted so front wraps read clearly in depth
        strokeHandDrawnPolyline(
          isFront ? this.frontGfx : this.backGfx,
          segment,
          0.78,
          isFront ? alpha : alpha * 0.8,
          pal,
          isFront,
        );
      }
      segment = [];
    };

    for (let i = 0; i <= totalSteps; i++) {
      const frac = i / totalSteps;
      const theta = frac * totalAngle;
      const turns = theta / (Math.PI * 2);
      const sinT = Math.sin(theta);
      const isFront = sinT >= 0;

      const pt: Point2D = {
        x: target.x + Math.cos(theta) * rx,
        y: topY + turns * pitchPerTurn + sinT * ry,
      };

      if (i === 0) {
        currentFront = isFront;
        segment.push(pt);
        continue;
      }

      if (isFront !== currentFront) {
        // Share the transition point on the piling silhouette edge so front/back meet seamlessly
        segment.push(pt);
        flush(currentFront);
        currentFront = isFront;
        segment.push(pt);
      } else {
        segment.push(pt);
      }
    }

    flush(currentFront);
  }

  public destroy(): void {
    if (this._destroyed) return;
    this._destroyed = true;
    this._phase = 'idle';
    this._activeTarget = null;

    if (!this.backContainer.destroyed) {
      this.backContainer.removeFromParent();
      this.backContainer.destroy({ children: true });
    }
    if (!this.frontContainer.destroyed) {
      this.frontContainer.removeFromParent();
      this.frontContainer.destroy({ children: true });
    }
  }
}
