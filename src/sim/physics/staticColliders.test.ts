import type RAPIER from '@dimforge/rapier2d-compat';
import { describe, expect, it, vi } from 'vitest';
import { NullStaticColliders, RapierStaticColliders } from './staticColliders';

describe('RapierStaticColliders', () => {
  function setup() {
    const calls: string[] = [];
    const bodies: Array<{ desc: unknown }> = [];
    const fixedDesc = {
      setTranslation: vi.fn((x: number, z: number) => {
        calls.push(`setTranslation(${x},${z})`);
        return { kind: 'fixed', x, z };
      }),
    };
    const rapier = {
      RigidBodyDesc: {
        fixed: vi.fn(() => {
          calls.push('RigidBodyDesc.fixed');
          return fixedDesc;
        }),
      },
      ColliderDesc: {
        ball: vi.fn((radius: number) => {
          calls.push(`ColliderDesc.ball(${radius})`);
          return { kind: 'ball', radius };
        }),
        roundCuboid: vi.fn((hx: number, hz: number, borderRadius: number) => {
          calls.push(`ColliderDesc.roundCuboid(${hx},${hz},${borderRadius})`);
          return { kind: 'roundCuboid', hx, hz, borderRadius };
        }),
        convexHull: vi.fn((coords: Float32Array) => {
          calls.push(`ColliderDesc.convexHull(${coords.join(',')})`);
          return coords.length >= 6 ? { kind: 'convexHull', coords } : null;
        }),
      },
    };
    const world = {
      createRigidBody: vi.fn((desc: { kind: string; x: number; z: number }) => {
        calls.push(`createRigidBody(${desc.kind}@${desc.x},${desc.z})`);
        const body = { desc };
        bodies.push(body);
        return body;
      }),
      createCollider: vi.fn(
        (desc: { kind: string; radius: number }, body: { desc: { x: number; z: number } }) => {
          calls.push(`createCollider(${desc.kind}:${desc.radius}@${body.desc.x},${body.desc.z})`);
          return { desc, body };
        },
      ),
      removeRigidBody: vi.fn((body: { desc: { x: number; z: number } }) => {
        calls.push(`removeRigidBody(${body.desc.x},${body.desc.z})`);
      }),
    };
    const registry = new RapierStaticColliders(
      rapier as unknown as typeof RAPIER,
      world as unknown as RAPIER.World,
    );
    return { registry, rapier, world, calls, bodies };
  }

  it('creates fixed bodies at (x, z) with ball colliders in exact order', () => {
    const { registry, rapier, world, calls } = setup();

    const handle = registry.addBall(12.5, -34.25, 18.75);

    expect(handle).toBe(1);
    expect(calls).toEqual([
      'ColliderDesc.ball(18.75)',
      'RigidBodyDesc.fixed',
      'setTranslation(12.5,-34.25)',
      'createRigidBody(fixed@12.5,-34.25)',
      'createCollider(ball:18.75@12.5,-34.25)',
    ]);
    expect(rapier.RigidBodyDesc.fixed).toHaveBeenCalledTimes(1);
    expect(rapier.ColliderDesc.ball).toHaveBeenCalledWith(18.75);
    expect(world.createCollider).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'ball', radius: 18.75 }),
      expect.objectContaining({ desc: expect.objectContaining({ x: 12.5, z: -34.25 }) }),
    );
  });

  it('creates clamped round-cuboid colliders', () => {
    const { registry, rapier } = setup();

    registry.addRoundCuboid(12, -34, 0.1, 7, -2);

    expect(rapier.ColliderDesc.roundCuboid).toHaveBeenCalledWith(0.5, 7, 0);
  });

  it('creates convex-hull colliders from world-point coordinates', () => {
    const { registry, rapier } = setup();

    registry.addConvexHull(
      12,
      -34,
      [
        { x: 1, z: 2 },
        { x: 3, z: 4 },
        { x: 5, z: 6 },
      ],
      18,
    );

    expect(rapier.ColliderDesc.convexHull).toHaveBeenCalledWith(
      new Float32Array([1, 2, 3, 4, 5, 6]),
    );
  });

  it('falls back to a ball for degenerate hull inputs', () => {
    const { registry, rapier } = setup();

    registry.addConvexHull(12, -34, [{ x: 1, z: 2 }], 18);

    expect(rapier.ColliderDesc.ball).toHaveBeenCalledWith(18);
  });

  it('falls back to a ball when Rapier rejects a three-point hull', () => {
    const { registry, rapier } = setup();
    rapier.ColliderDesc.convexHull.mockReturnValueOnce(null);

    registry.addConvexHull(
      12,
      -34,
      [
        { x: 0, z: 0 },
        { x: 1, z: 1 },
        { x: 2, z: 2 },
      ],
      18,
    );

    expect(rapier.ColliderDesc.convexHull).toHaveBeenCalledTimes(1);
    expect(rapier.ColliderDesc.ball).toHaveBeenCalledWith(18);
  });

  it('removes the matching Rapier body once per handle', () => {
    const { registry, world, bodies } = setup();
    const first = registry.addBall(10, 20, 5);
    const second = registry.addBall(-30, 40, 7);

    registry.remove(first);

    expect(world.removeRigidBody).toHaveBeenCalledTimes(1);
    expect(world.removeRigidBody).toHaveBeenCalledWith(bodies[0]);

    registry.remove(first);
    expect(world.removeRigidBody).toHaveBeenCalledTimes(1);

    registry.remove(second);
    expect(world.removeRigidBody).toHaveBeenCalledTimes(2);
    expect(world.removeRigidBody).toHaveBeenLastCalledWith(bodies[1]);

    registry.remove(999);
    expect(world.removeRigidBody).toHaveBeenCalledTimes(2);
  });
});

describe('NullStaticColliders', () => {
  it('returns unique handles and ignores removals without touching physics', () => {
    const registry = new NullStaticColliders();
    expect(() => {
      const a = registry.addBall(1, 2, 3);
      const b = registry.addBall(4, 5, 6);
      expect(a).not.toBe(b);
      registry.remove(a);
      registry.remove(b);
      registry.remove(999);
    }).not.toThrow();
  });
});
