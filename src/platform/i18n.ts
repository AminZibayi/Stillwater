import { m } from '@generated/paraglide/messages.js';
import { getLocale } from '@generated/paraglide/runtime.js';
import type { BiomeId } from '@/content/biomes';
import type { ChimeTimbreId } from '@/content/chimeTimbres';
import type { BoatSkinId, BottleId, CostumeId, JournalNoteId } from '@/content/cosmetics';
import type { ScenarioId } from '@/content/scenarios';
import type { SplashStrings, SplashVariant } from '@/core/splashTypes';
import type { RitualId } from '@/sim/missions/missionController';

export { m };

interface CostumeCopy {
  name: string;
  tagline: string;
  clue: string;
}

interface BoatSkinCopy {
  name: string;
  tagline: string;
  clue: string;
}

interface ChimeCopy {
  name: string;
  clue: string;
}

interface JournalNoteCopy {
  title: string;
  note: string;
  clue: string;
}

interface BottleCopy {
  title: string;
  quote: string;
  hint: string;
  stampName: string;
}

interface PondArtCopy {
  title: string;
  note: string;
}

const BIOME_NAMES: Record<BiomeId, () => string> = {
  whispering_reeds: m.biome_whispering_reeds_name,
  lantern_cove: m.biome_lantern_cove_name,
  mossy_shallows: m.biome_mossy_shallows_name,
  willow_drift: m.biome_willow_drift_name,
  lotus_basin: m.biome_lotus_basin_name,
  silver_bend: m.biome_silver_bend_name,
  quiet_marsh: m.biome_quiet_marsh_name,
  dragonfly_reach: m.biome_dragonfly_reach_name,
  moonlit_inlet: m.biome_moonlit_inlet_name,
  cattail_hollow: m.biome_cattail_hollow_name,
};

const COSTUME_NAMES: Record<CostumeId, () => string> = {
  classic_rower: m.costume_classic_rower_name,
  rainfarer_slicker: m.costume_rainfarer_slicker_name,
  dawn_naturalist: m.costume_dawn_naturalist_name,
  lantern_keeper: m.costume_lantern_keeper_name,
  autumn_wanderer: m.costume_autumn_wanderer_name,
  lotus_weaver: m.costume_lotus_weaver_name,
  moonlit_robe: m.costume_moonlit_robe_name,
};

const COSTUME_TAGLINES: Record<CostumeId, () => string> = {
  classic_rower: m.costume_classic_rower_tagline,
  rainfarer_slicker: m.costume_rainfarer_slicker_tagline,
  dawn_naturalist: m.costume_dawn_naturalist_tagline,
  lantern_keeper: m.costume_lantern_keeper_tagline,
  autumn_wanderer: m.costume_autumn_wanderer_tagline,
  lotus_weaver: m.costume_lotus_weaver_tagline,
  moonlit_robe: m.costume_moonlit_robe_tagline,
};

const COSTUME_CLUES: Record<CostumeId, () => string> = {
  classic_rower: m.costume_classic_rower_clue,
  rainfarer_slicker: m.costume_rainfarer_slicker_clue,
  dawn_naturalist: m.costume_dawn_naturalist_clue,
  lantern_keeper: m.costume_lantern_keeper_clue,
  autumn_wanderer: m.costume_autumn_wanderer_clue,
  lotus_weaver: m.costume_lotus_weaver_clue,
  moonlit_robe: m.costume_moonlit_robe_clue,
};

const BOAT_SKIN_NAMES: Record<BoatSkinId, () => string> = {
  terracotta_skiff: m.skin_terracotta_skiff_name,
  cedar_brass_skiff: m.skin_cedar_brass_skiff_name,
  birchbark_canoe: m.skin_birchbark_canoe_name,
  lotus_barge: m.skin_lotus_barge_name,
  paper_folded_skiff: m.skin_paper_folded_skiff_name,
  willow_drift_skiff: m.skin_willow_drift_skiff_name,
  midnight_lacquer: m.skin_midnight_lacquer_name,
};

const BOAT_SKIN_TAGLINES: Record<BoatSkinId, () => string> = {
  terracotta_skiff: m.skin_terracotta_skiff_tagline,
  cedar_brass_skiff: m.skin_cedar_brass_skiff_tagline,
  birchbark_canoe: m.skin_birchbark_canoe_tagline,
  lotus_barge: m.skin_lotus_barge_tagline,
  paper_folded_skiff: m.skin_paper_folded_skiff_tagline,
  willow_drift_skiff: m.skin_willow_drift_skiff_tagline,
  midnight_lacquer: m.skin_midnight_lacquer_tagline,
};

