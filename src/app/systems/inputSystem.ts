import { rgbToHex } from '@/content/palettes';
import {
  BOTTLE_HIT_RADIUS,
  DEFAULT_CAMERA_ZOOM,
  KEYBOARD_ZOOM_STEP,
  type SteeringVector,
  WheelGestureArbiter,
  clampCameraZoom,
  computeWheelZoom,
  getPointerHitScale,
  isButtonActivationTarget,
  isTextInputOrSliderTarget,
  resolveOverlayShortcutAction,
  resolveOverlayWheelAction,
  stepCameraZoom,
} from '@/platform/input';
import { computeSteerVector, projectTargetOutOfIslands } from '@/sim/physics/rowingSim';
import type { AudioSystem } from './audioSystem';
import type { CameraSystem } from './cameraSystem';
import type { GameContext } from './gameContext';
import type { MissionSystem } from './missionSystem';

/**
 * Owns keyboard, pointer, wheel and touch-pinch listeners, overlay-gated shortcuts,
 * bottle/entity click priority, drag steering, hover targeting and per-frame steering sampling.
 */
export class InputSystem {
  public readonly steering: SteeringVector = { mx: 0, mz: 0, mag: 0 };

  private readonly wheelGestures = new WheelGestureArbiter();
  private readonly activeTouches = new Map<number, { x: number; y: number }>();
  private pinchStartDist = 0;
  private pinchStartZoom = DEFAULT_CAMERA_ZOOM;
  private gestureStartZoom = DEFAULT_CAMERA_ZOOM;

  constructor(
    private readonly ctx: GameContext,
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
    this.ctx.app.canvas.addEventListener('pointerdown', this.handleCanvasPointerDown);
    this.ctx.app.canvas.addEventListener('pointerleave', this.handlePointerLeave);
  }

  /**
   * Input phase: samples the current steering vector from keyboard, click-to-steer
   * or the active bottle pickup beat, and clears an arrived click target.
   */
  public sampleSteering(): void {
    const { boat, inputState, clickTarget, bottlePickup } = this.ctx;
    const kbSteer = inputState.getSteeringVector();
    if (kbSteer.mag > 0.01) {
      boat.cancelBottleApproach();
    }
    let mx = kbSteer.mx;
    let mz = kbSteer.mz;
    let mag = kbSteer.mag;
    if (mag <= 0.01 && clickTarget) {
      const steer = computeSteerVector(boat.x, boat.z, clickTarget.x, clickTarget.z, 28);
      if (steer.arrived) {
        this.ctx.clickTarget = null;
      } else {
        mx = steer.mx;
        mz = steer.mz;
        mag = steer.mag;
      }
    }
    if (bottlePickup) {
      mx = 0;
      mz = 0;
      mag = 0;
      this.ctx.clickTarget = null;
    }
    this.steering.mx = mx;
    this.steering.mz = mz;
    this.steering.mag = mag;
  }

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    const { ctx, mission } = this;
    if (ctx.splashActive) return;
    if (
      e.code === 'Space' &&
      !isTextInputOrSliderTarget(e.target) &&
      !isButtonActivationTarget(e.target)
    ) {
      e.preventDefault();
    }

    const { movementKey, shortcut: rawShortcut } = ctx.inputState.handleKeyDown(e, e.target);
    const shortcut = resolveOverlayShortcutAction(rawShortcut, ctx.hud.isOverlayOpen());
    if (!movementKey && !shortcut) return;

    if (shortcut !== 'toggle_audio') {
      this.audio.ensureUnlocked();
    }
    if (movementKey) {
      ctx.playerHasRowed = true;
      if (ctx.hud.isBottleLetterOpen()) {
        ctx.hud.closeBottleLetter();
      }
      ctx.boat.cancelBottleApproach();
      this.disengageAutoDrift();
      ctx.clickTarget = null;
      this.dismissOnboardingHints();
    }

