import type { BiomeDefinition, BiomeId } from '@/content/biomes';
import {
  CHUNK_SIZE,
  ISO_SQUASH,
  type PondPalette,
  type WeatherMode,
  rgbToHex,
  worldToIso,
} from '@/content/palettes';
import { GraphicsContextRegistry } from '@/render/graphicsContextRegistry';
import { createRadialGlowTexture } from '@/render/textures';
import { wakeSampleStride } from '@/render/vfx/wake';
import {
  type DriftBottlePlacement,
  type NearbySanctuaryInfo,
  type NearbySignaturePropInfo,
  getDriftBottleSpawnPlan,
} from '@/sim/missions/missionController';
import type { IslandObstacle } from '@/sim/physics/rowingSim';
import { NullStaticColliders, type StaticColliderRegistry } from '@/sim/physics/staticColliders';
import { type ChunkStreamView, resolveChunkTopology } from '@/sim/world/chunkTopology';
import type {
  SimChunkGameplay,
  SimMooringPierInfo,
  SimPadLeapState,
} from '@/sim/world/simChunkGameplay';
import { WorldSim } from '@/sim/world/worldSim';
import alea from 'alea';
import { Container, Graphics, Texture } from 'pixi.js';
import { createNoise2D } from 'simplex-noise';
import { unloadChunkView } from './chunkDisposal';
import { ChunkView } from './chunkView';
import * as driftBottles from './driftBottleView';
import type { WorldFrameInput } from './frameInput';
import { renderHorizonLineView } from './horizonView';
import { renderBiomeMoment } from './passes/biomeMomentPass';
import {
  type AmbientBird,
  createAmbientBirds,
  triggerStillnessDragonfly as guideStillnessDragonflyToBow,
  updateDragonfliesAndBirds,
} from './passes/dragonflyPass';
import { renderFish } from './passes/fishPass';
import { renderGoldenKoiPass, spawnGoldenKoiVisitor } from './passes/goldenKoiPass';
import { renderIslands } from './passes/islandPass';
import { renderStoneLantern } from './passes/lanternPass';
import { renderDriftingLeaves } from './passes/leafPass';
import { renderLilyPadsAndFrogs } from './passes/lilyPadAndFrogPass';
import { renderDormantMistVeil } from './passes/mistPass';
import {
  type WorldPassContext,
  buildWorldPassContext,
  computeChunkFloraState,
} from './passes/passContext';
import { renderReeds } from './passes/reedPass';
import {
  type WishLanternView,
  type WishLanternViewDeps,
  disposeWishLanternView,
  ensureWishLanternView,
  renderWishLanternViews,
  syncWishLanternViews,
} from './passes/wishLanternViewPass';
import { renderMooringPierView } from './pierView';
import { updateAndRenderSignaturePropView } from './signaturePropView';
import type {
  BiomeSignatureProp,
  DriftBottleActor,
  FireflyAnchor,
  GoldenKoiVisitor,
  HeronPuzzleState,
  LotusBudBloomInfo,
  NearbySignaturePropHit,
  PondChunk,
  WorldCallbacks,
} from './worldTypes';
import * as worldViewQueries from './worldViewQueries';

export class WorldView {
  public readonly horizonLayer = new Container();
  public readonly graphicsContextRegistry = new GraphicsContextRegistry();
  public readonly waterLayer = new Container();
  public readonly subsurfaceLayer = new Container();
  public readonly surfaceLayer = new Container();
  public readonly padLayer = new Container();
  public readonly terrainLayer = new Container();
  public readonly entityLayer = new Container();
  public readonly airLayer = new Container();
  public readonly lightLayer = new Container();

  public readonly sim: WorldSim;
  public readonly chunks = new Map<string, PondChunk>();
  public readonly wishLanternViews = new Map<number, WishLanternView>();
  public readonly goldenKoi: GoldenKoiVisitor[] = [];
  private readonly ambientBirds: AmbientBird[] = createAmbientBirds();
  private activeIslandsCache: IslandObstacle[] = [];
  private islandsDirty = true;

