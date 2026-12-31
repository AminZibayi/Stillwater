import type { Container, Graphics } from 'pixi.js';
import type { BoatSkin } from '@/content/cosmetics';
import type { CraftType } from '@/platform/persistence';
import type { BoatSimulation } from '@/sim/physics/rowingSim';

export const INK = 0x10161b;
export const CREAM = 0xeeece2;
export const CREAM_FAR = 0xd9d6ca;

export interface PickupPoseState {
  active: boolean;
  side: 'port' | 'starboard';
  progress: number;
}

export type GunwaleFrogState = 'hidden' | 'leaping_in' | 'perched' | 'leaping_out';

export type LaunchBoatState = BoatSimulation & {
  motorThrottle?: number;
  rudderAngle?: number;
};

/** Shared graphics handles and mutable animation state passed to the boat render sub-modules. */
export interface BoatRenderScene {
  gUnder: Graphics;
  torsoGroup: Container;
  torsoGfx: Graphics;
  headGroup: Container;
  headGfx: Graphics;
  gOver: Graphics;
  bowOverlay: Container;
  frogGroup: Container;
  frogFallbackGfx: Graphics;
  bowDragonflyGfx: Graphics;
  scarfWave: number;
  clothLag: number;
  clothVel: number;
  /** Rig 2 3-node spring-damped secondary chain (root -> mid -> tip). */
  clothNodes: [number, number, number];
  clothNodeVels: [number, number, number];
  prevLean: number;
  propAngle: number;
  pickupPose: PickupPoseState;
  bowDragonflyActive: boolean;
  gunwaleFrogState: GunwaleFrogState;
  gunwaleFrogT: number;
  /** Smooth 0..1 resting blend while moored at a pier (stows paddle, relaxes posture). */
  mooredBlend: number;
  getActiveCraft: () => CraftType;
  getActiveBoatSkin: () => BoatSkin;
}
