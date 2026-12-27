import { addUnique } from '@/core/math';
import type { StillwaterSaveV1 } from '@/core/saveTypes';
import type { BiomeId } from './biomes';

export type CostumeId =
  | 'classic_rower'
  | 'rainfarer_slicker'
  | 'dawn_naturalist'
  | 'lantern_keeper'
  | 'autumn_wanderer'
  | 'lotus_weaver'
  | 'moonlit_robe';

export type BoatSkinId =
  | 'terracotta_skiff'
  | 'cedar_brass_skiff'
  | 'birchbark_canoe'
  | 'lotus_barge'
  | 'paper_folded_skiff'
  | 'willow_drift_skiff'
  | 'midnight_lacquer';

export type JournalNoteId =
  | 'whispering_reeds'
  | 'lantern_cove'
  | 'mossy_shallows'
  | 'willow_drift'
  | 'lotus_basin'
  | 'silver_bend'
  | 'quiet_marsh'
  | 'dragonfly_reach'
  | 'moonlit_inlet'
  | 'cattail_hollow'
  | 'breeze_reeds'
  | 'morning_chorus'
  | 'lantern_tide'
  | 'raindrop_sanctuary'
  | 'starlight_mirror'
  | 'silver_mist_veil';

export type BottleId =
  | 'bottle_01_flute'
  | 'bottle_02_bells'
  | 'bottle_03_stones'
  | 'bottle_04_curtain'
  | 'bottle_05_sunrise'
  | 'bottle_06_downstream'
  | 'bottle_07_watcher'
  | 'bottle_08_cairn'
  | 'bottle_09_echo'
  | 'bottle_10_nest';

type BottleArcId = 'arc_1' | 'arc_2' | 'arc_3' | 'finale';
type BottleVoiceId = 'nora' | 'soren_mina' | 'idris' | 'all';

type PondArtId =
  | 'silent_oar'
  | 'stillness_encounter'
  | 'lotus_awakening'
  | 'harmonic_lantern_chain'
  | 'current_dance';

export type CostumeHeadStyle =
  | 'none'
  | 'rain_hood'
  | 'straw_hat'
  | 'ribbed_beanie'
  | 'lotus_blossom';

export type CostumeTorsoStyle =
  | 'sweater'
  | 'storm_collar'
  | 'field_vest'
  | 'capelet_scarf'
  | 'knit_cowl'
  | 'open_vest'
  | 'wide_mantle';

export interface RowerCostume {
  id: CostumeId;
  isDefault: boolean;
  palette: {
    torso: number;
    torsoFar: number;
    accent: number;
    trim: number;
    hat?: number;
    hatAccent?: number;
  };
  headStyle: CostumeHeadStyle;
  torsoStyle: CostumeTorsoStyle;
  nightRimBoost?: boolean;
  checkUnlock: (save: StillwaterSaveV1) => boolean;
}

export type BoatHullStyle =
  | 'classic'
  | 'brass_trim'
  | 'birchbark'
  | 'lotus_barge'
  | 'origami'
  | 'willow_sprigs'
  | 'midnight_lacquer';

export interface BoatSkin {
  id: BoatSkinId;
  isDefault: boolean;
  palette: {
    hull: number;
    interior: number;
    rim: number;
    bench: number;
    oar: number;
    seam: number;
    accent: number;
  };
  hullStyle: BoatHullStyle;
  ambientWarmth?: number;
  checkUnlock: (save: StillwaterSaveV1) => boolean;
}

type JournalNoteEntry =
  | {
      id: JournalNoteId;
      kind: 'biome';
      image: string;
      biomeId: BiomeId;
    }
  | {
      id: JournalNoteId;
      kind: 'phenomenon';
      image: string;
    };

interface DriftBottleEntry {
  id: BottleId;
  number: string;
  biomeId: BiomeId;
  arc: BottleArcId;
  voice: BottleVoiceId;
  stampImage: string;
  postcardBg: string;
}

interface PondArtEntry {
  id: PondArtId;
  image: string;
  finite: boolean;
}

