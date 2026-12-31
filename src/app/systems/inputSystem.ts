import { rgbToHex } from '@/content/palettes';
import {
  BOTTLE_HIT_RADIUS,
  clampCameraZoom,
  computeWheelZoom,
  DEFAULT_CAMERA_ZOOM,
  getPointerHitScale,
  isButtonActivationTarget,
  isDevPanelTarget,
  isTextInputOrSliderTarget,
  KEYBOARD_ZOOM_STEP,
  resolveOverlayShortcutAction,
  resolveOverlayWheelAction,
  stepCameraZoom,
  WheelGestureArbiter,
} from '@/platform/input';
import { computeSteerVector, projectTargetOutOfIslands } from '@/sim/physics/rowingSim';
import type { AudioSystem } from './audioSystem';
import type { CameraSystem } from './cameraSystem';
import type { MissionSystem } from './missionSystem';
import type {
  InputSlice,
  PersistenceSlice,
  RenderSlice,
  ServicesSlice,
  SimSlice,
  UiSlice,
} from './slices';

/**
 * Owns keyboard, pointer, wheel and touch-pinch listeners, overlay-gated shortcuts,
 * bottle/entity click priority, drag steering, hover targeting and per-frame steering sampling.
 */
export class InputSystem {
  private readonly wheelGestures = new WheelGestureArbiter();
  private readonly activeTouches = new Map<number, { x: number; y: number }>();
  private pinchStartDist = 0;
  private pinchStartZoom = DEFAULT_CAMERA_ZOOM;
  private gestureStartZoom = DEFAULT_CAMERA_ZOOM;

  constructor(
    private readonly input: InputSlice,
    private readonly sim: SimSlice,
    private readonly ui: UiSlice,
    private readonly services: ServicesSlice,
    private readonly render: RenderSlice,
    private readonly persistence: PersistenceSlice,
    private readonly camera: CameraSystem,
    private readonly mission: MissionSystem,
    private readonly audio: AudioSystem,
  ) {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    window.addEventListener('wheel', this.handleWheel, { passive: false });
    window.addEventListener('gesturestart', this.handleGestureStart, { passive: false });
    window.addEventListener('gesturechange', this.handleGestureChange, { passive: false });
    window.addEventListener('gestureend', this.handleGestureEnd, { passive: false });
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    this.render.app.canvas.addEventListener('pointerdown', this.handleCanvasPointerDown);
    this.render.app.canvas.addEventListener('pointerleave', this.handlePointerLeave);
  }

  /**
   * Input phase: samples the current steering vector from keyboard, click-to-steer
   * or the active bottle pickup beat, and clears an arrived click target.
   */
  public sampleSteering(): void {
    const boat = this.sim.boat;
    const kbSteer = this.input.inputState.getSteeringVector();
    if (kbSteer.mag > 0.01) {
      boat.cancelBottleApproach();
    }
    const clickTarget = this.input.clickTarget;
    let mx = kbSteer.mx;
    let mz = kbSteer.mz;
    let mag = kbSteer.mag;
    if (mag <= 0.01 && clickTarget) {
      const steer = computeSteerVector(boat.x, boat.z, clickTarget.x, clickTarget.z, 28);
      if (steer.arrived) {
        this.input.setClickTarget(null);
      } else {
        mx = steer.mx;
        mz = steer.mz;
        mag = steer.mag;
      }
    }
    if (this.sim.bottlePickup) {
      mx = 0;
      mz = 0;
      mag = 0;
      this.input.setClickTarget(null);
    }
    this.input.steering.mx = mx;
    this.input.steering.mz = mz;
    this.input.steering.mag = mag;
  }

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    const { input, mission, sim, ui, services, persistence } = this;
    if (isDevPanelTarget(e.target)) return;
    if (ui.splashActive) return;
    if (
      e.code === 'Space' &&
      !isTextInputOrSliderTarget(e.target) &&
      !isButtonActivationTarget(e.target)
    ) {
      e.preventDefault();
    }

