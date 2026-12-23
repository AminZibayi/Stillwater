import { WORLD_SIZE_X, WORLD_SIZE_Z, toroidalDeltaX, toroidalDeltaZ } from '@/content/biomes';
import { ISO_SQUASH, type TimeOfDay, type WeatherMode, worldToIso } from '@/content/palettes';
import { clamp, lerp } from '@/core/math';
import { type Container, type Graphics, Sprite, type Texture } from 'pixi.js';
import { lerpHexColor } from './color';

export interface FireflyAnchor {
  x: number;
  z: number;
  kind: 'shrine' | 'reed' | 'willow' | 'bank';
}

/** World-space prioritized objective that sparse environmental guides softly bias toward. */
export interface SmartGuidanceTarget {
  /** World-space X coordinate of the prioritized objective. */
  x: number;
  /** World-space Z coordinate of the prioritized objective. */
  z: number;
  /** Passive bias strength in [0, 1] (higher during onboarding, gentler post-release). */
  passiveStrength: number;
}

interface FireflyTrailPoint {
  x: number;
  z: number;
  h: number;
}

type FireflyFlashState = 'rest' | 'rise' | 'decay';

interface AutonomousFirefly {
  x: number;
  z: number;
  h: number;
  vx: number;
  vz: number;
  vh: number;
  anchorX: number;
  anchorZ: number;
  anchorKind: FireflyAnchor['kind'];
  wanderAngle: number;
  wanderTimer: number;
  flashState: FireflyFlashState;
  flashAge: number;
  flashDuration: number;
  restDuration: number;
  prev1: FireflyTrailPoint;
  prev2: FireflyTrailPoint;
  hueVariant: number;
  orbitDir: number;
  phase: number;
  haloSprite: Sprite;
}

const FIREFLY_COUNT = 34;
const FIREFLY_RECYCLE_DIST = 980;
const FIREFLY_RISE_SEC = 0.18;
const FIREFLY_PEAK_CHARTREUSE = 0xe8f078;
const FIREFLY_WARM_GOLD = 0xf4cf76;
const FIREFLY_SUMI_CORE = 0x10161b;

/** 34 autonomous world-space fireflies anchored to shrines, reeds, willows and banks. */
export class FireflySystem {
  private readonly fireflies: AutonomousFirefly[] = [];
  private fireflyAmbientAlpha = 0;
  private firefliesSeeded = false;
  private firefliesSeededWithAnchors = false;
  private fireflyTrailTimer = 0;
  private readonly shrineFireflyCharge = new Map<string, number>();
  private lastShrineAnchors: readonly FireflyAnchor[] = [];
  private bellNudgeTimer = 0;
  private bellNudgeX = 0;
  private bellNudgeZ = 0;

  constructor(
    private readonly glowTex: Texture,
    private readonly haloLayer: Container,
    private readonly bodyGfx: Graphics,
    private readonly reflectGfx: Graphics,
  ) {
    // 34 autonomous world-space fireflies with radial glow halos and staggered natural flash cycles
    for (let i = 0; i < FIREFLY_COUNT; i++) {
      const haloSprite = new Sprite(this.glowTex);
      haloSprite.anchor.set(0.5);
      haloSprite.blendMode = 'screen';
      haloSprite.alpha = 0;
      haloSprite.visible = false;
      this.haloLayer.addChild(haloSprite);

      const flashDuration = 0.57 + Math.random() * 0.16;
      const restDuration = 1.5 + Math.random() * 3.0;
      const roll = Math.random();
      let flashState: FireflyFlashState = 'rest';
      let flashAge = Math.random() * restDuration;
      if (roll < 0.08) {
        flashState = 'rise';
        flashAge = Math.random() * FIREFLY_RISE_SEC;
      } else if (roll < 0.28) {
        flashState = 'decay';
        flashAge = Math.random() * flashDuration;
      }

      this.fireflies.push({
        x: 0,
        z: 0,
        h: 16 + Math.random() * 24,
        vx: 0,
        vz: 0,
        vh: 0,
        anchorX: 0,
        anchorZ: 0,
        anchorKind: 'reed',
        wanderAngle: Math.random() * Math.PI * 2,
        wanderTimer: 0.4 + Math.random() * 1.8,
        flashState,
        flashAge,
        flashDuration,
        restDuration,
        prev1: { x: 0, z: 0, h: 16 },
        prev2: { x: 0, z: 0, h: 16 },
        hueVariant: Math.random(),
        orbitDir: i % 2 === 0 ? 1 : -1,
        phase: Math.random() * Math.PI * 2,
        haloSprite,
      });
    }
  }