  private readonly noise2D = createNoise2D(alea('stillwater-pond-v8'));
  private readonly horizonGfx = new Graphics();
  private readonly depthGroup = new Container();
  private readonly waveStrokesGfx = new Graphics();
  private readonly subsurfaceGfx = new Graphics();
  private readonly surfaceGfx = new Graphics();
  private readonly dragonflyGfx = new Graphics();
  private readonly glowPoolTex: Texture;
  private readonly wishViewDeps: WishLanternViewDeps;
  private readonly bottlePlanByChunk = new Map<string, DriftBottlePlacement>();
  private readonly chunkView: ChunkView;

  public get discovered(): Set<string> {
    return this.sim.discovered;
  }

  public get litSanctuaries(): Set<string> {
    return this.sim.litSanctuaries;
  }

  public get boathouseRestored(): boolean {
    return this.sim.boathouseRestored;
  }

  public set boathouseRestored(restored: boolean) {
    this.sim.setBoathouseRestored(restored);
  }

  constructor(sim: WorldSim = new WorldSim()) {
    this.sim = sim;
    this.horizonLayer.addChild(this.horizonGfx);
    this.waterLayer.addChild(this.depthGroup);
    this.waterLayer.addChild(this.waveStrokesGfx);
    this.subsurfaceLayer.addChild(this.subsurfaceGfx);
    this.surfaceLayer.sortableChildren = true;
    this.surfaceGfx.zIndex = 0;
    this.surfaceLayer.addChild(this.surfaceGfx);
    this.padLayer.sortableChildren = true;
    this.padLayer.zIndex = 1;
    this.surfaceLayer.addChild(this.padLayer);
    this.terrainLayer.sortableChildren = true;
    this.entityLayer.sortableChildren = true;
    this.airLayer.addChild(this.dragonflyGfx);
    for (const bird of this.ambientBirds) {
      bird.container.addChild(bird.gfx);
      this.airLayer.addChild(bird.container);
    }

    // True continuous exponential-falloff radial gradient texture (zero banding!)
    this.glowPoolTex =
      typeof document === 'undefined' ? Texture.EMPTY : createRadialGlowTexture(160);

    this.wishViewDeps = {
      entityLayer: this.entityLayer,
      lightLayer: this.lightLayer,
      glowPoolTex: this.glowPoolTex,
    };

    for (const plan of getDriftBottleSpawnPlan()) {
      this.bottlePlanByChunk.set(`${plan.pickupCx},${plan.pickupCz}`, plan);
    }

    this.chunkView = new ChunkView({
      depthGroup: this.depthGroup,
      terrainLayer: this.terrainLayer,
      entityLayer: this.entityLayer,
      surfaceLayer: this.surfaceLayer,
      padLayer: this.padLayer,
      airLayer: this.airLayer,
      lightLayer: this.lightLayer,
      glowPoolTex: this.glowPoolTex,
      noise2D: this.noise2D,
      sim: this.sim,
      bottlePlanByChunk: this.bottlePlanByChunk,
      graphicsContextRegistry: this.graphicsContextRegistry,
    });
  }

  public setCollectedBottles(ids: readonly string[]): void {
    this.sim.setCollectedBottles(ids);
    for (const ch of this.chunks.values()) {
      if (ch.driftBottle && this.sim.collectedBottles.has(ch.driftBottle.id)) {
        this.disposeDriftBottleActor(ch.driftBottle);
        ch.driftBottle = undefined;
      }
    }
  }

  /** Finds the nearest visible, floating drift bottle within `hitRadius` world units. */
  public findDriftBottleAt(
    worldX: number,
    worldZ: number,
    hitRadius: number,
  ): { id: string; x: number; z: number } | null {
    return driftBottles.findDriftBottleAt(this.chunks, worldX, worldZ, hitRadius);
  }

  /** Marks one bottle id as hovered (or clears hover with null) across wrapped chunk copies. */
  public setHoveredBottle(bottleId: string | null): void {
    driftBottles.setHoveredBottle(this.chunks, bottleId);
  }

  /** Returns the current drifted position of a bottle nearest to `(nearX, nearZ)` for live approach tracking. */
  public getDriftBottlePositionNear(
    bottleId: string,
    nearX: number,
    nearZ: number,
  ): { x: number; z: number } | null {
    return driftBottles.getDriftBottlePositionNear(this.chunks, bottleId, nearX, nearZ);
  }

