import { JOURNAL_NOTES, POND_ARTS_CATALOG } from '@/content/cosmetics';
import { assetUrl } from '@/platform/assetUrl';
import { getJournalNoteCopy, getPondArtCopy, m } from '@/platform/i18n';
import type { StillwaterSaveV1 } from '@/platform/persistence';
import type { JournalRevealKind, JournalRevealPayload } from '@/ui/hudTypes';
import type { OverlayManager } from '@/ui/overlayManager';
import { prefersReducedMotion } from './hudDom';
import { buildSanctuaryChartSvg } from './sanctuaryChartSvg';
import type { UiController } from './types';

interface JournalRevealDom {
  backdrop: HTMLElement;
  wrap: HTMLElement;
  sheet: HTMLElement;
  kicker: HTMLElement;
  title: HTMLElement;
  preview: HTMLElement;
  journalBtn: HTMLElement;
}

interface JournalRevealDeps {
  dom: JournalRevealDom;
  overlays: OverlayManager;
  closeDrawers: () => void;
  /** Runs after the fold-and-tuck close animation settles. */
  onSettled: () => void;
  /**
   * True while another ceremony (the bottle letter) owns the screen. The reveal queues its
   * payload instead of overlapping — `flushPending` replays it once the blocker clears.
   */
  isBlocked?: () => boolean;
  prefersReducedMotion?: () => boolean;
}

function renderRevealCard(
  container: HTMLElement,
  imageAsset: string,
  title: string,
  note: string,
  variant: 'note' | 'art',
): void {
  const card = document.createElement('div');
  card.className = `journal-reveal-card journal-reveal-card--${variant}`;

  const img = document.createElement('img');
  img.className = `journal-reveal-card-img journal-reveal-card-img--${variant}`;
  img.src = assetUrl(imageAsset);
  img.alt = title;

  const titleEl = document.createElement('div');
  titleEl.className = 'journal-reveal-card-title';
  titleEl.textContent = title;

  const noteEl = document.createElement('div');
  noteEl.className = 'journal-reveal-card-note';
  noteEl.textContent = note;

  card.append(img, titleEl, noteEl);
  container.appendChild(card);
}

/** Finds the watercolor note card the player most recently earned, for the notes reveal. */
function findRevealNoteEntry(save: StillwaterSaveV1) {
  for (let i = save.journalSightings.length - 1; i >= 0; i--) {
    const entry = JOURNAL_NOTES.find(
      (n) => n.kind === 'phenomenon' && n.id === save.journalSightings[i],
    );
    if (entry) return entry;
  }
  for (let i = save.discoveredBiomes.length - 1; i >= 0; i--) {
    const entry = JOURNAL_NOTES.find(
      (n) => n.kind === 'biome' && n.biomeId === save.discoveredBiomes[i],
    );
    if (entry) return entry;
  }
  return JOURNAL_NOTES[0];
}

/** Builds the fold-in reveal payload (title + section preview) for one Journal section kind. */
export function createJournalRevealPayload(
  kind: JournalRevealKind,
  save: StillwaterSaveV1,
): JournalRevealPayload {
  if (kind === 'chart') {
    return {
      kind,
      title: m.journal_reveal_chart_title(),
      renderPreview: (container) => {
        container.appendChild(buildSanctuaryChartSvg(save, 'revealChart'));
      },
    };
  }
  if (kind === 'notes') {
    const entry = findRevealNoteEntry(save);
    const copy = getJournalNoteCopy(entry.id);
    return {
      kind,
      title: m.journal_tab_notes(),
      renderPreview: (container) => {
        renderRevealCard(container, entry.image, copy.title, copy.note, 'note');
      },
    };
  }
  const art =
    POND_ARTS_CATALOG.find((candidate) => save.completedRituals.includes(candidate.id)) ??
    POND_ARTS_CATALOG[0];
  const artCopy = getPondArtCopy(art.id);
  return {
    kind,
    title: m.journal_tab_pond_arts(),
    renderPreview: (container) => {
      renderRevealCard(container, art.image, artCopy.title, artCopy.note, 'art');
    },
  };
}

/**
 * Owns the piece-by-piece Journal fold-in ceremony: a newly unlocked section unfolds on
 * parchment over the live pond, waits for the player's tap, then folds and tucks toward the
 * Journal button (460ms arc, 0ms under reduced motion) with a receipt halo on settle.
 */
export class JournalRevealController implements UiController {
  private revealCloseTimer = 0;
  private revealSettleTimer = 0;
  private focusTimer = 0;
  private pendingPayload: JournalRevealPayload | null = null;
  private readonly reducedMotion: () => boolean;
  private readonly onKeyDown: (event: KeyboardEvent) => void;