  private shrinePoolKey(x: number, z: number): string {
    const wx = ((x % WORLD_SIZE_X) + WORLD_SIZE_X) % WORLD_SIZE_X;
    const wz = ((z % WORLD_SIZE_Z) + WORLD_SIZE_Z) % WORLD_SIZE_Z;
    return `${Math.round(wx / 32)},${Math.round(wz / 32)}`;
  }

  private getShrineCharge(x: number, z: number): number {
    return this.shrineFireflyCharge.get(this.shrinePoolKey(x, z)) ?? 1;
  }

  /** Drains nearby shrine firefly charge pools when oars splash, a bell chimes, or a lantern is released. */
  private drainShrinePoolsNear(wx: number, wz: number, radius: number, amount: number): void {
    const reach = radius + 45;
    for (const a of this.lastShrineAnchors) {
      if (a.kind !== 'shrine') continue;
      const d = Math.hypot(toroidalDeltaX(wx, a.x), toroidalDeltaZ(wz, a.z));
      if (d <= reach) {
        const key = this.shrinePoolKey(a.x, a.z);
        const cur = this.shrineFireflyCharge.get(key) ?? 1;
        const falloff = clamp(1 - d / reach, 0.35, 1);
        this.shrineFireflyCharge.set(key, clamp(cur - amount * falloff, 0, 1));
      }
    }
  }

  /** Depletes a shrine's firefly pool while the boat lingers beside it, then slowly refills it when undisturbed. */
  private updateShrineFireflyPools(
    dt: number,
    boatX: number,
    boatZ: number,
    anchors: readonly FireflyAnchor[] | undefined,
  ): void {
    if (anchors) {
      this.lastShrineAnchors = anchors;
      for (const a of anchors) {
        if (a.kind !== 'shrine') continue;
        const key = this.shrinePoolKey(a.x, a.z);
        if (!this.shrineFireflyCharge.has(key)) {
          this.shrineFireflyCharge.set(key, 1);
        }
        const d = Math.hypot(toroidalDeltaX(boatX, a.x), toroidalDeltaZ(boatZ, a.z));
        const cur = this.shrineFireflyCharge.get(key) ?? 1;
        if (d < 155) {
          // Gentle depletion while the boat lingers right beside the stone shrine
          this.shrineFireflyCharge.set(key, clamp(cur - 0.075 * dt, 0, 1));
        } else if (cur < 1) {
          // Slow natural refill (~42s from 0 -> 1) once undisturbed
          this.shrineFireflyCharge.set(key, clamp(cur + 0.024 * dt, 0, 1));
        }
      }
    }
  }

  /**
   * Water Bell call-and-response: for ~3s, nearby fireflies brighten and drift
   * coherently toward the current guidance target before resuming idle wander.
   */
  public triggerBellNudge(boatX: number, boatZ: number): void {
    this.bellNudgeTimer = 3.0;
    this.bellNudgeX = boatX;
    this.bellNudgeZ = boatZ;
  }

  /** Scatters nearby world-space fireflies upward and outward when oars splash or disturb the water. */
  public scatterFirefliesNear(wx: number, wz: number, radius = 120): void {
    this.drainShrinePoolsNear(wx, wz, radius, 0.26);
    if (!this.firefliesSeeded || radius <= 0) return;
    for (const ff of this.fireflies) {
      const dx = toroidalDeltaX(wx, ff.x);
      const dz = toroidalDeltaZ(wz, ff.z);
      const dist = Math.hypot(dx, dz);
      if (dist >= radius) continue;

      const strength = clamp(1 - dist / radius, 0.2, 1);
      let ox: number;
      let oz: number;
      if (dist > 0.001) {
        ox = dx / dist;
        oz = dz / dist;
      } else {
        const a = Math.random() * Math.PI * 2;
        ox = Math.cos(a);
        oz = Math.sin(a);
      }
      const impulse = (60 + Math.random() * 56) * strength;
      ff.vx += ox * impulse + (Math.random() - 0.5) * 18;
      ff.vz += oz * impulse + (Math.random() - 0.5) * 14;
      ff.vh += (28 + Math.random() * 28) * strength;
      ff.wanderAngle = Math.atan2(oz, ox) + (Math.random() - 0.5) * 0.55;
      ff.wanderTimer = 0.65 + Math.random() * 0.65;
      if (ff.flashState === 'rest' && Math.random() < 0.65) {
        ff.flashState = 'rise';
        ff.flashAge = 0;
      }
    }
  }

