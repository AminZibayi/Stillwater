import {
  type BiomeDefinition,
  type BiomeId,
  getBiomeAtWorld,
  getBiomeCurrentAt,
  getChunkSignaturePropWorldPos,
  getWaterAwakeningThreshold,
  getWaterChunks,
  hasFixedWeatherVane,
  hasPierSundial,
  toroidalDeltaX,
  toroidalDeltaZ,
  toroidalDistance,
  wrapChunkX,
  wrapChunkZ,
} from '@/content/biomes';
import { CHUNK_SIZE, ISO_SQUASH } from '@/core/iso';
import { clamp, lerp } from '@/core/math';
import { SeededRng } from '@/core/prng';
import type { IslandObstacle } from '@/sim/physics/rowingSim';
import { type ChunkStreamView, computeChunkCoverage, resolveChunkTopology } from './chunkTopology';
import type {
  SimChunkGameplay,
  SimFishBreachState,
  SimMooringPierInfo,
  SimPadLeapState,
} from './simChunkGameplay';
import { type ScheduledChimeLit, SimTimerQueue } from './simTimerQueue';
import {
  isBreachArcClear,
  pushPointOutsideSolids,
  steerVelocityAroundSolids,
} from './spatialRules';
import {
  WishLanternSim,
  type WishLanternStepHooks,
  type WishLanternStepInput,
} from './wishLanternSim';
import { type SimEvent, SimEventQueue } from './worldEvents';

interface WorldSimChunkStep {
  loaded: string[];
  unloaded: string[];
  chimesLit: ScheduledChimeLit[];
}

export interface SimFrogPresence {
  present: boolean;
  leaping: boolean;
}

export interface SimPad {
  x: number;
  z: number;
  ox: number;
  oz: number;
  hasLotus: boolean;
  frog: SimFrogPresence | null;
}

export type SimDragonflyState = 'hover' | 'glide' | 'perched_pad' | 'perched';

export interface SimDragonfly {
  x: number;
  z: number;
  h: number;
  vx: number;
  vz: number;
  angle: number;
  homeX: number;
  homeZ: number;
  targetX: number;
  targetZ: number;
  padIndex: number;
  landingPadIndex: number;
  orbitFreq: number;
  phase: number;
  wingPhase: number;
  state: SimDragonflyState;
  stateTimer: number;
  perchCooldown: number;
}

interface DragonflyFrame {
  dt: number;
  nowSec: number;
  boatX: number;
  boatZ: number;
  boatSpeed: number;
  bowX: number;
  bowZ: number;
  motorActive: boolean;
  anyPerched: boolean;
}

interface DragonflyStepResult {
  anyPerched: boolean;
  perchStarted: boolean;
}

export interface SimFish {
  x: number;
  z: number;
  vx: number;
  vz: number;
  homeX: number;
  homeZ: number;
  size: number;
  phase: number;
  breaching: boolean;
  breachT: number;
  breachDur: number;
  arcH: number;
  nextJumpTimer: number;
}

interface FishFrame {
  dt: number;
  nowSec: number;
  boatX: number;
  boatZ: number;
  alertMul: number;
  fishBreachFreqMul: number;
  waterWildlifeScale: number;
  visible: boolean;
  solids?: readonly IslandObstacle[];
}

interface FishStepEvents {
  breachStarted: boolean;
  splash: boolean;
}

export interface SimLeaf {
  x: number;
  z: number;
  vx: number;
  vz: number;
  rot: number;
  rotSpeed: number;
}

interface SimHeronPuzzleState {
  heronState: 'idle' | 'watch' | 'flight';
  heronWatching: boolean;
  flushed: boolean;
  spans: { x: number; z: number }[];
}

const ALL_BIOMES: readonly BiomeId[] = [
  'lantern_cove',
  'whispering_reeds',
  'mossy_shallows',
  'willow_drift',
  'lotus_basin',
  'silver_bend',
  'quiet_marsh',
  'dragonfly_reach',
  'moonlit_inlet',
  'cattail_hollow',
];

const lerpAngle = (a: number, b: number, t: number): number => {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
};

/**
 * Pure, Pixi-free headless world simulation state.
 * Owns deterministic sim clock, seeded RNG, chunk streaming membership, scheduled acoustic
 * timers, discovery/sanctuary/bloom persistence state, toroidal world queries, and pure
 * wildlife/leaf stepping shared with the Pixi `WorldView`.
 */
