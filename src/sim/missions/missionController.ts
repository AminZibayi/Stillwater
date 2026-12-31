import alea from 'alea';
import {
  type BiomeId,
  getBiomeAt,
  getChunkSignaturePropWorldPos,
  type SignaturePropType,
  toroidalDeltaX,
  toroidalDeltaZ,
  toroidalDistance,
  WORLD_MAX_CHUNK_X,
  WORLD_MAX_CHUNK_Z,
  WORLD_MIN_CHUNK_X,
  WORLD_MIN_CHUNK_Z,
  wrapChunkX,
  wrapChunkZ,
} from '@/content/biomes';
import { CHIME_TIMBRES, type ChimeTimbreId } from '@/content/chimeTimbres';
import { ARC_BOTTLE_IDS, DRIFT_BOTTLE_CATALOG } from '@/content/cosmetics';
import { CHUNK_SIZE, type TimeOfDay, type WeatherMode } from '@/content/palettes';
import { addUnique } from '@/core/math';
import type { CraftType, StillwaterSaveV1, UnlockedTools } from '@/core/saveTypes';

export type RitualId =
  | 'harmonic_lantern_chain'
  | 'current_dance'
  | 'lotus_awakening'
  | 'silent_oar'
  | 'stillness_encounter';

/**
 * Evaluates which chime timbres should be unlocked based on collected Keepsake Stamps
 * (`save.journalStamps.length`) and returns any newly unlocked chime IDs.
 */
export function evaluateChimeUnlocks(save: StillwaterSaveV1): ChimeTimbreId[] {
  const stampCount = save.journalStamps.length;
  const newlyUnlocked: ChimeTimbreId[] = [];

  for (const timbre of CHIME_TIMBRES) {
    if (stampCount >= timbre.requiredStamps && addUnique(save.unlockedChimes, timbre.id)) {
      newlyUnlocked.push(timbre.id);
    }
  }

  return newlyUnlocked;
}

/**
 * Returns true iff all 9 vignette bottles (Arcs I, II, and III) are completed
 * AND the Boathouse has been restored.
 */
export function isFinaleBottleAvailable(save: StillwaterSaveV1): boolean {
  if (!save.boathouseRestored) return false;
  const vignetteBottles = [
    ...ARC_BOTTLE_IDS.arc_1,
    ...ARC_BOTTLE_IDS.arc_2,
    ...ARC_BOTTLE_IDS.arc_3,
  ];
  return vignetteBottles.every((id) => save.bottlesCompleted.includes(id));
}

export interface DriftBottlePlacement {
  bottleId: string;
  biomeId: BiomeId;
  /** Canonical chunk holding the Signature Prop puzzle target `(targetX, targetZ)`. */
  cx: number;
  cz: number;
  /** Chunk where the floating drift bottle spawns for pickup (separated from puzzle prop). */
  pickupCx: number;
  pickupCz: number;
  x: number;
  z: number;
  targetX: number;
  targetZ: number;
}

const ORIGIN_CLEARANCE_POINTS: readonly { x: number; z: number; minDist: number }[] = [
  { x: 0, z: 0, minDist: 160 },
  { x: -195, z: -180, minDist: 220 },
  { x: 340, z: -210, minDist: 160 },
];

const BOTTLE_MARGIN = 220;
const MIN_BOTTLE_PROP_DIST = 750;

function countMatchingNeighbors(cx: number, cz: number, biomeId: BiomeId): number {
  let count = 0;
  if (getBiomeAt(cx + 1, cz).id === biomeId) count++;
  if (getBiomeAt(cx - 1, cz).id === biomeId) count++;
  if (getBiomeAt(cx, cz + 1).id === biomeId) count++;
  if (getBiomeAt(cx, cz - 1).id === biomeId) count++;
  return count;
}

function selectCanonicalChunk(
  chunks: readonly { cx: number; cz: number; biomeId: BiomeId }[],
  biomeId: BiomeId,
): { cx: number; cz: number; biomeId: BiomeId } {
  if (biomeId === 'lantern_cove') {
    const origin = chunks.find((c) => c.cx === 0 && c.cz === 0);
    if (origin) return origin;
  }

  let best = chunks[0];
  let bestScore = -1;

  for (const chunk of chunks) {
    const neighbors = countMatchingNeighbors(chunk.cx, chunk.cz, chunk.biomeId);
    if (neighbors > bestScore) {
      bestScore = neighbors;
      best = chunk;
    }
  }

  return best;
}

