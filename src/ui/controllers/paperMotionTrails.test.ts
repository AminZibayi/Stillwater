import { describe, expect, it } from 'vitest';
import {
  PAPER_TRAIL_ISO_SQUASH,
  PAPER_TRAIL_MAX_MOTES,
  PAPER_TRAIL_MAX_PATH_POINTS,
  PAPER_TRAIL_MAX_RIPPLES,
  PaperMotionTrailSystem,
} from './paperMotionTrails';

describe('PaperMotionTrailSystem', () => {
  it('enforces ring-buffer caps for path points, ripples, and motes', () => {
    const trails = new PaperMotionTrailSystem();
    trails.setPalette('dawn');

    for (let i = 0; i < 60; i++) {
      trails.pushPathPoint(i * 4, i * 2, 40, 'origami');
      trails.spawnRipple(i * 3, i * 3, 10, PAPER_TRAIL_ISO_SQUASH);
      trails.spawnLanternMote(i * 2, i * 2);
    }

    const counts = trails.getCounts();
    expect(counts.pathPoints).toBe(PAPER_TRAIL_MAX_PATH_POINTS);
    expect(counts.ripples).toBe(PAPER_TRAIL_MAX_RIPPLES);
    expect(counts.motes).toBe(PAPER_TRAIL_MAX_MOTES);
  });

  it('decays all particles to zero and clears cleanly', () => {
    const trails = new PaperMotionTrailSystem();
    trails.setPalette('midnight');
    trails.pushPathPoint(10, 10, 60, 'crumple');
    trails.spawnFiberBurst(20, 20, 12);
    trails.spawnArrivalHalo(100, 100);
    trails.spawnDraftStreak(30, 30, 0.5, 32);
    trails.spawnRipple(40, 40, 12);

    expect(trails.hasActiveParticles()).toBe(true);

    for (let i = 0; i < 30; i++) {
      trails.update(60);
    }
    expect(trails.hasActiveParticles()).toBe(false);

    trails.spawnArrivalHalo(50, 50);
    expect(trails.hasActiveParticles()).toBe(true);
    trails.clear();
    expect(trails.hasActiveParticles()).toBe(false);
  });
});