export class WorldSim {
  public timeSec = 0;
  public readonly rng: SeededRng;
  public readonly activeChunks = new Set<string>();
  public readonly timers = new SimTimerQueue();
  public readonly discovered = new Set<string>(['0,0']);
  public readonly litSanctuaries = new Set<string>();
  public boathouseRestored = false;
  public readonly collectedBottles = new Set<string>();
  public readonly bloomedLotusIds = new Set<string>();
  public finaleBottleUnlocked = false;
  public lotusTriangleLit: [boolean, boolean, boolean] = [false, false, false];
  public finalePlinthsLit: [boolean, boolean, boolean] = [false, false, false];
  public readonly finalePlinthLitFired: [boolean, boolean, boolean] = [false, false, false];
  public heronPuzzleState: SimHeronPuzzleState = {
    heronState: 'idle',
    heronWatching: false,
    flushed: false,
    spans: [],
  };
  public readonly events = new SimEventQueue();
  public readonly wishLanterns = new WishLanternSim();
  public readonly chunkGameplay = new Map<string, SimChunkGameplay>();
  public showWeatherVanes = false;
  public readonly awakenedWaters = new Set<BiomeId>();
  public firstShrineApproached = false;
  private readonly shrineInspectCooldowns = new Map<string, number>();

  constructor(seed: string | number = 'stillwater-world-sim-v1') {
    this.rng = new SeededRng(seed);
  }

  /** Synchronizes active chunk membership with the toroidal stream window without advancing time. */
  public syncChunkCoverage(
    boatX: number,
    boatZ: number,
    view?: ChunkStreamView,
  ): {
    loaded: string[];
    unloaded: string[];
    load: { minCx: number; maxCx: number; minCz: number; maxCz: number };
    keep: { minCx: number; maxCx: number; minCz: number; maxCz: number };
  } {
    const { load, keep } = computeChunkCoverage(boatX, boatZ, view);
    const loaded: string[] = [];
    const unloaded: string[] = [];

    for (let cz = load.minCz; cz <= load.maxCz; cz++) {
      for (let cx = load.minCx; cx <= load.maxCx; cx++) {
        const topo = resolveChunkTopology(cx, cz);
        if (!this.activeChunks.has(topo.renderKey)) {
          this.activeChunks.add(topo.renderKey);
          loaded.push(topo.renderKey);
        }
      }
    }

    for (const key of this.activeChunks) {
      const [cxStr, czStr] = key.split(',');
      const cx = Number(cxStr);
      const cz = Number(czStr);
      if (cx < keep.minCx || cx > keep.maxCx || cz < keep.minCz || cz > keep.maxCz) {
        this.activeChunks.delete(key);
        unloaded.push(key);
      }
    }

    return { loaded, unloaded, load, keep };
  }

  public stepStreaming(
    dtSec: number,
    boatX: number,
    boatZ: number,
    view?: ChunkStreamView,
  ): WorldSimChunkStep {
    if (Number.isFinite(dtSec) && dtSec > 0) {
      this.timeSec += dtSec;
    }

    const { loaded, unloaded } = this.syncChunkCoverage(boatX, boatZ, view);

    const chimesLit: ScheduledChimeLit[] = [];
    this.timers.drainDue(this.timeSec, (evt) => {
      chimesLit.push(evt);
    });

    return { loaded, unloaded, chimesLit };
  }

  /** Marks a canonical chunk discovered; returns true only on first discovery. */
  public markDiscovered(canonKey: string): boolean {
    if (this.discovered.has(canonKey)) return false;
    this.discovered.add(canonKey);
    return true;
  }

  /** Replaces persisted discovery/sanctuary state with torus-normalized IDs. */
  public hydrateSavedState(
    litSanctuaries: readonly string[],
    discoveredChunks: readonly string[],
    boathouseRestored = false,
  ): void {
    this.litSanctuaries.clear();
    for (const id of litSanctuaries) {
      const match = /^lan:(-?\d+),(-?\d+)$/.exec(id);
      if (match) {
        const cx = wrapChunkX(Number.parseInt(match[1], 10) || 0);
        const cz = wrapChunkZ(Number.parseInt(match[2], 10) || 0);
        this.litSanctuaries.add(`lan:${cx},${cz}`);
      } else {
        this.litSanctuaries.add(id);
      }
    }
    this.discovered.clear();
    this.discovered.add('0,0');
    for (const key of discoveredChunks) {
      const match = /^(-?\d+),(-?\d+)$/.exec(key);
      if (match) {
        const cx = wrapChunkX(Number.parseInt(match[1], 10) || 0);
        const cz = wrapChunkZ(Number.parseInt(match[2], 10) || 0);
        this.discovered.add(`${cx},${cz}`);
      }
    }
    this.boathouseRestored = boathouseRestored;
  }

  public setBoathouseRestored(restored: boolean): void {
    this.boathouseRestored = restored;
  }

  public setCollectedBottles(ids: readonly string[]): void {
    this.collectedBottles.clear();
    for (const id of ids) {
      this.collectedBottles.add(id);
    }
  }