    switch (shortcut) {
      case 'chime':
        e.preventDefault();
        if (ctx.hud.isBottleLetterOpen()) {
          ctx.hud.closeBottleLetter();
        } else if (ctx.save.tools.waterBell) {
          mission.triggerChime();
        }
        break;
      case 'release_lantern':
        if (ctx.save.tools.wishLanterns) {
          mission.releaseWishLantern();
        }
        break;
      case 'toggle_audio':
        void ctx.audio.toggle().then((on) => ctx.hud.setAudioActive(on));
        break;
      case 'toggle_zen':
        ctx.hud.toggleZen();
        break;
      case 'toggle_journal':
        if (ctx.save.tools.journalCompass) {
          ctx.hud.toggleJournal();
        }
        break;
      case 'toggle_wardrobe':
        if (ctx.wasMoored) {
          ctx.hud.toggleWardrobe();
        } else if (ctx.nearbyWorldInstrument) {
          if (ctx.nearbyWorldInstrument.kind === 'sundial') {
            ctx.hud.openLocalClockPopover();
          } else {
            ctx.hud.openLocalWeatherPopover();
          }
        }
        break;
      case 'toggle_help':
        ctx.hud.toggleDrawer('help');
        break;
      case 'close_overlays':
        if (!ctx.hud.closeBottleLetter()) ctx.hud.closeDrawers();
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
    this.ctx.inputState.handleKeyUp(e);
  };

  private readonly handleBlur = (): void => {
    this.ctx.inputState.clearAll();
    this.resetTouchPinch();
  };

  private readonly handleVisibilityChange = (): void => {
    if (document.visibilityState === 'hidden') {
      this.ctx.inputState.clearAll();
      this.resetTouchPinch();
    }
  };

