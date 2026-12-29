import type {
  DevBridge,
  DevDiurnalPace,
  DevOverlayFlags,
  DevTabId,
  DevTelemetrySnapshot,
  DevTimeOfDay,
  DevWeatherMode,
} from '@/core/devTypes';
import {
  checkbox,
  el,
  numberInput,
  pillBtn,
  row,
  section,
  selectEl,
  sliderRow,
  submitBtn,
  varControl,
} from './devPanelElements';
import './devPanel.css';

const STORAGE_KEY = 'stillwater:dev:panel:v1';
const PANEL_WIDTH_PX = 340;
const PANEL_FALLBACK_HEIGHT_PX = 520;
const VIEWPORT_MARGIN_PX = 12;

interface PanelPosition {
  x: number;
  y: number;
}

interface PersistedPanelPrefs {
  open: boolean;
  /** Custom floating position; null means the default top-right corner. */
  position: PanelPosition | null;
  activeTab: DevTabId;
  overlayFlags: Partial<DevOverlayFlags>;
}

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
  originX: number;
  originY: number;
}

const TABS: readonly DevTabId[] = ['world', 'teleport', 'vars', 'debug', 'state'];
const TIMES: readonly DevTimeOfDay[] = ['dawn', 'jade', 'dusk', 'midnight'];
const WEATHERS: readonly DevWeatherMode[] = ['still', 'breeze', 'mist', 'rain'];
const PACES: readonly DevDiurnalPace[] = ['swift', 'standard', 'deep'];
const ENCOUNTERS = ['golden_koi', 'gunwale_frog', 'resting_dragonfly', 'drifting_wish'] as const;
const PHENOMENA = [
  'breeze_reeds',
  'morning_chorus',
  'lantern_tide',
  'raindrop_sanctuary',
  'starlight_mirror',
  'silver_mist_veil',
] as const;
const BIOME_MOMENTS = [
  'reed_pipe_breeze',
  'echoing_ring',
  'stepping_stone_congregation',
  'curtain_of_leaves',
  'the_unfurling',
  'silver_run',
  'patient_heron',
  'iridescent_halo',
  'tidal_resonance',
  'seed_fluff_drift',
] as const;

const TELEMETRY_KEYS = [
  'fps',
  'frame ms',
  'renderer',
  'sim steps',
  'boat (x,z)',
  'chunk',
  'speed',
  'heading',
  'craft',
  'biome',
  'zoom',
  'chunks/colliders',
  'time',
  'weather',
  'day cycle',
  'paused',
  'time scale',
  'scenario',
] as const;

function isTabId(value: unknown): value is DevTabId {
  return typeof value === 'string' && (TABS as readonly string[]).includes(value);
}

function humanize(id: string): string {
  return id.replace(/_/g, ' ');
}

function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text;
}

/** Dockable, LTR, non-modal developer inspector. Owns only its isolated DOM subtree. */
export class DevPanelView {
  private readonly root: HTMLElement;
  private readonly pill: HTMLButtonElement;
  private readonly drawer: HTMLElement;
  private readonly statusBadge: HTMLElement;
  private readonly pausedBadge: HTMLElement;
  private readonly body: HTMLElement;
  private readonly toast: HTMLElement;
  private readonly disposers: (() => void)[] = [];
  private prefs: PersistedPanelPrefs;
  private telemetryFields: Map<string, HTMLElement> | null = null;
  private worldTimeButtons: Map<DevTimeOfDay, HTMLButtonElement> | null = null;
  private worldWeatherButtons: Map<DevWeatherMode, HTMLButtonElement> | null = null;
  private worldDayCycleCheckbox: HTMLInputElement | null = null;
  private worldPaceSelect: HTMLSelectElement | null = null;
  private telemetryTimer = 0;
  private toastTimer = 0;
  private instantSnap = true;
  private drag: DragState | null = null;
  private selectedPhenomenon: (typeof PHENOMENA)[number] = PHENOMENA[0];
  private selectedBiomeMoment: (typeof BIOME_MOMENTS)[number] = BIOME_MOMENTS[0];
  private scenarioStatusNode: HTMLElement | null = null;

