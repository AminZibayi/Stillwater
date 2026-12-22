import type { BiomeId, ShrineActType } from '@/content/biomes';
import type { SignaturePropType } from './chunkTopology';

/**
 * Lightweight, Pixi-free views of chunk gameplay state owned by `WorldSim`.
 * `WorldView` registers live chunk records on load and unregisters them on unload;
 * the simulation mutates logical fields (lit shrines, frog leaps, fish breaches)
 * and emits `SimEvent`s instead of reaching into render callbacks.
 */
export interface SimLanternState {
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
}

export interface SimPierState {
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
}

export interface SimSignaturePropState {
  type: SignaturePropType;
  x: number;
  z: number;
}

export interface SimFrogState {
  present: boolean;
  leaping: boolean;
  leapT: number;
  startX: number;
  startZ: number;
  targetX: number;
  targetZ: number;
}

export interface SimPadLeapState {
  x: number;
  z: number;
  ox: number;
  oz: number;
  r: number;
  frog: SimFrogState | null;
}

export interface SimFishBreachState {
  x: number;
  z: number;
  vx: number;
  vz: number;
  breaching: boolean;
  breachT: number;
  breachDur: number;
}

export interface SimChunkGameplay {
  key: string;
  canonKey: string;
  cx: number;
  cz: number;
  biomeId: BiomeId;
  lantern: SimLanternState;
  pier?: SimPierState;
  signatureProp?: SimSignaturePropState;
  pads: readonly SimPadLeapState[];
  fish: readonly SimFishBreachState[];
}

export interface SimMooringPierInfo {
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
