import { ISO_SQUASH, worldToIso } from '@/core/iso';
import { clamp, lerp } from '@/core/math';
import { wakeSampleStride } from '@/render/vfx/wake';
import { mixColor } from '@/render/world/proceduralArt';
import type { PondChunk } from '@/render/world/worldTypes';
import { pushPointOutsideSolids } from '@/sim/world/spatialRules';
import type { ChunkFloraState, WorldPassContext } from './passContext';

const INK = 0x10161b;
const SHADOW = 0x060b10;

/**
 * Hand-inked notched lily pads with curved radial veins, pointed cupped lotus
 * blossoms, and sculpted hunched pond frogs with blink/croak/tongue behavior.
 */
export function renderLilyPadsAndFrogs(
  ctx: WorldPassContext,
  ch: PondChunk,
  flora: ChunkFloraState,
): void {
  const { dt, nowSec, boatX, boatZ, wake, alertMul, cb, sim, isVisible, hex, solids } = ctx;
  const frogDark = mixColor(hex.frogHex, [16, 26, 18], 0.44);
  const frogHi = mixColor(hex.frogHex, [226, 238, 184], 0.38);
  const frogBelly = mixColor(hex.frogHex, [242, 236, 202], 0.58);
  const lotusHi = mixColor(hex.lotusInnerHex, [255, 246, 248], 0.45);

  for (const pad of ch.pads) {
    const px = pad.x + pad.ox;
    const pz = pad.z + pad.oz;
    const d = Math.hypot(boatX - px, boatZ - pz);
    const pushR = pad.r + 40;
    if (d < pushR && d > 0.1) {
      const f = (pushR - d) * 3.8;
      pad.vx += ((px - boatX) / d) * f * dt;
      pad.vz += ((pz - boatZ) / d) * f * dt;
      if (pad.frog?.present && !pad.frog.leaping && d < (pad.r + 52) * alertMul) {
        ctx.triggerFrogLeap(pad, px - boatX, pz - boatZ, cb);
      }
    }
    if (d < 240) {
      for (let i = 0; i < wake.length; i += wakeSampleStride) {
        const wk = wake[i];
        const spread = 10 + wk.age * (24 + wk.speed * 0.22);
        const wd = Math.hypot(px - wk.x, pz - wk.z);
        if (Math.abs(wd - spread) < 22 && wd > 1) {
          const push = (1 - wk.age / wk.maxAge) * clamp(wk.speed / 55, 0.2, 1.2) * 16;
          pad.vx += ((px - wk.x) / wd) * push * dt;
          pad.vz += ((pz - wk.z) / wd) * push * dt;
          break;
        }
      }
    }
    pad.vx += (-pad.ox * 5.2 - pad.vx * 3.4) * dt;
    pad.vz += (-pad.oz * 5.2 - pad.vz * 3.4) * dt;
    pad.ox += pad.vx * dt;
    pad.oz += pad.vz * dt;
    if (solids.length > 0) {
      const clamped = pushPointOutsideSolids(pad.x + pad.ox, pad.z + pad.oz, pad.r + 4, solids);
      if (clamped.pushed) {
        pad.ox = clamped.x - pad.x;
        pad.oz = clamped.z - pad.z;
        pad.vx *= 0.4;
        pad.vz *= 0.4;
      }
    }

    if (pad.frog) {
      const fg = pad.frog;
      if (fg.leaping) {
        fg.leapT += dt;
        if (fg.leapT >= fg.leapDur) {
          fg.leaping = false;
          fg.present = false;
          fg.returnTimer = 8.0 + sim.rng.next() * 5.0;
          sim.events.push({ kind: 'frogLeaped', x: fg.targetX, z: fg.targetZ });
        }
      } else if (!fg.present) {
        fg.returnTimer -= dt;
        if (fg.returnTimer <= 0) {
          fg.present = true;
        }
      } else {
        fg.blinkTimer -= dt;
        if (fg.blinkTimer < -0.14) fg.blinkTimer = 2.4 + sim.rng.next() * 4.5;
        fg.croakTimer -= dt;
        if (fg.croakTimer <= 0 && d < 360) {
          cb.onFrogCroak?.(px, pz);
          fg.croakTimer = 5.5 + sim.rng.next() * 8;
        }
        fg.eatCooldown = Math.max(0, fg.eatCooldown - dt);
        if (fg.tongueActive) {
          fg.tongueT += dt;
          if (fg.tongueT >= fg.tongueDur) {
            fg.tongueActive = false;
            fg.tongueT = 0;
          }
        } else if (fg.eatCooldown <= 0 && d < 480) {
          // Occasionally catch a nearby airborne dragonfly with a quick tongue flick
          for (let di = ch.dragonflies.length - 1; di >= 0; di--) {
            const df = ch.dragonflies[di];
            if (df.state === 'perched_pad' || df.state === 'perched') continue;
            const dfDist = Math.hypot(df.x - px, df.z - pz);
            if (dfDist < 68 && df.h < 28 && sim.rng.next() < dt * 0.55) {
              fg.tongueActive = true;
              fg.tongueT = 0;
              fg.tongueTargetX = df.x;
              fg.tongueTargetZ = df.z;
              fg.tongueTargetH = df.h;
              fg.eatCooldown = 10 + sim.rng.next() * 9;
              ch.dragonflies.splice(di, 1);
              cb.onFrogCroak?.(px, pz);
              break;
            }
          }
        }
      }
    }

    const vis = isVisible(px, pz);
    pad.container.visible = vis;
    if (!vis) continue;

    const iso = worldToIso(px, pz);
    pad.container.position.set(iso.x, iso.y);
    pad.container.zIndex = Math.round(pz);
    const g = pad.gfx;
    g.clear();

    // Soft submerged pad shadow
    g.ellipse(0.6, 2.7, pad.r * 1.05, pad.r * ISO_SQUASH * 1.05).fill({
      color: SHADOW,
      alpha: 0.27,
    });

    // Organic scalloped notched lily pad silhouette
    const notchA = pad.notchAngle;
    const gap = 0.26;
    g.moveTo(0, 0);
    for (let s = 0; s <= 18; s++) {
      const a = notchA + gap + ((Math.PI * 2 - gap * 2) * s) / 18;
      const wob = 1 + Math.sin(a * 3 + pad.r) * 0.035;
      g.lineTo(Math.cos(a) * pad.r * wob, Math.sin(a) * pad.r * ISO_SQUASH * wob);
    }
    g.closePath().fill(flora.chLilyHex).stroke({ width: 1.25, color: INK, join: 'round' });

    // Soft sunlit upper-left sheen & curved botanical radial veins
    g.ellipse(
      -pad.r * 0.16,
      -pad.r * ISO_SQUASH * 0.14,
      pad.r * 0.54,
      pad.r * ISO_SQUASH * 0.44,
    ).fill({ color: flora.chLilyHiHex, alpha: 0.36 });

    for (let v = 0; v < 5; v++) {
      const va = notchA + 0.85 + v * 1.08;
      const ex = Math.cos(va) * pad.r * 0.72;
      const ey = Math.sin(va) * pad.r * ISO_SQUASH * 0.72;
      const cx = Math.cos(va + 0.12) * pad.r * 0.38;
      const cy = Math.sin(va + 0.12) * pad.r * ISO_SQUASH * 0.38;
      g.moveTo(0, 0)
        .quadraticCurveTo(cx, cy, ex, ey)
        .stroke({ width: 0.8, color: hex.lilyDarkHex, alpha: 0.54, cap: 'round' });
    }
    g.circle(0, 0, 1.1).fill({ color: hex.lilyDarkHex, alpha: 0.55 });

    // Pointed, cupped hand-inked lotus blossom
    if (pad.hasLotus) {
      const drawLotusPetal = (
        cx: number,
        cy: number,
        ang: number,
        len: number,
        wid: number,
        lift: number,
        fillCol: number,
        strokeW: number,
      ): void => {
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const tipX = cx + ca * len;
        const tipY = cy + sa * len * ISO_SQUASH - lift;
        const midX = cx + ca * len * 0.52;
        const midY = cy + sa * len * 0.52 * ISO_SQUASH - lift * 0.38;
        const px1 = -sa * wid;
        const py1 = ca * wid * ISO_SQUASH;
        g.moveTo(cx, cy)
          .quadraticCurveTo(midX + px1, midY + py1, tipX, tipY)
          .quadraticCurveTo(midX - px1, midY - py1, cx, cy)
          .closePath()
          .fill(fillCol)
          .stroke({ width: strokeW, color: INK, join: 'round' });
      };

      // Soft petal cast shadow onto the pad
      g.ellipse(0.4, -1.4, 8.2, 4.5).fill({ color: SHADOW, alpha: 0.24 });

      // 6 pointed outer petals
      for (let p = 0; p < 6; p++) {
        const pa = (p / 6) * Math.PI * 2 + 0.22;
        drawLotusPetal(0, -2.5, pa, 9.4, 3.3, 1.3, flora.chLotusHex, 0.85);
      }
      // 5 upright cupped inner petals
      for (let p = 0; p < 5; p++) {
        const pa = (p / 5) * Math.PI * 2 + 0.54;
        drawLotusPetal(0, -3.4, pa, 6.2, 2.5, 2.6, hex.lotusInnerHex, 0.78);
      }
      // Pale inner petal highlight glint
      g.ellipse(-1.0, -5.0, 2.1, 1.1).fill({ color: lotusHi, alpha: 0.52 });
      // Golden stamen cup & pollen crown
      g.ellipse(0, -4.1, 2.3, 1.65).fill(0xe4ae40).stroke({ width: 0.75, color: INK });
      g.circle(-0.3, -4.4, 1.15).fill(0xf7df86);
    }

    // Sculpted hunched pond frog with folded hind legs, dorsal markings & lidded amber eyes
    if (pad.frog && (pad.frog.present || pad.frog.leaping)) {
      const fg = pad.frog;
      let fx = 0;
      let fy = -3.6;
      let h = 0;
      if (fg.leaping) {
        const lp = clamp(fg.leapT / fg.leapDur, 0, 1);
        const curIso = worldToIso(lerp(fg.startX, fg.targetX, lp), lerp(fg.startZ, fg.targetZ, lp));
        fx = curIso.x - iso.x;
        fy = curIso.y - iso.y;
        h = Math.sin(lp * Math.PI) * 34;
        g.ellipse(fx, fy + 2, 5.8 * (1 - h / 70), 3.1 * (1 - h / 70)).fill({
          color: SHADOW,
          alpha: 0.3,
        });
      } else {
        // Grounded frog shadow on the lily pad
        g.ellipse(fx + 0.4, fy + 3.2, 6.8, 3.4).fill({ color: SHADOW, alpha: 0.26 });
      }

      const breath = Math.sin(nowSec * 3.0 + pad.x) * 0.38;
      const by = fy - h;

      // Tucked folded hind thighs & subtle webbed foot toes
      for (const side of [-1, 1]) {
        g.moveTo(fx + side * 3.2, by - 0.8)
          .quadraticCurveTo(fx + side * 7.4, by - 0.4, fx + side * 6.5, by + 2.5)
          .quadraticCurveTo(fx + side * 4.2, by + 3.4, fx + side * 2.5, by + 2.0)
          .closePath()
          .fill(frogDark)
          .stroke({ width: 0.95, color: INK, join: 'round' });
        // Tiny webbed toe hints peeking outward
        g.moveTo(fx + side * 5.8, by + 2.7)
          .lineTo(fx + side * 7.6, by + 3.3)
          .moveTo(fx + side * 5.3, by + 3.0)
          .lineTo(fx + side * 6.6, by + 4.0)
          .stroke({ width: 0.8, color: INK, alpha: 0.78, cap: 'round' });
      }

      // Hunched organic frog body (rounded haunches tapering to snout)
      const bw = 5.8 + breath;
      const bh = 4.6 - breath * 0.25;
      g.moveTo(fx, by - bh * 1.06)
        .quadraticCurveTo(fx + bw * 0.92, by - bh * 0.72, fx + bw * 0.88, by + bh * 0.35)
        .quadraticCurveTo(fx + bw * 0.55, by + bh * 0.96, fx, by + bh * 0.88)
        .quadraticCurveTo(fx - bw * 0.55, by + bh * 0.96, fx - bw * 0.88, by + bh * 0.35)
        .quadraticCurveTo(fx - bw * 0.92, by - bh * 0.72, fx, by - bh * 1.06)
        .closePath()
        .fill(hex.frogHex)
        .stroke({ width: 1.1, color: INK, join: 'round' });

      // Cream throat / belly glint & sunlit upper-back highlight
      g.ellipse(fx, by + 2.4, 3.2, 1.35).fill({ color: frogBelly, alpha: 0.68 });
      g.ellipse(fx - 1.1, by - 1.0, 3.0, 2.0).fill({ color: frogHi, alpha: 0.46 });

      // Subtle dorsal stripe & mossy back spots
      g.moveTo(fx, by - 2.2)
        .lineTo(fx, by + 1.2)
        .stroke({ width: 0.75, color: frogDark, alpha: 0.5, cap: 'round' });
      g.circle(fx - 2.1, by + 0.5, 0.85).fill({ color: frogDark, alpha: 0.48 });
      g.circle(fx + 2.2, by + 0.2, 0.75).fill({ color: frogDark, alpha: 0.48 });

      // Expressive lidded amber eyes with crisp specular catchlight
      const blinking = fg.blinkTimer < 0;
      for (const ex of [-2.85, 2.85]) {
        g.circle(fx + ex, by - 3.4, 2.05)
          .fill(hex.frogHex)
          .stroke({ width: 0.95, color: INK });
        if (blinking) {
          g.moveTo(fx + ex - 1.2, by - 3.4)
            .quadraticCurveTo(fx + ex, by - 2.9, fx + ex + 1.2, by - 3.4)
            .stroke({ width: 1.0, color: INK, cap: 'round' });
        } else {
          g.circle(fx + ex, by - 3.4, 1.25).fill(0xf2cf6c);
          g.circle(fx + ex + 0.25, by - 3.4, 0.62).fill(INK);
          g.circle(fx + ex - 0.35, by - 3.85, 0.36).fill({ color: 0xffffff, alpha: 0.88 });
        }
      }

      // Quick pink tongue flick when catching a nearby dragonfly
      if (fg.tongueActive) {
        const tp = clamp(fg.tongueT / fg.tongueDur, 0, 1);
        const ext = Math.sin(tp * Math.PI);
        const tgtIso = worldToIso(fg.tongueTargetX, fg.tongueTargetZ);
        const tx = lerp(fx, tgtIso.x - iso.x, ext);
        const ty = lerp(by - 1.2, tgtIso.y - iso.y - fg.tongueTargetH, ext);
        g.moveTo(fx, by - 1.2)
          .lineTo(tx, ty)
          .stroke({ width: 1.8, color: 0xe38a96, cap: 'round' });
        g.circle(tx, ty, 1.6 * ext).fill(0xf2a7b1);
      }
    }
  }
}
