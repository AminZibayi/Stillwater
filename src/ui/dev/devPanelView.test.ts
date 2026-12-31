// @vitest-environment happy-dom

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  DevBridge,
  DevDiurnalPace,
  DevOverlayFlags,
  DevTelemetrySnapshot,
  DevTimeOfDay,
  DevVarDescriptor,
  DevWeatherMode,
} from '@/core/devTypes';
import { DevPanelView } from './devPanelView';

function installMemoryStorage(): void {
  const store = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key) => store.get(key) ?? null,
    key: (index) => Array.from(store.keys())[index] ?? null,
    removeItem: (key) => {
      store.delete(key);
    },
    setItem: (key, value) => {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(window, 'localStorage', { value: storage, configurable: true });
}

function createMockBridge() {
  let paused = false;
  let timeOfDay: DevTimeOfDay = 'jade';
  let weather: DevWeatherMode = 'still';
  let dayCycleEnabled = false;
  let diurnalPace: DevDiurnalPace = 'standard';
  let activeBiomeId = 'lantern_cove';
  let craft: 'skiff' | 'quiet_launch' = 'skiff';
  let thrustMul = 1;
  let noclip = false;
  let mode = 'calm';
  const flags: DevOverlayFlags = {
    chunkGrid: false,
    biomeBorders: false,
    colliders: false,
    avoidanceRings: false,
    boatVectors: false,
    currentField: false,
    bottleAndSlipRadii: false,
  };
  const tools: Record<string, boolean> = { waterBell: false, wishLanterns: false };
  const pick = { on: false };

  const vars: DevVarDescriptor[] = [
    {
      kind: 'number',
      id: 'physics.thrustMul',
      group: 'Physics',
      label: 'Thrust Multiplier',
      min: 0.25,
      max: 4,
      step: 0.05,
      defaultValue: 1,
      get: () => thrustMul,
      set: (v) => {
        thrustMul = v;
      },
    },
    {
      kind: 'boolean',
      id: 'physics.noclip',
      group: 'Physics',
      label: 'Noclip',
      defaultValue: false,
      get: () => noclip,
      set: (v) => {
        noclip = v;
      },
    },
    {
      kind: 'select',
      id: 'audio.mode',
      group: 'Audio',
      label: 'Mode',
      options: ['calm', 'bright'],
      defaultValue: 'calm',
      get: () => mode,
      set: (v) => {
        mode = v;
      },
    },
  ];

  const bridge = {
    togglePanel: vi.fn(),
    setPickTeleportMode: vi.fn((enabled: boolean) => {
      pick.on = enabled;
    }),
    isPickTeleportMode: vi.fn(() => pick.on),
    setTime: vi.fn((t: DevTimeOfDay) => {
      timeOfDay = t;
    }),
    setWeather: vi.fn((w: DevWeatherMode) => {
      weather = w;
    }),
    setDayCycle: vi.fn((_enabled: boolean, pace?: DevDiurnalPace) => {
      if (pace) diurnalPace = pace;
    }),
    advanceTimePhase: vi.fn(),
    triggerPhenomenon: vi.fn(),
    triggerBiomeMoment: vi.fn(),
    triggerStillnessEncounter: vi.fn(),
    getTeleportTargets: vi.fn(() => [
      {
        id: 'biome:lotus_basin',
        label: 'Lotus Basin',
        category: 'biome' as const,
        x: 402,
        z: 268,
        cx: 2,
        cz: 1,
      },
      {
        id: 'biome:lantern_cove',
        label: 'Lantern Cove',
        category: 'biome' as const,
        x: 100,
        z: 100,
        cx: 0,
        cz: 0,
      },
      {
        id: 'pier:1,1',
        label: 'Outpost Pier (1, 1)',
        category: 'pier' as const,
        x: 250,
        z: 250,
        cx: 1,
        cz: 1,
        meta: 'Sundial',
      },
    ]),
    teleportTo: vi.fn(),
    teleportToChunk: vi.fn(),
    teleportToNearestUnlitShrine: vi.fn(() => true),
    getVars: vi.fn(() => vars),
    resetVarGroup: vi.fn(),
    resetAllVars: vi.fn(),
    exportOverridesJson: vi.fn(() => '{"physics.thrustMul":2}'),
    setPaused: vi.fn((p: boolean) => {
      paused = p;
    }),
    stepOnce: vi.fn(),
    setTimeScale: vi.fn(),
    getOverlayFlags: vi.fn(() => ({ ...flags })),
    setOverlayFlag: vi.fn((key: keyof DevOverlayFlags, enabled: boolean) => {
      flags[key] = enabled;
    }),
    getTelemetry: vi.fn(
      (): DevTelemetrySnapshot => ({
        fps: 60,
        frameMsAvg: 16.6,
        frameMsP95: 17.1,
        simSteps: paused ? 0 : 1,
        rendererType: 'WebGL2',
        boatX: 12,
        boatZ: 34,
        chunkX: 0,
        chunkZ: 0,
        speed: 1.5,
        headingDeg: 45,
        craft,
        activeBiomeId,
        cameraZoom: 1,
        activeChunks: 9,
        colliderCount: 4,
        timeOfDay,
        weather,
        dayCycleEnabled,
        diurnalPace,
        paused,
        timeScale: 1,
        scenarioPhase: 'IDLE',
        activeSpotlight: null,
      }),
    ),
    getToolFlags: vi.fn(() => ({ ...tools })),
    setToolUnlocked: vi.fn((key: string, unlocked: boolean) => {
      tools[key] = unlocked;
    }),
    unlockAllTools: vi.fn(),
    refillWishLanterns: vi.fn(),
    lightNearestShrine: vi.fn(() => true),
    lightBiomeShrines: vi.fn(),
    lightAllSanctuaries: vi.fn(),
    revealFullChart: vi.fn(),
    toggleQuietLaunchUnlock: vi.fn(),
    setCraft: vi.fn((next: 'skiff' | 'quiet_launch') => {
      craft = next;
    }),
    exportSaveJson: vi.fn(() => '{"version":1}'),
    importSaveJson: vi.fn(() => ({ ok: true })),
    saveQuickSlot: vi.fn(),
    loadQuickSlot: vi.fn(() => false),
    resetToFreshRun1: vi.fn(),
  } satisfies DevBridge;

  return {
    bridge,
    state: {
      getThrust: () => thrustMul,
      getNoclip: () => noclip,
      getMode: () => mode,
      setTimeExternal: (t: DevTimeOfDay) => {
        timeOfDay = t;
      },
      setWeatherExternal: (w: DevWeatherMode) => {
        weather = w;
      },
      setDayCycleExternal: (enabled: boolean, pace: DevDiurnalPace) => {
        dayCycleEnabled = enabled;
        diurnalPace = pace;
      },
      setBiomeExternal: (biomeId: string) => {
        activeBiomeId = biomeId;
      },
      setPausedExternal: (next: boolean) => {
        paused = next;
      },
    },
  };
}

