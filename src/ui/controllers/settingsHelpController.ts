import { formatNumber, getBiomeName, m } from '../../platform/i18n';
import type { UnlockedTools } from '../../platform/persistence';
import type { HudVolumeChannel } from '../hudTypes';
import type { HudRuntime } from './hudRuntime';
import type { UiController } from './types';

interface GuideEntry {
  label: () => string;
  desktop: () => string;
  touch: () => string;
  requiresTool?: keyof UnlockedTools;
}

interface GuideEntry {
  label: () => string;
  desktop: () => string;
  touch: () => string;
  requiresTool?: keyof UnlockedTools;
}

const GUIDE_ENTRIES: readonly GuideEntry[] = [
  {
    label: m.guide_row_steer,
    desktop: m.guide_row_steer_desktop,
    touch: m.guide_row_steer_touch,
  },
  {
    label: m.guide_row_wildlife,
    desktop: m.guide_row_wildlife_desktop,
    touch: m.guide_row_wildlife_touch,
  },
  {
    label: m.guide_row_reclaim,
    desktop: m.guide_row_reclaim_desktop,
    touch: m.guide_row_reclaim_touch,
    requiresTool: 'wishLanterns',
  },
  {
    label: m.guide_row_chime,
    desktop: m.guide_row_chime_desktop,
    touch: m.guide_row_chime_touch,
    requiresTool: 'waterBell',
  },
  {
    label: m.guide_row_lantern,
    desktop: m.guide_row_lantern_desktop,
    touch: m.guide_row_lantern_touch,
    requiresTool: 'wishLanterns',
  },
  {
    label: m.guide_row_zoom,
    desktop: m.guide_row_zoom_desktop,
    touch: m.guide_row_zoom_touch,
  },
  {
    label: m.guide_row_audio,
    desktop: m.guide_row_audio_desktop,
    touch: m.guide_row_audio_touch,
  },
  {
    label: m.guide_row_journal,
    desktop: m.guide_row_journal_desktop,
    touch: m.guide_row_journal_touch,
    requiresTool: 'journalCompass',
  },
  {
    label: m.guide_row_wardrobe,
    desktop: m.guide_row_wardrobe_desktop,
    touch: m.guide_row_wardrobe_touch,
  },
  {
    label: m.guide_row_zen,
    desktop: m.guide_row_zen_desktop,
    touch: m.guide_row_zen_touch,
  },
  {
    label: m.guide_row_close,
    desktop: m.guide_row_close_desktop,
    touch: m.guide_row_close_touch,
  },
];

/**
 * Owns Settings & Help drawers, guide rendering, pointer-mode copy, mute/audio control,
 * chime timbre settings, volume tracks, day-cycle/zen HUD toggles, and reset confirmation.
 */
export class SettingsHelpController implements UiController {
  private coarsePointerQuery: MediaQueryList | null = null;
  private readonly disposers: Array<() => void> = [];
  private readonly onPointerChange: () => void;

  constructor(private readonly runtime: HudRuntime) {
    this.onPointerChange = (): void => {
      this.runtime.state.isTouchDevice = this.computeTouch();
      this.syncInputCopy();
    };
    this.detectPointerMode();
    this.wire();
  }

  public toggle(which: 'settings' | 'help', force?: boolean): void {
    const open = force ?? !this.runtime.drawers.isOpen(which);
    if (!open) {
      this.runtime.drawers.close(which);
      return;
    }
    this.runtime.closeDrawers();
    this.runtime.syncHudTopInset();
    this.runtime.drawers.open(which);
  }

  public close(which: 'settings' | 'help'): void {
    this.runtime.drawers.close(which);
  }

  public syncInputCopy(): void {
    if (!this.runtime.state.hintDismissed && this.runtime.dom.firstHint) {
      this.runtime.dom.firstHint.textContent = this.runtime.state.isTouchDevice
        ? m.hud_first_hint_touch()
        : m.hud_first_hint_desktop();
    }
    this.renderGuideEntries();
    this.syncMooringWhisperText();
    this.syncWorldInstrumentWhisperText();
    this.syncMuteTipText();
  }

