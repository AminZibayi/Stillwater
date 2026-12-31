import { getWaterChunks } from '@/content/biomes';
import { DRIFT_BOTTLE_CATALOG, JOURNAL_NOTES, POND_ARTS_CATALOG } from '@/content/cosmetics';
import { assetCssUrl, assetUrl } from '@/platform/assetUrl';
import {
  formatNumber,
  getBiomeName,
  getBottleCopy,
  getJournalNoteCopy,
  getPondArtCopy,
  m,
} from '@/platform/i18n';
import type { JournalTabId, StillwaterSaveV1 } from '@/platform/persistence';
import type { PondJournalStats } from '@/ui/hudTypes';
import type { HudRuntime } from './hudRuntime';
import { buildSanctuaryChartSvg } from './sanctuaryChartSvg';
import type { UiController } from './types';

/** Canonical tab order, matching the drawer markup. */
const JOURNAL_TAB_ORDER: readonly JournalTabId[] = ['notes', 'postcards', 'arts', 'chart'];

const JOURNAL_PANE_IDS: Readonly<Record<JournalTabId, string>> = {
  notes: 'tabFieldNotes',
  postcards: 'tabPostcards',
  arts: 'tabPondArts',
  chart: 'tabSanctuary',
};

/**
 * Owns the Field Journal drawer: field notes, drift-bottle postcard spread, pond arts seals,
 * fog-of-war sanctuary chart SVG, piece-by-piece tab visibility, chart parchment toggle,
 * and lazy first render.
 */
export class JournalController implements UiController {
  private readonly disposers: Array<() => void> = [];

  constructor(
    private readonly runtime: HudRuntime,
    private readonly onOpen?: () => void,
  ) {
    this.wire();
  }

  public toggle(force?: boolean): void {
    const open = force ?? !this.runtime.drawers.isOpen('journal');
    if (!open) {
      this.runtime.drawers.close('journal');
      this.runtime.scheduleUnlockRitualPump();
      return;
    }
    this.runtime.dom.journalUnreadPip.classList.add('hidden');
    this.runtime.closeDrawers();
    const save = this.runtime.state.latestSave;
    if (save && (this.runtime.state.journalDirty || !this.runtime.state.journalRenderedOnce)) {
      this.runtime.state.journalDirty = false;
      this.runtime.state.journalRenderedOnce = true;
      this.render(save);
    }
    if (save) {
      this.applyTabVisibility(save);
      this.ensureActiveTabUnlocked(save);
    }
    this.runtime.drawers.open('journal');
    this.onOpen?.();
  }

  public syncWithSave(save: StillwaterSaveV1): void {
    if (this.runtime.overlays.has('journal')) {
      this.runtime.state.journalDirty = false;
      this.runtime.state.journalRenderedOnce = true;
      this.render(save);
    } else {
      this.runtime.state.journalDirty = true;
    }
  }

  public dispose(): void {
    for (const dispose of this.disposers) dispose();
    this.disposers.length = 0;
  }

  /** Hides every Journal tab whose section has not been unlocked yet (piece-by-piece reveal). */
  private applyTabVisibility(save: StillwaterSaveV1): void {
    const tabs = document.querySelectorAll<HTMLButtonElement>('#journalDrawer .journal-tab');
    for (const tabBtn of tabs) {
      const tabId = tabBtn.dataset.tab as JournalTabId | undefined;
      if (!tabId || !JOURNAL_TAB_ORDER.includes(tabId)) continue;
      tabBtn.classList.toggle('hidden', !save.unlockedJournalTabs[tabId]);
    }
  }

  /** Activates one tab button and its pane exclusively. */
  private activateTab(tabId: JournalTabId): void {
    const tabs = document.querySelectorAll<HTMLButtonElement>('#journalDrawer .journal-tab');
    for (const other of tabs) {
      const active = other.dataset.tab === tabId;
      other.classList.toggle('active', active);
      other.setAttribute('aria-selected', String(active));
    }
    for (const candidate of JOURNAL_TAB_ORDER) {
      document
        .getElementById(JOURNAL_PANE_IDS[candidate])
        ?.classList.toggle('active', candidate === tabId);
    }
  }