  /** Finalizes collection of a drift bottle id in any chunk, queuing a `bottleCollected` event. */
  public collectDriftBottleById(bottleId: string): boolean {
    return driftBottles.collectDriftBottleById(this.chunks, this.sim, bottleId, (db) =>
      this.disposeDriftBottleActor(db),
    );
  }

  /** Starts the shared 0.85s visual pickup lift and returns the bottle's current world anchor. */
  public beginDriftBottlePickupById(
    bottleId: string,
    boatX: number,
    boatZ: number,
    boatFacing: number,
  ): { x: number; z: number } | null {
    return driftBottles.beginDriftBottlePickupById(this.chunks, bottleId, boatX, boatZ, boatFacing);
  }

  public getActiveIslands(): IslandObstacle[] {
    if (!this.islandsDirty) return this.activeIslandsCache;
    this.activeIslandsCache = worldViewQueries.computeActiveIslands(this.chunks);
    this.islandsDirty = false;
    return this.activeIslandsCache;
  }

  public getBiomeAtBoat(boatX: number, boatZ: number): BiomeDefinition {
    return this.sim.getBiomeAtBoat(boatX, boatZ);
  }

  public hydrateSavedState(
    litSanctuaries: readonly string[],
    discoveredChunks: readonly string[],
    boathouseRestored = false,
  ): void {
    this.sim.hydrateSavedState(litSanctuaries, discoveredChunks, boathouseRestored);
    this.syncPersistedLanternAndPierState();
  }

  private syncPersistedLanternAndPierState(): void {
    for (const ch of this.chunks.values()) {
      ch.lantern.lit = this.sim.litSanctuaries.has(ch.lantern.id);
      if (ch.pier?.kind === 'boathouse') {
        ch.pier.restored = this.sim.boathouseRestored;
      }
    }
  }

  public setBoathouseRestored(restored: boolean): void {
    this.sim.setBoathouseRestored(restored);
    for (const ch of this.chunks.values()) {
      if (ch.pier?.kind === 'boathouse') {
        ch.pier.restored = restored;
      }
    }
  }

  public shiftForWrap(shiftX: number, shiftZ: number): void {
    this.sim.wishLanterns.shiftOrigin(shiftX, shiftZ);
    for (const koi of this.goldenKoi) {
      koi.x += shiftX;
      koi.z += shiftZ;
    }
    for (const bird of this.ambientBirds) {
      bird.x += shiftX;
      bird.z += shiftZ;
    }
  }

  /** Spawns a serene golden koi gliding alongside the skiff for stillness/rain encounters. */
  public spawnGoldenKoi(boatX: number, boatZ: number): void {
    spawnGoldenKoiVisitor(
      this.goldenKoi,
      this.sim,
      this.glowPoolTex,
      this.subsurfaceLayer,
      boatX,
      boatZ,
    );
  }

  /** Guides the nearest free dragonfly to perch smoothly on the boat's bow during stillness. */
  public triggerStillnessDragonfly(boatX: number, boatZ: number, boatFacing: number): boolean {
    return guideStillnessDragonflyToBow(this.chunks, boatX, boatZ, boatFacing);
  }

  public getNearestUnlitLantern(wx: number, wz: number): { x: number; z: number } | null {
    return worldViewQueries.getNearestUnlitLantern(this.chunks, wx, wz);
  }

  public getNearbySignatureProp(
    wx: number,
    wz: number,
    maxDist = 175,
  ): NearbySignaturePropHit | null {
    return worldViewQueries.getNearbySignatureProp(this.chunks, wx, wz, maxDist);
  }

  public getNearbySignatureProps(wx: number, wz: number, maxDist = 260): NearbySignaturePropInfo[] {
    return worldViewQueries.getNearbySignatureProps(this.chunks, wx, wz, maxDist);
  }

  public getNearestSanctuaryInfo(
    wx: number,
    wz: number,
    maxDist = 480,
  ): NearbySanctuaryInfo | null {
    return worldViewQueries.getNearestSanctuaryInfo(this.chunks, wx, wz, maxDist);
  }

