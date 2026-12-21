import type { DrawerController, DrawerTween } from './drawerController';
import type { HudDom } from './hudDom';
import type { HudRuntime } from './hudRuntime';

const SHEET_TWEEN: DrawerTween = {
  from: { opacity: 0, y: -6 },
  to: { opacity: 1, y: 0, duration: 0.24, ease: 'power2.out', clearProps: 'transform,opacity' },
};

const JOURNAL_TWEEN: DrawerTween = {
  from: { opacity: 0, y: -8 },
  to: { opacity: 1, y: 0, duration: 0.24, ease: 'power2.out', clearProps: 'transform,opacity' },
};

/** Registers all live HUD drawers (`settings`, `help`, `journal`, `wardrobe`). */
export function registerHudDrawers(
  drawers: DrawerController,
  dom: HudDom,
  runtime: HudRuntime,
  onWardrobeClosed: () => void,
): void {
  drawers.register('settings', {
    element: dom.settingsDrawer,
    trigger: dom.settingsBtn,
    triggerActiveClass: 'active',
    tween: SHEET_TWEEN,
    onOpen: () => runtime.syncHudTopInset(),
  });
  drawers.register('help', {
    element: dom.helpDrawer,
    trigger: dom.helpBtn,
    triggerActiveClass: 'active',
    tween: SHEET_TWEEN,
    onOpen: () => runtime.syncHudTopInset(),
  });
  drawers.register('journal', {
    element: dom.journalDrawer,
    backdrop: dom.journalBackdrop,
    trigger: dom.journalBtn,
    triggerActiveClass: 'active',
    tween: JOURNAL_TWEEN,
  });
  drawers.register('wardrobe', {
    element: dom.wardrobeDrawer,
    trigger: dom.mooringWhisper,
    tween: SHEET_TWEEN,
    onClose: onWardrobeClosed,
  });
}
