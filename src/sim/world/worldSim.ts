import {
  type BiomeDefinition,
  type BiomeId,
  getBiomeAtWorld,
  getBiomeCurrentAt,
  getChunkSignaturePropWorldPos,
  getWaterAwakeningThreshold,
  getWaterChunks,
  toroidalDeltaX,
  toroidalDeltaZ,
  toroidalDistance,
  wrapChunkX,
  wrapChunkZ,
} from '../../content/biomes';
import { CHUNK_SIZE, ISO_SQUASH } from '../../core/iso';
import { SeededRng } from '../../core/prng';
import { clamp, lerp } from '../physics/rowingSim';
import { type ChunkStreamView, computeChunkCoverage, resolveChunkTopology } from './chunkTopology';
import { type ScheduledChimeLit, SimTimerQueue } from './simTimerQueue';

export interface WorldSimChunkStep {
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

export interface DragonflyFrame {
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

export interface DragonflyStepResult {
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

export interface FishFrame {
  dt: number;
  nowSec: number;
  boatX: number;
  boatZ: number;
  alertMul: number;
  fishBreachFreqMul: number;
  waterWildlifeScale: number;
  visible: boolean;
}

export interface FishStepEvents {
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

export interface SimHeronPuzzleState {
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
  public startFishBreach(f: SimFish): void {
    f.breaching = true;
    f.breachT = 0;
    f.breachDur = 0.88 + this.rng.next() * 0.25;
    const spd = Math.hypot(f.vx, f.vz) || 1;
    f.vx = (f.vx / spd) * 64;
    f.vz = (f.vz / spd) * 44;
  }

  /** Advances one fish's swimming/breaching state and returns discrete callback events. */
  public stepFish(f: SimFish, frame: FishFrame): FishStepEvents {
    const { dt, nowSec, boatX, boatZ, alertMul, fishBreachFreqMul, waterWildlifeScale, visible } =
      frame;
    const events: FishStepEvents = { breachStarted: false, splash: false };
    f.phase += dt * 4.8 * (0.7 + waterWildlifeScale * 0.3);
    if (f.breaching) {
      f.breachT += dt;
      f.x += f.vx * dt;
      f.z += f.vz * dt;
      const p = f.breachT / f.breachDur;
      if (p >= 1) {
        f.breaching = false;
        events.splash = true;
      }
      return events;
    }

    const dx = f.x - boatX;
    const dz = f.z - boatZ;
    const dist = Math.hypot(dx, dz);
    f.nextJumpTimer -= dt;
    if (dist < 135 * alertMul && dist > 1) {
      f.vx += (dx / dist) * 115 * dt;
      f.vz += (dz / dist) * 85 * dt;
      if (dist < 82 * alertMul && this.rng.next() < dt * 1.8) {
        f.nextJumpTimer = 7 + this.rng.next() * 13;
        this.startFishBreach(f);
        events.breachStarted = true;
      }
    } else {
      f.vx += ((f.homeX - f.x) * 0.14 + Math.cos(nowSec * 0.55 + f.phase * 0.1) * 14) * dt;
      f.vz += ((f.homeZ - f.z) * 0.14 + Math.sin(nowSec * 0.48 + f.phase * 0.1) * 10) * dt;
      // Occasional autonomous flip-flop breach while visible on the pond
      if (
        f.nextJumpTimer <= 0 &&
        visible &&
        dist < 520 &&
        this.rng.next() < fishBreachFreqMul * waterWildlifeScale * 0.85
      ) {
        f.nextJumpTimer = (7 + this.rng.next() * 13) / Math.max(0.5, fishBreachFreqMul);
        this.startFishBreach(f);
        events.breachStarted = true;
      }
    }
    const spd = Math.hypot(f.vx, f.vz);
    if (spd > 56) {
      f.vx = (f.vx / spd) * 56;
      f.vz = (f.vz / spd) * 56;
    }
    f.x += f.vx * dt;
    f.z += f.vz * dt;
    return events;
  }

  /** Drifts one leaf with the biome current and integrates its rotation. */
  public stepLeaf(lf: SimLeaf, dt: number, nowSec: number): void {
    const lCur = getBiomeCurrentAt(lf.x, lf.z, nowSec);
    lf.x += (lf.vx + lCur.vx * 0.45 + Math.sin(nowSec * 0.7 + lf.rot) * 2.5) * dt;
    lf.z += (lf.vz + lCur.vz * 0.45 + Math.cos(nowSec * 0.6 + lf.rot) * 1.8) * dt;
    lf.rot += lf.rotSpeed * dt;
  }

  public reset(): void {
    this.timeSec = 0;
    this.activeChunks.clear();
    this.timers.clear();
  }
}
