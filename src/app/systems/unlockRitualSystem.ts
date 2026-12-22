import { rgbToHex, worldToIso } from '@/content/palettes';
import type { UnlockRitualPayload } from '@/ui/hudController';
import type { CameraSystem } from './cameraSystem';
import type { RenderSlice, ServicesSlice, SimSlice, UiSlice } from './slices';

/** Queues watercolor unlock stamps and hands their journal mote ribbon off on reflection completion. */
export class UnlockRitualSystem {
  private serial = 0;

  constructor(
    private readonly render: RenderSlice,
    private readonly sim: SimSlice,
    private readonly services: ServicesSlice,
    private readonly ui: UiSlice,
    private readonly camera: CameraSystem,
  ) {}

  public queue(ritual: Omit<UnlockRitualPayload, 'id'>): void {
    const payload: UnlockRitualPayload = {
      ...ritual,
      id: `unlock-${++this.serial}`,
    };
    const { hud, boat, audio, vfx, palette, worldRoot, app } = {
      hud: this.ui.hud,
      boat: this.sim.boat,
      audio: this.services.audio,
      vfx: this.render.vfx,
      palette: this.render.palette,
      worldRoot: this.render.worldRoot,
      app: this.render.app,
    };
    hud.enqueueUnlockRitual(payload, (complete, receiveOnce) => {
      // Always guarantee a valid world anchor so the FIFO unlock queue can never deadlock
      const anchor = payload.worldAnchor ?? {
        x: boat.x + Math.cos(boat.heading) * 108,
        z: boat.z + Math.sin(boat.heading) * 108,
      };
      hud.showDiscovery(payload.title, false);
      audio.playWaterStampShimmer(anchor.x, anchor.z);
      vfx.spawnWaterStampReflection(
        payload.id,
        payload.stampAssetPath,
        anchor.x,
        anchor.z,
        rgbToHex(palette.lanternGlow),
        (wx, wz) => {
          const iso = worldToIso(wx, wz);
          const rect = app.canvas.getBoundingClientRect();
          const startX = worldRoot.position.x + iso.x * this.camera.zoom;
          const startY = worldRoot.position.y + iso.y * this.camera.zoom;
          const targetClient = hud.getJournalButtonCenter();
          const targetX =
            rect.width > 0
              ? ((targetClient.x - rect.left) * app.screen.width) / rect.width
              : startX;
          const targetY =
            rect.height > 0 ? ((targetClient.y - rect.top) * app.screen.height) / rect.height : 32;
          vfx.spawnJournalMoteRibbon(startX, startY, targetX, targetY, () => {
            receiveOnce();
            window.setTimeout(complete, 280);
          });
        },
      );
    });
  }
}
