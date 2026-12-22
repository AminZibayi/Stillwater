import { worldToIso } from '@/core/iso';
import { drawWishLanternGeometry } from '@/render/world/wishLanternArt';
import type { WorldSim } from '@/sim/world/worldSim';
import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import type { WorldPassContext } from './passContext';

export interface WishLanternView {
  id: number;
  container: Container;
  gfx: Graphics;
  lightPool: Sprite;
}

/** Display layers + glow texture the wish lantern view lifecycle attaches to. */
export interface WishLanternViewDeps {
  entityLayer: Container;
  lightLayer: Container;
  glowPoolTex: Texture;
}

export function ensureWishLanternView(
  views: Map<number, WishLanternView>,
  id: number,
  deps: WishLanternViewDeps,
): WishLanternView {
  const existing = views.get(id);
  if (existing) return existing;

  const container = new Container();
  const gfx = new Graphics();
  container.addChild(gfx);
  deps.entityLayer.addChild(container);

  const lightPool = new Sprite(deps.glowPoolTex);
  lightPool.anchor.set(0.5);
  lightPool.blendMode = 'add';
  lightPool.scale.set(1.15, 0.75);
  lightPool.alpha = 0.44;
  deps.lightLayer.addChild(lightPool);

  const view: WishLanternView = { id, container, gfx, lightPool };
  views.set(id, view);
  return view;
}

export function disposeWishLanternView(views: Map<number, WishLanternView>, id: number): void {
  const view = views.get(id);
  if (!view) return;
  view.container.destroy({ children: true });
  view.lightPool.destroy();
  views.delete(id);
}

/** Drops views whose lanterns were reclaimed/sim-removed and ensures views for new lanterns. */
export function syncWishLanternViews(
  views: Map<number, WishLanternView>,
  sim: WorldSim,
  deps: WishLanternViewDeps,
): void {
  const liveIds = new Set<number>();
  for (const wl of sim.wishLanterns.lanterns) liveIds.add(wl.id);
  for (const id of [...views.keys()]) {
    if (!liveIds.has(id)) disposeWishLanternView(views, id);
  }
  for (const wl of sim.wishLanterns.lanterns) ensureWishLanternView(views, wl.id, deps);
}

/** Floating Paper Wish Lanterns — simulated by WorldSim, rendered as pure views. */
export function renderWishLanternViews(
  ctx: WorldPassContext,
  views: Map<number, WishLanternView>,
): void {
  const { nowSec, isDaylight, timeOfDay, hex, sim } = ctx;
  for (const wl of sim.wishLanterns.lanterns) {
    const view = views.get(wl.id);
    if (!view) continue;

    const iso = worldToIso(wl.x, wl.z);
    const bob = Math.sin(nowSec * 2.2 + wl.phase) * 1.5;
    view.container.position.set(iso.x, iso.y + bob);
    view.container.zIndex = Math.round(wl.z);
    view.lightPool.position.set(iso.x, iso.y - 5);
    if (isDaylight) {
      view.lightPool.scale.set(1.48, 0.96);
      view.lightPool.tint = timeOfDay === 'jade' ? 0xfff0b8 : 0xffe6a4;
      view.lightPool.alpha = 0.38 + Math.sin(nowSec * 2.6 + wl.phase) * 0.05;
    } else {
      view.lightPool.scale.set(1.15, 0.75);
      view.lightPool.tint = hex.lanHex;
      view.lightPool.alpha = 0.34 + Math.sin(nowSec * 2.6 + wl.phase) * 0.04;
    }

    const g = view.gfx;
    g.clear();
    drawWishLanternGeometry(g, {
      mode: 'water',
      nowSec,
      phase: wl.phase,
      lanHex: hex.lanHex,
      lanRefHex: hex.lanRefHex,
      rippleHex: hex.rippleHex,
      isDaylightSunBreak: isDaylight,
    });
  }
}