  public hydrateBloomedLotuses(ids: readonly string[]): void {
    this.bloomedLotusIds.clear();
    for (const id of ids) {
      this.bloomedLotusIds.add(id);
    }
  }

  public setLotusTriangleLit(lit: readonly [boolean, boolean, boolean]): void {
    this.lotusTriangleLit = [lit[0], lit[1], lit[2]];
  }

  public setFinalePlinthsLit(lit: readonly [boolean, boolean, boolean]): void {
    this.finalePlinthsLit = [lit[0], lit[1], lit[2]];
    for (let i = 0; i < 3; i++) {
      if (!lit[i]) this.finalePlinthLitFired[i] = false;
    }
  }

  public setFinaleBottleUnlocked(unlocked: boolean): void {
    this.finaleBottleUnlocked = unlocked;
  }

  public setHeronPuzzleState(state: SimHeronPuzzleState): void {
    this.heronPuzzleState = {
      heronState: state.heronState,
      heronWatching: state.heronWatching,
      flushed: state.flushed,
      spans: state.spans.map((s) => ({ x: s.x, z: s.z })),
    };
  }

  public getHeronPuzzleState(): SimHeronPuzzleState {
    return {
      heronState: this.heronPuzzleState.heronState,
      heronWatching: this.heronPuzzleState.heronWatching,
      flushed: this.heronPuzzleState.flushed,
      spans: this.heronPuzzleState.spans.map((s) => ({ x: s.x, z: s.z })),
    };
  }

  /* ------------------------------------------------------------------ */
  /* Chunk gameplay registry & state-mutating world interactions        */
  /* ------------------------------------------------------------------ */

  public registerChunkGameplay(chunk: SimChunkGameplay): void {
    this.chunkGameplay.set(chunk.key, chunk);
  }

  public unregisterChunkGameplay(key: string): void {
    this.chunkGameplay.delete(key);
  }

  public clearChunkGameplay(): void {
    this.chunkGameplay.clear();
  }

  public setWorldInstrumentContext(
    showWeatherVanes: boolean,
    awakenedWaters: Iterable<BiomeId>,
  ): void {
    this.showWeatherVanes = showWeatherVanes;
    this.awakenedWaters.clear();
    for (const biomeId of awakenedWaters) this.awakenedWaters.add(biomeId);
  }

  public getNearestMooringPier(boatX: number, boatZ: number): SimMooringPierInfo | null {
    let best: SimMooringPierInfo | null = null;
    for (const ch of this.chunkGameplay.values()) {
      const pier = ch.pier;
      if (!pier) continue;
      const dist = Math.hypot(boatX - pier.slipX, boatZ - pier.slipZ);
      if (!best || dist < best.dist) {
        best = {
          id: pier.id,
          kind: pier.kind,
          biomeId: pier.biomeId,
          x: pier.x,
          z: pier.z,
          slipX: pier.slipX,
          slipZ: pier.slipZ,
          dist,
          inSlip: dist <= pier.slipRadius,
        };
      }
    }
    return best;
  }

  /** Returns the nearest fixed world instrument (pier sundial or shrine weather vane) within 140u. */
  public getNearbyWorldInstrument(
    boatX: number,
    boatZ: number,
  ): { kind: 'sundial' | 'weather_vane'; x: number; z: number; biomeId: BiomeId } | null {
    let best: {
      kind: 'sundial' | 'weather_vane';
      x: number;
      z: number;
      biomeId: BiomeId;
      dist: number;
    } | null = null;
    for (const ch of this.chunkGameplay.values()) {
      if (
        ch.pier &&
        ch.pier.kind === 'outpost' &&
        ch.pier.hasSundial &&
        hasPierSundial(ch.cx, ch.cz)
      ) {
        const d = Math.hypot(ch.pier.x - boatX, ch.pier.z - boatZ);
        if (d <= 140 && (!best || d < best.dist)) {
          best = {
            kind: 'sundial',
            x: ch.pier.x,
            z: ch.pier.z,
            biomeId: ch.pier.biomeId,
            dist: d,
          };
        }
      }
      const lan = ch.lantern;
      const isWaterAwakened =
        this.awakenedWaters.has(ch.biomeId) || this.getWaterAwakeningRatio(ch.biomeId) >= 1;
      const vaneActive =
        lan.hasWeatherVane &&
        hasFixedWeatherVane(ch.cx, ch.cz) &&
        (this.showWeatherVanes || isWaterAwakened);
      if (vaneActive) {
        const vx = lan.x + 28;
        const vz = lan.z - 6;
        const d = Math.hypot(vx - boatX, vz - boatZ);
        if (d <= 140 && (!best || d < best.dist)) {
          best = {
            kind: 'weather_vane',
            x: vx,
            z: vz,
            biomeId: ch.biomeId,
            dist: d,
          };
        }
      }
    }
    return best ? { kind: best.kind, x: best.x, z: best.z, biomeId: best.biomeId } : null;
  }

