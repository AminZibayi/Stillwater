import gsap from 'gsap';
import type { BiomeId } from './content/biomes';
import type { BottleId } from './content/cosmetics';
import type { RGB, TimeOfDay, WeatherMode } from './content/palettes';
import { m } from './platform/i18n';
import type { StillwaterSaveV1, UnlockedTools } from './platform/persistence';
import { CHIME_TIMBRES } from './sim/missions/missionController';
import { BottleLetterController } from './ui/controllers/bottleLetterController';
import { DrawerController } from './ui/controllers/drawerController';
import { HudControlsController } from './ui/controllers/hudControlsController';
import { type HudDom, createHudDom, syncHudTopInset } from './ui/controllers/hudDom';
import { registerHudDrawers } from './ui/controllers/hudDrawerSetup';
import type { HudRuntime } from './ui/controllers/hudRuntime';
import { JournalController } from './ui/controllers/journalController';
import { PopoverController } from './ui/controllers/popoverController';
import { SettingsHelpController } from './ui/controllers/settingsHelpController';
import { TelemetryController } from './ui/controllers/telemetryController';
import { UnlockRitualController } from './ui/controllers/unlockRitualController';
import { VignetteController } from './ui/controllers/vignetteController';
import { WardrobeController } from './ui/controllers/wardrobeController';
import { WhisperController } from './ui/controllers/whisperController';
import {
  type HudCallbacks,
  type MooringPierStatus,
  type PondJournalStats,
  type UnlockRitualPayload,
  type WorldInstrumentStatus,
  createHudState,
} from './ui/hudTypes';
import { OverlayManager } from './ui/overlayManager';

export type {
  HudCallbacks,
  MooringPierStatus,
  PondJournalStats,
  UnlockRitualPayload,
  UnlockRitualStyle,
  WorldInstrumentStatus,
} from './ui/hudTypes';

/**
 * Thin HUD coordinator: owns overlay/drawer/popover infrastructure, unlock rituals,
 * vignette and telemetry controllers, and delegates drawer/modal/whisper behavior to
 * dedicated UI controllers. Preserves the complete public `HudController` API.
 */
export class HudController {
  private readonly dom: HudDom;
  private readonly runtime: HudRuntime;
  private readonly overlays: OverlayManager;
  private readonly drawers: DrawerController;
  private readonly popovers: PopoverController;
  private readonly settingsHelp: SettingsHelpController;
  private readonly wardrobe: WardrobeController;
  private readonly journal: JournalController;
  private readonly bottleLetter: BottleLetterController;
  private readonly whisper: WhisperController;
  private readonly telemetry: TelemetryController;
  private readonly vignette = new VignetteController();
  private readonly unlockRituals: UnlockRitualController<UnlockRitualPayload>;
  private readonly hudControls: HudControlsController;