export const COSTUMES: RowerCostume[] = [
  {
    id: 'classic_rower',
    isDefault: true,
    palette: {
      torso: 0x4f769d,
      torsoFar: 0x416385,
      accent: 0xeeece2,
      trim: 0xd9d6ca,
    },
    headStyle: 'none',
    torsoStyle: 'sweater',
    checkUnlock: () => true,
  },
  {
    id: 'rainfarer_slicker',
    isDefault: false,
    palette: {
      torso: 0x345242,
      torsoFar: 0x263d31,
      accent: 0xd8b25c,
      trim: 0xc89e48,
      hat: 0xe2c478,
      hatAccent: 0x345242,
    },
    headStyle: 'rain_hood',
    torsoStyle: 'storm_collar',
    checkUnlock: (save) => save.stats.rainRowingSec >= 300 && save.stats.rainFishBreached >= 3,
  },
  {
    id: 'dawn_naturalist',
    isDefault: false,
    palette: {
      torso: 0x5a7d5e,
      torsoFar: 0x47654b,
      accent: 0xe6d3a3,
      trim: 0xc2ab76,
      hat: 0xe6d3a3,
      hatAccent: 0x5a7d5e,
    },
    headStyle: 'straw_hat',
    torsoStyle: 'field_vest',
    checkUnlock: (save) => save.discoveredBiomes.length + save.journalSightings.length >= 5,
  },
  {
    id: 'lantern_keeper',
    isDefault: false,
    palette: {
      torso: 0x2c3558,
      torsoFar: 0x222945,
      accent: 0xf0b85a,
      trim: 0xd89c42,
    },
    headStyle: 'none',
    torsoStyle: 'capelet_scarf',
    checkUnlock: (save) => save.litSanctuaries.length >= 15 || save.completedRituals.length >= 3,
  },
  {
    id: 'autumn_wanderer',
    isDefault: false,
    palette: {
      torso: 0x6e665e,
      torsoFar: 0x524c46,
      accent: 0xc85442,
      trim: 0xd8d6ce,
      hat: 0xeeece2,
      hatAccent: 0x6ea896,
    },
    headStyle: 'ribbed_beanie',
    torsoStyle: 'knit_cowl',
    checkUnlock: (save) => save.bottlesCompleted.length >= 3,
  },
  {
    id: 'lotus_weaver',
    isDefault: false,
    palette: {
      torso: 0x7b9c88,
      torsoFar: 0x62806e,
      accent: 0xe8b4bc,
      trim: 0xeeece2,
      hat: 0xe8b4bc,
      hatAccent: 0xf0cb68,
    },
    headStyle: 'lotus_blossom',
    torsoStyle: 'open_vest',
    checkUnlock: (save) =>
      save.completedRituals.includes('lotus_awakening') ||
      (save.discoveredBiomes.includes('lotus_basin') && save.litSanctuaries.length >= 4),
  },
  {
    id: 'moonlit_robe',
    isDefault: false,
    palette: {
      torso: 0xdcdfe4,
      torsoFar: 0xbac0ca,
      accent: 0xf4e2b8,
      trim: 0xd9cfb4,
    },
    headStyle: 'none',
    torsoStyle: 'wide_mantle',
    nightRimBoost: true,
    checkUnlock: (save) =>
      save.journalSightings.includes('starlight_mirror') ||
      (save.discoveredBiomes.includes('moonlit_inlet') && save.stats.totalStillnessSec >= 60),
  },
];