  private readonly handleWheel = (e: WheelEvent): void => {
    const { ctx, camera } = this;
    // Hold the camera while the splash curtain is up
    if (ctx.splashActive) return;
    if (ctx.hud.isOverlayOpen()) {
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
    const { ctx, camera } = this;
    if (ctx.splashActive) return;
    if (e.cancelable) e.preventDefault();
    if (ctx.hud.isOverlayOpen()) return;
    this.gestureStartZoom = camera.targetZoom;
  };

  private readonly handleGestureChange = (e: Event): void => {
    const { ctx, camera } = this;
    // Hold the camera while the splash curtain is up
    if (ctx.splashActive) return;
    if (e.cancelable) e.preventDefault();
    if (ctx.hud.isOverlayOpen()) return;
    const scale = (e as Event & { scale?: number }).scale;
    if (typeof scale === 'number' && Number.isFinite(scale) && scale > 0) {
      camera.setTargetZoom(clampCameraZoom(this.gestureStartZoom * scale));
    }
  };

  private readonly handleGestureEnd = (e: Event): void => {
    if (e.cancelable) e.preventDefault();
  };

  private readonly handleCanvasPointerDown = (e: PointerEvent): void => {
    const { ctx } = this;
    // Hold the audio unlock while the splash curtain is up
    if (ctx.splashActive) return;
    this.audio.ensureUnlocked();
    const overlayOpen = ctx.hud.isOverlayOpen();
    if (e.pointerType === 'touch' && !overlayOpen) {
      this.activeTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.activeTouches.size >= 2) {
        if (ctx.inputState.activePointerId !== null) {
          ctx.inputState.endPointerDrag(ctx.inputState.activePointerId);
        }
        ctx.clickTarget = null;
        this.pinchStartDist = this.getTouchPairDist();
        this.pinchStartZoom = this.camera.targetZoom;
        return;
      }
    }
    if (ctx.bottlePickup) return;

    if (e.pointerType === 'mouse' && e.button !== 0) return;

    const activeEl = document.activeElement;
    if (activeEl instanceof HTMLElement && activeEl !== document.body) {
      activeEl.blur();
    }

    if (overlayOpen) {
      this.resetTouchPinch();
      ctx.hud.closeDrawers();
      return;
    }

    if (ctx.inputState.pointerDown) return;

    this.dismissOnboardingHints();
    const w = this.camera.screenToWorld(e.clientX, e.clientY);
    const hitScale = getPointerHitScale(e.pointerType);

    // Drift bottle click priority: row gently alongside the bottle instead of a water stroke
    const bottleHit = ctx.world.findDriftBottleAt(w.x, w.z, BOTTLE_HIT_RADIUS * hitScale);
    if (bottleHit) {
      if (ctx.boat.startBottleApproach(bottleHit, ctx.world.getActiveIslands())) {
        this.dismissOnboardingHints();
        this.disengageAutoDrift();
        ctx.clickTarget = null;
        ctx.world.setHoveredBottle(bottleHit.id);
        ctx.app.canvas.style.cursor = 'pointer';
        ctx.vfx.spawnSoftWaterRing(bottleHit.x, bottleHit.z, {
          maxAlpha: 0.48,
          duration: 1.1,
        });
        ctx.audio.playWaterTap(bottleHit.x, bottleHit.z);
        return;
      }
    }

    // Direct entity clicking on wish lanterns (reclaim), stone lanterns, frogs, or fish first
    if (ctx.world.tryInteractAt(w.x, w.z, ctx.boat.x, ctx.boat.z, ctx.worldCallbacks, hitScale)) {
      ctx.vfx.spawnRipple(w.x, w.z, 28, 0.95, 1.25, 0.72, rgbToHex(ctx.palette.lanternGlow));
      return;
    }

    // Clicking open water cancels an active bottle approach and resumes manual steer
    if (ctx.boat.bottleApproach.phase !== 'idle') {
      ctx.boat.cancelBottleApproach();
    }

    if (!ctx.inputState.beginPointerDrag(e.pointerId)) return;

    // Smart shoreline click projection: never trap the boat aiming inside a rock/island
    const safeTarget = projectTargetOutOfIslands(w.x, w.z, ctx.world.getActiveIslands());
    this.disengageAutoDrift();
    ctx.clickTarget = safeTarget;
    ctx.vfx.spawnRipple(
      safeTarget.x,
      safeTarget.z,
      40,
      1.25,
      1.45,
      0.78,
      rgbToHex(ctx.palette.lanternGlow),
    );
    ctx.vfx.spawnRipple(
      safeTarget.x,
      safeTarget.z,
      22,
      0.85,
      1.0,
      0.52,
      rgbToHex(ctx.palette.lanternGlow),
    );
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    const { ctx, camera } = this;
    // Hold all pointer interaction while the splash curtain is up
    if (ctx.splashActive) return;
    if (ctx.hud.isOverlayOpen()) {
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
    const isActive = ctx.inputState.isActivePointer(e.pointerId);
    if (e.pointerType !== 'touch' || isActive) {
      const w = camera.screenToWorld(e.clientX, e.clientY);
      ctx.hoverWorld = w;
      const hit = ctx.world.findDriftBottleAt(
        w.x,
        w.z,
        BOTTLE_HIT_RADIUS * getPointerHitScale(e.pointerType),
      );
      ctx.world.setHoveredBottle(hit?.id ?? null);
      ctx.app.canvas.style.cursor = hit ? 'pointer' : 'default';
      if (isActive) {
        ctx.clickTarget = projectTargetOutOfIslands(w.x, w.z, ctx.world.getActiveIslands());
      }
    }
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    const { ctx } = this;
    if (e.pointerType === 'touch') {
      this.activeTouches.delete(e.pointerId);
      if (this.activeTouches.size < 2) this.pinchStartDist = 0;
    }
    if (ctx.inputState.endPointerDrag(e.pointerId) && e.pointerType === 'touch') {
      ctx.hoverWorld = null;
      ctx.world.setHoveredBottle(null);
      ctx.app.canvas.style.cursor = 'default';
    }
  };

  private readonly handlePointerLeave = (): void => {
    const { ctx } = this;
    if (!ctx.inputState.pointerDown) {
      ctx.hoverWorld = null;
      ctx.world.setHoveredBottle(null);
      ctx.app.canvas.style.cursor = 'default';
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
    const { ctx } = this;
    if (ctx.boat.autoDrift) {
      ctx.boat.autoDrift = false;
      ctx.hud.setAutoDriftActive(false);
    }
  }

  private dismissOnboardingHints(): void {
    this.ctx.hud.dismissFirstHint();
    this.ctx.vfx.dismissWaterHeadphoneCue();
  }
}
