import type { TimeOfDay, WeatherMode } from '@/content/palettes';
import type { DiurnalPace } from '@/content/scenarios';
import { m } from '@/platform/i18n';
import type { OverlayManager } from '@/ui/overlayManager';
import gsap from 'gsap';
import { prefersReducedMotion } from './hudDom';
import type { UiController } from './types';

type DialPopoverKind = 'clock' | 'weather';

/** Exact verified clockwise quadrant angles (0° = 12 o'clock / top). */
export const TIME_ANGLES: Readonly<Record<TimeOfDay, number>> = {
  jade: 45,
  dusk: 135,
  midnight: 225,
  dawn: 315,
};

export const WEATHER_ANGLES: Readonly<Record<WeatherMode, number>> = {
  breeze: 45,
  mist: 135,
  rain: 225,
  still: 315,
};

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

export function pointerToClockDeg(clientX: number, clientY: number, el: HTMLElement): number {
  const rect = el.getBoundingClientRect();
  const dx = clientX - (rect.left + rect.width * 0.5);
  const dy = clientY - (rect.top + rect.height * 0.5);
  return ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
}

export function degToTime(deg: number): TimeOfDay {
  if (deg < 90) return 'jade';
  if (deg < 180) return 'dusk';
  if (deg < 270) return 'midnight';
  return 'dawn';
}

export function degToWeather(deg: number): WeatherMode {
  if (deg < 90) return 'breeze';
  if (deg < 180) return 'mist';
  if (deg < 270) return 'rain';
  return 'still';
}

/** Wires pointer dragging on a dial face; returns a disposer that detaches all listeners. */
function wireDialDrag(
  face: HTMLElement,
  hand: HTMLElement,
  onSnap: (deg: number) => void,
): () => void {
  let dragging = false;
  let moved = false;
  let startX = 0;
  let startY = 0;
  let lastDeg = 0;

  const onDown = (e: PointerEvent): void => {
    dragging = true;
    moved = false;
    startX = e.clientX;
    startY = e.clientY;
    lastDeg = pointerToClockDeg(e.clientX, e.clientY, face);
    face.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent): void => {
    if (!dragging) return;
    if (!moved && Math.hypot(e.clientX - startX, e.clientY - startY) < 6) return;
    moved = true;
    hand.classList.add('is-dragging');
    lastDeg = pointerToClockDeg(e.clientX, e.clientY, face);
    hand.style.transform = `rotate(${lastDeg.toFixed(1)}deg)`;
  };
  const finish = (): void => {
    if (!dragging) return;
    dragging = false;
    hand.classList.remove('is-dragging');
    if (moved) {
      onSnap(lastDeg);
    }
  };

  face.addEventListener('pointerdown', onDown);
  face.addEventListener('pointermove', onMove);
  face.addEventListener('pointerup', finish);
  face.addEventListener('pointercancel', finish);
  return () => {
    face.removeEventListener('pointerdown', onDown);
    face.removeEventListener('pointermove', onMove);
    face.removeEventListener('pointerup', finish);
    face.removeEventListener('pointercancel', finish);
  };
}

interface DialPopoverBinding {
  element: HTMLElement | null;
  trigger?: HTMLElement | null;
  dialFace?: HTMLElement | null;
  hand?: HTMLElement | null;
}

interface PopoverControllerDeps {
  clock: DialPopoverBinding;
  weather: DialPopoverBinding;
  overlays?: OverlayManager;
  clockHand?: HTMLElement | null;
  weatherHand?: HTMLElement | null;
  clockCaption?: HTMLElement | null;
  weatherCaption?: HTMLElement | null;
  dayCycleToggle?: HTMLElement | null;
  paceGroup?: HTMLElement | null;
  onOpen?: (kind: DialPopoverKind, local: boolean) => void;
  onClose?: (kind: DialPopoverKind) => void;
  onBeforeOpen?: () => void;
  /** `local` is true when the dial was opened from a world instrument (Stone Sundial). */
  onSelectTime?: (time: TimeOfDay, local: boolean) => void;
  onSelectWeather?: (weather: WeatherMode) => void;
  onToggleDayCycle?: (enabled: boolean) => void;
  onSelectDiurnalPace?: (pace: DiurnalPace) => void;
  prefersReducedMotion?: () => boolean;
}