  /** Ratio (0..1) of lit Shrines in the given Water relative to its awakening threshold. */
  public getWaterAwakeningRatio(biomeId: BiomeId): number {
    return this.sim.getWaterAwakeningRatio(biomeId);
  }

  /** Finds the nearest unawakened Water's centroid using toroidal distance. */
  public getNearestDarkenedWaterCenter(
    fromX: number,
    fromZ: number,
    awakenedWaters: readonly BiomeId[],
  ): { x: number; z: number; biomeId: BiomeId } | null {
    return this.sim.getNearestDarkenedWaterCenter(fromX, fromZ, awakenedWaters);
  }

  public isNearLanternRefillPoint(boatX: number, boatZ: number): boolean {
    return worldViewQueries.isNearLanternRefillPoint(this.chunks, boatX, boatZ);
  }

  public getNearbyWorldInstrument(
    boatX: number,
    boatZ: number,
  ): { kind: 'sundial' | 'weather_vane'; x: number; z: number; biomeId: BiomeId } | null {
    return this.sim.getNearbyWorldInstrument(boatX, boatZ);
  }

  /**
   * Returns up to 48 nearby world-space anchors (lit Shrines, reed beds, willow canopies,
   * and island banks) within 900u of the boat so world-space fireflies drift around living landmarks.
   */
  public getFireflyAnchors(boatX: number, boatZ: number): FireflyAnchor[] {
    return worldViewQueries.getFireflyAnchors(this.chunks, boatX, boatZ);
  }

  /** Exposes current canonical Heron boardwalk puzzle state for mission checks. */
  public getHeronPuzzleState(): HeronPuzzleState {
    return this.sim.getHeronPuzzleState();
  }

  /** Deterministic world position for the glowing target lily cluster ~210u from a sun_cairn. */
  public getSunCairnClusterPos(cx: number, cz: number): { x: number; z: number } {
    return this.sim.getSunCairnClusterPos(cx, cz);
  }

  public setLotusTriangleLit(lit: readonly [boolean, boolean, boolean]): void {
    this.sim.setLotusTriangleLit(lit);
  }

  public hydrateBloomedLotuses(ids: readonly string[]): void {
    this.sim.hydrateBloomedLotuses(ids);
    for (const ch of this.chunks.values()) {
      const prop = ch.signatureProp;
      if (prop && prop.type === 'giant_lotus_altar' && this.sim.bloomedLotusIds.has(ch.canonKey)) {
        prop.lotusAwakenedCount = 5;
      }
    }
  }

  public setFinalePlinthsLit(lit: readonly [boolean, boolean, boolean]): void {
    this.sim.setFinalePlinthsLit(lit);
  }

  /** Gates spawning of Finale Bottle #10 (`bottle_02_bells`) beside the restored Boathouse slip. */
  public setFinaleBottleUnlocked(unlocked: boolean): void {
    worldViewQueries.applyFinaleBottleUnlock(this.chunks, this.sim, unlocked, {
      disposeDriftBottle: (db) => this.disposeDriftBottleActor(db),
      createFinaleBottle: (ch, ox, oz) =>
        this.chunkView.createDriftBottleActor(
          'bottle_02_bells',
          ox - 110,
          oz - 120,
          1.15,
          ch.biome.id,
        ),
    });
  }

  /** Awakens one concentric lotus bud near (wx, wz) inside Lotus Basin; returns bloom info. */
  public awakenLotusBudNear(wx: number, wz: number, radius = 165): LotusBudBloomInfo | null {
    return worldViewQueries.awakenLotusBudNear(this.chunks, this.sim, wx, wz, radius);
  }

  public getNearestMooringPier(boatX: number, boatZ: number): SimMooringPierInfo | null {
    return this.sim.getNearestMooringPier(boatX, boatZ);
  }

  public spawnWishLantern(wx: number, wz: number): void {
    const { id, evictedId } = this.sim.wishLanterns.spawn(wx, wz, () => this.sim.rng.next());
    if (evictedId !== null) disposeWishLanternView(this.wishLanternViews, evictedId);
    ensureWishLanternView(this.wishLanternViews, id, this.wishViewDeps);
  }