const BOAT_SKIN_CLUES: Record<BoatSkinId, () => string> = {
  terracotta_skiff: m.skin_terracotta_skiff_clue,
  cedar_brass_skiff: m.skin_cedar_brass_skiff_clue,
  birchbark_canoe: m.skin_birchbark_canoe_clue,
  lotus_barge: m.skin_lotus_barge_clue,
  paper_folded_skiff: m.skin_paper_folded_skiff_clue,
  willow_drift_skiff: m.skin_willow_drift_skiff_clue,
  midnight_lacquer: m.skin_midnight_lacquer_clue,
};

const CHIME_NAMES: Record<ChimeTimbreId, () => string> = {
  default_bell: m.chime_default_bell_name,
  bamboo_chime: m.chime_bamboo_chime_name,
  singing_bowl: m.chime_singing_bowl_name,
  warm_kalimba: m.chime_warm_kalimba_name,
};

const CHIME_CLUES: Record<ChimeTimbreId, () => string> = {
  default_bell: m.chime_default_bell_clue,
  bamboo_chime: m.chime_bamboo_chime_clue,
  singing_bowl: m.chime_singing_bowl_clue,
  warm_kalimba: m.chime_warm_kalimba_clue,
};

const JOURNAL_NOTE_TITLES: Record<JournalNoteId | 'breeze_reeds', () => string> = {
  whispering_reeds: m.note_whispering_reeds_title,
  lantern_cove: m.note_lantern_cove_title,
  mossy_shallows: m.note_mossy_shallows_title,
  willow_drift: m.note_willow_drift_title,
  lotus_basin: m.note_lotus_basin_title,
  silver_bend: m.note_silver_bend_title,
  quiet_marsh: m.note_quiet_marsh_title,
  dragonfly_reach: m.note_dragonfly_reach_title,
  moonlit_inlet: m.note_moonlit_inlet_title,
  cattail_hollow: m.note_cattail_hollow_title,
  breeze_reeds: m.note_breeze_reeds_title,
  morning_chorus: m.note_morning_chorus_title,
  lantern_tide: m.note_lantern_tide_title,
  raindrop_sanctuary: m.note_raindrop_sanctuary_title,
  starlight_mirror: m.note_starlight_mirror_title,
  silver_mist_veil: m.note_silver_mist_veil_title,
};

const JOURNAL_NOTE_BODIES: Record<JournalNoteId | 'breeze_reeds', () => string> = {
  whispering_reeds: m.note_whispering_reeds_note,
  lantern_cove: m.note_lantern_cove_note,
  mossy_shallows: m.note_mossy_shallows_note,
  willow_drift: m.note_willow_drift_note,
  lotus_basin: m.note_lotus_basin_note,
  silver_bend: m.note_silver_bend_note,
  quiet_marsh: m.note_quiet_marsh_note,
  dragonfly_reach: m.note_dragonfly_reach_note,
  moonlit_inlet: m.note_moonlit_inlet_note,
  cattail_hollow: m.note_cattail_hollow_note,
  breeze_reeds: m.note_breeze_reeds_note,
  morning_chorus: m.note_morning_chorus_note,
  lantern_tide: m.note_lantern_tide_note,
  raindrop_sanctuary: m.note_raindrop_sanctuary_note,
  starlight_mirror: m.note_starlight_mirror_note,
  silver_mist_veil: m.note_silver_mist_veil_note,
};

const JOURNAL_NOTE_CLUES: Record<JournalNoteId | 'breeze_reeds', () => string> = {
  whispering_reeds: m.note_whispering_reeds_clue,
  lantern_cove: m.note_lantern_cove_clue,
  mossy_shallows: m.note_mossy_shallows_clue,
  willow_drift: m.note_willow_drift_clue,
  lotus_basin: m.note_lotus_basin_clue,
  silver_bend: m.note_silver_bend_clue,
  quiet_marsh: m.note_quiet_marsh_clue,
  dragonfly_reach: m.note_dragonfly_reach_clue,
  moonlit_inlet: m.note_moonlit_inlet_clue,
  cattail_hollow: m.note_cattail_hollow_clue,
  breeze_reeds: m.note_breeze_reeds_clue,
  morning_chorus: m.note_morning_chorus_clue,
  lantern_tide: m.note_lantern_tide_clue,
  raindrop_sanctuary: m.note_raindrop_sanctuary_clue,
  starlight_mirror: m.note_starlight_mirror_clue,
  silver_mist_veil: m.note_silver_mist_veil_clue,
};

