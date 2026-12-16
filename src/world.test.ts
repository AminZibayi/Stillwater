import { describe, expect, it } from 'vitest';
import { BOATHOUSE_LAYOUT, SIGNATURE_PROP_PHYSICS } from './world';

const BOAT_RADIUS = 34;

describe('World Pier Layout & Signature Prop Physics Contracts', () => {
  it('marks floating and passable props as non-blocking (solid: false)', () => {
    expect(SIGNATURE_PROP_PHYSICS.giant_lotus_altar.solid).toBe(false);
    expect(SIGNATURE_PROP_PHYSICS.bell_buoy.solid).toBe(false);
    expect(SIGNATURE_PROP_PHYSICS.wind_chime_post.solid).toBe(false);
  });

  it('anchors the weeping willow trunk to the side so the canopy cove stays open for rowing', () => {
    const willow = SIGNATURE_PROP_PHYSICS.willow_canopy;
    expect(willow.solid).toBe(true);
    const trunkDistFromCove = Math.hypot(willow.trunkOffsetX ?? 0, willow.trunkOffsetZ ?? 0);
    expect(trunkDistFromCove).toBeGreaterThan(willow.colliderRadius + BOAT_RADIUS);
  });

  it('marks rigid stone/timber landmarks as solid with positive collider radii', () => {
    for (const type of [
      'shrine_plinth',
      'offering_rock',
      'ruined_boardwalk',
      'sun_cairn',
      'mirror_torii',
      'hollow_stump',
    ] as const) {
      expect(SIGNATURE_PROP_PHYSICS[type].solid).toBe(true);
      expect(SIGNATURE_PROP_PHYSICS[type].colliderRadius).toBeGreaterThan(0);
    }
  });

  it('leaves a navigable center channel between Mirror Torii pillars wider than the boat', () => {
    const torii = SIGNATURE_PROP_PHYSICS.mirror_torii;
    const offset = torii.pillarOffsetX ?? 0;
    const innerClearance = offset * 2 - torii.colliderRadius * 2;
    expect(innerClearance).toBeGreaterThan(BOAT_RADIUS * 2 + 20);
  });

  it('keeps Origin Boathouse colliders clear of spawn (0, 0) and accessible from its docking slip', () => {
    for (const col of BOATHOUSE_LAYOUT.colliders) {
      const distSpawn = Math.hypot(col.x, col.z);
      expect(distSpawn).toBeGreaterThan(col.r + BOAT_RADIUS + 60);

      const distSlip = Math.hypot(BOATHOUSE_LAYOUT.slipX - col.x, BOATHOUSE_LAYOUT.slipZ - col.z);
      expect(distSlip).toBeGreaterThan(col.r + BOAT_RADIUS);
    }

    const spawnToSlip = Math.hypot(BOATHOUSE_LAYOUT.slipX, BOATHOUSE_LAYOUT.slipZ);
    expect(spawnToSlip).toBeGreaterThan(BOATHOUSE_LAYOUT.slipRadius);
  });
});
