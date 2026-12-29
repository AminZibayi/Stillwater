import { Container, Texture } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';
import type { EddySystem } from './eddies';
import { LanternGlowSystem } from './lanternGlow';
import type { RippleSystem } from './ripples';

function createSystem() {
  const convergenceLayer = new Container();
  const screenMoteLayer = new Container();
  const waterStampLayer = new Container();
  const spawnSoftWaterRing = vi.fn();
  const spawnRipple = vi.fn();
  const spawnConvergencePetals = vi.fn();

  const system = new LanternGlowSystem({
    glowTex: Texture.EMPTY,
    convergenceLayer,
    screenMoteLayer,
    waterStampLayer,
    ripples: { spawnSoftWaterRing, spawnRipple } as unknown as RippleSystem,
    eddies: { spawnConvergencePetals } as unknown as EddySystem,
  });

  return { system, convergenceLayer, spawnSoftWaterRing, spawnConvergencePetals };
}

describe('LanternGlowSystem daylight gating', () => {
  it('suppresses bell and convergence firefly motes in daylight while keeping water rings and petals', () => {
    const { system, convergenceLayer, spawnSoftWaterRing, spawnConvergencePetals } = createSystem();

    system.setDaylight(true);
    system.spawnDirectionalBellMotes(0, 0, 200, 0);
    system.spawnConvergenceWave(0, 0);

    expect(convergenceLayer.children).toHaveLength(0);
    expect(spawnSoftWaterRing).toHaveBeenCalledTimes(5); // 5 convergence rings (bell wave is in GPU water shader)
    expect(spawnConvergencePetals).toHaveBeenCalledTimes(1);
  });

  it('spawns motes at dusk/midnight and hides them immediately when switching to daylight', () => {
    const { system, convergenceLayer } = createSystem();

    system.setDaylight(false);
    system.spawnDirectionalBellMotes(0, 0, 200, 0);
    system.spawnConvergenceWave(0, 0);

    expect(convergenceLayer.children).toHaveLength(31); // 3 bell motes + 28 convergence motes

    system.updateBellMotes(0.5, 1.0, 0);
    system.updateConvergenceMotes(0.5, 1.0);
    expect(convergenceLayer.children.some((c) => c.visible && c.alpha > 0)).toBe(true);

    system.setDaylight(true);
    system.updateBellMotes(0.1, 1.1, 1);
    system.updateConvergenceMotes(0.1, 1.1);
    expect(convergenceLayer.children.every((c) => !c.visible && c.alpha === 0)).toBe(true);
  });
});