  /**
   * Legacy hand-inked curved horizon line: a single cream shoreline stroke plus
   * wind-swayed grass tufts, drawn screen-space on top of the GPU sky band. No bank fill
   * and no secondary ripple strokes, so sky and pond read as one clean separation.
   */
  public renderHorizonLine(
    nowSec: number,
    camX: number,
    viewW: number,
    palette: PondPalette,
    weather: WeatherMode = 'still',
  ): void {
    renderHorizonLineView(this.horizonGfx, nowSec, camX, viewW, palette, weather);
  }

  public ensureChunks(
    boatX: number,
    boatZ: number,
    colliders: StaticColliderRegistry,
    onDiscoverArea: (biomeId: BiomeId) => void,
    streamView?: ChunkStreamView,
  ): void {
    const pcx = Math.floor(boatX / CHUNK_SIZE);
    const pcz = Math.floor(boatZ / CHUNK_SIZE);
    const coverage = this.sim.syncChunkCoverage(boatX, boatZ, streamView);

    // Keep the existing 3x3 boat neighborhood and expand to cover the zoomed viewport.
    for (const key of coverage.loaded) {
      if (this.chunks.has(key)) continue;
      const [cxStr, czStr] = key.split(',');
      const topo = resolveChunkTopology(Number(cxStr), Number(czStr));
      if (!this.chunks.has(topo.renderKey)) {
        const ch = this.chunkView.generateChunk(topo, colliders);
        this.chunks.set(topo.renderKey, ch);
        this.sim.registerChunkGameplay(this.toSimChunkGameplay(ch));
        this.islandsDirty = true;
      }
    }

    const boatTopo = resolveChunkTopology(pcx, pcz);
    if (this.sim.markDiscovered(boatTopo.canonKey)) {
      const ch = this.chunks.get(boatTopo.renderKey);
      if (ch) onDiscoverArea(ch.biomeId);
    }

    // Retain the existing 2-ring boat history plus viewport hysteresis before unloading.
    for (const key of coverage.unloaded) {
      const ch = this.chunks.get(key);
      if (!ch) continue;
      this.unloadChunk(ch, colliders);
      this.chunks.delete(key);
      this.islandsDirty = true;
    }
  }

  private unloadChunk(ch: PondChunk, colliders: StaticColliderRegistry): void {
    unloadChunkView(ch, colliders, (db) => this.disposeDriftBottleActor(db));
    this.sim.unregisterChunkGameplay(ch.key);
  }

  public dispose(colliders: StaticColliderRegistry = new NullStaticColliders()): void {
    for (const ch of this.chunks.values()) {
      this.unloadChunk(ch, colliders);
    }
    this.chunks.clear();
    for (const id of [...this.wishLanternViews.keys()]) {
      disposeWishLanternView(this.wishLanternViews, id);
    }
    this.sim.activeChunks.clear();
    this.graphicsContextRegistry.destroyAll();
  }

  private toSimChunkGameplay(ch: PondChunk): SimChunkGameplay {
    return {
      key: ch.key,
      canonKey: ch.canonKey,
      cx: ch.cx,
      cz: ch.cz,
      biomeId: ch.biomeId,
      lantern: ch.lantern,
      pier: ch.pier,
      signatureProp: ch.signatureProp,
      pads: ch.pads,
      fish: ch.fish,
    };
  }

  public syncDriftBottleVisual(db: DriftBottleActor): void {
    this.chunkView.syncDriftBottleVisual(db);
  }

  private disposeDriftBottleActor(db: DriftBottleActor): void {
    this.chunkView.disposeDriftBottleActor(db);
  }

  public tryInteractAt(
    wx: number,
    wz: number,
    boatX: number,
    boatZ: number,
    cb?: WorldCallbacks,
    hitScale = 1,
  ): boolean {
    return worldViewQueries.tryWorldInteraction(this.sim, wx, wz, boatX, boatZ, cb, hitScale, {
      disposeWishLanternView: (id) => disposeWishLanternView(this.wishLanternViews, id),
      triggerFrogLeap: (pad, dx, dz, frogCb) => this.triggerFrogLeap(pad, dx, dz, frogCb),
    });
  }

