export const ISO_SQUASH = 0.58;
export const CHUNK_SIZE = 940;

export type TimeOfDay = 'midnight' | 'dawn' | 'jade' | 'dusk';
export type WeatherMode = 'still' | 'breeze' | 'mist' | 'rain';
export type RGB = [number, number, number];

export const TIME_ORDER: TimeOfDay[] = ['dawn', 'jade', 'dusk', 'midnight'];
export const WEATHER_ORDER: WeatherMode[] = ['still', 'breeze', 'mist', 'rain'];

export interface PondPalette {
  name: string;
  water: RGB;
  horizonBank: RGB;
  horizonRim: RGB;
  patchLight: RGB;
  patchDark: RGB;
  waveStroke: RGB;
  ripple: RGB;
  wake: RGB;
  lily: RGB;
  lilyHi: RGB;
  lilyDark: RGB;
  lotus: RGB;
  lotusInner: RGB;
  frog: RGB;
  reedStem: RGB;
  reedHi: RGB;
  cattail: RGB;
  lanternGlow: RGB;
  lanternReflect: RGB;
  dragonfly: RGB;
  firefly: RGB;
  fishBody: RGB;
  fishBreach: RGB;
  leaf: RGB;
  bank: RGB;
  bankMoss: RGB;
  bankRim: RGB;
  skyTop: RGB;
  skyHorizon: RGB;
  cloudTint: RGB;
}

export interface WaterShaderParams {
  waveSpeed: number;
  waveScale: number;
  causticStrength: number;
  sheenIntensity: number;
  sheenColor: RGB;
  horizonBandY: number;
}

export interface AtmosphereParams {
  mistAlpha: number;
  starAlpha: number;
  sporeAlpha: number;
  petalAlpha: number;
  lanternGlowMul: number;
  vignetteStrength: number;
  vignetteTint: RGB;
  breezeFreq: number;
}

export interface ThemeSpec {
  palette: PondPalette;
  water: WaterShaderParams;
  atmosphere: AtmosphereParams;
}

/**
 * Hushed, desaturated slate-teal editorial palettes tuned to the hand-inked
 * picture-book reference video with soft tonal separation and wide negative space.
 */
