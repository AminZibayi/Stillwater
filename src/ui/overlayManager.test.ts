import { describe, expect, it, vi } from 'vitest';
import { OverlayManager } from './overlayManager';

describe('src/ui/OverlayManager', () => {
  it('transitions cleanly between overlays and notifies subscribers once per change', () => {
    const om = new OverlayManager();
    const fn = vi.fn();
    om.onChange(fn);

    expect(om.isOpen()).toBe(false);
    om.open('journal');
    om.open('journal'); // idempotent
    expect(om.current).toBe('journal');
    expect(om.isOpen()).toBe(true);

    om.close('wardrobe'); // non-matching close ignored
    expect(om.current).toBe('journal');

    om.open('bottle_letter');
    om.close();
    expect(om.isOpen()).toBe(false);
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('keeps bottle_letter open when drawers or popovers open and close alongside it', () => {
    const om = new OverlayManager();

    om.open('bottle_letter');
    om.open('journal');
    expect(om.has('bottle_letter')).toBe(true);
    expect(om.has('journal')).toBe(true);
    om.close('journal');
    expect(om.isOpen()).toBe(true);
    expect(om.current).toBe('bottle_letter');

    om.open('clock_popover');
    om.close('bottle_letter');
    expect(om.isOpen()).toBe(true);
    expect(om.current).toBe('clock_popover');

    om.open('bottle_letter');
    om.closeMany(['settings', 'help', 'wardrobe', 'journal', 'clock_popover', 'weather_popover']);
    expect(om.isOpen()).toBe(true);
    expect(om.current).toBe('bottle_letter');

    om.close('bottle_letter');
    expect(om.isOpen()).toBe(false);
    expect(om.current).toBe('none');
  });
});