  /** Lights every wrapped copy of a shrine, records it, and emits `lanternLit`. */
  public lightLanternById(lanternId: string, glowBoost: number): boolean {
    let lit = false;
    let event: SimEvent | null = null;
    for (const ch of this.chunkGameplay.values()) {
      const lan = ch.lantern;
      if (lan.id !== lanternId) continue;
      lan.lit = true;
      lan.glowBoost = glowBoost;
      lit = true;
      if (!event) {
        event = {
          kind: 'lanternLit',
          lanternId: lan.id,
          x: lan.x,
          z: lan.z,
          pitchIdx: lan.pitchIdx,
        };
      }
    }
    if (!lit) return false;
    this.litSanctuaries.add(lanternId);
    if (event) this.events.push(event);
    return true;
  }

  public tryLightOfferingLantern(
    x: number,
    z: number,
  ): { id: string; x: number; z: number; pitchIdx: number } | null {
    for (const ch of this.chunkGameplay.values()) {
      const lan = ch.lantern;
      if (!lan.lit && lan.shrineAct === 'offering' && Math.hypot(x - lan.x, z - lan.z) < 115) {
        this.lightLanternById(lan.id, 1.2);
        return { id: lan.id, x: lan.x, z: lan.z, pitchIdx: lan.pitchIdx };
      }
    }
    return null;
  }

  private static readonly FINALE_PLINTH_OFFSETS: readonly [number, number][] = [
    [0, -48],
    [-54, 34],
    [54, 34],
  ];

  public checkFinalePlinth(
    x: number,
    z: number,
  ): { plinthIdx: 0 | 1 | 2; x: number; z: number } | null {
    for (const ch of this.chunkGameplay.values()) {
      if (ch.canonKey !== '0,0' || !ch.signatureProp) continue;
      const basePx = ch.signatureProp.x;
      const basePz = ch.signatureProp.z;
      for (let pi = 0; pi < 3; pi++) {
        const pIdx = pi as 0 | 1 | 2;
        const px = basePx + WorldSim.FINALE_PLINTH_OFFSETS[pi][0];
        const pz = basePz + WorldSim.FINALE_PLINTH_OFFSETS[pi][1];
        if (Math.hypot(x - px, z - pz) < 48) {
          if (!this.finalePlinthsLit[pIdx] && !this.finalePlinthLitFired[pIdx]) {
            this.finalePlinthLitFired[pIdx] = true;
            this.finalePlinthsLit[pIdx] = true;
            this.events.push({ kind: 'finalePlinthLit', plinthIdx: pIdx, x: px, z: pz });
          }
          return { plinthIdx: pIdx, x: px, z: pz };
        }
      }
    }
    return null;
  }

  public findOrbitProp(x: number, z: number): { x: number; z: number } | null {
    for (const ch of this.chunkGameplay.values()) {
      const prop = ch.signatureProp;
      if (!prop || (prop.type !== 'offering_rock' && prop.type !== 'hollow_stump')) continue;
      if (Math.hypot(x - prop.x, z - prop.z) < 65) {
        return { x: prop.x, z: prop.z };
      }
    }
    return null;
  }

  public inspectShrine(lanternId: string, reason: 'click' | 'wrong_chime'): boolean {
    for (const chunk of this.chunkGameplay.values()) {
      const lantern = chunk.lantern;
      if (lantern.id !== lanternId) continue;
      if (lantern.lit) return false;
      const lastInspect = this.shrineInspectCooldowns.get(lanternId) ?? Number.NEGATIVE_INFINITY;
      if (this.timeSec - lastInspect < 1.2) {
        return false;
      }
      this.shrineInspectCooldowns.set(lanternId, this.timeSec);
      this.events.push({
        kind: 'shrineInspected',
        lanternId,
        shrineAct: lantern.shrineAct,
        x: lantern.x,
        z: lantern.z,
        reason,
      });
      return true;
    }
    return false;
  }

  public reclaimWishLantern(id: number): boolean {
    const lantern = this.wishLanterns.get(id);
    if (!lantern) return false;
    const x = lantern.x;
    const z = lantern.z;
    this.wishLanterns.remove(id);
    this.events.push({ kind: 'wishLanternReclaimed', x, z });
    return true;
  }