function clickButton(root: ParentNode, text: string): void {
  const btn = Array.from(root.querySelectorAll('button')).find((b) => b.textContent === text);
  if (!btn) throw new Error(`Button not found: ${text}`);
  btn.click();
}

function selectTab(root: ParentNode, tab: string): void {
  const btn = root.querySelector<HTMLButtonElement>(`.dev-tab-btn[data-tab="${tab}"]`);
  if (!btn) throw new Error(`Tab not found: ${tab}`);
  btn.click();
}

function inputEvent(el: HTMLElement, type: 'input' | 'change'): void {
  el.dispatchEvent(new Event(type, { bubbles: true }));
}

describe('DevPanelView', () => {
  beforeEach(() => {
    if (!window.localStorage) installMemoryStorage();
    window.localStorage.clear();
  });

  it('mounts an isolated LTR panel, opens with autoOpen, toggles, and persists prefs', () => {
    window.localStorage.clear();
    const { bridge } = createMockBridge();
    const view = new DevPanelView(bridge, true);
    const root = document.querySelector<HTMLElement>('[data-dev-panel]');
    expect(root).not.toBeNull();
    if (!root) return;
    expect(root.getAttribute('dir')).toBe('ltr');
    const drawer = root.querySelector<HTMLElement>('.dev-panel-drawer');
    expect(drawer?.hidden).toBe(false);
    expect(root.querySelector<HTMLElement>('.dev-panel-pill')?.hidden).toBe(true);

    view.toggle();
    expect(drawer?.hidden).toBe(true);
    expect(root.querySelector<HTMLElement>('.dev-panel-pill')?.hidden).toBe(false);
    const stored = JSON.parse(window.localStorage.getItem('stillwater:dev:panel:v1') ?? '{}');
    expect(stored.open).toBe(false);

    view.dispose();
    expect(document.querySelector('[data-dev-panel]')).toBeNull();
  });

  it('supports dragging and persists the floating position', () => {
    window.localStorage.clear();
    const { bridge } = createMockBridge();
    const view = new DevPanelView(bridge, true);
    const root = document.querySelector<HTMLElement>('[data-dev-panel]');
    const header = root?.querySelector<HTMLElement>('.dev-panel-header');
    if (!root || !header) throw new Error('panel missing');

    const before = root.getBoundingClientRect();
    header.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        pointerId: 7,
        pointerType: 'mouse',
        button: 0,
        clientX: before.left + 20,
        clientY: before.top + 10,
      }),
    );
    header.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        pointerId: 7,
        pointerType: 'mouse',
        button: 0,
        clientX: before.left + 120,
        clientY: before.top + 70,
      }),
    );
    header.dispatchEvent(
      new PointerEvent('pointerup', {
        bubbles: true,
        pointerId: 7,
        pointerType: 'mouse',
        button: 0,
        clientX: before.left + 120,
        clientY: before.top + 70,
      }),
    );

    const stored = JSON.parse(window.localStorage.getItem('stillwater:dev:panel:v1') ?? '{}');
    expect(stored.position).toEqual({ x: expect.any(Number), y: expect.any(Number) });
    expect(root.style.left).not.toBe('');
    expect(root.style.top).not.toBe('');
    view.dispose();
  });

  it('stops pointerdown and wheel propagation at the panel root', () => {
    window.localStorage.clear();
    const { bridge } = createMockBridge();
    const view = new DevPanelView(bridge, true);
    const root = document.querySelector<HTMLElement>('[data-dev-panel]');
    if (!root) throw new Error('panel missing');
    const bubble = vi.fn();
    document.body.addEventListener('pointerdown', bubble);
    document.body.addEventListener('wheel', bubble);
    root
      .querySelector('.dev-panel-pill')
      ?.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    root.querySelector('.dev-panel-body')?.dispatchEvent(new Event('wheel', { bubbles: true }));
    expect(bubble).not.toHaveBeenCalled();
    document.body.removeEventListener('pointerdown', bubble);
    document.body.removeEventListener('wheel', bubble);
    view.dispose();
  });

  it('drives World, Teleport, Vars, Debug, and State controls through the bridge', () => {
    window.localStorage.clear();
    const { bridge, state } = createMockBridge();
    const view = new DevPanelView(bridge, true);
    const root = document.querySelector<HTMLElement>('[data-dev-panel]');
    if (!root) throw new Error('panel missing');

    // World
    clickButton(root, 'dawn');
    expect(bridge.setTime).toHaveBeenCalledWith('dawn', true);
    clickButton(root, 'rain');
    expect(bridge.setWeather).toHaveBeenCalledWith('rain');
    clickButton(root, 'Next Phase');
    expect(bridge.advanceTimePhase).toHaveBeenCalled();
    const phenSelect = root.querySelector<HTMLSelectElement>(
      'select[aria-label="Global phenomenon"]',
    );
    if (!phenSelect) throw new Error('phenomenon select missing');
    phenSelect.value = 'lantern tide';
    inputEvent(phenSelect, 'change');
    clickButton(root, 'Trigger Phenomenon');
    expect(bridge.triggerPhenomenon).toHaveBeenCalledWith('lantern_tide');
    expect(
      root.querySelector<HTMLSelectElement>('select[aria-label="Global phenomenon"]')?.value,
    ).toBe('lantern tide');
    const momentSelect = root.querySelector<HTMLSelectElement>('select[aria-label="Biome moment"]');
    if (!momentSelect) throw new Error('moment select missing');
    momentSelect.value = 'tidal resonance';
    inputEvent(momentSelect, 'change');
    clickButton(root, 'Trigger Biome Moment');
    expect(bridge.triggerBiomeMoment).toHaveBeenCalledWith('tidal_resonance');
    expect(root.querySelector<HTMLSelectElement>('select[aria-label="Biome moment"]')?.value).toBe(
      'tidal resonance',
    );
    clickButton(root, 'golden koi');
    expect(bridge.triggerStillnessEncounter).toHaveBeenCalledWith('golden_koi');

    // Teleport
    selectTab(root, 'teleport');
    const filter = root.querySelector<HTMLInputElement>('input[type="search"]');
    if (!filter) throw new Error('filter missing');
    filter.value = 'Lotus';
    inputEvent(filter, 'input');
    const items = root.querySelectorAll<HTMLButtonElement>('.dev-list-item');
    expect(items.length).toBe(1);
    items[0].click();
    expect(bridge.teleportTo).toHaveBeenCalledWith(402, 268);
    clickButton(root, 'Pick on Pond');
    expect(bridge.setPickTeleportMode).toHaveBeenCalledWith(true);
    expect(root.textContent).toContain('Pick on Pond: ON');
    const xInput = root.querySelector<HTMLInputElement>('input[placeholder="x"]');
    const zInput = root.querySelector<HTMLInputElement>('input[placeholder="z"]');
    const xyForm = xInput?.closest('form');
    if (!xInput || !zInput || !xyForm) throw new Error('coordinate form missing');
    xInput.value = '500';
    zInput.value = '-260';
    xyForm.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(bridge.teleportTo).toHaveBeenCalledWith(500, -260);

    // Vars
    selectTab(root, 'vars');
    const range = root.querySelector<HTMLInputElement>(
      'input[type="range"][aria-label="Thrust Multiplier"]',
    );
    if (!range) throw new Error('thrust slider missing');
    range.value = '2.5';
    inputEvent(range, 'input');
    expect(state.getThrust()).toBe(2.5);
    range.dispatchEvent(new Event('dblclick', { bubbles: true }));
    expect(state.getThrust()).toBe(1);
    const noclipRow = Array.from(root.querySelectorAll('label')).find((l) =>
      l.textContent?.includes('Noclip'),
    );
    const noclipCb = noclipRow?.querySelector<HTMLInputElement>('input[type="checkbox"]');
    if (!noclipCb) throw new Error('noclip checkbox missing');
    noclipCb.checked = true;
    inputEvent(noclipCb, 'change');
    expect(state.getNoclip()).toBe(true);
    const select = root.querySelector<HTMLSelectElement>('select.dev-select');
    if (!select) throw new Error('var select missing');
    select.value = 'bright';
    inputEvent(select, 'change');
    expect(state.getMode()).toBe('bright');
    const resetPhysics = root.querySelector<HTMLButtonElement>(
      'button[title="Reset PHYSICS group"]',
    );
    resetPhysics?.click();
    expect(bridge.resetVarGroup).toHaveBeenCalledWith('Physics');
    clickButton(root, 'Reset All');
    expect(bridge.resetAllVars).toHaveBeenCalled();

    // Debug
    selectTab(root, 'debug');
    clickButton(root, 'Pause');
    expect(bridge.setPaused).toHaveBeenCalledWith(true);
    expect(root.querySelector('.dev-panel-body')?.textContent).toContain('Resume');
    clickButton(root, 'Step +1f');
    expect(bridge.stepOnce).toHaveBeenCalled();
    const chunkGrid = root.querySelector<HTMLElement>('.dev-check-row');
    const chunkCb = chunkGrid?.querySelector<HTMLInputElement>('input');
    if (!chunkCb) throw new Error('overlay checkbox missing');
    chunkCb.checked = true;
    inputEvent(chunkCb, 'change');
    expect(bridge.setOverlayFlag).toHaveBeenCalledWith('chunkGrid', true);
    const ts = root.querySelector<HTMLInputElement>('input[type="range"][aria-label="Time Scale"]');
    if (!ts) throw new Error('time scale slider missing');
    ts.value = '2';
    inputEvent(ts, 'input');
    expect(bridge.setTimeScale).toHaveBeenCalledWith(2);
    expect(root.querySelector('.dev-telemetry-grid')?.textContent).toContain('60');

    // State
    selectTab(root, 'state');
    const toolRow = Array.from(root.querySelectorAll('label')).find((l) =>
      l.textContent?.includes('waterBell'),
    );
    const toolCb = toolRow?.querySelector<HTMLInputElement>('input');
    if (!toolCb) throw new Error('tool checkbox missing');
    toolCb.checked = true;
    inputEvent(toolCb, 'change');
    expect(bridge.setToolUnlocked).toHaveBeenCalledWith('waterBell', true);
    clickButton(root, 'Unlock All');
    expect(bridge.unlockAllTools).toHaveBeenCalled();
    clickButton(root, 'Refill Lanterns');
    expect(bridge.refillWishLanterns).toHaveBeenCalled();
    clickButton(root, 'Light Shrine');
    expect(bridge.lightNearestShrine).toHaveBeenCalled();
    clickButton(root, 'Light Biome Shrines');
    expect(bridge.lightBiomeShrines).toHaveBeenCalled();
    clickButton(root, 'Light All Shrines');
    expect(bridge.lightAllSanctuaries).toHaveBeenCalled();
    clickButton(root, 'Reveal Chart');
    expect(bridge.revealFullChart).toHaveBeenCalled();
    clickButton(root, 'quiet_launch');
    expect(bridge.setCraft).toHaveBeenCalledWith('quiet_launch');
    clickButton(root, 'Toggle Quiet Launch Unlock');
    expect(bridge.toggleQuietLaunchUnlock).toHaveBeenCalled();
    clickButton(root, 'Save Slot 2');
    expect(bridge.saveQuickSlot).toHaveBeenCalledWith(2);
    clickButton(root, 'Load Slot 2');
    expect(bridge.loadQuickSlot).toHaveBeenCalledWith(2);
    expect(root.textContent).toContain('Quick slot 2 is empty');
    clickButton(root, 'Export Save JSON');
    expect(bridge.exportSaveJson).toHaveBeenCalled();
    const area = root.querySelector<HTMLTextAreaElement>('textarea.dev-textarea');
    if (!area) throw new Error('save textarea missing');
    area.value = '{"version":1}';
    clickButton(root, 'Import Save JSON');
    expect(bridge.importSaveJson).toHaveBeenCalledWith('{"version":1}');
    clickButton(root, 'Fresh Run-1');
    expect(bridge.resetToFreshRun1).toHaveBeenCalled();

    view.dispose();
  });

  it('restores persisted dock side, active tab, and overlay flags', () => {
    window.localStorage.clear();
    window.localStorage.setItem(
      'stillwater:dev:panel:v1',
      JSON.stringify({
        open: true,
        position: { x: 64, y: 48 },
        activeTab: 'debug',
        overlayFlags: { chunkGrid: true, colliders: false },
      }),
    );
    const { bridge } = createMockBridge();
    const view = new DevPanelView(bridge, false);
    expect(bridge.setOverlayFlag).toHaveBeenCalledWith('chunkGrid', true);
    expect(bridge.setOverlayFlag).toHaveBeenCalledWith('colliders', false);
    const root = document.querySelector<HTMLElement>('[data-dev-panel]');
    if (!root) throw new Error('panel missing');
    expect(root.classList.contains('is-floating')).toBe(true);
    expect(root.style.left).toBe('64px');
    expect(root.style.top).toBe('48px');
    expect(root.querySelector('.dev-tab-btn.is-active')?.textContent).toBe('Debug');
    expect(root.querySelector<HTMLElement>('.dev-panel-drawer')?.hidden).toBe(false);
    const chunkGridRow = Array.from(root.querySelectorAll('label')).find(
      (l) => l.textContent === 'chunkGrid',
    );
    expect(chunkGridRow?.querySelector<HTMLInputElement>('input')?.checked).toBe(true);
    view.dispose();
    window.localStorage.clear();
  });

  it('syncs World tab controls when time, weather, day cycle, or pace change externally', () => {
    vi.useFakeTimers();
    try {
      const { bridge, state } = createMockBridge();
      const view = new DevPanelView(bridge, true);
      const root = document.querySelector<HTMLElement>('[data-dev-panel]');
      if (!root) throw new Error('panel missing');

      state.setTimeExternal('midnight');
      state.setWeatherExternal('mist');
      state.setDayCycleExternal(true, 'deep');
      vi.advanceTimersByTime(100);

      const timeActive = Array.from(root.querySelectorAll<HTMLButtonElement>('.dev-pill-btn'))
        .filter((b) => ['dawn', 'jade', 'dusk', 'midnight'].includes(b.textContent ?? ''))
        .find((b) => b.classList.contains('is-active'));
      expect(timeActive?.textContent).toBe('midnight');

      const weatherActive = Array.from(root.querySelectorAll<HTMLButtonElement>('.dev-pill-btn'))
        .filter((b) => ['still', 'breeze', 'mist', 'rain'].includes(b.textContent ?? ''))
        .find((b) => b.classList.contains('is-active'));
      expect(weatherActive?.textContent).toBe('mist');

      const dayCycleLabel = Array.from(root.querySelectorAll('label')).find((l) =>
        l.textContent?.includes('Day Cycle'),
      );
      expect(dayCycleLabel?.querySelector<HTMLInputElement>('input')?.checked).toBe(true);

      const paceSelect = Array.from(
        root.querySelectorAll<HTMLSelectElement>('select.dev-select'),
      )[0];
      expect(paceSelect?.value).toBe('deep');

      // Do not fight user focus on the pace select while they are interacting with it.
      paceSelect.focus();
      state.setDayCycleExternal(false, 'swift');
      vi.advanceTimersByTime(100);
      expect(dayCycleLabel?.querySelector<HTMLInputElement>('input')?.checked).toBe(false);
      expect(paceSelect.value).toBe('deep');

      paceSelect.blur();
      vi.advanceTimersByTime(100);
      expect(paceSelect.value).toBe('swift');

      // Switching away clears World control refs without throwing on telemetry ticks.
      selectTab(root, 'debug');
      vi.advanceTimersByTime(100);

      view.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('reports accurate biome-moment toast for same-biome vs traveled triggers', () => {
    const { bridge, state } = createMockBridge();
    bridge.triggerBiomeMoment.mockImplementation((id: string) => {
      if (id === 'echoing_ring') {
        state.setTimeExternal('midnight');
        state.setWeatherExternal('mist');
      } else if (id === 'tidal_resonance') {
        state.setTimeExternal('midnight');
        state.setWeatherExternal('still');
        state.setBiomeExternal('moonlit_inlet');
      }
    });

    const view = new DevPanelView(bridge, true);
    const root = document.querySelector<HTMLElement>('[data-dev-panel]');
    if (!root) throw new Error('panel missing');

    const momentSelect = root.querySelector<HTMLSelectElement>('select[aria-label="Biome moment"]');
    if (!momentSelect) throw new Error('moment select missing');

    momentSelect.value = 'echoing ring';
    inputEvent(momentSelect, 'change');
    clickButton(root, 'Trigger Biome Moment');
    const toast = root.querySelector<HTMLElement>('.dev-toast');
    expect(toast?.textContent).toBe('Triggered echoing ring · midnight/mist');

    const momentSelect2 = root.querySelector<HTMLSelectElement>(
      'select[aria-label="Biome moment"]',
    );
    if (!momentSelect2) throw new Error('moment select missing after rerender');
    momentSelect2.value = 'tidal resonance';
    inputEvent(momentSelect2, 'change');
    clickButton(root, 'Trigger Biome Moment');
    expect(toast?.textContent).toBe(
      'Triggered tidal resonance · midnight/still · traveled to moonlit inlet',
    );

    view.dispose();
  });

  it('renders PAUSED in a dedicated non-truncating header badge outside status ellipsis', () => {
    vi.useFakeTimers();
    try {
      const { bridge, state } = createMockBridge();
      const view = new DevPanelView(bridge, true);
      const root = document.querySelector<HTMLElement>('[data-dev-panel]');
      if (!root) throw new Error('panel missing');

      const status = root.querySelector<HTMLElement>('.dev-panel-status');
      const pausedBadge = root.querySelector<HTMLElement>('.dev-paused-badge');
      expect(status).not.toBeNull();
      expect(pausedBadge).not.toBeNull();
      expect(pausedBadge?.hidden).toBe(true);
      expect(status?.contains(pausedBadge as Node)).toBe(false);

      state.setBiomeExternal('whispering_reeds');
      state.setPausedExternal(true);
      vi.advanceTimersByTime(100);

      expect(pausedBadge?.hidden).toBe(false);
      expect(pausedBadge?.textContent).toBe('PAUSED');
      expect(status?.textContent).toBe('60 FPS | (0,0) whispering_reeds');
      expect(status?.textContent).not.toContain('PAUSED');

      view.dispose();
    } finally {
      vi.useRealTimers();
    }
  });
});