  /**
   * If the currently active tab is locked, fall back to the most recently unlocked section
   * (or the first unlocked one in canonical order) so the drawer never opens on a locked pane.
   */
  private ensureActiveTabUnlocked(save: StillwaterSaveV1): void {
    const activeBtn = document.querySelector<HTMLButtonElement>(
      '#journalDrawer .journal-tab.active',
    );
    const activeId = activeBtn?.dataset.tab as JournalTabId | undefined;
    if (activeId && JOURNAL_TAB_ORDER.includes(activeId) && save.unlockedJournalTabs[activeId]) {
      return;
    }
    const recent = this.runtime.state.recentJournalTab;
    if (recent && save.unlockedJournalTabs[recent]) {
      this.activateTab(recent);
      return;
    }
    const firstUnlocked = JOURNAL_TAB_ORDER.find((tabId) => save.unlockedJournalTabs[tabId]);
    if (firstUnlocked) this.activateTab(firstUnlocked);
  }

  private wire(): void {
    const dom = this.runtime.dom;
    const onJournalBtn = (): void => {
      this.toggle();
    };
    dom.journalBtn.addEventListener('click', onJournalBtn);
    this.disposers.push(() => dom.journalBtn.removeEventListener('click', onJournalBtn));

    const closeBtn = document.getElementById('closeJournalBtn');
    if (closeBtn) {
      const onClose = (): void => this.toggle(false);
      closeBtn.addEventListener('click', onClose);
      this.disposers.push(() => closeBtn.removeEventListener('click', onClose));
    }
    if (dom.journalBackdrop) {
      const onBackdrop = (): void => this.toggle(false);
      dom.journalBackdrop.addEventListener('click', onBackdrop);
      this.disposers.push(() => dom.journalBackdrop?.removeEventListener('click', onBackdrop));
    }

    const journalTabs = document.querySelectorAll<HTMLButtonElement>('#journalDrawer .journal-tab');
    for (const tabBtn of journalTabs) {
      const onClick = (): void => {
        const target = tabBtn.dataset.tab as JournalTabId | undefined;
        if (!target || !JOURNAL_TAB_ORDER.includes(target)) return;
        const save = this.runtime.state.latestSave;
        if (save && !save.unlockedJournalTabs[target]) return;
        this.activateTab(target);
      };
      tabBtn.addEventListener('click', onClick);
      this.disposers.push(() => tabBtn.removeEventListener('click', onClick));
    }

    const onChartMode = (): void => {
      this.runtime.state.chartParchmentMode = !this.runtime.state.chartParchmentMode;
      dom.chartMapImg.src = this.runtime.state.chartParchmentMode
        ? assetUrl('assets/map/sanctuary_chart_parchment.webp')
        : assetUrl('assets/map/sanctuary_chart_illustrated.webp');
      dom.chartModeToggle.textContent = this.runtime.state.chartParchmentMode
        ? m.journal_chart_illustrated()
        : m.journal_chart_minimal_parchment();
    };
    dom.chartModeToggle.addEventListener('click', onChartMode);
    this.disposers.push(() => dom.chartModeToggle.removeEventListener('click', onChartMode));
  }

