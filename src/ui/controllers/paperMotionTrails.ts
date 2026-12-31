import type { TimeOfDay } from '@/content/palettes';
import { clamp } from '@/core/math';
import type { PaperMotionMode } from './paperMotionTypes';

export const PAPER_TRAIL_ISO_SQUASH = 0.58;
export const PAPER_TRAIL_MAX_PATH_POINTS = 28;
export const PAPER_TRAIL_MAX_MOTES = 24;
export const PAPER_TRAIL_MAX_RIPPLES = 12;

interface TrailPalette {
  wakeCore: string;
  wakeEdge: string;
  rippleStroke: string;
  emberCore: string;
  emberGlow: string;
  fiberLight: string;
  fiberDark: string;
  draftStroke: string;
  arcCore: string;
}

const TRAIL_PALETTES: Readonly<Record<TimeOfDay, TrailPalette>> = {
  dawn: {
    wakeCore: 'rgba(248, 228, 192, 0.42)',
    wakeEdge: 'rgba(138, 152, 168, 0.24)',
    rippleStroke: 'rgba(246, 214, 158, 0.52)',
    emberCore: 'rgba(255, 226, 152, 0.92)',
    emberGlow: 'rgba(242, 178, 92, 0.34)',
    fiberLight: 'rgba(248, 238, 216, 0.9)',
    fiberDark: 'rgba(196, 166, 128, 0.72)',
    draftStroke: 'rgba(232, 220, 198, 0.34)',
    arcCore: 'rgba(248, 224, 168, 0.45)',
  },
  jade: {
    wakeCore: 'rgba(236, 240, 224, 0.38)',
    wakeEdge: 'rgba(92, 130, 122, 0.24)',
    rippleStroke: 'rgba(222, 214, 168, 0.46)',
    emberCore: 'rgba(255, 228, 148, 0.86)',
    emberGlow: 'rgba(228, 186, 98, 0.28)',
    fiberLight: 'rgba(244, 236, 218, 0.88)',
    fiberDark: 'rgba(182, 160, 126, 0.68)',
    draftStroke: 'rgba(222, 226, 210, 0.3)',
    arcCore: 'rgba(238, 218, 164, 0.42)',
  },
  dusk: {
    wakeCore: 'rgba(242, 206, 172, 0.44)',
    wakeEdge: 'rgba(116, 94, 122, 0.28)',
    rippleStroke: 'rgba(248, 198, 132, 0.54)',
    emberCore: 'rgba(255, 214, 128, 0.95)',
    emberGlow: 'rgba(244, 148, 72, 0.38)',
    fiberLight: 'rgba(246, 228, 202, 0.86)',
    fiberDark: 'rgba(184, 142, 112, 0.7)',
    draftStroke: 'rgba(238, 204, 174, 0.32)',
    arcCore: 'rgba(246, 202, 138, 0.48)',
  },
  midnight: {
    wakeCore: 'rgba(218, 230, 242, 0.42)',
    wakeEdge: 'rgba(64, 88, 114, 0.32)',
    rippleStroke: 'rgba(238, 208, 136, 0.5)',
    emberCore: 'rgba(255, 222, 138, 0.98)',
    emberGlow: 'rgba(242, 174, 78, 0.42)',
    fiberLight: 'rgba(232, 226, 212, 0.84)',
    fiberDark: 'rgba(156, 146, 128, 0.68)',
    draftStroke: 'rgba(212, 222, 236, 0.3)',
    arcCore: 'rgba(244, 214, 142, 0.48)',
  },
};

interface PathPoint {
  x: number;
  y: number;
  speed: number;
  mode: PaperMotionMode;
  age: number;
  maxAge: number;
}

interface WaterRipple {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  squash: number;
  age: number;
  maxAge: number;
}

interface TrailMote {
  kind: 'ember' | 'fiber' | 'halo';
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vRot: number;
  swayPhase: number;
  age: number;
  maxAge: number;
  dark: boolean;
}

interface DraftStreak {
  x: number;
  y: number;
  angle: number;
  length: number;
  age: number;
  maxAge: number;
}

/**
 * Palette-aware painterly Canvas2D trail renderer for Stillwater's 3D paper-tuck ceremonies.
 * Uses pre-capped arrays for zero unbounded allocation and drains cleanly after motion completion.
 */
export class PaperMotionTrailSystem {
  private palette: TrailPalette = TRAIL_PALETTES.midnight;
  private pathPoints: PathPoint[] = [];
  private ripples: WaterRipple[] = [];
  private motes: TrailMote[] = [];
  private drafts: DraftStreak[] = [];
  private seedCounter = 1;

  public setPalette(timeOfDay: TimeOfDay): void {
    this.palette = TRAIL_PALETTES[timeOfDay] ?? TRAIL_PALETTES.midnight;
  }

  public getCounts(): { pathPoints: number; ripples: number; motes: number; drafts: number } {
    return {
      pathPoints: this.pathPoints.length,
      ripples: this.ripples.length,
      motes: this.motes.length,
      drafts: this.drafts.length,
    };
  }

