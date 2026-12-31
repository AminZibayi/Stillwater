import gsap from 'gsap';
import { formatNumber, getChimeCopy, m } from '@/platform/i18n';
import type { StillwaterSaveV1, UnlockedTools } from '@/platform/persistence';
import type { HudChimeTimbre } from '@/ui/hudTypes';
import type { HudRuntime } from './hudRuntime';
import type { UiController } from './types';

interface HudChimeOption {
  id: HudChimeTimbre;
  requiredStamps: number;
}

interface HudControlHooks {
  toggleWardrobe: () => void;
  openLocalClockPopover: () => void;
  openLocalWeatherPopover: () => void;
  setAutoDriftActive: (active: boolean) => void;
  pulseChimeButton: () => void;
  markToolTried: (toolKey: keyof UnlockedTools) => void;
}

/** Wires persistent top-level HUD buttons and global click/resize affordances. */
export class HudControlsController implements UiController {
  private readonly disposers: Array<() => void> = [];

  constructor(
    private readonly runtime: HudRuntime,
    private readonly hooks: HudControlHooks,
  ) {
    this.wire();
  }

  public dispose(): void {
    for (const dispose of this.disposers) dispose();
    this.disposers.length = 0;
  }

  public renderChimeSelector(save: StillwaterSaveV1, chimes: readonly HudChimeOption[]): void {
    const chimeGroup = this.runtime.dom.chimeGroup;
    if (!chimeGroup) return;
    chimeGroup.replaceChildren();
    for (const chime of chimes) {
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
          this.runtime.cb.onEquipChime?.(chime.id);
        });
      }
      chimeGroup.appendChild(btn);
    }
  }

  private listen(target: EventTarget, type: string, listener: EventListener): void {
    target.addEventListener(type, listener);
    this.disposers.push(() => target.removeEventListener(type, listener));
  }

  private wire(): void {
    const { dom, cb } = this.runtime;
    this.listen(dom.autoDriftBtn, 'click', () => {
      const active = cb.onToggleAutoDrift();
      this.hooks.setAutoDriftActive(active);
      this.hooks.markToolTried('autoDrift' as keyof UnlockedTools);
    });
    this.listen(dom.compassBtn, 'click', () => {
      const open = dom.compassWrap.classList.toggle('show-details');
      dom.compassBtn.setAttribute('aria-expanded', String(open));
      this.hooks.markToolTried('compass');
    });
    this.listen(dom.btnChime, 'click', () => {
      this.hooks.pulseChimeButton();
      cb.onRingChime();
    });
    this.listen(dom.btnWishLantern, 'click', () => {
      gsap.fromTo(
        dom.btnWishLantern,
        { scale: 1.15 },
        { scale: 1, duration: 0.35, ease: 'back.out(2)' },
      );
      cb.onReleaseWishLantern();
    });
    if (dom.mooringWhisper) {
      this.listen(dom.mooringWhisper, 'click', () => {
        if (this.runtime.state.mooredPier) {
          this.hooks.toggleWardrobe();
        }
      });
    }
    if (dom.worldInstrumentWhisper) {
      this.listen(dom.worldInstrumentWhisper, 'click', () => {
        const inst = this.runtime.state.nearbyWorldInstrument;
        if (!inst) return;
        if (cb.onInteractWorldInstrument) {
          cb.onInteractWorldInstrument();
        } else if (inst.kind === 'sundial') {
          this.hooks.openLocalClockPopover();
        } else {
          this.hooks.openLocalWeatherPopover();
        }
      });
    }
    this.listen(document, 'click', (event) => {
      const e = event as MouseEvent;
      if (e.detail <= 0) return;
      if (e.target instanceof Element) {
        const btn = e.target.closest('button');
        if (btn instanceof HTMLButtonElement) {
          btn.blur();
        }
      }
    });
    this.listen(window, 'resize', () => this.runtime.syncHudTopInset());
  }
}