const BOTTLE_TITLES: Record<BottleId, () => string> = {
  bottle_01_flute: m.bottle_01_flute_title,
  bottle_02_bells: m.bottle_02_bells_title,
  bottle_03_stones: m.bottle_03_stones_title,
  bottle_04_curtain: m.bottle_04_curtain_title,
  bottle_05_sunrise: m.bottle_05_sunrise_title,
  bottle_06_downstream: m.bottle_06_downstream_title,
  bottle_07_watcher: m.bottle_07_watcher_title,
  bottle_08_cairn: m.bottle_08_cairn_title,
  bottle_09_echo: m.bottle_09_echo_title,
  bottle_10_nest: m.bottle_10_nest_title,
};

const BOTTLE_QUOTES: Record<BottleId, () => string> = {
  bottle_01_flute: m.bottle_01_flute_quote,
  bottle_02_bells: m.bottle_02_bells_quote,
  bottle_03_stones: m.bottle_03_stones_quote,
  bottle_04_curtain: m.bottle_04_curtain_quote,
  bottle_05_sunrise: m.bottle_05_sunrise_quote,
  bottle_06_downstream: m.bottle_06_downstream_quote,
  bottle_07_watcher: m.bottle_07_watcher_quote,
  bottle_08_cairn: m.bottle_08_cairn_quote,
  bottle_09_echo: m.bottle_09_echo_quote,
  bottle_10_nest: m.bottle_10_nest_quote,
};

const BOTTLE_HINTS: Record<BottleId, () => string> = {
  bottle_01_flute: m.bottle_01_flute_hint,
  bottle_02_bells: m.bottle_02_bells_hint,
  bottle_03_stones: m.bottle_03_stones_hint,
  bottle_04_curtain: m.bottle_04_curtain_hint,
  bottle_05_sunrise: m.bottle_05_sunrise_hint,
  bottle_06_downstream: m.bottle_06_downstream_hint,
  bottle_07_watcher: m.bottle_07_watcher_hint,
  bottle_08_cairn: m.bottle_08_cairn_hint,
  bottle_09_echo: m.bottle_09_echo_hint,
  bottle_10_nest: m.bottle_10_nest_hint,
};

const BOTTLE_STAMP_NAMES: Record<BottleId, () => string> = {
  bottle_01_flute: m.bottle_01_flute_stamp,
  bottle_02_bells: m.bottle_02_bells_stamp,
  bottle_03_stones: m.bottle_03_stones_stamp,
  bottle_04_curtain: m.bottle_04_curtain_stamp,
  bottle_05_sunrise: m.bottle_05_sunrise_stamp,
  bottle_06_downstream: m.bottle_06_downstream_stamp,
  bottle_07_watcher: m.bottle_07_watcher_stamp,
  bottle_08_cairn: m.bottle_08_cairn_stamp,
  bottle_09_echo: m.bottle_09_echo_stamp,
  bottle_10_nest: m.bottle_10_nest_stamp,
};

const SCENARIO_NAMES: Record<ScenarioId | 'breeze_reeds', () => string> = {
  breeze_reeds: m.scenario_breeze_reeds_name,
  morning_chorus: m.scenario_morning_chorus_name,
  lantern_tide: m.scenario_lantern_tide_name,
  raindrop_sanctuary: m.scenario_raindrop_sanctuary_name,
  starlight_mirror: m.scenario_starlight_mirror_name,
  silver_mist_veil: m.scenario_silver_mist_veil_name,
  reed_pipe_breeze: m.scenario_reed_pipe_breeze_name,
  echoing_ring: m.scenario_echoing_ring_name,
  stepping_stone_congregation: m.scenario_stepping_stone_congregation_name,
  curtain_of_leaves: m.scenario_curtain_of_leaves_name,
  the_unfurling: m.scenario_the_unfurling_name,
  silver_run: m.scenario_silver_run_name,
  patient_heron: m.scenario_patient_heron_name,
  iridescent_halo: m.scenario_iridescent_halo_name,
  tidal_resonance: m.scenario_tidal_resonance_name,
  seed_fluff_drift: m.scenario_seed_fluff_drift_name,
};

