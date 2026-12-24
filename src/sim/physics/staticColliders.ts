import type RAPIER from '@dimforge/rapier2d-compat';

/** Opaque identifier for a static collider owned by a `StaticColliderRegistry`. */
export type ColliderHandle = number;

/** Owns the lifecycle of non-moving physics obstacles without exposing Rapier to views. */
export interface StaticHullPoint {
  readonly x: number;
  readonly z: number;
}

export interface StaticColliderRegistry {
  addBall(x: number, z: number, radius: number): ColliderHandle;
  addRoundCuboid(
    x: number,
    z: number,
    halfX: number,
    halfZ: number,
    borderRadius: number,
  ): ColliderHandle;
  addConvexHull(
    x: number,
    z: number,
    points: readonly StaticHullPoint[],
    fallbackRadius: number,
  ): ColliderHandle;
  remove(handle: ColliderHandle): void;
}

/** Rapier-backed static collider registry used by the live game runtime. */
export class RapierStaticColliders implements StaticColliderRegistry {
  private nextHandle = 1;
  private readonly bodies = new Map<ColliderHandle, RAPIER.RigidBody>();

  constructor(
    private readonly rapier: typeof RAPIER,
    private readonly world: RAPIER.World,
  ) {}

  private attach(x: number, z: number, desc: RAPIER.ColliderDesc): ColliderHandle {
    const body = this.world.createRigidBody(this.rapier.RigidBodyDesc.fixed().setTranslation(x, z));
    this.world.createCollider(desc, body);
    const handle = this.nextHandle++;
    this.bodies.set(handle, body);
    return handle;
  }

  public addBall(x: number, z: number, radius: number): ColliderHandle {
    return this.attach(x, z, this.rapier.ColliderDesc.ball(radius));
  }

  public addRoundCuboid(
    x: number,
    z: number,
    halfX: number,
    halfZ: number,
    borderRadius: number,
  ): ColliderHandle {
    const hx = Math.max(0.5, halfX);
    const hz = Math.max(0.5, halfZ);
    const br = Math.max(0, borderRadius);
    return this.attach(x, z, this.rapier.ColliderDesc.roundCuboid(hx, hz, br));
  }

  public addConvexHull(
    x: number,
    z: number,
    points: readonly StaticHullPoint[],
    fallbackRadius: number,
  ): ColliderHandle {
    if (points.length >= 3) {
      const coords = new Float32Array(points.length * 2);
      for (let i = 0; i < points.length; i++) {
        coords[i * 2] = points[i].x;
        coords[i * 2 + 1] = points[i].z;
      }
      const hullDesc = this.rapier.ColliderDesc.convexHull(coords);
      if (hullDesc) return this.attach(x, z, hullDesc);
    }
    return this.addBall(x, z, fallbackRadius);
  }

  public remove(handle: ColliderHandle): void {
    const body = this.bodies.get(handle);
    if (!body) return;
    this.bodies.delete(handle);
    this.world.removeRigidBody(body);
  }
}

/** No-op collider registry for visual-only tests and headless rendering. */
export class NullStaticColliders implements StaticColliderRegistry {
  private nextHandle = 1;

  public addBall(_x: number, _z: number, _radius: number): ColliderHandle {
    return this.nextHandle++;
  }

  public addRoundCuboid(
    _x: number,
    _z: number,
    _halfX: number,
    _halfZ: number,
    _borderRadius: number,
  ): ColliderHandle {
    return this.nextHandle++;
  }

  public addConvexHull(
    _x: number,
    _z: number,
    _points: readonly StaticHullPoint[],
    _fallbackRadius: number,
  ): ColliderHandle {
    return this.nextHandle++;
  }

  public remove(_handle: ColliderHandle): void {}
}