    const { movementKey, shortcut: rawShortcut } = input.inputState.handleKeyDown(e, e.target);
    const shortcut = resolveOverlayShortcutAction(rawShortcut, ui.hud.isOverlayOpen());
    if (!movementKey && !shortcut) return;

    if (shortcut !== 'toggle_audio') {
      this.audio.ensureUnlocked();
    }
    if (movementKey) {
      input.markRowed();
      if (ui.hud.isBottleLetterOpen()) {
        ui.hud.closeBottleLetter();
      }
      if (ui.hud.isJournalRevealOpen()) {
        ui.hud.closeJournalReveal();
      }
      sim.boat.cancelBottleApproach();
      this.disengageAutoDrift();
      input.setClickTarget(null);
      this.dismissOnboardingHints();
    }

    switch (shortcut) {
      case 'chime':
        e.preventDefault();
        if (ui.hud.isBottleLetterOpen()) {
          ui.hud.closeBottleLetter();
        } else if (persistence.save.tools.waterBell) {
          mission.triggerChime();
        }
        break;
      case 'release_lantern':
        if (persistence.save.tools.wishLanterns) {
          mission.releaseWishLantern();
        }
        break;
      case 'toggle_auto_drift':
        if (persistence.save.tools.autoDrift) {
          const next = !sim.boat.autoDrift;
          sim.boat.autoDrift = next;
          if (next) input.setClickTarget(null);
          ui.hud.setAutoDriftActive(next);
          ui.hud.markToolTried('autoDrift');
        }
        break;
      case 'toggle_audio':
        void services.audio.toggle().then((on) => ui.hud.setAudioActive(on));
        break;
      case 'toggle_zen':
        ui.hud.toggleZen();
        break;
      case 'toggle_journal':
        if (persistence.save.tools.journalCompass) {
          ui.hud.toggleJournal();
        }
        break;
      case 'toggle_wardrobe':
        if (sim.wasMoored) {
          ui.hud.toggleWardrobe();
        } else if (sim.nearbyWorldInstrument) {
          if (sim.nearbyWorldInstrument.kind === 'sundial') {
            ui.hud.openLocalClockPopover();
          } else {
            ui.hud.openLocalWeatherPopover();
          }
        }
        break;
      case 'toggle_help':
        ui.hud.toggleDrawer('help');
        break;
      case 'close_overlays':
        if (!ui.hud.closeBottleLetter()) {
          if (!ui.hud.closeJournalReveal()) ui.hud.closeDrawers();
        }
        break;
      case 'zoom_in':
        this.camera.setTargetZoom(stepCameraZoom(this.camera.targetZoom, KEYBOARD_ZOOM_STEP));
        break;
      case 'zoom_out':
        this.camera.setTargetZoom(stepCameraZoom(this.camera.targetZoom, 1 / KEYBOARD_ZOOM_STEP));
        break;
      case 'zoom_reset':
        this.camera.setTargetZoom(DEFAULT_CAMERA_ZOOM);
        break;
    }
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    this.input.inputState.handleKeyUp(e);
  };

  private readonly handleBlur = (): void => {
    this.input.inputState.clearAll();
    this.resetTouchPinch();
  };

  private readonly handleVisibilityChange = (): void => {
    if (document.visibilityState === 'hidden') {
      this.input.inputState.clearAll();
      this.resetTouchPinch();
    }
  };

  private readonly handleWheel = (e: WheelEvent): void => {
    const { ui, camera } = this;
    if (isDevPanelTarget(e.target)) return;
    // Hold the camera while the splash curtain is up
    if (ui.splashActive) return;
    if (ui.hud.isOverlayOpen()) {
      // Keep plain wheel scrolling native, but never let ctrl/meta-wheel pinch zoom leak to the page.
      if (resolveOverlayWheelAction(e) === 'block-browser-zoom' && e.cancelable) {
        e.preventDefault();
      }
      return;
    }
    const gesture = this.wheelGestures.resolve(e);
    if (gesture === 'ignore') return;
    if (gesture === 'pan') {
      // Swallow horizontal pan so it neither zooms nor triggers browser back/overscroll.
      if (e.cancelable) e.preventDefault();
      return;
    }
    if (e.cancelable) e.preventDefault();
    camera.setTargetZoom(computeWheelZoom(camera.targetZoom, e.deltaY, e.deltaMode));
  };

  private readonly handleGestureStart = (e: Event): void => {
    const { ui, camera } = this;
    if (ui.splashActive) return;
    if (e.cancelable) e.preventDefault();
    if (ui.hud.isOverlayOpen()) return;
    this.gestureStartZoom = camera.targetZoom;
  };

  private readonly handleGestureChange = (e: Event): void => {
    const { ui, camera } = this;
    // Hold the camera while the splash curtain is up
    if (ui.splashActive) return;
    if (e.cancelable) e.preventDefault();
    if (ui.hud.isOverlayOpen()) return;
    const scale = (e as Event & { scale?: number }).scale;
    if (typeof scale === 'number' && Number.isFinite(scale) && scale > 0) {
      camera.setTargetZoom(clampCameraZoom(this.gestureStartZoom * scale));
    }
  };

  private readonly handleGestureEnd = (e: Event): void => {
    if (e.cancelable) e.preventDefault();
  };

  private readonly handleCanvasPointerDown = (e: PointerEvent): void => {
    const { input, sim, ui, services, render } = this;
    if (isDevPanelTarget(e.target)) return;
    // Hold the audio unlock while the splash curtain is up
    if (ui.splashActive) return;
    this.audio.ensureUnlocked();
    const overlayOpen = ui.hud.isOverlayOpen();
    if (e.pointerType === 'touch' && !overlayOpen) {
      this.activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.activeTouches.size >= 2) {
        if (input.inputState.activePointerId !== null) {
          input.inputState.endPointerDrag(input.inputState.activePointerId);
        }
        input.setClickTarget(null);
        this.pinchStartDist = this.getTouchPairDist();
        this.pinchStartZoom = this.camera.targetZoom;
        return;
      }
    }
    if (sim.bottlePickup) return;

    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const activeEl = document.activeElement;
    if (activeEl instanceof HTMLElement && activeEl !== document.body) {
      activeEl.blur();
    }

    if (overlayOpen) {
      this.resetTouchPinch();
      ui.hud.closeDrawers();
      return;
    }

    if (input.inputState.pointerDown) return;

    this.dismissOnboardingHints();
    const w = this.camera.screenToWorld(e.clientX, e.clientY);
    const hitScale = getPointerHitScale(e.pointerType);

    // Drift bottle click priority: row gently alongside the bottle instead of a water stroke
    const bottleHit = sim.world.findDriftBottleAt(w.x, w.z, BOTTLE_HIT_RADIUS * hitScale);
    if (bottleHit) {
      if (sim.boat.startBottleApproach(bottleHit, sim.world.getActiveIslands())) {
        input.markRowed();
        this.dismissOnboardingHints();
        this.disengageAutoDrift();
        input.setClickTarget(null);
        sim.world.setHoveredBottle(bottleHit.id);
        render.setCursor('pointer');
        render.vfx.spawnSoftWaterRing(bottleHit.x, bottleHit.z, {
          maxAlpha: 0.48,
          duration: 1.1,
        });
        services.audio.playWaterTap(bottleHit.x, bottleHit.z);
        return;
      }
    }

    // Direct entity clicking on wish lanterns (reclaim), stone lanterns, frogs, or fish first
    if (
      sim.world.tryInteractAt(w.x, w.z, sim.boat.x, sim.boat.z, render.worldCallbacks, hitScale)
    ) {
      render.vfx.spawnRipple(w.x, w.z, 28, 0.95, 1.25, 0.72, rgbToHex(render.palette.lanternGlow));
      return;
    }

    // Clicking open water cancels an active bottle approach and resumes manual steer
    if (sim.boat.bottleApproach.phase !== 'idle') {
      sim.boat.cancelBottleApproach();
    }

    if (!input.inputState.beginPointerDrag(e.pointerId)) return;
    input.markRowed();

    // Smart shoreline click projection: never trap the boat aiming inside a rock/island
    const safeTarget = projectTargetOutOfIslands(w.x, w.z, sim.world.getActiveIslands());
    this.disengageAutoDrift();
    input.setClickTarget(safeTarget);
    render.vfx.spawnRipple(
      safeTarget.x,
      safeTarget.z,
      40,
      1.25,
      1.45,
      0.78,
      rgbToHex(render.palette.lanternGlow),
    );
    render.vfx.spawnRipple(
      safeTarget.x,
      safeTarget.z,
      22,
      0.85,
      1.0,
      0.52,
      rgbToHex(render.palette.lanternGlow),
    );
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    const { input, sim, ui, render, camera } = this;
    // Hold all pointer interaction while the splash curtain is up
    if (ui.splashActive) return;
    if (ui.hud.isOverlayOpen()) {
      this.resetTouchPinch();
      return;
    }
    if (e.pointerType === 'touch' && this.activeTouches.has(e.pointerId)) {
      this.activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.activeTouches.size >= 2) {
        const dist = this.getTouchPairDist();
        if (this.pinchStartDist > 8 && dist > 0) {
          camera.setTargetZoom(this.pinchStartZoom * (dist / this.pinchStartDist));
        }
        return;
      }
    }
    const isActive = input.inputState.isActivePointer(e.pointerId);
    if (e.pointerType !== 'touch' || isActive) {
      const w = camera.screenToWorld(e.clientX, e.clientY);
      input.setHoverWorld(w);
      const hitScale = getPointerHitScale(e.pointerType);
      const hit = sim.world.findDriftBottleAt(w.x, w.z, BOTTLE_HIT_RADIUS * hitScale);
      sim.world.setHoveredBottle(hit?.id ?? null);
      const lanternHit = hit
        ? null
        : sim.world.findWishLanternAt(w.x, w.z, sim.boat.x, sim.boat.z, hitScale);
      render.setCursor(hit || lanternHit ? 'pointer' : 'default');
      if (isActive) {
        input.setClickTarget(projectTargetOutOfIslands(w.x, w.z, sim.world.getActiveIslands()));
      }
    }
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    const { input, sim, render } = this;
    if (e.pointerType === 'touch') {
      this.activeTouches.delete(e.pointerId);
      if (this.activeTouches.size < 2) this.pinchStartDist = 0;
    }
    if (input.inputState.endPointerDrag(e.pointerId) && e.pointerType === 'touch') {
      input.setHoverWorld(null);
      sim.world.setHoveredBottle(null);
      render.setCursor('default');
    }
  };

  private readonly handlePointerLeave = (): void => {
    const { input, sim, render } = this;
    if (!input.inputState.pointerDown) {
      input.setHoverWorld(null);
      sim.world.setHoveredBottle(null);
      render.setCursor('default');
    }
  };

  private getTouchPairDist(): number {
    const pts = Array.from(this.activeTouches.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  }

  private resetTouchPinch(): void {
    this.activeTouches.clear();
    this.pinchStartDist = 0;
    this.pinchStartZoom = DEFAULT_CAMERA_ZOOM;
  }

  private disengageAutoDrift(): void {
    const { sim, ui } = this;
    if (sim.boat.autoDrift) {
      sim.boat.autoDrift = false;
      ui.hud.setAutoDriftActive(false);
    }
  }

  private dismissOnboardingHints(): void {
    // Keep the first-stroke HUD hint visible until SimulationSystem confirms >=150u manual rowing.
    this.render.vfx.dismissWaterHeadphoneCue();
  }
}