export const BOAT_SKINS: BoatSkin[] = [
  {
    id: 'terracotta_skiff',
    isDefault: true,
    palette: {
      hull: 0xb98554,
      interior: 0x5d3d28,
      rim: 0xebd8b4,
      bench: 0x9b6b43,
      oar: 0xd4a46a,
      seam: 0x3b2214,
      accent: 0xb84635,
    },
    hullStyle: 'classic',
    checkUnlock: () => true,
  },
  {
    id: 'cedar_brass_skiff',
    isDefault: false,
    palette: {
      hull: 0x3b3d40,
      interior: 0x3b3530,
      rim: 0xd8a85e,
      bench: 0x7c5a3c,
      oar: 0xc9b46e,
      seam: 0x1e2226,
      accent: 0xc88d48,
    },
    hullStyle: 'brass_trim',
    ambientWarmth: 0.16,
    checkUnlock: (save) => save.litSanctuaries.length >= 10,
  },
  {
    id: 'birchbark_canoe',
    isDefault: false,
    palette: {
      hull: 0xc4b9a6,
      interior: 0x6f6457,
      rim: 0xe8c468,
      bench: 0x8a7b69,
      oar: 0xd6cbb6,
      seam: 0x4a4035,
      accent: 0xf2cd66,
    },
    hullStyle: 'birchbark',
    checkUnlock: (save) => save.discoveredBiomes.length >= 10,
  },
  {
    id: 'lotus_barge',
    isDefault: false,
    palette: {
      hull: 0x3b6960,
      interior: 0x24423c,
      rim: 0xedd082,
      bench: 0x5c4c34,
      oar: 0xc9b87a,
      seam: 0x22403a,
      accent: 0xf0bac4,
    },
    hullStyle: 'lotus_barge',
    ambientWarmth: 0.28,
    checkUnlock: (save) => save.stats.wishLanternsReleased >= 10,
  },
  {
    id: 'paper_folded_skiff',
    isDefault: false,
    palette: {
      hull: 0xf5f0e4,
      interior: 0xd9d2c3,
      rim: 0xc4bfb0,
      bench: 0xcbc3b2,
      oar: 0xded4be,
      seam: 0x8f887b,
      accent: 0xb83c32,
    },
    hullStyle: 'origami',
    checkUnlock: (save) => save.bottlesCompleted.length >= 5,
  },
  {
    id: 'willow_drift_skiff',
    isDefault: false,
    palette: {
      hull: 0x6ea374,
      interior: 0x527a5b,
      rim: 0xa8d49c,
      bench: 0x8c7352,
      oar: 0x8fb37d,
      seam: 0x3b634a,
      accent: 0xdbf7f5,
    },
    hullStyle: 'willow_sprigs',
    checkUnlock: (save) =>
      save.stats.totalStillnessSec >= 30 && save.discoveredBiomes.includes('willow_drift'),
  },
  {
    id: 'midnight_lacquer',
    isDefault: false,
    palette: {
      hull: 0x1b263b,
      interior: 0x151d2b,
      rim: 0xd2e2f5,
      bench: 0x2a354a,
      oar: 0x2a354a,
      seam: 0x587196,
      accent: 0xf2d072,
    },
    hullStyle: 'midnight_lacquer',
    checkUnlock: (save) =>
      save.discoveredBiomes.includes('moonlit_inlet') && save.litSanctuaries.length >= 6,
  },
];

const COSTUME_MAP = new Map<string, RowerCostume>(COSTUMES.map((c) => [c.id, c]));
const BOAT_SKIN_MAP = new Map<string, BoatSkin>(BOAT_SKINS.map((s) => [s.id, s]));

export function getCostume(id: string): RowerCostume {
  return COSTUME_MAP.get(id) ?? COSTUMES[0];
}

export function getBoatSkin(id: string): BoatSkin {
  return BOAT_SKIN_MAP.get(id) ?? BOAT_SKINS[0];
}

export function evaluateCosmeticUnlocks(save: StillwaterSaveV1): {
  newCostumes: RowerCostume[];
  newSkins: BoatSkin[];
} {
  const newCostumes: RowerCostume[] = [];
  const newSkins: BoatSkin[] = [];

  for (const costume of COSTUMES) {
    if (costume.isDefault || costume.checkUnlock(save)) {
      if (addUnique(save.unlockedCostumes, costume.id) && !costume.isDefault) {
        newCostumes.push(costume);
      }
    }
  }

  for (const skin of BOAT_SKINS) {
    if (skin.isDefault || skin.checkUnlock(save)) {
      if (addUnique(save.unlockedBoatSkins, skin.id) && !skin.isDefault) {
        newSkins.push(skin);
      }
    }
  }

  return { newCostumes, newSkins };
}

