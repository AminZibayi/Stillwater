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
      'RigidBodyDesc.fixed',
      'setTranslation(12.5,-34.25)',
      'createRigidBody(fixed@12.5,-34.25)',
      'ColliderDesc.ball(18.75)',
      'createCollider(ball:18.75@12.5,-34.25)',
    ]);
    expect(rapier.RigidBodyDesc.fixed).toHaveBeenCalledTimes(1);
    expect(rapier.ColliderDesc.ball).toHaveBeenCalledWith(18.75);
    expect(world.createCollider).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'ball', radius: 18.75 }),
      expect.objectContaining({ desc: expect.objectContaining({ x: 12.5, z: -34.25 }) }),
    );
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