  private pickFireflyAnchor(
    camX: number,
    camZ: number,
    anchors: readonly FireflyAnchor[] | undefined,
    idx: number,
    preferEdge: boolean,
  ): { x: number; z: number; kind: FireflyAnchor['kind'] } {
    if (anchors && anchors.length > 0) {
      const nearby: { x: number; z: number; kind: FireflyAnchor['kind']; weight: number }[] = [];
      let totalWeight = 0;
      for (const a of anchors) {
        const dx = toroidalDeltaX(camX, a.x);
        const dz = toroidalDeltaZ(camZ, a.z);
        const d = Math.hypot(dx, dz);
        if (d > 920) continue;
        if (preferEdge && d < 280) continue;
        const shrineCharge = a.kind === 'shrine' ? this.getShrineCharge(a.x, a.z) : 1;
        if (a.kind === 'shrine' && shrineCharge < 0.14) continue;
        const weight =
          a.kind === 'shrine'
            ? 2.2 * shrineCharge
            : a.kind === 'willow'
              ? 1.5
              : a.kind === 'reed'
                ? 1.35
                : 1.0;
        nearby.push({ x: camX + dx, z: camZ + dz, kind: a.kind, weight });
        totalWeight += weight;
      }
      if (nearby.length === 0) {
        for (const a of anchors) {
          const dx = toroidalDeltaX(camX, a.x);
          const dz = toroidalDeltaZ(camZ, a.z);
          if (Math.hypot(dx, dz) > 940) continue;
          const shrineCharge = a.kind === 'shrine' ? this.getShrineCharge(a.x, a.z) : 1;
          if (a.kind === 'shrine' && shrineCharge < 0.14) continue;
          const weight =
            a.kind === 'shrine'
              ? 2.2 * shrineCharge
              : a.kind === 'willow'
                ? 1.5
                : a.kind === 'reed'
                  ? 1.35
                  : 1.0;
          nearby.push({ x: camX + dx, z: camZ + dz, kind: a.kind, weight });
          totalWeight += weight;
        }
      }
      if (nearby.length > 0) {
        let r = Math.random() * totalWeight;
        for (const item of nearby) {
          r -= item.weight;
          if (r <= 0) {
            return { x: item.x, z: item.z, kind: item.kind };
          }
        }
        const last = nearby[nearby.length - 1];
        return { x: last.x, z: last.z, kind: last.kind };
      }
    }

    // World-space fallback distribution when no anchors are currently nearby
    const angle = preferEdge
      ? Math.random() * Math.PI * 2
      : ((idx + 0.5) / FIREFLY_COUNT) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
    const radius = preferEdge
      ? 560 + Math.random() * 280
      : 110 + Math.sqrt(((idx + Math.random()) % FIREFLY_COUNT) / FIREFLY_COUNT) * 690;
    const kind: FireflyAnchor['kind'] = idx % 4 === 0 ? 'willow' : idx % 3 === 0 ? 'bank' : 'reed';
    return {
      x: camX + Math.cos(angle) * radius,
      z: camZ + Math.sin(angle) * radius * 0.88,
      kind,
    };
  }

