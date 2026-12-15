import RAPIER from '@dimforge/rapier2d-compat';
import { Application, Container } from 'pixi.js';
import { PondAudioEngine } from './audio';
import { BoatRenderer } from './boatRenderer';
import { BoatSimulation, computeSteerVector, lerp, projectTargetOutOfIslands } from './rowing';
import {
  THEMES,
  TIME_ORDER,
  type TimeOfDay,
  type WeatherMode,
  blendPalette,
  clonePalette,
  isoToWorld,
  rgbToHex,
  worldToIso,
} from './theme';
import { HudController, type PondJournalStats } from './ui';
import { PondVfx } from './vfx';
import { PondWorld, type WorldCallbacks } from './world';

async function bootstrap(): Promise<void> {
  const host = document.getElementById('canvasHost') as HTMLElement;

  const app = new Application();
  await app.init({
    preference: 'webgpu',
    antialias: true,
    autoDensity: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    resizeTo: host,
    backgroundColor: rgbToHex(THEMES.midnight.water),
  });
  host.appendChild(app.canvas);

  // Initialize Rust-compiled Rapier2D WASM physics
  await RAPIER.init();
  const physicsWorld = new RAPIER.World({ x: 0, y: 0 });

  // Core game systems
  const world = new PondWorld();
  const boat = new BoatSimulation();
  boat.attachRapierBody(RAPIER, physicsWorld);

  const boatRenderer = new BoatRenderer();
  const vfx = new PondVfx();
  const audio = new PondAudioEngine();

  // Explicit 4-tier scene-graph layer contract + screen-space horizon & rain overlays
  const worldRoot = new Container();
  app.stage.addChild(worldRoot);
  // 1. Water layer (animated caustic shimmer + depth clouds + parallax wave strokes)
  worldRoot.addChild(vfx.shimmerLayer);
  worldRoot.addChild(world.waterLayer);
  // 2. Surface layer (underwater fish, drifting leaves, crescent wake, eddies, ripples, click target)
  worldRoot.addChild(world.surfaceLayer);
  worldRoot.addChild(vfx.underLayer);
  // 3. Entity layer (per-entity Z-sorted islands, pads, reeds, stone lanterns, breaching fish, boat)
  worldRoot.addChild(world.entityLayer);
  world.entityLayer.addChild(boatRenderer.container);
  // 4. Air & additive light layer (parabolic droplets, world ripples, fireflies, dragonflies, lantern pools)
  worldRoot.addChild(world.lightLayer);
  worldRoot.addChild(vfx.overLayer);
  worldRoot.addChild(world.airLayer);

  // Screen-space upper horizon shoreline silhouette & two-layer diagonal rain + overcast wash
  app.stage.addChild(world.horizonLayer);
  app.stage.addChild(vfx.screenRainLayer);

  let targetTime: TimeOfDay = 'midnight';
  let weather: WeatherMode = 'calm';
  let dayCycleEnabled = false;
  let dayCycleClock = 0;
  const palette = clonePalette(THEMES.midnight);

  const journal: PondJournalStats = {
    frogsLeaped: 0,
    fishBreached: 0,
    dragonfliesPerched: 0,
    wishLanterns: 0,
  };

  let clickTarget: { x: number; z: number } | null = null;
  let pointerDown = false;
  let hoverWorld: { x: number; z: number } | null = null;
  let camX = 0;
  let camZ = 0;
  let bumpCooldown = 0;

  const worldCallbacks: WorldCallbacks = {
    onLanternLit: (lan) => {
      vfx.spawnChimePulse(lan.x, lan.z, rgbToHex(palette.lanternGlow));
      audio.playChime(lan.x, lan.z, lan.pitchIdx);
      hud.updateSanctuaries(world.litSanctuaries.size);
    },
    onFrogLeap: (wx, wz) => {
      vfx.spawnBladeSplash(wx, wz, 0, -1, 4, 0.72);
      audio.playSplash(wx, wz);
      journal.frogsLeaped++;
      hud.updateJournal(journal);
    },
    onFrogCroak: (wx, wz) => {
      vfx.spawnRipple(wx, wz, 22, 0.9, 1.1, 0.55);
      audio.playFrogCroak(wx, wz);
    },
    onFishBreach: (wx, wz) => {
      vfx.spawnRipple(wx, wz, 34, 1.3, 1.35, 0.72);
      audio.playSplash(wx, wz);
      journal.fishBreached++;
      hud.updateJournal(journal);
    },
    onFishSplash: (wx, wz) => {
      vfx.spawnBladeSplash(wx, wz, 0, -1, 5, 0.85);
      audio.playSplash(wx, wz);
    },
    onReedRustle: (wx, wz) => {
      audio.playReedRustle(wx, wz);
    },
    onDragonflyPerch: () => {
      journal.dragonfliesPerched++;
      hud.updateJournal(journal);
    },
    onWishLanternReclaim: (lx, lz) => {
      if (boat.startLanternReclaim(lx, lz)) {
        vfx.spawnRipple(lx, lz, 32, 1.1, 1.2, 0.65, rgbToHex(palette.lanternGlow));
      }
    },
  };

  const triggerChime = (): void => {
    hud.pulseChimeButton();
    vfx.spawnChimePulse(boat.x, boat.z, rgbToHex(palette.lanternGlow));
    audio.playChime(boat.x, boat.z);
    world.triggerChimeWave(boat.x, boat.z, worldCallbacks);
  };

  const releaseWishLantern = (): void => {
    boat.startLanternRelease();
  };

  const disengageAutoDrift = (): void => {
    if (boat.autoDrift) {
      boat.autoDrift = false;
      hud.setAutoDriftActive(false);
    }
  };

  const hud = new HudController({
    onToggleAutoDrift: () => {
      boat.autoDrift = !boat.autoDrift;
      if (boat.autoDrift) clickTarget = null;
      return boat.autoDrift;
    },
    onToggleAudio: () => audio.toggle(),
    onChangeTime: (t) => {
      targetTime = t;
    },
    onToggleDayCycle: (enabled) => {
      dayCycleEnabled = enabled;
    },
    onChangeWeather: (w) => {
      weather = w;
    },
    onChangeVolume: (ch, val) => audio.setVolume(ch, val),
    onRingChime: triggerChime,
    onReleaseWishLantern: releaseWishLantern,
  });
  hud.updateSanctuaries(world.litSanctuaries.size);

  const ensureAudioUnlocked = (): void => {
    void audio.unlockOnFirstGesture().then((on) => {
      if (on) hud.setAudioActive(true);
    });
  };

  // Keyboard & pointer controls
  const keys = new Set<string>();

  const screenToWorld = (sx: number, sy: number): { x: number; z: number } => {
    const camIso = worldToIso(camX, camZ);
    const ix = sx - app.screen.width * 0.5 + camIso.x;
    const iy = sy - app.screen.height * 0.5 + camIso.y;
    return isoToWorld(ix, iy);
  };

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    keys.add(k);
    if (k !== 'm') {
      ensureAudioUnlocked();
    }
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
      disengageAutoDrift();
      clickTarget = null;
      hud.dismissFirstHint();
    }
    if (e.code === 'Space') {
      e.preventDefault();
      triggerChime();
    } else if (k === 'l') {
      releaseWishLantern();
    } else if (k === 'm') {
      void audio.toggle().then((on) => hud.setAudioActive(on));
    } else if (k === 'h') {
      hud.toggleZen();
    } else if (k === '?') {
      hud.toggleDrawer('help');
    } else if (e.key === 'Escape') {
      hud.closeDrawers();
    }
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.key.toLowerCase());
  });

  app.canvas.addEventListener('pointerdown', (e) => {
    ensureAudioUnlocked();
    hud.closeDrawers();
    hud.dismissFirstHint();
    const w = screenToWorld(e.clientX, e.clientY);

    // Direct entity clicking on wish lanterns (reclaim), stone lanterns, frogs, or fish first
    if (world.tryInteractAt(w.x, w.z, boat.x, boat.z, worldCallbacks)) {
      vfx.spawnRipple(w.x, w.z, 28, 0.95, 1.25, 0.72, rgbToHex(palette.lanternGlow));
      return;
    }

    // Smart shoreline click projection: never trap the boat aiming inside a rock/island
    const safeTarget = projectTargetOutOfIslands(w.x, w.z, world.getActiveIslands());
    pointerDown = true;
    disengageAutoDrift();
    clickTarget = safeTarget;
    vfx.spawnRipple(
      safeTarget.x,
      safeTarget.z,
      40,
      1.25,
      1.45,
      0.78,
      rgbToHex(palette.lanternGlow),
    );
    vfx.spawnRipple(safeTarget.x, safeTarget.z, 22, 0.85, 1.0, 0.52, rgbToHex(palette.lanternGlow));
  });

  window.addEventListener('pointermove', (e) => {
    const w = screenToWorld(e.clientX, e.clientY);
    hoverWorld = w;
    if (pointerDown) {
      clickTarget = projectTargetOutOfIslands(w.x, w.z, world.getActiveIslands());
    }
  });

  window.addEventListener('pointerup', () => {
    pointerDown = false;
  });

  let elapsed = 0;
  let hudTimer = 0;

  app.ticker.add((ticker) => {
    const dt = Math.min(0.05, ticker.deltaMS / 1000);
    elapsed += dt;
    bumpCooldown = Math.max(0, bumpCooldown - dt);

    // Optional gentle natural day cycle (transitions every ~45 seconds)
    if (dayCycleEnabled) {
      dayCycleClock += dt;
      if (dayCycleClock >= 45) {
        dayCycleClock = 0;
        const nextIdx = (TIME_ORDER.indexOf(targetTime) + 1) % TIME_ORDER.length;
        targetTime = TIME_ORDER[nextIdx];
        hud.setTimeButton(targetTime);
      }
    }

    // Smooth atmospheric palette blend
    blendPalette(palette, THEMES[targetTime], Math.min(1, dt * 2.2));
    app.renderer.background.color = rgbToHex(palette.water);

    // Gather player steering vector (WASD / Arrows > Persistent Click-to-Steer > Auto-Drift)
    let mx = 0;
    let mz = 0;
    if (keys.has('w') || keys.has('arrowup')) mz -= 1;
    if (keys.has('s') || keys.has('arrowdown')) mz += 1;
    if (keys.has('a') || keys.has('arrowleft')) mx -= 1;
    if (keys.has('d') || keys.has('arrowright')) mx += 1;

    let mag = Math.hypot(mx, mz);
    if (mag > 0.01) {
      mx /= mag;
      mz /= mag;
      mag = 1;
    } else if (clickTarget) {
      const steer = computeSteerVector(boat.x, boat.z, clickTarget.x, clickTarget.z, 28);
      if (steer.arrived) {
        clickTarget = null;
      } else {
        mx = steer.mx;
        mz = steer.mz;
        mag = steer.mag;
      }
    }

    const activeIslands = world.getActiveIslands();

    // Step boat biomechanics + tangential island avoidance + Rapier2D physics & lantern ritual
    boat.step(
      dt,
      elapsed,
      mx,
      mz,
      mag,
      {
        onCatch: (wx, wz, _side, dirX, dirZ) => {
          vfx.spawnBladeSplash(wx, wz, dirX, dirZ, 5, 0.88);
          audio.playOarCatch(wx, wz);
        },
        onExit: (wx, wz, _side, dirX, dirZ) => {
          vfx.spawnBladeSplash(wx, wz, dirX, dirZ, 7, 1.05);
          audio.playOarExit(wx, wz);
        },
        onDriveEddy: (wx, wz, spin) => {
          vfx.spawnDriveEddy(wx, wz, spin);
        },
        onLanternTouchWater: (wx, wz) => {
          world.spawnWishLantern(wx, wz);
          vfx.spawnRipple(wx, wz, 48, 1.8, 1.4, 0.78, rgbToHex(palette.lanternGlow));
          audio.playChime(wx, wz, 5 + (journal.wishLanterns % 4));
          journal.wishLanterns++;
          hud.updateJournal(journal);
        },
        onLanternReclaimed: () => {
          audio.playChime(boat.x, boat.z, 7);
        },
      },
      activeIslands,
    );
    physicsWorld.timestep = dt;
    physicsWorld.step();

    const contact = boat.syncFromRapier();
    if (contact.bumped && bumpCooldown <= 0) {
      vfx.spawnBladeSplash(
        boat.x,
        boat.z,
        -Math.cos(boat.heading),
        -Math.sin(boat.heading),
        7,
        1.1,
      );
      audio.playWoodBump(boat.x, boat.z, contact.impactSpeed / 90);
      bumpCooldown = 0.45;
    }

    // Stream endless pond chunks & update per-entity Z-sorted world + upper horizon bank
    world.ensureChunks(boat.x, boat.z, RAPIER, physicsWorld, (landmark) => {
      hud.showDiscovery(landmark);
    });

    world.updateAndRender(
      dt,
      elapsed,
      boat.x,
      boat.z,
      boat.vx,
      boat.vz,
      boat.facingVisual,
      camX,
      camZ,
      app.screen.width,
      app.screen.height,
      hoverWorld,
      vfx.wake,
      palette,
      worldCallbacks,
    );

    // Render editorial hand-inked skiff + rower + choreographed wish lantern
    const lanternWarmth = world.getNearestLanternWarmth(boat.x, boat.z);
    boatRenderer.render(boat, palette, elapsed, lanternWarmth);

    // Update crescent wake, ripples, spiral eddies, droplets, screen-space rain, fireflies
    vfx.updateAndRender(
      dt,
      elapsed,
      boat.x,
      boat.z,
      boat.vx,
      boat.vz,
      boat.heading,
      boat.surge,
      camX,
      camZ,
      app.screen.width,
      app.screen.height,
      clickTarget,
      weather,
      palette,
      (rx, rz) => audio.playRaindropPlink(rx, rz),
    );

    // Smooth camera follow
    camX = lerp(camX, boat.x + boat.vx * 0.35, Math.min(1, dt * 3.8));
    camZ = lerp(camZ, boat.z + boat.vz * 0.35, Math.min(1, dt * 3.8));
    const camIso = worldToIso(camX, camZ);
    worldRoot.position.set(
      Math.round(app.screen.width * 0.5 - camIso.x),
      Math.round(app.screen.height * 0.5 - camIso.y),
    );

    // Update 3D spatial audio listener + hull glide + HUD telemetry
    const speed = Math.hypot(boat.vx, boat.vz);
    audio.update(dt, boat.x, boat.z, speed, weather);
    hud.updateTelemetry(boat.x, boat.z, boat.heading, speed);

    hudTimer -= dt;
    if (hudTimer <= 0) {
      hud.updateNearbySources(world.countNearbySources(boat.x, boat.z));
      hudTimer = 0.45;
    }
  });
}

void bootstrap();