  constructor(private readonly cb: HudCallbacks) {
    this.dom = createHudDom();
    const state = createHudState();
    this.overlays = new OverlayManager();
    this.drawers = new DrawerController(this.overlays);
    this.runtime = {
      dom: this.dom,
      state,
      cb,
      overlays: this.overlays,
      drawers: this.drawers,
      syncHudTopInset: () => syncHudTopInset(this.dom),
      closeDrawers: () => this.closeDrawers(),
      scheduleUnlockRitualPump: () => this.scheduleUnlockRitualPump(),
    };

    const paceGroup = document.getElementById('diurnalPaceGroup');
    this.popovers = new PopoverController({
      clock: {
        element: this.dom.inkClockPopover,
        trigger: this.dom.inkClockBtn,
        dialFace: this.dom.inkClockDialFace,
        hand: this.dom.inkClockPopoverHand,
      },
      weather: {
        element: this.dom.weatherGlassPopover,
        trigger: this.dom.weatherGlassBtn,
        dialFace: this.dom.weatherGlassDialFace,
        hand: this.dom.weatherGlassPopoverHand,
      },
      overlays: this.overlays,
      clockHand: this.dom.inkClockHand,
      weatherHand: this.dom.weatherGlassHand,
      clockCaption: this.dom.inkClockCaption,
      weatherCaption: this.dom.weatherGlassCaption,
      dayCycleToggle: this.dom.dayCycleToggle,
      paceGroup,
      onBeforeOpen: () => this.closeDrawers(),
      onOpen: (_kind, local) => {
        if (this.runtime.state.nearbyWorldInstrument && local) {
          this.dom.worldInstrumentWhisper?.setAttribute('aria-expanded', 'true');
        }
      },
      onSelectTime: (time) => this.cb.onChangeTime(time),
      onSelectWeather: (weather) => this.cb.onChangeWeather(weather),
      onToggleDayCycle: (enabled) => this.cb.onToggleDayCycle(enabled),
      onSelectDiurnalPace: (pace) => this.cb.onChangeDiurnalPace?.(pace),
    });
    this.whisper = new WhisperController(this.runtime);
    this.telemetry = new TelemetryController(this.dom);
    this.bottleLetter = new BottleLetterController({
      dom: {
        backdrop: this.dom.bottleLetterBackdrop,
        wrap: this.dom.bottleLetterWrap,
        sheet: this.dom.bottleLetterSheet,
        origin: this.dom.bottleLetterOrigin,
        title: this.dom.bottleLetterTitle,
        body: this.dom.bottleLetterBody,
        journalBtn: this.dom.journalBtn,
      },
      overlays: this.overlays,
      cb,
      closeDrawers: () => this.closeDrawers(),
      onSettled: () => {
        this.whisper.pulseJournalReceipt(true);
        this.scheduleUnlockRitualPump();
      },
    });
    this.journal = new JournalController(this.runtime);
    this.wardrobe = new WardrobeController(this.runtime);
    this.settingsHelp = new SettingsHelpController(this.runtime);
    this.unlockRituals = new UnlockRitualController<UnlockRitualPayload>({
      isOverlayOpen: () => this.isOverlayOpen(),
      onReceiveInJournal: () => this.receiveUnlockInJournal(),
    });

    registerHudDrawers(this.drawers, this.dom, this.runtime, () => this.wardrobe.onDrawerClosed());
    this.dom.journalUnreadPip.className = 'journal-unread-pip hidden';
    this.dom.journalUnreadPip.setAttribute('aria-hidden', 'true');
    this.dom.journalBtn.appendChild(this.dom.journalUnreadPip);
    this.dom.chartMapImg.alt = m.journal_chart_alt();
    this.hudControls = new HudControlsController(this.runtime, {
      toggleWardrobe: () => this.toggleWardrobe(),
      openLocalClockPopover: () => this.openLocalClockPopover(),
      openLocalWeatherPopover: () => this.openLocalWeatherPopover(),
      setAutoDriftActive: (active) => this.setAutoDriftActive(active),
      pulseChimeButton: () => this.pulseChimeButton(),
    });
    this.setTimeButton('dusk');
    this.setWeatherButton('still');
    this.syncUnlockedTools(state.currentTools, 0);
    this.settingsHelp.syncInputCopy();
    this.runtime.syncHudTopInset();
  }

  public openLocalClockPopover(): void {
    this.popovers.toggle('clock', true);
  }

  public openLocalWeatherPopover(): void {
    this.popovers.toggle('weather', true);
  }

  public setAutoDriftActive(active: boolean): void {
    this.dom.autoDriftBtn.classList.toggle('active', active);
    this.dom.autoDriftBtn.setAttribute('aria-pressed', String(active));
  }

  public setAudioActive(on: boolean): void {
    this.settingsHelp.setAudioActive(on);
  }

  public setTimeButton(time: TimeOfDay): void {
    this.popovers.setTime(time);
  }

  public setWeatherButton(weather: WeatherMode): void {
    this.popovers.setWeather(weather);
  }

  public syncUnlockedTools(tools: UnlockedTools, carriedLanterns: number): void {
    this.settingsHelp.syncUnlockedTools(tools, carriedLanterns);
  }

  public pulseWishLanternRefill(): void {
    this.whisper.pulseWishLanternRefill();
  }

  public updateBiomeLabel(name: string): void {
    this.whisper.updateBiomeLabel(name);
  }

  public setMooringStatus(pier: MooringPierStatus | null): void {
    this.runtime.state.mooredPier = pier;
    if (pier) {
      this.settingsHelp.syncMooringWhisperText();
      this.dom.mooringWhisper?.classList.remove('hidden');
    } else {
      if (this.dom.mooringWhisperText) this.dom.mooringWhisperText.textContent = '';
      this.dom.mooringWhisper?.classList.add('hidden');
      this.closeWardrobe();
    }
    this.runtime.syncHudTopInset();
  }

  public setWorldInstrumentStatus(inst: WorldInstrumentStatus | null): void {
    this.runtime.state.nearbyWorldInstrument = inst;
    if (inst) {
      this.settingsHelp.syncWorldInstrumentWhisperText();
      this.dom.worldInstrumentWhisper?.classList.remove('hidden');
    } else {
      if (this.dom.worldInstrumentWhisperText) this.dom.worldInstrumentWhisperText.textContent = '';
      this.dom.worldInstrumentWhisper?.classList.add('hidden');
      this.dom.worldInstrumentWhisper?.setAttribute('aria-expanded', 'false');
    }
  }

