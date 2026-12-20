import type RAPIER from '@dimforge/rapier2d-compat';
import { Container, type Filter } from 'pixi.js';
import { DisposableBag } from '../disposable';
import type { DriftBottleActor, PondChunk } from './worldTypes';

/** Recursively destroys all Pixi filters attached to a container subtree and clears `filters`. */
export function destroyFiltersRecursive(node: Container): void {
  const filters = node.filters;
  if (Array.isArray(filters)) {
    for (const f of filters) {
      if (typeof f?.destroy === 'function') {
        f.destroy();
      }
    }
    node.filters = null;
  } else if (filters) {
    const single = filters as unknown as Filter;
    if (typeof single.destroy === 'function') {
      single.destroy();
    }
    node.filters = null;
  }
  for (const child of node.children) {
    if (child instanceof Container) {
      destroyFiltersRecursive(child);
    }
  }
}

/**
 * Releases all Pixi display objects, filters, and Rapier bodies owned by a streamed chunk
 * through a `DisposableBag` so disposal completes in LIFO order even if a child destroy throws.
 */
export function unloadChunkView(
  ch: PondChunk,
  physicsWorld: RAPIER.World | null,
  disposeDriftBottle: (db: DriftBottleActor) => void,
): void {
  const bag = new DisposableBag();
  const bodies: RAPIER.RigidBody[] = [];

  bag.add({ destroy: () => ch.depthContainer.destroy({ children: true }) });
  for (const isl of ch.islands) {
    bag.add({ destroy: () => isl.container.destroy({ children: true }) });
    if (isl.body) bodies.push(isl.body);
  }
  for (const pad of ch.pads) {
    bag.add({ destroy: () => pad.container.destroy({ children: true }) });
  }
  for (const reed of ch.reeds) {
    bag.add({ destroy: () => reed.container.destroy({ children: true }) });
  }
  for (const f of ch.fish) {
    bag.add({ destroy: () => f.container.destroy({ children: true }) });
  }
  bag.add({
    destroy: () => {
      ch.lantern.container.destroy({ children: true });
      ch.lantern.lightPool.destroy();
    },
  });
  bag.add({ destroy: () => destroyFiltersRecursive(ch.lantern.container) });
  if (ch.lantern.body) bodies.push(ch.lantern.body);

  if (ch.signatureProp) {
    const prop = ch.signatureProp;
    bag.add({
      destroy: () => {
        prop.container.destroy({ children: true });
        prop.surfaceGfx?.destroy();
        prop.airContainer?.destroy({ children: true });
        if (prop.extraContainers) {
          for (const extra of prop.extraContainers) {
            extra.container.destroy({ children: true });
          }
        }
        prop.lightPool?.destroy();
      },
    });
    bag.add({ destroy: () => destroyFiltersRecursive(prop.container) });
    for (const col of prop.colliders) {
      if (col.body) bodies.push(col.body);
    }
  }

  if (ch.pier) {
    const pier = ch.pier;
    bag.add({
      destroy: () => {
        pier.container.destroy({ children: true });
        pier.isletContainer?.destroy({ children: true });
        pier.cabinContainer?.destroy({ children: true });
        pier.slipGfx.destroy();
        pier.lightPool.destroy();
      },
    });
    bag.add({ destroy: () => destroyFiltersRecursive(pier.container) });
    for (const col of pier.colliders) {
      if (col.body) bodies.push(col.body);
    }
  }

  if (ch.driftBottle) {
    const bottle = ch.driftBottle;
    bag.add({ destroy: () => disposeDriftBottle(bottle) });
  }

  try {
    bag.disposeAll();
  } finally {
    if (physicsWorld) {
      for (const body of bodies) {
        physicsWorld.removeRigidBody(body);
      }
    }
  }
}
