import gsap from 'gsap';
import type { ChimeTimbre as AudioChimeTimbre, VolumeChannel } from './audio';
import type { BiomeId } from './biomes';
import {
  BOAT_SKINS,
  COSTUMES,
  DRIFT_BOTTLE_CATALOG,
  JOURNAL_NOTES,
  QUIET_LAUNCH_MILESTONES,
  type BottleId,
} from './cosmetics';
import {
  formatNumber,
  getBiomeName,
  getBoatSkinCopy,
  getBottleCopy,
  getChimeCopy,
  getCostumeCopy,
  getJournalNoteCopy,
  m,
} from './i18n';
import { CHIME_TIMBRES } from './missions';
import type { CraftType, StillwaterSaveV1 } from './persistence';
import { CHART_H, CHART_W, buildSanctuaryChartData } from './sanctuaryChart';
import type { DiurnalPace } from './scenarios';
import type { RGB, TimeOfDay, WeatherMode } from './theme';

export interface HudCallbacks {
  onToggleAutoDrift: () => boolean;
  onToggleAudio: () => Promise<boolean>;
  onChangeTime: (time: TimeOfDay) => void;
  onToggleDayCycle: (enabled: boolean) => void;
  onChangeDiurnalPace?: (pace: DiurnalPace) => void;
  onChangeWeather: (weather: WeatherMode) => void;
  onEquipChime?: (chimeId: AudioChimeTimbre) => void;
  onSelectActiveBottle?: (bottleId: string | null) => void;
  onChangeVolume: (channel: VolumeChannel, value: number) => void;
  onRingChime: () => void;
  onReleaseWishLantern: () => void;
  onResetJourney?: () => void;
  onPreviewCosmetics?: (costumeId: string | null, skinId: string | null) => void;
  onClearPreviewCosmetics?: () => void;
  onEquipCostume?: (costumeId: string) => void;
  onEquipBoatSkin?: (skinId: string) => void;
  onPreviewCraft?: (craft: CraftType | null) => void;
  onSelectCraft?: (craft: CraftType) => void;
  onOpenBottleLetter?: () => void;
  onCloseBottleLetter?: () => void;
  onStartInkPressRitual?: () => void;
  onJournalReceipt?: () => void;
}

export interface PondJournalStats {
  frogsLeaped: number;
  fishBreached: number;
  dragonfliesPerched: number;
  wishLanterns: number;
}

export interface MooringPierStatus {
  kind: 'boathouse' | 'outpost';
  biomeId: BiomeId;
}

export type UnlockRitualStyle = 'water-reflection' | 'ink-press';

export interface UnlockRitualPayload {
  id: string;
  style: UnlockRitualStyle;
  title: string;
  subtitle?: string;
  stampAssetPath: string;
  worldAnchor?: { x: number; z: number };
  journalTab?: 'sightings' | 'stamps' | 'wardrobe';
}

type UnlockRitualTask = {
  payload: UnlockRitualPayload;
  start: (handoff: (screenX: number, screenY: number) => void) => void;
};

