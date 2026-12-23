import type { CameraSystem } from '@/app/systems/cameraSystem';
import type { FramePipeline } from '@/app/systems/framePipeline';
import type { MissionSystem } from '@/app/systems/missionSystem';
import type {
  InputSlice,
  PersistenceSlice,
  RenderSlice,
  ServicesSlice,
  SimSlice,
  UiSlice,
} from '@/app/systems/slices';
import {
  type AtmosphereTuningOverrides,
  DEFAULT_ATMOSPHERE_TUNING,
  type DevBridge,
} from '@/core/devTypes';
import { isDevPanelTarget, isTextInputOrSliderTarget } from '@/platform/input';
import { DebugOverlayLayer } from '@/render/debug/debugOverlayLayer';
import { DevPanelView } from '@/ui/dev/devPanelView';
import { createDevBridge } from './devBridge';

interface MountDevPanelDeps {
  sim: SimSlice;
  input: InputSlice;
  render: RenderSlice;
  services: ServicesSlice;
  ui: UiSlice;
  persistence: PersistenceSlice;
  camera: CameraSystem;
  mission: MissionSystem;
  pipeline: FramePipeline;
}

interface MountedDevPanel {
  bridge: DevBridge;
  debugOverlay: DebugOverlayLayer;
  atmosphereTuning: AtmosphereTuningOverrides;
  dispose: () => void;
}

export function mountDevPanel(deps: MountDevPanelDeps): MountedDevPanel {
  const autoOpen = new URLSearchParams(window.location.search).get('dev') === '1';
  const debugOverlay = new DebugOverlayLayer();
  const atmosphereTuning: AtmosphereTuningOverrides = { ...DEFAULT_ATMOSPHERE_TUNING };
  deps.render.worldRoot.addChild(debugOverlay.container);

  let view: DevPanelView | null = null;
  const bridge = createDevBridge({
    ...deps,
    debugOverlay,
    atmosphereTuning,
    onTogglePanel: () => view?.toggle(),
  });

  view = new DevPanelView(bridge, autoOpen);

  const onKeyDown = (e: KeyboardEvent): void => {
    if (isTextInputOrSliderTarget(e.target)) return;
    if (e.code === 'Escape' && bridge.isPickTeleportMode()) {
      bridge.setPickTeleportMode(false);
      view?.refreshActiveTab();
      return;
    }
    if (e.repeat) return;
    if (deps.ui.splashActive && !autoOpen) return;
    const isBackquote = e.code === 'Backquote' && !e.ctrlKey && !e.metaKey && !e.altKey;
    const isCombo = e.code === 'KeyD' && e.ctrlKey && e.shiftKey;
    if (isBackquote || isCombo) {
      e.preventDefault();
      view?.toggle();
    }
  };
  window.addEventListener('keydown', onKeyDown);

  // "Pick on Pond": intercept the next pond click before the canvas rowing handler.
  const onPickPointerDown = (e: PointerEvent): void => {
    if (!bridge.isPickTeleportMode()) return;
    if (isDevPanelTarget(e.target)) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (deps.ui.splashActive) return;
    const world = deps.camera.screenToWorld(e.clientX, e.clientY);
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    bridge.setPickTeleportMode(false);
    bridge.teleportTo(world.x, world.z);
    view?.refreshActiveTab();
  };
  window.addEventListener('pointerdown', onPickPointerDown, { capture: true });

  return {
    bridge,
    debugOverlay,
    atmosphereTuning,
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('pointerdown', onPickPointerDown, { capture: true });
      view?.dispose();
      debugOverlay.container.removeFromParent();
      debugOverlay.destroy();
    },
  };
}