  public triggerFrogLeap(pad: SimPadLeapState, dx: number, dz: number): boolean {
    const frog = pad.frog;
    if (!frog) return false;
    const len = Math.hypot(dx, dz) || 1;
    const fx = pad.x + pad.ox;
    const fz = pad.z + pad.oz;
    frog.leaping = true;
    frog.leapT = 0;
    frog.startX = fx;
    frog.startZ = fz;
    frog.targetX = fx + (dx / len) * 68;
    frog.targetZ = fz + (dz / len) * 52;
    this.events.push({ kind: 'frogLeaped', x: fx, z: fz });
    return true;
  }

  public triggerFishBreach(fish: SimFishBreachState): boolean {
    this.startFishBreach(fish);
    this.events.push({ kind: 'fishBreached', x: fish.x, z: fish.z });
    return true;
  }

  /** Advances one unlit Stillness Shrine's hold-still timer; returns true when it ignites. */
  public updateStillnessShrine(
    lantern: SimChunkGameplay['lantern'],
    distToBoat: number,
    boatSpeed: number,
    dt: number,
  ): boolean {
    if (lantern.lit || lantern.shrineAct !== 'stillness') return false;
    if (distToBoat < 145 && boatSpeed < 12) {
      lantern.stillnessT = Math.min(2.5, lantern.stillnessT + dt);
      if (lantern.stillnessT >= 2.5) {
        for (const ch of this.chunkGameplay.values()) {
          if (ch.lantern.id === lantern.id) {
            ch.lantern.lit = true;
            ch.lantern.glowBoost = 1.15;
            ch.lantern.stillnessT = 2.5;
          }
        }
        this.litSanctuaries.add(lantern.id);
        this.events.push({
          kind: 'lanternLit',
          lanternId: lantern.id,
          x: lantern.x,
          z: lantern.z,
          pitchIdx: lantern.pitchIdx,
        });
        return true;
      }
    } else {
      lantern.stillnessT = Math.max(0, lantern.stillnessT - dt * 0.45);
    }
    return false;
  }

  public markFirstShrineApproached(x: number, z: number): boolean {
    if (this.firstShrineApproached) return false;
    this.firstShrineApproached = true;
    this.events.push({ kind: 'approachedFirstShrine', x, z });
    return true;
  }

  public stepWishLanterns(input: WishLanternStepInput): void {
    const hooks: WishLanternStepHooks = {
      emit: (event) => this.events.push(event),
      tryLightOfferingLantern: (x, z) => this.tryLightOfferingLantern(x, z),
      checkFinalePlinth: (x, z) => this.checkFinalePlinth(x, z),
      findOrbitProp: (x, z) => this.findOrbitProp(x, z),
    };
    this.wishLanterns.step(input, hooks);
  }

  public getBiomeAtBoat(boatX: number, boatZ: number): BiomeDefinition {
    return getBiomeAtWorld(boatX, boatZ);
  }

  /** Ratio (0..1) of lit Shrines in the given Water relative to its awakening threshold. */
  public getWaterAwakeningRatio(biomeId: BiomeId): number {
    const threshold = Math.max(1, getWaterAwakeningThreshold(biomeId));
    const chunks = getWaterChunks(biomeId);
    let litCount = 0;
    for (const c of chunks) {
      if (this.litSanctuaries.has(`lan:${c.cx},${c.cz}`)) {
        litCount++;
      }
    }
    return clamp(litCount / threshold, 0, 1);
  }

  /** Finds the nearest unawakened Water's centroid using toroidal distance. */
  public getNearestDarkenedWaterCenter(
    fromX: number,
    fromZ: number,
    awakenedWaters: readonly BiomeId[],
  ): { x: number; z: number; biomeId: BiomeId } | null {
    const awakenedSet = new Set<BiomeId>(awakenedWaters);
    let best: { x: number; z: number; biomeId: BiomeId; dist: number } | null = null;
    for (const biomeId of ALL_BIOMES) {
      if (awakenedSet.has(biomeId)) continue;
      const chunks = getWaterChunks(biomeId);
      if (chunks.length === 0) continue;
      // Anchor to the first chunk and average unwrapped toroidal offsets for a true centroid
      const refX = (chunks[0].cx + 0.5) * CHUNK_SIZE;
      const refZ = (chunks[0].cz + 0.5) * CHUNK_SIZE;
      let sumDx = 0;
      let sumDz = 0;
      for (const c of chunks) {
        const cx = (c.cx + 0.5) * CHUNK_SIZE;
        const cz = (c.cz + 0.5) * CHUNK_SIZE;
        sumDx += toroidalDeltaX(refX, cx);
        sumDz += toroidalDeltaZ(refZ, cz);
      }
      const centerX = refX + sumDx / chunks.length;
      const centerZ = refZ + sumDz / chunks.length;
      const dist = toroidalDistance(fromX, fromZ, centerX, centerZ);
      if (!best || dist < best.dist) {
        best = { x: centerX, z: centerZ, biomeId, dist };
      }
    }
    return best ? { x: best.x, z: best.z, biomeId: best.biomeId } : null;
  }

