import { WORLD_HALF_X, WORLD_HALF_Z, WORLD_SIZE_X, WORLD_SIZE_Z } from '@/content/biomes';
import { OriginShiftRegistry } from '@/core/originShift';
import type { CameraSystem } from './cameraSystem';
import type { InputSlice, RenderSlice, ServicesSlice, SimSlice } from './slices';

/**
 * Single source of truth for closed-loop 16x8 toroidal wrapping: registers every origin-shiftable
 * subsystem and translates them together whenever the boat crosses a world seam.
 */
export class OriginShiftSystem {
  private readonly registry = new OriginShiftRegistry();

  constructor(
    private readonly sim: SimSlice,
    private readonly input: InputSlice,
    private readonly render: RenderSlice,
    private readonly services: ServicesSlice,
    private readonly camera: CameraSystem,
  ) {
    this.registry.register({
      shiftOrigin: (dx, dz) => {
        this.sim.shiftOrigin(dx, dz);
        this.input.shiftOrigin(dx, dz);
        this.camera.shiftOrigin(dx, dz);
      },
    });
    this.registry.register({
      shiftOrigin: (dx, dz) => this.render.shiftOrigin(dx, dz),
    });
    this.registry.register({
      shiftOrigin: (dx, dz) => this.sim.world.shiftForWrap(dx, dz),
    });
    this.registry.register({
      shiftOrigin: (dx, dz) => this.services.audio.shiftOrigin(dx, dz),
    });
  }

  /** Detects a seam crossing by the boat and dispatches one coordinated shift to all targets. */
  public update(): void {
    const { boat } = this.sim;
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