export const THEMES: Record<TimeOfDay, PondPalette> = {
  midnight: {
    name: 'Midnight Pond',
    water: [24, 34, 42],
    horizonBank: [12, 16, 20],
    horizonRim: [224, 221, 210],
    patchLight: [31, 43, 52],
    patchDark: [18, 26, 33],
    waveStroke: [64, 88, 104],
    ripple: [78, 108, 126],
    wake: [108, 142, 164],
    lily: [102, 126, 80],
    lilyHi: [124, 148, 98],
    lilyDark: [68, 86, 54],
    lotus: [212, 146, 152],
    lotusInner: [238, 202, 204],
    frog: [124, 150, 88],
    reedStem: [86, 112, 74],
    reedHi: [116, 142, 98],
    cattail: [148, 92, 58],
    lanternGlow: [242, 194, 124],
    lanternReflect: [224, 166, 94],
    dragonfly: [124, 186, 212],
    firefly: [244, 224, 152],
    fishBody: [54, 78, 94],
    fishBreach: [204, 148, 108],
    leaf: [158, 102, 68],
    bank: [20, 28, 32],
    bankMoss: [50, 70, 56],
    bankRim: [220, 216, 204],
    skyTop: [10, 15, 26],
    skyHorizon: [28, 44, 66],
    cloudTint: [110, 132, 158],
  },
  dawn: {
    name: 'Misty Dawn',
    water: [40, 52, 62],
    horizonBank: [22, 29, 36],
    horizonRim: [236, 232, 224],
    patchLight: [50, 65, 76],
    patchDark: [30, 41, 50],
    waveStroke: [102, 126, 142],
    ripple: [124, 148, 162],
    wake: [168, 188, 198],
    lily: [112, 138, 92],
    lilyHi: [140, 166, 114],
    lilyDark: [76, 98, 64],
    lotus: [230, 168, 174],
    lotusInner: [248, 218, 218],
    frog: [136, 162, 102],
    reedStem: [102, 128, 88],
    reedHi: [136, 162, 114],
    cattail: [162, 104, 70],
    lanternGlow: [250, 212, 154],
    lanternReflect: [236, 184, 130],
    dragonfly: [152, 208, 228],
    firefly: [252, 236, 184],
    fishBody: [76, 102, 118],
    fishBreach: [218, 162, 124],
    leaf: [178, 118, 84],
    bank: [32, 42, 48],
    bankMoss: [68, 92, 74],
    bankRim: [234, 230, 220],
    skyTop: [54, 64, 86],
    skyHorizon: [224, 156, 134],
    cloudTint: [244, 198, 178],
  },
  jade: {
    name: 'Jade Shallows',
    water: [34, 72, 74],
    horizonBank: [22, 46, 44],
    horizonRim: [224, 240, 230],
    patchLight: [44, 90, 92],
    patchDark: [22, 52, 56],
    waveStroke: [92, 146, 142],
    ripple: [112, 166, 160],
    wake: [152, 204, 198],
    lily: [98, 136, 90],
    lilyHi: [128, 166, 114],
    lilyDark: [62, 92, 60],
    lotus: [222, 160, 168],
    lotusInner: [244, 216, 218],
    frog: [122, 160, 98],
    reedStem: [86, 126, 84],
    reedHi: [118, 158, 108],
    cattail: [146, 92, 60],
    lanternGlow: [244, 212, 144],
    lanternReflect: [222, 182, 112],
    dragonfly: [130, 212, 198],
    firefly: [236, 240, 156],
    fishBody: [48, 86, 86],
    fishBreach: [212, 158, 114],
    leaf: [164, 110, 70],
    bank: [18, 34, 33],
    bankMoss: [50, 82, 62],
    bankRim: [220, 226, 214],
    skyTop: [78, 146, 178],
    skyHorizon: [166, 214, 206],
    cloudTint: [236, 246, 242],
  },
  dusk: {
    name: 'Amber Dusk',
    water: [34, 33, 44],
    horizonBank: [18, 17, 24],
    horizonRim: [230, 216, 202],
    patchLight: [45, 42, 56],
    patchDark: [24, 23, 33],
    waveStroke: [106, 88, 102],
    ripple: [132, 108, 118],
    wake: [186, 146, 136],
    lily: [92, 112, 76],
    lilyHi: [122, 138, 92],
    lilyDark: [60, 74, 50],
    lotus: [226, 156, 146],
    lotusInner: [246, 208, 196],
    frog: [118, 138, 84],
    reedStem: [86, 104, 72],
    reedHi: [122, 136, 94],
    cattail: [156, 92, 56],
    lanternGlow: [248, 188, 112],
    lanternReflect: [232, 154, 88],
    dragonfly: [228, 180, 144],
    firefly: [248, 210, 130],
    fishBody: [74, 66, 84],
    fishBreach: [222, 152, 108],
    leaf: [172, 98, 66],
    bank: [28, 26, 34],
    bankMoss: [60, 68, 52],
    bankRim: [228, 214, 200],
    skyTop: [36, 30, 54],
    skyHorizon: [216, 126, 82],
    cloudTint: [232, 162, 124],
  },
};

const BASE_WATER_PARAMS: Record<TimeOfDay, WaterShaderParams> = {
  midnight: {
    waveSpeed: 0.28,
    waveScale: 1.0,
    causticStrength: 0.08,
    sheenIntensity: 0.14,
    sheenColor: [172, 204, 224],
    horizonBandY: 0.08,
  },
  dawn: {
    waveSpeed: 0.42,
    waveScale: 1.28,
    causticStrength: 0.1,
    sheenIntensity: 0.22,
    sheenColor: [244, 204, 196],
    horizonBandY: 0.11,
  },
  jade: {
    waveSpeed: 0.34,
    waveScale: 1.42,
    causticStrength: 0.24,
    sheenIntensity: 0.28,
    sheenColor: [188, 240, 224],
    horizonBandY: 0.1,
  },
  dusk: {
    waveSpeed: 0.32,
    waveScale: 0.92,
    causticStrength: 0.09,
    sheenIntensity: 0.24,
    sheenColor: [242, 174, 118],
    horizonBandY: 0.1,
  },
};

