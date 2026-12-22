import type RAPIER from '@dimforge/rapier2d-compat';

/** Opaque identifier for a static collider owned by a `StaticColliderRegistry`. */
export type ColliderHandle = number;

/** Owns the lifecycle of non-moving physics obstacles without exposing Rapier to views. */
export interface StaticColliderRegistry {
  addBall(x: number, z: number, radius: number): ColliderHandle;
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

  public addBall(x: number, z: number, radius: number): ColliderHandle {
    const body = this.world.createRigidBody(this.rapier.RigidBodyDesc.fixed().setTranslation(x, z));
    this.world.createCollider(this.rapier.ColliderDesc.ball(radius), body);
    const handle = this.nextHandle++;
    this.bodies.set(handle, body);
    return handle;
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

  public remove(_handle: ColliderHandle): void {}
}
