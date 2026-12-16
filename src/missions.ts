import alea from 'alea';
import {
  type BiomeId,
  type SignaturePropType,
  WORLD_MAX_CHUNK_X,
  WORLD_MAX_CHUNK_Z,
  WORLD_MIN_CHUNK_X,
  WORLD_MIN_CHUNK_Z,
  getBiomeAt,
  getChunkLanternWorldPos,
  toroidalDeltaX,
  toroidalDeltaZ,
  toroidalDistance,
  wrapChunkX,
  wrapChunkZ,
} from './biomes';
import { DRIFT_BOTTLE_CATALOG } from './cosmetics';
import { type StillwaterSaveV1, addUnique } from './persistence';
import { CHUNK_SIZE } from './theme';

export type RitualId =
  | 'harmonic_lantern_chain'
  | 'lantern_escort'
  | 'lotus_awakening'
  | 'silent_oar'
  | 'stillness_encounter';

export interface ChimeTimbre {
  id: string;
  name: string;
  requiredStamps: number;
  description: string;
}

export const CHIME_TIMBRES: readonly ChimeTimbre[] = [
  {
    id: 'default_bell',
    name: 'Bronze Water Bell',
    requiredStamps: 0,
    description: 'Warm, balanced bronze bell carried from the boathouse.',
  },
  {
    id: 'bamboo_chime',
    name: 'Bamboo Wind Chime',
    requiredStamps: 3,
    description: 'Hollow, woody resonant timbre unlocked after 3 Keepsake Stamps.',
  },
  {
    id: 'singing_bowl',
    name: 'Tibetan Singing Bowl',
    requiredStamps: 6,
    description: 'Deep sustained metallic tone with rich sub-harmonics unlocked at 6 stamps.',
  },
  {
    id: 'warm_kalimba',
    name: 'Warm Kalimba',
    requiredStamps: 10,
    description: 'Delicate, plucked acoustic tine resonance unlocked at all 10 Keepsake Stamps.',
  },
];

export function getChimeTimbre(id: string): ChimeTimbre {
  return CHIME_TIMBRES.find((timbre) => timbre.id === id) ?? CHIME_TIMBRES[0];
}

/**
 * Evaluates which chime timbres should be unlocked based on collected Keepsake Stamps
 * (`save.journalStamps.length`) and returns any newly unlocked chime IDs.
 */
export function evaluateChimeUnlocks(save: StillwaterSaveV1): string[] {
  const stampCount = save.journalStamps.length;
  const newlyUnlocked: string[] = [];

  for (const timbre of CHIME_TIMBRES) {
    if (stampCount >= timbre.requiredStamps && addUnique(save.unlockedChimes, timbre.id)) {
      newlyUnlocked.push(timbre.id);
    }
  }

  return newlyUnlocked;
}