  public syncMuteTipText(): void {
    const dom = this.runtime.dom;
    if (this.runtime.state.isTouchDevice) {
      dom.muteTip.textContent = this.runtime.state.audioOn ? m.hud_audio_on() : m.hud_audio_off();
    } else {
      dom.muteTip.textContent = this.runtime.state.audioOn
        ? m.hud_audio_on_key()
        : m.hud_audio_off_key();
    }
  }

  public syncMooringWhisperText(): void {
    const dom = this.runtime.dom;
    const pier = this.runtime.state.mooredPier;
    if (!pier || !dom.mooringWhisperText) return;
    const pierName = this.formatMooringPierName(pier);
    dom.mooringWhisperText.textContent = this.runtime.state.isTouchDevice
      ? m.hud_mooring_whisper_touch({ pierName })
      : m.hud_mooring_whisper_desktop({ pierName });
  }

  public syncWorldInstrumentWhisperText(): void {
    const dom = this.runtime.dom;
    const inst = this.runtime.state.nearbyWorldInstrument;
    if (!inst || !dom.worldInstrumentWhisperText) return;
    const isSundial = inst.kind === 'sundial';
    dom.worldInstrumentWhisperText.textContent = isSundial
      ? this.runtime.state.isTouchDevice
        ? m.hud_sundial_whisper_touch()
        : m.hud_sundial_whisper_desktop()
      : this.runtime.state.isTouchDevice
        ? m.hud_vane_whisper_touch()
        : m.hud_vane_whisper_desktop();
  }

  public setAudioActive(on: boolean): void {
    this.runtime.state.audioOn = on;
    const btn = this.runtime.dom.muteBtn;
    btn.classList.toggle('audio-on', on);
    btn.setAttribute('aria-pressed', String(on));
    this.syncMuteTipText();
  }

  public syncUnlockedTools(tools: UnlockedTools, carriedLanterns: number): void {
    const dom = this.runtime.dom;
    this.runtime.state.currentTools = { ...tools };
    const count = Math.max(0, Math.min(3, Math.round(carriedLanterns)));
    dom.btnChime.classList.toggle('hidden', !tools.waterBell);
    dom.chimeSettingGroup?.classList.toggle('hidden', !tools.waterBell);
    dom.btnWishLantern.classList.toggle('hidden', !tools.wishLanterns);
    dom.btnWishLantern.classList.toggle('is-empty', tools.wishLanterns && count <= 0);
    if (dom.wishLanternBadge) {
      dom.wishLanternBadge.textContent = String(count);
      dom.wishLanternBadge.classList.toggle('is-empty', count <= 0);
    }
    dom.journalBtn.classList.toggle('hidden', !tools.journalCompass);
    dom.compassWrap.classList.toggle('hidden', !tools.journalCompass);
    dom.inkClockWrap?.classList.toggle('hidden', !tools.portableClock);
    dom.weatherGlassWrap?.classList.toggle('hidden', !tools.portableWeatherGlass);
    this.renderGuideEntries();
  }

  public toggleZen(force?: boolean): void {
    const next = force ?? !document.body.classList.contains('hud-hidden');
    document.body.classList.toggle('hud-hidden', next);
    const zenBtn = this.runtime.dom.zenBtn;
    zenBtn.classList.toggle('active', next);
    zenBtn.setAttribute('aria-pressed', String(next));
    if (next) this.runtime.closeDrawers();
  }

  public dispose(): void {
    for (const dispose of this.disposers) dispose();
    this.disposers.length = 0;
    this.coarsePointerQuery?.removeEventListener('change', this.onPointerChange);
    this.coarsePointerQuery = null;
  }

  private computeTouch(): boolean {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    const hasFine = window.matchMedia('(pointer: fine)').matches;
    return Boolean(this.coarsePointerQuery?.matches || (!hasFine && navigator.maxTouchPoints > 0));
  }

  private detectPointerMode(): void {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    this.coarsePointerQuery = window.matchMedia('(pointer: coarse)');
    this.runtime.state.isTouchDevice = this.computeTouch();
    this.coarsePointerQuery.addEventListener('change', this.onPointerChange);
  }