  /** Deterministic world position for the glowing target lily cluster ~210u from a sun_cairn. */
  public getSunCairnClusterPos(cx: number, cz: number): { x: number; z: number } {
    const cairn = getChunkSignaturePropWorldPos(cx, cz);
    const angle = Math.atan2(0.42, 0.91);
    return {
      x: cairn.x + Math.cos(angle) * 210,
      z: cairn.z + Math.sin(angle) * 210,
    };
  }

  private pickNextDragonflyPad(pads: readonly SimPad[], currentPad: number): number {
    if (pads.length === 0) return -1;
    // Favor unoccupied lotus flowers gently — never land on a pad with a frog!
    const candidates: number[] = [];
    for (let i = 0; i < pads.length; i++) {
      if (i === currentPad) continue;
      const p = pads[i];
      if (p.frog?.present || p.frog?.leaping) continue;
      const homeDist = Math.hypot(
        p.x - pads[Math.max(0, currentPad)].x,
        p.z - pads[Math.max(0, currentPad)].z,
      );
      if (homeDist < 340) {
        candidates.push(i);
        if (p.hasLotus) candidates.push(i);
      }
    }
    if (candidates.length === 0) {
      const anyFree = pads
        .map((p, idx) => (!p.frog?.present && !p.frog?.leaping && idx !== currentPad ? idx : -1))
        .filter((idx) => idx >= 0);
      return anyFree.length > 0 ? anyFree[Math.floor(this.rng.next() * anyFree.length)] : -1;
    }
    return candidates[Math.floor(this.rng.next() * candidates.length)];
  }