  private placeFireflyAtAnchor(
    ff: AutonomousFirefly,
    anchorX: number,
    anchorZ: number,
    kind: FireflyAnchor['kind'],
  ): void {
    const angle = Math.random() * Math.PI * 2;
    const spread =
      kind === 'shrine'
        ? 30 + Math.random() * 52
        : kind === 'willow'
          ? 18 + Math.random() * 70
          : 16 + Math.random() * 82;
    const h =
      kind === 'shrine'
        ? 18 + Math.random() * 24
        : kind === 'willow'
          ? 16 + Math.random() * 26
          : 10 + Math.random() * 22;

    ff.anchorX = anchorX;
    ff.anchorZ = anchorZ;
    ff.anchorKind = kind;
    ff.x = anchorX + Math.cos(angle) * spread;
    ff.z = anchorZ + Math.sin(angle) * spread * 0.85;
    ff.h = h;
    ff.vx = (Math.random() - 0.5) * 14;
    ff.vz = (Math.random() - 0.5) * 12;
    ff.vh = (Math.random() - 0.5) * 4;
    ff.wanderAngle = Math.random() * Math.PI * 2;
    ff.wanderTimer = 0.5 + Math.random() * 1.6;
    ff.prev1.x = ff.x;
    ff.prev1.z = ff.z;
    ff.prev1.h = ff.h;
    ff.prev2.x = ff.x;
    ff.prev2.z = ff.z;
    ff.prev2.h = ff.h;
  }