/**
 * Coordinates the clock and weather dial popovers so at most one stays open, registers
 * `clock_popover` / `weather_popover` overlays, toggles `is-local`, wires quadrant clicks
 * and drag dials, and keeps dial hand angles/captions and day-cycle controls in sync.
 */
export class PopoverController implements UiController {
  private active: DialPopoverKind | null = null;
  private localMode = false;
  private dayCycleActive = false;
  private readonly disposers: Array<() => void> = [];
  private readonly reducedMotion: () => boolean;

  constructor(private readonly deps: PopoverControllerDeps) {
    this.reducedMotion = deps.prefersReducedMotion ?? prefersReducedMotion;
    this.wire();
  }

  public get current(): DialPopoverKind | null {
    return this.active;
  }

  public get isLocal(): boolean {
    return this.localMode;
  }

  public toggle(kind: DialPopoverKind, local: boolean): DialPopoverKind | null {
    const wasOpen = this.active === kind;
    this.deps.onBeforeOpen?.();
    if (wasOpen) {
      this.closeAll();
      return null;
    }
    this.closeAll();
    const binding = this.deps[kind];
    if (!binding.element) return null;
    this.active = kind;
    this.localMode = local;
    binding.element.classList.add('open');
    binding.element.classList.toggle('is-local', local);
    binding.element.setAttribute('aria-hidden', 'false');
    binding.trigger?.setAttribute('aria-expanded', 'true');
    if (kind === 'clock' && this.deps.dayCycleToggle) {
      // Fixed Stone Sundials always let hours pass and expose only the interval selector;
      // the portable Ink Clock lets the player check/uncheck passing of hours freely.
      this.deps.dayCycleToggle.hidden = local;
      this.deps.dayCycleToggle.setAttribute('aria-hidden', String(local));
    }
    this.deps.overlays?.open(kind === 'clock' ? 'clock_popover' : 'weather_popover');
    if (!this.reducedMotion()) {
      gsap.fromTo(
        binding.element,
        { opacity: 0, scale: 0.94 },
        {
          opacity: 1,
          scale: 1,
          duration: 0.22,
          ease: 'power2.out',
          clearProps: 'transform,opacity',
        },
      );
    }
    this.deps.onOpen?.(kind, local);
    return kind;
  }

  public closeAll(): void {
    const prev = this.active;
    this.active = null;
    this.localMode = false;
    for (const kind of ['clock', 'weather'] as const) {
      const binding = this.deps[kind];
      binding.element?.classList.remove('open', 'is-local');
      binding.element?.setAttribute('aria-hidden', 'true');
      binding.trigger?.setAttribute('aria-expanded', 'false');
    }
    this.deps.overlays?.closeMany(['clock_popover', 'weather_popover']);
    if (prev) {
      this.deps.onClose?.(prev);
    }
  }

  public setTime(time: TimeOfDay): void {
    const angle = TIME_ANGLES[time] ?? 135;
    if (this.deps.clockHand) {
      this.deps.clockHand.style.transform = `rotate(${angle}deg)`;
    }
    if (this.deps.clock.hand) {
      this.deps.clock.hand.style.transform = `rotate(${angle}deg)`;
    }
    if (this.deps.clockCaption) {
      this.deps.clockCaption.textContent = getTimeLabel(time);
    }
  }

  public setWeather(weather: WeatherMode): void {
    const angle = WEATHER_ANGLES[weather] ?? 315;
    if (this.deps.weatherHand) {
      this.deps.weatherHand.style.transform = `rotate(${angle}deg)`;
    }
    if (this.deps.weather.hand) {
      this.deps.weather.hand.style.transform = `rotate(${angle}deg)`;
    }
    if (this.deps.weatherCaption) {
      this.deps.weatherCaption.textContent = getWeatherLabel(weather);
    }
  }