  /**
   * Advances one dragonfly's calm hover / glide / pad-perch / bow-perch state machine.
   * Returns perch event and updated global `anyPerched` guard for the frame.
   */
  public stepDragonfly(
    df: SimDragonfly,
    pads: readonly SimPad[],
    frame: DragonflyFrame,
  ): DragonflyStepResult {
    const { dt, nowSec, boatX, boatZ, boatSpeed, bowX, bowZ, motorActive } = frame;
    let anyPerched = frame.anyPerched;
    let perchStarted = false;

    const resting = df.state === 'perched_pad' || df.state === 'perched';
    df.wingPhase += dt * (resting ? 0 : 28);
    df.perchCooldown = Math.max(0, df.perchCooldown - dt);
    df.stateTimer -= dt;

    if (df.state === 'perched') {
      df.x = lerp(df.x, bowX, Math.min(1, dt * 10));
      df.z = lerp(df.z, bowZ, Math.min(1, dt * 10));
      df.h = lerp(df.h, 13, Math.min(1, dt * 8));
      if (boatSpeed > 32 || motorActive) {
        df.state = 'glide';
        df.landingPadIndex = this.pickNextDragonflyPad(pads, df.padIndex);
        const np = df.landingPadIndex >= 0 ? pads[df.landingPadIndex] : null;
        df.targetX = np ? np.x + np.ox : df.homeX + (this.rng.next() - 0.5) * 160;
        df.targetZ = np ? np.z + np.oz : df.homeZ + (this.rng.next() - 0.5) * 120;
        df.stateTimer = 3.2;
        df.perchCooldown = 10;
        anyPerched = false;
      }
    } else if (df.state === 'perched_pad') {
      const pad = df.padIndex >= 0 ? pads[df.padIndex] : null;
      if (pad) {
        df.x = pad.x + pad.ox;
        df.z = pad.z + pad.oz;
        df.h = lerp(df.h, pad.hasLotus ? 8 : 5.5, Math.min(1, dt * 8));
      }
      const distBoat = Math.hypot(boatX - df.x, boatZ - df.z);
      const frogOnPad = Boolean(pad?.frog?.present);
      if (
        df.stateTimer <= 0 ||
        frogOnPad ||
        (distBoat < 58 * (motorActive ? 2.2 : 1.0) && (boatSpeed > 18 || motorActive))
      ) {
        // Calm takeoff: lift off softly if timer expires, frog returns, or boat approaches
        df.state = 'glide';
        const nextIdx = this.pickNextDragonflyPad(pads, df.padIndex);
        const toPad = this.rng.next() < 0.72 && nextIdx >= 0;
        df.landingPadIndex = toPad ? nextIdx : -1;
        const np = toPad ? pads[nextIdx] : null;
        df.targetX = np ? np.x + np.ox : df.x + (this.rng.next() - 0.5) * 200;
        df.targetZ = np ? np.z + np.oz : df.z + (this.rng.next() - 0.5) * 140;
        df.stateTimer = 2.8 + this.rng.next() * 2.4;
      }
    } else {
      const distBow = Math.hypot(bowX - df.x, bowZ - df.z);
      if (!anyPerched && !motorActive && boatSpeed < 16 && df.perchCooldown <= 0 && distBow < 88) {
        const dx = bowX - df.x;
        const dz = bowZ - df.z;
        df.vx += (dx / (distBow || 1)) * 42 * dt;
        df.vz += (dz / (distBow || 1)) * 42 * dt;
        if (distBow < 14) {
          df.state = 'perched';
          anyPerched = true;
          perchStarted = true;
        }
      } else if (df.state === 'hover') {
        // Gentle stationary bobbing & flutter
        df.vx += Math.sin(nowSec * df.orbitFreq * 2.6 + df.phase) * 8 * dt;
        df.vz += Math.cos(nowSec * df.orbitFreq * 2.0 + df.phase) * 6 * dt;
        df.h = lerp(df.h, 19 + Math.sin(nowSec * 1.9 + df.phase) * 3.2, Math.min(1, dt * 4));
        if (df.stateTimer <= 0) {
          df.state = 'glide';
          const nextIdx = this.pickNextDragonflyPad(pads, df.padIndex);
          const toPad = nextIdx >= 0 && this.rng.next() < 0.78;
          df.landingPadIndex = toPad ? nextIdx : -1;
          const np = toPad ? pads[nextIdx] : null;
          df.targetX = np ? np.x + np.ox : df.homeX + (this.rng.next() - 0.5) * 220;
          df.targetZ = np ? np.z + np.oz : df.homeZ + (this.rng.next() - 0.5) * 160;
          df.stateTimer = 3.2 + this.rng.next() * 2.4;
        }
      } else {
        // Calm, unhurried glide toward target pad or open-water point
        const lp = df.landingPadIndex >= 0 ? pads[df.landingPadIndex] : null;
        if (lp) {
          df.targetX = lp.x + lp.ox;
          df.targetZ = lp.z + lp.oz;
        }
        const dx = df.targetX - df.x;
        const dz = df.targetZ - df.z;
        const dist = Math.hypot(dx, dz);
        const cruiseSpeed = clamp(dist * 0.65, 16, 44);
        if (dist > 6) {
          const tvx = (dx / dist) * cruiseSpeed;
          const tvz = (dz / dist) * cruiseSpeed;
          df.vx = lerp(df.vx, tvx, Math.min(1, dt * 2.6));
          df.vz = lerp(df.vz, tvz, Math.min(1, dt * 2.6));
          df.h = lerp(
            df.h,
            dist < 42 && lp
              ? lp.hasLotus
                ? 8.5
                : 6
              : 20 + Math.sin(nowSec * 1.4 + df.phase) * 3.5,
            Math.min(1, dt * 3.0),
          );
        }
        if (dist < 10) {
          if (lp && !lp.frog?.present && !lp.frog?.leaping) {
            df.state = 'perched_pad';
            df.padIndex = df.landingPadIndex;
            df.landingPadIndex = -1;
            df.vx = 0;
            df.vz = 0;
            df.stateTimer = 3.5 + this.rng.next() * 4.5;
          } else {
            df.landingPadIndex = -1;
            df.state = 'hover';
            df.stateTimer = 1.8 + this.rng.next() * 2.4;
          }
        } else if (df.stateTimer <= 0) {
          df.state = 'hover';
          df.stateTimer = 1.6 + this.rng.next() * 2.0;
        }
      }

      if (df.state === 'hover') {
        df.vx *= Math.exp(-4.2 * dt);
        df.vz *= Math.exp(-4.2 * dt);
      }
      df.x += df.vx * dt;
      df.z += df.vz * dt;
      const spd = Math.hypot(df.vx, df.vz);
      if (spd > 3) {
        const desiredAngle = Math.atan2(df.vz * ISO_SQUASH, df.vx);
        df.angle = lerpAngle(df.angle, desiredAngle, Math.min(1, dt * 4.2));
      }
    }

    return { anyPerched, perchStarted };
  }

  /** Starts a fish breach arc without invoking view callbacks. */
  public startFishBreach(f: SimFishBreachState): void {
    f.breaching = true;
    f.breachT = 0;
    f.breachDur = 0.88 + this.rng.next() * 0.25;
    const spd = Math.hypot(f.vx, f.vz) || 1;
    f.vx = (f.vx / spd) * 64;
    f.vz = (f.vz / spd) * 44;
  }

