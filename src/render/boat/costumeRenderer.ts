import type { RowerCostume } from '@/content/cosmetics';
import { clamp, easeInOutCubic, lerp } from '@/core/math';
import type { BoatSimulation, Vec2 } from '@/sim/physics/rowingSim';
import type { Graphics } from 'pixi.js';
import { type BoatRenderScene, CREAM, CREAM_FAR, INK } from './boatScene';

export function drawCostumeTorso(
  scene: BoatRenderScene,
  gTorso: Graphics,
  costume: RowerCostume,
  twist: number,
  dropOffset: number,
  nowSec: number,
  warmth: number,
  lanHex: number,
): void {
  const torsoW =
    (costume.torsoStyle === 'wide_mantle' ? 11.4 : 10.2) - Math.abs(Math.sin(twist)) * 1.2;

  // Velocity-trailing scarf behind Lantern Keeper
  if (costume.torsoStyle === 'capelet_scarf') {
    const flutter = Math.sin(nowSec * 4.5) * 1.8 * scene.scarfWave;
    const tailLen = 11 + 8 * scene.scarfWave;
    gTorso
      .moveTo(-torsoW * 0.55, -21 + dropOffset)
      .quadraticCurveTo(
        -torsoW * 0.55 - tailLen * 0.55,
        -18 + dropOffset + flutter,
        -torsoW * 0.55 - tailLen,
        -14 + dropOffset - flutter * 0.6,
      )
      .stroke({ width: 4.0, color: INK, cap: 'round' });
    gTorso
      .moveTo(-torsoW * 0.55, -21 + dropOffset)
      .quadraticCurveTo(
        -torsoW * 0.55 - tailLen * 0.55,
        -18 + dropOffset + flutter,
        -torsoW * 0.55 - tailLen,
        -14 + dropOffset - flutter * 0.6,
      )
      .stroke({ width: 2.3, color: costume.palette.accent, cap: 'round' });
  }

  // Main torso silhouette
  gTorso
    .moveTo(-torsoW * 0.88, 2)
    .quadraticCurveTo(-torsoW * 1.08, -12 + dropOffset * 0.4, -torsoW * 0.68, -23.5 + dropOffset)
    .quadraticCurveTo(0, -27 + dropOffset, torsoW * 0.74, -23.5 + dropOffset)
    .quadraticCurveTo(torsoW * 1.08, -12 + dropOffset * 0.4, torsoW * 0.84, 2)
    .closePath()
    .fill(costume.palette.torso)
    .stroke({ width: 1.55, color: INK });

  if (costume.torsoStyle === 'storm_collar') {
    gTorso
      .roundRect(-torsoW * 0.72, -25.5 + dropOffset, torsoW * 1.44, 5.5, 2)
      .fill(costume.palette.accent)
      .stroke({ width: 1.2, color: INK });
  } else if (costume.torsoStyle === 'field_vest' || costume.torsoStyle === 'open_vest') {
    gTorso
      .moveTo(0, -24 + dropOffset)
      .lineTo(0, 1)
      .stroke({ width: 1.1, color: INK, alpha: 0.65 });
    if (costume.torsoStyle === 'field_vest') {
      gTorso
        .roundRect(-torsoW * 0.62, -10 + dropOffset * 0.3, 4.8, 5, 1)
        .fill(costume.palette.accent)
        .stroke({ width: 0.9, color: INK });
    }
  } else if (costume.torsoStyle === 'capelet_scarf') {
    gTorso
      .moveTo(-torsoW * 0.95, -13 + dropOffset * 0.4)
      .quadraticCurveTo(0, -10 + dropOffset * 0.4, torsoW * 0.95, -13 + dropOffset * 0.4)
      .stroke({ width: 1.8, color: costume.palette.accent, cap: 'round' });
  } else if (costume.torsoStyle === 'knit_cowl') {
    gTorso
      .ellipse(0, -22.5 + dropOffset, torsoW * 0.76, 4.2)
      .fill(costume.palette.accent)
      .stroke({ width: 1.2, color: INK });
  } else if (costume.torsoStyle === 'wide_mantle' && costume.nightRimBoost) {
    gTorso
      .moveTo(torsoW * 0.68, -22 + dropOffset)
      .quadraticCurveTo(torsoW * 1.02, -11 + dropOffset * 0.4, torsoW * 0.78, 1)
      .stroke({ width: 1.8, color: costume.palette.accent, alpha: 0.7, cap: 'round' });
  }

  if (warmth > 0.08) {
    gTorso
      .moveTo(torsoW * 0.42, -22 + dropOffset)
      .quadraticCurveTo(torsoW * 0.92, -12 + dropOffset * 0.4, torsoW * 0.64, -1)
      .stroke({ width: 2.0, color: lanHex, alpha: warmth * 0.45, cap: 'round' });
  }
}

