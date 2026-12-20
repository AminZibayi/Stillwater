import type RAPIER from '@dimforge/rapier2d-compat';
import type { GlowFilter } from 'pixi-filters/glow';
import type { Container, Graphics, Sprite } from 'pixi.js';
import type { BiomeDefinition, BiomeId, ShrineActType } from '../../content/biomes';
import type { TimeOfDay, WeatherMode } from '../../content/palettes';
import type { SignaturePropType } from '../../sim/world/chunkTopology';
import type { BottleVisualVariant } from '../textures';

export interface WakeSample {
  x: number;
  z: number;
  nx: number;
  nz: number;
  age: number;
  maxAge: number;
  speed: number;
}

export interface FrogState {
  present: boolean;
  returnTimer: number;
  blinkTimer: number;
  croakTimer: number;
  eatCooldown: number;
  tongueActive: boolean;
  tongueT: number;
  tongueDur: number;
  tongueTargetX: number;
  tongueTargetZ: number;
  tongueTargetH: number;
  leaping: boolean;
  leapT: number;
  leapDur: number;
  startX: number;
  startZ: number;
  targetX: number;
  targetZ: number;
}

export interface LilyPad {
  x: number;
  z: number;
  ox: number;
  oz: number;
  vx: number;
  vz: number;
  r: number;
  notchAngle: number;
  hasLotus: boolean;
  frog: FrogState | null;
  container: Container;
  gfx: Graphics;
}

export interface ReedCluster {
  x: number;
  z: number;
  bend: number;
  bendVel: number;
  stalks: { dx: number; h: number; lean: number; hasCattail: boolean }[];
  rustleCooldown: number;
  container: Container;
  gfx: Graphics;
}

export interface Island {
  x: number;
  z: number;
  r: number;
  pts: { x: number; y: number }[];
  rocks: { dx: number; dy: number; rx: number; ry: number }[];
  tufts: { dx: number; dy: number; h: number; phase: number }[];
  collider?: RAPIER.Collider;
  body?: RAPIER.RigidBody;
  container: Container;
  gfx: Graphics;
}

export interface StoneLantern {
  id: string;
  x: number;
  z: number;
  r: number;
  lit: boolean;
  glowBoost: number;
  pitchIdx: number;
  shrineAct: ShrineActType;
  stillnessT: number;
  hasWeatherVane: boolean;
  body?: RAPIER.RigidBody;
  container: Container;
  gfx: Graphics;
  bulbGfx: Graphics;
  frameGfx: Graphics;
  glow: GlowFilter;
  lightPool: Sprite;
  weatherVaneGfx?: Graphics;
}

export interface PondFish {
  x: number;
  z: number;
  vx: number;
  vz: number;
  homeX: number;
  homeZ: number;
  size: number;
  phase: number;
  breaching: boolean;
  breachT: number;
  breachDur: number;
  arcH: number;
  nextJumpTimer: number;
  container: Container;
  gfx: Graphics;
}

export interface DriftingLeaf {
  x: number;
  z: number;
  vx: number;
  vz: number;
  rot: number;
  rotSpeed: number;
  size: number;
}

export type DragonflyBehavior = 'hover' | 'glide' | 'perched_pad' | 'perched';

export interface Dragonfly {
  x: number;
  z: number;
  h: number;
  vx: number;
  vz: number;
  angle: number;
  homeX: number;
  homeZ: number;
  targetX: number;
  targetZ: number;
  padIndex: number;
  landingPadIndex: number;
  orbitFreq: number;
  phase: number;
  wingPhase: number;
  state: DragonflyBehavior;
  stateTimer: number;
  perchCooldown: number;
}

export interface WishLantern {
  id: number;
  x: number;
  z: number;
  releasedX: number;
  releasedZ: number;
  hullTouched: boolean;
  vx: number;
  vz: number;
  age: number;
  phase: number;
  orbitTarget?: { x: number; z: number; angle: number };
  container: Container;
  gfx: Graphics;
  lightPool: Sprite;
}

export interface GoldenKoiVisitor {
  x: number;
  z: number;
  vx: number;
  vz: number;
  age: number;
  maxAge: number;
  phase: number;
  glow: Sprite;
}

export type HeronPuzzlePhase = 'idle' | 'watch' | 'flight';

export interface BiomeSignatureProp {
  type: SignaturePropType;
  x: number;
  z: number;
  canonicalCx?: number;
  canonicalCz?: number;
  ox: number;
  oz: number;
  vx: number;
  vz: number;
  bend: number;
  bendVel: number;
  phase: number;
  lotusAwakenedCount?: number;
  heronPresent?: boolean;
  heronState?: HeronPuzzlePhase;
  heronStateTimer?: number;
  heronWatchCallFired?: boolean;
  heronFlushed?: boolean;
  heronFlightT?: number;
  heronFlightDir?: number;
  heronReturnTimer?: number;
  reedPostCooldowns?: [number, number, number];
  lastBuoyBeatIdx?: number;
  colliders: { x: number; z: number; r: number; body?: RAPIER.RigidBody }[];
  container: Container;
  gfx: Graphics;
  surfaceGfx?: Graphics;
  airContainer?: Container;
  airGfx?: Graphics;
  extraContainers?: { container: Container; gfx: Graphics; x: number; z: number }[];
  lightPool?: Sprite;
}

