import gsap from 'gsap';
import type { ChimeTimbre as AudioChimeTimbre, VolumeChannel } from './audio';
import { type BiomeId, getWaterChunks } from './biomes';
import {
  BOAT_SKINS,
  type BottleId,
  COSTUMES,
  DRIFT_BOTTLE_CATALOG,
  JOURNAL_NOTES,
  POND_ARTS_CATALOG,
  QUIET_LAUNCH_MILESTONES,
} from './cosmetics';
import {
  formatNumber,
  getBiomeName,
  getBoatSkinCopy,
  getBottleCopy,
  getChimeCopy,
  getCostumeCopy,
  getJournalNoteCopy,
  getPondArtCopy,
  m,
} from './i18n';
import { CHIME_TIMBRES } from './missions';
import type { CraftType, StillwaterSaveV1, UnlockedTools } from './persistence';
import { assetCssUrl, assetUrl } from './platform/assetUrl';
import { CHART_H, CHART_W, buildSanctuaryChartData } from './sanctuaryChart';
import type { DiurnalPace } from './scenarios';
import type { RGB, TimeOfDay, WeatherMode } from './theme';
import { OverlayManager } from './ui/overlayManager';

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
  onJournalReceipt?: () => void;
  onInteractWorldInstrument?: () => void;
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

export interface WorldInstrumentStatus {
  kind: 'sundial' | 'weather_vane';
  biomeId: BiomeId;
}

export type UnlockRitualStyle = 'water-reflection';

export interface UnlockRitualPayload {
  id: string;
  dedupeKey?: string;
  style: UnlockRitualStyle;
  title: string;
  subtitle?: string;
  stampAssetPath?: string | null;
  worldAnchor?: { x: number; z: number };
  journalTab?: 'sightings' | 'stamps' | 'wardrobe';
}

type UnlockRitualTask = {
  payload: UnlockRitualPayload;
  start: (complete: () => void, receive: () => void) => void;
};

/** Exact verified clockwise quadrant angles (0° = 12 o'clock / top). */
const TIME_ANGLES: Readonly<Record<TimeOfDay, number>> = {
  jade: 45,
  dusk: 135,
  midnight: 225,
  dawn: 315,
};

const WEATHER_ANGLES: Readonly<Record<WeatherMode, number>> = {
  breeze: 45,
  mist: 135,
  rain: 225,
  still: 315,
};

const COMPASS_STAR_RADIUS_PX = 25;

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

function getTimeLabel(time: TimeOfDay): string {
  if (time === 'dawn') return m.atmosphere_hour_dawn();
  if (time === 'jade') return m.atmosphere_hour_jade();
  if (time === 'dusk') return m.atmosphere_hour_dusk();
  return m.atmosphere_hour_midnight();
}

function getWeatherLabel(weather: WeatherMode): string {
  if (weather === 'breeze') return m.atmosphere_weather_breeze();
  if (weather === 'mist') return m.atmosphere_weather_mist();
  if (weather === 'rain') return m.atmosphere_weather_rain();
  return m.atmosphere_weather_still();
}

function pointerToClockDeg(clientX: number, clientY: number, el: HTMLElement): number {
  const rect = el.getBoundingClientRect();
  const dx = clientX - (rect.left + rect.width * 0.5);
  const dy = clientY - (rect.top + rect.height * 0.5);
  return ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
}

function degToTime(deg: number): TimeOfDay {
  if (deg < 90) return 'jade';
  if (deg < 180) return 'dusk';
  if (deg < 270) return 'midnight';
  return 'dawn';
}