  constructor(
    private readonly bridge: DevBridge,
    autoOpen = false,
  ) {
    this.prefs = this.loadPrefs(autoOpen);
    this.root = el('aside', 'dev-panel-root is-floating');
    this.root.setAttribute('data-dev-panel', 'true');
    this.root.setAttribute('dir', 'ltr');

    // Keep pond pointer/wheel zoom gestures isolated from panel interactions.
    const stop = (e: Event): void => e.stopPropagation();
    for (const type of [
      'pointerdown',
      'mousedown',
      'mouseup',
      'wheel',
      'contextmenu',
      'touchstart',
    ]) {
      this.listen(this.root, type, stop);
    }

    this.pill = el('button', 'dev-panel-pill', 'DEV | -- FPS');
    this.pill.type = 'button';
    this.pill.title = 'Open developer panel (`)';
    this.listen(this.pill, 'click', () => this.toggle());

    this.drawer = el('div', 'dev-panel-drawer');
    const header = el('div', 'dev-panel-header');
    this.statusBadge = el('span', 'dev-panel-status', '-- FPS | (0,0)');
    this.pausedBadge = el('span', 'dev-paused-badge', 'PAUSED');
    this.pausedBadge.hidden = true;

    const dockBtn = el('button', 'dev-icon-btn', '⌖');
    dockBtn.type = 'button';
    dockBtn.title = 'Reset floating position';
    dockBtn.setAttribute('aria-label', 'Reset floating position');
    this.listen(dockBtn, 'click', () => {
      this.prefs.position = null;
      this.applyPosition();
      this.savePrefs();
    });

    const closeBtn = el('button', 'dev-icon-btn', '×');
    closeBtn.type = 'button';
    closeBtn.title = 'Collapse (`)';
    closeBtn.setAttribute('aria-label', 'Collapse panel');
    this.listen(closeBtn, 'click', () => this.setOpen(false));

    header.append(
      el('span', 'dev-panel-title', 'DEV PANEL'),
      this.statusBadge,
      this.pausedBadge,
      dockBtn,
      closeBtn,
    );
    header.setAttribute('aria-label', 'Drag developer panel');
    header.style.touchAction = 'none';
    header.style.cursor = 'grab';
    this.listen(header, 'pointerdown', (event) => this.beginDrag(event));
    this.listen(header, 'pointermove', (event) => this.moveDrag(event));
    this.listen(header, 'pointerup', (event) => this.endDrag(event));
    this.listen(header, 'pointercancel', (event) => this.endDrag(event));

    const tabs = el('div', 'dev-panel-tabs');
    for (const tab of TABS) {
      const btn = el('button', 'dev-tab-btn', tab[0].toUpperCase() + tab.slice(1));
      btn.type = 'button';
      btn.dataset.tab = tab;
      this.listen(btn, 'click', () => {
        this.prefs.activeTab = tab;
        this.savePrefs();
        this.renderActiveTab();
      });
      tabs.appendChild(btn);
    }

    this.body = el('div', 'dev-panel-body');
    this.toast = el('div', 'dev-toast');
    this.toast.setAttribute('role', 'status');
    this.drawer.append(header, tabs, this.body, this.toast);
    this.root.append(this.pill, this.drawer);
    document.body.appendChild(this.root);

    this.applyPersistedOverlayFlags();
    this.applyPosition();
    this.syncVisibility();
    this.refreshTelemetry();
    this.renderActiveTab();
    this.telemetryTimer = window.setInterval(() => this.refreshTelemetry(), 100);
  }

  public toggle(): void {
    this.setOpen(!this.prefs.open);
  }

  public setOpen(open: boolean): void {
    this.prefs.open = open;
    if (!open) {
      const active = document.activeElement;
      if (active instanceof HTMLElement && this.root.contains(active)) active.blur();
    }
    this.savePrefs();
    this.syncVisibility();
  }

  public isOpen(): boolean {
    return this.prefs.open;
  }

  /** Re-renders the active tab after an out-of-panel state change (e.g. pond pick teleport). */
  public refreshActiveTab(): void {
    this.renderActiveTab();
  }

  private syncVisibility(): void {
    this.drawer.hidden = !this.prefs.open;
    this.pill.hidden = this.prefs.open;
  }