  constructor(private readonly deps: JournalRevealDeps) {
    this.reducedMotion = deps.prefersReducedMotion ?? prefersReducedMotion;
    this.onKeyDown = (event: KeyboardEvent): void => {
      const { backdrop, sheet } = this.deps.dom;
      if (event.key === 'Tab' && backdrop.classList.contains('is-open')) {
        event.preventDefault();
        sheet.focus({ preventScroll: true });
      }
    };
    document.addEventListener('keydown', this.onKeyDown, true);
    this.deps.dom.backdrop.addEventListener('click', this.handleBackdropClick);
  }

  /** Queues the payload when blocked (bottle letter active); otherwise opens immediately. */
  public open(payload: JournalRevealPayload): void {
    if (this.deps.isBlocked?.()) {
      this.pendingPayload = payload;
      return;
    }
    this.present(payload);
  }

  /** Replays a queued reveal once the blocking ceremony has cleared. */
  public flushPending(): void {
    const payload = this.pendingPayload;
    if (!payload) return;
    if (this.deps.isBlocked?.()) return;
    this.pendingPayload = null;
    this.present(payload);
  }

  public isOpen(): boolean {
    return this.deps.dom.backdrop.classList.contains('is-open');
  }

  public isClosing(): boolean {
    return this.deps.dom.backdrop.classList.contains('is-closing');
  }

  public close(): boolean {
    const dom = this.deps.dom;
    if (!dom.backdrop.classList.contains('is-open')) return false;
    window.clearTimeout(this.revealSettleTimer);
    window.clearTimeout(this.focusTimer);

    // Compute live vector from parchment center to the Journal icon for the fold-and-tuck arc
    const wrapRect = dom.wrap.getBoundingClientRect();
    const btnRect = dom.journalBtn.getBoundingClientRect();
    const targetX = btnRect.left + btnRect.width * 0.5;
    const targetY = btnRect.top + btnRect.height * 0.5;
    const dx = targetX - (wrapRect.left + wrapRect.width * 0.5);
    const dy = targetY - (wrapRect.top + wrapRect.height * 0.5);
    dom.wrap.style.setProperty('--tuck-dx', `${dx.toFixed(1)}px`);
    dom.wrap.style.setProperty('--tuck-dy', `${dy.toFixed(1)}px`);

    dom.backdrop.classList.remove('is-open', 'is-settled');
    dom.backdrop.classList.add('is-closing');
    this.deps.overlays.close('journal_reveal');
    dom.backdrop.setAttribute('aria-hidden', 'true');
    dom.sheet.blur();

    const duration = this.reducedMotion() ? 0 : 460;
    this.revealCloseTimer = window.setTimeout(() => {
      dom.backdrop.classList.remove('is-closing');
      this.deps.onSettled();
    }, duration);
    return true;
  }

  public dispose(): void {
    window.clearTimeout(this.revealCloseTimer);
    window.clearTimeout(this.revealSettleTimer);
    window.clearTimeout(this.focusTimer);
    this.pendingPayload = null;
    document.removeEventListener('keydown', this.onKeyDown, true);
    this.deps.dom.backdrop.removeEventListener('click', this.handleBackdropClick);
  }

  private present(payload: JournalRevealPayload): void {
    const dom = this.deps.dom;
    window.clearTimeout(this.revealCloseTimer);
    window.clearTimeout(this.revealSettleTimer);
    window.clearTimeout(this.focusTimer);
    this.deps.closeDrawers();

    dom.kicker.textContent = m.journal_reveal_kicker();
    dom.title.textContent = payload.title;
    dom.title.setAttribute('dir', 'auto');
    dom.preview.replaceChildren();
    payload.renderPreview(dom.preview);

    dom.wrap.style.setProperty('--tuck-dx', '0px');
    dom.wrap.style.setProperty('--tuck-dy', '0px');
    dom.backdrop.classList.remove('is-closing', 'is-settled');
    dom.backdrop.classList.add('is-open');
    this.deps.overlays.open('journal_reveal');
    dom.backdrop.setAttribute('aria-hidden', 'false');

    if (this.reducedMotion()) {
      dom.backdrop.classList.add('is-settled');
    } else {
      this.revealSettleTimer = window.setTimeout(() => {
        dom.backdrop.classList.add('is-settled');
      }, 150);
    }
    this.focusTimer = window.setTimeout(() => {
      if (dom.backdrop.classList.contains('is-open')) {
        dom.sheet.focus({ preventScroll: true });
      }
    }, 180);
  }

  private readonly handleBackdropClick = (): void => {
    this.close();
  };
}
