export type MovementKey =
  | 'KeyW'
  | 'KeyA'
  | 'KeyS'
  | 'KeyD'
  | 'ArrowUp'
  | 'ArrowDown'
  | 'ArrowLeft'
  | 'ArrowRight';

export type ShortcutAction =
  | 'chime'
  | 'release_lantern'
  | 'toggle_audio'
  | 'toggle_zen'
  | 'toggle_journal'
  | 'toggle_wardrobe'
  | 'toggle_help'
  | 'close_overlays'
  | 'zoom_in'
  | 'zoom_out'
  | 'zoom_reset';

export interface KeyLikeEvent {
  code?: string;
  key?: string;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  repeat?: boolean;
  isComposing?: boolean;
}

export interface InteractiveTargetLike {
  tagName?: string;
  isContentEditable?: boolean;
  getAttribute?: (name: string) => string | null;
  closest?: (selector: string) => unknown;
}

export interface SteeringVector {
  mx: number;
  mz: number;
  mag: number;
}

export const TOUCH_HIT_SCALE = 1.45;
export const DEFAULT_HIT_SCALE = 1;
/** Generous base world-space click/tap radius for floating drift bottles. */
export const BOTTLE_HIT_RADIUS = 30;

/** Allowed camera zoom range (75% to 200%). */
export const MIN_CAMERA_ZOOM = 0.75;
export const MAX_CAMERA_ZOOM = 2.0;
export const DEFAULT_CAMERA_ZOOM = 1.0;
export const KEYBOARD_ZOOM_STEP = 1.15;

export function clampCameraZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return DEFAULT_CAMERA_ZOOM;
  return Math.max(MIN_CAMERA_ZOOM, Math.min(MAX_CAMERA_ZOOM, zoom));
}

export function stepCameraZoom(current: number, factor: number): number {
  const safeCurrent = clampCameraZoom(current);
  if (!Number.isFinite(factor) || factor <= 0) return safeCurrent;
  return clampCameraZoom(safeCurrent * factor);
}

export function computeWheelZoom(current: number, deltaY: number, deltaMode = 0): number {
  const safeCurrent = clampCameraZoom(current);
  if (!Number.isFinite(deltaY) || deltaY === 0) return safeCurrent;
  const pixelDelta = deltaMode === 1 ? deltaY * 16 : deltaMode === 2 ? deltaY * 120 : deltaY;
  const clampedDelta = Math.max(-240, Math.min(240, pixelDelta));
  return clampCameraZoom(safeCurrent * Math.exp(-clampedDelta * 0.0012));
}

export interface WheelLikeEvent {
  deltaX?: number;
  deltaY: number;
  deltaMode?: number;
  ctrlKey?: boolean;
  metaKey?: boolean;
}

export type WheelGestureKind = 'zoom' | 'pan' | 'ignore';
export type OverlayWheelAction = 'block-browser-zoom' | 'pass-scroll';

/**
 * Separates explicit zoom gestures (trackpad pinch and discrete mouse-wheel notches) from
 * continuous trackpad pan/scroll streams, so two-finger panning never changes camera zoom.
 */
export class WheelGestureArbiter {
  private panStreamUntil = 0;

  public resolve(e: WheelLikeEvent, nowMs = 0): WheelGestureKind {
    const deltaY = e.deltaY;
    const deltaX = e.deltaX ?? 0;
    if (!Number.isFinite(deltaY) || !Number.isFinite(deltaX)) return 'ignore';
    if (deltaY === 0 && deltaX === 0) return 'ignore';

    // Browsers report a trackpad pinch as a wheel event with ctrlKey set.
    if (e.ctrlKey) {
      this.panStreamUntil = 0;
      return 'zoom';
    }

    const deltaMode = e.deltaMode ?? 0;
    if (deltaMode !== 0) {
      this.panStreamUntil = 0;
      return 'zoom';
    }

    const absX = Math.abs(deltaX);
    const absY = Math.abs(deltaY);
    const inPanStream = nowMs < this.panStreamUntil;
    const looksLikePan =
      inPanStream || absX > 0.5 || (absY > 0 && (absY < 40 || !Number.isInteger(deltaY)));

    if (looksLikePan) {
      this.panStreamUntil = nowMs + 140;
      return 'pan';
    }

    this.panStreamUntil = 0;
    return 'zoom';
  }

  public reset(): void {
    this.panStreamUntil = 0;
  }
}

/**
 * While an overlay is open, plain wheel input belongs to the overlay (scrolling),
 * but browser pinch-zoom chords must still be suppressed so page zoom cannot leak
 * past the modal and become impossible to undo with in-game gestures.
 */
