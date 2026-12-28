import { BIOME_MOMENTS, GLOBAL_PHENOMENA, type ScenarioId } from '@/content/scenarios';
import {
  SCENARIO_VISUAL_PROFILES,
  ScenarioSpotlightSystem,
  computeSpotlightIntensity,
  getScenarioVisualProfile,
} from '@/render/vfx/scenarioSpotlights';
import { Texture } from 'pixi.js';
import { describe, expect, it } from 'vitest';

const ALL_SCENARIO_IDS: ScenarioId[] = [
  ...GLOBAL_PHENOMENA.map((p) => p.id),
  ...Object.values(BIOME_MOMENTS).map((m) => m.id),
];

describe('SCENARIO_VISUAL_PROFILES', () => {
  it('defines a distinct watercolor-soft visual profile for all 6 global phenomena and 10 biome moments', () => {
    expect(ALL_SCENARIO_IDS).toHaveLength(16);
    expect(Object.keys(SCENARIO_VISUAL_PROFILES).sort()).toEqual([...ALL_SCENARIO_IDS].sort());

    const signatures = new Set<string>();
    for (const id of ALL_SCENARIO_IDS) {
      const p = getScenarioVisualProfile(id);
      expect(p.id).toBe(id);
      const hasEffect =
        p.ringPattern !== 'none' ||
        p.motePattern !== 'none' ||
        p.streakPattern !== 'none' ||
        p.mistBankCount > 0 ||
        p.starGlintCount > 0;
      expect(hasEffect).toBe(true);

      const sig = JSON.stringify({
        primaryColor: p.primaryColor,
        secondaryColor: p.secondaryColor,
        ringPattern: p.ringPattern,
        motePattern: p.motePattern,
        streakPattern: p.streakPattern,
        mistBankCount: p.mistBankCount,
        starGlintCount: p.starGlintCount,
      });
      signatures.add(sig);
    }
    expect(signatures.size).toBe(16);
  });
});

describe('computeSpotlightIntensity', () => {
  const spot = {
    id: 'echoing_ring' as const,
    kind: 'biome_moment' as const,
    biomeId: 'lantern_cove' as const,
    resonant: true,
  };

  it('returns 0 when spotlight is null or phase is IDLE/COOLDOWN', () => {
    expect(computeSpotlightIntensity(null, 'ACTIVE', 5)).toBe(0);
    expect(computeSpotlightIntensity(spot, 'IDLE', 2)).toBe(0);
    expect(computeSpotlightIntensity(spot, 'COOLDOWN', 10)).toBe(0);
  });

  it('ramps smoothly from 0 -> 0.55 during PRIMING', () => {
    expect(computeSpotlightIntensity(spot, 'PRIMING', 0)).toBe(0);
    const mid = computeSpotlightIntensity(spot, 'PRIMING', 2);
    expect(mid).toBeCloseTo(0.275, 5);
    expect(computeSpotlightIntensity(spot, 'PRIMING', 4)).toBeCloseTo(0.55, 5);
    expect(computeSpotlightIntensity(spot, 'PRIMING', 10)).toBeCloseTo(0.55, 5);
  });

  it('holds calm peak 1.0 during ACTIVE and fades 1.0 -> 0 during RESOLVING', () => {
    expect(computeSpotlightIntensity(spot, 'ACTIVE', 0)).toBe(1.0);
    expect(computeSpotlightIntensity(spot, 'ACTIVE', 14)).toBe(1.0);
    expect(computeSpotlightIntensity(spot, 'RESOLVING', 0)).toBe(1.0);
    const mid = computeSpotlightIntensity(spot, 'RESOLVING', 1.25);
    expect(mid).toBeCloseTo(0.5, 5);
    expect(computeSpotlightIntensity(spot, 'RESOLVING', 2.5)).toBe(0);
    expect(computeSpotlightIntensity(spot, 'RESOLVING', 5)).toBe(0);
  });
});

describe('ScenarioSpotlightSystem lifecycle & zero-work gating', () => {
  it('stays inactive and performs zero work during IDLE and COOLDOWN', () => {
    const sys = new ScenarioSpotlightSystem(Texture.WHITE);
    sys.updateAndRender({
      dt: 0.016,
      nowSec: 1,
      boatX: 0,
      boatZ: 0,
      camX: 0,
      camZ: 0,
      worldViewW: 1280,
      worldViewH: 720,
      input: {
        spotlight: { id: 'lantern_tide', kind: 'phenomenon', biomeId: null, resonant: true },
        phase: 'IDLE',
        phaseElapsed: 0,
      },
    });
    expect(sys.isActive()).toBe(false);
    expect(sys.getDisplayIntensity()).toBe(0);
    sys.dispose();
  });

  it('activates cleanly for ACTIVE spotlight, supports shiftOrigin, clears on COOLDOWN, and disposes safely', () => {
    const sys = new ScenarioSpotlightSystem(Texture.WHITE);
    for (let i = 0; i < 6; i++) {
      sys.updateAndRender({
        dt: 0.12,
        nowSec: i * 0.12,
        boatX: 100,
        boatZ: 50,
        camX: 100,
        camZ: 50,
        worldViewW: 1280,
        worldViewH: 720,
        input: {
          spotlight: { id: 'silver_mist_veil', kind: 'phenomenon', biomeId: null, resonant: true },
          phase: 'ACTIVE',
          phaseElapsed: i * 0.12,
        },
      });
    }
    expect(sys.isActive()).toBe(true);
    expect(sys.getActiveScenarioId()).toBe('silver_mist_veil');
    expect(sys.getDisplayIntensity()).toBeGreaterThan(0.95);

    sys.shiftOrigin(-2048, 0);
    expect(sys.isActive()).toBe(true);

    // Fade back to zero during COOLDOWN
    for (let i = 0; i < 40; i++) {
      sys.updateAndRender({
        dt: 0.2,
        nowSec: 2 + i * 0.2,
        boatX: -1948,
        boatZ: 50,
        camX: -1948,
        camZ: 50,
        worldViewW: 1280,
        worldViewH: 720,
        input: {
          spotlight: null,
          phase: 'COOLDOWN',
          phaseElapsed: i * 0.2,
        },
      });
    }
    expect(sys.isActive()).toBe(false);
    expect(sys.getDisplayIntensity()).toBe(0);
    sys.dispose();
  });
});
