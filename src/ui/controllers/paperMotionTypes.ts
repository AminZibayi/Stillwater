import type { TimeOfDay } from '@/content/palettes';

export type PaperMotionMode = 'crumple' | 'origami';
export type PaperMotionDirection = 'close' | 'open';

export interface PaperMotionBounds {
  centerX: number;
  centerY: number;
  width: number;
  height: number;
  targetX: number;
  targetY: number;
}

export interface PaperMotionPlayOptions {
  mode: PaperMotionMode;
  direction: PaperMotionDirection;
  frontTexture: CanvasImageSource;
  backTexture: CanvasImageSource;
  textureWidth: number;
  textureHeight: number;
  bounds: PaperMotionBounds;
  timeOfDay: TimeOfDay;
  reducedMotion?: boolean;
  seed?: number;
  onSoundCue?: (mode: PaperMotionMode, direction: PaperMotionDirection) => void;
  onComplete?: () => void;
}

export interface Vec3D {
  x: number;
  y: number;
  z: number;
}

export interface PaperTriangle {
  v0: Vec3D;
  v1: Vec3D;
  v2: Vec3D;
  u0: number;
  v0t: number;
  u1: number;
  v1t: number;
  u2: number;
  v2t: number;
  /** Optional edge stroke opacity (0 suppresses internal quad diagonals). */
  creaseAlpha: number;
  /** True when the face belongs to the interior pocket / sail ember region. */
  lanternGlow?: number;
}

export const PAPER_MOTION_DURATIONS_MS: Readonly<
  Record<PaperMotionMode, Readonly<Record<PaperMotionDirection, number>>>
> = {
  crumple: { close: 1150, open: 880 },
  origami: { close: 2150, open: 1550 },
};
