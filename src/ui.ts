import gsap from 'gsap';
import type { VolumeChannel } from './audio';
import type { RGB, TimeOfDay, WeatherMode } from './theme';

export interface HudCallbacks {
  onToggleAutoDrift: () => boolean;
  onToggleAudio: () => Promise<boolean>;
  onChangeTime: (time: TimeOfDay) => void;
  onToggleDayCycle: (enabled: boolean) => void;
  onChangeWeather: (weather: WeatherMode) => void;
  onChangeVolume: (channel: VolumeChannel, value: number) => void;
  onRingChime: () => void;
  onReleaseWishLantern: () => void;
  onResetJourney?: () => void;
}

export interface PondJournalStats {
  frogsLeaped: number;
  fishBreached: number;
  dragonfliesPerched: number;
  wishLanterns: number;
}

export class HudController {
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
  private readonly helpBtn = document.getElementById('helpBtn') as HTMLButtonElement;
  private readonly zenBtn = document.getElementById('zenBtn') as HTMLButtonElement;
  private readonly settingsDrawer = document.getElementById('settingsDrawer') as HTMLElement;
  private readonly helpDrawer = document.getElementById('helpDrawer') as HTMLElement;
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
  private readonly resetJourneyBtn = document.getElementById(
    'resetJourneyBtn',
  ) as HTMLButtonElement;
  private readonly mooringPill = document.getElementById('mooringPill') as HTMLElement;

  private readonly statFrogs = document.getElementById('statFrogs') as HTMLElement;
  private readonly statFish = document.getElementById('statFish') as HTMLElement;
  private readonly statDragonflies = document.getElementById('statDragonflies') as HTMLElement;
  private readonly statLanterns = document.getElementById('statLanterns') as HTMLElement;

  private hintDismissed = false;
  private dayCycleActive = false;
  private bannerTween: gsap.core.Tween | null = null;

  constructor(private readonly cb: HudCallbacks) {
    this.wireControls();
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
    document
      .getElementById('closeSettingsBtn')
      ?.addEventListener('click', () => this.closeDrawers());
    document.getElementById('closeHelpBtn')?.addEventListener('click', () => this.closeDrawers());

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

    // Wire custom dot-and-ripple ink volume tracks (pointer drag + keyboard arrows)
    const rows = document.querySelectorAll<HTMLElement>('.ink-track-row');
    for (const row of rows) {
      const channel = row.dataset.channel as VolumeChannel | undefined;
      const track = row.querySelector<HTMLElement>('.ink-track');
      const fill = row.querySelector<HTMLElement>('.ink-track-fill');
      const dot = row.querySelector<HTMLElement>('.ink-track-dot');
      const valEl = row.querySelector<HTMLElement>('.track-val');
      if (!channel || !track || !fill || !dot || !valEl) continue;

      const applyVal = (pct: number): void => {
        const clamped = Math.max(0, Math.min(100, Math.round(pct)));
        row.dataset.value = String(clamped);
        track.setAttribute('aria-valuenow', String(clamped));
        fill.style.width = `${clamped}%`;
        dot.style.left = `${clamped}%`;
        valEl.textContent = String(clamped);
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
      track.addEventListener('keydown', (e) => {
        const cur = Number(row.dataset.value ?? 50);
        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
          e.preventDefault();
          applyVal(cur + 5);
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
          e.preventDefault();
          applyVal(cur - 5);
        }
      });
    }

    this.resetJourneyBtn.addEventListener('click', () => {
      if (window.confirm('Allow the current to wash your journal clean?')) {
        this.cb.onResetJourney?.();
      }
    });
  }

  public setAutoDriftActive(active: boolean): void {
    this.autoDriftBtn.classList.toggle('active', active);
    this.autoDriftBtn.setAttribute('aria-pressed', String(active));
  }

  public setAudioActive(on: boolean): void {
    this.muteBtn.classList.toggle('audio-on', on);
    this.muteBtn.setAttribute('aria-pressed', String(on));
    this.muteTip.textContent = on ? 'Spatial Audio (On)' : 'Spatial Audio (Off)';
  }

  public setTimeButton(time: TimeOfDay): void {
    const timeBtns = document.querySelectorAll<HTMLButtonElement>('#timeGroup .glyph-choice');
    for (const b of timeBtns) {
      b.classList.toggle('active', b.dataset.time === time);
    }
  }

  public updateBiomeLabel(name: string): void {
    this.biomeLabel.textContent = name;
  }

  public setMooringStatus(label: string | null): void {
    if (label) {
      this.mooringPill.textContent = label;
      this.mooringPill.classList.remove('hidden');
    } else {
      this.mooringPill.textContent = '';
      this.mooringPill.classList.add('hidden');
    }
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
    this.settingsBtn.classList.remove('active');
    this.helpBtn.classList.remove('active');
    this.settingsBtn.setAttribute('aria-expanded', 'false');
    this.helpBtn.setAttribute('aria-expanded', 'false');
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

  public showDiscovery(name: string): void {
    this.biomeLabel.textContent = name;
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
    this.landmarkCount.textContent = `${count} lit`;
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
    this.activeSourcesBadge.textContent = `${count} nearby`;
  }

  public updateJournal(stats: PondJournalStats): void {
    this.statFrogs.textContent = String(stats.frogsLeaped);
    this.statFish.textContent = String(stats.fishBreached);
    this.statDragonflies.textContent = String(stats.dragonfliesPerched);
    this.statLanterns.textContent = String(stats.wishLanterns);
  }

  public updateTelemetry(x: number, z: number, heading: number, speed: number): void {
    const deg = (heading * 180) / Math.PI + 90;
    this.compassNeedle.style.transform = `rotate(${deg.toFixed(1)}deg)`;

    const ns = z <= 0 ? `${Math.round(-z / 10)}m N` : `${Math.round(z / 10)}m S`;
    const ew = x >= 0 ? `${Math.round(x / 10)}m E` : `${Math.round(-x / 10)}m W`;
    this.coordsText.textContent = `${ns} · ${ew}`;

    const kt = (speed / 28).toFixed(1);
    const verb = speed > 58 ? 'Rowing' : speed > 14 ? 'Gliding' : 'Resting';
    this.speedText.textContent = `${verb} · ${kt} kt`;
  }
}