export interface MooringPier {
  id: string;
  kind: 'boathouse' | 'outpost';
  biomeId: BiomeId;
  x: number;
  z: number;
  slipX: number;
  slipZ: number;
  slipRadius: number;
  restored: boolean;
  hasSundial?: boolean;
  colliders: { x: number; z: number; r: number; body?: RAPIER.RigidBody }[];
  container: Container;
  gfx: Graphics;
  bulbGfx: Graphics;
  glow: GlowFilter;
  lightPool: Sprite;
  slipGfx: Graphics;
  sundialGfx?: Graphics;
  isletContainer?: Container;
  isletGfx?: Graphics;
  isletPts?: { x: number; y: number }[];
  isletRocks?: { dx: number; dy: number; rx: number; ry: number }[];
  isletTufts?: { dx: number; dy: number; h: number; phase: number }[];
  cabinContainer?: Container;
  cabinGfx?: Graphics;
}

export interface MooringPierInfo {
  id: string;
  kind: 'boathouse' | 'outpost';
  biomeId: BiomeId;
  x: number;
  z: number;
  slipX: number;
  slipZ: number;
  dist: number;
  inSlip: boolean;
}

export type DriftBottlePickupState = 'floating' | 'lifting' | 'collected';

export interface DriftBottleActor {
  id: string;
  x: number;
  z: number;
  baseX: number;
  baseZ: number;
  phase: number;
  variant: BottleVisualVariant;
  driftOx: number;
  driftOz: number;
  vx: number;
  vz: number;
  angularVel: number;
  extraTilt: number;
  prevBobDeriv: number;
  glintTimer: number;
  glintPlay: number;
  hovered: boolean;
  pickupState: DriftBottlePickupState;
  pickupProgress: number;
  pickupStartX: number;
  pickupStartZ: number;
  pickupTargetX: number;
  pickupTargetZ: number;
  container: Container;
  rig: Container;
  shadowGfx: Graphics;
  bottleSprite: Sprite;
  submergedSprite: Sprite;
  fallbackGfx: Graphics;
  fallbackVariant: BottleVisualVariant | null;
  upperMaskGfx: Graphics;
  lowerMaskGfx: Graphics;
  meniscusGfx: Graphics;
  glintGfx: Graphics;
  glintMaskGfx: Graphics;
  hoverRingGfx: Graphics;
  glow: Sprite;
}

export interface PondChunk {
  key: string;
  cx: number;
  cz: number;
  canonicalCx: number;
  canonicalCz: number;
  canonKey: string;
  biomeId: BiomeId;
  biome: BiomeDefinition;
  depthContainer: Container;
  islands: Island[];
  pads: LilyPad[];
  reeds: ReedCluster[];
  lantern: StoneLantern;
  signatureProp?: BiomeSignatureProp;
  pier?: MooringPier;
  driftBottle?: DriftBottleActor;
  fish: PondFish[];
  leaves: DriftingLeaf[];
  dragonflies: Dragonfly[];
}

export interface WorldCallbacks {
  onLanternLit: (lan: StoneLantern) => void;
  onFrogLeap: (wx: number, wz: number) => void;
  onFrogCroak: (wx: number, wz: number) => void;
  onFishBreach: (wx: number, wz: number) => void;
  onFishSplash: (wx: number, wz: number) => void;
  onReedRustle: (wx: number, wz: number) => void;
  onDragonflyPerch: () => void;
  onWishLanternReclaim?: (wx: number, wz: number) => void;
  onBottleCollected?: (bottleId: string, wx: number, wz: number) => void;
  onBottleTroughRipple?: (wx: number, wz: number) => void;
  onApproachedFirstShrine?: (lanX: number, lanZ: number) => void;
  onReedPostBrushed?: (postIdx: 0 | 1 | 2, wx: number, wz: number) => void;
  onBuoyToll?: (wx: number, wz: number, beatIdx: number) => void;
  onHeronCall?: (wx: number, wz: number) => void;
  onFinalePlinthLit?: (idx: 0 | 1 | 2, px: number, pz: number) => void;
}

export interface WorldFrameOptions {
  weather?: WeatherMode;
  timeOfDay?: TimeOfDay;
  awakenedWaters?: ReadonlySet<BiomeId> | readonly BiomeId[];
  showWeatherVanes?: boolean;
  mooredPierActive?: boolean;
  boathouseRestored?: boolean;
  jadeClarity?: number;
  isSlackTide?: boolean;
  pulseBeatPhase?: number;
  playerHull?: 'skiff' | 'launch';
  awakeningRatio?: number;
}

export interface HeronPuzzleState {
  heronState: HeronPuzzlePhase;
  heronWatching: boolean;
  flushed: boolean;
  spans: { x: number; z: number }[];
}

export interface FireflyAnchor {
  x: number;
  z: number;
  kind: 'shrine' | 'reed' | 'willow' | 'bank';
}