  public hasActiveParticles(): boolean {
    return (
      this.pathPoints.length > 0 ||
      this.ripples.length > 0 ||
      this.motes.length > 0 ||
      this.drafts.length > 0
    );
  }

  public pushPathPoint(x: number, y: number, speed: number, mode: PaperMotionMode): void {
    const maxAge = mode === 'origami' ? 0.56 : 0.34;
    this.pathPoints.push({ x, y, speed, mode, age: 0, maxAge });
    while (this.pathPoints.length > PAPER_TRAIL_MAX_PATH_POINTS) {
      this.pathPoints.shift();
    }
  }

  public spawnRipple(x: number, y: number, radius = 12, squash = PAPER_TRAIL_ISO_SQUASH): void {
    this.ripples.push({
      x,
      y,
      radius,
      maxRadius: radius + 42,
      squash,
      age: 0,
      maxAge: 0.72,
    });
    while (this.ripples.length > PAPER_TRAIL_MAX_RIPPLES) {
      this.ripples.shift();
    }
  }

  public spawnFiberBurst(x: number, y: number, count = 12): void {
    const clampedCount = Math.max(0, Math.min(PAPER_TRAIL_MAX_MOTES, Math.round(count)));
    for (let i = 0; i < clampedCount; i++) {
      const r = this.nextRand();
      const angle = (i / Math.max(1, clampedCount)) * Math.PI * 2 + (r - 0.5) * 0.7;
      const spd = 28 + this.nextRand() * 68;
      this.pushMote({
        kind: 'fiber',
        x: x + Math.cos(angle) * (6 + this.nextRand() * 14),
        y: y + Math.sin(angle) * (6 + this.nextRand() * 14),
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 14,
        size: 2.2 + this.nextRand() * 3.0,
        rot: this.nextRand() * Math.PI * 2,
        vRot: (this.nextRand() - 0.5) * 6.0,
        swayPhase: this.nextRand() * Math.PI * 2,
        age: 0,
        maxAge: 0.48 + this.nextRand() * 0.28,
        dark: i % 3 === 0,
      });
    }
  }

  public spawnLanternMote(x: number, y: number): void {
    const r = this.nextRand();
    this.pushMote({
      kind: 'ember',
      x: x + (r - 0.5) * 16,
      y: y + (this.nextRand() - 0.5) * 10,
      vx: (this.nextRand() - 0.5) * 18,
      vy: -26 - this.nextRand() * 26,
      size: 1.8 + this.nextRand() * 2.2,
      rot: 0,
      vRot: 0,
      swayPhase: this.nextRand() * Math.PI * 2,
      age: 0,
      maxAge: 0.55 + this.nextRand() * 0.35,
      dark: false,
    });
  }

  public spawnDraftStreak(x: number, y: number, angle: number, length = 36): void {
    this.drafts.push({ x, y, angle, length, age: 0, maxAge: 0.26 });
    while (this.drafts.length > 3) {
      this.drafts.shift();
    }
  }