  public syncSaveView(save: StillwaterSaveV1): void {
    this.runtime.state.latestSave = save;
    this.settingsHelp.syncUnlockedTools(save.tools, save.carriedWishLanterns);
    this.popovers.setTime(save.currentTime);
    this.popovers.setWeather(save.currentWeather);
    this.hudControls.renderChimeSelector(save, CHIME_TIMBRES);
    this.wardrobe.render(save);
    this.journal.syncWithSave(save);
  }

  public setCompassGlint(intensity: number): void {
    this.telemetry.setCompassGlint(intensity);
  }

  public setCompassTarget(bearingRad: number | null, alignmentIntensity: number): void {
    this.telemetry.setCompassTarget(bearingRad, alignmentIntensity);
  }

  public toggleWardrobe(force?: boolean): void {
    this.wardrobe.toggle(force);
  }

  public closeWardrobe(): void {
    this.wardrobe.close();
  }

  public openBottleLetterModal(bottleId: BottleId, biomeId: BiomeId, time: TimeOfDay): void {
    this.bottleLetter.open(bottleId, biomeId, time);
  }

  public isBottleLetterOpen(): boolean {
    return this.bottleLetter.isOpen();
  }

  public getJournalButtonCenter(): { x: number; y: number } {
    const rect = this.dom.journalBtn.getBoundingClientRect();
    return { x: rect.left + rect.width * 0.5, y: rect.top + rect.height * 0.5 };
  }

  public closeBottleLetter(): boolean {
    return this.bottleLetter.close();
  }

  public enqueueUnlockRitual(
    payload: UnlockRitualPayload,
    start: (complete: () => void, receive: () => void) => void,
  ): void {
    this.unlockRituals.enqueue(payload, start);
  }

  private scheduleUnlockRitualPump(): void {
    this.unlockRituals.schedulePump();
  }

  public receiveUnlockInJournal(): void {
    this.whisper.receiveUnlockInJournal();
  }

  public toggleJournal(force?: boolean): void {
    this.journal.toggle(force);
  }

  public isOverlayOpen(): boolean {
    return this.overlays.isOpen() || this.bottleLetter.isClosing();
  }

  public updateVignette(rgb: RGB, strength: number): void {
    this.vignette.update(rgb, strength);
  }

  public pulseChimeButton(): void {
    gsap.fromTo(
      this.dom.btnChime,
      { rotation: -14, scale: 1.12 },
      { rotation: 0, scale: 1, duration: 0.45, ease: 'elastic.out(1.2, 0.4)' },
    );
  }

  public toggleDrawer(which: 'settings' | 'help'): void {
    this.settingsHelp.toggle(which);
  }

  public closeDrawers(): void {
    this.drawers.closeAll();
    this.popovers.closeAll();
    this.dom.mooringWhisper?.setAttribute('aria-expanded', 'false');
    this.dom.worldInstrumentWhisper?.setAttribute('aria-expanded', 'false');
    this.runtime.cb.onClearPreviewCosmetics?.();
    this.scheduleUnlockRitualPump();
  }

  public toggleZen(force?: boolean): void {
    this.settingsHelp.toggleZen(force);
  }

  public showZoomWhisper(zoom: number): void {
    this.whisper.showZoomWhisper(zoom);
  }

  public showCosmeticPierWhisper(itemName: string): void {
    this.whisper.showCosmeticPierWhisper(itemName);
  }

  public showPondArtDiscovery(title: string): void {
    this.whisper.showPondArtDiscovery(title);
  }

  public showPhenomenonNote(title: string): void {
    this.whisper.showPhenomenonNote(title);
  }

  public showToolUnlockWhisper(text: string, delayMs = 1500): void {
    this.whisper.showToolUnlockWhisper(text, delayMs);
  }

  public dismissFirstHint(): void {
    this.whisper.dismissFirstHint();
  }

  public showDiscovery(name: string, updateBiomeLabel = true): void {
    this.whisper.showDiscovery(name, updateBiomeLabel);
  }

  public updateSanctuaries(count: number): void {
    this.whisper.updateSanctuaries(count);
  }

  public updateNearbySources(count: number): void {
    this.whisper.updateNearbySources(count);
  }

  public updateJournal(stats: PondJournalStats): void {
    this.journal.updateStats(stats);
  }

  public updateTelemetry(
    x: number,
    z: number,
    heading: number,
    speed: number,
    motorActive = false,
  ): void {
    this.telemetry.updateTelemetry(x, z, heading, speed, motorActive);
  }

  public dispose(): void {
    this.hudControls.dispose();
    this.bottleLetter.dispose();
    this.journal.dispose();
    this.wardrobe.dispose();
    this.settingsHelp.dispose();
    this.whisper.dispose();
    this.telemetry.dispose();
    this.popovers.dispose();
    this.drawers.dispose();
    this.unlockRituals.dispose();
    this.vignette.dispose();
    this.overlays.close();
  }
}
