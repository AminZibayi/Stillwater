import { formatNumber, getBiomeName, m } from '@/platform/i18n';
import type { UnlockedTools } from '@/platform/persistence';
import type { HudVolumeChannel, ToolCalloutSpec } from '@/ui/hudTypes';
import type { HudRuntime } from './hudRuntime';
import type { UiController } from './types';

const TOOL_ENTRANCE_TTL_MS = 800;
const TOOL_CALLOUT_TTL_MS = 12000;
const TOOL_CALLOUT_FADE_MS = 600;
const SVG_NS = 'http://www.w3.org/2000/svg';

type CalloutToolKey = keyof UnlockedTools | 'autoDrift';

interface ResolvedToolCallout extends Omit<ToolCalloutSpec, 'toolKey'> {
  toolKey: CalloutToolKey;
}

interface GlyphShape {
  tag: 'path' | 'circle';
  attrs: Readonly<Record<string, string>>;
}

const TOOL_CALLOUT_GLYPHS: Readonly<Record<ToolCalloutSpec['touchGlyph'], readonly GlyphShape[]>> =
  {
    tap: [
      {
        tag: 'circle',
        attrs: { cx: '10', cy: '10', r: '2.1', fill: 'currentColor', stroke: 'none' },
      },
      { tag: 'circle', attrs: { cx: '10', cy: '10', r: '5', fill: 'none', 'stroke-width': '1.3' } },
      {
        tag: 'path',
        attrs: {
          d: 'M10 2.2 V3.8 M10 16.2 V17.8 M2.2 10 H3.8 M16.2 10 H17.8',
          'stroke-width': '1.3',
        },
      },
    ],
    ring: [
      { tag: 'path', attrs: { d: 'M10 3.2 V4.8', 'stroke-width': '1.4' } },
      {
        tag: 'path',
        attrs: {
          d: 'M6.6 12.4 V9.4 A3.4 3.4 0 0 1 13.4 9.4 V12.4 L14.8 14.2 H5.2 Z',
          'stroke-width': '1.4',
        },
      },
      { tag: 'path', attrs: { d: 'M8.6 16.4 A1.6 1.6 0 0 0 11.4 16.4', 'stroke-width': '1.4' } },
      {
        tag: 'path',
        attrs: {
          d: 'M3.2 6.2 A8.2 8.2 0 0 0 3.2 13.8 M16.8 6.2 A8.2 8.2 0 0 1 16.8 13.8',
          'stroke-width': '1.1',
        },
      },
    ],
    lantern: [
      {
        tag: 'path',
        attrs: { d: 'M6.4 6.8 H13.6 L15 14.5 Q10 16 5 14.5 Z', 'stroke-width': '1.4' },
      },
      { tag: 'path', attrs: { d: 'M8.6 6.8 Q10 4.4 11.4 6.8', 'stroke-width': '1.3' } },
      {
        tag: 'path',
        attrs: {
          d: 'M10 9 C9.2 10.2 9.5 11.4 10 11.8 C10.5 11.4 10.8 10.2 10 9 Z',
          fill: 'currentColor',
          stroke: 'none',
        },
      },
      { tag: 'path', attrs: { d: 'M10 15.2 V17.4', 'stroke-width': '1.2' } },
    ],
    book: [
      {
        tag: 'path',
        attrs: {
          d: 'M3.8 5.4 Q7 4.3 10 5.7 Q13 4.3 16.2 5.4 V15.4 Q13 14.4 10 15.7 Q7 14.4 3.8 15.4 Z',
          'stroke-width': '1.4',
        },
      },
      {
        tag: 'path',
        attrs: {
          d: 'M10 5.7 V15.7 M6 8.2 H8.2 M12 8.2 H14.2 M8.6 11 H9.8 M12.6 11 H14',
          'stroke-width': '1.1',
        },
      },
    ],
  };

