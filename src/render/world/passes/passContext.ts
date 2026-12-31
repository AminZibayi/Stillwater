import type { Graphics } from 'pixi.js';
import type { PondPalette, RGB, TimeOfDay, WeatherMode } from '@/content/palettes';
import { rgbToHex } from '@/content/palettes';
import { ISO_SQUASH, worldToIso } from '@/core/iso';
import { clamp } from '@/core/math';
import type { WorldFrameInput } from '@/render/world/frameInput';
import { mixColor } from '@/render/world/proceduralArt';
import type { PondChunk, WakeSample, WorldCallbacks } from '@/render/world/worldTypes';
import type { IslandObstacle } from '@/sim/physics/rowingSim';
import type { SimPadLeapState } from '@/sim/world/simChunkGameplay';
import type { WorldSim } from '@/sim/world/worldSim';

/** Cool desaturated tint blended into flora of dormant (un-awakened) Waters. */
const DORMANT_MIST_RGB: RGB = [104, 122, 134];

/** Palette hexes precomputed once per frame and shared by every chunk pass. */
export interface FramePaletteHex {
  bankHex: number;
  mossHex: number;
  rimHex: number;
  lilyHex: number;
  lilyHiHex: number;
  lilyDarkHex: number;
  lotusHex: number;
  lotusInnerHex: number;
  frogHex: number;
  reedHex: number;
  reedHiHex: number;
  catHex: number;
  lanHex: number;
  lanRefHex: number;
  fishBodyHex: number;
  fishBreachHex: number;
  leafHex: number;
  rippleHex: number;
}

export function buildFramePaletteHex(palette: PondPalette): FramePaletteHex {
  return {
    bankHex: rgbToHex(palette.bank),
    mossHex: rgbToHex(palette.bankMoss),
    rimHex: rgbToHex(palette.bankRim),
    lilyHex: rgbToHex(palette.lily),
    lilyHiHex: rgbToHex(palette.lilyHi),
    lilyDarkHex: rgbToHex(palette.lilyDark),
    lotusHex: rgbToHex(palette.lotus),
    lotusInnerHex: rgbToHex(palette.lotusInner),
    frogHex: rgbToHex(palette.frog),
    reedHex: rgbToHex(palette.reedStem),
    reedHiHex: rgbToHex(palette.reedHi),
    catHex: rgbToHex(palette.cattail),
    lanHex: rgbToHex(palette.lanternGlow),
    lanRefHex: rgbToHex(palette.lanternReflect),
    fishBodyHex: rgbToHex(palette.fishBody),
    fishBreachHex: rgbToHex(palette.fishBreach),
    leafHex: rgbToHex(palette.leaf),
    rippleHex: rgbToHex(palette.ripple),
  };
}

/**
 * Per-chunk Water awakening state and dormant-flora muted hexes.
 * Computed once per chunk per frame, before any pass runs for that chunk.
 */
export interface ChunkFloraState {
  isWaterAwakened: boolean;
  chunkAwakeRatio: number;
  dormantFactor: number;
  chMossHex: number;
  chLilyHex: number;
  chLilyHiHex: number;
  chLotusHex: number;
  chReedHex: number;
  chReedHiHex: number;
}

export function computeChunkFloraState(
  sim: WorldSim,
  hex: FramePaletteHex,
  ch: PondChunk,
): ChunkFloraState {
  const isWaterAwakened =
    sim.awakenedWaters.has(ch.biome.id) || sim.getWaterAwakeningRatio(ch.biome.id) >= 1;
  const chunkAwakeRatio = isWaterAwakened ? 1 : sim.getWaterAwakeningRatio(ch.biome.id);
  const dormantFactor = clamp(1 - chunkAwakeRatio, 0, 1);
  const floraMute = dormantFactor * 0.24;
  return {
    isWaterAwakened,
    chunkAwakeRatio,
    dormantFactor,
    chMossHex: floraMute > 0.01 ? mixColor(hex.mossHex, DORMANT_MIST_RGB, floraMute) : hex.mossHex,
    chLilyHex: floraMute > 0.01 ? mixColor(hex.lilyHex, DORMANT_MIST_RGB, floraMute) : hex.lilyHex,
    chLilyHiHex:
      floraMute > 0.01 ? mixColor(hex.lilyHiHex, DORMANT_MIST_RGB, floraMute) : hex.lilyHiHex,
    chLotusHex:
      floraMute > 0.01 ? mixColor(hex.lotusHex, DORMANT_MIST_RGB, floraMute * 0.78) : hex.lotusHex,
    chReedHex: floraMute > 0.01 ? mixColor(hex.reedHex, DORMANT_MIST_RGB, floraMute) : hex.reedHex,
    chReedHiHex:
      floraMute > 0.01 ? mixColor(hex.reedHiHex, DORMANT_MIST_RGB, floraMute) : hex.reedHiHex,
  };
}

/**
 * Narrow per-frame context shared by every world render pass: the resolved
 * frame inputs (time, boat, viewport cull, environment multipliers, options),
 * the sim handle, cosmetic callbacks, and the shared surface graphics buffer.
 */
