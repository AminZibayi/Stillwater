import gsap from 'gsap';
import { formatNumber, m } from '@/platform/i18n';
import type { HudRuntime } from './hudRuntime';
import type { UiController } from './types';

/**
 * Owns transient HUD feedback: gentle/zoom/pier whispers, discovery banner + biome label,
 * sanctuary/source badges, wish-lantern refill pulse, journal receipt pip, and first hint.
 */
export class WhisperController implements UiController {
  private bannerTween: gsap.core.Tween | null = null;
  private zoomWhisperTimer = 0;
  private gentleWhisperTimer = 0;
  private pierUnlockWhisperTimer = 0;
  private readonly whisperQueue: Array<{ text: string; durationMs: number }> = [];
  private whisperBusy = false;
  private whisperGapTimer = 0;
  private readonly transientTimers = new Set<number>();

  constructor(private readonly runtime: HudRuntime) {}

  /** Quiet diegetic Journal receipt: warm golden halo pulse + unread pip + tuck sound (no popup banner). */
  public receiveUnlockInJournal(): void {
    this.pulseJournalReceipt(false);
  }

  public pulseJournalReceipt(silentAudio: boolean): void {
    const { dom, cb } = this.runtime;
    dom.journalUnreadPip.classList.remove('hidden');
    dom.journalBtn.classList.remove('journal-btn--received');
    void dom.journalBtn.offsetWidth;
    dom.journalBtn.classList.add('journal-btn--received');
    if (!silentAudio) {
      cb.onJournalReceipt?.();
    }
    this.scheduleTransient(() => dom.journalBtn.classList.remove('journal-btn--received'), 720);
  }

  public pulseWishLanternRefill(): void {
    const badge = this.runtime.dom.wishLanternBadge;
    if (!badge) return;
    badge.classList.remove('is-refilled');
    void badge.offsetWidth;
    badge.classList.add('is-refilled');
    this.scheduleTransient(() => badge.classList.remove('is-refilled'), 950);
  }

  public updateBiomeLabel(name: string): void {
    this.runtime.dom.biomeLabel.textContent = name;
    this.runtime.syncHudTopInset();
  }

  public showZoomWhisper(zoom: number): void {
    const el = this.runtime.dom.zoomWhisper;
    if (!el) return;
    const pct = Math.round(zoom * 100);
    el.textContent = `${formatNumber(pct)}%`;
    el.classList.add('visible');
    window.clearTimeout(this.zoomWhisperTimer);
    this.zoomWhisperTimer = window.setTimeout(() => {
      el.classList.remove('visible');
    }, 1150);
  }

  public showGentleWhisper(text: string, durationMs = 3600, delayMs = 0): void {
    const el = this.runtime.dom.gentleWhisper;
    if (!el || !text.trim()) return;
    const enqueue = (): void => {
      // Deduplicate against currently visible text or queued items
      if (
        (this.whisperBusy && el.textContent === text) ||
        this.whisperQueue.some((w) => w.text === text)
      ) {
        return;
      }
      this.whisperQueue.push({ text, durationMs });
      if (!this.whisperBusy) {
        this.flushWhisperQueue();
      }
    };

    if (delayMs > 0) {
      window.setTimeout(enqueue, delayMs);
    } else {
      enqueue();
    }
  }

  /** Quiet 3.2s bottom whisper for cosmetic unlocks — never pulses journalUnreadPip. */
  public showCosmeticPierWhisper(itemName: string): void {
    const { dom } = this.runtime;
    if (!dom.pierUnlockWhisper || !dom.pierUnlockWhisperText) return;
    dom.pierUnlockWhisperText.textContent = m.hud_pier_waiting({ name: itemName });
    dom.pierUnlockWhisper.classList.add('visible');
    window.clearTimeout(this.pierUnlockWhisperTimer);
    this.pierUnlockWhisperTimer = window.setTimeout(() => {
      dom.pierUnlockWhisper?.classList.remove('visible');
    }, 3200);
  }

