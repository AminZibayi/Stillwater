import type { BiomeId } from '@/content/biomes';
import { type BottleId, DRIFT_BOTTLE_CATALOG } from '@/content/cosmetics';
import type { TimeOfDay } from '@/content/palettes';
import { assetCssUrl, assetUrl } from '@/platform/assetUrl';
import { getBiomeName, getBottleCopy } from '@/platform/i18n';
import type { HudCallbacks } from '@/ui/hudTypes';
import type { OverlayManager } from '@/ui/overlayManager';
import { prefersReducedMotion } from './hudDom';
import type { PaperMotionDirection, PaperMotionMode } from './paperMotionTypes';
import { capturePaperSheetTextures } from './paperSheetSnapshot';
import type { UiController } from './types';

export interface PaperTuckRequest {
  mode: PaperMotionMode;
  direction: PaperMotionDirection;
  frontTexture: CanvasImageSource;
  backTexture: CanvasImageSource;
  textureWidth: number;
  textureHeight: number;
  bounds: {
    centerX: number;
    centerY: number;
    width: number;
    height: number;
    targetX: number;
    targetY: number;
  };
  onComplete: () => void;
}

interface BottleLetterDom {
  backdrop: HTMLElement;
  wrap: HTMLElement;
  sheet: HTMLElement;
  origin: HTMLElement;
  title: HTMLElement;
  body: HTMLElement;
  journalBtn: HTMLElement;
}

interface BottleLetterDeps {
  dom: BottleLetterDom;
  overlays: OverlayManager;
  cb: Pick<HudCallbacks, 'onOpenBottleLetter' | 'onCloseBottleLetter'>;
  closeDrawers: () => void;
  /** Runs after the fold-and-tuck close animation settles. */
  onSettled: () => void;
  /** Optional shared 3D Canvas2D paper-tuck runner; returns true when it owns settlement. */
  playPaperTuck?: (req: PaperTuckRequest) => boolean;
  /** Cancels any active 3D paper-tuck motion cleanly before opening a new sheet. */
  cancelPaperTuck?: () => void;
  prefersReducedMotion?: () => boolean;
}

export function getBottleLetterPaper(
  biomeId: BiomeId,
  time: TimeOfDay,
): { asset: string; ink: string } {
  if (time === 'dawn') {
    return { asset: 'assets/postcards/02_dawn_blush.png', ink: '#1E242B' };
  }
  if (biomeId === 'silver_bend' || biomeId === 'willow_drift' || biomeId === 'dragonfly_reach') {
    return { asset: 'assets/postcards/03_seasalt_mist.png', ink: '#152028' };
  }
  if (
    time === 'jade' ||
    biomeId === 'whispering_reeds' ||
    biomeId === 'quiet_marsh' ||
    biomeId === 'mossy_shallows'
  ) {
    return { asset: 'assets/postcards/01_cream_linen.png', ink: '#161E24' };
  }
  return { asset: 'assets/postcards/04_dusk_amber.png', ink: '#231B15' };
}

/**
 * Owns the drift-bottle letter modal: paper selection via `assetCssUrl` `--letter-paper`,
 * focus settle/trap, fold-and-tuck arc toward the Journal button, overlay registration,
 * and reduced-motion behavior.
 */
export class BottleLetterController implements UiController {
  private letterCloseTimer = 0;
  private letterSettleTimer = 0;
  private focusTimer = 0;
  private paperMotionActive = false;
  private activePaperImg: HTMLImageElement | null = null;
  private readonly reducedMotion: () => boolean;
  private readonly onKeyDown: (event: KeyboardEvent) => void;