export function drawCostumeHead(gHead: Graphics, costume: RowerCostume, nowSec: number): void {
  gHead.circle(0, 0, 8.3).fill(CREAM).stroke({ width: 1.55, color: INK });

  switch (costume.headStyle) {
    case 'rain_hood': {
      gHead
        .arc(0, 0, 9.2, Math.PI * 0.72, Math.PI * 2.08)
        .lineTo(10.5, -3.5)
        .quadraticCurveTo(0, -11.5, -9.2, 2.5)
        .closePath()
        .fill(costume.palette.hat ?? costume.palette.torso)
        .stroke({ width: 1.4, color: INK, join: 'round' });
      break;
    }
    case 'straw_hat': {
      gHead
        .ellipse(0, -5.2, 14.5, 4.2)
        .fill(costume.palette.hat ?? 0xe6d3a3)
        .stroke({ width: 1.35, color: INK });
      gHead
        .arc(0, -5.4, 7.6, Math.PI, 0)
        .closePath()
        .fill(costume.palette.hat ?? 0xe6d3a3)
        .stroke({ width: 1.25, color: INK });
      gHead
        .rect(-7.4, -7.2, 14.8, 2.2)
        .fill(costume.palette.hatAccent ?? 0x5a7d5e)
        .stroke({ width: 0.9, color: INK });
      break;
    }
    case 'ribbed_beanie': {
      gHead
        .arc(0, -2.5, 8.6, Math.PI, 0)
        .closePath()
        .fill(costume.palette.hat ?? 0xb5583b)
        .stroke({ width: 1.3, color: INK });
      gHead
        .roundRect(-8.8, -4.6, 17.6, 3.8, 1.8)
        .fill(costume.palette.hatAccent ?? 0xe8dfce)
        .stroke({ width: 1.1, color: INK });
      gHead
        .circle(-0.5, -11.2, 2.4)
        .fill(costume.palette.hatAccent ?? 0xe8dfce)
        .stroke({ width: 1.0, color: INK });
      break;
    }
    case 'lotus_blossom': {
      const pulse = 1 + Math.sin(nowSec * 2.2) * 0.05;
      const bx = -5.8;
      const by = -4.2;
      for (const a of [-0.6, 0, 0.6]) {
        gHead
          .ellipse(bx + Math.cos(a - 1.2) * 2.6 * pulse, by + Math.sin(a - 1.2) * 2.6, 2.6, 1.5)
          .fill(costume.palette.hat ?? 0xe8b4bc)
          .stroke({ width: 0.85, color: INK });
      }
      gHead.circle(bx, by, 1.4).fill(costume.palette.hatAccent ?? 0xf0cb68);
      break;
    }
    default:
      break;
  }
}