  public isDayCycleActive(): boolean {
    return this.dayCycleActive;
  }

  /** Updates the passing-hours toggle state without firing `onToggleDayCycle`. */
  public setDayCycleActive(active: boolean): void {
    this.setDayCycle(active, false);
  }

  public dispose(): void {
    this.closeAll();
    for (const dispose of this.disposers) {
      dispose();
    }
    this.disposers.length = 0;
  }

  private selectTime(time: TimeOfDay, notify: boolean): void {
    this.setTime(time);
    if (this.localMode) {
      // On a fixed Stone Sundial, keep the gentle passing of hours enabled by default.
      this.setDayCycle(true, false);
      if (notify) {
        this.deps.onToggleDayCycle?.(true);
        this.deps.onSelectTime?.(time, true);
      }
      return;
    }
    this.setDayCycle(false, false);
    if (notify) {
      this.deps.onToggleDayCycle?.(false);
      this.deps.onSelectTime?.(time, false);
    }
  }

  private selectWeather(weather: WeatherMode): void {
    this.setWeather(weather);
    this.deps.onSelectWeather?.(weather);
  }

  private setDayCycle(active: boolean, notify: boolean): void {
    this.dayCycleActive = active;
    const toggle = this.deps.dayCycleToggle;
    if (toggle) {
      toggle.classList.toggle('active', active);
      toggle.setAttribute('aria-pressed', String(active));
    }
    if (notify) {
      this.deps.onToggleDayCycle?.(active);
    }
  }

  private wire(): void {
    for (const kind of ['clock', 'weather'] as const) {
      const binding = this.deps[kind];
      if (binding.trigger) {
        const onClick = (): void => {
          this.toggle(kind, false);
        };
        binding.trigger.addEventListener('click', onClick);
        this.disposers.push(() => binding.trigger?.removeEventListener('click', onClick));
      }
      if (binding.dialFace && binding.hand) {
        this.disposers.push(
          wireDialDrag(binding.dialFace, binding.hand, (deg) => {
            if (kind === 'clock') {
              this.selectTime(degToTime(deg), true);
            } else {
              this.selectWeather(degToWeather(deg));
            }
          }),
        );
      }
      if (binding.element) {
        const buttons = binding.element.querySelectorAll<HTMLButtonElement>('.dial-quadrant');
        for (const btn of buttons) {
          const onClick = (): void => {
            if (kind === 'clock') {
              const time = btn.dataset.time as TimeOfDay | undefined;
              if (time) this.selectTime(time, true);
            } else {
              const weather = btn.dataset.weather as WeatherMode | undefined;
              if (weather) this.selectWeather(weather);
            }
          };
          btn.addEventListener('click', onClick);
          this.disposers.push(() => btn.removeEventListener('click', onClick));
        }
      }
    }

    const dayCycleToggle = this.deps.dayCycleToggle;
    if (dayCycleToggle) {
      const onClick = (): void => {
        this.setDayCycle(!this.dayCycleActive, true);
      };
      dayCycleToggle.addEventListener('click', onClick);
      this.disposers.push(() => dayCycleToggle.removeEventListener('click', onClick));
    }

    const paceGroup = this.deps.paceGroup;
    if (paceGroup) {
      const paceBtns = paceGroup.querySelectorAll<HTMLButtonElement>('.pace-btn');
      for (const btn of paceBtns) {
        const onClick = (): void => {
          const pace = btn.dataset.pace as DiurnalPace | undefined;
          if (!pace) return;
          for (const other of paceBtns) other.classList.remove('active');
          btn.classList.add('active');
          this.deps.onSelectDiurnalPace?.(pace);
        };
        btn.addEventListener('click', onClick);
        this.disposers.push(() => btn.removeEventListener('click', onClick));
      }
    }
  }
}