  public triggerChimeWave(wx: number, wz: number, _cb?: WorldCallbacks, rangeMul = 1.0): void {
    worldViewQueries.triggerChimeWave(this.chunks, this.sim, wx, wz, rangeMul);
  }

  public getNearestLanternWarmth(boatX: number, boatZ: number): number {
    return worldViewQueries.getNearestLanternWarmth(this.chunks, this.sim, boatX, boatZ);
  }

  public countNearbySources(boatX: number, boatZ: number): number {
    return worldViewQueries.countNearbySources(this.chunks, this.sim, boatX, boatZ);
  }

  private collectDriftBottleActor(ch: PondChunk): void {
    driftBottles.collectDriftBottleActor(this.chunks, ch, this.sim, (db) =>
      this.disposeDriftBottleActor(db),
    );
  }

  private triggerFrogLeap(pad: SimPadLeapState, dx: number, dz: number, cb?: WorldCallbacks): void {
    const frog = pad.frog;
    if (!frog) return;
    const fx = pad.x + pad.ox;
    const fz = pad.z + pad.oz;
    if (this.sim.triggerFrogLeap(pad, dx, dz)) {
      cb?.onFrogCroak?.(fx, fz);
    }
  }

  /** Advances the world's simulation clock and fires due chime-echo lanterns. Called from the fixed step. */
  public advanceSimClock(simNowSec: number): void {
    this.sim.timeSec = simNowSec;
    this.sim.timers.drainDue(simNowSec, ({ chunkKey, lanternId }) => {
      const targetChunk = this.chunks.get(chunkKey);
      if (!targetChunk) return;
      this.sim.lightLanternById(lanternId, 1.15);
    });
  }

  public updateAndRender(input: WorldFrameInput, cb: WorldCallbacks): void {
    const { options } = input;
    if (options?.boathouseRestored !== undefined) {
      this.boathouseRestored = options.boathouseRestored;
    }

    const solids = this.getActiveIslands();
    const ctx = buildWorldPassContext(input, {
      sim: this.sim,
      cb,
      subsurfaceGfx: this.subsurfaceGfx,
      surfaceGfx: this.surfaceGfx,
      solids,
      triggerFrogLeap: (pad, dx, dz, frogCb) => this.triggerFrogLeap(pad, dx, dz, frogCb),
    });
    this.sim.setWorldInstrumentContext(ctx.showWeatherVanes, options?.awakenedWaters ?? []);

    // 1. Delicate hand-drawn water strokes (upper sky canopy is GPU-rendered by SkyCanopyFilter)
    this.renderWaterStrokes(ctx);

    // 2. Subsurface (underwater fish & golden koi) & surface (leaves, slips, lotus pads)
    this.subsurfaceGfx.clear();
    this.surfaceGfx.clear();

    const bottleHooks: driftBottles.DriftBottleViewHooks = {
      syncVisual: (db) => this.syncDriftBottleVisual(db),
      collect: (chunk) => this.collectDriftBottleActor(chunk),
    };

    for (const ch of this.chunks.values()) {
      const flora = computeChunkFloraState(this.sim, ctx.hex, ch);

      renderDormantMistVeil(ctx, ch, flora);
      renderDriftingLeaves(ctx, ch);
      renderIslands(ctx, ch, flora);
      renderLilyPadsAndFrogs(ctx, ch, flora);
      renderReeds(ctx, ch, flora);
      renderStoneLantern(ctx, ch, flora);
      renderFish(ctx, ch, flora);
      renderBiomeMoment(ctx, ch, flora);

      if (ch.signatureProp) {
        this.updateAndRenderSignatureProp(
          ch.signatureProp,
          ctx,
          ctx.isVisible(ch.signatureProp.x, ch.signatureProp.z),
        );
      }

      if (ch.pier) {
        renderMooringPierView(
          this.boathouseRestored,
          ch.pier,
          ctx.nowSec,
          ctx.boatX,
          ctx.boatZ,
          ctx.isVisible(ch.pier.x, ch.pier.z),
          ctx.palette,
          ctx.lanternGlowMul,
          ctx.mooredPierActive,
          ctx.playerHull,
          ctx.timeOfDay,
        );
      }

      driftBottles.renderDriftBottle(ctx, ch, bottleHooks);
    }

    // 2.5 Transient Golden Koi visitors (from Stillness / Raindrop Sanctuary encounters)
    renderGoldenKoiPass(ctx, this.goldenKoi);

    // 3. Floating Paper Wish Lanterns — simulated by WorldSim, rendered as pure views
    this.sim.stepWishLanterns({
      dt: ctx.dt,
      nowSec: ctx.nowSec,
      boatX: ctx.boatX,
      boatZ: ctx.boatZ,
      boatVx: ctx.boatVx,
      boatVz: ctx.boatVz,
      boatFacing: ctx.boatFacing,
      weather: ctx.weather,
      wake: ctx.wake,
      wakeStride: wakeSampleStride,
      solids,
    });
    syncWishLanternViews(this.wishLanternViews, this.sim, this.wishViewDeps);
    renderWishLanternViews(ctx, this.wishLanternViews);

    // 4. Independent non-clumping dragonflies with hover-dart-pause & single bow-perch guard
    updateDragonfliesAndBirds(ctx, this.chunks, this.dragonflyGfx, this.ambientBirds);
  }

