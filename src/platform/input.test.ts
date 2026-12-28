import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CAMERA_ZOOM,
  DEFAULT_HIT_SCALE,
  InputState,
  KEYBOARD_ZOOM_STEP,
  MAX_CAMERA_ZOOM,
  MIN_CAMERA_ZOOM,
  TOUCH_HIT_SCALE,
  WheelGestureArbiter,
  clampCameraZoom,
  computeKeyboardSteerVector,
  computeWheelZoom,
  getPointerHitScale,
  isButtonActivationTarget,
  isDevPanelTarget,
  isTextInputOrSliderTarget,
  resolveMovementKey,
  resolveOverlayShortcutAction,
  resolveOverlayWheelAction,
  resolveShortcutAction,
  stepCameraZoom,
} from './input';

describe('resolveMovementKey', () => {
  it('maps WASD via physical e.code even with non-Latin or IME keys', () => {
    expect(resolveMovementKey({ code: 'KeyW', key: 'ص' })).toBe('KeyW');
    expect(resolveMovementKey({ code: 'KeyA', key: 'ش' })).toBe('KeyA');
    expect(resolveMovementKey({ code: 'KeyS', key: 'س' })).toBe('KeyS');
    expect(resolveMovementKey({ code: 'KeyD', key: 'ي' })).toBe('KeyD');
    expect(resolveMovementKey({ code: 'KeyW', key: 'Process', isComposing: true })).toBe('KeyW');
  });

  it('handles Shift and CapsLock uppercase keys cleanly', () => {
    expect(resolveMovementKey({ code: 'KeyW', key: 'W', shiftKey: true })).toBe('KeyW');
    expect(resolveMovementKey({ code: 'KeyD', key: 'D', shiftKey: true })).toBe('KeyD');
  });

  it('maps Arrow keys via code and key fallback', () => {
    expect(resolveMovementKey({ code: 'ArrowUp', key: 'ArrowUp' })).toBe('ArrowUp');
    expect(resolveMovementKey({ code: 'ArrowDown', key: 'ArrowDown' })).toBe('ArrowDown');
    expect(resolveMovementKey({ code: 'ArrowLeft', key: 'ArrowLeft' })).toBe('ArrowLeft');
    expect(resolveMovementKey({ code: 'ArrowRight', key: 'ArrowRight' })).toBe('ArrowRight');

    // Virtual keyboards / synthetic events without physical code
    expect(resolveMovementKey({ key: 'w' })).toBe('KeyW');
    expect(resolveMovementKey({ code: 'Unidentified', key: 'ArrowLeft' })).toBe('ArrowLeft');
  });

  it('ignores browser modifier chords (Ctrl/Meta/Alt)', () => {
    expect(resolveMovementKey({ code: 'KeyW', key: 'w', ctrlKey: true })).toBeNull();
    expect(resolveMovementKey({ code: 'KeyA', key: 'a', metaKey: true })).toBeNull();
    expect(resolveMovementKey({ code: 'ArrowLeft', key: 'ArrowLeft', altKey: true })).toBeNull();
  });
});

describe('resolveShortcutAction', () => {
  it('resolves shortcut codes across Latin, non-Latin, and Shift/? layouts', () => {
    expect(resolveShortcutAction({ code: 'Space', key: ' ' })).toBe('chime');
    expect(resolveShortcutAction({ code: 'KeyL', key: 'م' })).toBe('release_lantern');
    expect(resolveShortcutAction({ code: 'KeyM', key: 'ة' })).toBe('toggle_audio');
    expect(resolveShortcutAction({ code: 'KeyH', key: 'ا' })).toBe('toggle_zen');
    expect(resolveShortcutAction({ code: 'KeyJ', key: 'ت' })).toBe('toggle_journal');
    expect(resolveShortcutAction({ code: 'KeyE', key: 'ث' })).toBe('toggle_wardrobe');
    expect(resolveShortcutAction({ code: 'Slash', key: '؟', shiftKey: true })).toBe('toggle_help');
    expect(resolveShortcutAction({ key: '?' })).toBe('toggle_help');
    expect(resolveShortcutAction({ code: 'Escape', key: 'Escape' })).toBe('close_overlays');
  });

  it('ignores repeated keydown events and Ctrl/Meta/Alt chords', () => {
    expect(resolveShortcutAction({ code: 'Space', key: ' ', repeat: true })).toBeNull();
    expect(resolveShortcutAction({ code: 'KeyM', key: 'm', repeat: true })).toBeNull();
    expect(resolveShortcutAction({ code: 'KeyL', key: 'l', ctrlKey: true })).toBeNull();
    expect(resolveShortcutAction({ code: 'KeyJ', key: 'j', metaKey: true })).toBeNull();
  });
});

