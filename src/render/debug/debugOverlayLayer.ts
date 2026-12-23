import { DEFAULT_DEV_OVERLAY_FLAGS, type DevOverlayFlags } from '@/core/devTypes';
import { CHUNK_SIZE, worldToIsoInto } from '@/core/iso';
import { BOTTLE_HIT_RADIUS } from '@/platform/input';
import { Container, Graphics, Text } from 'pixi.js';

export interface DebugColliderCircle {
  x: number;
  z: number;
  r: number;
  kind?: 'island' | 'lantern' | 'pier' | 'prop';
}

export interface DebugRadiusCircle {
  x: number;
  z: number;
  r: number;
}

export interface DebugOverlayFrameData {
  boatX: number;
  boatZ: number;
  boatVx: number;
  boatVz: number;
  heading: number;
  bladeX: number;
  bladeZ: number;
  clickTarget: { x: number; z: number } | null;
  activeChunks: readonly { cx: number; cz: number; biomeId: string }[];
  colliders: readonly DebugColliderCircle[];
  bottles?: readonly DebugRadiusCircle[];
  slips?: readonly DebugRadiusCircle[];
  sampleCurrent?: (wx: number, wz: number) => { vx: number; vz: number };
}

const ISO_A = { x: 0, y: 0 };
const ISO_B = { x: 0, y: 0 };
const ISO_C = { x: 0, y: 0 };
const ISO_D = { x: 0, y: 0 };

const BIOME_BORDER_COLORS: Record<string, number> = {
  whispering_reeds: 0x86efac,
  lantern_cove: 0xfdba74,
  mossy_shallows: 0x6ee7b7,
  willow_drift: 0xa3e635,
  lotus_basin: 0xf9a8d4,
  silver_bend: 0x93c5fd,
  quiet_marsh: 0x67e8f9,
  dragonfly_reach: 0x5eead4,
  moonlit_inlet: 0xc4b5fd,
  cattail_hollow: 0xfcd34d,
};

const COLLIDER_COLORS: Record<NonNullable<DebugColliderCircle['kind']>, number> = {
  island: 0xf87171,
  lantern: 0xfb923c,
  pier: 0xfacc15,
  prop: 0xe879f9,
};

const FALLBACK_BIOME_BORDER_COLOR = 0x38bdf8;

/**
 * PixiJS v8 world-space debug overlay layer.
 * Mounted only in dev builds; zero work when all flags are false.
 */
export class DebugOverlayLayer {
  public readonly container = new Container();
  private readonly gfx = new Graphics();
  private readonly labelPool: Text[] = [];
  public flags: DevOverlayFlags = { ...DEFAULT_DEV_OVERLAY_FLAGS };

  constructor() {
    this.container.interactiveChildren = false;
    this.container.visible = false;
    this.container.addChild(this.gfx);
  }

  public hasAnyEnabled(): boolean {
    const f = this.flags;
    return (
      f.chunkGrid ||
      f.biomeBorders ||
      f.colliders ||
      f.avoidanceRings ||
      f.boatVectors ||
      f.currentField ||
      f.bottleAndSlipRadii
    );
  }

