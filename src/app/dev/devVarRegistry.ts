import type { CameraSystem } from '@/app/systems/cameraSystem';
import type { PondAudioEngine } from '@/audio';
import type {
  AtmosphereTuningOverrides,
  BoatTuningOverrides,
  DevVarDescriptor,
} from '@/core/devTypes';

export interface DevVarRegistryDeps {
  boatTuning: BoatTuningOverrides;
  atmosphereTuning: AtmosphereTuningOverrides;
  camera: CameraSystem;
  audio: PondAudioEngine;
}

export interface DevVarRegistry {
  readonly vars: readonly DevVarDescriptor[];
  resetGroup: (group: string) => void;
  resetAll: () => void;
  exportOverridesJson: () => string;
}

export function createDevVarRegistry(deps: DevVarRegistryDeps): DevVarRegistry {
  const { boatTuning, atmosphereTuning, camera, audio } = deps;

  const vars: DevVarDescriptor[] = [
    // Physics
    {
      kind: 'number',
      id: 'physics.thrustMul',
      group: 'Physics',
      label: 'Thrust Multiplier',
      min: 0.25,
      max: 4,
      step: 0.05,
      defaultValue: 1,
      get: () => boatTuning.thrustMul,
      set: (v) => {
        boatTuning.thrustMul = v;
      },
    },
    {
      kind: 'number',
      id: 'physics.dragMul',
      group: 'Physics',
      label: 'Drag Multiplier',
      min: 0.2,
      max: 3,
      step: 0.05,
      defaultValue: 1,
      get: () => boatTuning.dragMul,
      set: (v) => {
        boatTuning.dragMul = v;
      },
    },
    {
      kind: 'number',
      id: 'physics.turnMul',
      group: 'Physics',
      label: 'Turn Rate Multiplier',
      min: 0.25,
      max: 3,
      step: 0.05,
      defaultValue: 1,
      get: () => boatTuning.turnMul,
      set: (v) => {
        boatTuning.turnMul = v;
      },
    },
    {
      kind: 'number',
      id: 'physics.maxSpeedMul',
      group: 'Physics',
      label: 'Max Speed Multiplier',
      min: 0.25,
      max: 5,
      step: 0.1,
      defaultValue: 1,
      get: () => boatTuning.maxSpeedMul,
      set: (v) => {
        boatTuning.maxSpeedMul = v;
      },
    },
    {
      kind: 'number',
      id: 'physics.currentMul',
      group: 'Physics',
      label: 'Current Strength',
      min: 0,
      max: 4,
      step: 0.1,
      defaultValue: 1,
      get: () => boatTuning.currentMul,
      set: (v) => {
        boatTuning.currentMul = v;
      },
    },
    {
      kind: 'boolean',
      id: 'physics.noclip',
      group: 'Physics',
      label: 'Noclip (Ignore Colliders)',
      defaultValue: false,
      get: () => boatTuning.noclip,
      set: (v) => {
        boatTuning.noclip = v;
      },
    },

    // Camera
    {
      kind: 'number',
      id: 'camera.zoom',
      group: 'Camera',
      label: 'Zoom (Dev Range)',
      min: 0.35,
      max: 3,
      step: 0.05,
      defaultValue: 1,
      get: () => camera.zoom,
      set: (v) => {
        camera.setDebugZoom(v, true);
      },
    },
    {
      kind: 'number',
      id: 'camera.followStiffnessMul',
      group: 'Camera',
      label: 'Follow Stiffness',
      min: 0.2,
      max: 3,
      step: 0.1,
      defaultValue: 1,
      get: () => camera.followStiffnessMul,
      set: (v) => {
        camera.followStiffnessMul = v;
      },
    },
    {
      kind: 'number',
      id: 'camera.lookAheadMul',
      group: 'Camera',
      label: 'Velocity Look-Ahead',
      min: 0,
      max: 3,
      step: 0.1,
      defaultValue: 1,
      get: () => camera.lookAheadMul,
      set: (v) => {
        camera.lookAheadMul = v;
      },
    },

    // Shaders & Atmosphere
    {
      kind: 'number',
      id: 'shader.waveSpeedMul',
      group: 'Shaders',
      label: 'Wave Speed',
      min: 0,
      max: 3,
      step: 0.05,
      defaultValue: 1,
      get: () => atmosphereTuning.waveSpeedMul,
      set: (v) => {
        atmosphereTuning.waveSpeedMul = v;
      },
    },
    {
      kind: 'number',
      id: 'shader.waveScaleMul',
      group: 'Shaders',
      label: 'Wave Scale',
      min: 0.25,
      max: 3,
      step: 0.05,
      defaultValue: 1,
      get: () => atmosphereTuning.waveScaleMul,
      set: (v) => {
        atmosphereTuning.waveScaleMul = v;
      },
    },
    {
      kind: 'number',
      id: 'shader.causticMul',
      group: 'Shaders',
      label: 'Caustic Strength',
      min: 0,
      max: 3,
      step: 0.05,
      defaultValue: 1,
      get: () => atmosphereTuning.causticMul,
      set: (v) => {
        atmosphereTuning.causticMul = v;
      },
    },
    {
      kind: 'number',
      id: 'shader.sheenMul',
      group: 'Shaders',
      label: 'Water Sheen',
      min: 0,
      max: 3,
      step: 0.05,
      defaultValue: 1,
      get: () => atmosphereTuning.sheenMul,
      set: (v) => {
        atmosphereTuning.sheenMul = v;
      },
    },
    {
      kind: 'number',
      id: 'atmosphere.mistAlphaMul',
      group: 'Shaders',
      label: 'Mist Alpha',
      min: 0,
      max: 3,
      step: 0.05,
      defaultValue: 1,
      get: () => atmosphereTuning.mistAlphaMul,
      set: (v) => {
        atmosphereTuning.mistAlphaMul = v;
      },
    },
    {
      kind: 'number',
      id: 'atmosphere.starAlphaMul',
      group: 'Shaders',
      label: 'Star Alpha',
      min: 0,
      max: 3,
      step: 0.05,
      defaultValue: 1,
      get: () => atmosphereTuning.starAlphaMul,
      set: (v) => {
        atmosphereTuning.starAlphaMul = v;
      },
    },
    {
      kind: 'number',
      id: 'atmosphere.lanternGlowMul',
      group: 'Shaders',
      label: 'Lantern Glow',
      min: 0,
      max: 3,
      step: 0.05,
      defaultValue: 1,
      get: () => atmosphereTuning.lanternGlowMul,
      set: (v) => {
        atmosphereTuning.lanternGlowMul = v;
      },
    },
    {
      kind: 'number',
      id: 'atmosphere.vignetteMul',
      group: 'Shaders',
      label: 'Vignette Strength',
      min: 0,
      max: 3,
      step: 0.05,
      defaultValue: 1,
      get: () => atmosphereTuning.vignetteMul,
      set: (v) => {
        atmosphereTuning.vignetteMul = v;
      },
    },

    // Audio
    {
      kind: 'number',
      id: 'audio.master',
      group: 'Audio',
      label: 'Master Volume',
      min: 0,
      max: 1,
      step: 0.05,
      defaultValue: 1,
      get: () => audio.getVolume('master'),
      set: (v) => {
        audio.setVolume('master', v);
      },
    },
    {
      kind: 'number',
      id: 'audio.water',
      group: 'Audio',
      label: 'Water Bus',
      min: 0,
      max: 1,
      step: 0.05,
      defaultValue: 0.85,
      get: () => audio.getVolume('water'),
      set: (v) => {
        audio.setVolume('water', v);
      },
    },
    {
      kind: 'number',
      id: 'audio.nature',
      group: 'Audio',
      label: 'Nature Bus',
      min: 0,
      max: 1,
      step: 0.05,
      defaultValue: 0.9,
      get: () => audio.getVolume('nature'),
      set: (v) => {
        audio.setVolume('nature', v);
      },
    },
    {
      kind: 'number',
      id: 'audio.music',
      group: 'Audio',
      label: 'Music Bus',
      min: 0,
      max: 1,
      step: 0.05,
      defaultValue: 0.55,
      get: () => audio.getVolume('music'),
      set: (v) => {
        audio.setVolume('music', v);
      },
    },
  ];

  const resetDescriptor = (d: DevVarDescriptor): void => {
    if (d.kind === 'number') d.set(d.defaultValue);
    else if (d.kind === 'boolean') d.set(d.defaultValue);
    else d.set(d.defaultValue);
  };

  return {
    vars,
    resetGroup(group) {
      for (const v of vars) {
        if (v.group === group) resetDescriptor(v);
      }
    },
    resetAll() {
      for (const v of vars) resetDescriptor(v);
    },
    exportOverridesJson() {
      const diff: Record<string, number | boolean | string> = {};
      for (const v of vars) {
        const cur = v.get();
        if (cur !== v.defaultValue) diff[v.id] = cur;
      }
      return JSON.stringify(diff, null, 2);
    },
  };
}