  constructor(private readonly deps: BottleLetterDeps) {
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

  public getPaper(biomeId: BiomeId, time: TimeOfDay): { asset: string; ink: string } {
    return getBottleLetterPaper(biomeId, time);
  }

  public open(bottleId: BottleId, biomeId: BiomeId, time: TimeOfDay): void {
    const entry = DRIFT_BOTTLE_CATALOG.find((bottle) => bottle.id === bottleId);
    if (!entry) return;
    const copy = getBottleCopy(bottleId);
    const paper = this.getPaper(biomeId, time);
    const dom = this.deps.dom;

    window.clearTimeout(this.letterCloseTimer);
    window.clearTimeout(this.letterSettleTimer);
    window.clearTimeout(this.focusTimer);
    if (this.paperMotionActive) {
      this.paperMotionActive = false;
      this.deps.cancelPaperTuck?.();
      dom.wrap.classList.remove('is-paper-motion-hidden');
    }
    this.deps.closeDrawers();
    dom.origin.textContent = getBiomeName(biomeId);
    dom.title.textContent = copy.title;
    dom.body.textContent = copy.quote;
    dom.body.setAttribute('dir', 'auto');
    dom.wrap.style.setProperty('--tuck-dx', '0px');
    dom.wrap.style.setProperty('--tuck-dy', '0px');
    const paperUrl = assetCssUrl(paper.asset);
    dom.sheet.style.setProperty('--letter-paper', paperUrl);
    dom.sheet.style.backgroundImage = `${paperUrl}, radial-gradient(ellipse at 50% 28%, rgba(255, 252, 242, 0.92), transparent 68%), linear-gradient(180deg, #f4ebda 0%, #ede0c6 62%, #e6d6b8 100%)`;
    dom.sheet.style.setProperty('--letter-ink', paper.ink);
    if (typeof Image !== 'undefined') {
      const preload = new Image();
      preload.src = assetUrl(paper.asset);
      this.activePaperImg = preload;
    } else {
      this.activePaperImg = null;
    }
    dom.backdrop.classList.remove('is-closing', 'is-settled');
    dom.backdrop.classList.add('is-open');
    this.deps.overlays.open('bottle_letter');
    dom.backdrop.setAttribute('aria-hidden', 'false');
    this.deps.cb.onOpenBottleLetter?.();

    if (this.reducedMotion()) {
      dom.backdrop.classList.add('is-settled');
    } else {
      // Begin ink fade-in during the unfurl rather than leaving the parchment blank
      this.letterSettleTimer = window.setTimeout(() => {
        dom.backdrop.classList.add('is-settled');
      }, 150);
    }
    this.focusTimer = window.setTimeout(() => {
      if (dom.backdrop.classList.contains('is-open')) {
        dom.sheet.focus({ preventScroll: true });
      }
    }, 180);
  }

  public isOpen(): boolean {
    return this.deps.dom.backdrop.classList.contains('is-open');
  }

  public isClosing(): boolean {
    return this.paperMotionActive || this.deps.dom.backdrop.classList.contains('is-closing');
  }

  public getJournalButtonCenter(): { x: number; y: number } {
    const rect = this.deps.dom.journalBtn.getBoundingClientRect();
    return {
      x: rect.left + rect.width * 0.5,
      y: rect.top + rect.height * 0.5,
    };
  }

  public close(): boolean {
    const dom = this.deps.dom;
    if (!dom.backdrop.classList.contains('is-open')) return false;
    window.clearTimeout(this.letterSettleTimer);
    window.clearTimeout(this.focusTimer);

    // Compute live vector from parchment center to the Journal icon for the fold-and-tuck arc
    const wrapRect = dom.wrap.getBoundingClientRect();
    const target = this.getJournalButtonCenter();
    const dx = target.x - (wrapRect.left + wrapRect.width * 0.5);
    const dy = target.y - (wrapRect.top + wrapRect.height * 0.5);
    dom.wrap.style.setProperty('--tuck-dx', `${dx.toFixed(1)}px`);
    dom.wrap.style.setProperty('--tuck-dy', `${dy.toFixed(1)}px`);

    dom.backdrop.classList.remove('is-open', 'is-settled');
    dom.backdrop.classList.add('is-closing');
    this.deps.overlays.close('bottle_letter');
    dom.backdrop.setAttribute('aria-hidden', 'true');
    dom.sheet.blur();
    this.deps.cb.onCloseBottleLetter?.();

    if (!this.reducedMotion() && this.deps.playPaperTuck) {
      const sheetRect = dom.sheet.getBoundingClientRect();
      const width = Math.max(120, sheetRect.width || wrapRect.width || 360);
      const height = Math.max(160, sheetRect.height || wrapRect.height || 460);
      const textures = capturePaperSheetTextures({
        sheetEl: dom.sheet,
        width,
        height,
        kicker: dom.origin.textContent ?? undefined,
        title: dom.title.textContent ?? undefined,
        body: dom.body.textContent ?? undefined,
        backgroundImage: this.activePaperImg,
      });
      this.paperMotionActive = true;
      const started = this.deps.playPaperTuck({
        mode: 'origami',
        direction: 'close',
        frontTexture: textures.front,
        backTexture: textures.back,
        textureWidth: textures.width,
        textureHeight: textures.height,
        bounds: {
          centerX: (sheetRect.left || wrapRect.left) + width * 0.5,
          centerY: (sheetRect.top || wrapRect.top) + height * 0.5,
          width,
          height,
          targetX: target.x,
          targetY: target.y,
        },
        onComplete: () => {
          this.paperMotionActive = false;
          dom.wrap.classList.remove('is-paper-motion-hidden');
          dom.backdrop.classList.remove('is-closing');
          this.deps.onSettled();
        },
      });
      if (started) {
        // Hide the static DOM sheet only AFTER frame 0 has been painted synchronously.
        dom.wrap.classList.add('is-paper-motion-hidden');
        return true;
      }
      this.paperMotionActive = false;
    }

    const duration = this.reducedMotion() ? 0 : 460;
    this.letterCloseTimer = window.setTimeout(() => {
      dom.backdrop.classList.remove('is-closing');
      this.deps.onSettled();
    }, duration);
    return true;
  }

  public dispose(): void {
    window.clearTimeout(this.letterCloseTimer);
    window.clearTimeout(this.letterSettleTimer);
    window.clearTimeout(this.focusTimer);
    document.removeEventListener('keydown', this.onKeyDown, true);
    this.deps.dom.backdrop.removeEventListener('click', this.handleBackdropClick);
  }

  private readonly handleBackdropClick = (): void => {
    this.close();
  };
}
