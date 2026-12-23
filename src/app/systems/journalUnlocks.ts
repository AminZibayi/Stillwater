import type { JournalTabId, StillwaterSaveV1 } from '@/platform/persistence';

/**
 * Marks one Journal section unlocked (piece by piece). The Field Journal tool itself arrives
 * with its first section, so the HUD button never appears before there is something to read.
 * Returns true only on the false → true transition.
 */
export function unlockJournalTab(save: StillwaterSaveV1, tab: JournalTabId): boolean {
  if (save.unlockedJournalTabs[tab]) return false;
  save.unlockedJournalTabs[tab] = true;
  save.tools.journalCompass = true;
  return true;
}
