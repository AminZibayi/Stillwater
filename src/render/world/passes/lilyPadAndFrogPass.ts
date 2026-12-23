import { ISO_SQUASH, worldToIso } from '@/core/iso';
import { clamp, lerp } from '@/core/math';
import { wakeSampleStride } from '@/render/vfx/wake';
import type { PondChunk } from '@/render/world/worldTypes';
import { pushPointOutsideSolids } from '@/sim/world/spatialRules';
import type { ChunkFloraState, WorldPassContext } from './passContext';

const INK = 0x10161b;

/**
 * Clean notched lily pads + lotuses + frogs: hull/wake push physics, frog
 * blink/croak/tongue state machine, and the hand-inked pad & frog rendering.
 */
export function renderLilyPadsAndFrogs(
  ctx: WorldPassContext,
  ch: PondChunk,
  flora: ChunkFloraState,
): void {
  const { dt, nowSec, boatX, boatZ, wake, alertMul, cb, sim, isVisible, hex, solids } = ctx;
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
    pad.container.zIndex = 1000 + Math.round(pz);
    const g = pad.gfx;
    g.clear();

    g.ellipse(0, 2.6, pad.r * 1.04, pad.r * ISO_SQUASH * 1.04).fill({
      color: 0x060b10,
      alpha: 0.26,
    });

    const notchA = pad.notchAngle;
    const gap = 0.26;
    g.moveTo(0, 0);
    for (let s = 0; s <= 18; s++) {
      const a = notchA + gap + ((Math.PI * 2 - gap * 2) * s) / 18;
      const wob = 1 + Math.sin(a * 3 + pad.r) * 0.035;
      g.lineTo(Math.cos(a) * pad.r * wob, Math.sin(a) * pad.r * ISO_SQUASH * wob);
    }
    g.closePath().fill(flora.chLilyHex).stroke({ width: 1.25, color: INK });

    g.ellipse(
      -pad.r * 0.14,
      -pad.r * ISO_SQUASH * 0.12,
      pad.r * 0.52,
      pad.r * ISO_SQUASH * 0.44,
    ).fill({ color: flora.chLilyHiHex, alpha: 0.34 });

    for (let v = 0; v < 4; v++) {
      const va = notchA + 1.1 + v * 1.25;
      g.moveTo(0, 0)
        .lineTo(Math.cos(va) * pad.r * 0.68, Math.sin(va) * pad.r * ISO_SQUASH * 0.68)
        .stroke({ width: 0.85, color: hex.lilyDarkHex, alpha: 0.55 });
    }

    if (pad.hasLotus) {
      for (let p = 0; p < 6; p++) {
        const pa = (p / 6) * Math.PI * 2 + 0.2;
        g.ellipse(Math.cos(pa) * 4.8, -3.0 + Math.sin(pa) * 2.4, 4.0, 2.2)
          .fill(flora.chLotusHex)
          .stroke({ width: 0.85, color: INK });
      }
      for (let p = 0; p < 4; p++) {
        const pa = (p / 4) * Math.PI * 2 + 0.5;
        g.ellipse(Math.cos(pa) * 2.4, -4.1 + Math.sin(pa) * 1.4, 2.5, 1.6)
          .fill(hex.lotusInnerHex)
          .stroke({ width: 0.75, color: INK });
      }
      g.circle(0, -4.2, 1.9).fill(0xf0cb68).stroke({ width: 0.75, color: INK });
    }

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
          color: 0x060b10,
          alpha: 0.3,
        });
      }
      const breath = Math.sin(nowSec * 3.0 + pad.x) * 0.4;
      g.ellipse(fx - 4.4, fy - h + 1.4, 3.0, 1.8)
        .fill(hex.frogHex)
        .stroke({ width: 1.0, color: INK });
      g.ellipse(fx + 4.4, fy - h + 1.4, 3.0, 1.8)
        .fill(hex.frogHex)
        .stroke({ width: 1.0, color: INK });
      g.ellipse(fx, fy - h, 6.2 + breath, 4.6 - breath * 0.3)
        .fill(hex.frogHex)
        .stroke({ width: 1.1, color: INK });
      const blinking = fg.blinkTimer < 0;
      for (const ex of [-3.0, 3.0]) {
        g.circle(fx + ex, fy - h - 3.3, 2.0)
          .fill(hex.frogHex)
          .stroke({ width: 0.95, color: INK });
        if (blinking) {
          g.moveTo(fx + ex - 1.2, fy - h - 3.3)
            .lineTo(fx + ex + 1.2, fy - h - 3.3)
            .stroke({ width: 1.0, color: INK });
        } else {
          g.circle(fx + ex, fy - h - 3.3, 1.2).fill(0xf0d274);
          g.circle(fx + ex + 0.3, fy - h - 3.3, 0.6).fill(INK);
        }
      }
      // Quick pink tongue flick when catching a nearby dragonfly
      if (fg.tongueActive) {
        const tp = clamp(fg.tongueT / fg.tongueDur, 0, 1);
        const ext = Math.sin(tp * Math.PI);
        const tgtIso = worldToIso(fg.tongueTargetX, fg.tongueTargetZ);
        const tx = lerp(fx, tgtIso.x - iso.x, ext);
        const ty = lerp(fy - h - 1.2, tgtIso.y - iso.y - fg.tongueTargetH, ext);
        g.moveTo(fx, fy - h - 1.2)
          .lineTo(tx, ty)
          .stroke({ width: 1.8, color: 0xe38a96, cap: 'round' });
        g.circle(tx, ty, 1.6 * ext).fill(0xf2a7b1);
      }
    }
  }
}