export function resolveOverlayWheelAction(e: WheelLikeEvent): OverlayWheelAction {
  return e.ctrlKey || e.metaKey ? 'block-browser-zoom' : 'pass-scroll';
}

const CODE_TO_MOVEMENT: Record<string, MovementKey> = {
  KeyW: 'KeyW',
  KeyA: 'KeyA',
  KeyS: 'KeyS',
  KeyD: 'KeyD',
  ArrowUp: 'ArrowUp',
  ArrowDown: 'ArrowDown',
  ArrowLeft: 'ArrowLeft',
  ArrowRight: 'ArrowRight',
};

const KEY_TO_MOVEMENT: Record<string, MovementKey> = {
  w: 'KeyW',
  a: 'KeyA',
  s: 'KeyS',
  d: 'KeyD',
  arrowup: 'ArrowUp',
  arrowdown: 'ArrowDown',
  arrowleft: 'ArrowLeft',
  arrowright: 'ArrowRight',
};

const CODE_TO_SHORTCUT: Record<string, ShortcutAction> = {
  Space: 'chime',
  Escape: 'close_overlays',
  KeyL: 'release_lantern',
  KeyM: 'toggle_audio',
  KeyH: 'toggle_zen',
  KeyJ: 'toggle_journal',
  KeyE: 'toggle_wardrobe',
  Equal: 'zoom_in',
  NumpadAdd: 'zoom_in',
  Minus: 'zoom_out',
  NumpadSubtract: 'zoom_out',
  Digit0: 'zoom_reset',
  Numpad0: 'zoom_reset',
};

const KEY_TO_SHORTCUT: Record<string, ShortcutAction> = {
  ' ': 'chime',
  spacebar: 'chime',
  escape: 'close_overlays',
  l: 'release_lantern',
  m: 'toggle_audio',
  h: 'toggle_zen',
  j: 'toggle_journal',
  e: 'toggle_wardrobe',
  '+': 'zoom_in',
  '=': 'zoom_in',
  '-': 'zoom_out',
  '0': 'zoom_reset',
};

const INPUT_OR_SLIDER_SELECTOR =
  'input, textarea, select, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"], [role="slider"]';

const BUTTON_OR_LINK_SELECTOR = 'button, [role="button"], a[href]';

function hasModifierShortcut(e: KeyLikeEvent): boolean {
  return Boolean(e.ctrlKey || e.metaKey || e.altKey);
}

function asTargetLike(target: unknown): InteractiveTargetLike | null {
  if (!target || typeof target !== 'object') return null;
  return target as InteractiveTargetLike;
}

/** Returns true when keyboard events come from a text field, select, or slider control. */
export function isTextInputOrSliderTarget(target: unknown): boolean {
  const el = asTargetLike(target);
  if (!el) return false;

  if (el.isContentEditable === true) return true;

  const tag = el.tagName?.toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }

  if (el.getAttribute?.('role') === 'slider') {
    return true;
  }

  const contentEditable = el.getAttribute?.('contenteditable');
  if (
    contentEditable === '' ||
    contentEditable === 'true' ||
    contentEditable === 'plaintext-only'
  ) {
    return true;
  }

  return Boolean(el.closest?.(INPUT_OR_SLIDER_SELECTOR));
}

/** Returns true when keyboard focus is on a button or link that Space/Enter would activate. */
export function isButtonActivationTarget(target: unknown): boolean {
  const el = asTargetLike(target);
  if (!el) return false;

  const tag = el.tagName?.toUpperCase();
  if (tag === 'BUTTON') return true;
  if (tag === 'A' && el.getAttribute?.('href') !== null) return true;
  if (el.getAttribute?.('role') === 'button') return true;

  return Boolean(el.closest?.(BUTTON_OR_LINK_SELECTOR));
}

/**
 * Resolves a KeyboardEvent to a canonical movement key using physical `code` first
 * (layout- and IME-independent) and falling back to `key` when `code` is missing.
 */
export function resolveMovementKey(e: KeyLikeEvent): MovementKey | null {
  if (hasModifierShortcut(e)) return null;

  if (e.code && e.code !== 'Unidentified') {
    return CODE_TO_MOVEMENT[e.code] ?? null;
  }

  const k = e.key?.toLowerCase();
  return k ? (KEY_TO_MOVEMENT[k] ?? null) : null;
}

/**
 * Resolves a KeyboardEvent to a one-shot game shortcut action.
 * Ignores key repeats and Ctrl/Meta/Alt modified chords.
 */