const RITUAL_TITLES: Record<RitualId | 'current_dance', () => string> = {
  harmonic_lantern_chain: m.hud_ritual_harmonic_lantern_chain,
  current_dance: m.hud_ritual_current_dance,
  lotus_awakening: m.hud_ritual_lotus_awakening,
  silent_oar: m.hud_ritual_silent_oar,
  stillness_encounter: m.hud_ritual_stillness_encounter,
};

const POND_ART_NOTES: Record<RitualId | 'current_dance', () => string> = {
  harmonic_lantern_chain: m.pond_art_harmonic_lantern_chain_note,
  current_dance: m.pond_art_current_dance_note,
  lotus_awakening: m.pond_art_lotus_awakening_note,
  silent_oar: m.pond_art_silent_oar_note,
  stillness_encounter: m.pond_art_stillness_encounter_note,
};

export function getBiomeName(id: BiomeId): string {
  return BIOME_NAMES[id]();
}

export function getCostumeCopy(id: CostumeId): CostumeCopy {
  return {
    name: COSTUME_NAMES[id](),
    tagline: COSTUME_TAGLINES[id](),
    clue: COSTUME_CLUES[id](),
  };
}

export function getBoatSkinCopy(id: BoatSkinId): BoatSkinCopy {
  return {
    name: BOAT_SKIN_NAMES[id](),
    tagline: BOAT_SKIN_TAGLINES[id](),
    clue: BOAT_SKIN_CLUES[id](),
  };
}

export function getChimeCopy(id: ChimeTimbreId): ChimeCopy {
  return {
    name: CHIME_NAMES[id](),
    clue: CHIME_CLUES[id](),
  };
}

export function getJournalNoteCopy(id: JournalNoteId | 'breeze_reeds'): JournalNoteCopy {
  return {
    title: JOURNAL_NOTE_TITLES[id](),
    note: JOURNAL_NOTE_BODIES[id](),
    clue: JOURNAL_NOTE_CLUES[id](),
  };
}

export function getBottleCopy(id: BottleId): BottleCopy {
  return {
    title: BOTTLE_TITLES[id](),
    quote: BOTTLE_QUOTES[id](),
    hint: BOTTLE_HINTS[id](),
    stampName: BOTTLE_STAMP_NAMES[id](),
  };
}

export function getScenarioName(id: ScenarioId | 'breeze_reeds'): string {
  return SCENARIO_NAMES[id]();
}

export function getRitualTitle(id: RitualId | 'current_dance'): string {
  return RITUAL_TITLES[id]();
}

export function getPondArtCopy(id: RitualId | 'current_dance'): PondArtCopy {
  return {
    title: RITUAL_TITLES[id](),
    note: POND_ART_NOTES[id](),
  };
}

const SPLASH_STAGE_COPY: Record<SplashVariant, [() => string, () => string, () => string]> = {
  lotus: [m.splash_lotus_stage_0, m.splash_lotus_stage_1, m.splash_lotus_stage_2],
  lantern: [m.splash_lantern_stage_0, m.splash_lantern_stage_1, m.splash_lantern_stage_2],
  boat: [m.splash_boat_stage_0, m.splash_boat_stage_1, m.splash_boat_stage_2],
};

function splashStageCopy(variant: SplashVariant): [string, string, string] {
  const [stage0, stage1, stage2] = SPLASH_STAGE_COPY[variant];
  return [stage0(), stage1(), stage2()];
}

/**
 * Localized copy for the adaptive loading splash screen.
 * Passed into mountSplashScreen({ strings }) so the splash stays dependency-free.
 */
export function getSplashStrings(): SplashStrings {
  return {
    title: m.splash_title(),
    enterCue: m.splash_enter_cue(),
    ready: m.splash_ready(),
    stages: {
      lotus: splashStageCopy('lotus'),
      lantern: splashStageCopy('lantern'),
      boat: splashStageCopy('boat'),
    },
    slowWhispers: [m.splash_slow_0(), m.splash_slow_1(), m.splash_slow_2()],
  };
}

const numberFormatCache = new Map<string, Intl.NumberFormat>();

