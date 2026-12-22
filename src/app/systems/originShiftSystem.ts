import { WORLD_HALF_X, WORLD_HALF_Z, WORLD_SIZE_X, WORLD_SIZE_Z } from '@/content/biomes';
import { OriginShiftRegistry } from '@/core/originShift';
import type { CameraSystem } from './cameraSystem';
import type { GameContext } from './gameContext';

/**
 * Single source of truth for closed-loop 16x8 toroidal wrapping: registers every origin-shiftable
 * subsystem and translates them together whenever the boat crosses a world seam.
 */
export class OriginShiftSystem {
  private readonly registry = new OriginShiftRegistry();

  constructor(
    private readonly ctx: GameContext,
    private readonly camera: CameraSystem,
  ) {
    this.registry.register({
      shiftOrigin: (dx, dz) => {
        const { boat } = this.ctx;
        boat.x += dx;
        boat.z += dz;
        this.ctx.boatPose.shift(dx, dz);
        boat.body?.setTranslation({ x: boat.x, y: boat.z }, true);
        if (boat.lanternChoreo.stage === 'reclaim') {
          boat.lanternChoreo.worldX += dx;
          boat.lanternChoreo.worldZ += dz;
        }
        boat.shiftBottleApproach(dx, dz);
        this.camera.shiftOrigin(dx, dz);
        if (this.ctx.clickTarget) {
          this.ctx.clickTarget.x += dx;
          this.ctx.clickTarget.z += dz;
        }
        if (this.ctx.hoverWorld) {
          this.ctx.hoverWorld.x += dx;
          this.ctx.hoverWorld.z += dz;
        }
        if (this.ctx.bottlePickup) {
          this.ctx.bottlePickup.x += dx;
          this.ctx.bottlePickup.z += dz;
        }
      },
    });
    this.registry.register({
      shiftOrigin: (dx, dz) => this.ctx.vfx.shiftOrigin(dx, dz),
    });
    this.registry.register({
      shiftOrigin: (dx, dz) => this.ctx.world.shiftForWrap(dx, dz),
    });
    this.registry.register({
      shiftOrigin: (dx, dz) => this.ctx.audio.shiftOrigin(dx, dz),
    });
  }

  /** Detects a seam crossing by the boat and dispatches one coordinated shift to all targets. */
  public update(): void {
    const { boat } = this.ctx;
    let wrapShiftX = 0;
    let wrapShiftZ = 0;
    if (boat.x >= WORLD_HALF_X) wrapShiftX = -WORLD_SIZE_X;
    else if (boat.x < -WORLD_HALF_X) wrapShiftX = WORLD_SIZE_X;
    if (boat.z >= WORLD_HALF_Z) wrapShiftZ = -WORLD_SIZE_Z;
    else if (boat.z < -WORLD_HALF_Z) wrapShiftZ = WORLD_SIZE_Z;

    if (wrapShiftX !== 0 || wrapShiftZ !== 0) {
      this.registry.shiftAll(wrapShiftX, wrapShiftZ);
    }
  }
}