  public render(save: StillwaterSaveV1): void {
    this.applyTabVisibility(save);
    this.ensureActiveTabUnlocked(save);

    // Tab 1: Field Notes (16 watercolor vignettes)
    this.runtime.dom.journalNotesGrid.replaceChildren();
    for (const entry of JOURNAL_NOTES) {
      const copy = getJournalNoteCopy(entry.id);
      const unlocked =
        entry.kind === 'biome'
          ? save.discoveredBiomes.includes(entry.biomeId)
          : save.journalSightings.includes(entry.id);

      const card = document.createElement('article');
      card.className = 'journal-card';

      const img = document.createElement('img');
      img.className = unlocked ? 'journal-thumb' : 'journal-thumb locked';
      img.src = assetUrl(entry.image);
      img.alt = copy.title;
      img.loading = 'lazy';

      const title = document.createElement('div');
      title.className = 'journal-card-title';
      title.textContent = copy.title;

      card.append(img, title);

      if (!unlocked) {
        const sub = document.createElement('div');
        sub.className = 'journal-card-sub';
        sub.textContent = m.journal_undiscovered();
        card.appendChild(sub);
      }

      const note = document.createElement('div');
      note.className = 'journal-card-note';
      note.textContent = unlocked ? copy.note : copy.clue;
      card.appendChild(note);
      this.runtime.dom.journalNotesGrid.appendChild(card);
    }

    this.runtime.dom.journalTallyBar.replaceChildren();
    const tallies = [
      m.journal_tally_biomes({ count: formatNumber(save.discoveredBiomes.length) }),
      m.journal_tally_sanctuaries({ count: formatNumber(save.litSanctuaries.length) }),
      m.journal_tally_stamps({ count: formatNumber(save.journalStamps.length) }),
      m.journal_tally_rowed({
        meters: formatNumber(Math.round(save.stats.totalDistanceM)),
      }),
      m.journal_tally_stillness({
        seconds: formatNumber(Math.round(save.stats.totalStillnessSec)),
      }),
      m.journal_tally_lanterns({ count: formatNumber(save.stats.wishLanternsReleased) }),
    ];
    for (const text of tallies) {
      const span = document.createElement('span');
      span.textContent = text;
      this.runtime.dom.journalTallyBar.appendChild(span);
    }

    // Tab 2: Drift-Bottle Postcards & Stamps as one continuous 5×2 keepsake spread
    this.runtime.dom.journalStampsGrid.replaceChildren();
    for (let idx = 0; idx < DRIFT_BOTTLE_CATALOG.length; idx++) {
      const bottle = DRIFT_BOTTLE_CATALOG[idx];
      const completed = save.bottlesCompleted.includes(bottle.id);
      const found = completed || save.bottlesFound.includes(bottle.id);
      const stateClass = completed
        ? 'state-sealed'
        : found
          ? 'state-unsealed'
          : 'state-undiscovered';
      const isTracked = save.activeBottleId === bottle.id && !completed;
      const bottleCopy = getBottleCopy(bottle.id);
      const bottleBiomeName = getBiomeName(bottle.biomeId);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `stamp-btn ${stateClass}`;
      if (idx === this.runtime.state.selectedBottleIdx) btn.classList.add('active');
      if (isTracked) btn.classList.add('tracked');

      const img = document.createElement('img');
      img.className = `stamp-img ${stateClass}`;
      img.src = assetUrl(bottle.stampImage);
      img.alt = bottleCopy.stampName;
      img.loading = 'lazy';

      const lbl = document.createElement('span');
      lbl.className = 'stamp-label';
      lbl.textContent = found
        ? bottleCopy.title
        : m.journal_stamp_locked_label({ number: bottle.number, biomeName: bottleBiomeName });

      btn.append(img, lbl);
      if (completed) {
        const pill = document.createElement('span');
        pill.className = 'stamp-status-pill is-sealed';
        pill.textContent = m.stamp_status_sealed();
        btn.appendChild(pill);
      } else if (found) {
        const pill = document.createElement('span');
        pill.className = 'stamp-status-pill is-unsealed';
        pill.textContent = m.stamp_status_unsealed();
        btn.appendChild(pill);
      }

      btn.addEventListener('click', () => {
        this.runtime.state.selectedBottleIdx = idx;
        this.render(save);
      });
      this.runtime.dom.journalStampsGrid.appendChild(btn);
    }

    const activeBottle =
      DRIFT_BOTTLE_CATALOG[this.runtime.state.selectedBottleIdx] ?? DRIFT_BOTTLE_CATALOG[0];
    const activeCompleted = save.bottlesCompleted.includes(activeBottle.id);
    const activeFound = activeCompleted || save.bottlesFound.includes(activeBottle.id);
    const activeStateClass = activeCompleted
      ? 'state-sealed'
      : activeFound
        ? 'state-unsealed'
        : 'state-undiscovered';
    const activeCopy = getBottleCopy(activeBottle.id);
    const activeBiomeName = getBiomeName(activeBottle.biomeId);

    this.runtime.dom.postcardDetail.replaceChildren();
    this.runtime.dom.postcardDetail.className = activeFound
      ? 'postcard-stage'
      : 'postcard-stage locked';
    this.runtime.dom.postcardDetail.style.backgroundImage = activeFound
      ? assetCssUrl(activeBottle.postcardBg)
      : 'none';

    const stampPreview = document.createElement('img');
    stampPreview.className = `postcard-stamp-preview ${activeStateClass}`;
    stampPreview.src = assetUrl(activeBottle.stampImage);
    stampPreview.alt = activeCopy.stampName;

    const copy = document.createElement('div');
    copy.className = 'postcard-copy';
    const pTitle = document.createElement('div');
    pTitle.className = 'postcard-title';
    pTitle.textContent = activeFound
      ? m.journal_postcard_title({
          number: activeBottle.number,
          title: activeCopy.title,
          biomeName: activeBiomeName,
        })
      : m.journal_stamp_locked_label({
          number: activeBottle.number,
          biomeName: activeBiomeName,
        });

    const pQuote = document.createElement('div');
    pQuote.className = 'postcard-quote';
    pQuote.textContent = activeFound
      ? m.journal_postcard_quote({ quote: activeCopy.quote })
      : m.journal_postcard_locked_quote({ biomeName: activeBiomeName });

    copy.append(pTitle, pQuote);
    if (activeCompleted) {
      const pHint = document.createElement('div');
      pHint.className = 'postcard-hint';
      pHint.textContent = m.journal_postcard_stamp_earned({ stampName: activeCopy.stampName });
      copy.appendChild(pHint);
    } else if (activeFound) {
      const pHint = document.createElement('div');
      pHint.className = 'postcard-hint';
      pHint.textContent = activeCopy.hint;
      copy.appendChild(pHint);
      const isTracked = save.activeBottleId === activeBottle.id;
      const trackBtn = document.createElement('button');
      trackBtn.type = 'button';
      trackBtn.className = isTracked ? 'postcard-track-btn active' : 'postcard-track-btn';
      trackBtn.textContent = isTracked ? m.journal_track_active() : m.journal_track_follow();
      trackBtn.addEventListener('click', () => {
        this.runtime.cb.onSelectActiveBottle?.(isTracked ? null : activeBottle.id);
      });
      copy.appendChild(trackBtn);
    }
    this.runtime.dom.postcardDetail.append(copy, stampPreview);

    // Tab 3: Pond Arts (5 gold-leaf watercolor seals)
    if (this.runtime.dom.journalPondArtsGrid) {
      this.runtime.dom.journalPondArtsGrid.replaceChildren();
      const totalWildLotuses = getWaterChunks('lotus_basin').length;
      for (const art of POND_ARTS_CATALOG) {
        const discovered = save.completedRituals.includes(art.id);
        const artCopy = getPondArtCopy(art.id);
        const card = document.createElement('article');
        card.className = discovered ? 'pond-art-card discovered' : 'pond-art-card';

        const seal = document.createElement('img');
        seal.className = 'pond-art-seal';
        seal.src = assetUrl(art.image);
        seal.alt = artCopy.title;
        seal.loading = 'lazy';

        const title = document.createElement('div');
        title.className = 'pond-art-title';
        title.textContent = artCopy.title;

        const note = document.createElement('div');
        note.className = 'pond-art-note';
        note.textContent = discovered ? artCopy.note : m.pond_art_undiscovered();

        card.append(seal, title, note);
        if (art.id === 'lotus_awakening' && totalWildLotuses > 0) {
          const prog = document.createElement('div');
          prog.className = 'pond-art-progress';
          prog.textContent = m.pond_art_lotus_progress({
            count: formatNumber(save.bloomedLotusAltars.length),
            total: formatNumber(totalWildLotuses),
          });
          card.appendChild(prog);
        }
        this.runtime.dom.journalPondArtsGrid.appendChild(card);
      }
    }

    // Tab 4: Accurate Fog-of-War Dead-Reckoning Sanctuary Chart (shared SVG cartography)
    this.runtime.dom.sanctuaryMapOverlay.replaceChildren(buildSanctuaryChartSvg(save));
  }

  public updateStats(stats: PondJournalStats): void {
    this.runtime.dom.statFrogs.textContent = formatNumber(stats.frogsLeaped);
    this.runtime.dom.statFish.textContent = formatNumber(stats.fishBreached);
    this.runtime.dom.statDragonflies.textContent = formatNumber(stats.dragonfliesPerched);
    this.runtime.dom.statLanterns.textContent = formatNumber(stats.wishLanterns);
  }
}
