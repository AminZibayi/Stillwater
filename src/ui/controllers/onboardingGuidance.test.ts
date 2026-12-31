// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultSave } from '@/platform/persistence';
import { HudController } from '@/ui/hudController';
import type { HudCallbacks } from '@/ui/hudTypes';
import indexHtml from '../../../index.html?raw';
import { TelemetryController } from './telemetryController';

function makeCallbacks(overrides: Partial<HudCallbacks> = {}): HudCallbacks {
  return {
    onToggleAutoDrift: () => true,
    onToggleAudio: async () => true,
    onChangeTime: () => {},
    onToggleDayCycle: () => {},
    onChangeWeather: () => {},
    onChangeVolume: () => {},
    onRingChime: () => {},
    onReleaseWishLantern: () => {},
    ...overrides,
  };
}

function mountIndexBody(): void {
  const bodyMatch = indexHtml.match(/<body[^>]*>([\s\S]*)<\/body>/i);
  const html = bodyMatch?.[1] ?? '';
  document.body.innerHTML = html.replace(/<script[\s\S]*?<\/script>/gi, '');
}

function bootHud(
  callbacks: HudCallbacks = makeCallbacks(),
  mutateSave?: (save: ReturnType<typeof createDefaultSave>) => void,
): { hud: HudController; save: ReturnType<typeof createDefaultSave> } {
  const save = createDefaultSave();
  mutateSave?.(save);
  const hud = new HudController(callbacks);
  hud.syncUnlockedTools(save.tools, save.carriedWishLanterns);
  hud.syncSaveView(save);
  return { hud, save };
}

function calloutFor(button: HTMLElement): HTMLElement | null {
  return button.querySelector<HTMLElement>('.tool-callout');
}