export function drawArmAndHand(
  g: Graphics,
  sh: Vec2,
  el: Vec2,
  hand: Vec2,
  isNear: boolean,
  costume: RowerCostume,
): void {
  const sleeveColor = isNear ? costume.palette.torso : costume.palette.torsoFar;
  const cuffColor = isNear ? CREAM : CREAM_FAR;
  g.moveTo(sh.x, sh.y)
    .lineTo(el.x, el.y)
    .lineTo(hand.x, hand.y)
    .stroke({ width: isNear ? 5.0 : 4.3, color: INK, cap: 'round', join: 'round' });
  g.moveTo(sh.x, sh.y)
    .lineTo(el.x, el.y)
    .stroke({ width: isNear ? 2.8 : 2.3, color: sleeveColor, cap: 'round' });
  g.moveTo(el.x, el.y)
    .lineTo(hand.x, hand.y)
    .stroke({ width: isNear ? 2.5 : 2.1, color: cuffColor, cap: 'round' });
  g.circle(hand.x, hand.y, isNear ? 2.5 : 2.1)
    .fill(cuffColor)
    .stroke({ width: 1.15, color: INK });
}

export function renderBowOverlays(
  scene: BoatRenderScene,
  boat: BoatSimulation,
  nowSec: number,
  dt: number,
): void {
  const isLaunch = scene.getActiveCraft() === 'quiet_launch';
  const skin = scene.getActiveBoatSkin();
  const isBirch = !isLaunch && skin.hullStyle === 'birchbark';
  const isBarge = !isLaunch && skin.hullStyle === 'lotus_barge';
  const rollShift = boat.roll * 14;

  const bowX = isLaunch ? 46 : isBirch ? 46 : 43;
  const bowY = (isLaunch ? -10.2 : isBirch ? -14.2 : isBarge ? -11.2 : -10.2) + rollShift * 0.35;

  // 1. Gunwale frog stillness encounter (leaping arc in/out + breathing/blinking perch)
  if (scene.gunwaleFrogState === 'leaping_in') {
    scene.gunwaleFrogT = Math.min(1, scene.gunwaleFrogT + dt / 0.55);
    if (scene.gunwaleFrogT >= 1) {
      scene.gunwaleFrogState = 'perched';
      scene.gunwaleFrogT = 0;
    }
  } else if (scene.gunwaleFrogState === 'leaping_out') {
    scene.gunwaleFrogT = Math.min(1, scene.gunwaleFrogT + dt / 0.55);
    if (scene.gunwaleFrogT >= 1) {
      scene.gunwaleFrogState = 'hidden';
      scene.gunwaleFrogT = 0;
    }
  }

  const gFrog = scene.frogFallbackGfx;
  gFrog.clear();
  if (scene.gunwaleFrogState === 'hidden') {
    scene.frogGroup.visible = false;
  } else {
    scene.frogGroup.visible = true;
    const perchX = bowX - 2.5;
    const perchY = bowY - 2.0;
    const waterX = bowX + 18;
    const waterY = bowY + 17;

    let fx = perchX;
    let fy = perchY;
    let rot = 0;
    let stretchX = 1;
    let stretchY = 1;
    let frogAlpha = 1;
    let leapExtend = 0;

    if (scene.gunwaleFrogState === 'leaping_in') {
      const p = easeInOutCubic(scene.gunwaleFrogT);
      const air = Math.sin(p * Math.PI);
      fx = lerp(waterX, perchX, p);
      fy = lerp(waterY, perchY, p) - air * 24;
      rot = -0.35 * Math.cos(p * Math.PI);
      stretchX = 1 + air * 0.16;
      stretchY = 1 - air * 0.12;
      frogAlpha = clamp(p * 3, 0, 1);
      leapExtend = air;
    } else if (scene.gunwaleFrogState === 'leaping_out') {
      const p = easeInOutCubic(scene.gunwaleFrogT);
      const air = Math.sin(p * Math.PI);
      fx = lerp(perchX, waterX, p);
      fy = lerp(perchY, waterY, p) - air * 20;
      rot = 0.45 * Math.cos(p * Math.PI);
      stretchX = 1 + air * 0.16;
      stretchY = 1 - air * 0.12;
      frogAlpha = clamp((1 - p) * 2.5, 0, 1);
      leapExtend = air;
    } else {
      // Gentle breathing swell while perched
      const breath = Math.sin(nowSec * 3.1) * 0.04;
      stretchX = 1 + breath;
      stretchY = 1 - breath * 0.55;
    }

    scene.frogGroup.position.set(fx, fy);
    scene.frogGroup.rotation = rot;
    scene.frogGroup.scale.set(stretchX, stretchY);
    scene.frogGroup.alpha = frogAlpha;

    const isPerched = scene.gunwaleFrogState === 'perched';
    const blink = isPerched && nowSec % 4.6 > 4.44;
    const throatPulse = isPerched ? 0.5 + Math.sin(nowSec * 3.1) * 0.5 : 0;

    // Subtle contact shadow on the gunwale when perched
    if (leapExtend < 0.35) {
      gFrog
        .ellipse(-0.5, 2.2, 6.2, 1.8)
        .fill({ color: 0x070c11, alpha: 0.28 * (1 - leapExtend / 0.35) });
    }

    // Far hind leg (tucked when perched, trailing back during leap arc)
    const farHipX = -3.4 - leapExtend * 1.4;
    const farKneeX = -6.2 - leapExtend * 3.8;
    const farKneeY = 0.4 + leapExtend * 2.6;
    const farFootX = -4.2 - leapExtend * 6.8;
    const farFootY = 2.0 + leapExtend * 4.2;
    gFrog
      .moveTo(farHipX, -0.8)
      .lineTo(farKneeX, farKneeY)
      .lineTo(farFootX, farFootY)
      .stroke({ width: 2.8, color: INK, cap: 'round', join: 'round' });
    gFrog
      .moveTo(farHipX, -0.8)
      .lineTo(farKneeX, farKneeY)
      .lineTo(farFootX, farFootY)
      .stroke({ width: 1.5, color: 0x455f37, cap: 'round', join: 'round' });

    // Cream throat sac (pulses gently while perched)
    gFrog
      .ellipse(
        3.3 + throatPulse * 0.25,
        -0.9 + throatPulse * 0.45,
        2.2 + throatPulse * 0.7,
        1.4 + throatPulse * 0.65,
      )
      .fill(0xe9e4c9)
      .stroke({ width: 0.8, color: INK, alpha: 0.9 });

    // Layered sage-olive body with cream belly wash
    gFrog.ellipse(-0.4, -1.6, 5.8, 3.8).fill(0x64804a).stroke({ width: 1.05, color: INK });
    // Cream lower belly band
    gFrog.ellipse(0.4, 0.3, 4.1, 1.7).fill({ color: 0xe6e0c2, alpha: 0.92 });
    // Dorsal sage-olive highlight ridge
    gFrog.ellipse(-0.8, -2.9, 4.2, 1.5).fill({ color: 0x7e995f, alpha: 0.85 });
    // Hand-inked moss markings along back
    gFrog.circle(-2.6, -2.8, 0.95).fill({ color: 0x476136, alpha: 0.82 });
    gFrog.circle(-0.2, -3.3, 0.78).fill({ color: 0x476136, alpha: 0.78 });
    gFrog.circle(-1.8, -1.1, 0.65).fill({ color: 0x476136, alpha: 0.72 });

    // Near front leg resting on gunwale
    const frontFootX = 3.2 + leapExtend * 1.1;
    const frontFootY = 2.0 + leapExtend * 0.9;
    gFrog
      .moveTo(2.4, -0.2)
      .lineTo(frontFootX, frontFootY)
      .stroke({ width: 2.3, color: INK, cap: 'round' });
    gFrog
      .moveTo(2.4, -0.2)
      .lineTo(frontFootX, frontFootY)
      .stroke({ width: 1.2, color: 0x6f8b52, cap: 'round' });

    // Near folded/extending hind leg with thigh & webbed foot
    const hipX = -2.2 - leapExtend * 0.8;
    const kneeX = -5.6 - leapExtend * 4.2;
    const kneeY = -0.2 + leapExtend * 2.4;
    const footX = -3.4 - leapExtend * 7.6;
    const footY = 2.2 + leapExtend * 4.4;
    gFrog
      .ellipse(lerp(hipX, -3.6, 0.7) - leapExtend * 1.2, 0.4 + leapExtend * 0.8, 2.9, 1.65)
      .fill(0x55703f)
      .stroke({ width: 0.95, color: INK });
    gFrog
      .moveTo(kneeX, kneeY)
      .lineTo(footX, footY)
      .stroke({ width: 2.8, color: INK, cap: 'round' });
    gFrog
      .moveTo(kneeX, kneeY)
      .lineTo(footX, footY)
      .stroke({ width: 1.5, color: 0x64804a, cap: 'round' });
    // Delicate toe splay
    gFrog
      .moveTo(footX, footY)
      .lineTo(footX + 1.8 - leapExtend * 1.2, footY + 0.35 + leapExtend * 0.8)
      .moveTo(footX, footY)
      .lineTo(footX + 1.2 - leapExtend * 2.0, footY + 0.85 + leapExtend * 1.1)
      .stroke({ width: 0.85, color: INK, cap: 'round' });

    // Far eye bump peeking over snout
    gFrog.circle(4.2, -4.1, 1.55).fill(0x55703f).stroke({ width: 0.8, color: INK });

    // Near eye bump with golden eye glint & periodic blink
    gFrog.circle(2.6, -4.4, 2.05).fill(0x64804a).stroke({ width: 0.9, color: INK });
    if (blink) {
      gFrog
        .moveTo(1.5, -4.4)
        .quadraticCurveTo(2.6, -3.9, 3.7, -4.4)
        .stroke({ width: 0.95, color: INK, cap: 'round' });
    } else {
      gFrog.circle(2.9, -4.45, 1.05).fill(0xf2d16b);
      gFrog.ellipse(3.1, -4.45, 0.52, 0.34).fill(INK);
      gFrog.circle(2.55, -4.85, 0.34).fill(0xfffbe8);
    }

    // Crisp nostril & soft smile contour
    gFrog.circle(5.1, -2.5, 0.32).fill(INK);
    gFrog
      .moveTo(1.8, -1.6)
      .quadraticCurveTo(3.8, -1.0, 5.4, -1.8)
      .stroke({ width: 0.75, color: INK, alpha: 0.78, cap: 'round' });
  }

  // 2. Perched azure dragonfly on bow stem (Stamp 08 reward)
  const gFly = scene.bowDragonflyGfx;
  gFly.clear();
  if (scene.bowDragonflyActive) {
    const dx = bowX + 2.5;
    const dy = bowY - 7.5 + Math.sin(nowSec * 2.2) * 0.55;
    const wingBuzz = Math.sin(nowSec * 14) > 0.72 ? Math.sin(nowSec * 45) * 0.18 : 0;

    // Translucent iridescent wings
    const wingAlpha = 0.42 + Math.sin(nowSec * 6.4) * 0.08;
    gFly
      .ellipse(dx - 3.6, dy - 2.6 + wingBuzz * 4, 4.6, 1.35)
      .fill({ color: 0xbde8ff, alpha: wingAlpha })
      .stroke({ width: 0.6, color: 0x3b6c88, alpha: 0.55 });
    gFly
      .ellipse(dx - 1.2, dy - 3.4 - wingBuzz * 4, 3.8, 1.15)
      .fill({ color: 0xdff4ff, alpha: wingAlpha })
      .stroke({ width: 0.6, color: 0x3b6c88, alpha: 0.5 });

    // Slender shimmering azure abdomen & thorax
    gFly
      .moveTo(dx - 7.5, dy + 0.8)
      .lineTo(dx + 1.5, dy - 0.6)
      .stroke({ width: 1.8, color: 0x1e6087, cap: 'round' });
    gFly
      .moveTo(dx - 7.2, dy + 0.7)
      .lineTo(dx + 1.2, dy - 0.5)
      .stroke({ width: 1.1, color: 0x4fc3f7, cap: 'round' });
    gFly
      .circle(dx + 2.2, dy - 0.8, 1.35)
      .fill(0x2892c9)
      .stroke({ width: 0.6, color: INK });
    gFly.circle(dx + 2.7, dy - 1.1, 0.42).fill(0xd6f6ff);
  }
}
