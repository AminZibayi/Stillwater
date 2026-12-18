import { describe, expect, it } from 'vitest';
import indexHtml from '../index.html?raw';
import rawMessages from '../messages/en.json?raw';
import { BIOME_LIST } from './biomes';
import { BOAT_SKINS, COSTUMES, DRIFT_BOTTLE_CATALOG, JOURNAL_NOTES } from './cosmetics';
import {
  STATIC_MESSAGES,
  formatNumber,
  getBiomeName,
  getBoatSkinCopy,
  getBottleCopy,
  getChimeCopy,
  getCostumeCopy,
  getJournalNoteCopy,
  getRitualTitle,
  getScenarioName,
  getSplashStrings,
} from './i18n';
import { CHIME_TIMBRES, type RitualId } from './missions';
import { SAVE_STORAGE_KEY, createDefaultSave, loadSave } from './persistence';
import { BIOME_MOMENTS, GLOBAL_PHENOMENA } from './scenarios';

describe('i18n facade', () => {
  it('resolves every catalog ID to non-empty localized copy', () => {
    for (const biome of BIOME_LIST) {
      expect(getBiomeName(biome.id).trim().length).toBeGreaterThan(0);
    }

    for (const costume of COSTUMES) {
      const copy = getCostumeCopy(costume.id);
      expect(copy.name.trim().length).toBeGreaterThan(0);
      expect(copy.tagline.trim().length).toBeGreaterThan(0);
      expect(copy.clue.trim().length).toBeGreaterThan(0);
    }

    for (const skin of BOAT_SKINS) {
      const copy = getBoatSkinCopy(skin.id);
      expect(copy.name.trim().length).toBeGreaterThan(0);
      expect(copy.tagline.trim().length).toBeGreaterThan(0);
      expect(copy.clue.trim().length).toBeGreaterThan(0);
    }

    for (const chime of CHIME_TIMBRES) {
      const copy = getChimeCopy(chime.id);
      expect(copy.name.trim().length).toBeGreaterThan(0);
      expect(copy.clue.trim().length).toBeGreaterThan(0);
    }

    for (const note of JOURNAL_NOTES) {
      const copy = getJournalNoteCopy(note.id);
      expect(copy.title.trim().length).toBeGreaterThan(0);
      expect(copy.note.trim().length).toBeGreaterThan(0);
      expect(copy.clue.trim().length).toBeGreaterThan(0);
    }

    for (const bottle of DRIFT_BOTTLE_CATALOG) {
      const copy = getBottleCopy(bottle.id);
      expect(copy.title.trim().length).toBeGreaterThan(0);
      expect(copy.quote.trim().length).toBeGreaterThan(0);
      expect(copy.hint.trim().length).toBeGreaterThan(0);
      expect(copy.stampName.trim().length).toBeGreaterThan(0);
    }

    for (const phenomenon of GLOBAL_PHENOMENA) {
      expect(getScenarioName(phenomenon.id).trim().length).toBeGreaterThan(0);
    }
    for (const moment of Object.values(BIOME_MOMENTS)) {
      expect(getScenarioName(moment.id).trim().length).toBeGreaterThan(0);
    }

    const ritualIds: RitualId[] = [
      'harmonic_lantern_chain',
      'lantern_escort',
      'lotus_awakening',
      'silent_oar',
      'stillness_encounter',
    ];
    for (const id of ritualIds) {
      expect(getRitualTitle(id).trim().length).toBeGreaterThan(0);
    }
  });

  it('resolves complete localized copy for the adaptive splash screen', () => {
    const strings = getSplashStrings();
    expect(strings.title.trim().length).toBeGreaterThan(0);
    expect(strings.enterCue.trim().length).toBeGreaterThan(0);
    expect(strings.ready.trim().length).toBeGreaterThan(0);
    expect(strings.slowWhispers.length).toBeGreaterThan(0);
    for (const whisper of strings.slowWhispers) {
      expect(whisper.trim().length).toBeGreaterThan(0);
    }
    for (const variant of ['lotus', 'lantern', 'boat'] as const) {
      const stages = strings.stages[variant];
      expect(stages).toHaveLength(3);
      for (const stage of stages) {
        expect(stage.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('has wired messages for every data-i18n* key in index.html', () => {
    const messages = JSON.parse(rawMessages) as Record<string, unknown>;
    const keys = new Set<string>();
    const attrPattern = /\bdata-i18n(?:-[a-z-]+)?="([^"]+)"/g;
    let match: RegExpExecArray | null = attrPattern.exec(indexHtml);
    while (match) {
      keys.add(match[1]);
      match = attrPattern.exec(indexHtml);
    }

    expect(keys.size).toBeGreaterThan(0);
    expect([...Object.keys(STATIC_MESSAGES)].sort()).toEqual([...keys].sort());
    for (const key of keys) {
      const value = messages[key];
      expect(typeof value, `missing message for ${key}`).toBe('string');
      expect((value as string).trim().length, `empty message for ${key}`).toBeGreaterThan(0);
    }
  });

  it('formats numbers through Intl using the active locale', () => {
    const formatted = formatNumber(1234.5, { minimumFractionDigits: 1 });
    expect(formatted).toBe('1,234.5');
  });
});

describe('legacy biome save migration', () => {
  it('migrates legacy English biome display names to BiomeIds on load', () => {
    const store = new Map<string, string>();
    const storage: Storage = {
      get length() {
        return store.size;
      },
      clear: () => store.clear(),
      getItem: (key) => store.get(key) ?? null,
      key: (index) => Array.from(store.keys())[index] ?? null,
      removeItem: (key) => {
        store.delete(key);
      },
      setItem: (key, value) => {
        store.set(key, value);
      },
    };
    const base = createDefaultSave();
    const legacy = {
      ...base,
      discoveredBiomes: ['Lantern Cove', 'Lotus Basin', 'Lantern Cove'],
    };
    store.set(SAVE_STORAGE_KEY, JSON.stringify(legacy));

    expect(loadSave(storage).discoveredBiomes).toEqual(['lantern_cove', 'lotus_basin']);
  });
});
