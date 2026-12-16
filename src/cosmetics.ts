import { type StillwaterSaveV1, addUnique } from './persistence';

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
  id: string;
  name: string;
  tagline: string;
  unlockClue: string;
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
  id: string;
  name: string;
  tagline: string;
  unlockClue: string;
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

export interface JournalNoteEntry {
  id: string;
  kind: 'biome' | 'phenomenon';
  title: string;
  subtitle: string;
  image: string;
  note: string;
  clue: string;
  biomeName?: string;
}

export interface DriftBottleEntry {
  id: string;
  number: string;
  biomeName: string;
  title: string;
  postcardNote: string;
  objectiveHint: string;
  stampName: string;
  stampImage: string;
  postcardBg: string;
}

export const COSTUMES: RowerCostume[] = [
  {
    id: 'classic_rower',
    name: 'Classic Rower',
    tagline: 'Slate-blue knit & cream wool',
    unlockClue: 'Always ready at the boathouse.',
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
    name: 'Rainfarer Slicker',
    tagline: 'Ochre waxed hood & storm collar',
    unlockClue: 'Row 5 min in active Rain and witness 3 breaching fish in rain.',
    isDefault: false,
    palette: {
      torso: 0xd8a43a,
      torsoFar: 0xb6862a,
      accent: 0x24384d,
      trim: 0xeeece2,
      hat: 0xd8a43a,
      hatAccent: 0x24384d,
    },
    headStyle: 'rain_hood',
    torsoStyle: 'storm_collar',
    checkUnlock: (save) => save.stats.rainRowingSec >= 300 && save.stats.rainFishBreached >= 3,
  },
  {
    id: 'dawn_naturalist',
    name: 'Dawn Naturalist',
    tagline: 'Moss field vest & woven straw sunhat',
    unlockClue: 'Record 5 Field Journal entries across biomes & phenomena.',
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
    name: 'Lantern Keeper',
    tagline: 'Indigo cloak & trailing amber scarf',
    unlockClue: 'Rekindle 15 Stone Sanctuaries or complete 3 Spatial Rituals.',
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
    name: 'Autumn Wanderer',
    tagline: 'Rust wool knit & ribbed beanie',
    unlockClue: 'Complete 3 Drift-Bottle stories.',
    isDefault: false,
    palette: {
      torso: 0xb5583b,
      torsoFar: 0x94442c,
      accent: 0xe8dfce,
      trim: 0xd0c4ae,
      hat: 0xb5583b,
      hatAccent: 0xe8dfce,
    },
    headStyle: 'ribbed_beanie',
    torsoStyle: 'knit_cowl',
    checkUnlock: (save) => save.bottlesCompleted.length >= 3,
  },
  {
    id: 'lotus_weaver',
    name: 'Lotus Weaver',
    tagline: 'Sage vest & tucked lotus blossom',
    unlockClue: 'Discover Lotus Basin and awaken 4 Stone Sanctuaries.',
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
      (save.discoveredBiomes.includes('Lotus Basin') && save.litSanctuaries.length >= 4),
  },
  {
    id: 'moonlit_robe',
    name: 'Moonlit Robe',
    tagline: 'Silver-cream wide-sleeve mantle',
    unlockClue: 'Discover Moonlit Inlet and rest in stillness for 60s.',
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
      (save.discoveredBiomes.includes('Moonlit Inlet') && save.stats.totalStillnessSec >= 60),
  },
];

