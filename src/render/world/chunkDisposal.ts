import { Container, type Filter } from 'pixi.js';
import { DisposableBag } from '@/render/disposable';
import type { ColliderHandle, StaticColliderRegistry } from '@/sim/physics/staticColliders';
import type { DriftBottleActor, PondChunk } from './worldTypes';

/** Recursively detaches and destroys all Pixi filters attached to a container subtree. */
function destroyFiltersRecursive(node: Container): void {
  const filters = node.filters;
  if (filters) {
    // Detach before destroying so the renderer never keeps a destroyed filter texture bound
    // to a shader (PixiJS v8 WebGPU BindGroup warning).
    node.filters = null;
    if (Array.isArray(filters)) {
      for (const f of filters) {
        if (typeof f?.destroy === 'function') {
          f.destroy();
        }
      }
    } else {
      const single = filters as unknown as Filter;
      if (typeof single.destroy === 'function') {
        single.destroy();
      }
    }
  }
  for (const child of node.children) {
    if (child instanceof Container) {
      destroyFiltersRecursive(child);
    }
  }
}

/**
 * Releases all Pixi display objects, filters, and static collider handles owned by a streamed chunk
 * through a `DisposableBag` so disposal completes in LIFO order even if a child destroy throws.
 */
export function unloadChunkView(
  ch: PondChunk,
  colliders: StaticColliderRegistry,
  disposeDriftBottle: (db: DriftBottleActor) => void,
): void {
  const bag = new DisposableBag();
  const handles: ColliderHandle[] = [];

  bag.add({ destroy: () => ch.depthContainer.destroy({ children: true }) });
  for (const isl of ch.islands) {
    bag.add({ destroy: () => isl.container.destroy({ children: true }) });
    if (isl.colliderHandle !== undefined) handles.push(isl.colliderHandle);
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
  if (ch.lantern.colliderHandle !== undefined) handles.push(ch.lantern.colliderHandle);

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
      if (col.colliderHandle !== undefined) handles.push(col.colliderHandle);
    }
  }

  if (ch.pier) {
    const pier = ch.pier;
    bag.add({
      destroy: () => {
        pier.mooringRope.destroy();
        pier.container.destroy({ children: true });
        pier.isletContainer?.destroy({ children: true });
        pier.cabinContainer?.destroy({ children: true });
        pier.slipGfx.destroy();
        pier.lightPool.destroy();
      },
    });
    bag.add({ destroy: () => destroyFiltersRecursive(pier.container) });
    for (const col of pier.colliders) {
      if (col.colliderHandle !== undefined) handles.push(col.colliderHandle);
    }
  }

  if (ch.driftBottle) {
    const bottle = ch.driftBottle;
    bag.add({ destroy: () => disposeDriftBottle(bottle) });
  }

  try {
    bag.disposeAll();
  } finally {
    for (const handle of handles) {
      colliders.remove(handle);
    }
  }
}