function createToolCalloutGlyph(glyph: ToolCalloutSpec['touchGlyph']): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  for (const shape of TOOL_CALLOUT_GLYPHS[glyph]) {
    const el = document.createElementNS(SVG_NS, shape.tag);
    for (const [name, value] of Object.entries(shape.attrs)) {
      el.setAttribute(name, value);
    }
    svg.appendChild(el);
  }
  return svg;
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
    label: m.guide_row_auto_drift,
    desktop: m.guide_row_auto_drift_desktop,
    touch: m.guide_row_auto_drift_touch,
    requiresTool: 'autoDrift',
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
  private readonly toolCallouts = new Map<CalloutToolKey, HTMLElement>();
  private readonly calloutTimers = new Map<CalloutToolKey, number>();
  private readonly calloutFadeTimers = new Map<CalloutToolKey, number>();
  private readonly entranceTimers = new Map<CalloutToolKey, number>();
  private readonly deferredToolCallouts = new Set<CalloutToolKey>();

  constructor(
    private readonly runtime: HudRuntime,
    private readonly isCalloutBlocked?: () => boolean,
    private readonly onInputCopyChanged?: () => void,
  ) {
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
    this.onInputCopyChanged?.();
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
    const state = this.runtime.state;
    const previousTools = state.currentTools as unknown as Record<string, boolean>;
    const nextTools = tools as unknown as Record<string, boolean>;
    // Boot syncs before `latestSave` exists so pre-unlocked saves never replay arrival cues.
    const canAnnounce = state.latestSave !== null;
    const newlyUnlocked: CalloutToolKey[] = [];
    const trackedKeys = new Set<CalloutToolKey>([
      ...(Object.keys(tools) as Array<keyof UnlockedTools>),
      'autoDrift',
    ]);
    state.currentTools = { ...tools };
    for (const key of trackedKeys) {
      const unlocked = Boolean(nextTools[key]);
      const wasUnlocked = Boolean(previousTools[key]);
      if (unlocked && !wasUnlocked && canAnnounce) {
        newlyUnlocked.push(key);
        state.untriedTools.add(key as keyof UnlockedTools);
      }
      if (!unlocked) {
        state.untriedTools.delete(key as keyof UnlockedTools);
        this.clearToolCue(key);
      }
    }
    const autoDriftUnlocked = Boolean(nextTools.autoDrift);
    dom.autoDriftBtn.classList.toggle('hidden', !autoDriftUnlocked);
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
    // The nautical Compass is its own unlock (first Drift Bottle), independent of the Journal.
    dom.compassWrap.classList.toggle('hidden', !tools.compass);
    dom.inkClockWrap?.classList.toggle('hidden', !tools.portableClock);
    dom.weatherGlassWrap?.classList.toggle('hidden', !tools.portableWeatherGlass);
    this.renderGuideEntries();
    for (const key of newlyUnlocked) {
      this.announceToolUnlock(key);
    }
  }

  /** Clears the untried halo and persistent callout immediately on a tool's first real use. */
  public markToolTried(toolKey: CalloutToolKey): void {
    this.runtime.state.untriedTools.delete(toolKey as keyof UnlockedTools);
    this.deferredToolCallouts.delete(toolKey);
    const spec = this.resolveToolCallout(toolKey);
    if (spec) {
      spec.buttonEl.classList.remove('tool-untried');
    }
    this.removeToolCallout(toolKey);
  }

  /**
   * Replays arrival cues that were queued while a blocking modal (Bottle Letter or
   * Journal Reveal) owned the screen. Stays queued if another blocker is still active.
   */
  public flushDeferredToolCallouts(): void {
    if (this.deferredToolCallouts.size === 0 || this.isCalloutBlocked?.()) return;
    const queued = Array.from(this.deferredToolCallouts);
    this.deferredToolCallouts.clear();
    const currentTools = this.runtime.state.currentTools as unknown as Record<string, boolean>;
    for (const toolKey of queued) {
      if (
        !currentTools[toolKey] ||
        !this.runtime.state.untriedTools.has(toolKey as keyof UnlockedTools)
      ) {
        continue;
      }
      this.presentToolArrival(toolKey);
    }
  }

  private resolveToolCallout(toolKey: CalloutToolKey): ResolvedToolCallout | null {
    const dom = this.runtime.dom;
    switch (toolKey) {
      case 'autoDrift':
        return { toolKey, buttonEl: dom.autoDriftBtn, desktopKeycap: 'G', touchGlyph: 'tap' };
      case 'waterBell':
        return { toolKey, buttonEl: dom.btnChime, desktopKeycap: 'Space', touchGlyph: 'ring' };
      case 'wishLanterns':
        return { toolKey, buttonEl: dom.btnWishLantern, desktopKeycap: 'L', touchGlyph: 'lantern' };
      case 'journalCompass':
        return { toolKey, buttonEl: dom.journalBtn, desktopKeycap: 'J', touchGlyph: 'book' };
      case 'compass':
        return { toolKey, buttonEl: dom.compassBtn, desktopKeycap: '', touchGlyph: 'tap' };
      case 'portableClock':
        return dom.inkClockBtn
          ? { toolKey, buttonEl: dom.inkClockBtn, desktopKeycap: '', touchGlyph: 'tap' }
          : null;
      case 'portableWeatherGlass':
        return dom.weatherGlassBtn
          ? { toolKey, buttonEl: dom.weatherGlassBtn, desktopKeycap: '', touchGlyph: 'tap' }
          : null;
      default:
        return null;
    }
  }

  private announceToolUnlock(toolKey: CalloutToolKey): void {
    const spec = this.resolveToolCallout(toolKey);
    if (!spec) return;
    spec.buttonEl.classList.add('tool-untried');
    if (this.isCalloutBlocked?.()) {
      this.deferredToolCallouts.add(toolKey);
      return;
    }
    this.presentToolArrival(toolKey);
  }

  private presentToolArrival(toolKey: CalloutToolKey): void {
    const spec = this.resolveToolCallout(toolKey);
    if (!spec) return;
    spec.buttonEl.classList.add('tool-just-unlocked');
    const existingEntrance = this.entranceTimers.get(toolKey);
    if (existingEntrance !== undefined) window.clearTimeout(existingEntrance);
    this.entranceTimers.set(
      toolKey,
      window.setTimeout(() => {
        this.entranceTimers.delete(toolKey);
        spec.buttonEl.classList.remove('tool-just-unlocked');
      }, TOOL_ENTRANCE_TTL_MS),
    );
    this.spawnToolCallout(spec);
  }

  private spawnToolCallout(spec: ResolvedToolCallout): void {
    this.removeToolCallout(spec.toolKey);
    const callout = document.createElement('span');
    callout.className = 'tool-callout';
    callout.dataset.toolCallout = spec.toolKey;
    callout.setAttribute('aria-hidden', 'true');
    if (spec.desktopKeycap.length === 0) {
      callout.classList.add('tool-callout--no-key');
    }
    if (spec.toolKey === 'journalCompass' || spec.toolKey === 'autoDrift') {
      callout.classList.add('tool-callout--below');
    }
    if (spec.desktopKeycap.length > 0) {
      const keycap = document.createElement('span');
      keycap.className = 'tool-callout-key';
      keycap.textContent = spec.desktopKeycap;
      callout.appendChild(keycap);
    }
    const glyph = document.createElement('span');
    glyph.className = 'tool-callout-glyph';
    glyph.dataset.glyph = spec.touchGlyph;
    glyph.appendChild(createToolCalloutGlyph(spec.touchGlyph));
    callout.appendChild(glyph);
    spec.buttonEl.appendChild(callout);
    this.toolCallouts.set(spec.toolKey, callout);
    // Fade the keycap chip softly after a calm reading window even if untried;
    // the ambient .tool-untried glow stays until the player uses the tool.
    const fadeTimer = window.setTimeout(() => {
      this.calloutTimers.delete(spec.toolKey);
      callout.classList.add('is-fading');
      const removeTimer = window.setTimeout(() => {
        this.calloutFadeTimers.delete(spec.toolKey);
        this.removeToolCallout(spec.toolKey);
      }, TOOL_CALLOUT_FADE_MS);
      this.calloutFadeTimers.set(spec.toolKey, removeTimer);
    }, TOOL_CALLOUT_TTL_MS);
    this.calloutTimers.set(spec.toolKey, fadeTimer);
  }

  private removeToolCallout(toolKey: CalloutToolKey): void {
    const timer = this.calloutTimers.get(toolKey);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      this.calloutTimers.delete(toolKey);
    }
    const fadeTimer = this.calloutFadeTimers.get(toolKey);
    if (fadeTimer !== undefined) {
      window.clearTimeout(fadeTimer);
      this.calloutFadeTimers.delete(toolKey);
    }
    const callout = this.toolCallouts.get(toolKey);
    if (callout) {
      callout.remove();
      this.toolCallouts.delete(toolKey);
    }
  }

  private clearToolCue(toolKey: CalloutToolKey): void {
    this.deferredToolCallouts.delete(toolKey);
    const entrance = this.entranceTimers.get(toolKey);
    if (entrance !== undefined) {
      window.clearTimeout(entrance);
      this.entranceTimers.delete(toolKey);
    }
    const spec = this.resolveToolCallout(toolKey);
    spec?.buttonEl.classList.remove('tool-untried', 'tool-just-unlocked');
    this.removeToolCallout(toolKey);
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
    this.deferredToolCallouts.clear();
    for (const timer of this.calloutTimers.values()) window.clearTimeout(timer);
    this.calloutTimers.clear();
    for (const timer of this.calloutFadeTimers.values()) window.clearTimeout(timer);
    this.calloutFadeTimers.clear();
    for (const timer of this.entranceTimers.values()) window.clearTimeout(timer);
    this.entranceTimers.clear();
    for (const callout of this.toolCallouts.values()) callout.remove();
    this.toolCallouts.clear();
    for (const key of this.runtime.state.untriedTools) {
      this.resolveToolCallout(key)?.buttonEl.classList.remove('tool-untried', 'tool-just-unlocked');
    }
    this.runtime.state.untriedTools.clear();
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