describe('computeKeyboardSteerVector', () => {
  it('returns zero vector when idle or when opposite directions cancel out', () => {
    expect(computeKeyboardSteerVector(new Set())).toEqual({ mx: 0, mz: 0, mag: 0 });
    expect(computeKeyboardSteerVector(new Set(['KeyW', 'KeyS']))).toEqual({
      mx: 0,
      mz: 0,
      mag: 0,
    });
    expect(
      computeKeyboardSteerVector(new Set(['KeyW', 'KeyS', 'ArrowLeft', 'ArrowRight'])),
    ).toEqual({ mx: 0, mz: 0, mag: 0 });
  });

  it('computes cardinal directions for WASD and Arrows', () => {
    expect(computeKeyboardSteerVector(new Set(['KeyW']))).toEqual({ mx: 0, mz: -1, mag: 1 });
    expect(computeKeyboardSteerVector(new Set(['ArrowDown']))).toEqual({ mx: 0, mz: 1, mag: 1 });
    expect(computeKeyboardSteerVector(new Set(['KeyA']))).toEqual({ mx: -1, mz: 0, mag: 1 });
    expect(computeKeyboardSteerVector(new Set(['ArrowRight']))).toEqual({ mx: 1, mz: 0, mag: 1 });
  });

  it('normalizes diagonal steering vectors to unit magnitude', () => {
    const diag = computeKeyboardSteerVector(new Set(['KeyW', 'KeyD']));
    expect(diag.mag).toBe(1);
    expect(diag.mx).toBeCloseTo(Math.SQRT1_2, 6);
    expect(diag.mz).toBeCloseTo(-Math.SQRT1_2, 6);
    expect(Math.hypot(diag.mx, diag.mz)).toBeCloseTo(1, 6);
  });
});

describe('DOM target guards', () => {
  it('detects text inputs, selects, contenteditable elements, and role=slider controls', () => {
    expect(isTextInputOrSliderTarget({ tagName: 'INPUT' })).toBe(true);
    expect(isTextInputOrSliderTarget({ tagName: 'TEXTAREA' })).toBe(true);
    expect(isTextInputOrSliderTarget({ tagName: 'SELECT' })).toBe(true);
    expect(isTextInputOrSliderTarget({ tagName: 'DIV', isContentEditable: true })).toBe(true);
    expect(
      isTextInputOrSliderTarget({
        tagName: 'DIV',
        getAttribute: (name: string) => (name === 'role' ? 'slider' : null),
      }),
    ).toBe(true);
    expect(
      isTextInputOrSliderTarget({
        tagName: 'SPAN',
        closest: (selector: string) => (selector.includes('[role="slider"]') ? {} : null),
      }),
    ).toBe(true);
    expect(isTextInputOrSliderTarget({ tagName: 'BODY' })).toBe(false);
  });

  it('detects buttons and links that Space activates', () => {
    expect(isButtonActivationTarget({ tagName: 'BUTTON' })).toBe(true);
    expect(
      isButtonActivationTarget({
        tagName: 'DIV',
        getAttribute: (name: string) => (name === 'role' ? 'button' : null),
      }),
    ).toBe(true);
    expect(
      isButtonActivationTarget({
        tagName: 'SVG',
        closest: (selector: string) => (selector.includes('button') ? {} : null),
      }),
    ).toBe(true);
    expect(isButtonActivationTarget({ tagName: 'CANVAS' })).toBe(false);
  });
});

