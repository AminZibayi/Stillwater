import { WorldView } from './render/world/worldView';

export {
  BOATHOUSE_LAYOUT,
  type ChunkRange,
  type ChunkStreamView,
  type ChunkStreamWindow,
  type ChunkTopology,
  SIGNATURE_PROP_PHYSICS,
  computeChunkCoverage,
  computeChunkStreamWindow,
  resolveChunkTopology,
} from './sim/world/chunkTopology';

export type {
  BiomeSignatureProp,
  Dragonfly,
  DriftBottleActor,
  DriftBottlePickupState,
  DriftingLeaf,
  FireflyAnchor,
  FrogState,
  GoldenKoiVisitor,
  HeronPuzzlePhase,
  HeronPuzzleState,
  Island,
  LilyPad,
  MooringPier,
  MooringPierInfo,
  PondChunk,
  PondFish,
  ReedCluster,
  StoneLantern,
  WishLantern,
  WorldCallbacks,
  WorldFrameOptions,
} from './render/world/worldTypes';

export { computeBottleHeave, resolveBottleVisualVariant } from './render/world/proceduralArt';

/**
 * Public world facade. The scene implementation lives in `WorldView`; callers keep using
 * `PondWorld` while the world is decomposed further into simulation and view modules.
 */
export class PondWorld extends WorldView {}