export const QUIET_LAUNCH_MILESTONES = {
  sanctuaries: 15,
  completedBottles: 3,
} as const;

export function canUnlockQuietLaunch(save: StillwaterSaveV1): boolean {
  return (
    save.litSanctuaries.length >= QUIET_LAUNCH_MILESTONES.sanctuaries &&
    save.bottlesCompleted.length >= QUIET_LAUNCH_MILESTONES.completedBottles
  );
}

/**
 * Evaluates late-game Boathouse restoration & Quiet Launch vessel unlock.
 * Returns true strictly when newly unlocked.
 */
export function evaluateQuietLaunchUnlock(save: StillwaterSaveV1): boolean {
  if (!canUnlockQuietLaunch(save)) return false;
  const newlyUnlocked = !save.quietLaunchUnlocked || !save.boathouseRestored;
  save.boathouseRestored = true;
  save.quietLaunchUnlocked = true;
  return newlyUnlocked;
}

export const JOURNAL_NOTES: JournalNoteEntry[] = [
  {
    id: 'whispering_reeds',
    kind: 'biome',
    biomeId: 'whispering_reeds',
    image: '/assets/journal/01_whispering_reeds.png',
  },
  {
    id: 'lantern_cove',
    kind: 'biome',
    biomeId: 'lantern_cove',
    image: '/assets/journal/02_lantern_cove.png',
  },
  {
    id: 'mossy_shallows',
    kind: 'biome',
    biomeId: 'mossy_shallows',
    image: '/assets/journal/03_mossy_shallows.png',
  },
  {
    id: 'willow_drift',
    kind: 'biome',
    biomeId: 'willow_drift',
    image: '/assets/journal/04_willow_drift.png',
  },
  {
    id: 'lotus_basin',
    kind: 'biome',
    biomeId: 'lotus_basin',
    image: '/assets/journal/05_lotus_basin.png',
  },
  {
    id: 'silver_bend',
    kind: 'biome',
    biomeId: 'silver_bend',
    image: '/assets/journal/06_silver_bend.png',
  },
  {
    id: 'quiet_marsh',
    kind: 'biome',
    biomeId: 'quiet_marsh',
    image: '/assets/journal/07_quiet_marsh.png',
  },
  {
    id: 'dragonfly_reach',
    kind: 'biome',
    biomeId: 'dragonfly_reach',
    image: '/assets/journal/08_dragonfly_reach.png',
  },
  {
    id: 'moonlit_inlet',
    kind: 'biome',
    biomeId: 'moonlit_inlet',
    image: '/assets/journal/09_moonlit_inlet.png',
  },
  {
    id: 'cattail_hollow',
    kind: 'biome',
    biomeId: 'cattail_hollow',
    image: '/assets/journal/10_cattail_hollow.png',
  },
  {
    id: 'breeze_reeds',
    kind: 'phenomenon',
    image: '/assets/journal/11_breeze_reeds.png',
  },
  {
    id: 'morning_chorus',
    kind: 'phenomenon',
    image: '/assets/journal/12_morning_chorus.png',
  },
  {
    id: 'lantern_tide',
    kind: 'phenomenon',
    image: '/assets/journal/13_lantern_tide.png',
  },
  {
    id: 'raindrop_sanctuary',
    kind: 'phenomenon',
    image: '/assets/journal/14_raindrop_sanctuary.png',
  },
  {
    id: 'starlight_mirror',
    kind: 'phenomenon',
    image: '/assets/journal/15_starlight_mirror.png',
  },
  {
    id: 'silver_mist_veil',
    kind: 'phenomenon',
    image: '/assets/journal/14_silver_mist.png',
  },
];