const RTL_LOCALES = new Set(['fa', 'ar', 'he', 'ur']);

export function isRtlLocale(locale: string): boolean {
  const base = locale.toLowerCase().split('-')[0];
  return RTL_LOCALES.has(base);
}

/** Synchronizes `<html lang>` and `<html dir>` with the active Paraglide locale. */
export function applyDocumentLocale(doc: Document = document): void {
  const locale = getLocale();
  doc.documentElement.lang = locale;
  doc.documentElement.dir = isRtlLocale(locale) ? 'rtl' : 'ltr';
}

export function formatNumber(value: number, options?: Intl.NumberFormatOptions): string {
  const locale = getLocale();
  const cacheKey = `${locale}|${options ? JSON.stringify(options) : ''}`;
  let formatter = numberFormatCache.get(cacheKey);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, options);
    numberFormatCache.set(cacheKey, formatter);
  }
  return formatter.format(value);
}

export const STATIC_MESSAGES = {
  meta_page_title: m.meta_page_title,
  meta_brand_title: m.meta_brand_title,
  hud_sanctuary_progress_title: m.hud_sanctuary_progress_title,
  hud_sources_badge_title: m.hud_sources_badge_title,
  hud_toolbar_aria: m.hud_toolbar_aria,
  hud_auto_drift: m.hud_auto_drift,
  hud_auto_drift_tip: m.hud_auto_drift_tip,
  hud_audio_aria: m.hud_audio_aria,
  hud_audio_on_key: m.hud_audio_on_key,
  hud_journal_aria: m.hud_journal_aria,
  hud_journal_tip: m.hud_journal_tip,
  journal_reveal_dialog_aria: m.journal_reveal_dialog_aria,
  journal_reveal_kicker: m.journal_reveal_kicker,
  journal_reveal_whisper: m.journal_reveal_whisper,
  atmosphere_aria: m.atmosphere_aria,
  atmosphere_title: m.atmosphere_title,
  guide_title: m.guide_title,
  guide_tip: m.guide_tip,
  hud_zen_aria: m.hud_zen_aria,
  hud_zen_tip: m.hud_zen_tip,
  hud_close_aria: m.hud_close_aria,
  atmosphere_hour_midnight: m.atmosphere_hour_midnight,
  atmosphere_hour_dawn: m.atmosphere_hour_dawn,
  atmosphere_hour_jade: m.atmosphere_hour_jade,
  atmosphere_hour_dusk: m.atmosphere_hour_dusk,
  atmosphere_day_cycle_toggle: m.atmosphere_day_cycle_toggle,
  atmosphere_pace_group_aria: m.atmosphere_pace_group_aria,
  atmosphere_pace_swift: m.atmosphere_pace_swift,
  atmosphere_pace_standard: m.atmosphere_pace_standard,
  atmosphere_pace_deep: m.atmosphere_pace_deep,
  atmosphere_weather_breeze: m.atmosphere_weather_breeze,
  atmosphere_weather_mist: m.atmosphere_weather_mist,
  atmosphere_weather_rain: m.atmosphere_weather_rain,
  atmosphere_weather_still: m.atmosphere_weather_still,
  instrument_clock_aria: m.instrument_clock_aria,
  instrument_weather_aria: m.instrument_weather_aria,
  atmosphere_chime_title: m.atmosphere_chime_title,
  atmosphere_chime_group_aria: m.atmosphere_chime_group_aria,
  atmosphere_soundscape_label: m.atmosphere_soundscape_label,
  atmosphere_channel_master: m.atmosphere_channel_master,
  atmosphere_channel_master_aria: m.atmosphere_channel_master_aria,
  atmosphere_channel_water: m.atmosphere_channel_water,
  atmosphere_channel_water_aria: m.atmosphere_channel_water_aria,
  atmosphere_channel_nature: m.atmosphere_channel_nature,
  atmosphere_channel_nature_aria: m.atmosphere_channel_nature_aria,
  atmosphere_channel_music: m.atmosphere_channel_music,
  atmosphere_channel_music_aria: m.atmosphere_channel_music_aria,
  atmosphere_reset_journey: m.atmosphere_reset_journey,
  guide_row_steer: m.guide_row_steer,
  guide_row_steer_desktop: m.guide_row_steer_desktop,
  guide_row_wildlife: m.guide_row_wildlife,
  guide_row_wildlife_desktop: m.guide_row_wildlife_desktop,
  guide_row_reclaim: m.guide_row_reclaim,
  guide_row_reclaim_desktop: m.guide_row_reclaim_desktop,
  guide_row_chime: m.guide_row_chime,
  guide_row_chime_desktop: m.guide_row_chime_desktop,
  guide_row_lantern: m.guide_row_lantern,
  guide_row_lantern_desktop: m.guide_row_lantern_desktop,
  guide_row_zoom: m.guide_row_zoom,
  guide_row_zoom_desktop: m.guide_row_zoom_desktop,
  guide_row_audio: m.guide_row_audio,
  guide_row_audio_desktop: m.guide_row_audio_desktop,
  guide_row_journal: m.guide_row_journal,
  guide_row_journal_desktop: m.guide_row_journal_desktop,
  guide_row_wardrobe: m.guide_row_wardrobe,
  guide_row_wardrobe_desktop: m.guide_row_wardrobe_desktop,
  guide_row_zen: m.guide_row_zen,
  guide_row_zen_desktop: m.guide_row_zen_desktop,
  guide_row_close: m.guide_row_close,
  guide_row_close_desktop: m.guide_row_close_desktop,
  guide_tally_title: m.guide_tally_title,
  guide_tally_frogs: m.guide_tally_frogs,
  guide_tally_fish: m.guide_tally_fish,
  guide_tally_dragonflies: m.guide_tally_dragonflies,
  guide_tally_lanterns: m.guide_tally_lanterns,
  wardrobe_title: m.wardrobe_title,
  hud_pier_origin_boathouse: m.hud_pier_origin_boathouse,
  wardrobe_attire_title: m.wardrobe_attire_title,
  wardrobe_skiff_title: m.wardrobe_skiff_title,
  wardrobe_launch_title: m.wardrobe_launch_title,
  wardrobe_launch_clue: m.wardrobe_launch_clue,
  journal_title: m.journal_title,
  journal_tab_notes: m.journal_tab_notes,
  journal_tab_postcards: m.journal_tab_postcards,
  journal_tab_pond_arts: m.journal_tab_pond_arts,
  journal_tab_chart: m.journal_tab_chart,
  journal_chart_minimal_parchment: m.journal_chart_minimal_parchment,
  hud_first_hint_desktop: m.hud_first_hint_desktop,
  hud_compass_aria: m.hud_compass_aria,
  hud_wish_lantern_aria: m.hud_wish_lantern_aria,
  hud_wish_lantern_tip: m.hud_wish_lantern_tip,
  atmosphere_chime_tip: m.atmosphere_chime_tip,
  hud_zen_exit_aria: m.hud_zen_exit_aria,
  hud_zen_exit_tip: m.hud_zen_exit_tip,
  bottle_letter_dialog_aria: m.bottle_letter_dialog_aria,
  bottle_letter_whisper: m.bottle_letter_whisper,
} satisfies Record<string, () => string>;

