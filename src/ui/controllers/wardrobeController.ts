import { BOAT_SKINS, COSTUMES, QUIET_LAUNCH_MILESTONES } from '../../content/cosmetics';
import {
  formatNumber,
  getBiomeName,
  getBoatSkinCopy,
  getCostumeCopy,
  m,
} from '../../platform/i18n';
import type { CraftType, StillwaterSaveV1 } from '../../platform/persistence';
import type { HudRuntime } from './hudRuntime';
import type { UiController } from './types';

function formatMooringPierName(runtime: HudRuntime): string {
  const pier = runtime.state.mooredPier;
  if (!pier) return '';
  return pier.kind === 'boathouse'
    ? m.hud_pier_origin_boathouse()
    : m.hud_pier_outpost({ biomeName: getBiomeName(pier.biomeId) });
}

/**
 * Owns the Pier Wardrobe drawer: pier gating, costume/skin previews and equipping,
 * vessel switcher launch card, and save-view rendering.
 */
export class WardrobeController implements UiController {
  private readonly disposers: Array<() => void> = [];

  constructor(private readonly runtime: HudRuntime) {
    const closeBtn = document.getElementById('closeWardrobeBtn');
    if (closeBtn) {
      const onClick = (): void => this.close();
      closeBtn.addEventListener('click', onClick);
      this.disposers.push(() => closeBtn.removeEventListener('click', onClick));
    }
  }

  public toggle(force?: boolean): void {
    const pier = this.runtime.state.mooredPier;
    if (!pier) {
      this.close();
      return;
    }
    const open = force ?? !this.runtime.drawers.isOpen('wardrobe');
    if (!open) {
      this.close();
      return;
    }
    this.runtime.closeDrawers();
    this.runtime.syncHudTopInset();
    this.runtime.dom.wardrobePierName.textContent = formatMooringPierName(this.runtime);
    const save = this.runtime.state.latestSave;
    if (save) this.render(save);
    this.runtime.drawers.open('wardrobe');
  }

  public close(): void {
    const wasOpen = this.runtime.drawers.isOpen('wardrobe');
    this.runtime.drawers.close('wardrobe');
    if (!wasOpen) {
      this.runtime.cb.onClearPreviewCosmetics?.();
    }
  }

  public onDrawerClosed(): void {
    this.runtime.cb.onClearPreviewCosmetics?.();
  }

  public dispose(): void {
    for (const dispose of this.disposers) dispose();
    this.disposers.length = 0;
    this.close();
  }

  public render(save: StillwaterSaveV1): void {
    this.renderGroup(
      this.runtime.dom.wardrobeCostumeList,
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
      (id) => this.runtime.cb.onPreviewCosmetics?.(id, null),
      (id) => this.runtime.cb.onEquipCostume?.(id),
    );

    this.renderGroup(
      this.runtime.dom.wardrobeSkinList,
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
      (id) => this.runtime.cb.onPreviewCosmetics?.(null, id),
      (id) => this.runtime.cb.onEquipBoatSkin?.(id),
    );

    const launchActive = save.quietLaunchUnlocked && save.activeCraft === 'quiet_launch';
    this.runtime.dom.wardrobeSkinList.classList.toggle('wardrobe-dimmed', launchActive);
    this.runtime.dom.wardrobeSkinNote.textContent = launchActive ? m.wardrobe_skin_note() : '';

    this.renderLaunchCard(save);
  }

  private renderLaunchCard(save: StillwaterSaveV1): void {
    const card = this.runtime.dom.wardrobeLaunchCard;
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
    grid.onmouseleave = () => this.runtime.cb.onPreviewCraft?.(null);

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
      btn.addEventListener('mouseenter', () => this.runtime.cb.onPreviewCraft?.(opt.id));
      btn.addEventListener('focus', () => this.runtime.cb.onPreviewCraft?.(opt.id));
      btn.addEventListener('click', () => this.runtime.cb.onSelectCraft?.(opt.id));
      grid.appendChild(btn);
    }

    card.append(title, grid);
  }

  private renderGroup(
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
    host.onmouseleave = () => this.runtime.cb.onClearPreviewCosmetics?.();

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
}
