import { clamp, easeInOutCubic, lerp } from '@/core/math';
import { PaperMotionTrailSystem } from './paperMotionTrails';
import {
  PAPER_MOTION_DURATIONS_MS,
  type PaperMotionBounds,
  type PaperMotionDirection,
  type PaperMotionMode,
  type PaperMotionPlayOptions,
  type PaperTriangle,
  type Vec3D,
} from './paperMotionTypes';

const CRUMPLE_COLS = 10;
const CRUMPLE_ROWS = 12;
const SEAM_PAD_PX = 0.48;
const CAMERA_FOV = 760;

function seededNoise(seed: number, i: number, j: number): number {
  const n = Math.sin(seed * 127.1 + i * 311.7 + j * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function rotateX(v: Vec3D, a: number): Vec3D {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: v.x, y: v.y * c - v.z * s, z: v.y * s + v.z * c };
}

function rotateY(v: Vec3D, a: number): Vec3D {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: v.x * c + v.z * s, y: v.y, z: -v.x * s + v.z * c };
}

function rotateZ(v: Vec3D, a: number): Vec3D {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c, z: v.z };
}

function lerpVec3(a: Vec3D, b: Vec3D, t: number): Vec3D {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) };
}

/** Rotates point `p` around an arbitrary axis passing through `origin` by `angle` radians. */
function rotateAroundAxis(p: Vec3D, origin: Vec3D, axis: Vec3D, angle: number): Vec3D {
  const px = p.x - origin.x;
  const py = p.y - origin.y;
  const pz = p.z - origin.z;
  const len = Math.hypot(axis.x, axis.y, axis.z) || 1;
  const ux = axis.x / len;
  const uy = axis.y / len;
  const uz = axis.z / len;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const dot = ux * px + uy * py + uz * pz;
  const cx = uy * pz - uz * py;
  const cy = uz * px - ux * pz;
  const cz = ux * py - uy * px;
  return {
    x: origin.x + px * c + cx * s + ux * dot * (1 - c),
    y: origin.y + py * c + cy * s + uy * dot * (1 - c),
    z: origin.z + pz * c + cz * s + uz * dot * (1 - c),
  };
}

function subRange(p: number, start: number, end: number): number {
  return clamp((p - start) / Math.max(1e-6, end - start), 0, 1);
}

function pushQuad(
  out: PaperTriangle[],
  a: Vec3D,
  b: Vec3D,
  c: Vec3D,
  d: Vec3D,
  ua: [number, number],
  ub: [number, number],
  uc: [number, number],
  ud: [number, number],
  creaseAlpha = 0,
  lanternGlow = 0,
): void {
  out.push(
    {
      v0: a,
      v1: b,
      v2: c,
      u0: ua[0],
      v0t: ua[1],
      u1: ub[0],
      v1t: ub[1],
      u2: uc[0],
      v2t: uc[1],
      creaseAlpha,
      lanternGlow,
    },
    {
      v0: a,
      v1: c,
      v2: d,
      u0: ua[0],
      v0t: ua[1],
      u1: uc[0],
      v1t: uc[1],
      u2: ud[0],
      v2t: ud[1],
      creaseAlpha,
      lanternGlow,
    },
  );
}

/**
 * Generates the seeded `10×12` organic crumple mesh at normalized progress `p` in `[0, 1]`.
 * Stage 1 (`0.00 → 0.62`): radial staggered compression with mid-fold buckling and 1.04x overshoot.
 * Stage 2 (`0.56 → 1.00`): tumbling arc flight is applied by the renderer transform.
 */
export function buildCrumpleGeometry(
  p: number,
  width: number,
  height: number,
  seed = 1,
): PaperTriangle[] {
  const compressP = subRange(p, 0, 0.62);
  const hw = width * 0.5;
  const hh = height * 0.5;
  const grid: Vec3D[][] = [];

  for (let r = 0; r <= CRUMPLE_ROWS; r++) {
    const row: Vec3D[] = [];
    const vr = r / CRUMPLE_ROWS;
    const ny = vr * 2 - 1;
    for (let c = 0; c <= CRUMPLE_COLS; c++) {
      const uc = c / CRUMPLE_COLS;
      const nx = uc * 2 - 1;
      const radial = Math.min(1, Math.hypot(nx, ny) / Math.SQRT2);
      // Outer corners collapse slightly ahead of the sheet center
      const stagger = (1 - radial) * 0.24;
      const lt = clamp((compressP - stagger) / (1 - stagger), 0, 1);
      const eased = easeInOutCubic(lt);
      const overshoot = lt > 0.7 ? Math.sin(((lt - 0.7) / 0.3) * Math.PI) * 0.04 : 0;
      const pull = Math.min(1.04, eased + overshoot);

      const jx = (seededNoise(seed, c, r) - 0.5) * 0.85;
      const jy = (seededNoise(seed + 17, c, r) - 0.5) * 0.85;
      const jz = (seededNoise(seed + 37, c, r) - 0.5) * 2.0;

      const ballR = Math.min(hw, hh) * 0.24;
      const tx = (nx * 0.42 + jx * 0.78) * ballR;
      const ty = (ny * 0.42 + jy * 0.78) * ballR;
      const buckle = Math.sin(lt * Math.PI) * Math.min(hw, hh) * 0.22;
      const tz = jz * ballR * 0.92 * pull + (jz >= 0 ? 1 : -1) * buckle;

      row.push({
        x: lerp(nx * hw, tx, pull),
        y: lerp(ny * hh, ty, pull),
        z: tz,
      });
    }
    grid.push(row);
  }

  const tris: PaperTriangle[] = [];
  const crease = compressP > 0.02 ? 0.14 * compressP : 0;
  for (let r = 0; r < CRUMPLE_ROWS; r++) {
    for (let c = 0; c < CRUMPLE_COLS; c++) {
      pushQuad(
        tris,
        grid[r][c],
        grid[r][c + 1],
        grid[r + 1][c + 1],
        grid[r + 1][c],
        [c / CRUMPLE_COLS, r / CRUMPLE_ROWS],
        [(c + 1) / CRUMPLE_COLS, r / CRUMPLE_ROWS],
        [(c + 1) / CRUMPLE_COLS, (r + 1) / CRUMPLE_ROWS],
        [c / CRUMPLE_COLS, (r + 1) / CRUMPLE_ROWS],
        crease,
      );
    }
  }
  return tris;
}