export function resolveShortcutAction(e: KeyLikeEvent): ShortcutAction | null {
  if (hasModifierShortcut(e) || e.repeat) return null;

  if (e.key === '?' || (e.code === 'Slash' && Boolean(e.shiftKey))) {
    return 'toggle_help';
  }

  if (e.code && e.code !== 'Unidentified') {
    const byCode = CODE_TO_SHORTCUT[e.code];
    if (byCode) return byCode;
  }

  const k = e.key?.toLowerCase();
  if (k && (!e.code || e.code === 'Unidentified' || k === 'escape' || k === ' ')) {
    return KEY_TO_SHORTCUT[k] ?? null;
  }

  return null;
}

/**
 * Camera zoom shortcuts stay inert while an overlay owns input, so pressing +, -, or 0
 * inside a modal never changes the hidden pond camera. Browser page-zoom chords
 * (Ctrl/Cmd +/-/0) remain a browser-level accessibility escape hatch.
 */
export function resolveOverlayShortcutAction(
  shortcut: ShortcutAction | null,
  overlayOpen: boolean,
): ShortcutAction | null {
  if (!overlayOpen) return shortcut;
  if (shortcut === 'zoom_in' || shortcut === 'zoom_out' || shortcut === 'zoom_reset') {
    return null;
  }
  return shortcut;
}

/** Converts the currently pressed movement keys into a normalized 2D steering vector. */
export function computeKeyboardSteerVector(pressedKeys: ReadonlySet<MovementKey>): SteeringVector {
  let mx = 0;
  let mz = 0;

  if (pressedKeys.has('KeyW') || pressedKeys.has('ArrowUp')) mz -= 1;
  if (pressedKeys.has('KeyS') || pressedKeys.has('ArrowDown')) mz += 1;
  if (pressedKeys.has('KeyA') || pressedKeys.has('ArrowLeft')) mx -= 1;
  if (pressedKeys.has('KeyD') || pressedKeys.has('ArrowRight')) mx += 1;

  const rawMag = Math.hypot(mx, mz);
  if (rawMag <= 0) {
    return { mx: 0, mz: 0, mag: 0 };
  }

  return {
    mx: mx / rawMag,
    mz: mz / rawMag,
    mag: 1,
  };
}

/** Pointer hit-radius multiplier: widens touch targets on mobile without altering mouse precision. */
export function getPointerHitScale(pointerType?: string): number {
  return pointerType === 'touch' ? TOUCH_HIT_SCALE : DEFAULT_HIT_SCALE;
}

export interface KeyDownResolution {
  movementKey: MovementKey | null;
  shortcut: ShortcutAction | null;
}

/** Pure state container tracking held movement keys and the single active steering pointer ID. */
export class InputState {
  public readonly pressedKeys = new Set<MovementKey>();
  public activePointerId: number | null = null;

  public get pointerDown(): boolean {
    return this.activePointerId !== null;
  }

  public handleKeyDown(e: KeyLikeEvent, target?: unknown): KeyDownResolution {
    const shortcut = resolveShortcutAction(e);

    if (isTextInputOrSliderTarget(target)) {
      return {
        movementKey: null,
        shortcut: shortcut === 'close_overlays' ? 'close_overlays' : null,
      };
    }

    const movementKey = resolveMovementKey(e);
    if (movementKey) {
      this.pressedKeys.add(movementKey);
    }

    if (shortcut === 'chime' && isButtonActivationTarget(target)) {
      return { movementKey, shortcut: null };
    }

    return { movementKey, shortcut };
  }

  public handleKeyUp(e: KeyLikeEvent): MovementKey | null {
    const movementKey = resolveMovementKey(e);
    if (movementKey) {
      this.pressedKeys.delete(movementKey);
    }
    return movementKey;
  }

  public getSteeringVector(): SteeringVector {
    return computeKeyboardSteerVector(this.pressedKeys);
  }

  public beginPointerDrag(pointerId: number): boolean {
    if (this.activePointerId !== null) return false;
    this.activePointerId = pointerId;
    return true;
  }

  public isActivePointer(pointerId: number): boolean {
    return this.activePointerId !== null && this.activePointerId === pointerId;
  }

  public endPointerDrag(pointerId: number): boolean {
    if (this.activePointerId !== pointerId) return false;
    this.activePointerId = null;
    return true;
  }

  public clearKeys(): void {
    this.pressedKeys.clear();
  }

  public clearPointer(): void {
    this.activePointerId = null;
  }

  public clearAll(): void {
    this.clearKeys();
    this.clearPointer();
  }
}
