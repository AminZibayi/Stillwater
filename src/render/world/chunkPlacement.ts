import { ISO_SQUASH } from '@/core/iso';
import type {
  ColliderHandle,
  StaticColliderRegistry,
  StaticHullPoint,
} from '@/sim/physics/staticColliders';

export const OUTPOST_PIER_DECK_HULL: readonly StaticHullPoint[] = [
  { x: -29, z: -5 / ISO_SQUASH },
  { x: 25, z: -10 / ISO_SQUASH },
  { x: 31, z: 7 / ISO_SQUASH },
  { x: -23, z: 12 / ISO_SQUASH },
];

export function isoPtsToWorldHull(
  pts: readonly { x: number; y: number }[],
  insetScale = 0.96,
): StaticHullPoint[] {
  return pts.map((p) => ({ x: p.x * insetScale, z: (p.y / ISO_SQUASH) * insetScale }));
}

export function addEllipticalCollider(
  colliders: StaticColliderRegistry,
  x: number,
  z: number,
  rx: number,
  rz: number,
): ColliderHandle {
  const border = Math.min(rx, rz) * 0.85;
  return colliders.addRoundCuboid(
    x,
    z,
    Math.max(0.5, rx - border),
    Math.max(0.5, rz - border),
    border,
  );
}

export function buildHexHull(radius: number): StaticHullPoint[] {
  const pts: StaticHullPoint[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    pts.push({ x: Math.cos(a) * radius, z: Math.sin(a) * radius });
  }
  return pts;
}