export interface OrigamiFrameTransform {
  triangles: PaperTriangle[];
  rotX: number;
  rotY: number;
  rotZ: number;
  lanternEmber: number;
}

/**
 * Generates the continuous 6-stage 3D origami boat geometry at progress `p` in `[0, 1]`.
 * Zero alpha crossfade across stage boundaries:
 * - `0.00 -> 0.16`: Half fold (bottom hinges 180° up)
 * - `0.16 -> 0.34`: Corner folds along 45° diagonals (with staggered left/right timing)
 * - `0.34 -> 0.48`: Brim fold (paper hat)
 * - `0.48 -> 0.62`: Open into hollow pyramid & squash to standing diamond
 * - `0.62 -> 0.72`: Peak fold (front/back flaps up to apex)
 * - `0.72 -> 0.86`: Boat bloom (prow/stern pull out, gunwales open, sail stands, ember lights)
 * - `0.86 -> 1.00`: Buoyant 3/4 sail & tuck
 */
export function buildOrigamiGeometry(
  pRaw: number,
  width: number,
  height: number,
): OrigamiFrameTransform {
  const p = clamp(pRaw, 0, 1);
  const hw = width * 0.5;
  const hh = height * 0.5;
  const foldedH = hh; // height of half-folded landscape sheet
  const triW = Math.min(hw, foldedH * 0.86);
  const brimH = Math.max(foldedH * 0.18, foldedH - triW);
  const D = Math.min(hw, foldedH) * 0.62;
  const tris: PaperTriangle[] = [];

  if (p < 0.16) {
    // Stage 1: Half Fold (bottom half rotates 180° upward around horizontal centerline)
    const t = easeInOutCubic(subRange(p, 0, 0.16));
    const angle = -t * Math.PI;
    const centerShiftY = lerp(0, hh * 0.5, t);
    const topL = { x: -hw, y: -hh + centerShiftY, z: -0.6 };
    const topR = { x: hw, y: -hh + centerShiftY, z: -0.6 };
    const midL = { x: -hw, y: centerShiftY, z: -0.6 };
    const midR = { x: hw, y: centerShiftY, z: -0.6 };
    const botL = rotateAroundAxis(
      { x: -hw, y: hh + centerShiftY, z: 0.4 },
      midL,
      { x: 1, y: 0, z: 0 },
      angle,
    );
    const botR = rotateAroundAxis(
      { x: hw, y: hh + centerShiftY, z: 0.4 },
      midR,
      { x: 1, y: 0, z: 0 },
      angle,
    );
    // Keep top stationary and bottom cleanly separated in Z after 90° so both layers show cleanly
    pushQuad(tris, topL, topR, midR, midL, [0, 0], [1, 0], [1, 0.5], [0, 0.5], 0);
    pushQuad(tris, midL, midR, botR, botL, [0, 0.5], [1, 0.5], [1, 1], [0, 1], 0.08 * t);
    return {
      triangles: tris,
      rotX: lerp(0, 0.22, t),
      rotY: lerp(0, -0.08, t),
      rotZ: 0,
      lanternEmber: 0,
    };
  }

  if (p < 0.34) {
    // Stage 2: Corner Folds along 45° diagonals meeting at center seam (brim remains below)
    const tL = easeInOutCubic(subRange(p, 0.16, 0.31));
    const tR = easeInOutCubic(subRange(p, 0.19, 0.34));
    const topY = -foldedH * 0.5;
    const seamY = topY + triW;
    const botY = foldedH * 0.5;

    // Central triangle body + remaining lower brim strip
    pushQuad(
      tris,
      { x: -hw, y: seamY, z: -0.6 },
      { x: hw, y: seamY, z: -0.6 },
      { x: hw, y: botY, z: -0.6 },
      { x: -hw, y: botY, z: -0.6 },
      [0, 0.42],
      [1, 0.42],
      [1, 0.5],
      [0, 0.5],
      0,
    );
    tris.push({
      v0: { x: 0, y: topY, z: -0.6 },
      v1: { x: hw, y: seamY, z: -0.6 },
      v2: { x: -hw, y: seamY, z: -0.6 },
      u0: 0.5,
      v0t: 0,
      u1: 1,
      v1t: 0.42,
      u2: 0,
      v2t: 0.42,
      creaseAlpha: 0.08,
    });

    // Left corner flap folding inward around 45° crease (0, topY) -> (-triW, seamY)
    const lTip = rotateAroundAxis(
      { x: -hw, y: topY, z: 0.6 },
      { x: 0, y: topY, z: 0.6 },
      { x: -triW, y: triW, z: 0 },
      -tL * Math.PI,
    );
    tris.push({
      v0: { x: 0, y: topY, z: 0.6 },
      v1: { x: -triW, y: seamY, z: 0.6 },
      v2: lTip,
      u0: 0.5,
      v0t: 0,
      u1: 0,
      v1t: 0.42,
      u2: 0,
      v2t: 0,
      creaseAlpha: 0.14,
    });

    // Right corner flap folding inward (slightly staggered)
    const rTip = rotateAroundAxis(
      { x: hw, y: topY, z: 0.9 },
      { x: 0, y: topY, z: 0.9 },
      { x: triW, y: triW, z: 0 },
      tR * Math.PI,
    );
    tris.push({
      v0: { x: 0, y: topY, z: 0.9 },
      v1: rTip,
      v2: { x: triW, y: seamY, z: 0.9 },
      u0: 0.5,
      v0t: 0,
      u1: 1,
      v1t: 0,
      u2: 1,
      v2t: 0.42,
      creaseAlpha: 0.14,
    });

    return {
      triangles: tris,
      rotX: lerp(0.22, 0.28, tR),
      rotY: lerp(-0.08, 0.06, tR),
      rotZ: 0,
      lanternEmber: 0,
    };
  }

  if (p < 0.48) {
    // Stage 3: Brim Fold (paper hat) — front brim +Z, back brim -Z fold 180° up
    const t = easeInOutCubic(subRange(p, 0.34, 0.48));
    const topY = -foldedH * 0.5;
    const seamY = topY + triW;
    const hatBaseY = seamY;

    // Hat triangle core
    tris.push(
      {
        v0: { x: 0, y: topY, z: 1.0 },
        v1: { x: triW, y: hatBaseY, z: 1.0 },
        v2: { x: -triW, y: hatBaseY, z: 1.0 },
        u0: 0.5,
        v0t: 0,
        u1: 1,
        v1t: 0.42,
        u2: 0,
        v2t: 0.42,
        creaseAlpha: 0.12,
      },
      {
        v0: { x: 0, y: topY, z: -1.0 },
        v1: { x: -triW, y: hatBaseY, z: -1.0 },
        v2: { x: triW, y: hatBaseY, z: -1.0 },
        u0: 0.5,
        v0t: 0,
        u1: 0,
        v1t: 0.42,
        u2: 1,
        v2t: 0.42,
        creaseAlpha: 0.12,
      },
    );

    const brimFrontAngle = -t * Math.PI;
    const brimBackAngle = t * Math.PI;
    const bfL = rotateAroundAxis(
      { x: -triW, y: hatBaseY + brimH, z: 2.0 },
      { x: -triW, y: hatBaseY, z: 2.0 },
      { x: 1, y: 0, z: 0 },
      brimFrontAngle,
    );
    const bfR = rotateAroundAxis(
      { x: triW, y: hatBaseY + brimH, z: 2.0 },
      { x: triW, y: hatBaseY, z: 2.0 },
      { x: 1, y: 0, z: 0 },
      brimFrontAngle,
    );
    const bbL = rotateAroundAxis(
      { x: -triW, y: hatBaseY + brimH, z: -2.0 },
      { x: -triW, y: hatBaseY, z: -2.0 },
      { x: 1, y: 0, z: 0 },
      brimBackAngle,
    );
    const bbR = rotateAroundAxis(
      { x: triW, y: hatBaseY + brimH, z: -2.0 },
      { x: triW, y: hatBaseY, z: -2.0 },
      { x: 1, y: 0, z: 0 },
      brimBackAngle,
    );
    pushQuad(
      tris,
      { x: -triW, y: hatBaseY, z: 2.0 },
      { x: triW, y: hatBaseY, z: 2.0 },
      bfR,
      bfL,
      [0, 0.42],
      [1, 0.42],
      [1, 0.5],
      [0, 0.5],
      0.16,
    );
    pushQuad(
      tris,
      { x: triW, y: hatBaseY, z: -2.0 },
      { x: -triW, y: hatBaseY, z: -2.0 },
      bbL,
      bbR,
      [1, 0.42],
      [0, 0.42],
      [0, 0.5],
      [1, 0.5],
      0.16,
    );

    return {
      triangles: tris,
      rotX: lerp(0.28, 0.24, t),
      rotY: lerp(0.06, -0.18, t),
      rotZ: 0,
      lanternEmber: 0,
    };
  }

  if (p < 0.62) {
    // Stage 4: Open into hollow pyramid (F_mid / K_mid expand in ±Z), yaw 90° & squash to standing diamond
    const t = easeInOutCubic(subRange(p, 0.48, 0.62));
    const spreadX = lerp(triW, 0, t);
    const openZ = Math.sin(t * Math.PI * 0.5) * D;
    const apex = { x: 0, y: -D, z: 0 };
    const left = { x: -lerp(triW, D, t), y: D * 0.15, z: 0 };
    const right = { x: lerp(triW, D, t), y: D * 0.15, z: 0 };
    const fMid = { x: 0, y: D * lerp(0.15, 1.0, t), z: lerp(openZ, 1.2, t * t) };
    const kMid = { x: 0, y: D * lerp(0.15, 1.0, t), z: -lerp(openZ, 1.2, t * t) };
    const sideL = { x: -spreadX * 0.2 + left.x * 0.9, y: left.y, z: 0 };
    const sideR = { x: spreadX * 0.2 + right.x * 0.9, y: right.y, z: 0 };

    tris.push(
      {
        v0: apex,
        v1: sideR,
        v2: fMid,
        u0: 0.5,
        v0t: 0,
        u1: 1,
        v1t: 0.5,
        u2: 0.5,
        v2t: 1,
        creaseAlpha: 0.16,
      },
      {
        v0: apex,
        v1: fMid,
        v2: sideL,
        u0: 0.5,
        v0t: 0,
        u1: 0.5,
        v1t: 1,
        u2: 0,
        v2t: 0.5,
        creaseAlpha: 0.16,
      },
      {
        v0: apex,
        v1: sideL,
        v2: kMid,
        u0: 0.5,
        v0t: 0,
        u1: 0,
        v1t: 0.5,
        u2: 0.5,
        v2t: 1,
        creaseAlpha: 0.16,
      },
      {
        v0: apex,
        v1: kMid,
        v2: sideR,
        u0: 0.5,
        v0t: 0,
        u1: 0.5,
        v1t: 1,
        u2: 1,
        v2t: 0.5,
        creaseAlpha: 0.16,
      },
    );

    return {
      triangles: tris,
      rotX: lerp(0.24, 0.36, Math.sin(t * Math.PI)),
      rotY: lerp(-0.18, Math.PI * 0.5, t),
      rotZ: 0,
      lanternEmber: 0,
    };
  }

  if (p < 0.72) {
    // Stage 5: Peak Fold — front & back lower diamond flaps hinge 180° up to the apex
    const t = easeInOutCubic(subRange(p, 0.62, 0.72));
    const apex = { x: 0, y: -D, z: 0 };
    const left = { x: -D, y: D * 0.15, z: 0 };
    const right = { x: D, y: D * 0.15, z: 0 };
    const frontTip = rotateAroundAxis(
      { x: 0, y: D, z: 1.5 },
      { x: 0, y: D * 0.15, z: 1.5 },
      { x: 1, y: 0, z: 0 },
      -t * Math.PI,
    );
    const backTip = rotateAroundAxis(
      { x: 0, y: D, z: -1.5 },
      { x: 0, y: D * 0.15, z: -1.5 },
      { x: 1, y: 0, z: 0 },
      t * Math.PI,
    );

    tris.push(
      {
        v0: apex,
        v1: right,
        v2: left,
        u0: 0.5,
        v0t: 0,
        u1: 1,
        v1t: 0.5,
        u2: 0,
        v2t: 0.5,
        creaseAlpha: 0.14,
      },
      {
        v0: frontTip,
        v1: left,
        v2: right,
        u0: 0.5,
        v0t: 1,
        u1: 0,
        v1t: 0.5,
        u2: 1,
        v2t: 0.5,
        creaseAlpha: 0.18,
      },
      {
        v0: backTip,
        v1: right,
        v2: left,
        u0: 0.5,
        v0t: 1,
        u1: 1,
        v1t: 0.5,
        u2: 0,
        v2t: 0.5,
        creaseAlpha: 0.18,
      },
    );

    return {
      triangles: tris,
      rotX: lerp(0.18, 0.24, t),
      rotY: lerp(Math.PI * 0.5, Math.PI * 0.15, t),
      rotZ: 0,
      lanternEmber: 0,
    };
  }

  // Stage 6 & 7: Boat Bloom (0.72 -> 0.86) and Buoyant 3/4 Sail (0.86 -> 1.00)
  const bloom = easeInOutCubic(subRange(p, 0.72, 0.86));
  const sailT = subRange(p, 0.86, 1.0);
  const prowX = lerp(D, D * 1.44, bloom);
  const hullY = lerp(D * 0.15, D * 0.12, bloom);
  const keelY = lerp(D * 0.15, D * 0.44, bloom);
  const gunwaleZ = lerp(0.02, D * 0.38, bloom);
  const sailTopY = lerp(-D, -D * 0.86, bloom);
  const ember = clamp(subRange(p, 0.78, 0.9), 0, 1);

  const prow = { x: prowX, y: hullY - D * 0.16 * bloom, z: 0 };
  const stern = { x: -prowX, y: hullY - D * 0.16 * bloom, z: 0 };
  const keelF = { x: prowX * 0.46, y: keelY, z: 0 };
  const keelB = { x: -prowX * 0.46, y: keelY, z: 0 };
  const gunL = { x: 0, y: hullY - D * 0.08 * bloom, z: gunwaleZ };
  const gunR = { x: 0, y: hullY - D * 0.08 * bloom, z: -gunwaleZ };
  const sailPeak = { x: 0, y: sailTopY, z: 0 };

  // Outer hull panels
  tris.push(
    {
      v0: prow,
      v1: gunL,
      v2: keelF,
      u0: 1,
      v0t: 0.35,
      u1: 0.5,
      v1t: 0.45,
      u2: 0.72,
      v2t: 0.95,
      creaseAlpha: 0.18,
    },
    {
      v0: gunL,
      v1: keelB,
      v2: keelF,
      u0: 0.5,
      v0t: 0.45,
      u1: 0.28,
      v1t: 0.95,
      u2: 0.72,
      v2t: 0.95,
      creaseAlpha: 0.14,
    },
    {
      v0: stern,
      v1: keelB,
      v2: gunL,
      u0: 0,
      v0t: 0.35,
      u1: 0.28,
      v1t: 0.95,
      u2: 0.5,
      v2t: 0.45,
      creaseAlpha: 0.18,
    },
    {
      v0: prow,
      v1: keelF,
      v2: gunR,
      u0: 1,
      v0t: 0.35,
      u1: 0.72,
      v1t: 0.95,
      u2: 0.5,
      v2t: 0.45,
      creaseAlpha: 0.18,
    },
    {
      v0: gunR,
      v1: keelF,
      v2: keelB,
      u0: 0.5,
      v0t: 0.45,
      u1: 0.72,
      v1t: 0.95,
      u2: 0.28,
      v2t: 0.95,
      creaseAlpha: 0.14,
    },
    {
      v0: stern,
      v1: gunR,
      v2: keelB,
      u0: 0,
      v0t: 0.35,
      u1: 0.5,
      v1t: 0.45,
      u2: 0.28,
      v2t: 0.95,
      creaseAlpha: 0.18,
    },
    // Central faceted sail (warm interior ember glow as the skiff blooms open)
    {
      v0: sailPeak,
      v1: { x: prowX * 0.42, y: hullY + D * 0.1 * bloom, z: 0 },
      v2: { x: -prowX * 0.42, y: hullY + D * 0.1 * bloom, z: 0 },
      u0: 0.5,
      v0t: 0,
      u1: 0.8,
      v1t: 0.52,
      u2: 0.2,
      v2t: 0.52,
      creaseAlpha: 0.2,
      lanternGlow: ember,
    },
  );

  return {
    triangles: tris,
    rotX: lerp(0.24, 0.34, bloom) + Math.sin(sailT * Math.PI * 2) * 0.04,
    rotY: lerp(Math.PI * 0.15, -0.42, bloom) + Math.sin(sailT * Math.PI) * 0.12,
    rotZ: Math.sin(sailT * Math.PI * 2) * 0.06,
    lanternEmber: ember,
  };
}