interface GuideEntry {
  label: () => string;
  desktop: () => string;
  touch: () => string;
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
  },
  {
    label: m.guide_row_chime,
    desktop: m.guide_row_chime_desktop,
    touch: m.guide_row_chime_touch,
  },
  {
    label: m.guide_row_lantern,
    desktop: m.guide_row_lantern_desktop,
    touch: m.guide_row_lantern_touch,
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

export class HudController {
  private readonly hudTop = document.getElementById('hudTop') as HTMLElement | null;
  private readonly discoveryBanner = document.getElementById('discoveryBanner') as HTMLElement;
  private readonly biomeLabel = document.getElementById('biomeLabel') as HTMLElement;
  private readonly sanctuaryProgress = document.getElementById('sanctuaryProgress') as HTMLElement;
  private readonly landmarkCount = document.getElementById('landmarkCount') as HTMLElement;
  private readonly activeSourcesBadge = document.getElementById(
    'activeSourcesBadge',
  ) as HTMLElement;
  private readonly autoDriftBtn = document.getElementById('autoDriftBtn') as HTMLButtonElement;
  private readonly muteBtn = document.getElementById('muteBtn') as HTMLButtonElement;
  private readonly muteTip = document.getElementById('muteTip') as HTMLElement;
  private readonly settingsBtn = document.getElementById('settingsBtn') as HTMLButtonElement;
  private readonly journalBtn = document.getElementById('journalBtn') as HTMLButtonElement;
  private readonly journalUnreadPip = document.createElement('span');
  private readonly helpBtn = document.getElementById('helpBtn') as HTMLButtonElement;
  private readonly zenBtn = document.getElementById('zenBtn') as HTMLButtonElement;
  private readonly settingsDrawer = document.getElementById('settingsDrawer') as HTMLElement;
  private readonly helpDrawer = document.getElementById('helpDrawer') as HTMLElement;
  private readonly guideList = document.getElementById('guideList') as HTMLElement | null;
  private readonly wardrobeDrawer = document.getElementById('wardrobeDrawer') as HTMLElement;
  private readonly wardrobePierName = document.getElementById('wardrobePierName') as HTMLElement;
  private readonly wardrobeCostumeList = document.getElementById(
    'wardrobeCostumeList',
  ) as HTMLElement;
  private readonly wardrobeSkinList = document.getElementById('wardrobeSkinList') as HTMLElement;
  private readonly wardrobeSkinNote = document.getElementById('wardrobeSkinNote') as HTMLElement;
  private readonly wardrobeLaunchCard = document.getElementById(
    'wardrobeLaunchCard',
  ) as HTMLElement;
  private readonly journalBackdrop = document.getElementById(
    'journalBackdrop',
  ) as HTMLElement | null;
  private readonly journalDrawer = document.getElementById('journalDrawer') as HTMLElement;
  private readonly bottleLetterBackdrop = document.getElementById(
    'bottleLetterBackdrop',
  ) as HTMLElement;
  private readonly bottleLetterSheet = document.getElementById('bottleLetterSheet') as HTMLElement;
  private readonly bottleLetterOrigin = document.getElementById('bottleLetterOrigin') as HTMLElement;
  private readonly bottleLetterTitle = document.getElementById('bottleLetterTitle') as HTMLElement;
  private readonly bottleLetterBody = document.getElementById('bottleLetterBody') as HTMLElement;
  private readonly bottleLetterKeep = document.getElementById('bottleLetterKeep') as HTMLButtonElement;
  private letterCloseTimer = 0;
  private letterSettleTimer = 0;
  private readonly journalNotesGrid = document.getElementById('journalNotesGrid') as HTMLElement;
  private readonly journalTallyBar = document.getElementById('journalTallyBar') as HTMLElement;
  private readonly journalStampsGrid = document.getElementById('journalStampsGrid') as HTMLElement;
  private readonly postcardDetail = document.getElementById('postcardDetail') as HTMLElement;
  private readonly chartMapImg = document.getElementById('chartMapImg') as HTMLImageElement;
  private readonly chartModeToggle = document.getElementById(
    'chartModeToggle',
  ) as HTMLButtonElement;
  private readonly sanctuaryMapOverlay = document.getElementById(
    'sanctuaryMapOverlay',
  ) as HTMLElement;
  private readonly firstHint = document.getElementById('firstHint') as HTMLElement;
  private readonly compassWrap = document.getElementById('compassWrap') as HTMLElement;
  private readonly compassBtn = document.getElementById('compassBtn') as HTMLButtonElement;
  private readonly compassNeedle = document.getElementById('compassNeedle') as HTMLElement;
  private readonly coordsText = document.getElementById('coordsText') as HTMLElement;
  private readonly speedText = document.getElementById('speedText') as HTMLElement;
  private readonly btnChime = document.getElementById('btnChime') as HTMLButtonElement;
  private readonly btnWishLantern = document.getElementById('btnWishLantern') as HTMLButtonElement;
  private readonly zenRestoreBtn = document.getElementById('zenRestoreBtn') as HTMLButtonElement;
  private readonly dayCycleToggle = document.getElementById('dayCycleToggle') as HTMLButtonElement;
  private readonly chimeGroup = document.getElementById('chimeGroup') as HTMLElement;
  private readonly resetJourneyBtn = document.getElementById(
    'resetJourneyBtn',
  ) as HTMLButtonElement;
  private readonly mooringPill = document.getElementById('mooringPill') as HTMLButtonElement;

  private readonly statFrogs = document.getElementById('statFrogs') as HTMLElement;
  private readonly statFish = document.getElementById('statFish') as HTMLElement;
  private readonly statDragonflies = document.getElementById('statDragonflies') as HTMLElement;
  private readonly statLanterns = document.getElementById('statLanterns') as HTMLElement;

  private hintDismissed = false;
  private dayCycleActive = false;
  private bannerTween: gsap.core.Tween | null = null;
  private latestSave: StillwaterSaveV1 | null = null;
  private mooredPier: MooringPierStatus | null = null;
  private selectedBottleIdx = 0;
  private chartParchmentMode = false;
  private audioOn = true;
  private isTouchDevice = false;
  private coarsePointerQuery: MediaQueryList | null = null;
  private readonly unlockQueue: UnlockRitualTask[] = [];
  private unlockRitualActive = false;
  private unlockPumpTimer = 0;

  constructor(private readonly cb: HudCallbacks) {
    this.journalUnreadPip.className = 'journal-unread-pip hidden';
    this.journalUnreadPip.setAttribute('aria-hidden', 'true');
    this.journalBtn.appendChild(this.journalUnreadPip);
    this.detectPointerMode();
    this.chartMapImg.alt = m.journal_chart_alt();
    this.wireControls();
    this.syncInputCopy();
    this.syncHudTopInset();
  }

  private detectPointerMode(): void {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    this.coarsePointerQuery = window.matchMedia('(pointer: coarse)');
    const computeTouch = (): boolean => {
      const hasFine = window.matchMedia('(pointer: fine)').matches;
      return Boolean(
        this.coarsePointerQuery?.matches || (!hasFine && navigator.maxTouchPoints > 0),
      );
    };
    this.isTouchDevice = computeTouch();
    this.coarsePointerQuery.addEventListener('change', () => {
      this.isTouchDevice = computeTouch();
      this.syncInputCopy();
    });
  }

  private syncInputCopy(): void {
    if (!this.hintDismissed && this.firstHint) {
      this.firstHint.textContent = this.isTouchDevice
        ? m.hud_first_hint_touch()
        : m.hud_first_hint_desktop();
    }
    if (this.guideList) {
      this.guideList.replaceChildren();
      for (const entry of GUIDE_ENTRIES) {
        const li = document.createElement('li');
        const label = document.createElement('span');
        label.textContent = entry.label();
        const badge = document.createElement('em');
        badge.textContent = this.isTouchDevice ? entry.touch() : entry.desktop();
        li.append(label, badge);
        this.guideList.appendChild(li);
      }
    }
    this.syncMooringPillText();
    this.syncMuteTipText();
  }

  private formatMooringPierName(pier: MooringPierStatus): string {
    return pier.kind === 'boathouse'
      ? m.hud_pier_origin_boathouse()
      : m.hud_pier_outpost({ biomeName: getBiomeName(pier.biomeId) });
  }

  private syncMooringPillText(): void {
    if (!this.mooredPier) return;
    const pierName = this.formatMooringPierName(this.mooredPier);
    this.mooringPill.textContent = this.isTouchDevice
      ? m.hud_mooring_pill_touch({ pierName })
      : m.hud_mooring_pill_desktop({ pierName });
  }

  private syncMuteTipText(): void {
    if (this.isTouchDevice) {
      this.muteTip.textContent = this.audioOn ? m.hud_audio_on() : m.hud_audio_off();
    } else {
      this.muteTip.textContent = this.audioOn ? m.hud_audio_on_key() : m.hud_audio_off_key();
    }
  }

  private syncHudTopInset(): void {
    if (!this.hudTop) return;
    const rect = this.hudTop.getBoundingClientRect();
    if (rect.bottom > 0) {
      document.documentElement.style.setProperty('--hud-top-bottom', `${Math.ceil(rect.bottom)}px`);
    }
  }

  private wireControls(): void {
    this.autoDriftBtn.addEventListener('click', () => {
      const active = this.cb.onToggleAutoDrift();
      this.setAutoDriftActive(active);
    });

    this.muteBtn.addEventListener('click', async () => {
      const on = await this.cb.onToggleAudio();
      this.setAudioActive(on);
    });

    this.settingsBtn.addEventListener('click', () => this.toggleDrawer('settings'));
    this.helpBtn.addEventListener('click', () => this.toggleDrawer('help'));
    this.journalBtn.addEventListener('click', () => this.toggleJournal());
    document
      .getElementById('closeSettingsBtn')
      ?.addEventListener('click', () => this.closeDrawers());
    document.getElementById('closeHelpBtn')?.addEventListener('click', () => this.closeDrawers());
    document
      .getElementById('closeWardrobeBtn')
      ?.addEventListener('click', () => this.closeWardrobe());
    document
      .getElementById('closeJournalBtn')
      ?.addEventListener('click', () => this.toggleJournal(false));
    this.journalBackdrop?.addEventListener('click', () => this.toggleJournal(false));
    this.bottleLetterBackdrop.addEventListener('click', (event) => {
      if (event.target === this.bottleLetterBackdrop) this.closeBottleLetter();
    });
    this.bottleLetterKeep.addEventListener('click', () => this.closeBottleLetter());
    document.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Tab' && this.bottleLetterBackdrop.classList.contains('is-open')) {
          event.preventDefault();
          this.bottleLetterKeep.focus({ preventScroll: true });
        }
      },
      true,
    );

    // Blur HUD and drawer buttons after pointer clicks so Space doesn't re-trigger them
    document.addEventListener('click', (e) => {
      if (e.detail <= 0) return;
      if (e.target instanceof Element) {
        const btn = e.target.closest('button');
        if (btn instanceof HTMLButtonElement) {
          btn.blur();
        }
      }
    });

    window.addEventListener('resize', () => this.syncHudTopInset());

    this.mooringPill.addEventListener('click', () => {
      if (this.mooredPier) {
        this.toggleWardrobe();
      }
    });

    const journalTabs = document.querySelectorAll<HTMLButtonElement>('#journalDrawer .journal-tab');
    const panes: Record<string, HTMLElement | null> = {
      notes: document.getElementById('tabFieldNotes'),
      postcards: document.getElementById('tabPostcards'),
      chart: document.getElementById('tabSanctuary'),
    };
    for (const tabBtn of journalTabs) {
      tabBtn.addEventListener('click', () => {
        const target = tabBtn.dataset.tab ?? 'notes';
        for (const other of journalTabs) {
          const active = other === tabBtn;
          other.classList.toggle('active', active);
          other.setAttribute('aria-selected', String(active));
        }
        for (const [k, pane] of Object.entries(panes)) {
          pane?.classList.toggle('active', k === target);
        }
      });
    }

    this.chartModeToggle.addEventListener('click', () => {
      this.chartParchmentMode = !this.chartParchmentMode;
      this.chartMapImg.src = this.chartParchmentMode
        ? '/assets/map/sanctuary_chart_parchment.webp'
        : '/assets/map/sanctuary_chart_illustrated.webp';
      this.chartModeToggle.textContent = this.chartParchmentMode
        ? m.journal_chart_illustrated()
        : m.journal_chart_minimal_parchment();
    });

    this.zenBtn.addEventListener('click', () => this.toggleZen());
    this.zenRestoreBtn.addEventListener('click', () => this.toggleZen(false));

    this.compassBtn.addEventListener('click', () => {
      const open = this.compassWrap.classList.toggle('show-details');
      this.compassBtn.setAttribute('aria-expanded', String(open));
    });

    this.btnChime.addEventListener('click', () => {
      this.pulseChimeButton();
      this.cb.onRingChime();
    });

    this.btnWishLantern.addEventListener('click', () => {
      gsap.fromTo(
        this.btnWishLantern,
        { scale: 1.15 },
        { scale: 1, duration: 0.35, ease: 'back.out(2)' },
      );
      this.cb.onReleaseWishLantern();
    });

    this.dayCycleToggle.addEventListener('click', () => {
      this.dayCycleActive = !this.dayCycleActive;
      this.dayCycleToggle.classList.toggle('active', this.dayCycleActive);
      this.dayCycleToggle.setAttribute('aria-pressed', String(this.dayCycleActive));
      this.cb.onToggleDayCycle(this.dayCycleActive);
    });

    const timeBtns = document.querySelectorAll<HTMLButtonElement>('#timeGroup .glyph-choice');
    for (const btn of timeBtns) {
      btn.addEventListener('click', () => {
        const time = btn.dataset.time as TimeOfDay | undefined;
        if (!time) return;
        this.setTimeButton(time);
        this.dayCycleActive = false;
        this.dayCycleToggle.classList.remove('active');
        this.dayCycleToggle.setAttribute('aria-pressed', 'false');
        this.cb.onToggleDayCycle(false);
        this.cb.onChangeTime(time);
      });
    }

    const weatherBtns = document.querySelectorAll<HTMLButtonElement>('#weatherGroup .glyph-choice');
    for (const btn of weatherBtns) {
      btn.addEventListener('click', () => {
        const weather = btn.dataset.weather as WeatherMode | undefined;
        if (!weather) return;
        for (const other of weatherBtns) other.classList.remove('active');
        btn.classList.add('active');
        this.cb.onChangeWeather(weather);
      });
    }

    const paceBtns = document.querySelectorAll<HTMLButtonElement>('#diurnalPaceGroup .pace-btn');
    for (const btn of paceBtns) {
      btn.addEventListener('click', () => {
        const pace = btn.dataset.pace as DiurnalPace | undefined;
        if (!pace) return;
        for (const other of paceBtns) other.classList.remove('active');
        btn.classList.add('active');
        this.cb.onChangeDiurnalPace?.(pace);
      });
    }

    // Wire custom dot-and-ripple ink volume tracks (pointer drag + keyboard arrows)
    const rows = document.querySelectorAll<HTMLElement>('.ink-track-row');
    for (const row of rows) {
      const channel = row.dataset.channel as VolumeChannel | undefined;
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
        this.cb.onChangeVolume(channel, clamped / 100);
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

    this.resetJourneyBtn.addEventListener('click', () => {
      if (window.confirm(m.hud_reset_confirm())) {
        this.cb.onResetJourney?.();
      }
    });
  }

  public setAutoDriftActive(active: boolean): void {
    this.autoDriftBtn.classList.toggle('active', active);
    this.autoDriftBtn.setAttribute('aria-pressed', String(active));
  }

  public setAudioActive(on: boolean): void {
    this.audioOn = on;
    this.muteBtn.classList.toggle('audio-on', on);
    this.muteBtn.setAttribute('aria-pressed', String(on));
    this.syncMuteTipText();
  }

  public setTimeButton(time: TimeOfDay): void {
    const timeBtns = document.querySelectorAll<HTMLButtonElement>('#timeGroup .glyph-choice');
    for (const b of timeBtns) {
      b.classList.toggle('active', b.dataset.time === time);
    }
  }

  public updateBiomeLabel(name: string): void {
    this.biomeLabel.textContent = name;
    this.syncHudTopInset();
  }

  public setMooringStatus(pier: MooringPierStatus | null): void {
    this.mooredPier = pier;
    if (pier) {
      this.syncMooringPillText();
      this.mooringPill.classList.remove('hidden');
    } else {
      this.mooringPill.textContent = '';
      this.mooringPill.classList.add('hidden');
      this.closeWardrobe();
    }
    this.syncHudTopInset();
  }

  public syncSaveView(save: StillwaterSaveV1): void {
    this.latestSave = save;
    this.renderChimeSelector(save);
    this.renderWardrobe(save);
    this.renderJournal(save);
  }

  public setCompassGlint(intensity: number): void {
    const active = intensity > 0.05;
    this.compassNeedle.classList.toggle('glint', active);
    this.compassNeedle.style.filter = active
      ? `drop-shadow(0 0 ${(4 + intensity * 7).toFixed(1)}px rgba(242, 194, 124, ${(0.55 + intensity * 0.45).toFixed(2)}))`
      : '';
  }

  private renderChimeSelector(save: StillwaterSaveV1): void {
    if (!this.chimeGroup) return;
    this.chimeGroup.replaceChildren();
    for (const chime of CHIME_TIMBRES) {
      const unlocked = save.unlockedChimes.includes(chime.id);
      const equipped = save.equippedChime === chime.id;
      const copy = getChimeCopy(chime.id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = equipped ? 'chime-btn active' : 'chime-btn';
      btn.disabled = !unlocked;
      btn.title = copy.clue;

      const title = document.createElement('span');
      title.textContent = copy.name;
      const sub = document.createElement('span');
      sub.className = 'chime-sub';
      sub.textContent = equipped
        ? m.atmosphere_chime_equipped()
        : unlocked
          ? m.atmosphere_chime_ready()
          : m.atmosphere_chime_stamps_required({ count: formatNumber(chime.requiredStamps) });

      btn.append(title, sub);
      if (unlocked) {
        btn.addEventListener('click', () => {
          this.cb.onEquipChime?.(chime.id as AudioChimeTimbre);
        });
      }
      this.chimeGroup.appendChild(btn);
    }
  }

  public toggleWardrobe(force?: boolean): void {
    if (!this.mooredPier) {
      this.closeWardrobe();
      return;
    }
    const open = force ?? !this.wardrobeDrawer.classList.contains('open');
    if (!open) {
      this.closeWardrobe();
      return;
    }
    this.closeDrawers();
    this.syncHudTopInset();
    this.wardrobePierName.textContent = this.formatMooringPierName(this.mooredPier);
    if (this.latestSave) this.renderWardrobe(this.latestSave);
    this.wardrobeDrawer.classList.add('open');
    this.mooringPill.setAttribute('aria-expanded', 'true');
    gsap.fromTo(
      this.wardrobeDrawer,
      { opacity: 0, y: -6 },
      { opacity: 1, y: 0, duration: 0.24, ease: 'power2.out', clearProps: 'transform,opacity' },
    );
  }

  public closeWardrobe(): void {
    this.wardrobeDrawer.classList.remove('open');
    this.mooringPill.setAttribute('aria-expanded', 'false');
    this.cb.onClearPreviewCosmetics?.();
  }

  private getBottleLetterPaper(
    biomeId: BiomeId,
    time: TimeOfDay,
  ): { asset: string; ink: string } {
    if (time === 'dawn') {
      return { asset: '/assets/postcards/02_dawn_blush.png', ink: '#1E242B' };
    }
    if (biomeId === 'silver_bend' || biomeId === 'willow_drift' || biomeId === 'dragonfly_reach') {
      return { asset: '/assets/postcards/03_seasalt_mist.png', ink: '#152028' };
    }
    if (
      time === 'jade' ||
      biomeId === 'whispering_reeds' ||
      biomeId === 'quiet_marsh' ||
      biomeId === 'mossy_shallows'
    ) {
      return { asset: '/assets/postcards/01_cream_linen.png', ink: '#161E24' };
    }
    return { asset: '/assets/postcards/04_dusk_amber.png', ink: '#231B15' };
  }

  public openBottleLetterModal(bottleId: BottleId, biomeId: BiomeId, time: TimeOfDay): void {
    const entry = DRIFT_BOTTLE_CATALOG.find((bottle) => bottle.id === bottleId);
    if (!entry) return;
    const copy = getBottleCopy(bottleId);
    const paper = this.getBottleLetterPaper(biomeId, time);

    window.clearTimeout(this.letterCloseTimer);
    window.clearTimeout(this.letterSettleTimer);
    this.closeDrawers();
    this.bottleLetterOrigin.textContent = getBiomeName(biomeId);
    this.bottleLetterTitle.textContent = copy.title;
    this.bottleLetterBody.textContent = copy.quote;
    this.bottleLetterBody.setAttribute('dir', 'auto');
    this.bottleLetterSheet.style.setProperty('--letter-paper', `url("${paper.asset}")`);
    this.bottleLetterSheet.style.setProperty('--letter-ink', paper.ink);
    this.bottleLetterBackdrop.classList.remove('is-closing', 'is-settled');
    this.bottleLetterBackdrop.classList.add('is-open');
    this.bottleLetterBackdrop.setAttribute('aria-hidden', 'false');
    this.cb.onOpenBottleLetter?.();

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.bottleLetterBackdrop.classList.add('is-settled');
    } else {
      // Begin ink fade-in during the unfurl rather than leaving the parchment blank
      this.letterSettleTimer = window.setTimeout(() => {
        this.bottleLetterBackdrop.classList.add('is-settled');
      }, 160);
    }
    window.setTimeout(() => {
      if (this.bottleLetterBackdrop.classList.contains('is-open')) {
        this.bottleLetterKeep.focus({ preventScroll: true });
      }
    }, 180);
  }

  public closeBottleLetter(): boolean {
    if (!this.bottleLetterBackdrop.classList.contains('is-open')) return false;
    window.clearTimeout(this.letterSettleTimer);
    this.bottleLetterBackdrop.classList.remove('is-open', 'is-settled');
    this.bottleLetterBackdrop.classList.add('is-closing');
    this.bottleLetterBackdrop.setAttribute('aria-hidden', 'true');
    this.bottleLetterKeep.blur();
    this.cb.onCloseBottleLetter?.();

    const duration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 350;
    this.letterCloseTimer = window.setTimeout(() => {
      this.bottleLetterBackdrop.classList.remove('is-closing');
      this.scheduleUnlockRitualPump();
    }, duration);
    return true;
  }

  public enqueueUnlockRitual(
    payload: UnlockRitualPayload,
    start: (handoff: (screenX: number, screenY: number) => void) => void,
  ): void {
    this.unlockQueue.push({ payload, start });
    this.scheduleUnlockRitualPump();
  }

  private scheduleUnlockRitualPump(): void {
    window.clearTimeout(this.unlockPumpTimer);
    this.unlockPumpTimer = window.setTimeout(() => this.pumpUnlockRitualQueue(), 0);
  }

  private pumpUnlockRitualQueue(): void {
    if (this.unlockRitualActive || this.unlockQueue.length === 0 || this.isOverlayOpen()) return;
    const task = this.unlockQueue.shift();
    if (!task) return;
    this.unlockRitualActive = true;
    let completed = false;
    const complete = (): void => {
      if (completed) return;
      completed = true;
      this.unlockRitualActive = false;
      this.scheduleUnlockRitualPump();
    };

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.showReducedMotionUnlock(task.payload, complete);
    } else if (task.payload.style === 'ink-press') {
      this.cb.onStartInkPressRitual?.();
      this.playInkPressRitual(task.payload, complete);
    } else {
      task.start((screenX, screenY) =>
        this.animateWaterStampFlight(task.payload, screenX, screenY, complete),
      );
    }
  }

  private showReducedMotionUnlock(payload: UnlockRitualPayload, complete: () => void): void {
    this.presentUnlockReceipt(payload);
    window.setTimeout(complete, 1800);
  }

  private playInkPressRitual(payload: UnlockRitualPayload, complete: () => void): void {
    const slip = document.createElement('button');
    slip.type = 'button';
    slip.className = 'stamp-ink-slip';
    slip.setAttribute('aria-label', payload.title);
    const stamp = document.createElement('img');
    stamp.src = payload.stampAssetPath;
    stamp.alt = '';
    const title = document.createElement('span');
    title.textContent = payload.title;
    const subtitle = document.createElement('small');
    subtitle.textContent = payload.subtitle ?? '';
    slip.append(stamp, title, subtitle);
    document.body.appendChild(slip);

    let dismissed = false;
    const removeSlip = (): void => {
      if (dismissed) return;
      dismissed = true;
      window.clearTimeout(arcTimer);
      slip.remove();
    };
    const openJournal = (): void => {
      removeSlip();
      this.toggleJournal(true);
      if (payload.journalTab) {
        const tab = payload.journalTab === 'stamps' ? 'postcards' : 'notes';
        document.querySelector<HTMLButtonElement>(`.journal-tab[data-tab="${tab}"]`)?.click();
      }
      complete();
    };
    slip.addEventListener('click', openJournal);
    const arcTimer = window.setTimeout(() => {
      if (dismissed) return;
      const rect = slip.getBoundingClientRect();
      slip.classList.add('is-dissolving');
      this.animateWaterStampFlight(
        payload,
        rect.left + rect.width * 0.5,
        rect.top + rect.height * 0.44,
        complete,
      );
      window.setTimeout(removeSlip, 340);
    }, 2250);
    window.setTimeout(() => slip.classList.add('is-pressed'), 450);
  }

  private animateWaterStampFlight(
    payload: UnlockRitualPayload,
    startX: number,
    startY: number,
    complete: () => void,
  ): void {
    const mote = document.createElement('div');
    mote.className = 'water-stamp-mote';
    mote.setAttribute('aria-hidden', 'true');
    const image = document.createElement('img');
    image.src = payload.stampAssetPath;
    image.alt = '';
    mote.appendChild(image);
    document.body.appendChild(mote);

    const targetRect = this.journalBtn.getBoundingClientRect();
    const p0 = { x: startX, y: startY };
    const p2 = {
      x: targetRect.left + targetRect.width / 2,
      y: targetRect.top + targetRect.height / 2,
    };
    const p1 = { x: (p0.x + p2.x) / 2, y: Math.min(p0.y, p2.y) - 108 };
    const startedAt = performance.now();
    const duration = 960;
    let nextTrailAt = 90;

    const spawnTrailMote = (tx: number, ty: number): void => {
      const dot = document.createElement('span');
      dot.className = 'water-stamp-trail';
      dot.setAttribute('aria-hidden', 'true');
      dot.style.left = `${tx}px`;
      dot.style.top = `${ty}px`;
      document.body.appendChild(dot);
      window.setTimeout(() => dot.remove(), 460);
    };

    const tick = (now: number): void => {
      const elapsedMs = now - startedAt;
      const t = Math.min(1, elapsedMs / duration);
      const eased = t < 0.5 ? 4 * t ** 3 : 1 - ((-2 * t + 2) ** 3) / 2;
      const u = 1 - eased;
      const sway = Math.sin(t * Math.PI * 2) * 8 * (1 - t);
      const x = u * u * p0.x + 2 * u * eased * p1.x + eased * eased * p2.x + sway;
      const y = u * u * p0.y + 2 * u * eased * p1.y + eased * eased * p2.y;
      mote.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) scale(${1 - eased * 0.68})`;
      mote.style.opacity = String(Math.sin(Math.min(1, t * 4) * (Math.PI / 2)) * (1 - eased * 0.28));
      if (elapsedMs >= nextTrailAt && t < 0.88) {
        nextTrailAt += 115;
        spawnTrailMote(x, y);
      }
      if (t < 1) {
        requestAnimationFrame(tick);
      } else {
        mote.remove();
        this.presentUnlockReceipt(payload);
        window.setTimeout(complete, 240);
      }
    };
    mote.style.transform = `translate3d(${startX}px, ${startY}px, 0) translate(-50%, -50%)`;
    requestAnimationFrame(tick);
  }

  private presentUnlockReceipt(payload: UnlockRitualPayload): void {
    this.journalUnreadPip.classList.remove('hidden');
    this.journalBtn.classList.remove('journal-btn--received');
    void this.journalBtn.offsetWidth;
    this.journalBtn.classList.add('journal-btn--received');
    this.cb.onJournalReceipt?.();
    this.showDiscovery(m.hud_unlock_stamp_recorded({ name: payload.title }), false);
    window.setTimeout(() => this.journalBtn.classList.remove('journal-btn--received'), 680);
  }

  public toggleJournal(force?: boolean): void {
    const open = force ?? !this.journalDrawer.classList.contains('open');
    if (!open) {
      this.journalBackdrop?.classList.remove('open');
      this.journalDrawer.classList.remove('open');
      this.journalBtn.classList.remove('active');
      this.journalBtn.setAttribute('aria-expanded', 'false');
      this.scheduleUnlockRitualPump();
      return;
    }
    this.journalUnreadPip.classList.add('hidden');
    this.closeDrawers();
    if (this.latestSave) this.renderJournal(this.latestSave);
    this.journalBackdrop?.classList.add('open');
    this.journalDrawer.classList.add('open');
    this.journalBtn.classList.add('active');
    this.journalBtn.setAttribute('aria-expanded', 'true');
    gsap.fromTo(
      this.journalDrawer,
      { opacity: 0, y: -8 },
      { opacity: 1, y: 0, duration: 0.24, ease: 'power2.out', clearProps: 'transform,opacity' },
    );
  }

  public isOverlayOpen(): boolean {
    return (
      this.settingsDrawer.classList.contains('open') ||
      this.helpDrawer.classList.contains('open') ||
      this.wardrobeDrawer.classList.contains('open') ||
      this.journalDrawer.classList.contains('open') ||
      this.bottleLetterBackdrop.classList.contains('is-open') ||
      this.bottleLetterBackdrop.classList.contains('is-closing')
    );
  }

  private renderWardrobe(save: StillwaterSaveV1): void {
    this.renderWardrobeGroup(
      this.wardrobeCostumeList,
      COSTUMES.map((c) => {
        const copy = getCostumeCopy(c.id);
        return {
          id: c.id,
          name: copy.name,
          swatch: `#${c.palette.torso.toString(16).padStart(6, '0')}`,
          tagline: copy.tagline,
          clue: copy.clue,
          unlocked: save.unlockedCostumes.includes(c.id),
          equipped: save.equippedCostume === c.id,
        };
      }),
      (id) => this.cb.onPreviewCosmetics?.(id, null),
      (id) => this.cb.onEquipCostume?.(id),
    );

    this.renderWardrobeGroup(
      this.wardrobeSkinList,
      BOAT_SKINS.map((s) => {
        const copy = getBoatSkinCopy(s.id);
        return {
          id: s.id,
          name: copy.name,
          swatch: `#${s.palette.hull.toString(16).padStart(6, '0')}`,
          tagline: copy.tagline,
          clue: copy.clue,
          unlocked: save.unlockedBoatSkins.includes(s.id),
          equipped: save.equippedBoatSkin === s.id,
        };
      }),
      (id) => this.cb.onPreviewCosmetics?.(null, id),
      (id) => this.cb.onEquipBoatSkin?.(id),
    );

    const launchActive = save.quietLaunchUnlocked && save.activeCraft === 'quiet_launch';
    this.wardrobeSkinList.classList.toggle('wardrobe-dimmed', launchActive);
    this.wardrobeSkinNote.textContent = launchActive ? m.wardrobe_skin_note() : '';

    this.renderWardrobeLaunchCard(save);
  }

  private renderWardrobeLaunchCard(save: StillwaterSaveV1): void {
    const card = this.wardrobeLaunchCard;
    if (!card) return;
    card.replaceChildren();
    card.classList.toggle('locked', !save.quietLaunchUnlocked);

    const title = document.createElement('div');
    title.className = 'wardrobe-launch-title';

    if (!save.quietLaunchUnlocked) {
      title.textContent = m.wardrobe_launch_title();
      const progress = document.createElement('div');
      progress.className = 'wardrobe-launch-progress';
      const litCount = Math.min(save.litSanctuaries.length, QUIET_LAUNCH_MILESTONES.sanctuaries);
      const bottleCount = Math.min(
        save.bottlesCompleted.length,
        QUIET_LAUNCH_MILESTONES.completedBottles,
      );
      progress.textContent = m.wardrobe_launch_progress({
        lit: formatNumber(litCount),
        sanctuaries: formatNumber(QUIET_LAUNCH_MILESTONES.sanctuaries),
        bottles: formatNumber(bottleCount),
        completed: formatNumber(QUIET_LAUNCH_MILESTONES.completedBottles),
      });

      const clue = document.createElement('div');
      clue.className = 'wardrobe-clue';
      clue.textContent = m.wardrobe_launch_restore_clue();

      card.append(title, progress, clue);
      return;
    }

    title.textContent = m.wardrobe_vessel_switcher();
    const grid = document.createElement('div');
    grid.className = 'wardrobe-craft-grid';
    grid.onmouseleave = () => this.cb.onPreviewCraft?.(null);

    const options: { id: CraftType; label: string; sub: string }[] = [
      {
        id: 'skiff',
        label: m.wardrobe_craft_skiff_name(),
        sub: m.wardrobe_craft_skiff_sub(),
      },
      {
        id: 'quiet_launch',
        label: m.wardrobe_craft_launch_name(),
        sub: m.wardrobe_craft_launch_sub(),
      },
    ];

    for (const opt of options) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wardrobe-craft-btn';
      const isActive = save.activeCraft === opt.id;
      if (isActive) btn.classList.add('active');

      const nameRow = document.createElement('div');
      nameRow.className = 'wardrobe-item-title';
      nameRow.textContent = opt.label;
      if (isActive) {
        const badge = document.createElement('span');
        badge.className = 'wardrobe-badge';
        badge.textContent = m.wardrobe_status_active();
        nameRow.appendChild(badge);
      }

      const sub = document.createElement('div');
      sub.className = 'wardrobe-craft-sub';
      sub.textContent = opt.sub;

      btn.append(nameRow, sub);
      btn.addEventListener('mouseenter', () => this.cb.onPreviewCraft?.(opt.id));
      btn.addEventListener('focus', () => this.cb.onPreviewCraft?.(opt.id));
      btn.addEventListener('click', () => this.cb.onSelectCraft?.(opt.id));
      grid.appendChild(btn);
    }

    card.append(title, grid);
  }

  private renderWardrobeGroup(
    host: HTMLElement,
    items: {
      id: string;
      name: string;
      swatch: string;
      tagline: string;
      clue: string;
      unlocked: boolean;
      equipped: boolean;
    }[],
    onPreview: (id: string) => void,
    onEquip: (id: string) => void,
  ): void {
    host.replaceChildren();
    host.onmouseleave = () => this.cb.onClearPreviewCosmetics?.();

    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wardrobe-item';
      if (item.equipped) btn.classList.add('wardrobe-active');
      if (!item.unlocked) btn.classList.add('wardrobe-locked');

      const swatch = document.createElement('span');
      swatch.className = 'wardrobe-swatch';
      swatch.style.backgroundColor = item.swatch;

      const body = document.createElement('div');
      body.className = 'wardrobe-item-body';

      const title = document.createElement('div');
      title.className = 'wardrobe-item-title';
      title.textContent = item.name;
      const badge = document.createElement('span');
      badge.className = 'wardrobe-badge';
      badge.textContent = item.equipped
        ? m.wardrobe_status_equipped()
        : item.unlocked
          ? m.wardrobe_status_unlocked()
          : m.wardrobe_status_locked();
      title.appendChild(badge);

      const desc = document.createElement('div');
      desc.className = 'wardrobe-clue';
      desc.textContent = item.unlocked ? item.tagline : item.clue;

      body.append(title, desc);
      btn.append(swatch, body);

      if (item.unlocked) {
        btn.addEventListener('mouseenter', () => onPreview(item.id));
        btn.addEventListener('focus', () => onPreview(item.id));
        btn.addEventListener('click', () => onEquip(item.id));
      }
      host.appendChild(btn);
    }
  }

  private renderJournal(save: StillwaterSaveV1): void {
    // Tab 1: Field Notes (16 watercolor vignettes)
    this.journalNotesGrid.replaceChildren();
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
      img.src = entry.image;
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
      this.journalNotesGrid.appendChild(card);
    }

    this.journalTallyBar.replaceChildren();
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
      this.journalTallyBar.appendChild(span);
    }

    // Tab 2: Drift-Bottle Postcards & Stamps (10 entries)
    this.journalStampsGrid.replaceChildren();
    DRIFT_BOTTLE_CATALOG.forEach((bottle, idx) => {
      const found =
        save.bottlesFound.includes(bottle.id) || save.bottlesCompleted.includes(bottle.id);
      const isTracked =
        save.activeBottleId === bottle.id && !save.bottlesCompleted.includes(bottle.id);
      const bottleCopy = getBottleCopy(bottle.id);
      const bottleBiomeName = getBiomeName(bottle.biomeId);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = idx === this.selectedBottleIdx ? 'stamp-btn active' : 'stamp-btn';
      if (isTracked) btn.classList.add('tracked');

      const img = document.createElement('img');
      img.className = found ? 'stamp-img' : 'stamp-img locked';
      img.src = bottle.stampImage;
      img.alt = bottleCopy.stampName;
      img.loading = 'lazy';

      const lbl = document.createElement('span');
      lbl.className = 'stamp-label';
      lbl.textContent = found
        ? bottleCopy.title
        : m.journal_stamp_locked_label({ number: bottle.number, biomeName: bottleBiomeName });

      btn.append(img, lbl);
      btn.addEventListener('click', () => {
        this.selectedBottleIdx = idx;
        this.renderJournal(save);
      });
      this.journalStampsGrid.appendChild(btn);
    });

    const activeBottle = DRIFT_BOTTLE_CATALOG[this.selectedBottleIdx] ?? DRIFT_BOTTLE_CATALOG[0];
    const activeFound =
      save.bottlesFound.includes(activeBottle.id) ||
      save.bottlesCompleted.includes(activeBottle.id);
    const activeCompleted = save.bottlesCompleted.includes(activeBottle.id);
    const activeCopy = getBottleCopy(activeBottle.id);
    const activeBiomeName = getBiomeName(activeBottle.biomeId);

    this.postcardDetail.replaceChildren();
    this.postcardDetail.className = activeFound ? 'postcard-stage' : 'postcard-stage locked';
    this.postcardDetail.style.backgroundImage = activeFound
      ? `url("${activeBottle.postcardBg}")`
      : 'none';

    const stampPreview = document.createElement('img');
    stampPreview.className = activeFound
      ? 'postcard-stamp-preview'
      : 'postcard-stamp-preview locked';
    stampPreview.src = activeBottle.stampImage;
    stampPreview.alt = activeCopy.stampName;

    const copy = document.createElement('div');
    copy.className = 'postcard-copy';
    const pTitle = document.createElement('div');
    pTitle.className = 'postcard-title';
    pTitle.textContent = m.journal_postcard_title({
      number: activeBottle.number,
      title: activeCopy.title,
      biomeName: activeBiomeName,
    });

    const pQuote = document.createElement('div');
    pQuote.className = 'postcard-quote';
    pQuote.textContent = activeFound
      ? m.journal_postcard_quote({ quote: activeCopy.quote })
      : m.journal_postcard_locked_quote({ biomeName: activeBiomeName });

    const pHint = document.createElement('div');
    pHint.className = 'postcard-hint';
    pHint.textContent = activeCompleted
      ? m.journal_postcard_stamp_earned({ stampName: activeCopy.stampName })
      : activeFound
        ? activeCopy.hint
        : m.journal_postcard_explore_hint();

    copy.append(pTitle, pQuote, pHint);
    if (activeFound && !activeCompleted) {
      const isTracked = save.activeBottleId === activeBottle.id;
      const trackBtn = document.createElement('button');
      trackBtn.type = 'button';
      trackBtn.className = isTracked ? 'postcard-track-btn active' : 'postcard-track-btn';
      trackBtn.textContent = isTracked ? m.journal_track_active() : m.journal_track_follow();
      trackBtn.addEventListener('click', () => {
        this.cb.onSelectActiveBottle?.(isTracked ? null : activeBottle.id);
      });
      copy.appendChild(trackBtn);
    }
    this.postcardDetail.append(copy, stampPreview);

    // Tab 3: Accurate Fog-of-War Dead-Reckoning Sanctuary Chart (SVG cartography)
    this.sanctuaryMapOverlay.replaceChildren();
    const chart = buildSanctuaryChartData(save);
    const svgNs = 'http://www.w3.org/2000/svg';
    const svgEl = <K extends keyof SVGElementTagNameMap>(
      tag: K,
      attrs: Record<string, string | number>,
    ): SVGElementTagNameMap[K] => {
      const node = document.createElementNS(svgNs, tag);
      for (const [k, v] of Object.entries(attrs)) {
        node.setAttribute(k, String(v));
      }
      return node;
    };

    const svg = svgEl('svg', {
      class: 'chart-svg',
      viewBox: `0 0 ${CHART_W} ${CHART_H}`,
      'aria-hidden': 'true',
    });

    const defs = svgEl('defs', {});
    const washFilter = svgEl('filter', {
      id: 'chartWatercolorWash',
      x: '-20%',
      y: '-20%',
      width: '140%',
      height: '140%',
    });
    washFilter.appendChild(svgEl('feGaussianBlur', { stdDeviation: '8' }));

    const glowFilter = svgEl('filter', {
      id: 'chartLanternGlow',
      x: '-70%',
      y: '-70%',
      width: '240%',
      height: '240%',
    });
    glowFilter.appendChild(svgEl('feGaussianBlur', { stdDeviation: '3.2', result: 'blur' }));
    const merge = svgEl('feMerge', {});
    merge.append(
      svgEl('feMergeNode', { in: 'blur' }),
      svgEl('feMergeNode', { in: 'SourceGraphic' }),
    );
    glowFilter.appendChild(merge);
    defs.append(washFilter, glowFilter);
    svg.appendChild(defs);

    // Layer 1: Soft feathered watercolor washes across discovered chunks only
    const washGroup = svgEl('g', { filter: 'url(#chartWatercolorWash)' });
    for (const cell of chart.cells) {
      const [r, g, b] = cell.tintRgb;
      washGroup.appendChild(
        svgEl('rect', {
          x: (cell.x - 3).toFixed(1),
          y: (cell.y - 3).toFixed(1),
          width: (cell.width + 6).toFixed(1),
          height: (cell.height + 6).toFixed(1),
          rx: '8',
          fill: `rgb(${r}, ${g}, ${b})`,
          'fill-opacity': '0.24',
        }),
      );
    }
    svg.appendChild(washGroup);

    // Layer 2: Soft frontier edges & hand-inked curved biome borders
    const borderGroup = svgEl('g', {});
    for (const edge of chart.borders) {
      const d = `M ${edge.x1.toFixed(1)} ${edge.y1.toFixed(1)} Q ${edge.cx.toFixed(1)} ${edge.cy.toFixed(1)} ${edge.x2.toFixed(1)} ${edge.y2.toFixed(1)}`;
      borderGroup.appendChild(
        svgEl('path', {
          d,
          fill: 'none',
          stroke:
            edge.kind === 'biome_border' ? 'rgba(34, 29, 24, 0.56)' : 'rgba(45, 38, 30, 0.16)',
          'stroke-width': edge.kind === 'biome_border' ? '1.35' : '1',
          'stroke-dasharray': edge.kind === 'biome_border' ? '5 3.5' : '2 5',
          'stroke-linecap': 'round',
        }),
      );
    }
    svg.appendChild(borderGroup);

    // Layer 3: Origin Boathouse & discovered Outpost Piers
    const pierGroup = svgEl('g', {});
    for (const pier of chart.piers) {
      if (pier.kind === 'boathouse') {
        const px = pier.x.toFixed(1);
        pierGroup.appendChild(
          svgEl('path', {
            d: `M ${(pier.x - 6).toFixed(1)} ${(pier.y + 1).toFixed(1)} L ${px} ${(pier.y - 5).toFixed(1)} L ${(pier.x + 6).toFixed(1)} ${(pier.y + 1).toFixed(1)} L ${(pier.x + 4.5).toFixed(1)} ${(pier.y + 5).toFixed(1)} L ${(pier.x - 4.5).toFixed(1)} ${(pier.y + 5).toFixed(1)} Z`,
            fill: '#8b6345',
            stroke: '#10161b',
            'stroke-width': '1.1',
            'stroke-linejoin': 'round',
          }),
        );
        const label = svgEl('text', {
          x: px,
          y: (pier.y - 10).toFixed(1),
          class: 'chart-boathouse-text',
          'text-anchor': 'middle',
        });
        label.textContent = m.journal_chart_boathouse();
        pierGroup.appendChild(label);
      } else {
        const marker = svgEl('circle', {
          cx: pier.x.toFixed(1),
          cy: pier.y.toFixed(1),
          r: '2.6',
          fill: 'none',
          stroke: '#5c4738',
          'stroke-width': '1.2',
        });
        marker.appendChild(svgEl('title', {})).textContent = m.journal_chart_outpost_pier();
        pierGroup.appendChild(marker);
      }
    }
    svg.appendChild(pierGroup);

    // Layer 4: Exact lit stone sanctuaries
    const sanctuaryGroup = svgEl('g', {});
    for (const s of chart.sanctuaries) {
      const dot = svgEl('circle', {
        cx: s.x.toFixed(1),
        cy: s.y.toFixed(1),
        r: '4.4',
        fill: '#f2c27c',
        stroke: '#10161b',
        'stroke-width': '1.15',
        filter: 'url(#chartLanternGlow)',
      });
      dot.appendChild(svgEl('title', {})).textContent = m.journal_chart_sanctuary_tooltip({
        cx: formatNumber(s.cx),
        cz: formatNumber(s.cz),
      });
      sanctuaryGroup.appendChild(dot);
    }
    svg.appendChild(sanctuaryGroup);

    // Layer 5: Connected-component biome labels over their exact discovered territories
    const labelGroup = svgEl('g', {});
    for (const lbl of chart.labels) {
      const text = svgEl('text', {
        x: lbl.x.toFixed(1),
        y: lbl.y.toFixed(1),
        class: 'chart-biome-text',
        'text-anchor': 'middle',
        'dominant-baseline': 'middle',
      });
      text.textContent = getBiomeName(lbl.biomeId);
      labelGroup.appendChild(text);
    }
    svg.appendChild(labelGroup);

    this.sanctuaryMapOverlay.appendChild(svg);
  }

  public updateVignette(rgb: RGB, strength: number): void {
    const root = document.documentElement.style;
    root.setProperty(
      '--vignette-rgb',
      `${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])}`,
    );
    root.setProperty('--vignette-alpha', strength.toFixed(3));
  }

  public pulseChimeButton(): void {
    gsap.fromTo(
      this.btnChime,
      { rotation: -14, scale: 1.12 },
      { rotation: 0, scale: 1, duration: 0.45, ease: 'elastic.out(1.2, 0.4)' },
    );
  }

  public toggleDrawer(which: 'settings' | 'help'): void {
    const target = which === 'settings' ? this.settingsDrawer : this.helpDrawer;
    const other = which === 'settings' ? this.helpDrawer : this.settingsDrawer;
    const isOpen = target.classList.contains('open');

    other.classList.remove('open');
    this.settingsBtn.classList.remove('active');
    this.helpBtn.classList.remove('active');
    this.settingsBtn.setAttribute('aria-expanded', 'false');
    this.helpBtn.setAttribute('aria-expanded', 'false');

    if (isOpen) {
      target.classList.remove('open');
    } else {
      this.closeWardrobe();
      this.toggleJournal(false);
      this.syncHudTopInset();
      target.classList.add('open');
      const btn = which === 'settings' ? this.settingsBtn : this.helpBtn;
      btn.classList.add('active');
      btn.setAttribute('aria-expanded', 'true');
      gsap.fromTo(
        target,
        { opacity: 0, y: -6 },
        { opacity: 1, y: 0, duration: 0.24, ease: 'power2.out', clearProps: 'transform,opacity' },
      );
    }
  }

  public closeDrawers(): void {
    this.settingsDrawer.classList.remove('open');
    this.helpDrawer.classList.remove('open');
    this.wardrobeDrawer.classList.remove('open');
    this.journalBackdrop?.classList.remove('open');
    this.journalDrawer.classList.remove('open');
    this.settingsBtn.classList.remove('active');
    this.helpBtn.classList.remove('active');
    this.journalBtn.classList.remove('active');
    this.settingsBtn.setAttribute('aria-expanded', 'false');
    this.helpBtn.setAttribute('aria-expanded', 'false');
    this.journalBtn.setAttribute('aria-expanded', 'false');
    this.mooringPill.setAttribute('aria-expanded', 'false');
    this.cb.onClearPreviewCosmetics?.();
    this.scheduleUnlockRitualPump();
  }

  public toggleZen(force?: boolean): void {
    const next = force ?? !document.body.classList.contains('hud-hidden');
    document.body.classList.toggle('hud-hidden', next);
    this.zenBtn.classList.toggle('active', next);
    this.zenBtn.setAttribute('aria-pressed', String(next));
    if (next) this.closeDrawers();
  }

  public dismissFirstHint(): void {
    if (this.hintDismissed) return;
    this.hintDismissed = true;
    gsap.to(this.firstHint, {
      opacity: 0,
      y: 8,
      duration: 0.7,
      ease: 'power2.out',
      onComplete: () => this.firstHint.classList.add('hidden'),
    });
  }

  public showDiscovery(name: string, updateBiomeLabel = true): void {
    if (updateBiomeLabel) {
      this.biomeLabel.textContent = name;
      this.syncHudTopInset();
    }
    this.discoveryBanner.textContent = name;
    this.bannerTween?.kill();
    this.bannerTween = gsap.fromTo(
      this.discoveryBanner,
      { opacity: 0, y: -6 },
      {
        opacity: 0.94,
        y: 0,
        duration: 0.65,
        ease: 'power2.out',
        onComplete: () => {
          this.bannerTween = gsap.to(this.discoveryBanner, {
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
    this.landmarkCount.textContent = m.hud_sanctuary_lit({ count: formatNumber(count) });
    if (count > 0) {
      this.sanctuaryProgress.classList.add('has-lit');
      gsap.fromTo(
        this.sanctuaryProgress,
        { scale: 1.14 },
        { scale: 1, duration: 0.45, ease: 'back.out(2)' },
      );
    }
  }

  public updateNearbySources(count: number): void {
    this.activeSourcesBadge.textContent = m.hud_sources_nearby({ count: formatNumber(count) });
  }

  public updateJournal(stats: PondJournalStats): void {
    this.statFrogs.textContent = formatNumber(stats.frogsLeaped);
    this.statFish.textContent = formatNumber(stats.fishBreached);
    this.statDragonflies.textContent = formatNumber(stats.dragonfliesPerched);
    this.statLanterns.textContent = formatNumber(stats.wishLanterns);
  }

  public updateTelemetry(
    x: number,
    z: number,
    heading: number,
    speed: number,
    motorActive = false,
  ): void {
    const deg = (heading * 180) / Math.PI + 90;
    this.compassNeedle.style.transform = `rotate(${deg.toFixed(1)}deg)`;

    const ns =
      z <= 0
        ? m.compass_coord({
            meters: formatNumber(Math.round(-z / 10)),
            dir: m.compass_north_short(),
          })
        : m.compass_coord({
            meters: formatNumber(Math.round(z / 10)),
            dir: m.compass_south_short(),
          });
    const ew =
      x >= 0
        ? m.compass_coord({
            meters: formatNumber(Math.round(x / 10)),
            dir: m.compass_east_short(),
          })
        : m.compass_coord({
            meters: formatNumber(Math.round(-x / 10)),
            dir: m.compass_west_short(),
          });
    this.coordsText.textContent = m.compass_coords({ ns, ew });

    const kt = formatNumber(speed / 28, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
    const verb = motorActive
      ? m.compass_verb_cruising()
      : speed > 58
        ? m.compass_verb_rowing()
        : speed > 14
          ? m.compass_verb_gliding()
          : m.compass_verb_resting();
    this.speedText.textContent = m.compass_speed({ verb, kt });
  }
}