export const BOAT_SKINS: BoatSkin[] = [
  {
    id: 'terracotta_skiff',
    name: 'Terracotta Skiff',
    tagline: 'Classic curved oak & terracotta hull',
    unlockClue: 'Your trusted first craft.',
    isDefault: true,
    palette: {
      hull: 0xc97250,
      interior: 0x895639,
      rim: 0xe8b59a,
      bench: 0xa26b48,
      oar: 0xcf9a66,
      seam: 0x6c331e,
      accent: 0xe8b59a,
    },
    hullStyle: 'classic',
    checkUnlock: () => true,
  },
  {
    id: 'cedar_brass_skiff',
    name: 'Cedar & Brass Skiff',
    tagline: 'Walnut-cedar planks & brass gunwale',
    unlockClue: 'Rekindle 10 Stone Sanctuaries.',
    isDefault: false,
    palette: {
      hull: 0x6e3f28,
      interior: 0x4d2b1b,
      rim: 0xd8a852,
      bench: 0x7c4b30,
      oar: 0x8c583a,
      seam: 0x3b1f12,
      accent: 0xd8a852,
    },
    hullStyle: 'brass_trim',
    checkUnlock: (save) => save.litSanctuaries.length >= 10,
  },
  {
    id: 'birchbark_canoe',
    name: 'Birchbark Canoe',
    tagline: 'Upturned cream bark & inked seams',
    unlockClue: 'Discover all 10 macro-biomes.',
    isDefault: false,
    palette: {
      hull: 0xe6dec8,
      interior: 0x9b8668,
      rim: 0x4a3a2c,
      bench: 0xb89f7c,
      oar: 0xd4c29a,
      seam: 0x4a3a2c,
      accent: 0x4a3a2c,
    },
    hullStyle: 'birchbark',
    checkUnlock: (save) => save.discoveredBiomes.length >= 10,
  },
  {
    id: 'lotus_barge',
    name: 'Lotus Barge',
    tagline: 'Jade lacquer & hanging prow lantern',
    unlockClue: 'Release 10 Wish Lanterns onto the pond.',
    isDefault: false,
    palette: {
      hull: 0x3e6b62,
      interior: 0x2b4b44,
      rim: 0xe6c473,
      bench: 0x69593c,
      oar: 0xc9b87a,
      seam: 0x213a34,
      accent: 0xf2c27c,
    },
    hullStyle: 'lotus_barge',
    ambientWarmth: 0.28,
    checkUnlock: (save) => save.stats.wishLanternsReleased >= 10,
  },
  {
    id: 'paper_folded_skiff',
    name: 'Paper-Folded Skiff',
    tagline: 'Crisp faceted ivory origami hull',
    unlockClue: 'Complete 5 Drift-Bottle stories.',
    isDefault: false,
    palette: {
      hull: 0xf2efe4,
      interior: 0xd8d3c4,
      rim: 0xc4bfb0,
      bench: 0xcfc9b8,
      oar: 0xd8c49e,
      seam: 0xa49f92,
      accent: 0xe5e9ef,
    },
    hullStyle: 'origami',
    checkUnlock: (save) => save.bottlesCompleted.length >= 5,
  },
  {
    id: 'willow_drift_skiff',
    name: 'Willow Drift-Skiff',
    tagline: 'Sage timber & trailing stern sprigs',
    unlockClue: 'Visit Willow Drift and accumulate 30s of stillness.',
    isDefault: false,
    palette: {
      hull: 0x6a7b68,
      interior: 0x4d5b4b,
      rim: 0xb5c2ad,
      bench: 0x7c745e,
      oar: 0x9e8e78,
      seam: 0x3b4739,
      accent: 0x8eb07c,
    },
    hullStyle: 'willow_sprigs',
    checkUnlock: (save) =>
      save.stats.totalStillnessSec >= 30 && save.discoveredBiomes.includes('Willow Drift'),
  },
  {
    id: 'midnight_lacquer',
    name: 'Midnight Lacquer',
    tagline: 'Obsidian gloss & silver waterline',
    unlockClue: 'Discover Moonlit Inlet and light 6 Stone Sanctuaries.',
    isDefault: false,
    palette: {
      hull: 0x1e2738,
      interior: 0x151c29,
      rim: 0xc6d4e6,
      bench: 0x2e394b,
      oar: 0x3a4559,
      seam: 0x637691,
      accent: 0xc6d4e6,
    },
    hullStyle: 'midnight_lacquer',
    checkUnlock: (save) =>
      save.discoveredBiomes.includes('Moonlit Inlet') && save.litSanctuaries.length >= 6,
  },
];

