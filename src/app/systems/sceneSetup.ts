import { HORIZON_CREST } from '@/render/shaders/horizonCurve';
import type { SkyCanopyFilter } from '@/render/shaders/skyShader';
import type { WaterSurfaceFilter } from '@/render/shaders/waterShader';
import type { PondVfx } from '@/render/vfx/pondVfx';
import type { PondAtmosphere } from '@/render/world/atmosphere';
import type { WorldView } from '@/render/world/worldView';
import { type Application, Container, Sprite, Texture } from 'pixi.js';

interface SceneSetup {
  worldRoot: Container;
  waterBackdrop: Sprite;
  skyBackdrop: Sprite;
  skyHeightPx: number;
}

/** Builds the explicit four-tier layered scene graph, filters, and screen-space overlays. */
export function setupScene(
  app: Application,
  world: WorldView,
  vfx: PondVfx,
  atmosphere: PondAtmosphere,
  waterFilter: WaterSurfaceFilter,
  skyFilter: SkyCanopyFilter,
  boatContainer: Container,
): SceneSetup {
  // Background GPU water shader pass (behind worldRoot so crisp ink strokes stay untouched)
  const waterBackdrop = new Sprite(Texture.WHITE);
  waterBackdrop.interactiveChildren = false;
  waterBackdrop.filterArea = app.screen;
  waterBackdrop.filters = [waterFilter];
  app.stage.addChild(waterBackdrop);

  // Explicit 4-tier scene-graph layer contract + screen-space atmosphere & rain overlays
  const worldRoot = new Container({ isRenderGroup: true });
  worldRoot.interactiveChildren = false;
  app.stage.addChild(worldRoot);
  // 1. Water layer (cached organic depth clouds + parallax wave strokes)
  worldRoot.addChild(vfx.shimmerLayer);
  worldRoot.addChild(world.waterLayer);
  // 2. Subsurface layer (underwater pond fish & golden koi — cleanly beneath lotus pads & boats)
  worldRoot.addChild(world.subsurfaceLayer);
  // 3. Wake/ripples remain below floating pads and lotus altars, but above subsurface fish.
  worldRoot.addChild(vfx.underLayer);
  // 4. Water-surface layer (drifting leaves, pier slips, lotus altars, flat lily pads & lotuses)
  worldRoot.addChild(world.surfaceLayer);
  // 4. Terrain layer (opaque island banks/moss & boathouse islet — always above fish/pads, below shrines)
  worldRoot.addChild(world.terrainLayer);
  // 5. Entity layer (Z-sorted standing actors: shrines, piers, cabins, reeds, solid props, bottles, breaching fish, boat)
  worldRoot.addChild(world.entityLayer);
  world.entityLayer.addChild(boatContainer);
  // 6. Air & additive light layer (lantern pools, droplets, fireflies, overhead canopies/lintels, dragonflies, birds)
  worldRoot.addChild(world.lightLayer);
  worldRoot.addChild(vfx.overLayer);
  worldRoot.addChild(world.airLayer);

  // Screen-space theme mist ribbons, GPU sky canopy band & hand-inked horizon line silhouette
  atmosphere.bgLayer.interactiveChildren = false;
  app.stage.addChild(atmosphere.bgLayer);
  // GPU painterly sky canopy band (legacy 22px horizon height + crest headroom) drawn above
  // the world and clipped to the curved shoreline; a single inked horizon line sits on that edge
  const skyBackdrop = new Sprite(Texture.WHITE);
  skyBackdrop.interactiveChildren = false;
  skyBackdrop.filters = [skyFilter];
  app.stage.addChild(skyBackdrop);
  app.stage.addChild(world.horizonLayer);
  app.stage.addChild(atmosphere.airLayer);
  app.stage.addChild(vfx.screenRainLayer);
  app.stage.addChild(vfx.screenMoteLayer);

  return {
    worldRoot,
    waterBackdrop,
    skyBackdrop,
    skyHeightPx: HORIZON_CREST.spriteHeightPx,
  };
}