const BASE_ATMOSPHERE: Record<TimeOfDay, AtmosphereParams> = {
  midnight: {
    mistAlpha: 0.04,
    starAlpha: 0.9,
    sporeAlpha: 0,
    petalAlpha: 0,
    lanternGlowMul: 1.0,
    vignetteStrength: 0.42,
    vignetteTint: [6, 10, 14],
    breezeFreq: 640,
  },
  dawn: {
    mistAlpha: 0.85,
    starAlpha: 0,
    sporeAlpha: 0.15,
    petalAlpha: 0,
    lanternGlowMul: 0.72,
    vignetteStrength: 0.26,
    vignetteTint: [18, 26, 34],
    breezeFreq: 980,
  },
  jade: {
    mistAlpha: 0.22,
    starAlpha: 0.15,
    sporeAlpha: 0.95,
    petalAlpha: 0,
    lanternGlowMul: 1.08,
    vignetteStrength: 0.36,
    vignetteTint: [6, 16, 16],
    breezeFreq: 780,
  },
  dusk: {
    mistAlpha: 0.18,
    starAlpha: 0.25,
    sporeAlpha: 0,
    petalAlpha: 0.95,
    lanternGlowMul: 1.28,
    vignetteStrength: 0.38,
    vignetteTint: [18, 10, 16],
    breezeFreq: 520,
  },
};

export function getThemeSpec(time: TimeOfDay): ThemeSpec {
  const palette = THEMES[time];
  const baseWater = BASE_WATER_PARAMS[time];
  const baseAtmo = BASE_ATMOSPHERE[time];

  return {
    palette: clonePalette(palette),
    water: {
      waveSpeed: baseWater.waveSpeed,
      waveScale: baseWater.waveScale,
      causticStrength: baseWater.causticStrength,
      sheenIntensity: baseWater.sheenIntensity,
      sheenColor: [...baseWater.sheenColor],
      horizonBandY: baseWater.horizonBandY,
    },
    atmosphere: {
      mistAlpha: baseAtmo.mistAlpha,
      starAlpha: baseAtmo.starAlpha,
      sporeAlpha: baseAtmo.sporeAlpha,
      petalAlpha: baseAtmo.petalAlpha,
      lanternGlowMul: baseAtmo.lanternGlowMul,
      vignetteStrength: baseAtmo.vignetteStrength,
      vignetteTint: [...baseAtmo.vignetteTint],
      breezeFreq: baseAtmo.breezeFreq,
    },
  };
}

