import { toroidalDeltaX, toroidalDeltaZ } from '@/content/biomes';
import {
  computeCompassBearing,
  isWithinSpatialBeaconRange,
} from '@/sim/missions/missionController';
import type { PersistenceSlice, ServicesSlice, SimSlice, UiSlice } from './slices';

/** HUD/telemetry phase: live boat telemetry, compass bearing, spatial beacons and nearby-source badge. */
export class TelemetrySystem {
  private spatialBeaconTimer = 3.5;
  private hudTimer = 0;

  constructor(
    private readonly sim: SimSlice,
    private readonly ui: UiSlice,
    private readonly persistence: PersistenceSlice,
    private readonly services: ServicesSlice,
  ) {}

  public update(dt: number): void {
    const { save, boat, world, hud, audio } = {
      save: this.persistence.save,
      boat: this.sim.boat,
      world: this.sim.world,
      hud: this.ui.hud,
      audio: this.services.audio,
    };
    const speed = Math.hypot(boat.vx, boat.vz);
    hud.updateTelemetry(boat.x, boat.z, boat.heading, speed, boat.motorActive);

    if (save.activeBottleId) {
      const target = this.sim.bottlePlacementMap.get(save.activeBottleId);
      if (target) {
        const bearing = computeCompassBearing(
          boat.x,
          boat.z,
          boat.heading,
          target.targetX,
          target.targetZ,
        );
        hud.setCompassTarget(bearing.bearingRad, bearing.intensity);
        this.spatialBeaconTimer -= dt;
        if (
          this.spatialBeaconTimer <= 0 &&
          isWithinSpatialBeaconRange(boat.x, boat.z, target.targetX, target.targetZ)
        ) {
          this.spatialBeaconTimer = 5.5;
          const bx = boat.x + toroidalDeltaX(boat.x, target.targetX);
          const bz = boat.z + toroidalDeltaZ(boat.z, target.targetZ);
          audio.playSpatialBeacon(bx, bz);
        }
      } else {
        hud.setCompassTarget(null, 0);
      }
    } else {
      hud.setCompassTarget(null, 0);
    }

    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      hud.updateNearbySources(world.countNearbySources(boat.x, boat.z));
      this.hudTimer = 0.45;
    }
  }
}