  /** Emits the shared 6-mote golden arrival halo centered on the Journal button. */
  public spawnArrivalHalo(targetX: number, targetY: number): void {
    const count = 6;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + 0.25;
      const spd = 28 + (i % 2) * 12;
      this.pushMote({
        kind: 'halo',
        x: targetX,
        y: targetY,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        size: 2.4 + (i % 2) * 0.9,
        rot: 0,
        vRot: 0,
        swayPhase: angle,
        age: 0,
        maxAge: 0.34,
        dark: false,
      });
    }
  }

  public update(dtMs: number): void {
    const dt = Math.max(0, Math.min(0.08, dtMs / 1000));
    if (dt === 0) return;

    for (let i = this.pathPoints.length - 1; i >= 0; i--) {
      const pt = this.pathPoints[i];
      pt.age += dt;
      if (pt.age >= pt.maxAge) {
        this.pathPoints.splice(i, 1);
      }
    }

    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.age += dt;
      if (r.age >= r.maxAge) {
        this.ripples.splice(i, 1);
        continue;
      }
      const t = r.age / r.maxAge;
      const eased = 1 - (1 - t) * (1 - t);
      r.radius = 10 + (r.maxRadius - 10) * eased;
    }

    for (let i = this.motes.length - 1; i >= 0; i--) {
      const m = this.motes[i];
      m.age += dt;
      if (m.age >= m.maxAge) {
        this.motes.splice(i, 1);
        continue;
      }
      if (m.kind === 'ember') {
        m.x += m.vx * dt + Math.sin(m.age * 7 + m.swayPhase) * 14 * dt;
        m.y += m.vy * dt;
      } else if (m.kind === 'fiber') {
        m.vy += 90 * dt; // soft paper flutter gravity
        m.vx *= 1 - Math.min(0.9, dt * 1.8);
        m.x += m.vx * dt + Math.sin(m.age * 9 + m.swayPhase) * 16 * dt;
        m.y += m.vy * dt;
        m.rot += m.vRot * dt;
      } else {
        m.vx *= 1 - Math.min(0.9, dt * 3.4);
        m.vy *= 1 - Math.min(0.9, dt * 3.4);
        m.x += m.vx * dt;
        m.y += m.vy * dt;
      }
    }

    for (let i = this.drafts.length - 1; i >= 0; i--) {
      const d = this.drafts[i];
      d.age += dt;
      if (d.age >= d.maxAge) {
        this.drafts.splice(i, 1);
      }
    }
  }

  public render(ctx: CanvasRenderingContext2D): void {
    this.renderRipples(ctx);
    this.renderPathRibbon(ctx);
    this.renderDraftStreaks(ctx);
    this.renderMotes(ctx);
  }

  public clear(): void {
    this.pathPoints = [];
    this.ripples = [];
    this.motes = [];
    this.drafts = [];
  }

  private pushMote(mote: TrailMote): void {
    this.motes.push(mote);
    while (this.motes.length > PAPER_TRAIL_MAX_MOTES) {
      this.motes.shift();
    }
  }

  private nextRand(): number {
    this.seedCounter += 1;
    const x = Math.sin(this.seedCounter * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  }

  private renderRipples(ctx: CanvasRenderingContext2D): void {
    for (const r of this.ripples) {
      const t = clamp(r.age / r.maxAge, 0, 1);
      const alpha = (1 - t) * (1 - t);
      if (alpha < 0.01) continue;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = this.palette.rippleStroke;
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, r.radius, r.radius * r.squash, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private renderPathRibbon(ctx: CanvasRenderingContext2D): void {
    const pts = this.pathPoints;
    if (pts.length < 2) return;
    const isOrigami = pts[pts.length - 1].mode === 'origami';

    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1];
      const curr = pts[i];
      const life = 1 - clamp(curr.age / curr.maxAge, 0, 1);
      if (life < 0.02) continue;
      const frac = i / pts.length;
      const width = isOrigami ? 1.2 + frac * 11.5 * life : 0.8 + frac * 6.5 * life;

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.globalAlpha = life * (0.28 + frac * 0.52);

      // Soft outer wash
      ctx.strokeStyle = isOrigami ? this.palette.wakeEdge : this.palette.arcCore;
      ctx.lineWidth = width * 1.9;
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(curr.x, curr.y);
      ctx.stroke();

      // Core ink/parchment ribbon
      ctx.strokeStyle = isOrigami ? this.palette.wakeCore : this.palette.arcCore;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(curr.x, curr.y);
      ctx.stroke();

      // Kelvin V-wake lines flanking the origami boat wake
      if (isOrigami && i > 2 && curr.speed > 18) {
        const dx = curr.x - prev.x;
        const dy = curr.y - prev.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const spread = (pts.length - i) * 1.45;
        const prevSpread = Math.max(0, (pts.length - (i - 1)) * 1.45);
        ctx.strokeStyle = this.palette.wakeCore;
        ctx.lineWidth = Math.max(0.6, frac * 1.6);
        ctx.globalAlpha = life * frac * 0.34;
        ctx.beginPath();
        ctx.moveTo(prev.x + nx * prevSpread, prev.y + ny * prevSpread * 0.65);
        ctx.lineTo(curr.x + nx * spread, curr.y + ny * spread * 0.65);
        ctx.moveTo(prev.x - nx * prevSpread, prev.y - ny * prevSpread * 0.65);
        ctx.lineTo(curr.x - nx * spread, curr.y - ny * spread * 0.65);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private renderDraftStreaks(ctx: CanvasRenderingContext2D): void {
    for (const d of this.drafts) {
      const life = 1 - clamp(d.age / d.maxAge, 0, 1);
      if (life < 0.02) continue;
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.angle);
      ctx.globalAlpha = life * 0.52;
      ctx.strokeStyle = this.palette.draftStroke;
      ctx.lineWidth = 1.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-d.length, -4);
      ctx.quadraticCurveTo(-d.length * 0.45, -10, 0, -2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private renderMotes(ctx: CanvasRenderingContext2D): void {
    for (const m of this.motes) {
      const life = 1 - clamp(m.age / m.maxAge, 0, 1);
      if (life < 0.02) continue;
      ctx.save();
      ctx.globalAlpha = life;

      if (m.kind === 'fiber') {
        ctx.translate(m.x, m.y);
        ctx.rotate(m.rot);
        ctx.fillStyle = m.dark ? this.palette.fiberDark : this.palette.fiberLight;
        ctx.fillRect(-m.size * 0.65, -m.size * 0.42, m.size * 1.3, m.size * 0.84);
      } else {
        const glowR = m.size * (m.kind === 'halo' ? 3.2 : 2.8);
        const grad = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, glowR);
        grad.addColorStop(0, this.palette.emberCore);
        grad.addColorStop(0.45, this.palette.emberGlow);
        grad.addColorStop(1, 'rgba(255, 212, 132, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(m.x, m.y, glowR, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
}
