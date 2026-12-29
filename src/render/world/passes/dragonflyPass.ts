import { rgbToHex } from '@/content/palettes';
import { worldToIso } from '@/core/iso';
import { clamp } from '@/core/math';
import { drawFlyingHeron } from '@/render/world/proceduralArt';
import type { Dragonfly, PondChunk } from '@/render/world/worldTypes';
import { Container, Graphics } from 'pixi.js';
import type { WorldPassContext } from './passContext';

const INK = 0x10161b;
const SHADOW = 0x060b10;

export interface AmbientBird {
  x: number;
  z: number;
  vx: number;
  vz: number;
  alt: number;
  phase: number;
  scale: number;
  container: Container;
  gfx: Graphics;
}

/** Serene high-altitude ambient pond egrets soaring gently across the sky. */
export function createAmbientBirds(): AmbientBird[] {
  return [
    {
      x: -340,
      z: -260,
      vx: 34,
      vz: 9,
      alt: 118,
      phase: 0.4,
      scale: 0.78,
      container: new Container(),
      gfx: new Graphics(),
    },
    {
      x: 420,
      z: 210,
      vx: -30,
      vz: -11,
      alt: 136,
      phase: 2.7,
      scale: 0.72,
      container: new Container(),
      gfx: new Graphics(),
    },
  ];
}

/** Guides the nearest free dragonfly to perch smoothly on the boat's bow during stillness. */
export function triggerStillnessDragonfly(
  chunks: Map<string, PondChunk>,
  boatX: number,
  boatZ: number,
  boatFacing: number,
): boolean {
  const bowX = boatX + boatFacing * 40;
  const bowZ = boatZ - 2;
  for (const ch of chunks.values()) {
    for (const df of ch.dragonflies) {
      if (df.state === 'perched') return false;
    }
  }
  let nearest: Dragonfly | null = null;
  let bestDist = 420;
  for (const ch of chunks.values()) {
    for (const df of ch.dragonflies) {
      const d = Math.hypot(df.x - bowX, df.z - bowZ);
      if (d < bestDist) {
        bestDist = d;
        nearest = df;
      }
    }
  }
  if (!nearest) return false;
  nearest.state = 'glide';
  nearest.landingPadIndex = -1;
  nearest.targetX = bowX;
  nearest.targetZ = bowZ;
  nearest.perchCooldown = 0;
  nearest.stateTimer = 5.0;
  return true;
}

/**
 * Independent non-clumping dragonflies with hover-dart-pause & single bow-perch
 * guard, plus the ambient egret fly-bys rendered on the air layer.
 */
