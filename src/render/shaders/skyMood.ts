import type { RGB, TimeOfDay, WeatherMode } from '@/content/palettes';

export interface SkyMoodState {
  zenith: RGB;
  mid: RGB;
  horizon: RGB;
  starIntensity: number;
  cloudCover: number;
  cloudSoftness: number;
  sunNx: number;
  sunRelY: number;
  sunRadiusPx: number;
  sunVisibility: number;
  sunColor: RGB;
  sunGlowStrength: number;
  moonNx: number;
  moonRelY: number;
  moonRadiusPx: number;
  moonVisibility: number;
  moonColor: RGB;
  moonPhaseAngle: number;
  windSpeed: number;
}

interface SkyTimePreset {
  zenith: RGB;
  mid: RGB;
  horizon: RGB;
  starIntensity: number;
  baseCloudCover: number;
  sunNx: number;
  sunRelY: number;
  sunRadiusPx: number;
  sunVisibility: number;
  sunColor: RGB;
  sunGlowStrength: number;
  moonNx: number;
  moonRelY: number;
  moonRadiusPx: number;
  moonVisibility: number;
  moonColor: RGB;
  moonPhaseAngle: number;
}

interface WeatherSkyModifier {
  cloudCoverAdd: number;
  cloudSoftness: number;
  sunMul: number;
  moonMul: number;
  starMul: number;
  windSpeed: number;
}

/**
 * Time-of-day presets for the thin ~22px sky rim.
 * Exactly one celestial family is eligible per hour: the sun in dawn/jade/dusk,
 * the moon + stars at midnight. Weather never re-enables an ineligible body.
 */
const SKY_TIME_PRESETS: Record<TimeOfDay, SkyTimePreset> = {
  dawn: {
    zenith: [54, 68, 102],
    mid: [132, 118, 138],
    horizon: [232, 168, 136],
    starIntensity: 0.0,
    baseCloudCover: 0.0,
    sunNx: 0.72,
    sunRelY: 0.92,
    sunRadiusPx: 7.5,
    sunVisibility: 1.0,
    sunColor: [252, 206, 152],
    sunGlowStrength: 0.95,
    moonNx: 0.66,
    moonRelY: 0.42,
    moonRadiusPx: 5.5,
    moonVisibility: 0.0,
    moonColor: [216, 224, 238],
    moonPhaseAngle: 2.52,
  },
  jade: {
    zenith: [66, 132, 170],
    mid: [118, 176, 192],
    horizon: [184, 218, 208],
    starIntensity: 0.0,
    baseCloudCover: 0.0,
    sunNx: 0.56,
    sunRelY: 0.36,
    sunRadiusPx: 5.5,
    sunVisibility: 1.0,
    sunColor: [255, 244, 210],
    sunGlowStrength: 0.65,
    moonNx: 0.66,
    moonRelY: 0.42,
    moonRadiusPx: 5.5,
    moonVisibility: 0.0,
    moonColor: [216, 230, 240],
    moonPhaseAngle: 1.2,
  },
  dusk: {
    zenith: [36, 36, 68],
    mid: [106, 74, 96],
    horizon: [222, 126, 78],
    starIntensity: 0.0,
    baseCloudCover: 0.0,
    sunNx: 0.28,
    sunRelY: 0.94,
    sunRadiusPx: 8.0,
    sunVisibility: 1.0,
    sunColor: [252, 166, 98],
    sunGlowStrength: 1.0,
    moonNx: 0.66,
    moonRelY: 0.42,
    moonRadiusPx: 5.5,
    moonVisibility: 0.0,
    moonColor: [232, 234, 242],
    moonPhaseAngle: 0.56,
  },
  midnight: {
    zenith: [11, 20, 38],
    mid: [22, 38, 62],
    horizon: [42, 68, 94],
    starIntensity: 0.96,
    baseCloudCover: 0.0,
    sunNx: 0.72,
    sunRelY: 0.92,
    sunRadiusPx: 7.5,
    sunVisibility: 0.0,
    sunColor: [232, 166, 118],
    sunGlowStrength: 0.0,
    moonNx: 0.66,
    moonRelY: 0.42,
    moonRadiusPx: 5.5,
    moonVisibility: 1.0,
    moonColor: [226, 236, 248],
    moonPhaseAngle: 1.18,
  },
};