/**
 * Draws a textured triangle onto a Canvas2D context using an affine transform and
 * `0.48px` centroid seam padding so adjacent mesh triangles have zero hairline cracks.
 */
function drawTexturedTriangle(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource,
  texW: number,
  texH: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  u2: number,
  v2: number,
  shade: number,
  creaseAlpha: number,
  lanternGlow: number,
): void {
  const cx = (x0 + x1 + x2) / 3;
  const cy = (y0 + y1 + y2) / 3;
  const pad = (x: number, y: number): [number, number] => {
    const dx = x - cx;
    const dy = y - cy;
    const len = Math.hypot(dx, dy) || 1;
    return [x + (dx / len) * SEAM_PAD_PX, y + (dy / len) * SEAM_PAD_PX];
  };
  const [px0, py0] = pad(x0, y0);
  const [px1, py1] = pad(x1, y1);
  const [px2, py2] = pad(x2, y2);

  const sx0 = u0 * texW;
  const sy0 = v0 * texH;
  const sx1 = u1 * texW;
  const sy1 = v1 * texH;
  const sx2 = u2 * texW;
  const sy2 = v2 * texH;
  const denom = sx0 * (sy1 - sy2) + sx1 * (sy2 - sy0) + sx2 * (sy0 - sy1);
  if (Math.abs(denom) < 1e-4) return;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(px0, py0);
  ctx.lineTo(px1, py1);
  ctx.lineTo(px2, py2);
  ctx.closePath();
  ctx.clip();

  const m11 = (x0 * (sy1 - sy2) + x1 * (sy2 - sy0) + x2 * (sy0 - sy1)) / denom;
  const m12 = (y0 * (sy1 - sy2) + y1 * (sy2 - sy0) + y2 * (sy0 - sy1)) / denom;
  const m21 = (x0 * (sx2 - sx1) + x1 * (sx0 - sx2) + x2 * (sx1 - sx0)) / denom;
  const m22 = (y0 * (sx2 - sx1) + y1 * (sx0 - sx2) + y2 * (sx1 - sx0)) / denom;
  const dx =
    (x0 * (sx1 * sy2 - sx2 * sy1) + x1 * (sx2 * sy0 - sx0 * sy2) + x2 * (sx0 * sy1 - sx1 * sy0)) /
    denom;
  const dy =
    (y0 * (sx1 * sy2 - sx2 * sy1) + y1 * (sx2 * sy0 - sx0 * sy2) + y2 * (sx0 * sy1 - sx1 * sy0)) /
    denom;

  ctx.transform(m11, m12, m21, m22, dx, dy);
  ctx.drawImage(img, 0, 0, texW, texH);
  ctx.restore();

  if (shade > 0.01) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(px0, py0);
    ctx.lineTo(px1, py1);
    ctx.lineTo(px2, py2);
    ctx.closePath();
    ctx.fillStyle = `rgba(18, 14, 10, ${Math.min(0.45, shade).toFixed(3)})`;
    ctx.fill();
    ctx.restore();
  }

  if (lanternGlow > 0.02) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(px0, py0);
    ctx.lineTo(px1, py1);
    ctx.lineTo(px2, py2);
    ctx.closePath();
    ctx.fillStyle = `rgba(255, 212, 132, ${(lanternGlow * 0.28).toFixed(3)})`;
    ctx.fill();
    ctx.restore();
  }

  if (creaseAlpha > 0.01) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.closePath();
    ctx.strokeStyle = `rgba(48, 34, 18, ${creaseAlpha.toFixed(3)})`;
    ctx.lineWidth = 0.75;
    ctx.stroke();
    ctx.restore();
  }
}