  private renderWaterStrokes(ctx: WorldPassContext): void {
    const { nowSec, camX, camZ, worldViewW, worldViewH, palette } = ctx;
    const g = this.waveStrokesGfx;
    g.clear();
    const strokeHex = rgbToHex(palette.waveStroke);
    const stepX = 148;
    const stepZ = 158;
    const minX = Math.floor((camX - worldViewW * 0.6) / stepX) * stepX;
    const maxX = camX + worldViewW * 0.6;
    const minZ = Math.floor((camZ - (worldViewH / ISO_SQUASH) * 0.6) / stepZ) * stepZ;
    const maxZ = camZ + (worldViewH / ISO_SQUASH) * 0.6;

    for (let wz = minZ; wz <= maxZ; wz += stepZ) {
      for (let wx = minX; wx <= maxX; wx += stepX) {
        const hash = Math.sin(wx * 12.9898 + wz * 78.233) * 43758.5453;
        const frac = hash - Math.floor(hash);
        const sx = wx + (frac - 0.5) * 90;
        const sz = wz + (((frac * 7.3) % 1) - 0.5) * 94;
        const drift = Math.sin(nowSec * 0.75 + frac * 12) * 6;
        const iso = worldToIso(sx + drift, sz);
        const len = 12 + frac * 14;
        g.moveTo(iso.x - len * 0.5, iso.y)
          .quadraticCurveTo(iso.x, iso.y - 1.8, iso.x + len * 0.5, iso.y)
          .stroke({ width: 1.05, color: strokeHex, alpha: 0.22 + frac * 0.14, cap: 'round' });
      }
    }
  }

  private updateAndRenderSignatureProp(
    prop: BiomeSignatureProp,
    ctx: WorldPassContext,
    vis: boolean,
  ): void {
    updateAndRenderSignaturePropView(
      {
        chunks: this.chunks,
        lotusTriangleLit: this.sim.lotusTriangleLit,
        finalePlinthsLit: this.sim.finalePlinthsLit,
        setHeronPuzzleState: (state) => {
          this.sim.setHeronPuzzleState(state);
        },
        emit: (event) => this.sim.events.push(event),
        triggerFrogLeap: (pad, dx, dz, callbacks) => this.triggerFrogLeap(pad, dx, dz, callbacks),
      },
      prop,
      ctx.dt,
      ctx.nowSec,
      ctx.boatX,
      ctx.boatZ,
      ctx.boatVx,
      ctx.boatVz,
      ctx.wake,
      vis,
      ctx.palette,
      ctx.lanternGlowMul,
      ctx.motorActive,
      ctx.cb,
      ctx.weather,
      ctx.timeOfDay,
      ctx.jadeClarity,
      ctx.isSlackTide,
      ctx.pulseBeatPhase,
    );
  }
}