export interface WorldPassContext {
  dt: number;
  nowSec: number;
  boatX: number;
  boatZ: number;
  boatVx: number;
  boatVz: number;
  boatFacing: number;
  boatSpeed: number;
  bowIsoX: number;
  bowIsoY: number;
  alertMul: number;
  camX: number;
  camZ: number;
  worldViewW: number;
  worldViewH: number;
  isVisible: (wx: number, wz: number) => boolean;
  hex: FramePaletteHex;
  palette: PondPalette;
  sim: WorldSim;
  cb: WorldCallbacks;
  subsurfaceGfx: Graphics;
  surfaceGfx: Graphics;
  solids: readonly IslandObstacle[];
  hoverWorld: { x: number; z: number } | null;
  wake: WakeSample[];
  lanternGlowMul: number;
  fishVisibilityMul: number;
  fishBreachFreqMul: number;
  motorActive: boolean;
  weather: WeatherMode;
  timeOfDay: TimeOfDay;
  isDaylight: boolean;
  showWeatherVanes: boolean;
  mooredPierActive: boolean;
  playerHull: 'skiff' | 'launch';
  jadeClarity: number;
  isSlackTide: boolean;
  pulseBeatPhase: number;
  triggerFrogLeap: (pad: SimPadLeapState, dx: number, dz: number, cb?: WorldCallbacks) => void;
}

/** WorldView-owned handles injected into the per-frame pass context. */
export interface WorldPassContextDeps {
  sim: WorldSim;
  cb: WorldCallbacks;
  subsurfaceGfx: Graphics;
  surfaceGfx: Graphics;
  solids: readonly IslandObstacle[];
  triggerFrogLeap: (pad: SimPadLeapState, dx: number, dz: number, cb?: WorldCallbacks) => void;
}

/** Resolves a `WorldFrameInput` into the shared pass context (options defaults, cull, hexes). */
export function buildWorldPassContext(
  input: WorldFrameInput,
  deps: WorldPassContextDeps,
): WorldPassContext {
  const { time, boat, camera, environment, options } = input;
  const nowSec = time.nowSec;

  const weather: WeatherMode = options?.weather ?? 'still';
  const timeOfDay: TimeOfDay = options?.timeOfDay ?? 'dusk';
  const showWeatherVanes = options?.showWeatherVanes ?? false;
  const mooredPierActive = options?.mooredPierActive ?? false;
  const jadeClarity = clamp(options?.jadeClarity ?? 0, 0, 1);
  const isSlackTide = options?.isSlackTide ?? false;
  const pulseBeatPhase = options?.pulseBeatPhase ?? nowSec * 1.4;
  const playerHull = options?.playerHull ?? 'skiff';
  const isDaylight = timeOfDay === 'dawn' || timeOfDay === 'jade';

  const boatSpeed = Math.hypot(boat.vx, boat.vz);
  const boatIsoFallback = worldToIso(boat.x, boat.z);
  const bowIsoX = boat.bowIsoX ?? boatIsoFallback.x + boat.facing * 38.5;
  const bowIsoY = boat.bowIsoY ?? boatIsoFallback.y - 8.2;
  const safeZoom = Math.max(0.25, camera.zoom);
  const worldViewW = camera.width / safeZoom;
  const worldViewH = camera.height / safeZoom;
  const alertMul = environment.motorActive ? 2.2 : 1.0;
  const cullX = worldViewW * 0.65 + 160;
  const cullZ = (worldViewH * 0.65) / ISO_SQUASH + 200;
  const camX = camera.x;
  const camZ = camera.z;
  const isVisible = (wx: number, wz: number): boolean =>
    Math.abs(wx - camX) < cullX && Math.abs(wz - camZ) < cullZ;

  return {
    dt: time.dt,
    nowSec,
    boatX: boat.x,
    boatZ: boat.z,
    boatVx: boat.vx,
    boatVz: boat.vz,
    boatFacing: boat.facing,
    boatSpeed,
    bowIsoX,
    bowIsoY,
    alertMul,
    camX,
    camZ,
    worldViewW,
    worldViewH,
    isVisible,
    hex: buildFramePaletteHex(environment.palette),
    palette: environment.palette,
    sim: deps.sim,
    cb: deps.cb,
    subsurfaceGfx: deps.subsurfaceGfx,
    surfaceGfx: deps.surfaceGfx,
    solids: deps.solids,
    hoverWorld: environment.hoverWorld,
    wake: environment.wake,
    lanternGlowMul: environment.lanternGlowMul,
    fishVisibilityMul: environment.fishVisibilityMul,
    fishBreachFreqMul: environment.fishBreachFreqMul,
    motorActive: environment.motorActive,
    weather,
    timeOfDay,
    isDaylight,
    showWeatherVanes,
    mooredPierActive,
    playerHull,
    jadeClarity,
    isSlackTide,
    pulseBeatPhase,
    triggerFrogLeap: deps.triggerFrogLeap,
  };
}
