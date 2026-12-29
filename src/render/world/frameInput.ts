import type { PondPalette } from '@/content/palettes';
import type { WakeSample } from '@/render/vfx/wake';
import type { WorldFrameOptions } from './worldTypes';

/**
 * Grouped per-frame inputs for `WorldView.updateAndRender`, replacing the former
 * 21 positional arguments. `cb` stays a separate parameter because cosmetic world
 * callbacks are render-time only; gameplay state changes travel through `WorldSim.events`.
 */
export interface WorldFrameInput {
  time: {
    dt: number;
    nowSec: number;
  };
  boat: {
    x: number;
    z: number;
    vx: number;
    vz: number;
    facing: number;
    bowIsoX?: number;
    bowIsoY?: number;
  };
  camera: {
    x: number;
    z: number;
    width: number;
    height: number;
    zoom: number;
  };
  environment: {
    hoverWorld: { x: number; z: number } | null;
    wake: WakeSample[];
    palette: PondPalette;
    lanternGlowMul: number;
    fishVisibilityMul: number;
    fishBreachFreqMul: number;
    motorActive: boolean;
  };
  options?: WorldFrameOptions;
}