  public updateAndRender(
    dt: number,
    nowSec: number,
    boatX: number,
    boatZ: number,
    speed: number,
    camX: number,
    camZ: number,
    worldViewW: number,
    worldViewH: number,
    timeOfDay: TimeOfDay,
    weather: WeatherMode,
    guidanceTarget: SmartGuidanceTarget | null | undefined,
    fireflyAnchors: readonly FireflyAnchor[] | undefined,
    fireflyHex: number,
  ): void {
    // Deplete/refill per-shrine firefly charge pools based on boat proximity & disturbance
    this.updateShrineFireflyPools(dt, boatX, boatZ, fireflyAnchors);

    // Water Bell resonance window decay
    if (this.bellNudgeTimer > 0) {
      this.bellNudgeTimer = Math.max(0, this.bellNudgeTimer - dt);
    }
    const bellActive =
      this.bellNudgeTimer > 0 && guidanceTarget !== null && guidanceTarget !== undefined;

    // Passive smart drift: 1–3 ordinary fireflies nearest the boat→target corridor
    // gently bias their wander toward the prioritized objective (never orbiting the bow).
    let guidedIdx: ReadonlySet<number> | null = null;
    if (guidanceTarget) {
      const tdx = toroidalDeltaX(boatX, guidanceTarget.x);
      const tdz = toroidalDeltaZ(boatZ, guidanceTarget.z);
      const tdist = Math.hypot(tdx, tdz);
      if (tdist > 60) {
        const dirX = tdx / tdist;
        const dirZ = tdz / tdist;
        const candidates: { idx: number; score: number }[] = [];
        for (let i = 0; i < this.fireflies.length; i++) {
          const ff = this.fireflies[i];
          const fdx = toroidalDeltaX(boatX, ff.x);
          const fdz = toroidalDeltaZ(boatZ, ff.z);
          const d = Math.hypot(fdx, fdz);
          if (d > 520) continue;
          const along = fdx * dirX + fdz * dirZ;
          if (along < -40) continue;
          candidates.push({ idx: i, score: d - along * 0.5 });
        }
        candidates.sort((a, b) => a.score - b.score);
        guidedIdx = new Set(candidates.slice(0, 3).map((c) => c.idx));
      }
    }

    // World-space autonomous fireflies: anchored to shrines, reeds, willows & banks (zero camera lock)
    const targetFireflyAlpha =
      (timeOfDay === 'midnight' ? 0.92 : timeOfDay === 'dusk' ? 0.68 : 0) *
      (weather === 'rain' ? 0.48 : 1.0);
    const hasAnchors = Boolean(fireflyAnchors && fireflyAnchors.length > 0);
    if (!this.firefliesSeeded || (hasAnchors && !this.firefliesSeededWithAnchors)) {
      for (let idx = 0; idx < this.fireflies.length; idx++) {
        const picked = this.pickFireflyAnchor(camX, camZ, fireflyAnchors, idx, false);
        this.placeFireflyAtAnchor(this.fireflies[idx], picked.x, picked.z, picked.kind);
      }
      if (!this.firefliesSeeded) {
        this.fireflyAmbientAlpha = targetFireflyAlpha;
      }
      this.firefliesSeeded = true;
      if (hasAnchors) {
        this.firefliesSeededWithAnchors = true;
      }
    } else {
      this.fireflyAmbientAlpha = lerp(
        this.fireflyAmbientAlpha,
        targetFireflyAlpha,
        Math.min(1, dt * 1.4),
      );
    }

    this.reflectGfx.clear();
    this.bodyGfx.clear();

    this.fireflyTrailTimer += dt;
    const captureTrail = this.fireflyTrailTimer >= 0.045;
    if (captureTrail) {
      this.fireflyTrailTimer %= 0.045;
    }

    const boatIsStill = speed < 10;
    const stillnessFactor = boatIsStill ? clamp(1 - speed / 10, 0, 1) : 0;
    const cullHalfW = worldViewW * 0.72;
    const cullHalfH = (worldViewH / ISO_SQUASH) * 0.72;
    const fbg = this.bodyGfx;
    const frg = this.reflectGfx;

    for (let idx = 0; idx < this.fireflies.length; idx++) {
      const ff = this.fireflies[idx];

      // Recycle fireflies strictly in world space once beyond 980u toroidal distance from camera
      let camDx = toroidalDeltaX(camX, ff.x);
      let camDz = toroidalDeltaZ(camZ, ff.z);
      if (Math.hypot(camDx, camDz) > FIREFLY_RECYCLE_DIST) {
        const picked = this.pickFireflyAnchor(camX, camZ, fireflyAnchors, idx, true);
        this.placeFireflyAtAnchor(ff, picked.x, picked.z, picked.kind);
        camDx = toroidalDeltaX(camX, ff.x);
        camDz = toroidalDeltaZ(camZ, ff.z);
      }

      if (captureTrail) {
        ff.prev2.x = ff.prev1.x;
        ff.prev2.z = ff.prev1.z;
        ff.prev2.h = ff.prev1.h;
        ff.prev1.x = ff.x;
        ff.prev1.z = ff.z;
        ff.prev1.h = ff.h;
      }

      // Natural bioluminescent flash curve: 0.18s chartreuse rise -> ~0.65s warm golden decay -> 1.5-4.5s dark rest
      ff.flashAge += dt;
      let flashIntensity = 0;
      let flashWarmth = 0;
      if (ff.flashState === 'rest') {
        if (ff.flashAge >= ff.restDuration) {
          ff.flashState = 'rise';
          ff.flashAge = 0;
          ff.flashDuration = 0.57 + Math.random() * 0.16;
        }
      } else if (ff.flashState === 'rise') {
        const p = clamp(ff.flashAge / FIREFLY_RISE_SEC, 0, 1);
        flashIntensity = 1 - (1 - p) ** 2;
        flashWarmth = p * 0.22;
        if (ff.flashAge >= FIREFLY_RISE_SEC) {
          ff.flashState = 'decay';
          ff.flashAge = 0;
        }
      } else {
        const p = clamp(ff.flashAge / Math.max(0.25, ff.flashDuration), 0, 1);
        flashIntensity = (1 - p) ** 1.85;
        flashWarmth = 0.22 + p * 0.78;
        if (ff.flashAge >= ff.flashDuration) {
          ff.flashState = 'rest';
          ff.flashAge = 0;
          ff.restDuration = 1.5 + Math.random() * 3.0;
          flashIntensity = 0;
        }
      }

      // While a shrine's firefly charge is depleted, gently release its fireflies to nearby reeds/willows/banks
      if (ff.anchorKind === 'shrine') {
        const charge = this.getShrineCharge(ff.anchorX, ff.anchorZ);
        if (charge < 0.22 && ff.flashState === 'rest' && Math.random() < dt * 0.45) {
          const picked = this.pickFireflyAnchor(camX, camZ, fireflyAnchors, idx, false);
          ff.anchorX = picked.x;
          ff.anchorZ = picked.z;
          ff.anchorKind = picked.kind;
        }
      }

      // Independent wander steering
      ff.wanderTimer -= dt;
      if (ff.wanderTimer <= 0) {
        ff.wanderAngle += (Math.random() - 0.5) * 1.95;
        ff.wanderTimer = 0.75 + Math.random() * 1.75;
      }
      const weave = Math.sin(nowSec * 1.45 + ff.phase) * 0.45;
      let ax = Math.cos(ff.wanderAngle + weave) * 18;
      let az = Math.sin(ff.wanderAngle + weave) * 15;

      // Ecological anchoring: softly orbit shrines or weave around reeds, willows & banks
      const adx = toroidalDeltaX(ff.x, ff.anchorX);
      const adz = toroidalDeltaZ(ff.z, ff.anchorZ);
      const adist = Math.hypot(adx, adz);
      if (ff.anchorKind === 'shrine') {
        const orbitR = 52;
        if (adist > 1) {
          const nx = adx / adist;
          const nz = adz / adist;
          const radialErr = clamp((adist - orbitR) * 0.42, -16, 26);
          ax += nx * radialErr - nz * ff.orbitDir * 15;
          az += nz * radialErr + nx * ff.orbitDir * 13;
        }
      } else if (adist > 118) {
        const pull = clamp((adist - 118) * 0.3, 0, 32);
        ax += (adx / adist) * pull;
        az += (adz / adist) * pull;
      }

      // Gentle curiosity toward the boat hull when resting still (speed < 10) within 220u
      let prefH =
        ff.anchorKind === 'shrine'
          ? 28 + Math.sin(nowSec * 1.05 + ff.phase) * 9
          : 18 + Math.sin(nowSec * 1.35 + ff.phase) * 7;
      if (boatIsStill) {
        const bdx = toroidalDeltaX(ff.x, boatX);
        const bdz = toroidalDeltaZ(ff.z, boatZ);
        const bdist = Math.hypot(bdx, bdz);
        if (bdist < 220 && bdist > 1) {
          const proximity = (1 - bdist / 220) * stillnessFactor;
          const bnx = bdx / bdist;
          const bnz = bdz / bdist;
          if (bdist > 48) {
            ax += bnx * 24 * proximity;
            az += bnz * 20 * proximity;
          } else if (bdist < 26) {
            ax -= bnx * 18 * proximity;
            az -= bnz * 15 * proximity;
          }
          // Soft tangential hover around the lantern-lit hull
          ax += -bnz * ff.orbitDir * 11 * proximity;
          az += bnx * ff.orbitDir * 9 * proximity;
          prefH = lerp(prefH, 16 + Math.sin(nowSec * 1.6 + ff.phase) * 5, proximity * 0.65);
        }
      }

      // Smart sparse guidance: subtle drift toward the prioritized objective,
      // amplified during the Water Bell call-and-response window near the boat.
      if (guidedIdx?.has(idx) && guidanceTarget) {
        const gdx = toroidalDeltaX(ff.x, guidanceTarget.x);
        const gdz = toroidalDeltaZ(ff.z, guidanceTarget.z);
        const gdist = Math.hypot(gdx, gdz);
        if (gdist > 24) {
          const nX = gdx / gdist;
          const nZ = gdz / gdist;
          const bdx = toroidalDeltaX(this.bellNudgeX, ff.x);
          const bdz = toroidalDeltaZ(this.bellNudgeZ, ff.z);
          const nearBoat = Math.hypot(bdx, bdz) <= 480;
          const nudge = bellActive && nearBoat;
          const accel = nudge ? 90 : 30 + 26 * guidanceTarget.passiveStrength;
          ax += nX * accel;
          az += nZ * accel;
          if (nudge && ff.flashState === 'rest' && Math.random() < dt * 2.4) {
            ff.flashState = 'rise';
            ff.flashAge = 0;
          }
        }
      }

      ff.vx += ax * dt;
      ff.vz += az * dt;
      ff.vh += (prefH - ff.h) * 2.2 * dt;

      const drag = Math.exp(-1.75 * dt);
      ff.vx *= drag;
      ff.vz *= drag;
      ff.vh *= Math.exp(-2.6 * dt);

      const spd = Math.hypot(ff.vx, ff.vz);
      if (spd > 145) {
        const scale = 145 / spd;
        ff.vx *= scale;
        ff.vz *= scale;
      }

      ff.x += ff.vx * dt;
      ff.z += ff.vz * dt;
      ff.h = clamp(ff.h + ff.vh * dt, 6, 74);

      // Hide and skip drawing when fireflies are dormant in full daylight
      if (this.fireflyAmbientAlpha <= 0.005) {
        ff.haloSprite.visible = false;
        ff.haloSprite.alpha = 0;
        continue;
      }

      const onScreen = Math.abs(camDx) < cullHalfW && Math.abs(camDz) < cullHalfH;
      if (!onScreen) {
        ff.haloSprite.visible = false;
        ff.haloSprite.alpha = 0;
        continue;
      }

      const iso = worldToIso(ff.x, ff.z);
      const py = iso.y - ff.h;
      const peakColor = lerpHexColor(FIREFLY_PEAK_CHARTREUSE, fireflyHex, ff.hueVariant * 0.25);
      const glowColor = lerpHexColor(peakColor, FIREFLY_WARM_GOLD, flashWarmth);

      // Soft radial halo Sprite on overLayer
      const haloAlpha = flashIntensity * this.fireflyAmbientAlpha * 0.84;
      if (haloAlpha > 0.006) {
        ff.haloSprite.visible = true;
        ff.haloSprite.position.set(iso.x, py);
        const sc = 0.24 + flashIntensity * 0.44;
        ff.haloSprite.scale.set(sc, sc);
        ff.haloSprite.tint = glowColor;
        ff.haloSprite.alpha = haloAlpha;
      } else {
        ff.haloSprite.visible = false;
        ff.haloSprite.alpha = 0;
      }

      // Faint 2-step motion trail while bioluminescent
      if (flashIntensity > 0.05) {
        const d1 = Math.hypot(ff.x - ff.prev1.x, ff.z - ff.prev1.z);
        const d2 = Math.hypot(ff.prev1.x - ff.prev2.x, ff.prev1.z - ff.prev2.z);
        if (d1 < 60 && d2 < 60 && d1 + d2 > 0.4) {
          const p1 = worldToIso(ff.prev1.x, ff.prev1.z);
          const p2 = worldToIso(ff.prev2.x, ff.prev2.z);
          const p1y = p1.y - ff.prev1.h;
          const p2y = p2.y - ff.prev2.h;
          fbg
            .moveTo(p2.x, p2y)
            .lineTo(p1.x, p1y)
            .stroke({
              width: 0.85,
              color: glowColor,
              alpha: flashIntensity * this.fireflyAmbientAlpha * 0.16,
              cap: 'round',
            });
          fbg
            .moveTo(p1.x, p1y)
            .lineTo(iso.x, py)
            .stroke({
              width: 1.15,
              color: glowColor,
              alpha: flashIntensity * this.fireflyAmbientAlpha * 0.3,
              cap: 'round',
            });
        }
      }

      // Tiny dark sumi-ink insect core (#10161b) + luminous abdomen pinpoint
      const bodyAlpha = clamp(this.fireflyAmbientAlpha * (0.3 + flashIntensity * 0.55), 0, 0.82);
      if (bodyAlpha > 0.04) {
        fbg
          .ellipse(iso.x, py - 0.6, 1.35, 0.95)
          .fill({ color: FIREFLY_SUMI_CORE, alpha: bodyAlpha });
      }
      if (flashIntensity > 0.04) {
        fbg.circle(iso.x, py + 0.5, 0.85 + flashIntensity * 0.8).fill({
          color: glowColor,
          alpha: clamp(flashIntensity * this.fireflyAmbientAlpha * 0.95, 0, 0.95),
        });
      }

      // Subtle dim water reflection glint directly on the water surface below low-flying fireflies
      if (flashIntensity > 0.05 && ff.h < 42) {
        const lowFactor = clamp(1 - (ff.h - 6) / 36, 0, 1);
        const reflAlpha = flashIntensity * this.fireflyAmbientAlpha * lowFactor * 0.24;
        if (reflAlpha > 0.008) {
          const rx = 3.0 + flashIntensity * 4.6 * lowFactor;
          const ry = Math.max(1.1, rx * ISO_SQUASH * 0.52);
          frg.ellipse(iso.x, iso.y, rx, ry).fill({ color: glowColor, alpha: reflAlpha });
          frg
            .ellipse(iso.x, iso.y, rx * 0.45, ry * 0.48)
            .fill({ color: 0xfff8d6, alpha: reflAlpha * 0.65 });
        }
      }
    }
  }

  public shiftOrigin(shiftX: number, shiftZ: number): void {
    for (const ff of this.fireflies) {
      ff.x += shiftX;
      ff.z += shiftZ;
      ff.anchorX += shiftX;
      ff.anchorZ += shiftZ;
      ff.prev1.x += shiftX;
      ff.prev1.z += shiftZ;
      ff.prev2.x += shiftX;
      ff.prev2.z += shiftZ;
    }
  }
}