export const COSTUME_MAP = new Map<string, RowerCostume>(COSTUMES.map((c) => [c.id, c]));
export const BOAT_SKIN_MAP = new Map<string, BoatSkin>(BOAT_SKINS.map((s) => [s.id, s]));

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
    title: 'Whispering Reeds',
    subtitle: 'Macro-Biome · Wind-Chime Channels',
    image: '/assets/journal/01_whispering_reeds.png',
    biomeName: 'Whispering Reeds',
    note: 'Braided sandbar channels sing when hollow bamboo wind-posts tilt in the skiff wake.',
    clue: 'Follow narrow reed corridors beyond the cove.',
  },
  {
    id: 'lantern_cove',
    kind: 'biome',
    title: 'Lantern Cove',
    subtitle: 'Macro-Biome · Origin Sanctuary',
    image: '/assets/journal/02_lantern_cove.png',
    biomeName: 'Lantern Cove',
    note: 'Sheltered waters around the old cedar boathouse where sunken stone plinths hold warm echoes.',
    clue: 'Home cove around the Origin Boathouse.',
  },
  {
    id: 'mossy_shallows',
    kind: 'biome',
    title: 'Mossy Shallows',
    subtitle: 'Macro-Biome · Emerald Flats',
    image: '/assets/journal/03_mossy_shallows.png',
    biomeName: 'Mossy Shallows',
    note: 'Flat river boulders dressed in velvet moss, crowded with unhurried green frogs.',
    clue: 'Glide across shallow boulder flats.',
  },
  {
    id: 'willow_drift',
    kind: 'biome',
    title: 'Willow Drift',
    subtitle: 'Macro-Biome · Canopy Gyre',
    image: '/assets/journal/04_willow_drift.png',
    biomeName: 'Willow Drift',
    note: 'A gentle circular eddy beneath weeping willow boughs where leaves spiral past the hull.',
    clue: 'Seek overhanging willow curtains and drifting leaves.',
  },
  {
    id: 'lotus_basin',
    kind: 'biome',
    title: 'Lotus Basin',
    subtitle: 'Macro-Biome · Still Blossom Flat',
    image: '/assets/journal/05_lotus_basin.png',
    biomeName: 'Lotus Basin',
    note: 'Expansive glass-still water quilted with broad notched pads and a radiant giant lotus.',
    clue: 'Row into broad open basins thick with lotus blooms.',
  },
  {
    id: 'silver_bend',
    kind: 'biome',
    title: 'Silver Bend',
    subtitle: 'Macro-Biome · Swift S-Curve',
    image: '/assets/journal/06_silver_bend.png',
    biomeName: 'Silver Bend',
    note: 'A sweeping river current past timber bell buoys where silver trout leap alongside the bow.',
    clue: 'Ride a swift river bend marked by brass bell buoys.',
  },
  {
    id: 'quiet_marsh',
    kind: 'biome',
    title: 'Quiet Marsh',
    subtitle: 'Macro-Biome · Peat & Pilings',
    image: '/assets/journal/07_quiet_marsh.png',
    biomeName: 'Quiet Marsh',
    note: 'Thick peat water slows the oar beside collapsed boardwalk pilings and deep frog croaks.',
    clue: 'Venture into heavy, quiet peat backwaters.',
  },
  {
    id: 'dragonfly_reach',
    kind: 'biome',
    title: 'Dragonfly Reach',
    subtitle: 'Macro-Biome · Sunlit Cairns',
    image: '/assets/journal/08_dragonfly_reach.png',
    biomeName: 'Dragonfly Reach',
    note: 'Balanced river-slate cairns mark open channels alive with gliding azure dragonflies.',
    clue: 'Look for stacked slate cairns on open reaches.',
  },
  {
    id: 'moonlit_inlet',
    kind: 'biome',
    title: 'Moonlit Inlet',
    subtitle: 'Macro-Biome · Tidal Stone Torii',
    image: '/assets/journal/09_moonlit_inlet.png',
    biomeName: 'Moonlit Inlet',
    note: 'A slow ninety-second tide breathes back and forth beneath twin slate Torii pillars.',
    clue: 'Pass through dark slate inlets with a standing Torii arch.',
  },
  {
    id: 'cattail_hollow',
    kind: 'biome',
    title: 'Cattail Hollow',
    subtitle: 'Macro-Biome · Dead-Calm Lagoon',
    image: '/assets/journal/10_cattail_hollow.png',
    biomeName: 'Cattail Hollow',
    note: 'Sheltered by tall velvety cattails, the hollow stump shrine glows undisturbed by wind.',
    clue: 'Enter a still lagoon walled by dense brown cattails.',
  },
  {
    id: 'firefly_drift',
    kind: 'phenomenon',
    title: 'The Firefly Drift',
    subtitle: 'Phenomenon · Living Light Ribbon',
    image: '/assets/journal/11_firefly_drift.png',
    note: 'Coalesced fireflies weave luminous ribbons toward unlit stone sanctuaries.',
    clue: 'Witness Fireflies weather drifting across open water.',
  },
  {
    id: 'morning_chorus',
    kind: 'phenomenon',
    title: 'Morning Chorus',
    subtitle: 'Phenomenon · Dawn Frog Harmony',
    image: '/assets/journal/12_morning_chorus.png',
    note: 'At dawn, pond frogs answer each other in calm pentatonic intervals across the pads.',
    clue: 'Glide gently at Dawn in Still weather.',
  },
  {
    id: 'lantern_tide',
    kind: 'phenomenon',
    title: 'Lantern Tide',
    subtitle: 'Phenomenon · Dusk Procession',
    image: '/assets/journal/13_lantern_tide.png',
    note: 'Drifting paper lanterns fall into loose formation along evening currents.',
    clue: 'Release wish lanterns during Dusk in Still weather.',
  },
  {
    id: 'raindrop_sanctuary',
    kind: 'phenomenon',
    title: 'Raindrop Sanctuary',
    subtitle: 'Phenomenon · Plink & Breach',
    image: '/assets/journal/14_raindrop_sanctuary.png',
    note: 'Concentric rain rings wake breaching fish across the softened surface.',
    clue: 'Row beneath steady Rain across the pond.',
  },
  {
    id: 'starlight_mirror',
    kind: 'phenomenon',
    title: 'Starlight Mirror',
    subtitle: 'Phenomenon · Midnight Reflection',
    image: '/assets/journal/15_starlight_mirror.png',
    note: 'On glassy midnight water, water chimes send wide silver rings toward distant shrines.',
    clue: 'Ring the chime at Midnight in Still weather.',
  },
  {
    id: 'silver_mist_veil',
    kind: 'phenomenon',
    title: 'Silver Mist Veil',
    subtitle: 'Phenomenon · Dawn Rain Veil',
    image: '/assets/journal/16_silver_mist_veil.png',
    note: 'Soft morning fog muffles the shore while bell echoes carry clear through the mist.',
    clue: 'Navigate through Dawn combined with Rain.',
  },
];

