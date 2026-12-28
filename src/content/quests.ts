import type { StillwaterSaveV1 } from '@/core/saveTypes';
import {
  type BiomeId,
  type ShrineActType,
  WISH_LANTERN_UNLOCK_SANCTUARIES,
  getBiomeAt,
  getBiomeShrineAct,
  getWaterAwakeningThreshold,
  wrapChunkX,
  wrapChunkZ,
} from './biomes';
import { type BottleId, DRIFT_BOTTLE_CATALOG } from './cosmetics';

/**
 * Re-exports the single Wish Lantern threshold from `biomes.ts` so UI onboarding
 * stays locked to world pacing rules.
 */
export const WISH_LANTERN_UNLOCK_LIT_THRESHOLD = WISH_LANTERN_UNLOCK_SANCTUARIES;

const SANCTUARY_KEY_RE = /^lan:(-?\d+),(-?\d+)$/;
const KNOWN_BOTTLE_IDS = new Set<string>(DRIFT_BOTTLE_CATALOG.map((bottle) => bottle.id));

export type AmbientQuestKind = 'onboarding' | 'encounter';

export type AmbientQuestId =
  | 'onboard_row'
  | 'onboard_first_shrine'
  | 'onboard_ring_bell'
  | 'onboard_light_cove'
  | 'onboard_return_boathouse'
  | 'onboard_awaken_cove'
  | 'onboard_find_first_bottle'
  | 'onboard_follow_bottle'
  | 'onboard_visit_sundial'
  | 'encounter_track_bottle'
  | 'encounter_awaken_water';

export interface AmbientQuestState {
  id: AmbientQuestId;
  kind: AmbientQuestKind;
  biomeId?: BiomeId;
  bottleId?: BottleId;
  shrineAct?: ShrineActType;
  progress?: number;
  total?: number;
  hasTouchCopy?: boolean;
}

interface AmbientQuestInput {
  save: Pick<
    StillwaterSaveV1,
    | 'onboardingReleased'
    | 'tools'
    | 'litSanctuaries'
    | 'awakenedWaters'
    | 'bottlesFound'
    | 'activeBottleId'
  >;
  /** True once the player has rowed manually past the Stage 0 threshold (~150u). */
  rowedEnough?: boolean;
  currentBiomeId?: BiomeId | null;
  /** True when a bottom world-instrument whisper (Sundial / Weather-Vane) is already visible. */
  worldInstrumentNearby?: boolean;
  /** Optional precomputed lit-shrine count for `currentBiomeId`. */
  currentBiomeLitCount?: number;
  /** Optional precomputed lit-shrine count for `lantern_cove`. */
  lanternCoveLitCount?: number;
  /** Progress (`0..3`) through the Whispering Reeds bamboo chime post puzzle. */
  reedPostStage?: number;
}

function isKnownBottleId(id: string | null): id is BottleId {
  return id !== null && KNOWN_BOTTLE_IDS.has(id);
}

