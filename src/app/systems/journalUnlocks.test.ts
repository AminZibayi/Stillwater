import { createDefaultSave } from '@/platform/persistence';
import { describe, expect, it } from 'vitest';
import { unlockJournalTab } from './journalUnlocks';

describe('src/app/systems/journalUnlocks', () => {
  it('marks one section unlocked on the false → true transition and brings the Journal tool with it', () => {
    const save = createDefaultSave();
    expect(save.unlockedJournalTabs.chart).toBe(false);
    expect(save.tools.journalCompass).toBe(false);

    expect(unlockJournalTab(save, 'chart')).toBe(true);
    expect(save.unlockedJournalTabs.chart).toBe(true);
    expect(save.tools.journalCompass).toBe(true);
    // Other sections stay locked — unlocks are piece by piece
    expect(save.unlockedJournalTabs.notes).toBe(false);
    expect(save.unlockedJournalTabs.postcards).toBe(false);
    expect(save.unlockedJournalTabs.arts).toBe(false);

    // Re-unlocking is a no-op
    expect(unlockJournalTab(save, 'chart')).toBe(false);
  });

  it('keeps the Journal tool unlocked when later sections join', () => {
    const save = createDefaultSave();
    unlockJournalTab(save, 'chart');
    unlockJournalTab(save, 'postcards');
    unlockJournalTab(save, 'notes');
    unlockJournalTab(save, 'arts');
    expect(save.tools.journalCompass).toBe(true);
    expect(save.unlockedJournalTabs).toEqual({
      notes: true,
      postcards: true,
      arts: true,
      chart: true,
    });
  });
});