export const DRIFT_BOTTLE_CATALOG: DriftBottleEntry[] = [
  {
    id: 'bottle_01_flute',
    number: '01',
    biomeName: 'Whispering Reeds',
    title: 'The Bamboo Flute',
    postcardNote:
      'Dropped my reed flute where the channel bends narrow. The wind still plays it when a boat passes slow.',
    objectiveHint: 'Pass softly beside the bamboo wind-chime posts in Whispering Reeds.',
    stampName: 'Tied Reed Flute',
    stampImage: '/assets/stamps/01_tied_reed_flute.png',
    postcardBg: '/assets/postcards/01_cream_linen.png',
  },
  {
    id: 'bottle_02_bells',
    number: '02',
    biomeName: 'Lantern Cove',
    title: 'Three Quiet Bells',
    postcardNote:
      'My grandfather lit the three stones of Lantern Cove every autumn. Ring the eastern stone first and listen for the answer.',
    objectiveHint: 'Chime along a lantern sequence inside Lantern Cove.',
    stampName: 'Three-Flame Crest',
    stampImage: '/assets/stamps/02_three_flame_crest.png',
    postcardBg: '/assets/postcards/04_dusk_amber.png',
  },
  {
    id: 'bottle_03_stones',
    number: '03',
    biomeName: 'Mossy Shallows',
    title: 'A Light for the Stones',
    postcardNote:
      'Leave a single paper light beside the mossy stepping-stones—the frogs like the warmth after dark.',
    objectiveHint: 'Guide a wish lantern toward an offering rock in Mossy Shallows.',
    stampName: 'Moss Stone & Candle',
    stampImage: '/assets/stamps/03_moss_stone_candle.png',
    postcardBg: '/assets/postcards/02_dawn_blush.png',
  },
  {
    id: 'bottle_04_curtain',
    number: '04',
    biomeName: 'Willow Drift',
    title: 'Under the Green Curtain',
    postcardNote:
      'If you stop rowing beneath the weeping willows and let the eddy turn you once, the golden fish will come say hello.',
    objectiveHint: 'Rest in stillness beneath a Willow Drift canopy cove.',
    stampName: 'Weeping Willow Frond',
    stampImage: '/assets/stamps/04_weeping_willow_frond.png',
    postcardBg: '/assets/postcards/03_seasalt_mist.png',
  },
  {
    id: 'bottle_05_sunrise',
    number: '05',
    biomeName: 'Lotus Basin',
    title: 'Before Sunrise',
    postcardNote:
      'Ring once where the buds sleep tight. Five petals wake the heart of the basin—brightest at dawn, gentle at any hour.',
    objectiveHint: 'Awaken the lotus altar in Lotus Basin with your chime.',
    stampName: 'Open White Lotus',
    stampImage: '/assets/stamps/05_open_white_lotus.png',
    postcardBg: '/assets/postcards/02_dawn_blush.png',
  },
  {
    id: 'bottle_06_downstream',
    number: '06',
    biomeName: 'Silver Bend',
    title: 'Downstream Together',
    postcardNote:
      'We folded paper boats at Silver Bend and let the river carry them past the brass buoy. Send one down for me.',
    objectiveHint: 'Release a wish lantern into the current past a Silver Bend bell buoy.',
    stampName: 'Brass River Buoy',
    stampImage: '/assets/stamps/06_brass_river_buoy.png',
    postcardBg: '/assets/postcards/03_seasalt_mist.png',
  },
  {
    id: 'bottle_07_watcher',
    number: '07',
    biomeName: 'Quiet Marsh',
    title: 'The Still Watcher',
    postcardNote:
      'There is a grey heron who owns the old boardwalk in Quiet Marsh. Only the quietest oar gets close enough to nod.',
    objectiveHint: 'Glide silently past the ruined boardwalk in Quiet Marsh.',
    stampName: 'Wading Heron',
    stampImage: '/assets/stamps/07_wading_heron.png',
    postcardBg: '/assets/postcards/01_cream_linen.png',
  },
  {
    id: 'bottle_08_cairn',
    number: '08',
    biomeName: 'Dragonfly Reach',
    title: 'Sun-Warmed Cairn',
    postcardNote:
      'Rest your oar by the flat cairn stones in Dragonfly Reach. If your hands are still, one will mistake your bow for a reed.',
    objectiveHint: 'Hold stillness beside a Dragonfly Reach slate cairn.',
    stampName: 'Azure Dragonfly',
    stampImage: '/assets/stamps/08_azure_dragonfly.png',
    postcardBg: '/assets/postcards/03_seasalt_mist.png',
  },
  {
    id: 'bottle_09_echo',
    number: '09',
    biomeName: 'Moonlit Inlet',
    title: 'Echo Between the Stones',
    postcardNote:
      'Row between the twin stones of Moonlit Inlet and ring once. The water remembers the note longer there.',
    objectiveHint: 'Glide under the Mirror Stone Torii in Moonlit Inlet and ring your chime.',
    stampName: 'Crescent Torii',
    stampImage: '/assets/stamps/09_crescent_torii.png',
    postcardBg: '/assets/postcards/04_dusk_amber.png',
  },
  {
    id: 'bottle_10_nest',
    number: '10',
    biomeName: 'Cattail Hollow',
    title: 'Where Lanterns Gather',
    postcardNote:
      'Every wish lantern lost to the wind eventually finds the hollow stump in Cattail Hollow. Add one more to the nest.',
    objectiveHint: 'Escort a wish lantern to the hollow stump shrine in Cattail Hollow.',
    stampName: 'Woven Reed Nest',
    stampImage: '/assets/stamps/10_woven_reed_nest.png',
    postcardBg: '/assets/postcards/04_dusk_amber.png',
  },
];