  public draw(data: DebugOverlayFrameData): void {
    this.gfx.clear();
    if (!this.hasAnyEnabled()) {
      this.container.visible = false;
      this.hideAllLabels();
      return;
    }
    this.container.visible = true;

    let labelIdx = 0;
    const g = this.gfx;

    if (this.flags.chunkGrid || this.flags.biomeBorders) {
      for (const chunk of data.activeChunks) {
        const x0 = chunk.cx * CHUNK_SIZE;
        const z0 = chunk.cz * CHUNK_SIZE;
        const x1 = x0 + CHUNK_SIZE;
        const z1 = z0 + CHUNK_SIZE;
        worldToIsoInto(x0, z0, ISO_A);
        worldToIsoInto(x1, z0, ISO_B);
        worldToIsoInto(x1, z1, ISO_C);
        worldToIsoInto(x0, z1, ISO_D);

        if (this.flags.biomeBorders) {
          const biomeColor = BIOME_BORDER_COLORS[chunk.biomeId] ?? FALLBACK_BIOME_BORDER_COLOR;
          g.moveTo(ISO_A.x, ISO_A.y)
            .lineTo(ISO_B.x, ISO_B.y)
            .lineTo(ISO_C.x, ISO_C.y)
            .lineTo(ISO_D.x, ISO_D.y)
            .closePath()
            .fill({ color: biomeColor, alpha: 0.09 })
            .stroke({ width: 2, color: biomeColor, alpha: 0.6 });
        }

        if (this.flags.chunkGrid) {
          g.moveTo(ISO_A.x, ISO_A.y)
            .lineTo(ISO_B.x, ISO_B.y)
            .lineTo(ISO_C.x, ISO_C.y)
            .lineTo(ISO_D.x, ISO_D.y)
            .closePath()
            .stroke({ width: 1.5, color: 0x38bdf8, alpha: 0.35 });

          const label = this.acquireLabel(labelIdx++);
          label.text = `(${chunk.cx}, ${chunk.cz}) ${chunk.biomeId}`;
          label.position.set(ISO_A.x + 18, ISO_A.y + 12);
          label.visible = true;
        }
      }
    }

    if (this.flags.colliders || this.flags.avoidanceRings) {
      for (const col of data.colliders) {
        worldToIsoInto(col.x, col.z, ISO_A);
        if (this.flags.colliders) {
          const color = col.kind ? COLLIDER_COLORS[col.kind] : COLLIDER_COLORS.island;
          g.ellipse(ISO_A.x, ISO_A.y, col.r, col.r * 0.58).stroke({
            width: 1.5,
            color,
            alpha: 0.78,
          });
        }
        if (this.flags.avoidanceRings) {
          const safeR = col.r + 56;
          g.ellipse(ISO_A.x, ISO_A.y, safeR, safeR * 0.58).stroke({
            width: 1,
            color: 0xfbbf24,
            alpha: 0.45,
          });
        }
      }
    }

    if (this.flags.boatVectors) {
      worldToIsoInto(data.boatX, data.boatZ, ISO_A);
      // Velocity vector
      worldToIsoInto(data.boatX + data.boatVx * 0.9, data.boatZ + data.boatVz * 0.9, ISO_B);
      g.moveTo(ISO_A.x, ISO_A.y)
        .lineTo(ISO_B.x, ISO_B.y)
        .stroke({ width: 2, color: 0x4ade80, alpha: 0.9 });

      // Heading ray
      worldToIsoInto(
        data.boatX + Math.cos(data.heading) * 65,
        data.boatZ + Math.sin(data.heading) * 65,
        ISO_C,
      );
      g.moveTo(ISO_A.x, ISO_A.y)
        .lineTo(ISO_C.x, ISO_C.y)
        .stroke({ width: 1.5, color: 0xfef08a, alpha: 0.8 });

      // Blade hit point
      worldToIsoInto(data.bladeX, data.bladeZ, ISO_D);
      g.circle(ISO_D.x, ISO_D.y, 4).fill({ color: 0x38bdf8, alpha: 0.9 });

      // Active click target line
      if (data.clickTarget) {
        worldToIsoInto(data.clickTarget.x, data.clickTarget.z, ISO_B);
        g.moveTo(ISO_A.x, ISO_A.y)
          .lineTo(ISO_B.x, ISO_B.y)
          .stroke({ width: 1.2, color: 0xf59e0b, alpha: 0.7 });
      }
    }

    if (this.flags.currentField && data.sampleCurrent) {
      const step = 180;
      const baseX = Math.floor(data.boatX / step) * step;
      const baseZ = Math.floor(data.boatZ / step) * step;
      for (let gx = -3; gx <= 3; gx++) {
        for (let gz = -3; gz <= 3; gz++) {
          const wx = baseX + gx * step;
          const wz = baseZ + gz * step;
          const vec = data.sampleCurrent(wx, wz);
          worldToIsoInto(wx, wz, ISO_A);
          worldToIsoInto(wx + vec.vx * 2.2, wz + vec.vz * 2.2, ISO_B);
          g.moveTo(ISO_A.x, ISO_A.y)
            .lineTo(ISO_B.x, ISO_B.y)
            .stroke({ width: 1.2, color: 0x67e8f9, alpha: 0.55 });
          g.circle(ISO_A.x, ISO_A.y, 2).fill({ color: 0x67e8f9, alpha: 0.6 });
        }
      }
    }

    if (this.flags.bottleAndSlipRadii) {
      for (const bottle of data.bottles ?? []) {
        worldToIsoInto(bottle.x, bottle.z, ISO_A);
        const r = bottle.r > 0 ? bottle.r : BOTTLE_HIT_RADIUS;
        g.ellipse(ISO_A.x, ISO_A.y, r, r * 0.58).stroke({
          width: 1.5,
          color: 0x4ade80,
          alpha: 0.9,
        });
      }
      for (const slip of data.slips ?? []) {
        worldToIsoInto(slip.x, slip.z, ISO_A);
        const r = Math.max(1, slip.r);
        g.ellipse(ISO_A.x, ISO_A.y, r, r * 0.58).stroke({
          width: 1.8,
          color: 0x38bdf8,
          alpha: 0.85,
        });
      }
    }

    for (let i = labelIdx; i < this.labelPool.length; i++) {
      this.labelPool[i].visible = false;
    }
  }

  private acquireLabel(index: number): Text {
    let label = this.labelPool[index];
    if (!label) {
      label = new Text({
        text: '',
        style: {
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
          fontSize: 11,
          fill: 0x7dd3fc,
        },
      });
      this.labelPool.push(label);
      this.container.addChild(label);
    }
    return label;
  }

  private hideAllLabels(): void {
    for (const label of this.labelPool) {
      label.visible = false;
    }
  }

  public destroy(): void {
    this.labelPool.length = 0;
    if (!this.container.destroyed) {
      this.container.destroy({ children: true });
    }
  }
}
