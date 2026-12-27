import { WISH_LANTERN_UNLOCK_LIT_THRESHOLD } from '@/content/quests';
import { getBottleCopy, m } from '@/platform/i18n';
import { createDefaultSave } from '@/platform/persistence';
import { HudController } from '@/ui/hudController';
import type { HudCallbacks } from '@/ui/hudTypes';
// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import indexHtml from '../../../index.html?raw';

function makeCallbacks(): HudCallbacks {
  return {
    onToggleAutoDrift: () => true,
    onToggleAudio: async () => true,
    onChangeTime: () => {},
    onToggleDayCycle: () => {},
    onChangeWeather: () => {},
    onChangeVolume: () => {},
    onRingChime: () => {},
    onReleaseWishLantern: () => {},
  };
}

function mountIndexBody(): void {
  const bodyMatch = indexHtml.match(/<body[^>]*>([\s\S]*)<\/body>/i);
  const html = bodyMatch?.[1] ?? '';
  document.body.innerHTML = html.replace(/<script[\s\S]*?<\/script>/gi, '');
}

function getTracker() {
  const root = document.getElementById('questTracker') as HTMLElement;
  const glyph = document.getElementById('questTrackerGlyph') as HTMLElement;
  const text = document.getElementById('questTrackerText') as HTMLElement;
  const meta = document.getElementById('questTrackerMeta') as HTMLElement;
  return { root, glyph, text, meta };
}

describe('QuestTrackerController integration via HudController', () => {
  beforeEach(() => {
    mountIndexBody();
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('shows calm single-line onboarding objectives with progress and input-aware copy', () => {
    const save = createDefaultSave();
    const hud = new HudController(makeCallbacks());
    hud.syncSaveView(save);

    const { root, text, meta } = getTracker();
    // Stage 0: fresh run starts on manual rowing with inline keycap chips
    expect(root.hidden).toBe(false);
    expect(root.classList.contains('is-empty')).toBe(false);
    expect(root.dataset.questId).toBe('onboard_row');
    expect(root.dataset.questKind).toBe('onboarding');
    const rowKeys = Array.from(text.querySelectorAll('kbd.quest-keycap')).map(
      (el) => el.textContent,
    );
    expect(rowKeys).toEqual(['W', 'A', 'S', 'D']);
    expect(meta.textContent).toBe('');

    // First-hint stays visible until tutorialRowed is true
    const firstHint = document.getElementById('firstHint') as HTMLElement;
    hud.dismissFirstHint();
    expect(firstHint.classList.contains('hidden')).toBe(false);

    // Completing manual rowing advances to Stage 1 and allows firstHint dismissal
    hud.setTutorialRowed(true);
    expect(root.dataset.questId).toBe('onboard_first_shrine');
    expect(text.textContent).toBe(m.quest_onboard_first_shrine());
    expect(meta.textContent).toBe('');

    // Stage 2: Water Bell unlocked renders [Space] keycap chip
    save.tools.waterBell = true;
    hud.syncSaveView(save);
    expect(root.dataset.questId).toBe('onboard_ring_bell');
    const bellKeys = Array.from(text.querySelectorAll('kbd.quest-keycap')).map(
      (el) => el.textContent,
    );
    expect(bellKeys).toEqual(['Space']);
    expect(text.querySelector('kbd.quest-keycap')?.getAttribute('dir')).toBe('ltr');

    save.litSanctuaries.push('lan:0,0');
    hud.syncSaveView(save);
    expect(root.dataset.questId).toBe('onboard_light_cove');
    expect(meta.textContent).toBe(
      m.quest_progress_shrines({
        progress: '1',
        total: String(WISH_LANTERN_UNLOCK_LIT_THRESHOLD),
      }),
    );

    for (let i = 1; i < WISH_LANTERN_UNLOCK_LIT_THRESHOLD; i++) {
      save.litSanctuaries.push(`lan:${i},0`);
    }
    hud.syncSaveView(save);
    expect(root.dataset.questId).toBe('onboard_return_boathouse');
    expect(text.textContent).toBe(m.quest_onboard_return_boathouse());
    expect(meta.textContent).toBe('');

    hud.dispose();
  });

  it('collapses completely empty when idle after onboarding and fills during encounters', () => {
    const save = createDefaultSave();
    save.onboardingReleased = true;
    save.awakenedWaters.push('lantern_cove');
    const hud = new HudController(makeCallbacks());
    hud.syncSaveView(save);
    hud.updateTelemetry(0, 0, 0, 0);

    const { root, glyph, text, meta } = getTracker();
    expect(root.hidden).toBe(true);
    expect(root.classList.contains('is-empty')).toBe(true);
    expect(root.getAttribute('aria-hidden')).toBe('true');
    expect(glyph.textContent).toBe('');
    expect(text.textContent).toBe('');
    expect(meta.textContent).toBe('');

    // Tracking a bottle brings the tracker back with the compass star glyph
    save.activeBottleId = 'bottle_01_flute';
    hud.syncSaveView(save);
    expect(root.hidden).toBe(false);
    expect(root.classList.contains('is-empty')).toBe(false);
    expect(root.dataset.questId).toBe('encounter_track_bottle');
    expect(root.dataset.questKind).toBe('encounter');
    expect(glyph.textContent).toBe('✦');
    expect(text.textContent).toBe(getBottleCopy('bottle_01_flute').title);

    // Clearing the active bottle collapses it again
    save.activeBottleId = null;
    hud.syncSaveView(save);
    expect(root.hidden).toBe(true);
    expect(root.classList.contains('is-empty')).toBe(true);

    hud.dispose();
  });

  it('hides sundial duplication while a world instrument whisper is active', () => {
    const save = createDefaultSave();
    save.tools.waterBell = true;
    save.tools.wishLanterns = true;
    save.litSanctuaries.push('lan:0,0', 'lan:1,0', 'lan:2,0');
    save.awakenedWaters.push('lantern_cove');
    save.bottlesFound.push('bottle_01_flute');
    save.activeBottleId = null;

    const hud = new HudController(makeCallbacks());
    hud.syncSaveView(save);
    const { root } = getTracker();
    expect(root.hidden).toBe(false);
    expect(root.dataset.questId).toBe('onboard_visit_sundial');

    hud.setWorldInstrumentStatus({ kind: 'sundial', biomeId: 'lantern_cove' });
    expect(root.hidden).toBe(true);
    expect(root.classList.contains('is-empty')).toBe(true);

    hud.setWorldInstrumentStatus(null);
    expect(root.hidden).toBe(false);
    expect(root.dataset.questId).toBe('onboard_visit_sundial');

    hud.dispose();
  });

  it('uses dir="auto" and stays quiet with no duplicate prompt when near a weather-vane', () => {
    const save = createDefaultSave();
    save.onboardingReleased = true;
    const hud = new HudController(makeCallbacks());
    hud.syncSaveView(save);

    const { root, text, meta } = getTracker();
    expect(text.getAttribute('dir')).toBe('auto');
    expect(meta.getAttribute('dir')).toBe('auto');

    hud.setWorldInstrumentStatus({ kind: 'weather_vane', biomeId: 'whispering_reeds' });
    expect(root.hidden).toBe(true);
    hud.dispose();
  });
});