function degToWeather(deg: number): WeatherMode {
  if (deg < 90) return 'breeze';
  if (deg < 180) return 'mist';
  if (deg < 270) return 'rain';
  return 'still';
}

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
  private readonly chimeSettingGroup = document.getElementById(
    'chimeSettingGroup',
  ) as HTMLElement | null;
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
  private readonly bottleLetterWrap = document.getElementById('bottleLetterWrap') as HTMLElement;
  private readonly bottleLetterSheet = document.getElementById('bottleLetterSheet') as HTMLElement;
  private readonly bottleLetterOrigin = document.getElementById(
    'bottleLetterOrigin',
  ) as HTMLElement;
  private readonly bottleLetterTitle = document.getElementById('bottleLetterTitle') as HTMLElement;
  private readonly bottleLetterBody = document.getElementById('bottleLetterBody') as HTMLElement;
  private letterCloseTimer = 0;
  private letterSettleTimer = 0;
  private readonly journalNotesGrid = document.getElementById('journalNotesGrid') as HTMLElement;
  private readonly journalTallyBar = document.getElementById('journalTallyBar') as HTMLElement;
  private readonly journalStampsGrid = document.getElementById('journalStampsGrid') as HTMLElement;
  private readonly journalPondArtsGrid = document.getElementById(
    'journalPondArtsGrid',
  ) as HTMLElement | null;
  private readonly postcardDetail = document.getElementById('postcardDetail') as HTMLElement;
  private readonly chartMapImg = document.getElementById('chartMapImg') as HTMLImageElement;
  private readonly chartModeToggle = document.getElementById(
    'chartModeToggle',
  ) as HTMLButtonElement;
  private readonly sanctuaryMapOverlay = document.getElementById(
    'sanctuaryMapOverlay',
  ) as HTMLElement;
  private readonly zoomWhisper = document.getElementById('zoomWhisper') as HTMLElement | null;
  private readonly gentleWhisper = document.getElementById('gentleWhisper') as HTMLElement | null;
  private readonly pierUnlockWhisper = document.getElementById(
    'pierUnlockWhisper',
  ) as HTMLElement | null;
  private readonly pierUnlockWhisperText = document.getElementById(
    'pierUnlockWhisperText',
  ) as HTMLElement | null;
  private readonly mooringWhisper = document.getElementById(
    'mooringWhisper',
  ) as HTMLButtonElement | null;
  private readonly mooringWhisperText = document.getElementById(
    'mooringWhisperText',
  ) as HTMLElement | null;
  private readonly worldInstrumentWhisper = document.getElementById(
    'worldInstrumentWhisper',
  ) as HTMLButtonElement | null;
  private readonly worldInstrumentWhisperText = document.getElementById(
    'worldInstrumentWhisperText',
  ) as HTMLElement | null;
  private readonly firstHint = document.getElementById('firstHint') as HTMLElement;
  private readonly compassWrap = document.getElementById('compassWrap') as HTMLElement;
  private readonly compassBtn = document.getElementById('compassBtn') as HTMLButtonElement;
  private readonly compassNeedle = document.getElementById('compassNeedle') as HTMLElement;
  private readonly compassClueStar = document.getElementById(
    'compassClueStar',
  ) as HTMLElement | null;
  private readonly coordsText = document.getElementById('coordsText') as HTMLElement;
  private readonly speedText = document.getElementById('speedText') as HTMLElement;
  private readonly btnChime = document.getElementById('btnChime') as HTMLButtonElement;
  private readonly btnWishLantern = document.getElementById('btnWishLantern') as HTMLButtonElement;
  private readonly wishLanternBadge = document.getElementById(
    'wishLanternBadge',
  ) as HTMLElement | null;
  private readonly zenRestoreBtn = document.getElementById('zenRestoreBtn') as HTMLButtonElement;
  private readonly inkClockWrap = document.getElementById('inkClockWrap') as HTMLElement | null;
  private readonly inkClockBtn = document.getElementById('inkClockBtn') as HTMLButtonElement | null;
  private readonly inkClockHand = document.getElementById('inkClockHand') as HTMLElement | null;
  private readonly inkClockPopover = document.getElementById(
    'inkClockPopover',
  ) as HTMLElement | null;
  private readonly inkClockDialFace = document.getElementById(
    'inkClockDialFace',
  ) as HTMLElement | null;
  private readonly inkClockPopoverHand = document.getElementById(
    'inkClockPopoverHand',
  ) as HTMLElement | null;
  private readonly inkClockCaption = document.getElementById(
    'inkClockCaption',
  ) as HTMLElement | null;
  private readonly weatherGlassWrap = document.getElementById(
    'weatherGlassWrap',
  ) as HTMLElement | null;
  private readonly weatherGlassBtn = document.getElementById(
    'weatherGlassBtn',
  ) as HTMLButtonElement | null;
  private readonly weatherGlassHand = document.getElementById(
    'weatherGlassHand',
  ) as HTMLElement | null;
  private readonly weatherGlassPopover = document.getElementById(
    'weatherGlassPopover',
  ) as HTMLElement | null;
  private readonly weatherGlassDialFace = document.getElementById(
    'weatherGlassDialFace',
  ) as HTMLElement | null;
  private readonly weatherGlassPopoverHand = document.getElementById(
    'weatherGlassPopoverHand',
  ) as HTMLElement | null;
  private readonly weatherGlassCaption = document.getElementById(
    'weatherGlassCaption',
  ) as HTMLElement | null;
  private readonly dayCycleToggle = document.getElementById('dayCycleToggle') as HTMLButtonElement;
  private readonly chimeGroup = document.getElementById('chimeGroup') as HTMLElement;
  private readonly resetJourneyBtn = document.getElementById(
    'resetJourneyBtn',
  ) as HTMLButtonElement;

  private readonly statFrogs = document.getElementById('statFrogs') as HTMLElement;
  private readonly statFish = document.getElementById('statFish') as HTMLElement;
  private readonly statDragonflies = document.getElementById('statDragonflies') as HTMLElement;
  private readonly statLanterns = document.getElementById('statLanterns') as HTMLElement;

  private hintDismissed = false;
  private dayCycleActive = false;
  private bannerTween: gsap.core.Tween | null = null;
  private readonly overlayManager = new OverlayManager();
  private journalDirty = false;
  private journalRenderedOnce = false;
  private latestSave: StillwaterSaveV1 | null = null;
  private currentTools: UnlockedTools = {
    waterBell: false,
    wishLanterns: false,
    journalCompass: false,
    fixedSundials: false,
    fixedWeatherVanes: false,
    portableClock: false,
    portableWeatherGlass: false,
  };
  private mooredPier: MooringPierStatus | null = null;
  private nearbyWorldInstrument: WorldInstrumentStatus | null = null;
  private selectedBottleIdx = 0;
  private chartParchmentMode = false;
  private audioOn = true;
  private isTouchDevice = false;
  private coarsePointerQuery: MediaQueryList | null = null;
  private readonly unlockQueue: UnlockRitualTask[] = [];
  private readonly seenUnlockKeys = new Set<string>();
  private unlockRitualActive = false;
  private unlockPumpTimer = 0;
  private lastVignetteRgb = '';
  private lastVignetteAlpha = '';
  private lastCompassTransform = '';
  private lastCoordsText = '';
  private lastSpeedText = '';
  private zoomWhisperTimer = 0;
  private gentleWhisperTimer = 0;
  private pierUnlockWhisperTimer = 0;
  private readonly whisperQueue: Array<{ text: string; durationMs: number }> = [];
  private whisperBusy = false;
  private whisperGapTimer = 0;

  constructor(private readonly cb: HudCallbacks) {
    this.journalUnreadPip.className = 'journal-unread-pip hidden';
    this.journalUnreadPip.setAttribute('aria-hidden', 'true');
    this.journalBtn.appendChild(this.journalUnreadPip);
    this.detectPointerMode();
    this.chartMapImg.alt = m.journal_chart_alt();
    this.wireControls();
    this.setTimeButton('dusk');
    this.setWeatherButton('still');
    this.syncUnlockedTools(this.currentTools, 0);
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
    this.renderGuideEntries();
    this.syncMooringWhisperText();
    this.syncWorldInstrumentWhisperText();
    this.syncMuteTipText();
  }

  private renderGuideEntries(): void {
    if (!this.guideList) return;
    this.guideList.replaceChildren();
    for (const entry of GUIDE_ENTRIES) {
      if (entry.requiresTool && !this.currentTools[entry.requiresTool]) continue;
      const li = document.createElement('li');
      const label = document.createElement('span');
      label.textContent = entry.label();
      const badge = document.createElement('em');
      badge.textContent = this.isTouchDevice ? entry.touch() : entry.desktop();
      li.append(label, badge);
      this.guideList.appendChild(li);
    }
  }

  private formatMooringPierName(pier: MooringPierStatus): string {
    return pier.kind === 'boathouse'
      ? m.hud_pier_origin_boathouse()
      : m.hud_pier_outpost({ biomeName: getBiomeName(pier.biomeId) });
  }

  private syncMooringWhisperText(): void {
    if (!this.mooredPier || !this.mooringWhisperText) return;
    const pierName = this.formatMooringPierName(this.mooredPier);
    this.mooringWhisperText.textContent = this.isTouchDevice
      ? m.hud_mooring_whisper_touch({ pierName })
      : m.hud_mooring_whisper_desktop({ pierName });
  }

  private syncWorldInstrumentWhisperText(): void {
    if (!this.nearbyWorldInstrument || !this.worldInstrumentWhisperText) return;
    const isSundial = this.nearbyWorldInstrument.kind === 'sundial';
    this.worldInstrumentWhisperText.textContent = isSundial
      ? this.isTouchDevice
        ? m.hud_sundial_whisper_touch()
        : m.hud_sundial_whisper_desktop()
      : this.isTouchDevice
        ? m.hud_vane_whisper_touch()
        : m.hud_vane_whisper_desktop();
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
    // Tapping anywhere (backdrop or parchment itself) gently folds & tucks the letter into the Journal
    this.bottleLetterBackdrop.addEventListener('click', () => {
      this.closeBottleLetter();
    });
    document.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Tab' && this.bottleLetterBackdrop.classList.contains('is-open')) {
          event.preventDefault();
          this.bottleLetterSheet.focus({ preventScroll: true });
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

    this.mooringWhisper?.addEventListener('click', () => {
      if (this.mooredPier) {
        this.toggleWardrobe();
      }
    });

    this.worldInstrumentWhisper?.addEventListener('click', () => {
      if (!this.nearbyWorldInstrument) return;
      if (this.cb.onInteractWorldInstrument) {
        this.cb.onInteractWorldInstrument();
      } else if (this.nearbyWorldInstrument.kind === 'sundial') {
        this.openLocalClockPopover();
      } else {
        this.openLocalWeatherPopover();
      }
    });

    const journalTabs = document.querySelectorAll<HTMLButtonElement>('#journalDrawer .journal-tab');
    const panes: Record<string, HTMLElement | null> = {
      notes: document.getElementById('tabFieldNotes'),
      postcards: document.getElementById('tabPostcards'),
      arts: document.getElementById('tabPondArts'),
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
        ? assetUrl('assets/map/sanctuary_chart_parchment.webp')
        : assetUrl('assets/map/sanctuary_chart_illustrated.webp');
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

    this.inkClockBtn?.addEventListener('click', () => {
      this.toggleDialPopover('clock', false);
    });
    this.weatherGlassBtn?.addEventListener('click', () => {
      this.toggleDialPopover('weather', false);
    });

    this.dayCycleToggle?.addEventListener('click', () => {
      this.dayCycleActive = !this.dayCycleActive;
      this.dayCycleToggle.classList.toggle('active', this.dayCycleActive);
      this.dayCycleToggle.setAttribute('aria-pressed', String(this.dayCycleActive));
      this.cb.onToggleDayCycle(this.dayCycleActive);
    });

    const selectTime = (time: TimeOfDay): void => {
      this.setTimeButton(time);
      this.dayCycleActive = false;
      this.dayCycleToggle?.classList.remove('active');
      this.dayCycleToggle?.setAttribute('aria-pressed', 'false');
      this.cb.onToggleDayCycle(false);
      this.cb.onChangeTime(time);
    };

    const selectWeather = (weather: WeatherMode): void => {
      this.setWeatherButton(weather);
      this.cb.onChangeWeather(weather);
    };

    const timeBtns = document.querySelectorAll<HTMLButtonElement>(
      '#inkClockPopover .dial-quadrant',
    );
    for (const btn of timeBtns) {
      btn.addEventListener('click', () => {
        const time = btn.dataset.time as TimeOfDay | undefined;
        if (!time) return;
        selectTime(time);
      });
    }

    const weatherBtns = document.querySelectorAll<HTMLButtonElement>(
      '#weatherGlassPopover .dial-quadrant',
    );
    for (const btn of weatherBtns) {
      btn.addEventListener('click', () => {
        const weather = btn.dataset.weather as WeatherMode | undefined;
        if (!weather) return;
        selectWeather(weather);
      });
    }

    if (this.inkClockDialFace && this.inkClockPopoverHand) {
      this.wireDialDrag(this.inkClockDialFace, this.inkClockPopoverHand, (deg) =>
        selectTime(degToTime(deg)),
      );
    }
    if (this.weatherGlassDialFace && this.weatherGlassPopoverHand) {
      this.wireDialDrag(this.weatherGlassDialFace, this.weatherGlassPopoverHand, (deg) =>
        selectWeather(degToWeather(deg)),
      );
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

  private wireDialDrag(face: HTMLElement, hand: HTMLElement, onSnap: (deg: number) => void): void {
    let dragging = false;
    let moved = false;
    let startX = 0;
    let startY = 0;
    let lastDeg = 0;

    face.addEventListener('pointerdown', (e) => {
      dragging = true;
      moved = false;
      startX = e.clientX;
      startY = e.clientY;
      lastDeg = pointerToClockDeg(e.clientX, e.clientY, face);
      face.setPointerCapture(e.pointerId);
    });
    face.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      if (!moved && Math.hypot(e.clientX - startX, e.clientY - startY) < 6) return;
      moved = true;
      hand.classList.add('is-dragging');
      lastDeg = pointerToClockDeg(e.clientX, e.clientY, face);
      hand.style.transform = `rotate(${lastDeg.toFixed(1)}deg)`;
    });
    const finish = (): void => {
      if (!dragging) return;
      dragging = false;
      hand.classList.remove('is-dragging');
      if (moved) {
        onSnap(lastDeg);
      }
    };
    face.addEventListener('pointerup', finish);
    face.addEventListener('pointercancel', finish);
  }

  private toggleDialPopover(which: 'clock' | 'weather', local: boolean): void {
    const target = which === 'clock' ? this.inkClockPopover : this.weatherGlassPopover;
    const targetBtn = which === 'clock' ? this.inkClockBtn : this.weatherGlassBtn;
    if (!target) return;
    const willOpen = !target.classList.contains('open');
    this.closeDrawers();
    if (!willOpen) return;
    target.classList.toggle('is-local', local);
    target.classList.add('open');
    this.overlayManager.open(which === 'clock' ? 'clock_popover' : 'weather_popover');
    target.setAttribute('aria-hidden', 'false');
    targetBtn?.setAttribute('aria-expanded', 'true');
    if (this.nearbyWorldInstrument && local) {
      this.worldInstrumentWhisper?.setAttribute('aria-expanded', 'true');
    }
    gsap.fromTo(
      target,
      { opacity: 0, scale: 0.94 },
      { opacity: 1, scale: 1, duration: 0.22, ease: 'power2.out', clearProps: 'transform,opacity' },
    );
  }

  public openLocalClockPopover(): void {
    this.toggleDialPopover('clock', true);
  }

  public openLocalWeatherPopover(): void {
    this.toggleDialPopover('weather', true);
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
    const angle = TIME_ANGLES[time] ?? 135;
    if (this.inkClockHand) {
      this.inkClockHand.style.transform = `rotate(${angle}deg)`;
    }
    if (this.inkClockPopoverHand) {
      this.inkClockPopoverHand.style.transform = `rotate(${angle}deg)`;
    }
    if (this.inkClockCaption) {
      this.inkClockCaption.textContent = getTimeLabel(time);
    }
  }

  public setWeatherButton(weather: WeatherMode): void {
    const angle = WEATHER_ANGLES[weather] ?? 315;
    if (this.weatherGlassHand) {
      this.weatherGlassHand.style.transform = `rotate(${angle}deg)`;
    }
    if (this.weatherGlassPopoverHand) {
      this.weatherGlassPopoverHand.style.transform = `rotate(${angle}deg)`;
    }
    if (this.weatherGlassCaption) {
      this.weatherGlassCaption.textContent = getWeatherLabel(weather);
    }
  }

  public syncUnlockedTools(tools: UnlockedTools, carriedLanterns: number): void {
    this.currentTools = { ...tools };
    const count = Math.max(0, Math.min(3, Math.round(carriedLanterns)));
    this.btnChime.classList.toggle('hidden', !tools.waterBell);
    this.chimeSettingGroup?.classList.toggle('hidden', !tools.waterBell);
    this.btnWishLantern.classList.toggle('hidden', !tools.wishLanterns);
    this.btnWishLantern.classList.toggle('is-empty', tools.wishLanterns && count <= 0);
    if (this.wishLanternBadge) {
      this.wishLanternBadge.textContent = String(count);
      this.wishLanternBadge.classList.toggle('is-empty', count <= 0);
    }
    this.journalBtn.classList.toggle('hidden', !tools.journalCompass);
    this.compassWrap.classList.toggle('hidden', !tools.journalCompass);
    this.inkClockWrap?.classList.toggle('hidden', !tools.portableClock);
    this.weatherGlassWrap?.classList.toggle('hidden', !tools.portableWeatherGlass);
    this.renderGuideEntries();
  }

  public pulseWishLanternRefill(): void {
    const badge = this.wishLanternBadge;
    if (!badge) return;
    badge.classList.remove('is-refilled');
    void badge.offsetWidth;
    badge.classList.add('is-refilled');
    window.setTimeout(() => {
      badge.classList.remove('is-refilled');
    }, 950);
  }

  public updateBiomeLabel(name: string): void {
    this.biomeLabel.textContent = name;
    this.syncHudTopInset();
  }

  public setMooringStatus(pier: MooringPierStatus | null): void {
    this.mooredPier = pier;
    if (pier) {
      this.syncMooringWhisperText();
      this.mooringWhisper?.classList.remove('hidden');
    } else {
      if (this.mooringWhisperText) this.mooringWhisperText.textContent = '';
      this.mooringWhisper?.classList.add('hidden');
      this.closeWardrobe();
    }
    this.syncHudTopInset();
  }

  public setWorldInstrumentStatus(inst: WorldInstrumentStatus | null): void {
    this.nearbyWorldInstrument = inst;
    if (inst) {
      this.syncWorldInstrumentWhisperText();
      this.worldInstrumentWhisper?.classList.remove('hidden');
    } else {
      if (this.worldInstrumentWhisperText) this.worldInstrumentWhisperText.textContent = '';
      this.worldInstrumentWhisper?.classList.add('hidden');
      this.worldInstrumentWhisper?.setAttribute('aria-expanded', 'false');
    }
  }

  public syncSaveView(save: StillwaterSaveV1): void {
    this.latestSave = save;
    this.syncUnlockedTools(save.tools, save.carriedWishLanterns);
    this.setTimeButton(save.currentTime);
    this.setWeatherButton(save.currentWeather);
    this.renderChimeSelector(save);
    this.renderWardrobe(save);
    if (this.overlayManager.has('journal')) {
      this.journalDirty = false;
      this.journalRenderedOnce = true;
      this.renderJournal(save);
    } else {
      this.journalDirty = true;
    }
  }

  public setCompassGlint(intensity: number): void {
    const active = intensity > 0.05;
    this.compassNeedle.classList.toggle('glint', active);
    this.compassNeedle.style.filter = active
      ? `drop-shadow(0 0 ${(4 + intensity * 7).toFixed(1)}px rgba(242, 194, 124, ${(0.55 + intensity * 0.45).toFixed(2)}))`
      : '';
  }

  public setCompassTarget(bearingRad: number | null, alignmentIntensity: number): void {
    this.setCompassGlint(alignmentIntensity);
    if (!this.compassClueStar) return;
    if (bearingRad === null || !Number.isFinite(bearingRad)) {
      this.compassClueStar.classList.add('hidden');
      this.compassClueStar.classList.remove('aligned');
      return;
    }
    const sx = Math.cos(bearingRad) * COMPASS_STAR_RADIUS_PX;
    const sy = Math.sin(bearingRad) * COMPASS_STAR_RADIUS_PX;
    this.compassClueStar.classList.remove('hidden');
    this.compassClueStar.classList.toggle('aligned', alignmentIntensity > 0.05);
    this.compassClueStar.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px)`;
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
    this.overlayManager.open('wardrobe');
    this.mooringWhisper?.setAttribute('aria-expanded', 'true');
    gsap.fromTo(
      this.wardrobeDrawer,
      { opacity: 0, y: -6 },
      { opacity: 1, y: 0, duration: 0.24, ease: 'power2.out', clearProps: 'transform,opacity' },
    );
  }

  public closeWardrobe(): void {
    this.wardrobeDrawer.classList.remove('open');
    this.overlayManager.close('wardrobe');
    this.mooringWhisper?.setAttribute('aria-expanded', 'false');
    this.cb.onClearPreviewCosmetics?.();
  }

  private getBottleLetterPaper(biomeId: BiomeId, time: TimeOfDay): { asset: string; ink: string } {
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
    this.bottleLetterWrap.style.setProperty('--tuck-dx', '0px');
    this.bottleLetterWrap.style.setProperty('--tuck-dy', '0px');
    this.bottleLetterSheet.style.setProperty('--letter-paper', assetCssUrl(paper.asset));
    this.bottleLetterSheet.style.setProperty('--letter-ink', paper.ink);
    this.bottleLetterBackdrop.classList.remove('is-closing', 'is-settled');
    this.bottleLetterBackdrop.classList.add('is-open');
    this.overlayManager.open('bottle_letter');
    this.bottleLetterBackdrop.setAttribute('aria-hidden', 'false');
    this.cb.onOpenBottleLetter?.();

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.bottleLetterBackdrop.classList.add('is-settled');
    } else {
      // Begin ink fade-in during the unfurl rather than leaving the parchment blank
      this.letterSettleTimer = window.setTimeout(() => {
        this.bottleLetterBackdrop.classList.add('is-settled');
      }, 150);
    }
    window.setTimeout(() => {
      if (this.bottleLetterBackdrop.classList.contains('is-open')) {
        this.bottleLetterSheet.focus({ preventScroll: true });
      }
    }, 180);
  }

  public isBottleLetterOpen(): boolean {
    return this.bottleLetterBackdrop.classList.contains('is-open');
  }

  public getJournalButtonCenter(): { x: number; y: number } {
    const rect = this.journalBtn.getBoundingClientRect();
    return {
      x: rect.left + rect.width * 0.5,
      y: rect.top + rect.height * 0.5,
    };
  }

  public closeBottleLetter(): boolean {
    if (!this.bottleLetterBackdrop.classList.contains('is-open')) return false;
    window.clearTimeout(this.letterSettleTimer);

    // Compute live vector from parchment center to the Journal icon for the fold-and-tuck arc
    const wrapRect = this.bottleLetterWrap.getBoundingClientRect();
    const target = this.getJournalButtonCenter();
    const dx = target.x - (wrapRect.left + wrapRect.width * 0.5);
    const dy = target.y - (wrapRect.top + wrapRect.height * 0.5);
    this.bottleLetterWrap.style.setProperty('--tuck-dx', `${dx.toFixed(1)}px`);
    this.bottleLetterWrap.style.setProperty('--tuck-dy', `${dy.toFixed(1)}px`);

    this.bottleLetterBackdrop.classList.remove('is-open', 'is-settled');
    this.bottleLetterBackdrop.classList.add('is-closing');
    this.overlayManager.close('bottle_letter');
    this.bottleLetterBackdrop.setAttribute('aria-hidden', 'true');
    this.bottleLetterSheet.blur();
    this.cb.onCloseBottleLetter?.();

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const duration = reduced ? 0 : 460;
    this.letterCloseTimer = window.setTimeout(() => {
      this.bottleLetterBackdrop.classList.remove('is-closing');
      this.pulseJournalReceipt(true);
      this.scheduleUnlockRitualPump();
    }, duration);
    return true;
  }

  public enqueueUnlockRitual(
    payload: UnlockRitualPayload,
    start: (complete: () => void, receive: () => void) => void,
  ): void {
    if (payload.dedupeKey) {
      if (this.seenUnlockKeys.has(payload.dedupeKey)) return;
      this.seenUnlockKeys.add(payload.dedupeKey);
    }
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
    let received = false;
    let watchdogTimer = 0;
    const receiveOnce = (): void => {
      if (received) return;
      received = true;
      this.receiveUnlockInJournal();
    };
    const complete = (): void => {
      if (completed) return;
      completed = true;
      window.clearTimeout(watchdogTimer);
      this.unlockRitualActive = false;
      this.scheduleUnlockRitualPump();
    };

    // Escape hatch so a dropped Pixi mote ribbon (e.g. hidden tab) never deadlocks future rituals
    watchdogTimer = window.setTimeout(() => {
      if (!completed) {
        receiveOnce();
        complete();
      }
    }, 6000);

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      receiveOnce();
      window.setTimeout(complete, 900);
    } else {
      task.start(complete, receiveOnce);
    }
  }

  /** Quiet diegetic Journal receipt: warm golden halo pulse + unread pip + tuck sound (no popup banner). */
  public receiveUnlockInJournal(): void {
    this.pulseJournalReceipt(false);
  }

  private pulseJournalReceipt(silentAudio: boolean): void {
    this.journalUnreadPip.classList.remove('hidden');
    this.journalBtn.classList.remove('journal-btn--received');
    void this.journalBtn.offsetWidth;
    this.journalBtn.classList.add('journal-btn--received');
    if (!silentAudio) {
      this.cb.onJournalReceipt?.();
    }
    window.setTimeout(() => this.journalBtn.classList.remove('journal-btn--received'), 720);
  }

  public toggleJournal(force?: boolean): void {
    const open = force ?? !this.journalDrawer.classList.contains('open');
    if (!open) {
      this.journalBackdrop?.classList.remove('open');
      this.journalDrawer.classList.remove('open');
      this.overlayManager.close('journal');
      this.journalBtn.classList.remove('active');
      this.journalBtn.setAttribute('aria-expanded', 'false');
      this.scheduleUnlockRitualPump();
      return;
    }
    this.journalUnreadPip.classList.add('hidden');
    this.closeDrawers();
    this.overlayManager.open('journal');
    if (this.latestSave && (this.journalDirty || !this.journalRenderedOnce)) {
      this.journalDirty = false;
      this.journalRenderedOnce = true;
      this.renderJournal(this.latestSave);
    }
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
      this.overlayManager.isOpen() || this.bottleLetterBackdrop.classList.contains('is-closing')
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

    // Tab 2: Drift-Bottle Postcards & Stamps as one continuous 5×2 keepsake spread
    this.journalStampsGrid.replaceChildren();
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
      if (idx === this.selectedBottleIdx) btn.classList.add('active');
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
        this.selectedBottleIdx = idx;
        this.renderJournal(save);
      });
      this.journalStampsGrid.appendChild(btn);
    }

    const activeBottle = DRIFT_BOTTLE_CATALOG[this.selectedBottleIdx] ?? DRIFT_BOTTLE_CATALOG[0];
    const activeCompleted = save.bottlesCompleted.includes(activeBottle.id);
    const activeFound = activeCompleted || save.bottlesFound.includes(activeBottle.id);
    const activeStateClass = activeCompleted
      ? 'state-sealed'
      : activeFound
        ? 'state-unsealed'
        : 'state-undiscovered';
    const activeCopy = getBottleCopy(activeBottle.id);
    const activeBiomeName = getBiomeName(activeBottle.biomeId);

    this.postcardDetail.replaceChildren();
    this.postcardDetail.className = activeFound ? 'postcard-stage' : 'postcard-stage locked';
    this.postcardDetail.style.backgroundImage = activeFound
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
        this.cb.onSelectActiveBottle?.(isTracked ? null : activeBottle.id);
      });
      copy.appendChild(trackBtn);
    }
    this.postcardDetail.append(copy, stampPreview);

    // Tab 3: Pond Arts (5 gold-leaf watercolor seals)
    if (this.journalPondArtsGrid) {
      this.journalPondArtsGrid.replaceChildren();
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
        this.journalPondArtsGrid.appendChild(card);
      }
    }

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
    const rgbStr = `${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])}`;
    const alphaStr = strength.toFixed(3);
    const root = document.documentElement.style;
    if (rgbStr !== this.lastVignetteRgb) {
      this.lastVignetteRgb = rgbStr;
      root.setProperty('--vignette-rgb', rgbStr);
    }
    if (alphaStr !== this.lastVignetteAlpha) {
      this.lastVignetteAlpha = alphaStr;
      root.setProperty('--vignette-alpha', alphaStr);
    }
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
      this.overlayManager.close(which);
    } else {
      this.closeWardrobe();
      this.toggleJournal(false);
      this.syncHudTopInset();
      target.classList.add('open');
      this.overlayManager.open(which);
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
    this.inkClockPopover?.classList.remove('open', 'is-local');
    this.weatherGlassPopover?.classList.remove('open', 'is-local');
    this.inkClockPopover?.setAttribute('aria-hidden', 'true');
    this.weatherGlassPopover?.setAttribute('aria-hidden', 'true');
    this.overlayManager.closeMany([
      'settings',
      'help',
      'wardrobe',
      'journal',
      'clock_popover',
      'weather_popover',
    ]);
    this.settingsBtn.classList.remove('active');
    this.helpBtn.classList.remove('active');
    this.journalBtn.classList.remove('active');
    this.settingsBtn.setAttribute('aria-expanded', 'false');
    this.helpBtn.setAttribute('aria-expanded', 'false');
    this.journalBtn.setAttribute('aria-expanded', 'false');
    this.inkClockBtn?.setAttribute('aria-expanded', 'false');
    this.weatherGlassBtn?.setAttribute('aria-expanded', 'false');
    this.mooringWhisper?.setAttribute('aria-expanded', 'false');
    this.worldInstrumentWhisper?.setAttribute('aria-expanded', 'false');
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

  public showZoomWhisper(zoom: number): void {
    if (!this.zoomWhisper) return;
    const pct = Math.round(zoom * 100);
    this.zoomWhisper.textContent = `${formatNumber(pct)}%`;
    this.zoomWhisper.classList.add('visible');
    window.clearTimeout(this.zoomWhisperTimer);
    this.zoomWhisperTimer = window.setTimeout(() => {
      this.zoomWhisper?.classList.remove('visible');
    }, 1150);
  }

  private showGentleWhisper(text: string, durationMs = 3600, delayMs = 0): void {
    if (!this.gentleWhisper || !text.trim()) return;
    const enqueue = (): void => {
      // Deduplicate against currently visible text or queued items
      if (
        (this.whisperBusy && this.gentleWhisper?.textContent === text) ||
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

  private flushWhisperQueue(): void {
    if (!this.gentleWhisper) return;
    const next = this.whisperQueue.shift();
    if (!next) {
      this.whisperBusy = false;
      return;
    }
    this.whisperBusy = true;
    this.gentleWhisper.textContent = next.text;
    this.gentleWhisper.classList.add('visible');

    window.clearTimeout(this.gentleWhisperTimer);
    this.gentleWhisperTimer = window.setTimeout(() => {
      this.gentleWhisper?.classList.remove('visible');
      // Calm 1.4s breathing gap before the next whisper can fade in
      window.clearTimeout(this.whisperGapTimer);
      this.whisperGapTimer = window.setTimeout(() => {
        this.flushWhisperQueue();
      }, 1400);
    }, next.durationMs);
  }

  /** Quiet 3.2s bottom whisper for cosmetic unlocks — never pulses journalUnreadPip. */
  public showCosmeticPierWhisper(itemName: string): void {
    if (!this.pierUnlockWhisper || !this.pierUnlockWhisperText) return;
    this.pierUnlockWhisperText.textContent = m.hud_pier_waiting({ name: itemName });
    this.pierUnlockWhisper.classList.add('visible');
    window.clearTimeout(this.pierUnlockWhisperTimer);
    this.pierUnlockWhisperTimer = window.setTimeout(() => {
      this.pierUnlockWhisper?.classList.remove('visible');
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
    const transform = `rotate(${deg.toFixed(1)}deg)`;
    if (transform !== this.lastCompassTransform) {
      this.lastCompassTransform = transform;
      this.compassNeedle.style.transform = transform;
    }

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
    const coordsStr = m.compass_coords({ ns, ew });
    if (coordsStr !== this.lastCoordsText) {
      this.lastCoordsText = coordsStr;
      this.coordsText.textContent = coordsStr;
    }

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
    const speedStr = m.compass_speed({ verb, kt });
    if (speedStr !== this.lastSpeedText) {
      this.lastSpeedText = speedStr;
      this.speedText.textContent = speedStr;
    }
  }
}
