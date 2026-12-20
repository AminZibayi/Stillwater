// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OverlayManager } from '../overlayManager';
import { DrawerController } from './drawerController';
import { PopoverController } from './popoverController';
import { VignetteController } from './vignetteController';

function makeEl(tag = 'div'): HTMLElement {
  return document.createElement(tag);
}

describe('UI controllers in happy-dom (overlays, popovers, vignette, RTL)', () => {
  beforeEach(() => {
    document.documentElement.dir = 'ltr';
    document.body.innerHTML = '';
  });

  afterEach(() => {
    document.documentElement.dir = 'ltr';
    document.documentElement.style.removeProperty('--vignette-rgb');
    document.documentElement.style.removeProperty('--vignette-alpha');
  });

  it('handles settings <-> help <-> journal <-> wardrobe sequences mutually exclusively', () => {
    const overlays = new OverlayManager();
    const drawers = new DrawerController(overlays);
    const settings = makeEl();
    const help = makeEl();
    const journal = makeEl();
    const wardrobe = makeEl();
    const journalBackdrop = makeEl();
    const settingsBtn = makeEl('button');

    drawers.register('settings', { element: settings, trigger: settingsBtn });
    drawers.register('help', { element: help });
    drawers.register('journal', { element: journal, backdrop: journalBackdrop });
    drawers.register('wardrobe', { element: wardrobe });

    drawers.toggle('settings');
    expect(settings.classList.contains('open')).toBe(true);
    expect(settingsBtn.getAttribute('aria-expanded')).toBe('true');

    drawers.toggle('help');
    expect(settings.classList.contains('open')).toBe(false);
    expect(settingsBtn.getAttribute('aria-expanded')).toBe('false');
    expect(help.classList.contains('open')).toBe(true);

    drawers.open('journal');
    expect(help.classList.contains('open')).toBe(false);
    expect(journal.classList.contains('open')).toBe(true);
    expect(journalBackdrop.classList.contains('open')).toBe(true);

    drawers.open('wardrobe');
    expect(journal.classList.contains('open')).toBe(false);
    expect(journalBackdrop.classList.contains('open')).toBe(false);
    expect(wardrobe.classList.contains('open')).toBe(true);

    drawers.dispose();
    expect(overlays.current).toBe('none');
    expect(wardrobe.classList.contains('open')).toBe(false);
  });

  it('toggles clock/weather popovers mutually exclusively and cleans up on dispose', () => {
    const clock = makeEl();
    const weather = makeEl();
    const onOpen = vi.fn();
    const onClose = vi.fn();
    const popovers = new PopoverController({ clock, weather, onOpen, onClose });

    expect(popovers.toggle('clock', false)).toBe('clock');
    expect(clock.classList.contains('open')).toBe(true);
    expect(popovers.isLocal).toBe(false);

    expect(popovers.toggle('weather', true)).toBe('weather');
    expect(clock.classList.contains('open')).toBe(false);
    expect(weather.classList.contains('open')).toBe(true);
    expect(popovers.isLocal).toBe(true);

    // Toggling the same kind + local mode closes it
    expect(popovers.toggle('weather', true)).toBeNull();
    expect(weather.classList.contains('open')).toBe(false);
    expect(onOpen).toHaveBeenCalledTimes(2);
    expect(onClose).toHaveBeenCalledTimes(2);

    popovers.dispose();
    expect(popovers.current).toBeNull();
  });

  it('dirty-checks VignetteController CSS custom property writes and supports RTL root dir', () => {
    document.documentElement.dir = 'rtl';
    expect(document.documentElement.dir).toBe('rtl');

    const spy = vi.spyOn(document.documentElement.style, 'setProperty');
    const vignette = new VignetteController();
    vignette.update([12, 24, 36], 0.4);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(document.documentElement.style.getPropertyValue('--vignette-rgb')).toBe('12, 24, 36');
    expect(document.documentElement.style.getPropertyValue('--vignette-alpha')).toBe('0.400');

    // Same values -> no redundant DOM writes
    vignette.update([12, 24, 36], 0.4);
    expect(spy).toHaveBeenCalledTimes(2);

    vignette.dispose();
    vignette.update([12, 24, 36], 0.4);
    expect(spy).toHaveBeenCalledTimes(4);
    spy.mockRestore();
  });
});