export interface DriftBottlePlacement {
  bottleId: string;
  biomeId: BiomeId;
  biomeName: string;
  cx: number;
  cz: number;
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
  biomeName: string,
): { cx: number; cz: number; biomeId: BiomeId } {
  if (biomeName === 'Lantern Cove') {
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
 * Deterministically scans the 12x6 torus (`WORLD_MIN_CHUNK_X..WORLD_MAX_CHUNK_X` x
 * `WORLD_MIN_CHUNK_Z..WORLD_MAX_CHUNK_Z`) and assigns each of the 10 Drift Bottles
 * to a canonical chunk of its matching biome, placing the bottle cleanly in open water
 * and setting `(targetX, targetZ)` to the chunk's sanctuary focal point.
 */
export function getDriftBottleSpawnPlan(): DriftBottlePlacement[] {
  const chunksByBiomeName = new Map<string, { cx: number; cz: number; biomeId: BiomeId }[]>();

  for (let cz = WORLD_MIN_CHUNK_Z; cz <= WORLD_MAX_CHUNK_Z; cz++) {
    for (let cx = WORLD_MIN_CHUNK_X; cx <= WORLD_MAX_CHUNK_X; cx++) {
      const biome = getBiomeAt(cx, cz);
      let list = chunksByBiomeName.get(biome.name);
      if (!list) {
        list = [];
        chunksByBiomeName.set(biome.name, list);
      }
      list.push({ cx, cz, biomeId: biome.id });
    }
  }

  const placements: DriftBottlePlacement[] = [];

  for (const bottle of DRIFT_BOTTLE_CATALOG) {
    const candidates = chunksByBiomeName.get(bottle.biomeName);
    if (!candidates || candidates.length === 0) {
      throw new Error(`No chunk found for Drift Bottle biome "${bottle.biomeName}"`);
    }

    const canonical = selectCanonicalChunk(candidates, bottle.biomeName);
    const { cx, cz, biomeId } = canonical;
    const focal = getChunkLanternWorldPos(cx, cz);
    const ox = cx * CHUNK_SIZE;
    const oz = cz * CHUNK_SIZE;
    const span = CHUNK_SIZE - BOTTLE_MARGIN * 2;
    const rng = alea(`drift-bottle:${bottle.id}:${cx},${cz}`);
    const isLanternCove = biomeId === 'lantern_cove';

    let bx = ox + BOTTLE_MARGIN + span * 0.5;
    let bz = oz + BOTTLE_MARGIN + span * 0.5;

    for (let attempt = 0; attempt < 24; attempt++) {
      const candX = ox + BOTTLE_MARGIN + rng() * span;
      const candZ = oz + BOTTLE_MARGIN + rng() * span;
      if (isBottleClear(candX, candZ, focal.x, focal.z, isLanternCove)) {
        bx = candX;
        bz = candZ;
        break;
      }
    }

    // Fallback deterministic placement in the lower-right safe quadrant if random draws collided
    if (!isBottleClear(bx, bz, focal.x, focal.z, isLanternCove)) {
      bx = ox + CHUNK_SIZE - BOTTLE_MARGIN - 40;
      bz = oz + CHUNK_SIZE - BOTTLE_MARGIN - 40;
    }

    placements.push({
      bottleId: bottle.id,
      biomeId,
      biomeName: bottle.biomeName,
      cx,
      cz,
      x: bx,
      z: bz,
      targetX: focal.x,
      targetZ: focal.z,
    });
  }

  return placements;
}

export const COMPASS_GLINT_ANGLE_RAD = (25 * Math.PI) / 180;
export const SPATIAL_BEACON_RANGE = 1.5 * CHUNK_SIZE;

export interface CompassGlintResult {
  aligned: boolean;
  intensity: number;
  dist: number;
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
  const dx = toroidalDeltaX(boatX, targetX);
  const dz = toroidalDeltaZ(boatZ, targetZ);
  const dist = Math.hypot(dx, dz);

  if (dist < 1e-6) {
    return { aligned: true, intensity: 1, dist: 0 };
  }

  const targetAngle = Math.atan2(dz, dx);
  let diff = (targetAngle - boatHeading) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;

  const absAngle = Math.abs(diff);
  const aligned = absAngle <= COMPASS_GLINT_ANGLE_RAD;
  if (!aligned) {
    return { aligned: false, intensity: 0, dist };
  }

  const linear = Math.max(0, 1 - absAngle / COMPASS_GLINT_ANGLE_RAD);
  const intensity = linear * linear * (3 - 2 * linear);
  return { aligned: true, intensity, dist };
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

export interface MissionEventResult {
  completedRituals: RitualId[];
  completedBottles: string[];
  unlockedChimes: string[];
}

export interface BottleCollectionResult {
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

export interface ChimeContext {
  boatX: number;
  boatZ: number;
  biomeId: BiomeId;
  chunkKey?: string;
  sanctuary?: NearbySanctuaryInfo | null;
  sanctuaryRange?: number;
  signatureProp?: NearbySignaturePropInfo | null;
}

export interface ChimeResult extends MissionEventResult {
  awakenedBuds: number;
  lotusProgressed: boolean;
  chainCount: number;
}

export interface MissionStepInput {
  boatX: number;
  boatZ: number;
  speed: number;
  motorActive?: boolean;
  biomeId: BiomeId;
  frogLeaped?: boolean;
  totalFrogsLeaped?: number;
  nearbyProps?: readonly NearbySignaturePropInfo[];
  signatureProp?: NearbySignaturePropInfo | null;
  wishLanterns?: readonly { x: number; z: number }[];
}

interface ChainEntry {
  id: string;
  biomeId: BiomeId;
  timeSec: number;
}

const VALID_BOTTLE_IDS = new Set<string>(DRIFT_BOTTLE_CATALOG.map((b) => b.id));

const HARMONIC_CHAIN_WINDOW_SEC = 60;
const HARMONIC_CHAIN_TARGET = 3;
const ESCORT_RADIUS = 65;
const LOTUS_ALTAR_RADIUS = 155;
const LOTUS_BUD_TARGET = 5;
const SILENT_OAR_DURATION_SEC = 4.5;
const BOARDWALK_WATCHER_DURATION_SEC = 3.0;
const BOARDWALK_WATCHER_RADIUS = 165;
const WIND_CHIME_DURATION_SEC = 2.5;
const WIND_CHIME_RADIUS = 150;
const MIRROR_TORII_RADIUS = 130;
const DEFAULT_SANCTUARY_CHIME_RANGE = 480;

const ESCORT_PROP_BOTTLE_MAP: Partial<
  Record<SignaturePropType, { biomeId: BiomeId; bottleId: string }>
> = {
  offering_rock: { biomeId: 'mossy_shallows', bottleId: 'bottle_03_stones' },
  bell_buoy: { biomeId: 'silver_bend', bottleId: 'bottle_06_downstream' },
  hollow_stump: { biomeId: 'cattail_hollow', bottleId: 'bottle_10_nest' },
};

function createEmptyResult(): MissionEventResult {
  return {
    completedRituals: [],
    completedBottles: [],
    unlockedChimes: [],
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
}

function resolvePropChunkKey(prop: NearbySignaturePropInfo, fallbackChunkKey?: string): string {
  if (prop.chunkKey) return prop.chunkKey;
  if (fallbackChunkKey) return fallbackChunkKey;
  const cx = wrapChunkX(Math.floor(prop.x / CHUNK_SIZE));
  const cz = wrapChunkZ(Math.floor(prop.z / CHUNK_SIZE));
  return `${cx},${cz}`;
}

/**
 * Coordinates all 5 Phase 3 Spatial Rituals, 10 Drift-Bottle Mini-Stories,
 * Keepsake Stamps, and Chime Timbre unlocks with zero fail states and zero time/weather gates.
 */
export class MissionController {
  private elapsedSec = 0;
  private chainEntries: ChainEntry[] = [];
  private lotusBudsByChunk = new Map<string, number>();
  private silentOarTimer = 0;
  private boardwalkWatcherTimer = 0;
  private windChimeTimer = 0;
  private lastTotalFrogsLeaped: number | null = null;
  private pendingFrogLeap = false;

  public resetTransientState(): void {
    this.elapsedSec = 0;
    this.chainEntries = [];
    this.lotusBudsByChunk.clear();
    this.silentOarTimer = 0;
    this.boardwalkWatcherTimer = 0;
    this.windChimeTimer = 0;
    this.lastTotalFrogsLeaped = null;
    this.pendingFrogLeap = false;
  }

  public getElapsedSec(): number {
    return this.elapsedSec;
  }

  public advanceTime(dt: number): void {
    if (!Number.isFinite(dt) || dt <= 0) return;
    this.elapsedSec += dt;
    this.pruneExpiredChain();
  }

  public getHarmonicChainCount(): number {
    this.pruneExpiredChain();
    return this.chainEntries.length;
  }

  public getLotusAwakenedCount(chunkKey: string): number {
    return this.lotusBudsByChunk.get(chunkKey) ?? 0;
  }

  public notifyFrogLeap(): void {
    this.pendingFrogLeap = true;
    this.silentOarTimer = 0;
    this.boardwalkWatcherTimer = 0;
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
   * Marks a Drift-Bottle mini-story complete, awards its Keepsake Stamp, promotes
   * `activeBottleId` to the next uncompleted found bottle, and evaluates Chime unlocks.
   */
  public completeBottle(save: StillwaterSaveV1, bottleId: string): MissionEventResult {
    const result = createEmptyResult();
    if (!VALID_BOTTLE_IDS.has(bottleId)) {
      return result;
    }

    const addedComplete = addUnique(save.bottlesCompleted, bottleId);
    addUnique(save.journalStamps, bottleId);

    if (
      save.activeBottleId === bottleId ||
      (save.activeBottleId !== null && save.bottlesCompleted.includes(save.activeBottleId))
    ) {
      save.activeBottleId =
        save.bottlesFound.find((id) => !save.bottlesCompleted.includes(id)) ?? null;
    }

    if (addedComplete) {
      result.completedBottles.push(bottleId);
    }
    result.unlockedChimes.push(...evaluateChimeUnlocks(save));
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
   * Records a sanctuary ignition/chime for the Harmonic Lantern Chain ritual (60s grace window).
   * Reaching 3 distinct sanctuaries completes `harmonic_lantern_chain`, and also completes
   * `bottle_02_bells` if the chain started or finished inside `lantern_cove`.
   */
  public onSanctuaryLit(
    save: StillwaterSaveV1,
    sanctuaryId: string,
    biomeId: BiomeId,
  ): MissionEventResult {
    const result = createEmptyResult();
    this.pruneExpiredChain();

    const existing = this.chainEntries.find((entry) => entry.id === sanctuaryId);
    if (existing) {
      existing.timeSec = this.elapsedSec;
      return result;
    }

    this.chainEntries.push({
      id: sanctuaryId,
      biomeId,
      timeSec: this.elapsedSec,
    });

    if (this.chainEntries.length >= HARMONIC_CHAIN_TARGET) {
      const startedInLanternCove = this.chainEntries[0].biomeId === 'lantern_cove';
      const finishedInLanternCove =
        this.chainEntries[this.chainEntries.length - 1].biomeId === 'lantern_cove';

      this.completeRitual(save, 'harmonic_lantern_chain', result);
      if (startedInLanternCove || finishedInLanternCove) {
        mergeResults(result, this.completeBottle(save, 'bottle_02_bells'));
      }
      this.chainEntries = [];
    }

    return result;
  }

  /**
   * Handles a boat chime event for Harmonic Lantern Chain, Lotus Awakening (`0..5` buds),
   * and Moonlit Inlet Echo (`bottle_09_echo`).
   */
  public onChime(save: StillwaterSaveV1, ctx: ChimeContext): ChimeResult {
    const result: ChimeResult = {
      ...createEmptyResult(),
      awakenedBuds: 0,
      lotusProgressed: false,
      chainCount: this.getHarmonicChainCount(),
    };

    if (ctx.sanctuary) {
      const range = ctx.sanctuaryRange ?? DEFAULT_SANCTUARY_CHIME_RANGE;
      const dist = toroidalDistance(ctx.boatX, ctx.boatZ, ctx.sanctuary.x, ctx.sanctuary.z);
      if (dist <= range) {
        mergeResults(result, this.onSanctuaryLit(save, ctx.sanctuary.id, ctx.sanctuary.biomeId));
      }
    }

    const prop = ctx.signatureProp;
    if (prop) {
      const dist = toroidalDistance(ctx.boatX, ctx.boatZ, prop.x, prop.z);

      if (
        prop.type === 'giant_lotus_altar' &&
        (prop.biomeId === 'lotus_basin' || ctx.biomeId === 'lotus_basin')
      ) {
        const key = resolvePropChunkKey(prop, ctx.chunkKey);
        let count = this.lotusBudsByChunk.get(key) ?? 0;

        if (dist <= LOTUS_ALTAR_RADIUS && count < LOTUS_BUD_TARGET) {
          count += 1;
          this.lotusBudsByChunk.set(key, count);
          result.lotusProgressed = true;

          if (count >= LOTUS_BUD_TARGET) {
            this.completeRitual(save, 'lotus_awakening', result);
            mergeResults(result, this.completeBottle(save, 'bottle_05_sunrise'));
          }
        }
        result.awakenedBuds = count;
      }

      if (
        prop.type === 'mirror_torii' &&
        (prop.biomeId === 'moonlit_inlet' || ctx.biomeId === 'moonlit_inlet') &&
        dist <= MIRROR_TORII_RADIUS
      ) {
        mergeResults(result, this.completeBottle(save, 'bottle_09_echo'));
      }
    }

    result.chainCount = this.getHarmonicChainCount();
    return result;
  }

  /**
   * Checks whether any floating wish lantern has drifted within `65u` of an escort landmark
   * (`offering_rock`, `bell_buoy`, or `hollow_stump`), completing `lantern_escort` and its bottle.
   */
  public checkLanternEscort(
    save: StillwaterSaveV1,
    wishLanterns: readonly { x: number; z: number }[],
    props: readonly NearbySignaturePropInfo[],
  ): MissionEventResult {
    const result = createEmptyResult();

    for (const prop of props) {
      const spec = ESCORT_PROP_BOTTLE_MAP[prop.type];
      if (!spec || prop.biomeId !== spec.biomeId) continue;

      const delivered = wishLanterns.some(
        (lantern) => toroidalDistance(lantern.x, lantern.z, prop.x, prop.z) <= ESCORT_RADIUS,
      );
      if (delivered) {
        this.completeRitual(save, 'lantern_escort', result);
        mergeResults(result, this.completeBottle(save, spec.bottleId));
      }
    }

    return result;
  }

  /**
   * Records a Stillness Encounter, completing `stillness_encounter` and biome-linked
   * stillness bottle stories (`bottle_04_curtain` in `willow_drift`, `bottle_08_cairn` in `dragonfly_reach`).
   */
  public onStillnessEncounter(
    save: StillwaterSaveV1,
    biomeId: BiomeId,
    nearPropType?: SignaturePropType | null,
  ): MissionEventResult {
    const result = createEmptyResult();
    this.completeRitual(save, 'stillness_encounter', result);

    if (
      biomeId === 'willow_drift' &&
      (nearPropType === 'willow_canopy' || nearPropType === undefined)
    ) {
      mergeResults(result, this.completeBottle(save, 'bottle_04_curtain'));
    }

    if (
      biomeId === 'dragonfly_reach' &&
      (nearPropType === 'sun_cairn' || nearPropType === undefined)
    ) {
      mergeResults(result, this.completeBottle(save, 'bottle_08_cairn'));
    }

    return result;
  }

  /**
   * Advances continuous spatial mission checks (Silent Oar, Quiet Marsh Watcher,
   * Whispering Reeds Flute, and optional wish-lantern escort proximity).
   */
  public step(save: StillwaterSaveV1, input: MissionStepInput, dt: number): MissionEventResult {
    const result = createEmptyResult();
    const stepDt = Number.isFinite(dt) && dt > 0 ? dt : 0;

    this.elapsedSec += stepDt;
    this.pruneExpiredChain();

    let frogStartled = Boolean(input.frogLeaped);
    if (typeof input.totalFrogsLeaped === 'number') {
      if (
        this.lastTotalFrogsLeaped !== null &&
        input.totalFrogsLeaped > this.lastTotalFrogsLeaped
      ) {
        frogStartled = true;
      }
      this.lastTotalFrogsLeaped = input.totalFrogsLeaped;
    }
    if (this.pendingFrogLeap) {
      frogStartled = true;
      this.pendingFrogLeap = false;
    }

    const props: NearbySignaturePropInfo[] = [];
    if (input.nearbyProps) props.push(...input.nearbyProps);
    if (input.signatureProp) props.push(input.signatureProp);

    // 1. Silent Oar (`silent_oar`) and Quiet Marsh Watcher (`bottle_07_watcher`)
    const calmGliding = input.speed >= 3 && input.speed < 25 && !input.motorActive;
    const silentOarBiome =
      input.biomeId === 'mossy_shallows' ||
      input.biomeId === 'quiet_marsh' ||
      input.biomeId === 'cattail_hollow';

    if (frogStartled || !calmGliding || !silentOarBiome) {
      this.silentOarTimer = 0;
    } else {
      this.silentOarTimer += stepDt;
      if (this.silentOarTimer >= SILENT_OAR_DURATION_SEC) {
        this.completeRitual(save, 'silent_oar', result);
      }
    }

    const nearBoardwalk =
      input.biomeId === 'quiet_marsh' &&
      props.some(
        (p) =>
          p.type === 'ruined_boardwalk' &&
          p.biomeId === 'quiet_marsh' &&
          toroidalDistance(input.boatX, input.boatZ, p.x, p.z) <= BOARDWALK_WATCHER_RADIUS,
      );

    if (frogStartled || !calmGliding || !nearBoardwalk) {
      this.boardwalkWatcherTimer = 0;
    } else {
      this.boardwalkWatcherTimer += stepDt;
      if (this.boardwalkWatcherTimer >= BOARDWALK_WATCHER_DURATION_SEC) {
        mergeResults(result, this.completeBottle(save, 'bottle_07_watcher'));
      }
    }

    // 2. Whispering Reeds Flute (`bottle_01_flute`)
    const gentlePassage = input.speed >= 0 && input.speed < 40;
    const nearWindPost =
      input.biomeId === 'whispering_reeds' &&
      props.some(
        (p) =>
          p.type === 'wind_chime_post' &&
          p.biomeId === 'whispering_reeds' &&
          toroidalDistance(input.boatX, input.boatZ, p.x, p.z) <= WIND_CHIME_RADIUS,
      );

    if (!gentlePassage || !nearWindPost) {
      this.windChimeTimer = 0;
    } else {
      this.windChimeTimer += stepDt;
      if (this.windChimeTimer >= WIND_CHIME_DURATION_SEC) {
        mergeResults(result, this.completeBottle(save, 'bottle_01_flute'));
      }
    }

    // 3. Wish-lantern escort checks when lanterns & props are supplied
    if (input.wishLanterns && input.wishLanterns.length > 0 && props.length > 0) {
      mergeResults(result, this.checkLanternEscort(save, input.wishLanterns, props));
    }

    return result;
  }

  private pruneExpiredChain(): void {
    if (this.chainEntries.length === 0) return;
    const lastTime = this.chainEntries[this.chainEntries.length - 1].timeSec;
    if (this.elapsedSec - lastTime > HARMONIC_CHAIN_WINDOW_SEC) {
      this.chainEntries = [];
    }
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