describe('InputState', () => {
  it('tracks non-Latin keydown/keyup cleanly without stuck keys across layout changes', () => {
    const state = new InputState();
    const down = state.handleKeyDown({ code: 'KeyW', key: 'ص' });
    expect(down).toEqual({ movementKey: 'KeyW', shortcut: null });
    expect(state.getSteeringVector()).toEqual({ mx: 0, mz: -1, mag: 1 });

    // Keyup with Latin key still clears the same physical KeyW
    state.handleKeyUp({ code: 'KeyW', key: 'w' });
    expect(state.getSteeringVector()).toEqual({ mx: 0, mz: 0, mag: 0 });
  });

  it('keeps steering when one of two same-direction keys is released', () => {
    const state = new InputState();
    state.handleKeyDown({ code: 'KeyW', key: 'w' });
    state.handleKeyDown({ code: 'ArrowUp', key: 'ArrowUp' });
    state.handleKeyUp({ code: 'KeyW', key: 'w' });
    expect(state.getSteeringVector()).toEqual({ mx: 0, mz: -1, mag: 1 });
  });

  it('blocks slider Arrow keys and input typing from steering while keeping Escape working', () => {
    const state = new InputState();
    const sliderTarget = {
      tagName: 'DIV',
      getAttribute: (name: string) => (name === 'role' ? 'slider' : null),
    };

    expect(state.handleKeyDown({ code: 'ArrowRight', key: 'ArrowRight' }, sliderTarget)).toEqual({
      movementKey: null,
      shortcut: null,
    });
    expect(state.getSteeringVector()).toEqual({ mx: 0, mz: 0, mag: 0 });

    expect(state.handleKeyDown({ code: 'Escape', key: 'Escape' }, sliderTarget)).toEqual({
      movementKey: null,
      shortcut: 'close_overlays',
    });
  });

  it('prevents Space from triggering chime when a button is keyboard-focused', () => {
    const state = new InputState();
    const buttonTarget = { tagName: 'BUTTON' };

    expect(state.handleKeyDown({ code: 'Space', key: ' ' }, buttonTarget)).toEqual({
      movementKey: null,
      shortcut: null,
    });
    expect(state.handleKeyDown({ code: 'Space', key: ' ' }, { tagName: 'BODY' })).toEqual({
      movementKey: null,
      shortcut: 'chime',
    });
  });

  it('tracks activePointerId safely across multi-touch and clears all state on blur/hidden', () => {
    const state = new InputState();
    expect(state.beginPointerDrag(1)).toBe(true);
    expect(state.pointerDown).toBe(true);
    expect(state.isActivePointer(1)).toBe(true);

    // Secondary touch cannot hijack or cancel primary drag
    expect(state.beginPointerDrag(2)).toBe(false);
    expect(state.isActivePointer(2)).toBe(false);
    expect(state.endPointerDrag(2)).toBe(false);
    expect(state.pointerDown).toBe(true);

    // Primary pointer end releases drag
    expect(state.endPointerDrag(1)).toBe(true);
    expect(state.pointerDown).toBe(false);

    // Clearing all on blur / visibility hidden resets both keys and pointer drag
    state.handleKeyDown({ code: 'KeyD', key: 'ي' });
    state.beginPointerDrag(7);
    state.clearAll();
    expect(state.pressedKeys.size).toBe(0);
    expect(state.activePointerId).toBeNull();
    expect(state.pointerDown).toBe(false);
  });
});

describe('getPointerHitScale', () => {
  it('widens hit radius for touch pointers while keeping mouse/pen at 1x', () => {
    expect(getPointerHitScale('touch')).toBe(TOUCH_HIT_SCALE);
    expect(TOUCH_HIT_SCALE).toBe(1.45);
    expect(getPointerHitScale('mouse')).toBe(DEFAULT_HIT_SCALE);
    expect(getPointerHitScale('pen')).toBe(DEFAULT_HIT_SCALE);
    expect(getPointerHitScale(undefined)).toBe(DEFAULT_HIT_SCALE);
  });
});

describe('camera zoom helpers & shortcuts', () => {
  it('clamps zoom strictly to 75%-200% and handles invalid values', () => {
    expect(clampCameraZoom(0.2)).toBe(MIN_CAMERA_ZOOM);
    expect(clampCameraZoom(0.75)).toBe(0.75);
    expect(clampCameraZoom(1.4)).toBe(1.4);
    expect(clampCameraZoom(3.5)).toBe(MAX_CAMERA_ZOOM);
    expect(clampCameraZoom(Number.NaN)).toBe(DEFAULT_CAMERA_ZOOM);
  });

  it('steps and wheel-zooms smoothly within bounds', () => {
    expect(stepCameraZoom(1.0, KEYBOARD_ZOOM_STEP)).toBeCloseTo(1.15, 5);
    expect(stepCameraZoom(1.9, KEYBOARD_ZOOM_STEP)).toBe(MAX_CAMERA_ZOOM);
    expect(stepCameraZoom(0.8, 1 / KEYBOARD_ZOOM_STEP)).toBe(MIN_CAMERA_ZOOM);
    expect(computeWheelZoom(1.0, -120)).toBeGreaterThan(1.0);
    expect(computeWheelZoom(1.0, 120)).toBeLessThan(1.0);
    expect(computeWheelZoom(2.0, -200)).toBe(MAX_CAMERA_ZOOM);
    expect(computeWheelZoom(0.75, 200)).toBe(MIN_CAMERA_ZOOM);
  });

  it('maps keyboard zoom shortcuts (+/-/0)', () => {
    expect(resolveShortcutAction({ code: 'Equal', key: '=' })).toBe('zoom_in');
    expect(resolveShortcutAction({ code: 'NumpadAdd', key: '+' })).toBe('zoom_in');
    expect(resolveShortcutAction({ code: 'Minus', key: '-' })).toBe('zoom_out');
    expect(resolveShortcutAction({ code: 'NumpadSubtract', key: '-' })).toBe('zoom_out');
    expect(resolveShortcutAction({ code: 'Digit0', key: '0' })).toBe('zoom_reset');
    expect(resolveShortcutAction({ code: 'Numpad0', key: '0' })).toBe('zoom_reset');
  });

  it('keeps browser page-zoom chords (Ctrl/Cmd +/-/0) untouched as an accessibility escape hatch', () => {
    expect(resolveShortcutAction({ code: 'Equal', key: '=', ctrlKey: true })).toBeNull();
    expect(resolveShortcutAction({ code: 'Minus', key: '-', metaKey: true })).toBeNull();
    expect(resolveShortcutAction({ code: 'Digit0', key: '0', ctrlKey: true })).toBeNull();
  });

  it('suppresses camera zoom shortcuts while an overlay is open', () => {
    expect(resolveOverlayShortcutAction('zoom_in', true)).toBeNull();
    expect(resolveOverlayShortcutAction('zoom_out', true)).toBeNull();
    expect(resolveOverlayShortcutAction('zoom_reset', true)).toBeNull();
    expect(resolveOverlayShortcutAction('zoom_in', false)).toBe('zoom_in');
    expect(resolveOverlayShortcutAction('close_overlays', true)).toBe('close_overlays');
    expect(resolveOverlayShortcutAction('toggle_journal', true)).toBe('toggle_journal');
    expect(resolveOverlayShortcutAction(null, true)).toBeNull();
  });
});

