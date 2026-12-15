export const ISO_SQUASH = 0.58;
export const CHUNK_SIZE = 940;

export type TimeOfDay = 'midnight' | 'dawn' | 'dusk' | 'jade';
export type WeatherMode = 'calm' | 'rain' | 'fireflies';
export type RGB = [number, number, number];

export const TIME_ORDER: TimeOfDay[] = ['midnight', 'dawn', 'jade', 'dusk'];

export interface PondPalette {
  name: string;
  water: RGB;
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
  fishStroke: RGB;
  fishBreach: RGB;
  leaf: RGB;
  bank: RGB;
  bankMoss: RGB;
  bankRim: RGB;
}

export const THEMES: Record<TimeOfDay, PondPalette> = {
  midnight: {
    name: 'Midnight Pond',
    water: [21, 31, 38],
    patchLight: [28, 41, 51],
    patchDark: [15, 22, 28],
    waveStroke: [58, 86, 106],
    ripple: [74, 107, 130],
    wake: [112, 156, 184],
    lily: [104, 132, 82],
    lilyHi: [134, 164, 104],
    lilyDark: [66, 88, 54],
    lotus: [224, 146, 154],
    lotusInner: [248, 206, 208],
    frog: [132, 162, 92],
    reedStem: [92, 122, 76],
    reedHi: [128, 158, 104],
    cattail: [158, 94, 58],
    lanternGlow: [246, 194, 118],
    lanternReflect: [232, 166, 86],
    dragonfly: [124, 204, 236],
    firefly: [246, 226, 146],
    fishStroke: [46, 72, 90],
    fishBreach: [218, 154, 104],
    leaf: [176, 104, 66],
    bank: [24, 33, 36],
    bankMoss: [52, 74, 58],
    bankRim: [226, 220, 206],
  },
  dawn: {
    name: 'Misty Dawn',
    water: [36, 49, 60],
    patchLight: [48, 64, 78],
    patchDark: [26, 36, 46],
    waveStroke: [106, 132, 150],
    ripple: [132, 158, 174],
    wake: [186, 204, 214],
    lily: [118, 148, 94],
    lilyHi: [152, 182, 122],
    lilyDark: [76, 102, 64],
    lotus: [242, 172, 178],
    lotusInner: [255, 224, 222],
    frog: [146, 174, 106],
    reedStem: [108, 138, 92],
    reedHi: [146, 174, 120],
    cattail: [172, 106, 68],
    lanternGlow: [255, 214, 152],
    lanternReflect: [244, 184, 126],
    dragonfly: [162, 222, 244],
    firefly: [255, 238, 182],
    fishStroke: [72, 98, 116],
    fishBreach: [232, 168, 124],
    leaf: [194, 122, 84],
    bank: [36, 46, 52],
    bankMoss: [72, 98, 76],
    bankRim: [238, 232, 222],
  },
  dusk: {
    name: 'Amber Dusk',
    water: [33, 30, 42],
    patchLight: [46, 40, 56],
    patchDark: [22, 20, 30],
    waveStroke: [112, 88, 104],
    ripple: [140, 110, 122],
    wake: [204, 154, 142],
    lily: [96, 118, 76],
    lilyHi: [134, 150, 96],
    lilyDark: [60, 76, 50],
    lotus: [238, 158, 146],
    lotusInner: [254, 214, 198],
    frog: [126, 148, 86],
    reedStem: [88, 108, 72],
    reedHi: [130, 144, 96],
    cattail: [166, 94, 54],
    lanternGlow: [254, 186, 104],
    lanternReflect: [240, 152, 82],
    dragonfly: [242, 186, 144],
    firefly: [254, 212, 124],
    fishStroke: [76, 62, 82],
    fishBreach: [236, 154, 104],
    leaf: [188, 98, 62],
    bank: [34, 29, 38],
    bankMoss: [64, 72, 54],
    bankRim: [236, 218, 202],
  },
  jade: {
    name: 'Jade Shallows',
    water: [18, 39, 40],
    patchLight: [25, 53, 54],
    patchDark: [12, 28, 30],
    waveStroke: [62, 114, 110],
    ripple: [82, 136, 132],
    wake: [120, 182, 174],
    lily: [102, 146, 94],
    lilyHi: [138, 182, 122],
    lilyDark: [62, 96, 62],
    lotus: [234, 164, 172],
    lotusInner: [252, 222, 224],
    frog: [128, 172, 104],
    reedStem: [88, 134, 86],
    reedHi: [124, 172, 114],
    cattail: [154, 94, 58],
    lanternGlow: [248, 214, 142],
    lanternReflect: [228, 184, 108],
    dragonfly: [134, 228, 212],
    firefly: [238, 244, 154],
    fishStroke: [44, 86, 84],
    fishBreach: [224, 164, 112],
    leaf: [174, 114, 68],
    bank: [20, 38, 36],
    bankMoss: [52, 88, 66],
    bankRim: [226, 232, 218],
  },
};

export function rgbToHex([r, g, b]: RGB): number {
  return ((Math.round(r) & 255) << 16) | ((Math.round(g) & 255) << 8) | (Math.round(b) & 255);
}

export function lerpRgb(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function clonePalette(p: PondPalette): PondPalette {
  return {
    name: p.name,
    water: [...p.water],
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
    fishStroke: [...p.fishStroke],
    fishBreach: [...p.fishBreach],
    leaf: [...p.leaf],
    bank: [...p.bank],
    bankMoss: [...p.bankMoss],
    bankRim: [...p.bankRim],
  };
}

export function blendPalette(cur: PondPalette, target: PondPalette, t: number): void {
  cur.name = target.name;
  cur.water = lerpRgb(cur.water, target.water, t);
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
  cur.fishStroke = lerpRgb(cur.fishStroke, target.fishStroke, t);
  cur.fishBreach = lerpRgb(cur.fishBreach, target.fishBreach, t);
  cur.leaf = lerpRgb(cur.leaf, target.leaf, t);
  cur.bank = lerpRgb(cur.bank, target.bank, t);
  cur.bankMoss = lerpRgb(cur.bankMoss, target.bankMoss, t);
  cur.bankRim = lerpRgb(cur.bankRim, target.bankRim, t);
}

export function worldToIso(wx: number, wz: number): { x: number; y: number } {
  return { x: wx, y: wz * ISO_SQUASH };
}

export function isoToWorld(ix: number, iy: number): { x: number; z: number } {
  return { x: ix, z: iy / ISO_SQUASH };
}
