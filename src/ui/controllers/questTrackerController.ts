import { type BiomeId, getBiomeAtWorld, type ShrineActType } from '@/content/biomes';
import { type AmbientQuestState, resolveAmbientQuest } from '@/content/quests';
import { CHUNK_SIZE } from '@/core/iso';
import { formatNumber, getBiomeName, getBottleCopy, m } from '@/platform/i18n';
import type { HudRuntime } from './hudRuntime';
import type { UiController } from './types';

function formatShrineActHint(act: ShrineActType): string {
  switch (act) {
    case 'acoustic':
      return m.quest_act_acoustic();
    case 'offering':
      return m.quest_act_offering();
    case 'stillness':
      return m.quest_act_stillness();
  }
}

function formatProgress(progress?: number, total?: number): string {
  if (progress === undefined || total === undefined) return '';
  return m.quest_progress_shrines({
    progress: formatNumber(progress),
    total: formatNumber(total),
  });
}

function questGlyphFor(quest: AmbientQuestState): string {
  if (
    quest.id === 'onboard_follow_bottle' ||
    quest.id === 'encounter_track_bottle' ||
    quest.id === 'onboard_find_first_bottle'
  ) {
    return '✦';
  }
  return '◇';
}

const KEYCAP_TOKEN_RE = /\[([^\]]+)\]/g;

function renderTextWithKeycaps(container: HTMLElement, text: string): void {
  if (!text.includes('[')) {
    container.textContent = text;
    return;
  }
  container.replaceChildren();
  let lastIndex = 0;
  KEYCAP_TOKEN_RE.lastIndex = 0;
  for (let match = KEYCAP_TOKEN_RE.exec(text); match !== null; match = KEYCAP_TOKEN_RE.exec(text)) {
    if (match.index > lastIndex) {
      container.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
    }
    const kbd = document.createElement('kbd');
    kbd.className = 'quest-keycap';
    kbd.setAttribute('dir', 'ltr');
    kbd.textContent = match[1];
    container.appendChild(kbd);
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) {
    container.appendChild(document.createTextNode(text.slice(lastIndex)));
  }
}

function formatQuestCopy(
  quest: AmbientQuestState,
  isTouch: boolean,
): { glyph: string; text: string; meta: string } {
  const glyph = questGlyphFor(quest);
  switch (quest.id) {
    case 'onboard_row':
      return {
        glyph,
        text: isTouch ? m.quest_onboard_row_touch() : m.quest_onboard_row_desktop(),
        meta: '',
      };
    case 'onboard_first_shrine':
      return {
        glyph,
        text: m.quest_onboard_first_shrine(),
        meta: '',
      };
    case 'onboard_ring_bell':
      return {
        glyph,
        text: isTouch ? m.quest_onboard_ring_bell_touch() : m.quest_onboard_ring_bell_desktop(),
        meta: '',
      };
    case 'onboard_light_cove':
      return {
        glyph,
        text: m.quest_onboard_light_cove({
          biomeName: getBiomeName(quest.biomeId ?? 'lantern_cove'),
        }),
        meta: formatProgress(quest.progress, quest.total),
      };
    case 'onboard_return_boathouse':
      return {
        glyph,
        text: m.quest_onboard_return_boathouse(),
        meta: '',
      };
    case 'onboard_awaken_cove':
      return {
        glyph,
        text: m.quest_onboard_awaken_cove({
          biomeName: getBiomeName(quest.biomeId ?? 'lantern_cove'),
        }),
        meta: formatProgress(quest.progress, quest.total),
      };
    case 'onboard_find_first_bottle':
      return {
        glyph,
        text: m.quest_onboard_find_first_bottle({
          biomeName: getBiomeName(quest.biomeId ?? 'whispering_reeds'),
        }),
        meta: '',
      };
    case 'onboard_follow_bottle':
      if (quest.progress === 3 && quest.shrineAct === 'acoustic') {
        return {
          glyph,
          text: isTouch ? m.quest_onboard_ring_bell_touch() : m.quest_onboard_ring_bell_desktop(),
          meta: `${formatNumber(3)}/${formatNumber(3)}`,
        };
      }
      return {
        glyph,
        text: m.quest_onboard_follow_bottle({
          bottleTitle: quest.bottleId ? getBottleCopy(quest.bottleId).title : '',
        }),
        meta:
          quest.progress !== undefined && quest.total !== undefined
            ? `${formatNumber(quest.progress)}/${formatNumber(quest.total)}`
            : '',
      };
    case 'onboard_visit_sundial':
      return {
        glyph,
        text: m.quest_onboard_visit_sundial(),
        meta: '',
      };
    case 'encounter_track_bottle':
      if (quest.progress === 3 && quest.shrineAct === 'acoustic') {
        return {
          glyph,
          text: isTouch ? m.quest_onboard_ring_bell_touch() : m.quest_onboard_ring_bell_desktop(),
          meta: `${formatNumber(3)}/${formatNumber(3)}`,
        };
      }
      return {
        glyph,
        text: m.quest_encounter_track_bottle({
          bottleTitle: quest.bottleId ? getBottleCopy(quest.bottleId).title : '',
        }),
        meta:
          quest.progress !== undefined && quest.total !== undefined
            ? `${formatNumber(quest.progress)}/${formatNumber(quest.total)}`
            : '',
      };
    case 'encounter_awaken_water': {
      const progress = formatProgress(quest.progress, quest.total);
      const act = quest.shrineAct ? formatShrineActHint(quest.shrineAct) : '';
      const meta = progress && act ? `${progress} · ${act}` : progress || act;
      return {
        glyph,
        text: m.quest_encounter_awaken_water({
          biomeName: getBiomeName(quest.biomeId ?? 'lantern_cove'),
        }),
        meta,
      };
    }
  }
}