export const DRIFT_BOTTLE_CATALOG: DriftBottleEntry[] = [
  {
    id: 'bottle_01_flute',
    number: '01',
    biomeId: 'whispering_reeds',
    arc: 'arc_1',
    voice: 'nora',
    stampImage: '/assets/stamps/01_tied_reed_flute.png',
    postcardBg: '/assets/postcards/01_cream_linen.png',
  },
  {
    id: 'bottle_06_downstream',
    number: '02',
    biomeId: 'silver_bend',
    arc: 'arc_1',
    voice: 'nora',
    stampImage: '/assets/stamps/06_brass_river_buoy.png',
    postcardBg: '/assets/postcards/03_seasalt_mist.png',
  },
  {
    id: 'bottle_09_echo',
    number: '03',
    biomeId: 'moonlit_inlet',
    arc: 'arc_1',
    voice: 'nora',
    stampImage: '/assets/stamps/09_crescent_torii.png',
    postcardBg: '/assets/postcards/04_dusk_amber.png',
  },
  {
    id: 'bottle_03_stones',
    number: '04',
    biomeId: 'mossy_shallows',
    arc: 'arc_2',
    voice: 'soren_mina',
    stampImage: '/assets/stamps/03_moss_stone_candle.png',
    postcardBg: '/assets/postcards/02_dawn_blush.png',
  },
  {
    id: 'bottle_10_nest',
    number: '05',
    biomeId: 'cattail_hollow',
    arc: 'arc_2',
    voice: 'soren_mina',
    stampImage: '/assets/stamps/10_woven_reed_nest.png',
    postcardBg: '/assets/postcards/04_dusk_amber.png',
  },
  {
    id: 'bottle_04_curtain',
    number: '06',
    biomeId: 'willow_drift',
    arc: 'arc_2',
    voice: 'soren_mina',
    stampImage: '/assets/stamps/04_weeping_willow_frond.png',
    postcardBg: '/assets/postcards/03_seasalt_mist.png',
  },
  {
    id: 'bottle_07_watcher',
    number: '07',
    biomeId: 'quiet_marsh',
    arc: 'arc_3',
    voice: 'idris',
    stampImage: '/assets/stamps/07_wading_heron.png',
    postcardBg: '/assets/postcards/01_cream_linen.png',
  },
  {
    id: 'bottle_08_cairn',
    number: '08',
    biomeId: 'dragonfly_reach',
    arc: 'arc_3',
    voice: 'idris',
    stampImage: '/assets/stamps/08_azure_dragonfly.png',
    postcardBg: '/assets/postcards/03_seasalt_mist.png',
  },
  {
    id: 'bottle_05_sunrise',
    number: '09',
    biomeId: 'lotus_basin',
    arc: 'arc_3',
    voice: 'idris',
    stampImage: '/assets/stamps/05_open_white_lotus.png',
    postcardBg: '/assets/postcards/02_dawn_blush.png',
  },
  {
    id: 'bottle_02_bells',
    number: '10',
    biomeId: 'lantern_cove',
    arc: 'finale',
    voice: 'all',
    stampImage: '/assets/stamps/02_three_flame_crest.png',
    postcardBg: '/assets/postcards/04_dusk_amber.png',
  },
];

export const ARC_BOTTLE_IDS: Readonly<Record<BottleArcId, readonly BottleId[]>> = {
  arc_1: ['bottle_01_flute', 'bottle_06_downstream', 'bottle_09_echo'],
  arc_2: ['bottle_03_stones', 'bottle_10_nest', 'bottle_04_curtain'],
  arc_3: ['bottle_07_watcher', 'bottle_08_cairn', 'bottle_05_sunrise'],
  finale: ['bottle_02_bells'],
};

export const POND_ARTS_CATALOG: PondArtEntry[] = [
  { id: 'silent_oar', image: '/assets/rituals/01_silent_oar.png', finite: false },
  { id: 'stillness_encounter', image: '/assets/rituals/02_still_water.png', finite: false },
  { id: 'lotus_awakening', image: '/assets/rituals/03_lotus_awakening.png', finite: true },
  { id: 'harmonic_lantern_chain', image: '/assets/rituals/04_lantern_chain.png', finite: false },
  { id: 'current_dance', image: '/assets/rituals/05_current_dance.png', finite: false },
];
