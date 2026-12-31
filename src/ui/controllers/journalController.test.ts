// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { StillwaterSaveV1, UnlockedJournalTabs } from '@/platform/persistence';
import { createDefaultSave } from '@/platform/persistence';
import { createHudState, type HudCallbacks } from '@/ui/hudTypes';
import { OverlayManager } from '@/ui/overlayManager';
import { DrawerController } from './drawerController';
import type { HudDom } from './hudDom';
import type { HudRuntime } from './hudRuntime';
import { JournalController } from './journalController';

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  return el as T;
}

function buildJournalDom(): void {
  document.body.innerHTML = `
    <button type="button" id="journalBtn"></button>
    <div id="journalBackdrop"></div>
    <section id="journalDrawer">
      <button type="button" id="closeJournalBtn"></button>
      <div class="journal-tabs" role="tablist">
        <button type="button" class="journal-tab active" data-tab="notes" role="tab" aria-selected="true"></button>
        <button type="button" class="journal-tab" data-tab="postcards" role="tab" aria-selected="false"></button>
        <button type="button" class="journal-tab" data-tab="arts" role="tab" aria-selected="false"></button>
        <button type="button" class="journal-tab" data-tab="chart" role="tab" aria-selected="false"></button>
      </div>
      <div class="journal-pane active" id="tabFieldNotes">
        <div id="journalNotesGrid"></div>
        <div id="journalTallyBar"></div>
      </div>
      <div class="journal-pane" id="tabPostcards">
        <div id="journalStampsGrid"></div>
        <div id="postcardDetail"></div>
      </div>
      <div class="journal-pane" id="tabPondArts">
        <div id="journalPondArtsGrid"></div>
      </div>
      <div class="journal-pane" id="tabSanctuary">
        <button type="button" id="chartModeToggle"></button>
        <div class="chart-stage">
          <img id="chartMapImg" alt="" />
          <div id="sanctuaryMapOverlay"></div>
        </div>
      </div>
    </section>`;
}

function tabBtn(tabId: string): HTMLButtonElement {
  return byId<HTMLButtonElement>('journalDrawer').querySelector<HTMLButtonElement>(
    `.journal-tab[data-tab="${tabId}"]`,
  ) as HTMLButtonElement;
}

function makeRuntime(): { runtime: HudRuntime; journal: JournalController } {
  buildJournalDom();
  const dom = {
    journalBtn: byId('journalBtn'),
    journalUnreadPip: document.createElement('span'),
    journalBackdrop: byId('journalBackdrop'),
    journalDrawer: byId('journalDrawer'),
    chartModeToggle: byId('chartModeToggle'),
    chartMapImg: byId('chartMapImg'),
    sanctuaryMapOverlay: byId('sanctuaryMapOverlay'),
    journalNotesGrid: byId('journalNotesGrid'),
    journalTallyBar: byId('journalTallyBar'),
    journalStampsGrid: byId('journalStampsGrid'),
    journalPondArtsGrid: byId('journalPondArtsGrid'),
    postcardDetail: byId('postcardDetail'),
  } as unknown as HudDom;
  const overlays = new OverlayManager();
  const drawers = new DrawerController(overlays);
  drawers.register('journal', { element: dom.journalDrawer });
  const runtime: HudRuntime = {
    dom,
    state: createHudState(),
    cb: {} as HudCallbacks,
    overlays,
    drawers,
    syncHudTopInset: () => {},
    closeDrawers: () => {},
    scheduleUnlockRitualPump: () => {},
  };
  return { runtime, journal: new JournalController(runtime) };
}

function saveWithTabs(tabs: Partial<UnlockedJournalTabs>): StillwaterSaveV1 {
  const save = createDefaultSave();
  save.tools.journalCompass = true;
  save.unlockedJournalTabs = {
    notes: false,
    postcards: false,
    arts: false,
    chart: false,
    ...tabs,
  };
  return save;
}

describe('src/ui/controllers/JournalController piece-by-piece tabs', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('hides locked tabs and opens the drawer on the most recently unlocked section', () => {
    const { runtime, journal } = makeRuntime();
    const save = saveWithTabs({ chart: true });
    runtime.state.latestSave = save;
    runtime.state.recentJournalTab = 'chart';

    journal.syncWithSave(save);
    expect(runtime.state.journalDirty).toBe(true);

    journal.toggle(true);

    expect(tabBtn('notes').classList.contains('hidden')).toBe(true);
    expect(tabBtn('postcards').classList.contains('hidden')).toBe(true);
    expect(tabBtn('arts').classList.contains('hidden')).toBe(true);
    expect(tabBtn('chart').classList.contains('hidden')).toBe(false);
    expect(tabBtn('chart').classList.contains('active')).toBe(true);
    expect(tabBtn('chart').getAttribute('aria-selected')).toBe('true');
    expect(byId('tabSanctuary').classList.contains('active')).toBe(true);
    expect(byId('tabFieldNotes').classList.contains('active')).toBe(false);
    // The shared fog-of-war chart SVG mounts inside the drawer pane
    expect(byId('sanctuaryMapOverlay').querySelector('svg.chart-svg')).not.toBeNull();

    journal.toggle(false);
    journal.dispose();
  });

  it('falls back to the first unlocked tab when no recent section is recorded', () => {
    const { runtime, journal } = makeRuntime();
    const save = saveWithTabs({ postcards: true });
    runtime.state.latestSave = save;
    runtime.state.recentJournalTab = null;

    journal.toggle(true);

    expect(tabBtn('postcards').classList.contains('hidden')).toBe(false);
    expect(tabBtn('postcards').classList.contains('active')).toBe(true);
    expect(byId('tabPostcards').classList.contains('active')).toBe(true);

    journal.toggle(false);
    journal.dispose();
  });

  it('ignores clicks on locked tabs and re-applies visibility while the drawer is open', () => {
    const { runtime, journal } = makeRuntime();
    const save = saveWithTabs({ chart: true });
    runtime.state.latestSave = save;
    runtime.state.recentJournalTab = 'chart';
    journal.toggle(true);

    // Locked tabs stay hidden even if a click reaches them
    tabBtn('notes').click();
    expect(tabBtn('chart').classList.contains('active')).toBe(true);

    // A later save unlocking Field Notes re-renders visibility while open
    const next = saveWithTabs({ chart: true, notes: true });
    runtime.state.latestSave = next;
    journal.syncWithSave(next);
    expect(tabBtn('notes').classList.contains('hidden')).toBe(false);
    // The unlocked-but-not-active chart tab remains the active pane
    expect(tabBtn('chart').classList.contains('active')).toBe(true);

    journal.toggle(false);
    journal.dispose();
  });
});
