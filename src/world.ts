import { WorldView } from './render/world/worldView';

export {
  BOATHOUSE_LAYOUT,
  SIGNATURE_PROP_PHYSICS,
  computeChunkCoverage,
  computeChunkStreamWindow,
  resolveChunkTopology,
} from './sim/world/chunkTopology';

export type { WorldCallbacks } from './render/world/worldTypes';

export { computeBottleHeave, resolveBottleVisualVariant } from './render/world/proceduralArt';

/**
 * Public world facade. The scene implementation lives in `WorldView`; callers keep using
 * `PondWorld` while the world is decomposed further into simulation and view modules.
 */
export class PondWorld extends WorldView {}
