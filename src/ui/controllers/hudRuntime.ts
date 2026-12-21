import type { HudCallbacks, HudState } from '@/ui/hudTypes';
import type { OverlayManager } from '@/ui/overlayManager';
import type { DrawerController } from './drawerController';
import type { HudDom } from './hudDom';

/** Shared runtime passed to extracted HUD controllers. */
export interface HudRuntime {
  dom: HudDom;
  state: HudState;
  cb: HudCallbacks;
  overlays: OverlayManager;
  drawers: DrawerController;
  syncHudTopInset: () => void;
  closeDrawers: () => void;
  scheduleUnlockRitualPump: () => void;
}