/** Counts deduplicated lit shrines whose wrapped chunk coordinates belong to `biomeId`. */
export function countLitSanctuariesInBiome(
  litSanctuaries: readonly string[],
  biomeId: BiomeId,
): number {
  const seen = new Set<string>();
  let count = 0;
  for (const entry of litSanctuaries) {
    const match = SANCTUARY_KEY_RE.exec(entry);
    if (!match) continue;
    const cx = wrapChunkX(Number.parseInt(match[1], 10) || 0);
    const cz = wrapChunkZ(Number.parseInt(match[2], 10) || 0);
    const key = `lan:${cx},${cz}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (getBiomeAt(cx, cz).id === biomeId) {
      count++;
    }
  }
  return count;
}

/**
 * Resolves the single calm ambient objective shown in the HUD tracker.
 * - While onboarding is unreleased, surfaces one diegetic step at a time.
 * - Once onboarding is released, returns `null` when idle and fills softly only
 *   during active world encounters (tracked bottle or unawakened Water).
 */
export function resolveAmbientQuest(input: AmbientQuestInput): AmbientQuestState | null {
  const { save, currentBiomeId, worldInstrumentNearby = false } = input;

  if (!save.onboardingReleased) {
    const autoDriftUnlocked = Boolean((save.tools as { autoDrift?: boolean }).autoDrift);
    if (!save.tools.waterBell) {
      if (save.litSanctuaries.length === 0 && !autoDriftUnlocked && !input.rowedEnough) {
        return {
          id: 'onboard_row',
          kind: 'onboarding',
          hasTouchCopy: true,
        };
      }
      return {
        id: 'onboard_first_shrine',
        kind: 'onboarding',
        biomeId: 'lantern_cove',
      };
    }
    if (save.litSanctuaries.length === 0) {
      return {
        id: 'onboard_ring_bell',
        kind: 'onboarding',
        biomeId: 'lantern_cove',
        shrineAct: 'acoustic',
        hasTouchCopy: true,
      };
    }
    if (!save.tools.wishLanterns) {
      if (save.litSanctuaries.length >= WISH_LANTERN_UNLOCK_LIT_THRESHOLD) {
        return {
          id: 'onboard_return_boathouse',
          kind: 'onboarding',
          biomeId: 'lantern_cove',
        };
      }
      return {
        id: 'onboard_light_cove',
        kind: 'onboarding',
        biomeId: 'lantern_cove',
        progress: save.litSanctuaries.length,
        total: WISH_LANTERN_UNLOCK_LIT_THRESHOLD,
      };
    }
    if (!save.awakenedWaters.includes('lantern_cove')) {
      const total = getWaterAwakeningThreshold('lantern_cove');
      const coveLit =
        input.lanternCoveLitCount ??
        countLitSanctuariesInBiome(save.litSanctuaries, 'lantern_cove');
      return {
        id: 'onboard_awaken_cove',
        kind: 'onboarding',
        biomeId: 'lantern_cove',
        progress: Math.min(total, coveLit),
        total,
      };
    }
    if (save.bottlesFound.length === 0) {
      return {
        id: 'onboard_find_first_bottle',
        kind: 'onboarding',
        biomeId: 'whispering_reeds',
        bottleId: 'bottle_01_flute',
      };
    }
    if (isKnownBottleId(save.activeBottleId)) {
      const reedStage =
        save.activeBottleId === 'bottle_01_flute' ? Math.max(0, input.reedPostStage ?? 0) : 0;
      if (reedStage >= 3) {
        return {
          id: 'onboard_follow_bottle',
          kind: 'onboarding',
          bottleId: save.activeBottleId,
          shrineAct: 'acoustic',
          progress: 3,
          total: 3,
          hasTouchCopy: true,
        };
      }
      return {
        id: 'onboard_follow_bottle',
        kind: 'onboarding',
        bottleId: save.activeBottleId,
        ...(reedStage > 0 ? { progress: reedStage, total: 3 } : {}),
      };
    }
    if (worldInstrumentNearby) {
      return null;
    }
    return {
      id: 'onboard_visit_sundial',
      kind: 'onboarding',
    };
  }

  // Post-onboarding: quiet and empty unless a world encounter is active.
  if (isKnownBottleId(save.activeBottleId)) {
    const reedStage =
      save.activeBottleId === 'bottle_01_flute' ? Math.max(0, input.reedPostStage ?? 0) : 0;
    if (reedStage >= 3) {
      return {
        id: 'encounter_track_bottle',
        kind: 'encounter',
        bottleId: save.activeBottleId,
        shrineAct: 'acoustic',
        progress: 3,
        total: 3,
        hasTouchCopy: true,
      };
    }
    return {
      id: 'encounter_track_bottle',
      kind: 'encounter',
      bottleId: save.activeBottleId,
      ...(reedStage > 0 ? { progress: reedStage, total: 3 } : {}),
    };
  }
  if (worldInstrumentNearby) {
    return null;
  }
  if (currentBiomeId && !save.awakenedWaters.includes(currentBiomeId)) {
    const total = getWaterAwakeningThreshold(currentBiomeId);
    const biomeLit =
      input.currentBiomeLitCount ?? countLitSanctuariesInBiome(save.litSanctuaries, currentBiomeId);
    return {
      id: 'encounter_awaken_water',
      kind: 'encounter',
      biomeId: currentBiomeId,
      shrineAct: getBiomeShrineAct(currentBiomeId),
      progress: Math.min(total, biomeLit),
      total,
    };
  }
  return null;
}