  private formatMooringPierName(pier: {
    kind: 'boathouse' | 'outpost';
    biomeId: Parameters<typeof getBiomeName>[0];
  }): string {
    return pier.kind === 'boathouse'
      ? m.hud_pier_origin_boathouse()
      : m.hud_pier_outpost({ biomeName: getBiomeName(pier.biomeId) });
  }

  private renderGuideEntries(): void {
    const guideList = this.runtime.dom.guideList;
    if (!guideList) return;
    guideList.replaceChildren();
    for (const entry of GUIDE_ENTRIES) {
      if (entry.requiresTool && !this.runtime.state.currentTools[entry.requiresTool]) continue;
      const li = document.createElement('li');
      const label = document.createElement('span');
      label.textContent = entry.label();
      const badge = document.createElement('em');
      badge.textContent = this.runtime.state.isTouchDevice ? entry.touch() : entry.desktop();
      li.append(label, badge);
      guideList.appendChild(li);
    }
  }

  private wire(): void {
    const { dom, cb } = this.runtime;
    dom.muteBtn.addEventListener('click', () => {
      void cb.onToggleAudio().then((on) => this.setAudioActive(on));
    });
    dom.settingsBtn.addEventListener('click', () => this.toggle('settings'));
    dom.helpBtn.addEventListener('click', () => this.toggle('help'));
    for (const id of ['closeSettingsBtn', 'closeHelpBtn']) {
      const btn = document.getElementById(id);
      if (!btn) continue;
      const onClick = (): void => this.runtime.closeDrawers();
      btn.addEventListener('click', onClick);
      this.disposers.push(() => btn.removeEventListener('click', onClick));
    }
    dom.zenBtn.addEventListener('click', () => this.toggleZen());
    dom.zenRestoreBtn.addEventListener('click', () => this.toggleZen(false));
    dom.resetJourneyBtn.addEventListener('click', () => {
      if (window.confirm(m.hud_reset_confirm())) {
        cb.onResetJourney?.();
      }
    });

    // Wire custom dot-and-ripple ink volume tracks (pointer drag + keyboard arrows)
    const rows = document.querySelectorAll<HTMLElement>('.ink-track-row');
    for (const row of rows) {
      const channel = row.dataset.channel as HudVolumeChannel | undefined;
      const track = row.querySelector<HTMLElement>('.ink-track');
      const fill = row.querySelector<HTMLElement>('.ink-track-fill');
      const dot = row.querySelector<HTMLElement>('.ink-track-dot');
      const valEl = row.querySelector<HTMLElement>('.track-val');
      if (!channel || !track || !fill || !dot || !valEl) continue;

      const initialVal = Number(row.dataset.value ?? valEl.textContent ?? '50');
      if (Number.isFinite(initialVal)) {
        valEl.textContent = formatNumber(initialVal);
      }

      const applyVal = (pct: number): void => {
        const clamped = Math.max(0, Math.min(100, Math.round(pct)));
        row.dataset.value = String(clamped);
        track.setAttribute('aria-valuenow', String(clamped));
        fill.style.width = `${clamped}%`;
        dot.style.left = `${clamped}%`;
        valEl.textContent = formatNumber(clamped);
        this.runtime.cb.onChangeVolume(channel, clamped / 100);
      };

      const updateFromPointer = (clientX: number): void => {
        const rect = track.getBoundingClientRect();
        if (rect.width <= 0) return;
        applyVal(((clientX - rect.left) / rect.width) * 100);
      };

      let dragging = false;
      track.addEventListener('pointerdown', (e) => {
        dragging = true;
        track.setPointerCapture(e.pointerId);
        updateFromPointer(e.clientX);
      });
      track.addEventListener('pointermove', (e) => {
        if (dragging) updateFromPointer(e.clientX);
      });
      track.addEventListener('pointerup', () => {
        dragging = false;
      });
      track.addEventListener('pointercancel', () => {
        dragging = false;
      });
      track.addEventListener('keydown', (e) => {
        const cur = Number(row.dataset.value ?? 50);
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
          e.preventDefault();
          e.stopPropagation();
          applyVal(cur + 5);
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
          e.preventDefault();
          e.stopPropagation();
          applyVal(cur - 5);
        }
      });
    }
  }
}