describe('resolveOverlayWheelAction', () => {
  it('lets plain wheel scroll an open overlay while blocking browser pinch zoom', () => {
    expect(resolveOverlayWheelAction({ deltaY: 48 })).toBe('pass-scroll');
    expect(resolveOverlayWheelAction({ deltaY: -100, deltaX: 20 })).toBe('pass-scroll');
    expect(resolveOverlayWheelAction({ deltaY: -8, ctrlKey: true })).toBe('block-browser-zoom');
    expect(resolveOverlayWheelAction({ deltaY: -8, metaKey: true })).toBe('block-browser-zoom');
  });
});

describe('WheelGestureArbiter', () => {
  it('zooms for vertical mouse-wheel and trackpad scroll input', () => {
    const arbiter = new WheelGestureArbiter();
    expect(arbiter.resolve({ deltaY: -100, deltaMode: 0 })).toBe('zoom');
    expect(arbiter.resolve({ deltaY: 120, deltaMode: 0 })).toBe('zoom');
    expect(arbiter.resolve({ deltaY: 3, deltaMode: 1 })).toBe('zoom');
    expect(arbiter.resolve({ deltaY: -6.5, deltaX: 0 })).toBe('zoom');
    expect(arbiter.resolve({ deltaY: 12.5, deltaX: 1.2 })).toBe('zoom');
    expect(arbiter.resolve({ deltaY: 24, deltaX: 0 })).toBe('zoom');
    expect(arbiter.resolve({ deltaY: 64, deltaX: 0 })).toBe('zoom');
    expect(arbiter.resolve({ deltaY: -6.5, deltaX: 1, ctrlKey: true })).toBe('zoom');
  });

  it('swallows horizontal and primarily horizontal pan gestures', () => {
    const arbiter = new WheelGestureArbiter();
    expect(arbiter.resolve({ deltaX: 24, deltaY: 0 })).toBe('pan');
    expect(arbiter.resolve({ deltaX: -18, deltaY: 8 })).toBe('pan');
    expect(arbiter.resolve({ deltaX: 3, deltaY: 0, deltaMode: 1 })).toBe('pan');
  });

  it('ignores empty and non-finite wheel events', () => {
    const arbiter = new WheelGestureArbiter();
    expect(arbiter.resolve({ deltaX: 0, deltaY: 0 })).toBe('ignore');
    expect(arbiter.resolve({ deltaX: Number.NaN, deltaY: 100 })).toBe('ignore');
    expect(arbiter.resolve({ deltaX: 0, deltaY: Number.POSITIVE_INFINITY })).toBe('ignore');
  });
});

describe('isDevPanelTarget', () => {
  it('detects elements inside the developer panel via closest()', () => {
    const inside = { closest: (selector: string) => (selector === '[data-dev-panel]' ? {} : null) };
    const outside = { closest: () => null };
    expect(isDevPanelTarget(inside)).toBe(true);
    expect(isDevPanelTarget(outside)).toBe(false);
  });

  it('returns false for null, primitives, and targets without closest()', () => {
    expect(isDevPanelTarget(null)).toBe(false);
    expect(isDevPanelTarget(undefined)).toBe(false);
    expect(isDevPanelTarget('button')).toBe(false);
    expect(isDevPanelTarget({ tagName: 'BUTTON' })).toBe(false);
  });
});