function signatureFor(quest: AmbientQuestState | null, isTouch: boolean): string {
  if (!quest) return 'empty';
  return [
    quest.id,
    quest.kind,
    quest.biomeId ?? '',
    quest.bottleId ?? '',
    quest.shrineAct ?? '',
    quest.progress ?? '',
    quest.total ?? '',
    quest.hasTouchCopy ? String(isTouch) : '',
  ].join('|');
}

/**
 * Renders the single-line ambient quest / encounter tracker beneath the HUD brand meta.
 * Dirty-checks state signatures and collapses completely empty when idle after onboarding.
 */
export class QuestTrackerController implements UiController {
  private currentBiomeId: BiomeId | null = null;
  private lastChunkKey: string | null = null;
  private lastSignature: string | null = null;
  private activeQuest: AmbientQuestState | null = null;

  constructor(private readonly runtime: HudRuntime) {}

  public getActiveQuest(): AmbientQuestState | null {
    return this.activeQuest;
  }

  /** Tracks the boat's current biome cheaply by only querying when crossing a chunk edge. */
  public updatePosition(x: number, z: number): void {
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const chunkKey = `${cx},${cz}`;
    if (chunkKey === this.lastChunkKey) return;
    this.lastChunkKey = chunkKey;
    const biomeId = getBiomeAtWorld(x, z).id;
    this.currentBiomeId = biomeId;
    this.refresh();
  }

  public setCurrentBiome(biomeId: BiomeId | null): void {
    if (this.currentBiomeId === biomeId) return;
    this.currentBiomeId = biomeId;
    this.refresh();
  }

  public refresh(): void {
    const { dom, state } = this.runtime;
    const root = dom.questTracker;
    const textEl = dom.questTrackerText;
    const metaEl = dom.questTrackerMeta;
    const glyphEl = dom.questTrackerGlyph;
    if (!root || !textEl || !metaEl) return;

    const save = state.latestSave;
    const next = save
      ? resolveAmbientQuest({
          save,
          rowedEnough: state.tutorialRowed,
          reedPostStage: state.reedPostStage,
          currentBiomeId: this.currentBiomeId,
          worldInstrumentNearby: state.nearbyWorldInstrument !== null,
        })
      : null;

    const signature = signatureFor(next, state.isTouchDevice);
    if (signature === this.lastSignature) return;
    this.lastSignature = signature;
    this.activeQuest = next;

    if (!next) {
      if (glyphEl) glyphEl.textContent = '';
      textEl.textContent = '';
      metaEl.textContent = '';
      root.classList.add('is-empty');
      root.hidden = true;
      root.setAttribute('aria-hidden', 'true');
      delete root.dataset.questId;
      delete root.dataset.questKind;
      this.runtime.syncHudTopInset();
      return;
    }

    const formatted = formatQuestCopy(next, state.isTouchDevice);
    if (glyphEl) glyphEl.textContent = formatted.glyph;
    renderTextWithKeycaps(textEl, formatted.text);
    metaEl.textContent = formatted.meta;
    root.dataset.questId = next.id;
    root.dataset.questKind = next.kind;
    root.classList.remove('is-empty');
    root.hidden = false;
    root.removeAttribute('aria-hidden');
    this.runtime.syncHudTopInset();
  }

  public dispose(): void {
    this.activeQuest = null;
    this.lastChunkKey = null;
    this.lastSignature = null;
  }
}