describe('TelemetryController compass clue star birth pulse', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '';
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('toggles is-born for 650ms without touching the inline rim transform', () => {
    const compassNeedle = document.createElement('div');
    const compassClueStar = document.createElement('div');
    const coordsText = document.createElement('span');
    const speedText = document.createElement('span');
    const telemetry = new TelemetryController({
      compassNeedle,
      compassClueStar,
      coordsText,
      speedText,
    });
    telemetry.setCompassTarget(Math.PI / 2, 0.6);
    const inlineTransform = compassClueStar.style.transform;
    expect(inlineTransform).not.toBe('');

    telemetry.triggerClueStarBirthPulse();
    expect(compassClueStar.classList.contains('is-born')).toBe(true);
    expect(compassClueStar.style.transform).toBe(inlineTransform);

    vi.advanceTimersByTime(649);
    expect(compassClueStar.classList.contains('is-born')).toBe(true);
    vi.advanceTimersByTime(1);
    expect(compassClueStar.classList.contains('is-born')).toBe(false);
    expect(compassClueStar.style.transform).toBe(inlineTransform);
  });

  it('restarts the pulse on back-to-back arrivals and cleans up in dispose()', () => {
    const compassClueStar = document.createElement('div');
    const telemetry = new TelemetryController({
      compassNeedle: document.createElement('div'),
      compassClueStar,
      coordsText: document.createElement('span'),
      speedText: document.createElement('span'),
    });
    telemetry.triggerClueStarBirthPulse();
    vi.advanceTimersByTime(400);
    telemetry.triggerClueStarBirthPulse();
    vi.advanceTimersByTime(400);
    expect(compassClueStar.classList.contains('is-born')).toBe(true);
    telemetry.dispose();
    expect(compassClueStar.classList.contains('is-born')).toBe(false);
    vi.advanceTimersByTime(2000);
    expect(compassClueStar.classList.contains('is-born')).toBe(false);
  });

  it('skips the birth bloom under prefers-reduced-motion', () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi
      .fn()
      .mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
    try {
      const compassClueStar = document.createElement('div');
      const telemetry = new TelemetryController({
        compassNeedle: document.createElement('div'),
        compassClueStar,
        coordsText: document.createElement('span'),
        speedText: document.createElement('span'),
      });
      telemetry.triggerClueStarBirthPulse();
      expect(compassClueStar.classList.contains('is-born')).toBe(false);
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});

describe('HudController onboarding tool arrivals and Compass Clue Star birth', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mountIndexBody();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.innerHTML = '';
  });

  it('stays minimal on a fresh run and lists only unlocked rows in the Help guide', () => {
    const { hud } = bootHud();
    expect(document.getElementById('autoDriftBtn')?.classList.contains('hidden')).toBe(true);
    expect(document.getElementById('btnChime')?.classList.contains('hidden')).toBe(true);
    expect(document.getElementById('btnWishLantern')?.classList.contains('hidden')).toBe(true);
    expect(document.getElementById('journalBtn')?.classList.contains('hidden')).toBe(true);
    expect(document.getElementById('compassWrap')?.classList.contains('hidden')).toBe(true);
    expect(document.querySelectorAll('.tool-callout')).toHaveLength(0);
    expect(document.querySelectorAll('.tool-untried')).toHaveLength(0);
    expect(document.querySelectorAll('.tool-just-unlocked')).toHaveLength(0);
    expect(document.querySelectorAll('#guideList li')).toHaveLength(7);
    hud.dispose();
  });

  it('never replays arrival cues for tools already unlocked when booting an existing save', () => {
    const { hud } = bootHud(makeCallbacks(), (save) => {
      save.tools.waterBell = true;
      save.tools.wishLanterns = true;
      save.tools.journalCompass = true;
      save.tools.compass = true;
      save.tools.portableClock = true;
      save.tools.portableWeatherGlass = true;
      save.carriedWishLanterns = 2;
    });
    expect(document.getElementById('btnChime')?.classList.contains('hidden')).toBe(false);
    expect(document.getElementById('journalBtn')?.classList.contains('hidden')).toBe(false);
    expect(document.querySelectorAll('.tool-callout')).toHaveLength(0);
    expect(document.querySelectorAll('.tool-untried')).toHaveLength(0);
    expect(document.querySelectorAll('.tool-just-unlocked')).toHaveLength(0);
    expect(document.querySelectorAll('#guideList li')).toHaveLength(11);
    expect(hud.isOverlayOpen()).toBe(false);
    hud.dispose();
  });

  it('announces post-boot unlocks with keycap/icon callouts, entrance cue, halo, and timed cleanup', () => {
    const { hud, save } = bootHud();
    save.tools.waterBell = true;
    hud.syncUnlockedTools(save.tools, save.carriedWishLanterns);

    const chimeBtn = document.getElementById('btnChime') as HTMLButtonElement;
    expect(chimeBtn.classList.contains('hidden')).toBe(false);
    expect(chimeBtn.classList.contains('tool-untried')).toBe(true);
    expect(chimeBtn.classList.contains('tool-just-unlocked')).toBe(true);
    expect(document.querySelectorAll('#guideList li')).toHaveLength(8);

    const callout = calloutFor(chimeBtn);
    expect(callout).not.toBeNull();
    expect(callout?.dataset.toolCallout).toBe('waterBell');
    expect(callout?.getAttribute('aria-hidden')).toBe('true');
    expect(callout?.classList.contains('tool-callout--below')).toBe(false);
    expect(callout?.querySelector('.tool-callout-key')?.textContent).toBe('Space');
    const glyph = callout?.querySelector<HTMLElement>('.tool-callout-glyph');
    expect(glyph?.dataset.glyph).toBe('ring');
    expect(glyph?.querySelector('svg')).not.toBeNull();

    vi.advanceTimersByTime(899);
    expect(chimeBtn.classList.contains('tool-just-unlocked')).toBe(true);
    vi.advanceTimersByTime(1);
    expect(chimeBtn.classList.contains('tool-just-unlocked')).toBe(false);
    expect(chimeBtn.classList.contains('tool-untried')).toBe(true);
    expect(calloutFor(chimeBtn)).not.toBeNull();

    // Callout stays readable well past the old 3.4s window, then fades smoothly at 12s even if untried.
    vi.advanceTimersByTime(10000);
    expect(calloutFor(chimeBtn)).not.toBeNull();
    expect(calloutFor(chimeBtn)?.classList.contains('is-fading')).toBe(false);
    expect(chimeBtn.classList.contains('tool-untried')).toBe(true);

    vi.advanceTimersByTime(1200);
    expect(calloutFor(chimeBtn)?.classList.contains('is-fading')).toBe(true);
    vi.advanceTimersByTime(600);
    expect(calloutFor(chimeBtn)).toBeNull();
    // Ambient untried glow remains until first real use.
    expect(chimeBtn.classList.contains('tool-untried')).toBe(true);

    hud.markToolTried('waterBell');
    expect(calloutFor(chimeBtn)).toBeNull();
    expect(chimeBtn.classList.contains('tool-untried')).toBe(false);
    hud.markToolTried('waterBell');
    expect(chimeBtn.classList.contains('tool-untried')).toBe(false);
    hud.dispose();
  });

  it('keeps auto-drift hidden until unlocked and clears its persistent callout on click', () => {
    const onToggleAutoDrift = vi.fn(() => true);
    const { hud, save } = bootHud(makeCallbacks({ onToggleAutoDrift }));
    const autoDriftBtn = document.getElementById('autoDriftBtn') as HTMLButtonElement;
    expect(autoDriftBtn.classList.contains('hidden')).toBe(true);

    save.tools.autoDrift = true;
    hud.syncUnlockedTools(save.tools, save.carriedWishLanterns);
    expect(autoDriftBtn.classList.contains('hidden')).toBe(false);
    expect(autoDriftBtn.classList.contains('tool-untried')).toBe(true);
    expect(autoDriftBtn.classList.contains('tool-just-unlocked')).toBe(true);

    const callout = calloutFor(autoDriftBtn);
    expect(callout).not.toBeNull();
    expect(callout?.dataset.toolCallout).toBe('autoDrift');
    expect(callout?.classList.contains('tool-callout--below')).toBe(true);
    expect(callout?.querySelector('.tool-callout-key')?.textContent).toBe('G');
    expect(callout?.querySelector<HTMLElement>('.tool-callout-glyph')?.dataset.glyph).toBe('tap');

    vi.advanceTimersByTime(10000);
    expect(calloutFor(autoDriftBtn)).not.toBeNull();

    autoDriftBtn.click();
    expect(onToggleAutoDrift).toHaveBeenCalledTimes(1);
    expect(autoDriftBtn.classList.contains('tool-untried')).toBe(false);
    expect(calloutFor(autoDriftBtn)).toBeNull();
    hud.dispose();
  });

  it('removes the untried halo and any active callout immediately when a tool is first tried', () => {
    const { hud, save } = bootHud();
    save.tools.wishLanterns = true;
    hud.syncUnlockedTools(save.tools, save.carriedWishLanterns);
    const lanternBtn = document.getElementById('btnWishLantern') as HTMLButtonElement;
    const callout = calloutFor(lanternBtn);
    expect(callout?.querySelector('.tool-callout-key')?.textContent).toBe('L');
    expect(callout?.querySelector<HTMLElement>('.tool-callout-glyph')?.dataset.glyph).toBe(
      'lantern',
    );

    hud.markToolTried('wishLanterns');
    expect(lanternBtn.classList.contains('tool-untried')).toBe(false);
    expect(calloutFor(lanternBtn)).toBeNull();
    vi.advanceTimersByTime(4000);
    expect(calloutFor(lanternBtn)).toBeNull();
    hud.dispose();
  });

  it('maps Journal, Compass, Clock and Weather Glass unlocks to their callout contracts', () => {
    const { hud, save } = bootHud();
    save.tools.journalCompass = true;
    save.tools.compass = true;
    save.tools.portableClock = true;
    save.tools.portableWeatherGlass = true;
    hud.syncUnlockedTools(save.tools, save.carriedWishLanterns);

    const journalCallout = calloutFor(document.getElementById('journalBtn') as HTMLElement);
    expect(journalCallout?.classList.contains('tool-callout--below')).toBe(true);
    expect(journalCallout?.querySelector('.tool-callout-key')?.textContent).toBe('J');
    expect(journalCallout?.querySelector<HTMLElement>('.tool-callout-glyph')?.dataset.glyph).toBe(
      'book',
    );

    for (const [buttonId, toolKey] of [
      ['compassBtn', 'compass'],
      ['inkClockBtn', 'portableClock'],
      ['weatherGlassBtn', 'portableWeatherGlass'],
    ] as const) {
      const button = document.getElementById(buttonId) as HTMLButtonElement;
      const callout = calloutFor(button);
      expect(callout, `${buttonId} callout`).not.toBeNull();
      expect(callout?.dataset.toolCallout).toBe(toolKey);
      expect(callout?.classList.contains('tool-callout--no-key')).toBe(true);
      expect(callout?.querySelector('.tool-callout-key')).toBeNull();
      expect(callout?.querySelector<HTMLElement>('.tool-callout-glyph')?.dataset.glyph).toBe('tap');
      expect(button.classList.contains('tool-untried')).toBe(true);
    }
    hud.dispose();
  });

  it('drops halos, callouts and timers when a tool relocks or the HUD is disposed', () => {
    const { hud, save } = bootHud();
    save.tools.waterBell = true;
    hud.syncUnlockedTools(save.tools, save.carriedWishLanterns);
    const chimeBtn = document.getElementById('btnChime') as HTMLButtonElement;
    expect(chimeBtn.classList.contains('tool-untried')).toBe(true);

    save.tools.waterBell = false;
    hud.syncUnlockedTools(save.tools, save.carriedWishLanterns);
    expect(chimeBtn.classList.contains('hidden')).toBe(true);
    expect(chimeBtn.classList.contains('tool-untried')).toBe(false);
    expect(chimeBtn.classList.contains('tool-just-unlocked')).toBe(false);
    expect(calloutFor(chimeBtn)).toBeNull();

    save.tools.waterBell = true;
    hud.syncUnlockedTools(save.tools, save.carriedWishLanterns);
    expect(chimeBtn.classList.contains('tool-untried')).toBe(true);
    expect(calloutFor(chimeBtn)).not.toBeNull();
    hud.dispose();
    expect(chimeBtn.classList.contains('tool-untried')).toBe(false);
    expect(chimeBtn.classList.contains('tool-just-unlocked')).toBe(false);
    expect(calloutFor(chimeBtn)).toBeNull();
    expect(() => vi.advanceTimersByTime(4000)).not.toThrow();
  });

  it('launches the Compass Clue Star birth arc only for a new tracked bottle with the Compass', () => {
    const arc = vi.fn();
    const { hud, save } = bootHud(
      makeCallbacks({
        onCompassClueStarBirth: (from, to, onArrived) => {
          arc(from, to, onArrived);
        },
      }),
    );
    hud.syncUnlockedTools(save.tools, save.carriedWishLanterns);
    expect(arc).not.toHaveBeenCalled();

    // Unlocking the Compass alone does not birth the star: it needs a tracked bottle.
    save.tools.compass = true;
    hud.syncUnlockedTools(save.tools, save.carriedWishLanterns);
    hud.triggerCompassClueStarBirthIfDue();
    expect(arc).not.toHaveBeenCalled();

    save.activeBottleId = 'bottle_01_flute';
    hud.syncSaveView(save);
    hud.triggerCompassClueStarBirthIfDue();
    expect(arc).toHaveBeenCalledTimes(1);
    const star = document.getElementById('compassClueStar') as HTMLElement;
    expect(star.classList.contains('is-born')).toBe(false);

    const onArrived = arc.mock.calls[0]?.[2] as () => void;
    onArrived();
    onArrived();
    expect(star.classList.contains('is-born')).toBe(true);
    vi.advanceTimersByTime(650);
    expect(star.classList.contains('is-born')).toBe(false);

    // Re-running for the same tracked bottle (repeat sync / settling) does not re-fire.
    hud.syncSaveView(save);
    hud.triggerCompassClueStarBirthIfDue();
    expect(arc).toHaveBeenCalledTimes(1);

    // Tracking a different bottle celebrates its own birth.
    save.activeBottleId = 'bottle_06_downstream';
    hud.syncSaveView(save);
    hud.triggerCompassClueStarBirthIfDue();
    expect(arc).toHaveBeenCalledTimes(2);

    // Clearing the tracked bottle resets the baseline so re-selecting it fires again.
    save.activeBottleId = null;
    hud.syncSaveView(save);
    hud.triggerCompassClueStarBirthIfDue();
    save.activeBottleId = 'bottle_01_flute';
    hud.syncSaveView(save);
    hud.triggerCompassClueStarBirthIfDue();
    expect(arc).toHaveBeenCalledTimes(3);
    hud.dispose();
  });

  it('seeds the celebrated bottle baseline on boot so saved bottles never replay the birth arc', () => {
    const arc = vi.fn();
    const { hud } = bootHud(
      makeCallbacks({ onCompassClueStarBirth: (_from, _to, _onArrived) => arc() }),
      (save) => {
        save.tools.compass = true;
        save.tools.journalCompass = true;
        save.activeBottleId = 'bottle_01_flute';
      },
    );
    hud.triggerCompassClueStarBirthIfDue();
    expect(arc).not.toHaveBeenCalled();
    hud.dispose();
  });

  it('pulses the Clue Star immediately when no mote-arc renderer callback is wired', () => {
    const { hud, save } = bootHud();
    save.tools.compass = true;
    hud.syncUnlockedTools(save.tools, save.carriedWishLanterns);
    save.activeBottleId = 'bottle_01_flute';
    hud.syncSaveView(save);
    hud.triggerCompassClueStarBirthIfDue();
    const star = document.getElementById('compassClueStar') as HTMLElement;
    expect(star.classList.contains('is-born')).toBe(true);
    vi.advanceTimersByTime(650);
    expect(star.classList.contains('is-born')).toBe(false);
    hud.dispose();
  });

  it('marks tools tried from real HUD invocations (compass, journal, local clock/weather)', () => {
    const { hud, save } = bootHud();
    save.tools.compass = true;
    save.tools.journalCompass = true;
    save.tools.portableClock = true;
    save.tools.portableWeatherGlass = true;
    hud.syncUnlockedTools(save.tools, save.carriedWishLanterns);
    const compassBtn = document.getElementById('compassBtn') as HTMLButtonElement;
    const journalBtn = document.getElementById('journalBtn') as HTMLButtonElement;
    const clockBtn = document.getElementById('inkClockBtn') as HTMLButtonElement;
    const weatherBtn = document.getElementById('weatherGlassBtn') as HTMLButtonElement;
    expect(compassBtn.classList.contains('tool-untried')).toBe(true);
    expect(journalBtn.classList.contains('tool-untried')).toBe(true);

    compassBtn.click();
    expect(compassBtn.classList.contains('tool-untried')).toBe(false);
    journalBtn.click();
    expect(journalBtn.classList.contains('tool-untried')).toBe(false);
    // Clicking the HUD medallion buttons (not the world-instrument path) must clear the halo
    // via the popover onOpen hook.
    clockBtn.click();
    expect(clockBtn.classList.contains('tool-untried')).toBe(false);
    weatherBtn.click();
    expect(weatherBtn.classList.contains('tool-untried')).toBe(false);
    hud.dispose();
  });

  it('defers [J] and compass arrival callouts behind an open bottle letter until it settles', () => {
    const { hud, save } = bootHud();
    const journalBtn = document.getElementById('journalBtn') as HTMLButtonElement;
    const compassBtn = document.getElementById('compassBtn') as HTMLButtonElement;

    hud.openBottleLetterModal('bottle_01_flute', 'whispering_reeds', 'dusk');
    save.tools.journalCompass = true;
    save.tools.compass = true;
    hud.syncUnlockedTools(save.tools, save.carriedWishLanterns);

    // While the letter owns the screen, buttons keep the untried marker but callouts do not spawn or expire.
    expect(journalBtn.classList.contains('tool-untried')).toBe(true);
    expect(compassBtn.classList.contains('tool-untried')).toBe(true);
    expect(calloutFor(journalBtn)).toBeNull();
    expect(calloutFor(compassBtn)).toBeNull();

    // Waiting longer than the 3.4s callout TTL while the letter stays open must not consume them.
    vi.advanceTimersByTime(5000);
    expect(calloutFor(journalBtn)).toBeNull();
    expect(calloutFor(compassBtn)).toBeNull();

    // Closing starts the 460ms tuck animation — callouts remain deferred until settle.
    expect(hud.closeBottleLetter()).toBe(true);
    vi.advanceTimersByTime(459);
    expect(calloutFor(journalBtn)).toBeNull();
    expect(calloutFor(compassBtn)).toBeNull();

    // On settle, both callouts bloom and persist until each tool is tried.
    vi.advanceTimersByTime(1);
    expect(calloutFor(journalBtn)?.querySelector('.tool-callout-key')?.textContent).toBe('J');
    expect(
      calloutFor(compassBtn)?.querySelector<HTMLElement>('.tool-callout-glyph')?.dataset.glyph,
    ).toBe('tap');
    expect(journalBtn.classList.contains('tool-just-unlocked')).toBe(true);
    expect(compassBtn.classList.contains('tool-just-unlocked')).toBe(true);

    vi.advanceTimersByTime(10000);
    expect(calloutFor(journalBtn)).not.toBeNull();
    expect(calloutFor(compassBtn)).not.toBeNull();

    hud.markToolTried('journalCompass');
    hud.markToolTried('compass');
    expect(calloutFor(journalBtn)).toBeNull();
    expect(calloutFor(compassBtn)).toBeNull();
    hud.dispose();
  });

  it('keeps tool callouts deferred across bottle letter -> queued journal reveal until the reveal settles', () => {
    const { hud, save } = bootHud();
    const journalBtn = document.getElementById('journalBtn') as HTMLButtonElement;

    hud.openBottleLetterModal('bottle_01_flute', 'whispering_reeds', 'dusk');
    save.tools.journalCompass = true;
    hud.syncUnlockedTools(save.tools, save.carriedWishLanterns);
    hud.openJournalReveal('notes', save);
    expect(hud.isJournalRevealOpen()).toBe(false);

    // Letter settles and immediately unfolds the queued journal reveal.
    expect(hud.closeBottleLetter()).toBe(true);
    vi.advanceTimersByTime(460);
    expect(hud.isJournalRevealOpen()).toBe(true);
    expect(calloutFor(journalBtn)).toBeNull();

    // Closing the reveal triggers the deferred [J] callout only after it settles.
    expect(hud.closeJournalReveal()).toBe(true);
    vi.advanceTimersByTime(459);
    expect(calloutFor(journalBtn)).toBeNull();
    vi.advanceTimersByTime(1);
    expect(calloutFor(journalBtn)?.querySelector('.tool-callout-key')?.textContent).toBe('J');
    hud.dispose();
  });

  it('drops deferred callouts if the tool is already tried or relocked before the modal closes', () => {
    const { hud, save } = bootHud();
    const journalBtn = document.getElementById('journalBtn') as HTMLButtonElement;
    const compassBtn = document.getElementById('compassBtn') as HTMLButtonElement;

    hud.openBottleLetterModal('bottle_01_flute', 'whispering_reeds', 'dusk');
    save.tools.journalCompass = true;
    save.tools.compass = true;
    hud.syncUnlockedTools(save.tools, save.carriedWishLanterns);

    hud.markToolTried('journalCompass');
    save.tools.compass = false;
    hud.syncUnlockedTools(save.tools, save.carriedWishLanterns);

    expect(hud.closeBottleLetter()).toBe(true);
    vi.advanceTimersByTime(460);
    expect(calloutFor(journalBtn)).toBeNull();
    expect(calloutFor(compassBtn)).toBeNull();
    hud.dispose();
  });

  it('cancels delayed whispers when the HUD is disposed before delayMs elapses', () => {
    const { hud } = bootHud();
    const whisper = document.getElementById('gentleWhisper') as HTMLElement;
    hud.showToolUnlockWhisper('Water Bell awakened', 1500);
    expect(whisper.classList.contains('visible')).toBe(false);

    hud.dispose();
    vi.advanceTimersByTime(2000);
    expect(whisper.classList.contains('visible')).toBe(false);
    expect(whisper.textContent).toBe('');
  });
});