  public showPondArtDiscovery(title: string): void {
    this.showGentleWhisper(title, 3800, 900);
  }

  public showPhenomenonNote(title: string): void {
    this.showGentleWhisper(title, 3400, 600);
  }

  public showToolUnlockWhisper(text: string, delayMs = 1500): void {
    this.showGentleWhisper(text, 4200, delayMs);
  }

  public dismissFirstHint(force = false): void {
    const state = this.runtime.state;
    if (state.hintDismissed) return;
    const save = state.latestSave;
    // Keep the opening rowing hint visible until the player has rowed manually during Stage 0.
    if (
      !force &&
      !state.tutorialRowed &&
      save &&
      !save.onboardingReleased &&
      !save.tools.waterBell &&
      save.litSanctuaries.length === 0 &&
      !(save.tools as { autoDrift?: boolean }).autoDrift
    ) {
      return;
    }
    state.hintDismissed = true;
    const firstHint = this.runtime.dom.firstHint;
    gsap.to(firstHint, {
      opacity: 0,
      y: 8,
      duration: 0.7,
      ease: 'power2.out',
      onComplete: () => firstHint.classList.add('hidden'),
    });
  }

  public showDiscovery(name: string, updateBiomeLabel = true): void {
    if (updateBiomeLabel) {
      this.updateBiomeLabel(name);
    }
    const banner = this.runtime.dom.discoveryBanner;
    banner.textContent = name;
    this.bannerTween?.kill();
    this.bannerTween = gsap.fromTo(
      banner,
      { opacity: 0, y: -6 },
      {
        opacity: 0.94,
        y: 0,
        duration: 0.65,
        ease: 'power2.out',
        onComplete: () => {
          this.bannerTween = gsap.to(banner, {
            opacity: 0,
            y: -4,
            delay: 2.3,
            duration: 0.9,
            ease: 'power1.inOut',
          });
        },
      },
    );
  }

  public updateSanctuaries(count: number): void {
    const dom = this.runtime.dom;
    dom.landmarkCount.textContent = m.hud_sanctuary_lit({ count: formatNumber(count) });
    if (count > 0) {
      dom.sanctuaryProgress.classList.add('has-lit');
      gsap.fromTo(
        dom.sanctuaryProgress,
        { scale: 1.14 },
        { scale: 1, duration: 0.45, ease: 'back.out(2)' },
      );
    }
  }

  public updateNearbySources(count: number): void {
    this.runtime.dom.activeSourcesBadge.textContent = m.hud_sources_nearby({
      count: formatNumber(count),
    });
  }

  public dispose(): void {
    window.clearTimeout(this.zoomWhisperTimer);
    window.clearTimeout(this.gentleWhisperTimer);
    window.clearTimeout(this.pierUnlockWhisperTimer);
    window.clearTimeout(this.whisperGapTimer);
    for (const handle of this.transientTimers) {
      window.clearTimeout(handle);
    }
    this.transientTimers.clear();
    this.bannerTween?.kill();
    this.bannerTween = null;
    this.whisperQueue.length = 0;
    this.whisperBusy = false;
  }

  private scheduleTransient(callback: () => void, ms: number): void {
    const handle = window.setTimeout(() => {
      this.transientTimers.delete(handle);
      callback();
    }, ms);
    this.transientTimers.add(handle);
  }

  private flushWhisperQueue(): void {
    const el = this.runtime.dom.gentleWhisper;
    if (!el) return;
    const next = this.whisperQueue.shift();
    if (!next) {
      this.whisperBusy = false;
      return;
    }
    this.whisperBusy = true;
    el.textContent = next.text;
    el.classList.add('visible');

    window.clearTimeout(this.gentleWhisperTimer);
    this.gentleWhisperTimer = window.setTimeout(() => {
      el.classList.remove('visible');
      // Calm 1.4s breathing gap before the next whisper can fade in
      window.clearTimeout(this.whisperGapTimer);
      this.whisperGapTimer = window.setTimeout(() => {
        this.flushWhisperQueue();
      }, 1400);
    }, next.durationMs);
  }
}