  /** Advances one fish's swimming/breaching state and returns discrete callback events. */
  public stepFish(f: SimFish, frame: FishFrame): FishStepEvents {
    const {
      dt,
      nowSec,
      boatX,
      boatZ,
      alertMul,
      fishBreachFreqMul,
      waterWildlifeScale,
      visible,
      solids = [],
    } = frame;
    const events: FishStepEvents = { breachStarted: false, splash: false };
    f.phase += dt * 4.8 * (0.7 + waterWildlifeScale * 0.3);
    if (f.breaching) {
      f.breachT += dt;
      f.x += f.vx * dt;
      f.z += f.vz * dt;
      const p = f.breachT / f.breachDur;
      if (p >= 1) {
        f.breaching = false;
        if (solids.length > 0) {
          const clamped = pushPointOutsideSolids(f.x, f.z, 14, solids);
          f.x = clamped.x;
          f.z = clamped.z;
        }
        events.splash = true;
      }
      return events;
    }

    const canBreachSafely = (): boolean => {
      if (solids.length === 0) return true;
      const curSpd = Math.hypot(f.vx, f.vz) || 1;
      const bvx = (f.vx / curSpd) * 64;
      const bvz = (f.vz / curSpd) * 44;
      return isBreachArcClear(f.x, f.z, bvx, bvz, 1.13, solids, 16);
    };

    const dx = f.x - boatX;
    const dz = f.z - boatZ;
    const dist = Math.hypot(dx, dz);
    f.nextJumpTimer -= dt;
    if (dist < 135 * alertMul && dist > 1) {
      f.vx += (dx / dist) * 115 * dt;
      f.vz += (dz / dist) * 85 * dt;
      if (dist < 82 * alertMul && this.rng.next() < dt * 1.8 && canBreachSafely()) {
        f.nextJumpTimer = 7 + this.rng.next() * 13;
        this.startFishBreach(f);
        events.breachStarted = true;
      }
    } else {
      f.vx += ((f.homeX - f.x) * 0.14 + Math.cos(nowSec * 0.55 + f.phase * 0.1) * 14) * dt;
      f.vz += ((f.homeZ - f.z) * 0.14 + Math.sin(nowSec * 0.48 + f.phase * 0.1) * 10) * dt;
      // Occasional autonomous flip-flop breach while visible on open water
      if (
        f.nextJumpTimer <= 0 &&
        visible &&
        dist < 520 &&
        this.rng.next() < fishBreachFreqMul * waterWildlifeScale * 0.85 &&
        canBreachSafely()
      ) {
        f.nextJumpTimer = (7 + this.rng.next() * 13) / Math.max(0.5, fishBreachFreqMul);
        this.startFishBreach(f);
        events.breachStarted = true;
      }
    }

    if (solids.length > 0 && !f.breaching) {
      const steered = steerVelocityAroundSolids(f.x, f.z, f.vx, f.vz, 14, 34, solids, dt, 145);
      f.vx = steered.vx;
      f.vz = steered.vz;
    }

    const spd = Math.hypot(f.vx, f.vz);
    if (spd > 56) {
      f.vx = (f.vx / spd) * 56;
      f.vz = (f.vz / spd) * 56;
    }
    f.x += f.vx * dt;
    f.z += f.vz * dt;

    if (solids.length > 0 && !f.breaching) {
      const clamped = pushPointOutsideSolids(f.x, f.z, 12, solids);
      if (clamped.pushed) {
        f.x = clamped.x;
        f.z = clamped.z;
      }
    }
    return events;
  }

  /** Drifts one leaf with the biome current, deflecting gently around solid shorelines. */
  public stepLeaf(
    lf: SimLeaf,
    dt: number,
    nowSec: number,
    solids: readonly IslandObstacle[] = [],
  ): void {
    const lCur = getBiomeCurrentAt(lf.x, lf.z, nowSec);
    let dvx = lf.vx + lCur.vx * 0.45 + Math.sin(nowSec * 0.7 + lf.rot) * 2.5;
    let dvz = lf.vz + lCur.vz * 0.45 + Math.cos(nowSec * 0.6 + lf.rot) * 1.8;
    if (solids.length > 0) {
      const steered = steerVelocityAroundSolids(lf.x, lf.z, dvx, dvz, 6, 18, solids, dt, 65);
      dvx = steered.vx;
      dvz = steered.vz;
    }
    lf.x += dvx * dt;
    lf.z += dvz * dt;
    if (solids.length > 0) {
      const clamped = pushPointOutsideSolids(lf.x, lf.z, 6, solids);
      if (clamped.pushed) {
        lf.x = clamped.x;
        lf.z = clamped.z;
      }
    }
    lf.rot += lf.rotSpeed * dt;
  }

  public reset(): void {
    this.timeSec = 0;
    this.activeChunks.clear();
    this.timers.clear();
    this.events.clear();
    this.wishLanterns.clear();
    this.clearChunkGameplay();
    this.showWeatherVanes = false;
    this.awakenedWaters.clear();
    this.firstShrineApproached = false;
  }
}