interface ActivePaperMotion {
  opts: PaperMotionPlayOptions;
  durationMs: number;
  elapsedMs: number;
  completed: boolean;
  seed: number;
  bounds: PaperMotionBounds;
  lastX: number;
  lastY: number;
  lastRippleMs: number;
  lastMoteMs: number;
  fiberBurstSpawned: boolean;
  bloomRippleSpawned: boolean;
  lastDraftMs: number;
}

/**
 * Shared HiDPI Canvas2D 3D paper-tuck engine supporting Organic Crumple Ball (`crumple`)
 * and Continuous 6-Stage Origami Boat (`origami`) ceremonies.
 */
export class PaperMotionEngine {
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly trails = new PaperMotionTrailSystem();
  private active: ActivePaperMotion | null = null;
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private drainingTrails = false;
  private viewW = 0;
  private viewH = 0;
  private dpr = 1;
  private readonly handleResize: () => void;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d');
    this.handleResize = () => this.resize();
    this.resize();
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', this.handleResize);
    }
  }

  public isActive(): boolean {
    return this.active !== null;
  }

  public resize(): void {
    if (typeof window === 'undefined') return;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.viewW = Math.max(1, window.innerWidth || 1);
    this.viewH = Math.max(1, window.innerHeight || 1);
    this.canvas.width = Math.round(this.viewW * this.dpr);
    this.canvas.height = Math.round(this.viewH * this.dpr);
    this.ctx?.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  public play(opts: PaperMotionPlayOptions): void {
    this.cancelAndSettle();
    if (opts.reducedMotion || !this.ctx) {
      opts.onComplete?.();
      return;
    }

    const durationMs = PAPER_MOTION_DURATIONS_MS[opts.mode][opts.direction];
    this.drainingTrails = false;
    this.trails.clear();
    this.trails.setPalette(opts.timeOfDay);
    this.active = {
      opts,
      durationMs,
      elapsedMs: 0,
      completed: false,
      seed: opts.seed ?? 1,
      bounds: { ...opts.bounds },
      lastX: opts.bounds.centerX,
      lastY: opts.bounds.centerY,
      lastRippleMs: -200,
      lastMoteMs: -120,
      fiberBurstSpawned: false,
      bloomRippleSpawned: false,
      lastDraftMs: -120,
    };

    opts.onSoundCue?.(opts.mode, opts.direction);
    this.canvas.classList.add('is-active');
    this.resize();
    // Paint frame 0 synchronously so there is zero 1-frame blink when the DOM sheet hides.
    this.renderFrame(this.active, opts.direction === 'open' ? 1 : 0, 0);
    this.lastTimestamp = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.scheduleNextFrame();
  }

  /** Cancels any active animation and settles idempotently (onComplete fires at most once). */
  public cancelAndSettle(): void {
    const prev = this.active;
    this.active = null;
    this.drainingTrails = false;
    this.trails.clear();
    this.stopRaf();
    if (this.ctx) {
      this.ctx.clearRect(0, 0, this.viewW, this.viewH);
    }
    this.canvas.classList.remove('is-active');
    if (prev && !prev.completed) {
      prev.completed = true;
      prev.opts.onComplete?.();
    }
  }

  public dispose(): void {
    this.active = null;
    this.drainingTrails = false;
    this.trails.clear();
    this.stopRaf();
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', this.handleResize);
    }
    if (this.ctx) {
      this.ctx.clearRect(0, 0, this.viewW, this.viewH);
    }
    this.canvas.classList.remove('is-active');
  }

  private scheduleNextFrame(): void {
    if (typeof requestAnimationFrame === 'undefined') return;
    this.rafId = requestAnimationFrame((ts) => this.tick(ts));
  }

  private stopRaf(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private tick(timestamp: number): void {
    this.rafId = null;
    const dtMs = Math.max(0, Math.min(80, timestamp - this.lastTimestamp));
    this.lastTimestamp = timestamp;

    const current = this.active;
    if (!current) {
      if (this.drainingTrails && this.ctx) {
        this.trails.update(dtMs);
        this.ctx.clearRect(0, 0, this.viewW, this.viewH);
        this.trails.render(this.ctx);
        if (this.trails.hasActiveParticles()) {
          this.scheduleNextFrame();
          return;
        }
        this.drainingTrails = false;
        this.ctx.clearRect(0, 0, this.viewW, this.viewH);
        this.canvas.classList.remove('is-active');
      }
      return;
    }

    current.elapsedMs = Math.min(current.durationMs, current.elapsedMs + dtMs);
    const rawT = clamp(current.elapsedMs / current.durationMs, 0, 1);
    const p = current.opts.direction === 'open' ? 1 - rawT : rawT;

    this.renderFrame(current, p, dtMs);

    if (current.elapsedMs >= current.durationMs) {
      this.active = null;
      this.trails.spawnArrivalHalo(current.bounds.targetX, current.bounds.targetY);
      this.drainingTrails = this.trails.hasActiveParticles();
      if (!current.completed) {
        current.completed = true;
        current.opts.onComplete?.();
      }
      if (this.drainingTrails && this.ctx) {
        this.scheduleNextFrame();
      } else {
        if (this.ctx) {
          this.ctx.clearRect(0, 0, this.viewW, this.viewH);
        }
        this.canvas.classList.remove('is-active');
      }
      return;
    }
    this.scheduleNextFrame();
  }

  private renderFrame(motion: ActivePaperMotion, p: number, dtMs: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.clearRect(0, 0, this.viewW, this.viewH);

    this.trails.update(dtMs);
    this.trails.render(ctx);

    const { bounds, opts } = motion;
    if (p < 0.003) {
      // Flat exact blit at rest so zero triangulation seams ever show.
      ctx.drawImage(
        opts.frontTexture,
        bounds.centerX - bounds.width * 0.5,
        bounds.centerY - bounds.height * 0.5,
        bounds.width,
        bounds.height,
      );
      return;
    }

    let cx = bounds.centerX;
    let cy = bounds.centerY;
    let scale = 1;
    let rotX = 0;
    let rotY = 0;
    let rotZ = 0;
    let triangles: PaperTriangle[];
    let lanternEmber = 0;

    if (opts.mode === 'crumple') {
      triangles = buildCrumpleGeometry(p, bounds.width, bounds.height, motion.seed);
      const flightT = easeInOutCubic(subRange(p, 0.56, 1.0));
      const midX = (bounds.centerX + bounds.targetX) * 0.5;
      const midY = Math.min(bounds.centerY, bounds.targetY) - 110;
      const u = 1 - flightT;
      cx = u * u * bounds.centerX + 2 * u * flightT * midX + flightT * flightT * bounds.targetX;
      cy = u * u * bounds.centerY + 2 * u * flightT * midY + flightT * flightT * bounds.targetY;
      scale = lerp(1, 0.16, flightT);
      rotZ = flightT * Math.PI * 1.9;
      rotX = flightT * 1.4;
      rotY = flightT * 1.8;

      if (!motion.fiberBurstSpawned && p >= 0.34) {
        motion.fiberBurstSpawned = true;
        this.trails.spawnFiberBurst(cx, cy, 12);
      }
      if (p > 0.56 && dtMs > 0) {
        const speed =
          Math.hypot(cx - motion.lastX, cy - motion.lastY) / Math.max(0.016, dtMs / 1000);
        this.trails.pushPathPoint(cx, cy, speed, 'crumple');
        if (flightT > 0.15 && flightT < 0.75 && motion.elapsedMs - motion.lastDraftMs >= 95) {
          motion.lastDraftMs = motion.elapsedMs;
          const angle = Math.atan2(cy - motion.lastY, cx - motion.lastX);
          this.trails.spawnDraftStreak(cx, cy, angle, 34);
        }
      }
    } else {
      const origami = buildOrigamiGeometry(p, bounds.width, bounds.height);
      triangles = origami.triangles;
      rotX = origami.rotX;
      rotY = origami.rotY;
      rotZ = origami.rotZ;
      lanternEmber = origami.lanternEmber;
      const flightT = easeInOutCubic(subRange(p, 0.84, 1.0));
      const midX = (bounds.centerX + bounds.targetX) * 0.5;
      const midY = Math.min(bounds.centerY, bounds.targetY) - 72;
      const u = 1 - flightT;
      cx = u * u * bounds.centerX + 2 * u * flightT * midX + flightT * flightT * bounds.targetX;
      cy = u * u * bounds.centerY + 2 * u * flightT * midY + flightT * flightT * bounds.targetY;
      scale = lerp(1, 0.14, flightT);

      if (!motion.bloomRippleSpawned && p >= 0.78) {
        motion.bloomRippleSpawned = true;
        this.trails.spawnRipple(cx, cy + bounds.height * 0.14 * scale, 14);
      }
      if (p >= 0.78 && dtMs > 0) {
        const speed =
          Math.hypot(cx - motion.lastX, cy - motion.lastY) / Math.max(0.016, dtMs / 1000);
        this.trails.pushPathPoint(cx, cy + 6 * scale, speed, 'origami');
        if (motion.elapsedMs - motion.lastRippleMs >= 140) {
          motion.lastRippleMs = motion.elapsedMs;
          this.trails.spawnRipple(cx, cy + 12 * scale, 10);
        }
        if (motion.elapsedMs - motion.lastMoteMs >= 85) {
          motion.lastMoteMs = motion.elapsedMs;
          this.trails.spawnLanternMote(cx, cy - 8 * scale);
        }
      }
    }
    motion.lastX = cx;
    motion.lastY = cy;

    // Soft detached contact shadow beneath the folding paper
    const shadowAlpha = (1 - subRange(p, 0.82, 1.0)) * 0.22;
    if (shadowAlpha > 0.01) {
      ctx.save();
      ctx.fillStyle = `rgba(6, 11, 16, ${shadowAlpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(
        cx,
        cy + bounds.height * 0.28 * scale,
        bounds.width * 0.34 * scale,
        bounds.height * 0.08 * scale,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.restore();
    }

    const projected = triangles.map((tri) => {
      const r0 = rotateZ(rotateY(rotateX(tri.v0, rotX), rotY), rotZ);
      const r1 = rotateZ(rotateY(rotateX(tri.v1, rotX), rotY), rotZ);
      const r2 = rotateZ(rotateY(rotateX(tri.v2, rotX), rotY), rotZ);
      const avgZ = (r0.z + r1.z + r2.z) / 3;

      const proj = (v: Vec3D): [number, number] => {
        const d = CAMERA_FOV / Math.max(120, CAMERA_FOV - v.z * scale);
        return [cx + v.x * scale * d, cy + v.y * scale * d];
      };
      const p0 = proj(r0);
      const p1 = proj(r1);
      const p2 = proj(r2);

      // Normal for shading and front/back face selection
      const ax = r1.x - r0.x;
      const ay = r1.y - r0.y;
      const az = r1.z - r0.z;
      const bx = r2.x - r0.x;
      const by = r2.y - r0.y;
      const bz = r2.z - r0.z;
      const nx = ay * bz - az * by;
      const ny = az * bx - ax * bz;
      const nz = ax * by - ay * bx;
      const nLen = Math.hypot(nx, ny, nz) || 1;
      const lightDot = (nx * -0.25 + ny * -0.45 + nz * 0.86) / nLen;
      const isFront = nz >= 0;
      const shade = clamp(0.42 - Math.abs(lightDot) * 0.42, 0, 0.36);

      return { tri, p0, p1, p2, avgZ, isFront, shade };
    });

    projected.sort((a, b) => a.avgZ - b.avgZ);

    for (const item of projected) {
      const { tri, p0, p1, p2, isFront, shade } = item;
      const tex = isFront ? opts.frontTexture : opts.backTexture;
      drawTexturedTriangle(
        ctx,
        tex,
        opts.textureWidth,
        opts.textureHeight,
        p0[0],
        p0[1],
        p1[0],
        p1[1],
        p2[0],
        p2[1],
        tri.u0,
        tri.v0t,
        tri.u1,
        tri.v1t,
        tri.u2,
        tri.v2t,
        shade,
        tri.creaseAlpha,
        tri.lanternGlow ?? lanternEmber * 0.15,
      );
    }
  }
}

export function getPaperMotionDurationMs(
  mode: PaperMotionMode,
  direction: PaperMotionDirection,
): number {
  return PAPER_MOTION_DURATIONS_MS[mode][direction];
}