export function updateDragonfliesAndBirds(
  ctx: WorldPassContext,
  chunks: Map<string, PondChunk>,
  g: Graphics,
  birds: AmbientBird[],
): void {
  const { dt, nowSec, boatX, boatZ, boatFacing, boatSpeed, motorActive, palette, sim } = ctx;
  g.clear();
  const dfHex = rgbToHex(palette.dragonfly);
  const bowX = boatX + boatFacing * 40;
  const bowZ = boatZ - 2;

  let anyPerched = false;
  for (const ch of chunks.values()) {
    if (ch.dragonflies.some((d) => d.state === 'perched')) {
      anyPerched = true;
      break;
    }
  }

  const cullX = 880;
  const cullZ = 720;

  for (const ch of chunks.values()) {
    for (const df of ch.dragonflies) {
      const resting = df.state === 'perched_pad' || df.state === 'perched';
      const result = sim.stepDragonfly(df, ch.pads, {
        dt,
        nowSec,
        boatX,
        boatZ,
        boatSpeed,
        bowX,
        bowZ,
        motorActive,
        anyPerched,
      });
      anyPerched = result.anyPerched;
      if (result.perchStarted) {
        sim.events.push({ kind: 'dragonflyPerched' });
      }

      if (Math.abs(df.x - boatX) > cullX || Math.abs(df.z - boatZ) > cullZ) continue;

      // Delicate water-ink dragonfly: low-altitude water shadow, 4 glinting wings & compound eyes
      const iso = worldToIso(df.x, df.z);
      const cx = iso.x;
      const cy = iso.y - df.h;
      const a = df.state === 'perched' ? -0.45 : df.angle;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const flap = resting ? 0 : Math.sin(df.wingPhase) * 0.22;

      // Soft surface shadow directly below low-flying dragonflies
      if (df.h < 38 && df.state !== 'perched') {
        const sScale = clamp(1 - df.h / 46, 0.2, 1);
        g.ellipse(iso.x, iso.y + 1.5, 4.4 * sScale, 1.8 * sScale).fill({
          color: SHADOW,
          alpha: 0.2 * sScale,
        });
      }

      // Draw two pairs of slender translucent teardrop wings swept back together
      const drawWing = (
        side: number,
        spread: number,
        len: number,
        wid: number,
        attach: number,
        glint: boolean,
      ): void => {
        const wa = a + Math.PI + side * (spread + flap);
        const wca = Math.cos(wa);
        const wsa = Math.sin(wa);
        const ox = cx + ca * attach;
        const oy = cy + sa * attach;
        const wx = ox + wca * (len * 0.92);
        const wy = oy + wsa * (len * 0.92);
        const pts: number[] = [];
        for (let i = 0; i < 10; i++) {
          const t = (i / 10) * Math.PI * 2;
          const lx = Math.cos(t) * len;
          const ly = Math.sin(t) * wid;
          pts.push(wx + lx * wca - ly * wsa, wy + lx * wsa + ly * wca);
        }
        g.poly(pts, true)
          .fill({ color: dfHex, alpha: 0.16 })
          .stroke({ width: 0.95, color: dfHex, alpha: 0.85 });
        if (glint) {
          g.moveTo(ox + wca * 1.4, oy + wsa * 1.4)
            .lineTo(ox + wca * (len * 1.65), oy + wsa * (len * 1.65))
            .stroke({ width: 0.55, color: 0xffffff, alpha: 0.38, cap: 'round' });
        }
      };

      // Fore-wings (longer, sleekly angled back) & hind-wings (slightly shorter & tucked)
      drawWing(-1, resting ? 0.36 : 0.56, 5.4, 1.35, 1.8, true);
      drawWing(1, resting ? 0.36 : 0.56, 5.4, 1.35, 1.8, true);
      drawWing(-1, resting ? 0.18 : 0.32, 4.1, 1.05, 0.2, false);
      drawWing(1, resting ? 0.18 : 0.32, 4.1, 1.05, 0.2, false);

      // Dark hairline body contour for clean storybook readability against pink lotuses
      g.moveTo(cx - ca * 5.8, cy - sa * 5.8)
        .lineTo(cx + ca * 4.8, cy + sa * 4.8)
        .stroke({ width: 2.7, color: INK, alpha: 0.68, cap: 'round' });

      // Thin light-blue abdomen & fuller thorax at wing attachment
      g.moveTo(cx - ca * 5.8, cy - sa * 5.8)
        .lineTo(cx + ca * 4.8, cy + sa * 4.8)
        .stroke({ width: 1.55, color: dfHex, cap: 'round' });
      g.ellipse(cx + ca * 1.9, cy + sa * 1.9, 1.5, 1.15)
        .fill(dfHex)
        .stroke({ width: 0.7, color: INK, alpha: 0.72 });

      // Delicate abdomen segment ticks
      for (const seg of [-3.8, -1.8, 0.0]) {
        const sx = cx + ca * seg;
        const sy = cy + sa * seg;
        g.moveTo(sx - sa * 0.9, sy + ca * 0.9)
          .lineTo(sx + sa * 0.9, sy - ca * 0.9)
          .stroke({ width: 0.65, color: INK, alpha: 0.55 });
      }

      // Rounded head with subtle paired compound eyes
      const hx = cx + ca * 5.1;
      const hy = cy + sa * 5.1;
      g.circle(hx, hy, 1.35).fill(dfHex).stroke({ width: 0.75, color: INK, alpha: 0.78 });
      g.circle(hx - sa * 0.85, hy + ca * 0.85, 0.5).fill({ color: INK, alpha: 0.82 });
      g.circle(hx + sa * 0.85, hy - ca * 0.85, 0.5).fill({ color: INK, alpha: 0.82 });
    }
  }

  // Serene high-altitude ambient pond egrets soaring gently across the sky
  for (const bird of birds) {
    bird.x += bird.vx * dt;
    bird.z += (bird.vz + Math.sin(nowSec * 0.35 + bird.phase) * 4.5) * dt;
    // Softly recycle birds well outside the viewport so they appear periodically
    const relX = bird.x - boatX;
    const relZ = bird.z - boatZ;
    if (Math.abs(relX) > 1250 || Math.abs(relZ) > 950) {
      const dir = bird.vx >= 0 ? 1 : -1;
      bird.x = boatX - dir * 1050;
      bird.z = boatZ + Math.sin(nowSec * 0.7 + bird.phase) * 340;
    }
    if (Math.abs(bird.x - boatX) > cullX || Math.abs(bird.z - boatZ) > cullZ) {
      bird.container.visible = false;
      continue;
    }

    const iso = worldToIso(bird.x, bird.z);
    const dir = bird.vx >= 0 ? 1 : -1;
    const edgeFade =
      clamp((cullX - Math.abs(bird.x - boatX)) / 140, 0, 1) *
      clamp((cullZ - Math.abs(bird.z - boatZ)) / 120, 0, 1);
    const birdAlpha = 0.78 * edgeFade;
    bird.container.visible = birdAlpha > 0.02;
    if (birdAlpha > 0.02) {
      // High-altitude soarers render slightly smaller than the foreground boardwalk heron
      bird.container.position.set(iso.x, iso.y - bird.alt);
      bird.container.scale.set(bird.scale);
      bird.gfx.clear();
      drawFlyingHeron(bird.gfx, 0, 0, dir, nowSec * 0.85 + bird.phase, birdAlpha);
    }
  }
}