  private beginDrag(event: Event): void {
    if (!(event instanceof PointerEvent) || (event.pointerType === 'mouse' && event.button !== 0))
      return;
    const target = event.target;
    if (target instanceof Element && target.closest('button')) return;
    const rect = this.root.getBoundingClientRect();
    this.drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: rect.left,
      originY: rect.top,
    };
    this.root.classList.add('is-dragging');
    try {
      const handle = event.currentTarget as HTMLElement | null;
      handle?.setPointerCapture?.(event.pointerId);
    } catch {
      // Pointer capture can be unavailable in synthetic DOM test environments.
    }
  }

  private moveDrag(event: Event): void {
    if (!(event instanceof PointerEvent) || !this.drag || event.pointerId !== this.drag.pointerId)
      return;
    const dx = event.clientX - this.drag.startX;
    const dy = event.clientY - this.drag.startY;
    this.setPosition(this.drag.originX + dx, this.drag.originY + dy);
  }

  private endDrag(event: Event): void {
    if (!(event instanceof PointerEvent) || !this.drag || event.pointerId !== this.drag.pointerId)
      return;
    try {
      const handle = event.currentTarget as HTMLElement | null;
      if (handle?.hasPointerCapture?.(event.pointerId)) {
        handle.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Pointer capture can be unavailable in synthetic DOM test environments.
    }
    this.drag = null;
    this.root.classList.remove('is-dragging');
    this.savePrefs();
  }

  private applyPosition(): void {
    if (this.prefs.position) {
      this.setPosition(this.prefs.position.x, this.prefs.position.y);
    } else {
      this.root.style.left = 'auto';
      this.root.style.right = `${VIEWPORT_MARGIN_PX}px`;
      this.root.style.top = `${VIEWPORT_MARGIN_PX}px`;
    }
  }

  private setPosition(x: number, y: number): void {
    const height = this.drawer.hidden
      ? PANEL_FALLBACK_HEIGHT_PX
      : this.drawer.getBoundingClientRect().height || PANEL_FALLBACK_HEIGHT_PX;
    const maxX = Math.max(
      VIEWPORT_MARGIN_PX,
      window.innerWidth - PANEL_WIDTH_PX - VIEWPORT_MARGIN_PX,
    );
    const maxY = Math.max(VIEWPORT_MARGIN_PX, window.innerHeight - height - VIEWPORT_MARGIN_PX);
    const clampedX = Math.min(maxX, Math.max(VIEWPORT_MARGIN_PX, x));
    const clampedY = Math.min(maxY, Math.max(VIEWPORT_MARGIN_PX, y));
    this.prefs.position = { x: clampedX, y: clampedY };
    this.root.style.left = `${clampedX}px`;
    this.root.style.right = 'auto';
    this.root.style.top = `${clampedY}px`;
  }

  private refreshTelemetry(): void {
    const snap = this.bridge.getTelemetry();
    setText(
      this.statusBadge,
      `${snap.fps} FPS | (${snap.chunkX},${snap.chunkZ}) ${snap.activeBiomeId}`,
    );
    this.pausedBadge.hidden = !snap.paused;
    setText(this.pill, `DEV | ${snap.fps} FPS | (${snap.chunkX},${snap.chunkZ})`);
    this.paintTelemetry(snap);
  }

  private paintTelemetry(snap: DevTelemetrySnapshot): void {
    if (this.worldTimeButtons) {
      for (const [t, btn] of this.worldTimeButtons) {
        btn.classList.toggle('is-active', t === snap.timeOfDay);
      }
    }
    if (this.worldWeatherButtons) {
      for (const [w, btn] of this.worldWeatherButtons) {
        btn.classList.toggle('is-active', w === snap.weather);
      }
    }
    if (this.worldDayCycleCheckbox && this.worldDayCycleCheckbox.checked !== snap.dayCycleEnabled) {
      this.worldDayCycleCheckbox.checked = snap.dayCycleEnabled;
    }
    if (
      this.worldPaceSelect &&
      document.activeElement !== this.worldPaceSelect &&
      this.worldPaceSelect.value !== snap.diurnalPace
    ) {
      this.worldPaceSelect.value = snap.diurnalPace;
    }
    if (this.scenarioStatusNode) {
      setText(
        this.scenarioStatusNode,
        `Phase: ${snap.scenarioPhase}${snap.activeSpotlight ? ` · ${snap.activeSpotlight}` : ''}`,
      );
    }
    if (!this.telemetryFields) return;
    const set = (key: string, value: string): void => {
      const node = this.telemetryFields?.get(key);
      if (node) setText(node, value);
    };
    set('fps', String(snap.fps));
    set('frame ms', `${snap.frameMsAvg} avg / ${snap.frameMsP95} p95`);
    set('renderer', snap.rendererType);
    set('sim steps', String(snap.simSteps));
    set('boat (x,z)', `${snap.boatX}, ${snap.boatZ}`);
    set('chunk', `${snap.chunkX}, ${snap.chunkZ}`);
    set('speed', String(snap.speed));
    set('heading', `${snap.headingDeg}°`);
    set('craft', snap.craft);
    set('biome', snap.activeBiomeId);
    set('zoom', String(snap.cameraZoom));
    set('chunks/colliders', `${snap.activeChunks} / ${snap.colliderCount}`);
    set('time', snap.timeOfDay);
    set('weather', snap.weather);
    set('day cycle', `${snap.dayCycleEnabled ? 'on' : 'off'} (${snap.diurnalPace})`);
    set('paused', snap.paused ? 'yes' : 'no');
    set('time scale', `${snap.timeScale}x`);
    set(
      'scenario',
      `${snap.scenarioPhase}${snap.activeSpotlight ? ` · ${snap.activeSpotlight}` : ''}`,
    );
  }

  private renderActiveTab(): void {
    for (const el of this.drawer.querySelectorAll<HTMLButtonElement>('.dev-tab-btn')) {
      el.classList.toggle('is-active', el.dataset.tab === this.prefs.activeTab);
    }
    this.telemetryFields = null;
    this.worldTimeButtons = null;
    this.worldWeatherButtons = null;
    this.worldDayCycleCheckbox = null;
    this.worldPaceSelect = null;
    this.scenarioStatusNode = null;
    this.body.replaceChildren();

    switch (this.prefs.activeTab) {
      case 'world':
        this.renderWorldTab();
        break;
      case 'teleport':
        this.renderTeleportTab();
        break;
      case 'vars':
        this.renderVarsTab();
        break;
      case 'debug':
        this.renderDebugTab();
        break;
      case 'state':
        this.renderStateTab();
        break;
    }
  }

  private renderWorldTab(): void {
    const snap = this.bridge.getTelemetry();

    const timeSec = section('TIME OF DAY');
    const timeRow = row();
    this.worldTimeButtons = new Map();
    for (const t of TIMES) {
      const btn = pillBtn(t, t === snap.timeOfDay, () => {
        this.bridge.setTime(t, this.instantSnap);
        this.renderActiveTab();
      });
      this.worldTimeButtons.set(t, btn);
      timeRow.appendChild(btn);
    }
    timeSec.append(
      timeRow,
      checkbox('Instant Snap', this.instantSnap, (v) => {
        this.instantSnap = v;
      }),
    );

    const cycleSec = section('DAY CYCLE');
    const cycleRow = row();
    const dayCycleLabel = checkbox('Day Cycle', snap.dayCycleEnabled, (v) => {
      const cur = this.bridge.getTelemetry();
      this.bridge.setDayCycle(v, cur.diurnalPace);
    });
    this.worldDayCycleCheckbox = dayCycleLabel.querySelector<HTMLInputElement>('input');
    this.worldPaceSelect = selectEl(PACES, snap.diurnalPace, (v) => {
      const cur = this.bridge.getTelemetry();
      this.bridge.setDayCycle(cur.dayCycleEnabled, v as DevDiurnalPace);
    });
    cycleRow.append(
      dayCycleLabel,
      this.worldPaceSelect,
      pillBtn('Next Phase', false, () => {
        this.bridge.advanceTimePhase();
        this.renderActiveTab();
      }),
    );
    cycleSec.appendChild(cycleRow);

    const weatherSec = section('WEATHER');
    const weatherRow = row();
    this.worldWeatherButtons = new Map();
    for (const w of WEATHERS) {
      const btn = pillBtn(w, w === snap.weather, () => {
        this.bridge.setWeather(w);
        this.renderActiveTab();
      });
      this.worldWeatherButtons.set(w, btn);
      weatherRow.appendChild(btn);
    }
    weatherSec.appendChild(weatherRow);

    const scenarioSec = section('SCENARIO DIRECTOR');
    this.scenarioStatusNode = el(
      'div',
      'dev-substatus',
      `Phase: ${snap.scenarioPhase}${snap.activeSpotlight ? ` · ${snap.activeSpotlight}` : ''}`,
    );
    scenarioSec.appendChild(this.scenarioStatusNode);
    scenarioSec.appendChild(el('div', 'dev-subtitle', 'Global Phenomena'));
    const phenRow = el('div', 'dev-scenario-row');
    const phenSelect = selectEl(
      PHENOMENA.map(humanize),
      humanize(this.selectedPhenomenon),
      (value) => {
        const id = PHENOMENA.find((candidate) => humanize(candidate) === value);
        if (id) this.selectedPhenomenon = id;
      },
    );
    phenSelect.setAttribute('aria-label', 'Global phenomenon');
    phenRow.append(
      phenSelect,
      pillBtn('Trigger Phenomenon', false, () => {
        const id = PHENOMENA[phenSelect.selectedIndex];
        if (id) {
          this.bridge.triggerPhenomenon(id);
          this.selectedPhenomenon = id;
          const fresh = this.bridge.getTelemetry();
          this.announce(`Triggered ${humanize(id)} · ${fresh.weather}`);
          this.renderActiveTab();
          this.refreshTelemetry();
        }
      }),
    );
    scenarioSec.appendChild(phenRow);
    scenarioSec.appendChild(el('div', 'dev-subtitle', 'Biome Moments'));
    const momentRow = el('div', 'dev-scenario-row');
    const momentSelect = selectEl(
      BIOME_MOMENTS.map(humanize),
      humanize(this.selectedBiomeMoment),
      (value) => {
        const id = BIOME_MOMENTS.find((candidate) => humanize(candidate) === value);
        if (id) this.selectedBiomeMoment = id;
      },
    );
    momentSelect.setAttribute('aria-label', 'Biome moment');
    momentRow.append(
      momentSelect,
      pillBtn('Trigger Biome Moment', false, () => {
        const id = BIOME_MOMENTS[momentSelect.selectedIndex];
        if (id) {
          const beforeBiome = this.bridge.getTelemetry().activeBiomeId;
          this.bridge.triggerBiomeMoment(id);
          this.selectedBiomeMoment = id;
          const fresh = this.bridge.getTelemetry();
          const traveled = fresh.activeBiomeId !== beforeBiome;
          this.announce(
            traveled
              ? `Triggered ${humanize(id)} · ${fresh.timeOfDay}/${fresh.weather} · traveled to ${humanize(fresh.activeBiomeId)}`
              : `Triggered ${humanize(id)} · ${fresh.timeOfDay}/${fresh.weather}`,
          );
          this.renderActiveTab();
          this.refreshTelemetry();
        }
      }),
    );
    scenarioSec.appendChild(momentRow);

    const encSec = section('STILLNESS ENCOUNTERS');
    const encRow = row();
    for (const kind of ENCOUNTERS) {
      encRow.appendChild(
        pillBtn(humanize(kind), false, () => this.bridge.triggerStillnessEncounter(kind)),
      );
    }
    encSec.appendChild(encRow);

    this.body.append(timeSec, cycleSec, weatherSec, scenarioSec, encSec);
  }

  private renderTeleportTab(): void {
    const quickSec = section('QUICK ACTIONS');
    const quickRow = row();
    quickRow.append(
      pillBtn('Nearest Unlit Shrine', false, () => {
        const ok = this.bridge.teleportToNearestUnlitShrine();
        this.announce(ok ? 'Teleported to nearest unlit shrine' : 'Every sanctuary is already lit');
      }),
      pillBtn(
        this.bridge.isPickTeleportMode() ? 'Pick on Pond: ON' : 'Pick on Pond',
        this.bridge.isPickTeleportMode(),
        () => {
          this.bridge.setPickTeleportMode(!this.bridge.isPickTeleportMode());
          this.renderActiveTab();
        },
      ),
    );
    quickSec.appendChild(quickRow);

    const jumpSec = section('JUMP TO COORDINATES');
    const xyForm = row('form');
    const xInput = numberInput('x');
    const zInput = numberInput('z');
    xyForm.append(xInput, zInput, submitBtn('Go to (x, z)'));
    this.listen(xyForm, 'submit', (e) => {
      e.preventDefault();
      if (xInput.value.trim() === '' || zInput.value.trim() === '') return;
      const x = Number(xInput.value);
      const z = Number(zInput.value);
      if (Number.isFinite(x) && Number.isFinite(z)) this.bridge.teleportTo(x, z);
    });

    const cxcForm = row('form');
    const cxInput = numberInput('cx');
    const czInput = numberInput('cz');
    cxcForm.append(cxInput, czInput, submitBtn('Go to (cx, cz)'));
    this.listen(cxcForm, 'submit', (e) => {
      e.preventDefault();
      if (cxInput.value.trim() === '' || czInput.value.trim() === '') return;
      const cx = Number(cxInput.value);
      const cz = Number(czInput.value);
      if (Number.isFinite(cx) && Number.isFinite(cz)) this.bridge.teleportToChunk(cx, cz);
    });
    jumpSec.append(xyForm, cxcForm);

    const listSec = section('DESTINATIONS');
    const filter = el('input', 'dev-input');
    filter.type = 'search';
    filter.placeholder = 'Filter biomes, piers, bottles...';
    filter.setAttribute('aria-label', 'Filter destinations');
    const list = el('div', 'dev-teleport-list');

    const categoryOrder = ['biome', 'pier', 'weather_vane', 'bottle', 'shrine', 'custom'] as const;
    const categoryLabels: Record<string, string> = {
      biome: 'BIOMES',
      pier: 'PIERS & SUNDIALS',
      weather_vane: 'WEATHER VANES',
      bottle: 'DRIFT BOTTLES',
      shrine: 'SHRINES',
      custom: 'CUSTOM',
    };

    const renderList = (query: string): void => {
      list.replaceChildren();
      const q = query.trim().toLowerCase();
      const targets = this.bridge.getTeleportTargets();
      let shown = 0;
      for (const category of categoryOrder) {
        const matches = targets.filter((t) => {
          if (t.category !== category) return false;
          if (!q) return true;
          return (
            t.label.toLowerCase().includes(q) ||
            t.category.includes(q) ||
            t.id.toLowerCase().includes(q) ||
            (t.meta?.toLowerCase().includes(q) ?? false)
          );
        });
        if (matches.length === 0) continue;
        list.appendChild(el('div', 'dev-list-heading', categoryLabels[category] ?? category));
        for (const target of matches) {
          shown++;
          const btn = el(
            'button',
            'dev-list-item',
            `${target.label} (${target.cx},${target.cz})${target.meta ? ` · ${target.meta}` : ''}`,
          );
          btn.type = 'button';
          btn.addEventListener('click', () => this.bridge.teleportTo(target.x, target.z));
          list.appendChild(btn);
        }
      }
      if (shown === 0) list.appendChild(el('div', 'dev-empty', 'No matching destinations'));
    };
    filter.addEventListener('input', () => renderList(filter.value));
    renderList('');
    listSec.append(filter, list);

    this.body.append(quickSec, jumpSec, listSec);
  }

  private renderVarsTab(): void {
    const groups = new Map<string, ReturnType<DevBridge['getVars']>[number][]>();
    for (const v of this.bridge.getVars()) {
      const list = groups.get(v.group) ?? [];
      list.push(v);
      groups.set(v.group, list);
    }
    for (const [group, items] of groups) {
      const sec = section(group.toUpperCase(), () => {
        this.bridge.resetVarGroup(group);
        this.renderActiveTab();
      });
      for (const item of items) {
        sec.appendChild(varControl(item));
      }
      this.body.appendChild(sec);
    }

    const actions = row();
    const copyBtn = pillBtn('Copy Overrides JSON', false, () => {
      const json = this.bridge.exportOverridesJson();
      this.copyToClipboard(json);
      this.announce('Overrides JSON copied');
    });
    actions.append(
      pillBtn('Reset All', false, () => {
        this.bridge.resetAllVars();
        this.renderActiveTab();
      }),
      copyBtn,
    );
    this.body.appendChild(actions);
  }

  private renderDebugTab(): void {
    const snap = this.bridge.getTelemetry();
    const simSec = section('SIMULATION');
    const simRow = row();
    simRow.append(
      pillBtn(snap.paused ? 'Resume' : 'Pause', snap.paused, () => {
        this.bridge.setPaused(!this.bridge.getTelemetry().paused);
        this.renderActiveTab();
      }),
      pillBtn('Step +1f', false, () => {
        this.bridge.stepOnce();
        this.refreshTelemetry();
      }),
    );
    simSec.append(
      simRow,
      sliderRow(
        'Time Scale',
        { min: 0.1, max: 4, step: 0.05, value: snap.timeScale, defaultValue: 1 },
        (v) => this.bridge.setTimeScale(v),
        (v) => `${v.toFixed(2)}x`,
      ),
    );

    const ovSec = section('DEBUG OVERLAYS');
    const flags = this.bridge.getOverlayFlags();
    for (const key of Object.keys(flags) as (keyof DevOverlayFlags)[]) {
      ovSec.appendChild(
        checkbox(key, flags[key], (enabled) => {
          this.bridge.setOverlayFlag(key, enabled);
          this.savePrefs();
        }),
      );
    }

    const telSec = section('LIVE TELEMETRY');
    const grid = el('div', 'dev-telemetry-grid');
    this.telemetryFields = new Map();
    for (const key of TELEMETRY_KEYS) {
      const value = el('span', 'dev-telemetry-val', '--');
      grid.append(el('span', 'dev-telemetry-key', key), value);
      this.telemetryFields.set(key, value);
    }
    telSec.appendChild(grid);
    this.body.append(simSec, ovSec, telSec);
    this.refreshTelemetry();
  }

  private renderStateTab(): void {
    const snap = this.bridge.getTelemetry();

    const toolsSec = section('TOOLS & PROGRESSION');
    const tools = this.bridge.getToolFlags();
    for (const [key, unlocked] of Object.entries(tools)) {
      toolsSec.appendChild(
        checkbox(key, unlocked, (v) => {
          this.bridge.setToolUnlocked(key, v);
        }),
      );
    }
    const toolRow = row();
    toolRow.append(
      pillBtn('Unlock All', false, () => {
        this.bridge.unlockAllTools();
        this.renderActiveTab();
        this.announce('All tools unlocked, lanterns refilled');
      }),
      pillBtn('Refill Lanterns', false, () => {
        this.bridge.refillWishLanterns();
        this.announce('Wish lanterns refilled to 3');
      }),
    );
    toolsSec.appendChild(toolRow);

    const shrineSec = section('SANCTUARIES & CHART');
    const shrineRow = row();
    shrineRow.append(
      pillBtn('Light Shrine', false, () => {
        const ok = this.bridge.lightNearestShrine();
        this.announce(ok ? 'Lit nearest unlit shrine' : 'Every shrine is already lit');
      }),
      pillBtn('Light Biome Shrines', false, () => {
        this.bridge.lightBiomeShrines();
        this.announce('Lit every shrine in current biome');
      }),
      pillBtn('Light All Shrines', false, () => {
        this.bridge.lightAllSanctuaries();
        this.announce('Lit every sanctuary');
      }),
      pillBtn('Reveal Chart', false, () => {
        this.bridge.revealFullChart();
        this.announce('Revealed the full Sanctuary Chart');
      }),
    );
    shrineSec.appendChild(shrineRow);

    const craftSec = section('CRAFT');
    const craftRow = row();
    for (const craft of ['skiff', 'quiet_launch'] as const) {
      craftRow.appendChild(
        pillBtn(craft, snap.craft === craft, () => {
          this.bridge.setCraft(craft);
          this.renderActiveTab();
        }),
      );
    }
    craftRow.appendChild(
      pillBtn('Toggle Quiet Launch Unlock', false, () => {
        this.bridge.toggleQuietLaunchUnlock();
        this.announce('Toggled Quiet Launch unlock');
      }),
    );
    craftSec.appendChild(craftRow);

    const slotSec = section('QUICK SLOTS (SESSION)');
    for (const slot of [1, 2, 3] as const) {
      const slotRow = row();
      slotRow.append(
        pillBtn(`Save Slot ${slot}`, false, () => {
          this.bridge.saveQuickSlot(slot);
          this.announce(`Saved to quick slot ${slot}`);
        }),
        pillBtn(`Load Slot ${slot}`, false, () => {
          if (!this.bridge.loadQuickSlot(slot)) this.announce(`Quick slot ${slot} is empty`);
        }),
      );
      slotSec.appendChild(slotRow);
    }

    const saveSec = section('SAVE DATA');
    const area = el('textarea', 'dev-textarea');
    area.rows = 5;
    area.placeholder = 'Paste save JSON here to import...';
    area.spellcheck = false;
    area.setAttribute('aria-label', 'Save JSON');
    const saveRow = row();
    saveRow.append(
      pillBtn('Export Save JSON', false, () => {
        const json = this.bridge.exportSaveJson();
        area.value = json;
        this.copyToClipboard(json);
        this.announce('Exported save JSON to textarea & clipboard');
      }),
      pillBtn('Import Save JSON', false, () => {
        const result = this.bridge.importSaveJson(area.value);
        if (!result.ok) {
          this.announce(`Import failed: ${result.error ?? 'invalid save'}`, 4500);
        } else {
          this.announce('Imported save — reloading…');
        }
      }),
    );
    saveSec.append(area, saveRow);

    const dangerSec = section('DANGER ZONE');
    dangerSec.appendChild(
      pillBtn('Fresh Run-1', false, () => {
        this.bridge.resetToFreshRun1();
      }),
    );

    this.body.append(toolsSec, shrineSec, craftSec, slotSec, saveSec, dangerSec);
  }

  private applyPersistedOverlayFlags(): void {
    const current = this.bridge.getOverlayFlags();
    for (const key of Object.keys(current) as (keyof DevOverlayFlags)[]) {
      const saved = this.prefs.overlayFlags[key];
      if (typeof saved === 'boolean') this.bridge.setOverlayFlag(key, saved);
    }
  }

  private loadPrefs(autoOpen: boolean): PersistedPanelPrefs {
    let stored: Partial<PersistedPanelPrefs> & { dockSide?: 'right' | 'left' } = {};
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          stored = parsed as typeof stored;
        }
      }
    } catch {
      // Ignore corrupt or unavailable localStorage.
    }

    const overlayFlags: Partial<DevOverlayFlags> = {};
    if (stored.overlayFlags && typeof stored.overlayFlags === 'object') {
      for (const [key, value] of Object.entries(stored.overlayFlags)) {
        if (typeof value === 'boolean') {
          (overlayFlags as Record<string, boolean>)[key] = value;
        }
      }
    }

    const position =
      stored.position && Number.isFinite(stored.position.x) && Number.isFinite(stored.position.y)
        ? { x: stored.position.x, y: stored.position.y }
        : null;

    return {
      open: autoOpen || stored.open === true,
      position,
      activeTab: isTabId(stored.activeTab) ? stored.activeTab : 'world',
      overlayFlags,
    };
  }

  private savePrefs(): void {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          open: this.prefs.open,
          position: this.prefs.position,
          activeTab: this.prefs.activeTab,
          overlayFlags: this.bridge.getOverlayFlags(),
        }),
      );
    } catch {
      // Ignore storage quota/access errors.
    }
  }

  private copyToClipboard(text: string): void {
    try {
      const pending = navigator.clipboard?.writeText(text);
      if (pending) void pending.catch(() => undefined);
    } catch {
      // Clipboard is best-effort in dev mode.
    }
  }

  private announce(message: string, durationMs = 2200): void {
    setText(this.toast, message);
    if (this.toastTimer !== 0) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastTimer = 0;
      setText(this.toast, '');
    }, durationMs);
  }

  private listen(
    target: EventTarget,
    type: string,
    fn: EventListener,
    options?: AddEventListenerOptions,
  ): void {
    target.addEventListener(type, fn, options);
    this.disposers.push(() => target.removeEventListener(type, fn, options));
  }

  public dispose(): void {
    if (this.telemetryTimer !== 0) window.clearInterval(this.telemetryTimer);
    if (this.toastTimer !== 0) window.clearTimeout(this.toastTimer);
    this.telemetryTimer = 0;
    this.toastTimer = 0;
    for (const dispose of this.disposers) dispose();
    this.disposers.length = 0;
    this.root.remove();
  }
}