function isBottleClear(
  x: number,
  z: number,
  targetX: number,
  targetZ: number,
  isLanternCove: boolean,
): boolean {
  if (toroidalDistance(x, z, targetX, targetZ) < 140) {
    return false;
  }
  if (isLanternCove) {
    for (const pt of ORIGIN_CLEARANCE_POINTS) {
      if (toroidalDistance(x, z, pt.x, pt.z) < pt.minDist) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Deterministically scans the torus (`WORLD_MIN_CHUNK_X..WORLD_MAX_CHUNK_X` x
 * `WORLD_MIN_CHUNK_Z..WORLD_MAX_CHUNK_Z`) and assigns each of the 10 Drift Bottles
 * to a canonical chunk of its matching biome, placing the bottle cleanly in open water
 * and setting `(targetX, targetZ)` to the chunk's Signature Prop coordinate.
 */
export function getDriftBottleSpawnPlan(): DriftBottlePlacement[] {
  const chunksByBiomeId = new Map<BiomeId, { cx: number; cz: number; biomeId: BiomeId }[]>();

  for (let cz = WORLD_MIN_CHUNK_Z; cz <= WORLD_MAX_CHUNK_Z; cz++) {
    for (let cx = WORLD_MIN_CHUNK_X; cx <= WORLD_MAX_CHUNK_X; cx++) {
      const biome = getBiomeAt(cx, cz);
      let list = chunksByBiomeId.get(biome.id);
      if (!list) {
        list = [];
        chunksByBiomeId.set(biome.id, list);
      }
      list.push({ cx, cz, biomeId: biome.id });
    }
  }

  const placements: DriftBottlePlacement[] = [];

  for (const bottle of DRIFT_BOTTLE_CATALOG) {
    const candidates = chunksByBiomeId.get(bottle.biomeId);
    if (!candidates || candidates.length === 0) {
      throw new Error(`No chunk found for Drift Bottle biome "${bottle.biomeId}"`);
    }

    const canonical = selectCanonicalChunk(candidates, bottle.biomeId);
    const { cx, cz, biomeId } = canonical;
    const focal = getChunkSignaturePropWorldPos(cx, cz);
    const span = CHUNK_SIZE - BOTTLE_MARGIN * 2;
    const rng = alea(`drift-bottle:${bottle.id}:${cx},${cz}`);
    const isLanternCove = biomeId === 'lantern_cove';

    // Pick a neighboring chunk of the same biome for the bottle pickup so the puzzle prop
    // (e.g., the 3 bamboo reed flutes) isn't sitting right next to the bottle on the same screen.
    // Finale bottle #10 stays on Origin (0,0) where it is gated beside the Boathouse slip.
    let pickupChunk = canonical;
    if (bottle.id !== 'bottle_02_bells' && candidates.length > 1) {
      const others = candidates
        .filter((c) => !(c.cx === cx && c.cz === cz))
        .map((c) => ({
          chunk: c,
          chunkDist: toroidalDistance(
            c.cx * CHUNK_SIZE,
            c.cz * CHUNK_SIZE,
            cx * CHUNK_SIZE,
            cz * CHUNK_SIZE,
          ),
        }))
        .sort((a, b) => a.chunkDist - b.chunkDist);
      if (others.length > 0) {
        pickupChunk = others[0].chunk;
      }
    }

    const ox = pickupChunk.cx * CHUNK_SIZE;
    const oz = pickupChunk.cz * CHUNK_SIZE;
    const minDist = pickupChunk.cx === cx && pickupChunk.cz === cz ? 140 : MIN_BOTTLE_PROP_DIST;

    let bx = ox + BOTTLE_MARGIN + span * 0.5;
    let bz = oz + BOTTLE_MARGIN + span * 0.5;

    for (let attempt = 0; attempt < 24; attempt++) {
      const candX = ox + BOTTLE_MARGIN + rng() * span;
      const candZ = oz + BOTTLE_MARGIN + rng() * span;
      if (
        isBottleClear(candX, candZ, focal.x, focal.z, isLanternCove) &&
        toroidalDistance(candX, candZ, focal.x, focal.z) >= minDist
      ) {
        bx = candX;
        bz = candZ;
        break;
      }
    }

    if (!isBottleClear(bx, bz, focal.x, focal.z, isLanternCove)) {
      bx = ox + CHUNK_SIZE - BOTTLE_MARGIN - 40;
      bz = oz + CHUNK_SIZE - BOTTLE_MARGIN - 40;
    }

    placements.push({
      bottleId: bottle.id,
      biomeId,
      cx,
      cz,
      pickupCx: pickupChunk.cx,
      pickupCz: pickupChunk.cz,
      x: bx,
      z: bz,
      targetX: focal.x,
      targetZ: focal.z,
    });
  }

  return placements;
}

const COMPASS_GLINT_ANGLE_RAD = (25 * Math.PI) / 180;
const SPATIAL_BEACON_RANGE = 1.5 * CHUNK_SIZE;

interface CompassGlintResult {
  aligned: boolean;
  intensity: number;
  dist: number;
}

interface CompassBearingResult extends CompassGlintResult {
  bearingRad: number;
}

/**
 * Computes the exact toroidal world bearing (`bearingRad = Math.atan2(dz, dx)`)
 * and alignment glint intensity between the boat and a target coordinate.
 */
export function computeCompassBearing(
  boatX: number,
  boatZ: number,
  boatHeading: number,
  targetX: number,
  targetZ: number,
): CompassBearingResult {
  const dx = toroidalDeltaX(boatX, targetX);
  const dz = toroidalDeltaZ(boatZ, targetZ);
  const dist = Math.hypot(dx, dz);

  if (dist < 1e-6) {
    return { bearingRad: 0, aligned: true, intensity: 1, dist: 0 };
  }

  const bearingRad = Math.atan2(dz, dx);
  let diff = (bearingRad - boatHeading) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;

  const absAngle = Math.abs(diff);
  const aligned = absAngle <= COMPASS_GLINT_ANGLE_RAD;
  if (!aligned) {
    return { bearingRad, aligned: false, intensity: 0, dist };
  }

  const linear = Math.max(0, 1 - absAngle / COMPASS_GLINT_ANGLE_RAD);
  const intensity = linear * linear * (3 - 2 * linear);
  return { bearingRad, aligned: true, intensity, dist };
}

/**
 * Evaluates toroidal alignment between the skiff's heading and an active target coordinate.
 * Alignment is true within 25 degrees, with `intensity` smoothly scaling `0..1` near center.
 */
export function computeCompassGlint(
  boatX: number,
  boatZ: number,
  boatHeading: number,
  targetX: number,
  targetZ: number,
): CompassGlintResult {
  const { aligned, intensity, dist } = computeCompassBearing(
    boatX,
    boatZ,
    boatHeading,
    targetX,
    targetZ,
  );
  return { aligned, intensity, dist };
}

/**
 * Returns true when the skiff is within `1.5 * CHUNK_SIZE` toroidal distance of the target.
 */
export function isWithinSpatialBeaconRange(
  boatX: number,
  boatZ: number,
  targetX: number,
  targetZ: number,
): boolean {
  return toroidalDistance(boatX, boatZ, targetX, targetZ) <= SPATIAL_BEACON_RANGE;
}

export interface MissionProgressEvent {
  kind: string;
  count?: number;
  total?: number;
}

export interface MissionEventResult {
  completedRituals: RitualId[];
  completedBottles: string[];
  unlockedChimes: ChimeTimbreId[];
  unlockedTools: (keyof UnlockedTools)[];
  hintKey?: string;
  progressEvent?: MissionProgressEvent;
}

interface BottleCollectionResult {
  added: boolean;
  activeBottleId: string | null;
}

export interface NearbySanctuaryInfo {
  id: string;
  x: number;
  z: number;
  biomeId: BiomeId;
}

export interface NearbySignaturePropInfo {
  type: SignaturePropType;
  x: number;
  z: number;
  biomeId: BiomeId;
  chunkKey?: string;
}

interface WishLanternInfo {
  id?: string;
  x: number;
  z: number;
  releasedX?: number;
  releasedZ?: number;
  releasedDistFromRock?: number;
  upstreamQualified?: boolean;
  hullTouched?: boolean;
}

interface ChimeContext {
  boatX: number;
  boatZ: number;
  biomeId: BiomeId;
  chunkKey?: string;
  time?: TimeOfDay;
  weather?: WeatherMode;
  driftingWithCurrent?: boolean;
  pulseBeatPhase?: number;
  isSlackTide?: boolean;
  chimeCornerIndex?: 0 | 1 | 2;
  litFinalePlinths?: number;
  finaleCenter?: { x: number; z: number } | null;
  sanctuary?: NearbySanctuaryInfo | null;
  sanctuaryRange?: number;
  signatureProp?: NearbySignaturePropInfo | null;
}

interface ChimeResult extends MissionEventResult {
  awakenedBuds: number;
  lotusProgressed: boolean;
}

interface MissionStepInput {
  boatX: number;
  boatZ: number;
  speed: number;
  turnRate?: number;
  currentSpeed?: number;
  motorActive?: boolean;
  steeringActive?: boolean;
  biomeId: BiomeId;
  time?: TimeOfDay;
  weather?: WeatherMode;
  frogLeaped?: boolean;
  totalFrogsLeaped?: number;
  nearbyProps?: readonly NearbySignaturePropInfo[];
  signatureProp?: NearbySignaturePropInfo | null;
  wishLanterns?: readonly WishLanternInfo[];
  targetLilyCluster?: { x: number; z: number } | null;
}

interface BoardwalkSpanOptions {
  activeCraft: CraftType;
  speed: number;
  heronWatching?: boolean;
}

interface LanternEscortOptions {
  boatX?: number;
  boatZ?: number;
  weather?: WeatherMode;
}

const VALID_BOTTLE_IDS = new Set<string>(DRIFT_BOTTLE_CATALOG.map((b) => b.id));

// Multi-step Stamp constants
const REED_HARMONIC_WINDOW_SEC = 10.0;
const BELL_BUOY_RANGE = 160;
const BELL_BUOY_TARGET = 2;
const MIRROR_TORII_RADIUS = 140;
const OFFERING_ROCK_LANTERN_RADIUS = 72;
const OFFERING_ROCK_UPSTREAM_MIN = 95;
const OFFERING_ROCK_BOAT_MIN = 80;
const HOLLOW_STUMP_RADIUS = 74;
const HOLLOW_STUMP_TARGET = 2;
const WILLOW_CANOPY_RADIUS = 155;
const WILLOW_LANTERN_RADIUS = 165;
const WILLOW_ORBIT_TARGET_RAD = Math.PI * 1.85;
const BOARDWALK_FLUSH_SPEED = 40;
const CAIRN_RADIUS = 180;
const CAIRN_PERCH_SPEED = 10;
const CAIRN_PERCH_HOLD_SEC = 2.2;
const DRAGONFLY_MAX_SPEED = 52;
const DRAGONFLY_MAX_TURN_RATE = 1.8;
const DRAGONFLY_DELIVER_RADIUS = 75;
const LOTUS_ALTAR_CENTER_RADIUS = 78;
const FINALE_CENTER_RADIUS = 95;

// Pond Arts constants
const SILENT_OAR_DURATION_SEC = 4.5;
const CURRENT_DANCE_DURATION_SEC = 5.0;
const HARMONIC_LANTERN_MIN_SPACING = 60;
const HARMONIC_LANTERN_MAX_SPACING = 240;
const HARMONIC_LANTERN_MIN_CURRENT = 5;
const CURRENT_DANCE_MIN_CURRENT = 8;

function createEmptyResult(): MissionEventResult {
  return {
    completedRituals: [],
    completedBottles: [],
    unlockedChimes: [],
    unlockedTools: [],
  };
}

function mergeResults(target: MissionEventResult, addition: MissionEventResult): void {
  for (const r of addition.completedRituals) {
    addUnique(target.completedRituals, r);
  }
  for (const b of addition.completedBottles) {
    addUnique(target.completedBottles, b);
  }
  for (const c of addition.unlockedChimes) {
    addUnique(target.unlockedChimes, c);
  }
  for (const t of addition.unlockedTools) {
    addUnique(target.unlockedTools, t);
  }
  if (addition.hintKey && !target.hintKey) {
    target.hintKey = addition.hintKey;
  }
  if (addition.progressEvent) {
    target.progressEvent = addition.progressEvent;
  }
}

function resolvePropChunkKey(prop: NearbySignaturePropInfo, fallbackChunkKey?: string): string {
  if (prop.chunkKey) return prop.chunkKey;
  if (fallbackChunkKey) return fallbackChunkKey;
  const cx = wrapChunkX(Math.floor(prop.x / CHUNK_SIZE));
  const cz = wrapChunkZ(Math.floor(prop.z / CHUNK_SIZE));
  return `${cx},${cz}`;
}

function normalizeAngleDelta(prev: number, next: number): number {
  let d = next - prev;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function hasSpacedLanternChain(lanterns: readonly WishLanternInfo[]): boolean {
  if (lanterns.length < 3) return false;

  // Check if any 3 distinct lanterns form a path A -> B -> C with both hops in [60, 240]
  for (let i = 0; i < lanterns.length; i++) {
    for (let j = 0; j < lanterns.length; j++) {
      if (j === i) continue;
      const d1 = toroidalDistance(lanterns[i].x, lanterns[i].z, lanterns[j].x, lanterns[j].z);
      if (d1 < HARMONIC_LANTERN_MIN_SPACING || d1 > HARMONIC_LANTERN_MAX_SPACING) continue;
      for (let k = 0; k < lanterns.length; k++) {
        if (k === i || k === j) continue;
        const d2 = toroidalDistance(lanterns[j].x, lanterns[j].z, lanterns[k].x, lanterns[k].z);
        if (d2 >= HARMONIC_LANTERN_MIN_SPACING && d2 <= HARMONIC_LANTERN_MAX_SPACING) {
          return true;
        }
      }
    }
  }

  return false;
}

/**
 * Coordinates all 10 multi-step Drift-Bottle Stamps, strict bottle-first gating,
 * Arc tool rewards, Finale availability, and all 5 non-overlapping Pond Arts.
 */
export class MissionController {
  private elapsedSec = 0;

  // Stamp 01: Whispering Reeds (ascending posts 0 -> 1 -> 2, then chime within 6s)
  private reedPostStage = 0;
  private reedHarmonicWindowSec = 0;

  // Stamp 02: Silver Bend (2 distinct bell buoys chimed on open 4th beat while drifting)
  private answeredBuoyKeys = new Set<string>();

  // Stamp 05: Cattail Hollow (2 distinct wish lanterns into hollow_stump in breeze without hull touch)
  private deliveredStumpLanternIds = new Set<string>();

  // Stamp 06: Willow Drift (orbit willow_canopy in rain beside lantern with oars shipped)
  private willowOrbitPrevAngle: number | null = null;
  private willowOrbitAccumRad = 0;

  // Stamp 07: Quiet Marsh (3 ruined_boardwalk spans in skiff without flushing heron)
  private boardwalkSpanStage = 0;

  // Stamp 08: Dragonfly Reach (jade rest near sun_cairn 2.2s -> perch -> smooth ferry to lily cluster)
  private cairnStillTimer = 0;
  private bowDragonflyPerched = false;

  // Stamp 09: Lotus Basin (dawn + still/mist, chime 3 equilateral corners -> glide to center)
  private lotusTriangleLit: [boolean, boolean, boolean] = [false, false, false];

  // Stamp 10: Lantern Cove Finale (3 lit three_flame_plinth basins -> midnight+still chime at center)
  private finalePlinthsLit: [boolean, boolean, boolean] = [false, false, false];

  // Pond Arts continuous timers
  private silentOarTimer = 0;
  private currentDanceTimer = 0;

  public resetTransientState(): void {
    this.elapsedSec = 0;
    this.reedPostStage = 0;
    this.reedHarmonicWindowSec = 0;
    this.answeredBuoyKeys.clear();
    this.deliveredStumpLanternIds.clear();
    this.willowOrbitPrevAngle = null;
    this.willowOrbitAccumRad = 0;
    this.boardwalkSpanStage = 0;
    this.cairnStillTimer = 0;
    this.bowDragonflyPerched = false;
    this.lotusTriangleLit = [false, false, false];
    this.finalePlinthsLit = [false, false, false];
    this.silentOarTimer = 0;
    this.currentDanceTimer = 0;
  }

  public getElapsedSec(): number {
    return this.elapsedSec;
  }

  public advanceTime(dt: number): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    this.elapsedSec += dt;
    if (this.reedHarmonicWindowSec > 0) {
      this.reedHarmonicWindowSec = Math.max(0, this.reedHarmonicWindowSec - dt);
      if (this.reedHarmonicWindowSec === 0 && this.reedPostStage >= 3) {
        this.reedPostStage = 0;
      }
    }
  }

  public getReedPostStage(): number {
    return this.reedPostStage;
  }

  public getReedHarmonicWindowSec(): number {
    return this.reedHarmonicWindowSec;
  }

  public getAnsweredBuoyCount(): number {
    return this.answeredBuoyKeys.size;
  }

  public getDeliveredStumpLanternCount(): number {
    return this.deliveredStumpLanternIds.size;
  }

  public getWillowOrbitAccumRad(): number {
    return this.willowOrbitAccumRad;
  }

  public getBoardwalkSpanStage(): number {
    return this.boardwalkSpanStage;
  }

  public isBowDragonflyPerched(): boolean {
    return this.bowDragonflyPerched;
  }

  public getLotusTriangleLit(): readonly [boolean, boolean, boolean] {
    return [this.lotusTriangleLit[0], this.lotusTriangleLit[1], this.lotusTriangleLit[2]];
  }

  public getLitFinalePlinthCount(): number {
    return this.finalePlinthsLit.filter(Boolean).length;
  }

  /**
   * Records discovery of a Drift Bottle and auto-tracks it if no bottle is currently active.
   */
  public collectBottle(save: StillwaterSaveV1, bottleId: string): BottleCollectionResult {
    if (!VALID_BOTTLE_IDS.has(bottleId)) {
      return { added: false, activeBottleId: save.activeBottleId };
    }

    const added = addUnique(save.bottlesFound, bottleId);
    if (!save.activeBottleId && !save.bottlesCompleted.includes(bottleId)) {
      save.activeBottleId = bottleId;
    }

    return { added, activeBottleId: save.activeBottleId };
  }

  /**
   * Strict Bottle-First Gate: completes a Drift-Bottle mini-story ONLY if the player has
   * already found it (`save.bottlesFound.includes(bottleId)`).
   * Awards its Keepsake Stamp, promotes `activeBottleId`, evaluates Chime unlocks, and
   * grants Arc I (`portableClock`) and Arc II (`portableWeatherGlass`) tool rewards.
   */
  public completeBottle(save: StillwaterSaveV1, bottleId: string): MissionEventResult {
    const result = createEmptyResult();
    if (!VALID_BOTTLE_IDS.has(bottleId)) {
      return result;
    }
    if (!save.bottlesFound.includes(bottleId)) {
      return result;
    }

    const addedComplete = addUnique(save.bottlesCompleted, bottleId);
    const addedStamp = addUnique(save.journalStamps, bottleId);

    if (
      save.activeBottleId === bottleId ||
      (save.activeBottleId !== null && save.bottlesCompleted.includes(save.activeBottleId))
    ) {
      save.activeBottleId =
        save.bottlesFound.find((id) => !save.bottlesCompleted.includes(id)) ?? null;
    }

    if (addedComplete && addedStamp) {
      result.completedBottles.push(bottleId);
    }

    result.unlockedChimes.push(...evaluateChimeUnlocks(save));

    // Arc I completion -> Portable Clock
    if (
      !save.tools.portableClock &&
      ARC_BOTTLE_IDS.arc_1.every((id) => save.bottlesCompleted.includes(id))
    ) {
      save.tools.portableClock = true;
      result.unlockedTools.push('portableClock');
    }

    // Arc II completion -> Portable Weather Glass
    if (
      !save.tools.portableWeatherGlass &&
      ARC_BOTTLE_IDS.arc_2.every((id) => save.bottlesCompleted.includes(id))
    ) {
      save.tools.portableWeatherGlass = true;
      result.unlockedTools.push('portableWeatherGlass');
    }

    return result;
  }

  /**
   * Updates `activeBottleId` to a found, uncompleted bottle (or `null` to clear tracking).
   */
  public setActiveBottle(save: StillwaterSaveV1, bottleId: string | null): boolean {
    if (bottleId === null) {
      save.activeBottleId = null;
      return true;
    }
    if (!VALID_BOTTLE_IDS.has(bottleId)) return false;
    if (!save.bottlesFound.includes(bottleId) || save.bottlesCompleted.includes(bottleId)) {
      return false;
    }
    save.activeBottleId = bottleId;
    return true;
  }

  /**
   * Stamp 01 (`bottle_01_flute`): tracks ascending brushing of reed posts `0 -> 1 -> 2`.
   * Completing post `2` opens a 6s harmonic tail window during which chiming seals the bottle.
   */
  public onReedPostBrushed(save: StillwaterSaveV1, postIndex: 0 | 1 | 2): MissionEventResult {
    const result = createEmptyResult();
    if (save.bottlesCompleted.includes('bottle_01_flute')) {
      return result;
    }

    if (postIndex === this.reedPostStage) {
      this.reedPostStage += 1;
      if (this.reedPostStage === 3) {
        this.reedHarmonicWindowSec = REED_HARMONIC_WINDOW_SEC;
      }
      result.progressEvent = { kind: 'reed_post', count: this.reedPostStage, total: 3 };
    } else if (postIndex === 0) {
      this.reedPostStage = 1;
      this.reedHarmonicWindowSec = 0;
      result.progressEvent = { kind: 'reed_post', count: 1, total: 3 };
    } else {
      // Gentle reset with zero punishment
      this.reedPostStage = 0;
      this.reedHarmonicWindowSec = 0;
    }

    return result;
  }

  /**
   * Stamp 07 (`bottle_07_watcher`): tracks crossing 3 ruined boardwalk spans gently in the skiff.
   */
  public onBoardwalkSpanPassed(
    save: StillwaterSaveV1,
    spanIndex: 0 | 1 | 2,
    opts: BoardwalkSpanOptions,
  ): MissionEventResult {
    const result = createEmptyResult();
    if (save.bottlesCompleted.includes('bottle_07_watcher')) {
      return result;
    }

    if (opts.activeCraft !== 'skiff') {
      this.boardwalkSpanStage = 0;
      return result;
    }

    if (opts.heronWatching || opts.speed >= BOARDWALK_FLUSH_SPEED) {
      // Gently flushed heron — reset progress without punishment
      this.boardwalkSpanStage = 0;
      return result;
    }

    if (spanIndex === this.boardwalkSpanStage) {
      this.boardwalkSpanStage += 1;
      result.progressEvent = { kind: 'boardwalk_span', count: this.boardwalkSpanStage, total: 3 };
      if (this.boardwalkSpanStage >= 3) {
        mergeResults(result, this.completeBottle(save, 'bottle_07_watcher'));
      }
    } else if (spanIndex === 0) {
      this.boardwalkSpanStage = 1;
      result.progressEvent = { kind: 'boardwalk_span', count: 1, total: 3 };
    } else {
      this.boardwalkSpanStage = 0;
    }

    return result;
  }

  /**
   * Stamp 10 Finale (`bottle_02_bells`): records lighting of one of the 3 plinth basins.
   */
  public onFinalePlinthLit(plinthIdx: 0 | 1 | 2): MissionProgressEvent {
    this.finalePlinthsLit[plinthIdx] = true;
    return {
      kind: 'finale_plinth',
      count: this.getLitFinalePlinthCount(),
      total: 3,
    };
  }

  /**
   * Pond Art (`lotus_awakening`): blooms a wild closed lotus bud and persists it in `save.bloomedLotusAltars`.
   */
  public onWildLotusBloomed(save: StillwaterSaveV1, altarId: string): MissionEventResult {
    const result = createEmptyResult();
    addUnique(save.bloomedLotusAltars, altarId);
    this.completeRitual(save, 'lotus_awakening', result);
    return result;
  }

  /**
   * Records a Stillness Encounter, completing ONLY the `stillness_encounter` Pond Art.
   */
  public onStillnessEncounter(save: StillwaterSaveV1): MissionEventResult {
    const result = createEmptyResult();
    this.completeRitual(save, 'stillness_encounter', result);
    return result;
  }

  /**
   * Legacy no-op preserved for API compatibility while Wave 3 migrates callers.
   */
  public onSanctuaryLit(
    _save: StillwaterSaveV1,
    _sanctuaryId: string,
    _biomeId: BiomeId,
  ): MissionEventResult {
    return createEmptyResult();
  }

  /**
   * Handles a boat chime event for Stamps 01, 02, 03, 09 (corners), and 10 (Finale).
   */
  public onChime(save: StillwaterSaveV1, ctx: ChimeContext): ChimeResult {
    const result: ChimeResult = {
      ...createEmptyResult(),
      awakenedBuds: 0,
      lotusProgressed: false,
    };

    const prop = ctx.signatureProp;

    // Stamp 01: Whispering Reeds — chime during 6s harmonic tail window after posts 0 -> 1 -> 2
    if (
      this.reedHarmonicWindowSec > 0 &&
      (ctx.biomeId === 'whispering_reeds' || prop?.type === 'wind_chime_post')
    ) {
      mergeResults(result, this.completeBottle(save, 'bottle_01_flute'));
      this.reedHarmonicWindowSec = 0;
      this.reedPostStage = 0;
    }

    // Stamp 02: Silver Bend — chime near bell_buoy on open 4th beat while drifting with current
    if (
      prop?.type === 'bell_buoy' &&
      (prop.biomeId === 'silver_bend' || ctx.biomeId === 'silver_bend')
    ) {
      const dist = toroidalDistance(ctx.boatX, ctx.boatZ, prop.x, prop.z);
      const beatPhase = ctx.pulseBeatPhase ?? -1;
      const isOpenFourthBeat = beatPhase >= 2.75 || (beatPhase >= 0 && beatPhase <= 0.45);
      if (dist <= BELL_BUOY_RANGE && ctx.driftingWithCurrent === true && isOpenFourthBeat) {
        const key = resolvePropChunkKey(prop, ctx.chunkKey);
        if (!this.answeredBuoyKeys.has(key)) {
          this.answeredBuoyKeys.add(key);
          result.progressEvent = {
            kind: 'bell_buoy',
            count: this.answeredBuoyKeys.size,
            total: BELL_BUOY_TARGET,
          };
        }
        if (this.answeredBuoyKeys.size >= BELL_BUOY_TARGET) {
          mergeResults(result, this.completeBottle(save, 'bottle_06_downstream'));
        }
      }
    }

    // Stamp 03: Moonlit Inlet — mirror_torii at midnight + still + slack tide with bamboo_chime
    if (
      prop?.type === 'mirror_torii' &&
      (prop.biomeId === 'moonlit_inlet' || ctx.biomeId === 'moonlit_inlet')
    ) {
      const dist = toroidalDistance(ctx.boatX, ctx.boatZ, prop.x, prop.z);
      if (
        dist <= MIRROR_TORII_RADIUS &&
        ctx.time === 'midnight' &&
        ctx.weather === 'still' &&
        ctx.isSlackTide === true
      ) {
        if (save.equippedChime === 'bamboo_chime') {
          mergeResults(result, this.completeBottle(save, 'bottle_09_echo'));
        } else {
          result.hintKey = 'hud_torii_needs_bamboo';
        }
      }
    }

    // Stamp 09: Lotus Basin — chime inside 3 equilateral corner rings at dawn + (still|mist)
    if (
      ctx.biomeId === 'lotus_basin' &&
      ctx.time === 'dawn' &&
      (ctx.weather === 'still' || ctx.weather === 'mist') &&
      (ctx.chimeCornerIndex === 0 || ctx.chimeCornerIndex === 1 || ctx.chimeCornerIndex === 2)
    ) {
      this.lotusTriangleLit[ctx.chimeCornerIndex] = true;
      const litCount = this.lotusTriangleLit.filter(Boolean).length;
      result.lotusProgressed = true;
      result.awakenedBuds = litCount;
      result.progressEvent = { kind: 'lotus_triangle', count: litCount, total: 3 };
    } else {
      result.awakenedBuds = this.lotusTriangleLit.filter(Boolean).length;
    }

    // Stamp 10 Finale: Lantern Cove — 3 lit plinths, midnight + still, within 95u of triangle center
    const litFinaleCount = Math.max(this.getLitFinalePlinthCount(), ctx.litFinalePlinths ?? 0);
    if (
      ctx.biomeId === 'lantern_cove' &&
      litFinaleCount >= 3 &&
      ctx.time === 'midnight' &&
      ctx.weather === 'still'
    ) {
      const center = ctx.finaleCenter ?? prop ?? ctx.sanctuary ?? null;
      if (
        center &&
        toroidalDistance(ctx.boatX, ctx.boatZ, center.x, center.z) <= FINALE_CENTER_RADIUS
      ) {
        mergeResults(result, this.completeBottle(save, 'bottle_02_bells'));
      }
    }

    return result;
  }

  /**
   * Checks wish-lantern deliveries for Stamp 04 (`offering_rock` in `mossy_shallows`)
   * and Stamp 05 (`hollow_stump` in `cattail_hollow` during `breeze`).
   */
  public checkLanternEscort(
    save: StillwaterSaveV1,
    wishLanterns: readonly WishLanternInfo[],
    props: readonly NearbySignaturePropInfo[],
    opts: LanternEscortOptions = {},
  ): MissionEventResult {
    const result = createEmptyResult();

    for (const prop of props) {
      // Stamp 04: Mossy Shallows — lantern released upstream (>= 95u), drifts within 72u while boat >= 80u away
      if (prop.type === 'offering_rock' && prop.biomeId === 'mossy_shallows') {
        const boatDist =
          opts.boatX !== undefined && opts.boatZ !== undefined
            ? toroidalDistance(opts.boatX, opts.boatZ, prop.x, prop.z)
            : Number.POSITIVE_INFINITY;

        if (boatDist >= OFFERING_ROCK_BOAT_MIN) {
          const delivered = wishLanterns.some((lantern) => {
            const releaseDist =
              lantern.releasedDistFromRock ??
              (lantern.releasedX !== undefined && lantern.releasedZ !== undefined
                ? toroidalDistance(lantern.releasedX, lantern.releasedZ, prop.x, prop.z)
                : 0);
            const upstream =
              lantern.upstreamQualified === true || releaseDist >= OFFERING_ROCK_UPSTREAM_MIN;
            return (
              upstream &&
              toroidalDistance(lantern.x, lantern.z, prop.x, prop.z) <= OFFERING_ROCK_LANTERN_RADIUS
            );
          });
          if (delivered) {
            mergeResults(result, this.completeBottle(save, 'bottle_03_stones'));
          }
        }
      }

      // Stamp 05: Cattail Hollow — in breeze, 2 distinct wish lanterns into hollow_stump (<= 74u) with no hull touch
      if (
        prop.type === 'hollow_stump' &&
        prop.biomeId === 'cattail_hollow' &&
        opts.weather === 'breeze'
      ) {
        for (const lantern of wishLanterns) {
          if (lantern.hullTouched === true) continue;
          if (toroidalDistance(lantern.x, lantern.z, prop.x, prop.z) > HOLLOW_STUMP_RADIUS) {
            continue;
          }
          const key = lantern.id ?? `${Math.round(lantern.x)},${Math.round(lantern.z)}`;
          if (!this.deliveredStumpLanternIds.has(key)) {
            this.deliveredStumpLanternIds.add(key);
            result.progressEvent = {
              kind: 'hollow_stump',
              count: this.deliveredStumpLanternIds.size,
              total: HOLLOW_STUMP_TARGET,
            };
          }
          if (this.deliveredStumpLanternIds.size >= HOLLOW_STUMP_TARGET) {
            mergeResults(result, this.completeBottle(save, 'bottle_10_nest'));
          }
        }
      }
    }

    return result;
  }

  /**
   * Advances continuous spatial checks for Stamps 04, 05, 06, 08, 09 (glide-in),
   * and Pond Arts (`silent_oar`, `harmonic_lantern_chain`, `current_dance`).
   */
  public step(save: StillwaterSaveV1, input: MissionStepInput, dt: number): MissionEventResult {
    const result = createEmptyResult();
    const stepDt = Number.isFinite(dt) && dt > 0 ? dt : 0;

    this.advanceTime(stepDt);

    const props: NearbySignaturePropInfo[] = [];
    if (input.nearbyProps) props.push(...input.nearbyProps);
    if (input.signatureProp) props.push(input.signatureProp);

    const handsFree = !(input.steeringActive ?? false) && !(input.motorActive ?? false);

    // 1. Pond Art: silent_oar — glide >= 4.5s on pure momentum
    if (input.speed >= 6 && input.speed < 35 && handsFree) {
      this.silentOarTimer += stepDt;
      if (this.silentOarTimer >= SILENT_OAR_DURATION_SEC) {
        this.completeRitual(save, 'silent_oar', result);
      }
    } else {
      this.silentOarTimer = 0;
    }

    // 2. Pond Art: current_dance — ride a natural eddy/current hands-free >= 5.0s
    if (handsFree && (input.currentSpeed ?? 0) >= CURRENT_DANCE_MIN_CURRENT) {
      this.currentDanceTimer += stepDt;
      if (this.currentDanceTimer >= CURRENT_DANCE_DURATION_SEC) {
        this.completeRitual(save, 'current_dance', result);
      }
    } else {
      this.currentDanceTimer = 0;
    }

    // 3. Pond Art: harmonic_lantern_chain — 3 spaced wish lanterns (60..240u) in current >= 5
    if (
      (input.currentSpeed ?? 0) >= HARMONIC_LANTERN_MIN_CURRENT &&
      input.wishLanterns &&
      hasSpacedLanternChain(input.wishLanterns)
    ) {
      this.completeRitual(save, 'harmonic_lantern_chain', result);
    }

    // 4. Stamp 04 & 05: Wish lantern deliveries
    if (input.wishLanterns && input.wishLanterns.length > 0 && props.length > 0) {
      mergeResults(
        result,
        this.checkLanternEscort(save, input.wishLanterns, props, {
          boatX: input.boatX,
          boatZ: input.boatZ,
          weather: input.weather,
        }),
      );
    }

    // 5. Stamp 06: Willow Drift — rain, near willow_canopy (<= 155u), lantern <= 165u, oars shipped, orbit >= 1.85*PI
    const canopy = props.find((p) => p.type === 'willow_canopy' && p.biomeId === 'willow_drift');
    const hasNearbyLantern =
      canopy !== undefined &&
      (input.wishLanterns ?? []).some(
        (l) => toroidalDistance(l.x, l.z, canopy.x, canopy.z) <= WILLOW_LANTERN_RADIUS,
      );
    if (
      canopy &&
      input.biomeId === 'willow_drift' &&
      input.weather === 'rain' &&
      handsFree &&
      hasNearbyLantern &&
      toroidalDistance(input.boatX, input.boatZ, canopy.x, canopy.z) <= WILLOW_CANOPY_RADIUS
    ) {
      const dx = toroidalDeltaX(canopy.x, input.boatX);
      const dz = toroidalDeltaZ(canopy.z, input.boatZ);
      const angle = Math.atan2(dz, dx);
      if (this.willowOrbitPrevAngle !== null) {
        this.willowOrbitAccumRad += Math.abs(normalizeAngleDelta(this.willowOrbitPrevAngle, angle));
      }
      this.willowOrbitPrevAngle = angle;
      if (this.willowOrbitAccumRad >= WILLOW_ORBIT_TARGET_RAD) {
        mergeResults(result, this.completeBottle(save, 'bottle_04_curtain'));
      }
    } else {
      this.willowOrbitPrevAngle = null;
    }

    // 6. Stamp 08: Dragonfly Reach — jade stillness near sun_cairn -> perch -> smooth ferry to target lily cluster
    const cairn = props.find((p) => p.type === 'sun_cairn' && p.biomeId === 'dragonfly_reach');
    if (this.bowDragonflyPerched) {
      const turnRate = input.turnRate ?? 0;
      if (
        input.speed >= DRAGONFLY_MAX_SPEED ||
        turnRate >= DRAGONFLY_MAX_TURN_RATE ||
        input.motorActive === true
      ) {
        // Gentle release without punishment
        this.bowDragonflyPerched = false;
        this.cairnStillTimer = 0;
      } else if (
        input.targetLilyCluster &&
        toroidalDistance(
          input.boatX,
          input.boatZ,
          input.targetLilyCluster.x,
          input.targetLilyCluster.z,
        ) <= DRAGONFLY_DELIVER_RADIUS
      ) {
        mergeResults(result, this.completeBottle(save, 'bottle_08_cairn'));
        this.bowDragonflyPerched = false;
        this.cairnStillTimer = 0;
      }
    } else if (
      cairn &&
      input.biomeId === 'dragonfly_reach' &&
      input.time === 'jade' &&
      input.speed < CAIRN_PERCH_SPEED &&
      toroidalDistance(input.boatX, input.boatZ, cairn.x, cairn.z) <= CAIRN_RADIUS
    ) {
      this.cairnStillTimer += stepDt;
      if (this.cairnStillTimer >= CAIRN_PERCH_HOLD_SEC) {
        this.bowDragonflyPerched = true;
        result.progressEvent = { kind: 'dragonfly_perch', count: 1, total: 1 };
      }
    } else {
      this.cairnStillTimer = 0;
    }

    // 7. Stamp 09: Lotus Basin — once all 3 corners are lit, glide into altar center (<= 78u)
    if (
      this.lotusTriangleLit[0] &&
      this.lotusTriangleLit[1] &&
      this.lotusTriangleLit[2] &&
      input.biomeId === 'lotus_basin' &&
      input.time === 'dawn' &&
      (input.weather === 'still' || input.weather === 'mist')
    ) {
      const altar = props.find(
        (p) => p.type === 'giant_lotus_altar' && p.biomeId === 'lotus_basin',
      );
      if (
        altar &&
        toroidalDistance(input.boatX, input.boatZ, altar.x, altar.z) <= LOTUS_ALTAR_CENTER_RADIUS
      ) {
        mergeResults(result, this.completeBottle(save, 'bottle_05_sunrise'));
      }
    }

    return result;
  }

  private completeRitual(
    save: StillwaterSaveV1,
    ritualId: RitualId,
    result: MissionEventResult,
  ): void {
    if (addUnique(save.completedRituals, ritualId)) {
      result.completedRituals.push(ritualId);
    }
  }
}