function resolveStaticMessage(key: string): string | null {
  if (!Object.hasOwn(STATIC_MESSAGES, key)) return null;
  const value = STATIC_MESSAGES[key as keyof typeof STATIC_MESSAGES]();
  return typeof value === 'string' ? value : null;
}

export function hydrateStaticDom(root: ParentNode = document): void {
  document.title = m.meta_page_title();

  for (const el of root.querySelectorAll('[data-i18n]')) {
    const key = el.getAttribute('data-i18n');
    if (!key) continue;
    const value = resolveStaticMessage(key);
    if (value !== null) el.textContent = value;
  }

  for (const el of root.querySelectorAll('[data-i18n-aria]')) {
    const key = el.getAttribute('data-i18n-aria');
    if (!key) continue;
    const value = resolveStaticMessage(key);
    if (value !== null) el.setAttribute('aria-label', value);
  }

  for (const el of root.querySelectorAll('[data-i18n-title]')) {
    const key = el.getAttribute('data-i18n-title');
    if (!key) continue;
    const value = resolveStaticMessage(key);
    if (value !== null) el.setAttribute('title', value);
  }

  for (const el of root.querySelectorAll('[data-i18n-alt]')) {
    const key = el.getAttribute('data-i18n-alt');
    if (!key) continue;
    const value = resolveStaticMessage(key);
    if (value !== null) el.setAttribute('alt', value);
  }
}
