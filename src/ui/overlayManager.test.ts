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
});
