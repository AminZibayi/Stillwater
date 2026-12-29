import { assetCssUrl } from '@/platform/assetUrl';
import { getBottleCopy, m } from '@/platform/i18n';
import { OverlayManager } from '@/ui/overlayManager';
// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BottleLetterController, getBottleLetterPaper } from './bottleLetterController';
import { DrawerController } from './drawerController';
import { JournalRevealController } from './journalRevealController';
import {
  PopoverController,
  TIME_ANGLES,
  WEATHER_ANGLES,
  degToTime,
  degToWeather,
  pointerToClockDeg,
} from './popoverController';
import { VignetteController } from './vignetteController';

function makeEl(tag = 'div'): HTMLElement {
  return document.createElement(tag);
}

function makeButton(): HTMLButtonElement {
  return document.createElement('button');
}

describe('UI controllers in happy-dom (overlays, popovers, bottle letter, vignette, RTL)', () => {
  beforeEach(() => {
    document.documentElement.dir = 'ltr';
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    document.documentElement.dir = 'ltr';
    document.documentElement.style.removeProperty('--vignette-rgb');
    document.documentElement.style.removeProperty('--vignette-alpha');
  });

  it('handles settings <-> help <-> journal <-> wardrobe sequences mutually exclusively', () => {
    const overlays = new OverlayManager();
    const drawers = new DrawerController(overlays);
    const settings = makeEl();
    const help = makeEl();
    const journal = makeEl();
    const wardrobe = makeEl();
    const journalBackdrop = makeEl();
    const settingsBtn = makeButton();

    drawers.register('settings', { element: settings, trigger: settingsBtn });
    drawers.register('help', { element: help });
    drawers.register('journal', { element: journal, backdrop: journalBackdrop });
    drawers.register('wardrobe', { element: wardrobe });

    drawers.toggle('settings');
    expect(settings.classList.contains('open')).toBe(true);
    expect(settingsBtn.getAttribute('aria-expanded')).toBe('true');
    expect(overlays.current).toBe('settings');

    drawers.toggle('help');
    expect(settings.classList.contains('open')).toBe(false);
    expect(settingsBtn.getAttribute('aria-expanded')).toBe('false');
    expect(help.classList.contains('open')).toBe(true);
    expect(overlays.current).toBe('help');

    drawers.open('journal');
    expect(help.classList.contains('open')).toBe(false);
    expect(journal.classList.contains('open')).toBe(true);
    expect(journalBackdrop.classList.contains('open')).toBe(true);
    expect(overlays.current).toBe('journal');

    drawers.open('wardrobe');
    expect(journal.classList.contains('open')).toBe(false);
    expect(journalBackdrop.classList.contains('open')).toBe(false);
    expect(wardrobe.classList.contains('open')).toBe(true);
    expect(overlays.current).toBe('wardrobe');

    drawers.dispose();
    expect(overlays.current).toBe('none');
    expect(wardrobe.classList.contains('open')).toBe(false);
  });

  it('supports alternate is-open class, aria-hidden and open/close hooks on drawers', () => {
    const overlays = new OverlayManager();
    const drawers = new DrawerController(overlays, () => true);
    const help = makeEl();
    const trigger = makeButton();
    const onOpen = vi.fn();
    const onClose = vi.fn();

    drawers.register('help', {
      element: help,
      trigger,
      openClass: 'is-open',
      backdropOpenClass: 'is-shown',
      ariaHidden: true,
      tween: { from: { opacity: 0 }, to: { opacity: 1 } },
      onOpen,
      onClose,
    });

    drawers.open('help');
    expect(help.classList.contains('is-open')).toBe(true);
    expect(help.getAttribute('aria-hidden')).toBe('false');
    expect(onOpen).toHaveBeenCalledTimes(1);

    drawers.close('help');
    expect(help.classList.contains('is-open')).toBe(false);
    expect(help.getAttribute('aria-hidden')).toBe('true');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('toggles clock/weather popovers mutually exclusively, registers overlays, and toggles is-local', () => {
    const overlays = new OverlayManager();
    const clock = makeEl();
    const weather = makeEl();
    const clockTrigger = makeButton();
    const weatherTrigger = makeButton();
    const clockFace = makeEl();
    const weatherFace = makeEl();
    const clockDialHand = makeEl();
    const weatherDialHand = makeEl();
    const clockHand = makeEl();
    const weatherHand = makeEl();
    const clockCaption = makeEl();
    const weatherCaption = makeEl();
    const onOpen = vi.fn();
    const onClose = vi.fn();
    const popovers = new PopoverController({
      clock: { element: clock, trigger: clockTrigger, dialFace: clockFace, hand: clockDialHand },
      weather: {
        element: weather,
        trigger: weatherTrigger,
        dialFace: weatherFace,
        hand: weatherDialHand,
      },
      overlays,
      clockHand,
      weatherHand,
      clockCaption,
      weatherCaption,
      onOpen,
      onClose,
      prefersReducedMotion: () => true,
    });

    expect(popovers.toggle('clock', false)).toBe('clock');
    expect(clock.classList.contains('open')).toBe(true);
    expect(clock.classList.contains('is-local')).toBe(false);
    expect(clockTrigger.getAttribute('aria-expanded')).toBe('true');
    expect(overlays.has('clock_popover')).toBe(true);
    expect(popovers.isLocal).toBe(false);

    expect(popovers.toggle('weather', true)).toBe('weather');
    expect(clock.classList.contains('open')).toBe(false);
    expect(clockTrigger.getAttribute('aria-expanded')).toBe('false');
    expect(overlays.has('clock_popover')).toBe(false);
    expect(weather.classList.contains('open')).toBe(true);
    expect(weather.classList.contains('is-local')).toBe(true);
    expect(overlays.has('weather_popover')).toBe(true);
    expect(overlays.current).toBe('weather_popover');
    expect(popovers.isLocal).toBe(true);

    // Toggling the same kind + local mode closes it
    expect(popovers.toggle('weather', true)).toBeNull();
    expect(weather.classList.contains('open')).toBe(false);
    expect(weather.classList.contains('is-local')).toBe(false);
    expect(overlays.has('weather_popover')).toBe(false);
    expect(onOpen).toHaveBeenCalledTimes(2);
    expect(onClose).toHaveBeenCalledTimes(2);

    popovers.dispose();
    expect(popovers.current).toBeNull();
  });

  it('maps dial angles and pointer coordinates to time/weather quadrants', () => {
    expect(TIME_ANGLES).toEqual({ jade: 45, dusk: 135, midnight: 225, dawn: 315 });
    expect(WEATHER_ANGLES).toEqual({ breeze: 45, mist: 135, rain: 225, still: 315 });
    expect(degToTime(10)).toBe('jade');
    expect(degToTime(100)).toBe('dusk');
    expect(degToTime(200)).toBe('midnight');
    expect(degToTime(300)).toBe('dawn');
    expect(degToWeather(10)).toBe('breeze');
    expect(degToWeather(100)).toBe('mist');
    expect(degToWeather(200)).toBe('rain');
    expect(degToWeather(300)).toBe('still');

    const face = makeEl();
    face.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: 100,
        height: 100,
        right: 100,
        bottom: 100,
        x: 0,
        y: 0,
        toJSON() {},
      }) as DOMRect;
    // Exact east = 90deg (clockwise from 12 o'clock)
    expect(pointerToClockDeg(100, 50, face)).toBeCloseTo(90, 5);
    // Exact south = 180deg
    expect(pointerToClockDeg(50, 100, face)).toBeCloseTo(180, 5);
  });

  it('reacts to dial quadrant buttons and day-cycle toggles', () => {
    const clock = makeEl();
    const weather = makeEl();
    for (const [el, attr, value] of [
      [clock, 'time', 'dawn'],
      [weather, 'weather', 'rain'],
    ] as const) {
      const btn = makeButton();
      btn.className = 'dial-quadrant';
      btn.dataset[attr] = value;
      el.appendChild(btn);
    }
    const dayCycleToggle = makeButton();
    const onSelectTime = vi.fn();
    const onSelectWeather = vi.fn();
    const onToggleDayCycle = vi.fn();
    const clockCaption = makeEl();
    const weatherCaption = makeEl();
    const popovers = new PopoverController({
      clock: { element: clock },
      weather: { element: weather },
      clockCaption,
      weatherCaption,
      dayCycleToggle,
      onSelectTime,
      onSelectWeather,
      onToggleDayCycle,
      prefersReducedMotion: () => true,
    });

    clock.querySelector<HTMLButtonElement>('.dial-quadrant')?.click();
    expect(onSelectTime).toHaveBeenCalledWith('dawn', false);
    expect(clockCaption.textContent).not.toBe('');
    expect(popovers.isDayCycleActive()).toBe(false);

    weather.querySelector<HTMLButtonElement>('.dial-quadrant')?.click();
    expect(onSelectWeather).toHaveBeenCalledWith('rain');
    expect(weatherCaption.textContent).not.toBe('');

    dayCycleToggle.click();
    expect(onToggleDayCycle).toHaveBeenCalledWith(true);
    expect(popovers.isDayCycleActive()).toBe(true);

    // Selecting an explicit hour turns the day cycle back off
    clock.querySelector<HTMLButtonElement>('.dial-quadrant')?.click();
    expect(onToggleDayCycle).toHaveBeenLastCalledWith(false);

    popovers.dispose();
  });

  it('forwards the local (world-instrument) origin flag with time selections', () => {
    vi.useFakeTimers();
    const overlays = new OverlayManager();
    const clock = makeEl();
    const btn = makeButton();
    btn.className = 'dial-quadrant';
    btn.dataset.time = 'dawn';
    clock.appendChild(btn);
    const onSelectTime = vi.fn();
    const popovers = new PopoverController({
      clock: { element: clock },
      weather: { element: makeEl() },
      overlays,
      onSelectTime,
      prefersReducedMotion: () => true,
    });

    // HUD Ink Clock popover: not a world instrument
    popovers.toggle('clock', false);
    clock.querySelector<HTMLButtonElement>('.dial-quadrant')?.click();
    expect(onSelectTime).toHaveBeenLastCalledWith('dawn', false);

    // Outpost Pier Sundial popover: local world-instrument turn
    popovers.closeAll();
    expect(popovers.toggle('clock', true)).toBe('clock');
    clock.querySelector<HTMLButtonElement>('.dial-quadrant')?.click();
    expect(onSelectTime).toHaveBeenLastCalledWith('dawn', true);

    popovers.dispose();
  });

  it('hides dayCycleToggle on fixed Stone Sundials and keeps passing hours enabled when turning an hour', () => {
    vi.useFakeTimers();
    const clock = makeEl();
    const btn = makeButton();
    btn.className = 'dial-quadrant';
    btn.dataset.time = 'jade';
    clock.appendChild(btn);
    const dayCycleToggle = makeButton();
    const onToggleDayCycle = vi.fn();
    const onSelectTime = vi.fn();
    const popovers = new PopoverController({
      clock: { element: clock },
      weather: { element: makeEl() },
      dayCycleToggle,
      onToggleDayCycle,
      onSelectTime,
      prefersReducedMotion: () => true,
    });

    // Fixed Stone Sundial (local = true): toggle hidden, turning an hour enables passing hours
    popovers.toggle('clock', true);
    expect(dayCycleToggle.hidden).toBe(true);
    btn.click();
    expect(popovers.isDayCycleActive()).toBe(true);
    expect(onToggleDayCycle).toHaveBeenLastCalledWith(true);
    expect(onSelectTime).toHaveBeenLastCalledWith('jade', true);

    // Portable Ink Clock (local = false): toggle visible and freely checkable/uncheckable
    popovers.closeAll();
    popovers.toggle('clock', false);
    expect(dayCycleToggle.hidden).toBe(false);
    dayCycleToggle.click();
    expect(popovers.isDayCycleActive()).toBe(false);
    expect(onToggleDayCycle).toHaveBeenLastCalledWith(false);
    dayCycleToggle.click();
    expect(popovers.isDayCycleActive()).toBe(true);
    expect(onToggleDayCycle).toHaveBeenLastCalledWith(true);

    popovers.dispose();
  });

  it('selects bottle letter paper, resolves --letter-paper URL, and cleans up on dispose', () => {
    vi.useFakeTimers();
    expect(getBottleLetterPaper('lantern_cove', 'dawn').asset).toBe(
      'assets/postcards/02_dawn_blush.png',
    );
    expect(getBottleLetterPaper('silver_bend', 'dusk').asset).toBe(
      'assets/postcards/03_seasalt_mist.png',
    );
    expect(getBottleLetterPaper('whispering_reeds', 'jade').asset).toBe(
      'assets/postcards/01_cream_linen.png',
    );
    expect(getBottleLetterPaper('lantern_cove', 'dusk').asset).toBe(
      'assets/postcards/04_dusk_amber.png',
    );

    const overlays = new OverlayManager();
    const backdrop = makeEl();
    const wrap = makeEl();
    const sheet = makeEl();
    const origin = makeEl();
    const title = makeEl();
    const body = makeEl();
    const journalBtn = makeButton();
    const onOpen = vi.fn();
    const onClose = vi.fn();
    const onSettled = vi.fn();
    const closeDrawers = vi.fn(() => overlays.closeMany(['journal', 'help', 'wardrobe']));

    const letter = new BottleLetterController({
      dom: { backdrop, wrap, sheet, origin, title, body, journalBtn },
      overlays,
      cb: { onOpenBottleLetter: onOpen, onCloseBottleLetter: onClose },
      closeDrawers,
      onSettled,
      prefersReducedMotion: () => false,
    });

    overlays.open('journal');
    letter.open('bottle_01_flute', 'whispering_reeds', 'jade');
    expect(closeDrawers).toHaveBeenCalledTimes(1);
    expect(overlays.has('journal')).toBe(false);
    expect(overlays.has('bottle_letter')).toBe(true);
    expect(letter.isOpen()).toBe(true);
    expect(backdrop.classList.contains('is-open')).toBe(true);
    expect(backdrop.classList.contains('is-settled')).toBe(false);
    expect(backdrop.getAttribute('aria-hidden')).toBe('false');
    expect(title.textContent).toBe(getBottleCopy('bottle_01_flute').title);
    expect(body.textContent).toBe(getBottleCopy('bottle_01_flute').quote);
    expect(body.getAttribute('dir')).toBe('auto');
    expect(onOpen).toHaveBeenCalledTimes(1);

    const expectedPaper = assetCssUrl('assets/postcards/01_cream_linen.png');
    expect(expectedPaper.startsWith('url("')).toBe(true);
    expect(expectedPaper).toContain('/assets/postcards/01_cream_linen.png');
    expect(sheet.style.getPropertyValue('--letter-paper')).toBe(expectedPaper);
    expect(sheet.style.getPropertyValue('--letter-ink')).toBe('#161E24');

    vi.advanceTimersByTime(160);
    expect(backdrop.classList.contains('is-settled')).toBe(true);

    expect(letter.close()).toBe(true);
    expect(letter.isClosing()).toBe(true);
    expect(letter.isOpen()).toBe(false);
    expect(overlays.has('bottle_letter')).toBe(false);
    expect(backdrop.getAttribute('aria-hidden')).toBe('true');
    expect(onClose).toHaveBeenCalledTimes(1);

    // Second close before animation settles is a no-op
    expect(letter.close()).toBe(false);

    vi.advanceTimersByTime(470);
    expect(letter.isClosing()).toBe(false);
    expect(onSettled).toHaveBeenCalledTimes(1);

    letter.dispose();
  });

  it('settles bottle letters immediately under prefers-reduced-motion', () => {
    vi.useFakeTimers();
    const overlays = new OverlayManager();
    const backdrop = makeEl();
    const wrap = makeEl();
    const sheet = makeEl();
    const origin = makeEl();
    const title = makeEl();
    const body = makeEl();
    const journalBtn = makeButton();
    const onSettled = vi.fn();
    const letter = new BottleLetterController({
      dom: { backdrop, wrap, sheet, origin, title, body, journalBtn },
      overlays,
      cb: {},
      closeDrawers: () => {},
      onSettled,
      prefersReducedMotion: () => true,
    });

    letter.open('bottle_06_downstream', 'silver_bend', 'dusk');
    expect(backdrop.classList.contains('is-settled')).toBe(true);
    expect(letter.close()).toBe(true);
    vi.runAllTimers();
    expect(onSettled).toHaveBeenCalledTimes(1);
    expect(letter.isClosing()).toBe(false);
    letter.dispose();
  });

  it('opens the journal fold-in reveal, tucks toward the journal button, and pulses receipt on settle', () => {
    vi.useFakeTimers();
    const overlays = new OverlayManager();
    const backdrop = makeEl();
    const wrap = makeEl();
    const sheet = makeEl();
    const kicker = makeEl();
    const title = makeEl();
    const preview = makeEl();
    const journalBtn = makeButton();
    const onSettled = vi.fn();
    const closeDrawers = vi.fn(() => overlays.closeMany(['journal', 'help', 'wardrobe']));

    // happy-dom returns zero rects; stub layout so the tuck vector math is observable
    wrap.getBoundingClientRect = () =>
      ({
        left: 100,
        top: 100,
        width: 200,
        height: 150,
        right: 300,
        bottom: 250,
        x: 100,
        y: 100,
        toJSON() {},
      }) as DOMRect;
    journalBtn.getBoundingClientRect = () =>
      ({
        left: 400,
        top: 600,
        width: 36,
        height: 36,
        right: 436,
        bottom: 636,
        x: 400,
        y: 600,
        toJSON() {},
      }) as DOMRect;

    const reveal = new JournalRevealController({
      dom: { backdrop, wrap, sheet, kicker, title, preview, journalBtn },
      overlays,
      closeDrawers,
      onSettled,
      prefersReducedMotion: () => false,
    });

    overlays.open('journal');
    const renderPreview = vi.fn((container: HTMLElement) => {
      container.textContent = 'previewed';
    });
    reveal.open({ kind: 'chart', title: 'The Sanctuary Chart', renderPreview });

    expect(closeDrawers).toHaveBeenCalledTimes(1);
    expect(overlays.has('journal')).toBe(false);
    expect(overlays.has('journal_reveal')).toBe(true);
    expect(reveal.isOpen()).toBe(true);
    expect(backdrop.classList.contains('is-open')).toBe(true);
    expect(backdrop.getAttribute('aria-hidden')).toBe('false');
    expect(kicker.textContent).toBe(m.journal_reveal_kicker());
    expect(title.textContent).toBe('The Sanctuary Chart');
    expect(preview.textContent).toBe('previewed');
    expect(renderPreview).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(160);
    expect(backdrop.classList.contains('is-settled')).toBe(true);

    expect(reveal.close()).toBe(true);
    expect(reveal.isClosing()).toBe(true);
    expect(reveal.isOpen()).toBe(false);
    expect(overlays.has('journal_reveal')).toBe(false);
    expect(backdrop.getAttribute('aria-hidden')).toBe('true');

    // Wrap center (200, 175) -> journal button center (418, 618)
    expect(wrap.style.getPropertyValue('--tuck-dx')).toBe('218.0px');
    expect(wrap.style.getPropertyValue('--tuck-dy')).toBe('443.0px');

    // Second close before the animation settles is a no-op
    expect(reveal.close()).toBe(false);

    vi.advanceTimersByTime(470);
    expect(reveal.isClosing()).toBe(false);
    expect(onSettled).toHaveBeenCalledTimes(1);

    reveal.dispose();
  });

  it('settles journal reveals immediately under prefers-reduced-motion', () => {
    vi.useFakeTimers();
    const overlays = new OverlayManager();
    const backdrop = makeEl();
    const onSettled = vi.fn();
    const reveal = new JournalRevealController({
      dom: {
        backdrop,
        wrap: makeEl(),
        sheet: makeEl(),
        kicker: makeEl(),
        title: makeEl(),
        preview: makeEl(),
        journalBtn: makeButton(),
      },
      overlays,
      closeDrawers: () => {},
      onSettled,
      prefersReducedMotion: () => true,
    });

    reveal.open({ kind: 'notes', title: 'Field Notes', renderPreview: () => {} });
    expect(backdrop.classList.contains('is-settled')).toBe(true);
    expect(reveal.close()).toBe(true);
    vi.runAllTimers();
    expect(onSettled).toHaveBeenCalledTimes(1);
    expect(reveal.isClosing()).toBe(false);
    reveal.dispose();
  });

  it('never overlaps the bottle letter: queues the reveal while blocked and flushes it afterwards', () => {
    vi.useFakeTimers();
    const overlays = new OverlayManager();
    let blocked = true;
    const reveal = new JournalRevealController({
      dom: {
        backdrop: makeEl(),
        wrap: makeEl(),
        sheet: makeEl(),
        kicker: makeEl(),
        title: makeEl(),
        preview: makeEl(),
        journalBtn: makeButton(),
      },
      overlays,
      closeDrawers: () => {},
      onSettled: () => {},
      isBlocked: () => blocked,
      prefersReducedMotion: () => true,
    });

    reveal.open({ kind: 'arts', title: 'Pond Arts', renderPreview: () => {} });
    expect(reveal.isOpen()).toBe(false);
    expect(overlays.has('journal_reveal')).toBe(false);

    // Flushing while still blocked keeps the payload queued
    reveal.flushPending();
    expect(reveal.isOpen()).toBe(false);

    blocked = false;
    reveal.flushPending();
    expect(reveal.isOpen()).toBe(true);
    expect(overlays.has('journal_reveal')).toBe(true);

    // A second flush without a pending payload is a no-op
    reveal.flushPending();
    expect(reveal.isOpen()).toBe(true);
    reveal.dispose();
  });

  it('keeps bottle_letter, journal, help, wardrobe, clock_popover and weather_popover sequences coherent', () => {
    vi.useFakeTimers();
    const overlays = new OverlayManager();
    const drawers = new DrawerController(overlays, () => true);
    const settings = makeEl();
    const help = makeEl();
    const journal = makeEl();
    const wardrobe = makeEl();
    drawers.register('settings', { element: settings });
    drawers.register('help', { element: help });
    drawers.register('journal', { element: journal });
    drawers.register('wardrobe', { element: wardrobe });

    const clock = makeEl();
    const weather = makeEl();
    const popovers = new PopoverController({
      clock: { element: clock },
      weather: { element: weather },
      overlays,
      onBeforeOpen: () => drawers.closeAll(),
      prefersReducedMotion: () => true,
    });

    const backdrop = makeEl();
    const wrap = makeEl();
    const sheet = makeEl();
    const origin = makeEl();
    const title = makeEl();
    const body = makeEl();
    const journalBtn = makeButton();
    const closeDrawers = vi.fn(() => {
      drawers.closeAll();
      popovers.closeAll();
    });
    const letter = new BottleLetterController({
      dom: { backdrop, wrap, sheet, origin, title, body, journalBtn },
      overlays,
      cb: {},
      closeDrawers,
      onSettled: () => {},
      prefersReducedMotion: () => true,
    });

    drawers.open('journal');
    expect(overlays.current).toBe('journal');
    drawers.open('help');
    expect(overlays.current).toBe('help');
    expect(overlays.has('journal')).toBe(false);
    drawers.open('wardrobe');
    expect(overlays.current).toBe('wardrobe');
    expect(overlays.has('help')).toBe(false);

    // Bottle letter coexists with an open drawer and closes drawers first
    drawers.open('help');
    letter.open('bottle_01_flute', 'whispering_reeds', 'dawn');
    expect(closeDrawers).toHaveBeenCalledTimes(1);
    expect(overlays.has('help')).toBe(false);
    expect(overlays.has('bottle_letter')).toBe(true);
    expect(overlays.current).toBe('bottle_letter');

    // Opening a dial popover closes drawers/popovers but keeps the letter readable
    expect(popovers.toggle('clock', true)).toBe('clock');
    expect(overlays.has('bottle_letter')).toBe(true);
    expect(overlays.has('clock_popover')).toBe(true);
    expect(overlays.current).toBe('clock_popover');

    expect(popovers.toggle('weather', false)).toBe('weather');
    expect(overlays.has('clock_popover')).toBe(false);
    expect(overlays.has('weather_popover')).toBe(true);
    expect(overlays.current).toBe('weather_popover');

    // Journal can be opened while the letter is open (overlays coexist)
    drawers.open('journal');
    expect(overlays.has('journal')).toBe(true);
    expect(overlays.has('weather_popover')).toBe(true);

    // Closing the letter leaves remaining overlays coherent
    expect(letter.close()).toBe(true);
    expect(overlays.has('bottle_letter')).toBe(false);
    expect(overlays.has('journal')).toBe(true);
    expect(overlays.has('weather_popover')).toBe(true);

    drawers.closeAll();
    popovers.closeAll();
    expect(overlays.current).toBe('none');
    letter.dispose();
    popovers.dispose();
    drawers.dispose();
  });

  it('dirty-checks VignetteController CSS custom property writes', () => {
    const spy = vi.spyOn(document.documentElement.style, 'setProperty');
    const vignette = new VignetteController();
    vignette.update([12, 24, 36], 0.4);
    expect(spy).toHaveBeenCalledTimes(2);
    expect(document.documentElement.style.getPropertyValue('--vignette-rgb')).toBe('12, 24, 36');
    expect(document.documentElement.style.getPropertyValue('--vignette-alpha')).toBe('0.400');

    // Same values -> no redundant DOM writes
    vignette.update([12, 24, 36], 0.4);
    expect(spy).toHaveBeenCalledTimes(2);

    vignette.dispose();
    vignette.update([12, 24, 36], 0.4);
    expect(spy).toHaveBeenCalledTimes(4);
    spy.mockRestore();
  });

  it('preserves dir="auto" on bottle letter copy in Persian RTL sessions', () => {
    document.documentElement.dir = 'rtl';
    document.documentElement.lang = 'fa';

    // Dynamic letter copy receives dir="auto" so quoted English/Persian text flows correctly
    const body = makeEl();
    body.setAttribute('dir', 'auto');
    expect(body.getAttribute('dir')).toBe('auto');

    const overlays = new OverlayManager();
    const backdrop = makeEl();
    const letter = new BottleLetterController({
      dom: {
        backdrop,
        wrap: makeEl(),
        sheet: makeEl(),
        origin: makeEl(),
        title: makeEl(),
        body,
        journalBtn: makeButton(),
      },
      overlays,
      cb: {},
      closeDrawers: () => {},
      onSettled: () => {},
      prefersReducedMotion: () => true,
    });
    letter.open('bottle_01_flute', 'whispering_reeds', 'jade');
    expect(body.getAttribute('dir')).toBe('auto');
    expect(overlays.has('bottle_letter')).toBe(true);
    letter.close();
    letter.dispose();

    document.documentElement.lang = 'en';
  });
});