const WEATHER_SKY_MODIFIERS: Record<WeatherMode, WeatherSkyModifier> = {
  still: {
    cloudCoverAdd: 0.0,
    cloudSoftness: 0.38,
    sunMul: 1.0,
    moonMul: 1.0,
    starMul: 1.0,
    windSpeed: 0.024,
  },
  breeze: {
    cloudCoverAdd: 0.44,
    cloudSoftness: 0.28,
    sunMul: 0.95,
    moonMul: 0.95,
    starMul: 0.9,
    windSpeed: 0.11,
  },
  mist: {
    cloudCoverAdd: 0.74,
    cloudSoftness: 0.88,
    sunMul: 0.35,
    moonMul: 0.35,
    starMul: 0.0,
    windSpeed: 0.036,
  },
  rain: {
    cloudCoverAdd: 0.92,
    cloudSoftness: 0.62,
    sunMul: 0.0,
    moonMul: 0.0,
    starMul: 0.0,
    windSpeed: 0.095,
  },
};

/**
 * Resolves the target sky, celestial, cloud, and star visibility parameters
 * for any combination of TimeOfDay and WeatherMode.
 */
export function resolveSkyState(timeOfDay: TimeOfDay, weather: WeatherMode): SkyMoodState {
  const base = SKY_TIME_PRESETS[timeOfDay];
  const mod = WEATHER_SKY_MODIFIERS[weather];
  return {
    zenith: [...base.zenith],
    mid: [...base.mid],
    horizon: [...base.horizon],
    starIntensity: Math.max(0, Math.min(1, base.starIntensity * mod.starMul)),
    cloudCover: Math.max(0, Math.min(0.96, base.baseCloudCover + mod.cloudCoverAdd)),
    cloudSoftness: mod.cloudSoftness,
    sunNx: base.sunNx,
    sunRelY: base.sunRelY,
    sunRadiusPx: base.sunRadiusPx,
    sunVisibility: Math.max(0, Math.min(1, base.sunVisibility * mod.sunMul)),
    sunColor: [...base.sunColor],
    sunGlowStrength: base.sunGlowStrength,
    moonNx: base.moonNx,
    moonRelY: base.moonRelY,
    moonRadiusPx: base.moonRadiusPx,
    moonVisibility: Math.max(0, Math.min(1, base.moonVisibility * mod.moonMul)),
    moonColor: [...base.moonColor],
    moonPhaseAngle: base.moonPhaseAngle,
    windSpeed: mod.windSpeed,
  };
}

/**
 * Eases `current` toward `target` by `dt` seconds. Every numeric mood parameter,
 * including celestial visibility and star intensity, lerps continuously; there is
 * no hard snap, so hour changes can briefly show sun and moon together mid-fade.
 */
export function stepSkyMoodState(current: SkyMoodState, target: SkyMoodState, dt: number): void {
  const k = Math.min(1, dt * 1.4);
  const lerp = (a: number, b: number) => a + (b - a) * k;
  const lerp3 = (cur: RGB, tgt: RGB) => {
    cur[0] += (tgt[0] - cur[0]) * k;
    cur[1] += (tgt[1] - cur[1]) * k;
    cur[2] += (tgt[2] - cur[2]) * k;
  };
  lerp3(current.zenith, target.zenith);
  lerp3(current.mid, target.mid);
  lerp3(current.horizon, target.horizon);
  lerp3(current.sunColor, target.sunColor);
  lerp3(current.moonColor, target.moonColor);
  current.starIntensity = lerp(current.starIntensity, target.starIntensity);
  current.cloudCover = lerp(current.cloudCover, target.cloudCover);
  current.cloudSoftness = lerp(current.cloudSoftness, target.cloudSoftness);
  current.sunNx = lerp(current.sunNx, target.sunNx);
  current.sunRelY = lerp(current.sunRelY, target.sunRelY);
  current.sunRadiusPx = lerp(current.sunRadiusPx, target.sunRadiusPx);
  current.sunVisibility = lerp(current.sunVisibility, target.sunVisibility);
  current.sunGlowStrength = lerp(current.sunGlowStrength, target.sunGlowStrength);
  current.moonNx = lerp(current.moonNx, target.moonNx);
  current.moonRelY = lerp(current.moonRelY, target.moonRelY);
  current.moonRadiusPx = lerp(current.moonRadiusPx, target.moonRadiusPx);
  current.moonVisibility = lerp(current.moonVisibility, target.moonVisibility);
  current.moonPhaseAngle = lerp(current.moonPhaseAngle, target.moonPhaseAngle);
  current.windSpeed = lerp(current.windSpeed, target.windSpeed);
}
