import { isoToWorld, worldToIso } from '@/content/palettes';
import { lerp } from '@/core/math';
import { DEFAULT_CAMERA_ZOOM, clampCameraZoom } from '@/platform/input';
import type { BoatSimulation } from '@/sim/physics/rowingSim';
import type { RenderSlice, UiSlice } from './slices';

/** Owns camera position/zoom state, pointer projection, and smooth follow framing. */
export class CameraSystem {
  private camX = 0;
  private camZ = 0;
  private unwrappedCamX = 0;
  private unwrappedCamZ = 0;
  private camZoom = DEFAULT_CAMERA_ZOOM;
  private targetZoomValue = DEFAULT_CAMERA_ZOOM;

  constructor(
    private readonly render: RenderSlice,
    private readonly ui: UiSlice,
  ) {}

  public get zoom(): number {
    return this.camZoom;
  }

  public get targetZoom(): number {
    return this.targetZoomValue;
  }

  public get camXValue(): number {
    return this.camX;
  }

  public get camZValue(): number {
    return this.camZ;
  }

  public get unwrappedX(): number {
    return this.unwrappedCamX;
  }

  public get unwrappedZ(): number {
    return this.unwrappedCamZ;
  }

  public setTargetZoom(next: number): void {
    const clamped = clampCameraZoom(next);
    if (Math.abs(clamped - this.targetZoomValue) < 0.0005) {
      this.ui.hud.showZoomWhisper(clamped);
      return;
    }
    this.targetZoomValue = clamped;
    this.ui.hud.showZoomWhisper(this.targetZoomValue);
  }

  public screenToWorld(clientX: number, clientY: number): { x: number; z: number } {
    const { app } = this.render;
    const rect = app.canvas.getBoundingClientRect();
    const sx =
      rect.width > 0
        ? ((clientX - rect.left) * app.screen.width) / rect.width
        : clientX - rect.left;
    const sy =
      rect.height > 0
        ? ((clientY - rect.top) * app.screen.height) / rect.height
        : clientY - rect.top;
    const camIso = worldToIso(this.camX, this.camZ);
    const ix = (sx - app.screen.width * 0.5) / this.camZoom + camIso.x;
    const iy = (sy - app.screen.height * 0.5) / this.camZoom + camIso.y;
    return isoToWorld(ix, iy);
  }

  public shiftOrigin(dx: number, dz: number): void {
    this.camX += dx;
    this.camZ += dz;
  }

  /** Smooth camera follow + continuous unwrapped delta tracking + smooth zoom (75%-200%). */
  public update(dt: number, boat: BoatSimulation, pose?: { x: number; z: number }): void {
    const { app, worldRoot } = this.render;
    this.camZoom = lerp(this.camZoom, this.targetZoomValue, Math.min(1, dt * 10));
    if (Math.abs(this.targetZoomValue - this.camZoom) < 0.0005) {
      this.camZoom = this.targetZoomValue;
    }
    const targetX = pose?.x ?? boat.x;
    const targetZ = pose?.z ?? boat.z;
    const nextCamX = lerp(this.camX, targetX + boat.vx * 0.35, Math.min(1, dt * 3.8));
    const nextCamZ = lerp(this.camZ, targetZ + boat.vz * 0.35, Math.min(1, dt * 3.8));
    this.unwrappedCamX += nextCamX - this.camX;
    this.unwrappedCamZ += nextCamZ - this.camZ;
    this.camX = nextCamX;
    this.camZ = nextCamZ;
    const camIso = worldToIso(this.camX, this.camZ);
    worldRoot.scale.set(this.camZoom, this.camZoom);
    worldRoot.position.set(
      Math.round(app.screen.width * 0.5 - camIso.x * this.camZoom),
      Math.round(app.screen.height * 0.5 - camIso.y * this.camZoom),
    );
  }

  /** DEV-only camera snapshot used by the `__stillwater` debug bridge. */
  public getDebugState(): {
    camX: number;
    camZ: number;
    zoom: number;
    targetZoom: number;
    screenW: number;
    screenH: number;
    rect: DOMRect;
  } {
    const { app } = this.render;
    return {
      camX: this.camX,
      camZ: this.camZ,
      zoom: this.camZoom,
      targetZoom: this.targetZoomValue,
      screenW: app.screen.width,
      screenH: app.screen.height,
      rect: app.canvas.getBoundingClientRect(),
    };
  }

  /** DEV-only immediate zoom setter matching the legacy debug bridge. */
  public setDebugZoom(zoom: number): number {
    this.targetZoomValue = clampCameraZoom(zoom);
    this.camZoom = this.targetZoomValue;
    this.ui.hud.showZoomWhisper(this.targetZoomValue);
    return this.camZoom;
  }
}