export function cloneThemeSpec(spec: ThemeSpec): ThemeSpec {
  return {
    palette: clonePalette(spec.palette),
    water: { ...spec.water, sheenColor: [...spec.water.sheenColor] },
    atmosphere: { ...spec.atmosphere, vignetteTint: [...spec.atmosphere.vignetteTint] },
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function blendTheme(cur: ThemeSpec, target: ThemeSpec, t: number): void {
  blendPalette(cur.palette, target.palette, t);

  cur.water.waveSpeed = lerp(cur.water.waveSpeed, target.water.waveSpeed, t);
  cur.water.waveScale = lerp(cur.water.waveScale, target.water.waveScale, t);
  cur.water.causticStrength = lerp(cur.water.causticStrength, target.water.causticStrength, t);
  cur.water.sheenIntensity = lerp(cur.water.sheenIntensity, target.water.sheenIntensity, t);
  cur.water.sheenColor = lerpRgb(cur.water.sheenColor, target.water.sheenColor, t);
  cur.water.horizonBandY = lerp(cur.water.horizonBandY, target.water.horizonBandY, t);

  cur.atmosphere.mistAlpha = lerp(cur.atmosphere.mistAlpha, target.atmosphere.mistAlpha, t);
  cur.atmosphere.starAlpha = lerp(cur.atmosphere.starAlpha, target.atmosphere.starAlpha, t);
  cur.atmosphere.sporeAlpha = lerp(cur.atmosphere.sporeAlpha, target.atmosphere.sporeAlpha, t);
  cur.atmosphere.petalAlpha = lerp(cur.atmosphere.petalAlpha, target.atmosphere.petalAlpha, t);
  cur.atmosphere.lanternGlowMul = lerp(
    cur.atmosphere.lanternGlowMul,
    target.atmosphere.lanternGlowMul,
    t,
  );
  cur.atmosphere.vignetteStrength = lerp(
    cur.atmosphere.vignetteStrength,
    target.atmosphere.vignetteStrength,
    t,
  );
  cur.atmosphere.vignetteTint = lerpRgb(
    cur.atmosphere.vignetteTint,
    target.atmosphere.vignetteTint,
    t,
  );
  cur.atmosphere.breezeFreq = lerp(cur.atmosphere.breezeFreq, target.atmosphere.breezeFreq, t);
}

export function rgbToHex([r, g, b]: RGB): number {
  return ((Math.round(r) & 255) << 16) | ((Math.round(g) & 255) << 8) | (Math.round(b) & 255);
}

export function lerpRgb(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function getDaylightFactor(time: TimeOfDay): number {
  switch (time) {
    case 'jade':
      return 1.0;
    case 'dawn':
      return 0.55;
    case 'dusk':
      return 0.2;
    case 'midnight':
      return 0.0;
  }
}

export function clonePalette(p: PondPalette): PondPalette {
  return {
    name: p.name,
    water: [...p.water],
    horizonBank: [...p.horizonBank],
    horizonRim: [...p.horizonRim],
    patchLight: [...p.patchLight],
    patchDark: [...p.patchDark],
    waveStroke: [...p.waveStroke],
    ripple: [...p.ripple],
    wake: [...p.wake],
    lily: [...p.lily],
    lilyHi: [...p.lilyHi],
    lilyDark: [...p.lilyDark],
    lotus: [...p.lotus],
    lotusInner: [...p.lotusInner],
    frog: [...p.frog],
    reedStem: [...p.reedStem],
    reedHi: [...p.reedHi],
    cattail: [...p.cattail],
    lanternGlow: [...p.lanternGlow],
    lanternReflect: [...p.lanternReflect],
    dragonfly: [...p.dragonfly],
    firefly: [...p.firefly],
    fishBody: [...p.fishBody],
    fishBreach: [...p.fishBreach],
    leaf: [...p.leaf],
    bank: [...p.bank],
    bankMoss: [...p.bankMoss],
    bankRim: [...p.bankRim],
    skyTop: [...p.skyTop],
    skyHorizon: [...p.skyHorizon],
    cloudTint: [...p.cloudTint],
  };
}

export function blendPalette(cur: PondPalette, target: PondPalette, t: number): void {
  cur.name = target.name;
  cur.water = lerpRgb(cur.water, target.water, t);
  cur.horizonBank = lerpRgb(cur.horizonBank, target.horizonBank, t);
  cur.horizonRim = lerpRgb(cur.horizonRim, target.horizonRim, t);
  cur.patchLight = lerpRgb(cur.patchLight, target.patchLight, t);
  cur.patchDark = lerpRgb(cur.patchDark, target.patchDark, t);
  cur.waveStroke = lerpRgb(cur.waveStroke, target.waveStroke, t);
  cur.ripple = lerpRgb(cur.ripple, target.ripple, t);
  cur.wake = lerpRgb(cur.wake, target.wake, t);
  cur.lily = lerpRgb(cur.lily, target.lily, t);
  cur.lilyHi = lerpRgb(cur.lilyHi, target.lilyHi, t);
  cur.lilyDark = lerpRgb(cur.lilyDark, target.lilyDark, t);
  cur.lotus = lerpRgb(cur.lotus, target.lotus, t);
  cur.lotusInner = lerpRgb(cur.lotusInner, target.lotusInner, t);
  cur.frog = lerpRgb(cur.frog, target.frog, t);
  cur.reedStem = lerpRgb(cur.reedStem, target.reedStem, t);
  cur.reedHi = lerpRgb(cur.reedHi, target.reedHi, t);
  cur.cattail = lerpRgb(cur.cattail, target.cattail, t);
  cur.lanternGlow = lerpRgb(cur.lanternGlow, target.lanternGlow, t);
  cur.lanternReflect = lerpRgb(cur.lanternReflect, target.lanternReflect, t);
  cur.dragonfly = lerpRgb(cur.dragonfly, target.dragonfly, t);
  cur.firefly = lerpRgb(cur.firefly, target.firefly, t);
  cur.fishBody = lerpRgb(cur.fishBody, target.fishBody, t);
  cur.fishBreach = lerpRgb(cur.fishBreach, target.fishBreach, t);
  cur.leaf = lerpRgb(cur.leaf, target.leaf, t);
  cur.bank = lerpRgb(cur.bank, target.bank, t);
  cur.bankMoss = lerpRgb(cur.bankMoss, target.bankMoss, t);
  cur.bankRim = lerpRgb(cur.bankRim, target.bankRim, t);
  cur.skyTop = lerpRgb(cur.skyTop, target.skyTop, t);
  cur.skyHorizon = lerpRgb(cur.skyHorizon, target.skyHorizon, t);
  cur.cloudTint = lerpRgb(cur.cloudTint, target.cloudTint, t);
}

export function worldToIso(wx: number, wz: number): { x: number; y: number } {
  return { x: wx, y: wz * ISO_SQUASH };
}

export function isoToWorld(ix: number, iy: number): { x: number; z: number } {
  return { x: ix, z: iy / ISO_SQUASH };
}
