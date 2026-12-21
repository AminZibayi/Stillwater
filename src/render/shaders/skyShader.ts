import type { RGB, TimeOfDay, WeatherMode } from '@/content/palettes';
import { HORIZON_CREST } from '@/render/shaders/horizonCurve';
import { Filter, GlProgram, GpuProgram, UniformGroup } from 'pixi.js';

const GL_VERT = `in vec2 aPosition;
out vec2 vTextureCoord;

uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;

vec4 filterVertexPosition(void) {
  vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
  position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
  position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
  return vec4(position, 0.0, 1.0);
}

vec2 filterTextureCoord(void) {
  return aPosition * (uOutputFrame.zw * uInputSize.zw);
}

void main(void) {
  gl_Position = filterVertexPosition();
  vTextureCoord = filterTextureCoord();
}`;

const GL_FRAG = `in vec2 vTextureCoord;
out vec4 finalColor;

uniform highp vec4 uInputSize;   // pooled input texture size; vTextureCoord is not 0..1
uniform highp vec4 uOutputFrame; // filtered sky-rim bounds (w, h)
uniform highp vec4 uResolution;   // x = viewW, y = skyHeightPx, z = camX, w = timeSec
uniform vec4 uZenithColor;  // rgb = zenith (0..1), a = starIntensity (0..1)
uniform vec4 uHorizonColor; // rgb = horizon (0..1), a = wispStrength (0..1)
uniform vec4 uWeather;      // x = mist, y = rain, z = breeze, w = awakened (0..1)
uniform vec4 uCrestA;       // x = baseY, y = parallax, z = freq1, w = amp1
uniform vec4 uCrestB;       // x = freq2, y = phase2, z = amp2, w = freq3
uniform vec4 uCrestC;       // x = amp3, y = windSpeed, z = 0, w = 0
uniform sampler2D uTexture;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

void main(void) {
  vec4 _src = texture(uTexture, vTextureCoord);
  // Normalize PixiJS v8 pooled filter UVs to 0..1 across the sky rim sprite
  vec2 bandUv = clamp(
    (vTextureCoord * uInputSize.xy) / max(uOutputFrame.zw, vec2(1.0)),
    0.0,
    1.0
  );
  vec2 fragPx = bandUv * uResolution.xy;
  float camX = uResolution.z;
  float t = uResolution.w;

  // 1. Shared curved crest (identical to src/horizonCurve.ts & World.renderHorizonLine)
  float bankWx = fragPx.x + camX * uCrestA.y;
  float shorePxY = uCrestA.x
    + sin(bankWx * uCrestA.z) * uCrestA.w
    + sin(bankWx * uCrestB.x + uCrestB.y) * uCrestB.z
    + cos(bankWx * uCrestB.w) * uCrestC.x;

  // Antialiased alpha clip in pixel space: opaque above crest, 0 below
  float alpha = 1.0 - smoothstep(shorePxY - 0.65, shorePxY + 0.65, fragPx.y);
  if (alpha <= 0.001) {
    finalColor = vec4(0.0) + _src * 0.0;
    return;
  }

  // Curve-following vertical coordinate (0 at top edge, 1 at curved crest)
  float relY = clamp(fragPx.y / max(shorePxY, 1.0), 0.0, 1.0);

  float mist = uWeather.x;
  float rain = uWeather.y;
  float breeze = uWeather.z;
  float awakened = clamp(uWeather.w, 0.0, 1.0);
  float dormant = 1.0 - awakened;

  // 2. Quiet mood & weather watercolor pigment wash
  vec3 zenithCol = mix(uZenithColor.rgb, vec3(0.30, 0.36, 0.42), dormant * 0.24);
  vec3 horizonCol = mix(uHorizonColor.rgb, vec3(0.50, 0.56, 0.60), dormant * 0.22);

  zenithCol = mix(zenithCol, vec3(0.58, 0.64, 0.68), mist * 0.40);
  horizonCol = mix(horizonCol, vec3(0.70, 0.74, 0.76), mist * 0.46);
  zenithCol = mix(zenithCol, vec3(0.14, 0.19, 0.26), rain * 0.58);
  horizonCol = mix(horizonCol, vec3(0.26, 0.32, 0.38), rain * 0.50);

  vec3 sky = mix(zenithCol, horizonCol, smoothstep(0.0, 1.0, pow(relY, 1.15)));

  // 3. Single-pass 2-octave watercolor wisp (low-frequency, pixel-scaled, zero distortion)
  float stretchX = mix(0.0085, 0.0052, breeze);
  vec2 wispP = vec2(fragPx.x * stretchX + camX * 0.0011 + t * uCrestC.y, relY * 1.9);
  float wisp = valueNoise(wispP) * 0.65 + valueNoise(wispP * 2.1 + vec2(7.3, 3.1)) * 0.35;
  float wispMask = smoothstep(0.36, 0.78, wisp) * smoothstep(0.05, 0.45, relY) * smoothstep(0.98, 0.62, relY);
  vec3 wispTint = mix(horizonCol * 1.05, vec3(0.88, 0.87, 0.84), 0.22 * (1.0 - rain));
  sky = mix(sky, wispTint, wispMask * uHorizonColor.a * mix(0.32, 0.48, rain));

  // 4. Sparse pixel-round twinkling stars in Midnight & late Dusk
  float starVis = uZenithColor.a * (1.0 - rain * 0.85) * (1.0 - mist * 0.70);
  if (starVis > 0.02 && relY < 0.78) {
    vec2 starGrid = vec2(fragPx.x * 0.042 + camX * 0.0055, fragPx.y * 0.085);
    vec2 cell = floor(starGrid);
    vec2 local = fract(starGrid) - 0.5;
    float rnd = hash21(cell);
    if (rnd > 0.80) {
      vec2 jitter = (vec2(hash21(cell + 13.7), hash21(cell + 29.3)) - 0.5) * 0.55;
      float d = length(local - jitter);
      float twinkle = 0.55 + 0.45 * sin(t * (1.4 + rnd * 2.4) + rnd * 37.0);
      float star = smoothstep(0.16, 0.02, d) * twinkle * starVis * smoothstep(0.78, 0.18, relY);
      vec3 starTint = mix(vec3(0.84, 0.91, 1.0), vec3(1.0, 0.94, 0.84), fract(rnd * 17.0));
      sky += starTint * star * 0.72;
    }
  }

  // 5. Gentle luminance guard near the crest so the 1.45px pale-cream line stays crisp
  float luma = dot(sky, vec3(0.299, 0.587, 0.114));
  float brightExcess = smoothstep(0.56, 0.86, luma);
  sky *= 1.0 - brightExcess * smoothstep(0.68, 1.0, relY) * 0.18;

  // 6. Subtle washi paper grain (eliminates 8-bit banding)
  float paperGrain = (hash21(fragPx * 0.75 + fract(t * 0.01)) - 0.5) * 0.018;
  sky = clamp(sky + paperGrain, 0.0, 1.0);

  // Premultiplied alpha output for PixiJS v8 filter compositing
  finalColor = vec4(sky * alpha, alpha) + _src * 0.0;
}`;

const WGSL_SRC = `
struct GlobalFilterUniforms {
  uInputSize: vec4<f32>,
  uInputPixel: vec4<f32>,
  uInputClamp: vec4<f32>,
  uOutputFrame: vec4<f32>,
  uGlobalFrame: vec4<f32>,
  uOutputTexture: vec4<f32>,
};

struct SkyUniforms {
  uResolution: vec4<f32>,
  uZenithColor: vec4<f32>,
  uHorizonColor: vec4<f32>,
  uWeather: vec4<f32>,
  uCrestA: vec4<f32>,
  uCrestB: vec4<f32>,
  uCrestC: vec4<f32>,
};

@group(0) @binding(0) var<uniform> gfu: GlobalFilterUniforms;
@group(0) @binding(1) var uTexture: texture_2d<f32>;
@group(0) @binding(2) var uSampler: sampler;

@group(1) @binding(0) var<uniform> skyUniforms: SkyUniforms;

struct VSOutput {
  @builtin(position) position: vec4<f32>,
  @location(0) uv: vec2<f32>,
};

fn filterVertexPosition(aPosition: vec2<f32>) -> vec4<f32> {
  var position = aPosition * gfu.uOutputFrame.zw + gfu.uOutputFrame.xy;
  position.x = position.x * (2.0 / gfu.uOutputTexture.x) - 1.0;
  position.y = position.y * (2.0 * gfu.uOutputTexture.z / gfu.uOutputTexture.y) - gfu.uOutputTexture.z;
  return vec4<f32>(position, 0.0, 1.0);
}

fn filterTextureCoord(aPosition: vec2<f32>) -> vec2<f32> {
  return aPosition * (gfu.uOutputFrame.zw * gfu.uInputSize.zw);
}

@vertex
fn mainVertex(@location(0) aPosition: vec2<f32>) -> VSOutput {
  return VSOutput(filterVertexPosition(aPosition), filterTextureCoord(aPosition));
}

fn hash21(pIn: vec2<f32>) -> f32 {
  var p = fract(pIn * vec2<f32>(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

fn valueNoise(p: vec2<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  let a = hash21(i);
  let b = hash21(i + vec2<f32>(1.0, 0.0));
  let c = hash21(i + vec2<f32>(0.0, 1.0));
  let d = hash21(i + vec2<f32>(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

@fragment
fn mainFragment(in: VSOutput) -> @location(0) vec4<f32> {
  let _src = textureSample(uTexture, uSampler, in.uv);
  let bandUv = clamp(
    (in.uv * gfu.uInputSize.xy) / max(gfu.uOutputFrame.zw, vec2<f32>(1.0)),
    vec2<f32>(0.0),
    vec2<f32>(1.0)
  );
  let fragPx = bandUv * skyUniforms.uResolution.xy;
  let camX = skyUniforms.uResolution.z;
  let t = skyUniforms.uResolution.w;

  let cA = skyUniforms.uCrestA;
  let cB = skyUniforms.uCrestB;
  let cC = skyUniforms.uCrestC;

  // 1. Shared curved crest (identical to src/horizonCurve.ts & World.renderHorizonLine)
  let bankWx = fragPx.x + camX * cA.y;
  let shorePxY = cA.x
    + sin(bankWx * cA.z) * cA.w
    + sin(bankWx * cB.x + cB.y) * cB.z
    + cos(bankWx * cB.w) * cC.x;

  let alpha = 1.0 - smoothstep(shorePxY - 0.65, shorePxY + 0.65, fragPx.y);
  if (alpha <= 0.001) {
    return vec4<f32>(0.0) + _src * 0.0;
  }

  let relY = clamp(fragPx.y / max(shorePxY, 1.0), 0.0, 1.0);

  let mist = skyUniforms.uWeather.x;
  let rain = skyUniforms.uWeather.y;
  let breeze = skyUniforms.uWeather.z;
  let awakened = clamp(skyUniforms.uWeather.w, 0.0, 1.0);
  let dormant = 1.0 - awakened;

  // 2. Quiet mood & weather watercolor pigment wash
  var zenithCol = mix(skyUniforms.uZenithColor.rgb, vec3<f32>(0.30, 0.36, 0.42), dormant * 0.24);
  var horizonCol = mix(skyUniforms.uHorizonColor.rgb, vec3<f32>(0.50, 0.56, 0.60), dormant * 0.22);

  zenithCol = mix(zenithCol, vec3<f32>(0.58, 0.64, 0.68), mist * 0.40);
  horizonCol = mix(horizonCol, vec3<f32>(0.70, 0.74, 0.76), mist * 0.46);
  zenithCol = mix(zenithCol, vec3<f32>(0.14, 0.19, 0.26), rain * 0.58);
  horizonCol = mix(horizonCol, vec3<f32>(0.26, 0.32, 0.38), rain * 0.50);

  var sky = mix(zenithCol, horizonCol, smoothstep(0.0, 1.0, pow(relY, 1.15)));

  // 3. Single-pass 2-octave watercolor wisp
  let stretchX = mix(0.0085, 0.0052, breeze);
  let wispP = vec2<f32>(fragPx.x * stretchX + camX * 0.0011 + t * cC.y, relY * 1.9);
  let wisp = valueNoise(wispP) * 0.65 + valueNoise(wispP * 2.1 + vec2<f32>(7.3, 3.1)) * 0.35;
  let wispMask = smoothstep(0.36, 0.78, wisp) * smoothstep(0.05, 0.45, relY) * smoothstep(0.98, 0.62, relY);
  let wispTint = mix(horizonCol * 1.05, vec3<f32>(0.88, 0.87, 0.84), 0.22 * (1.0 - rain));
  sky = mix(sky, wispTint, wispMask * skyUniforms.uHorizonColor.a * mix(0.32, 0.48, rain));

  // 4. Sparse pixel-round twinkling stars in Midnight & late Dusk
  let starVis = skyUniforms.uZenithColor.a * (1.0 - rain * 0.85) * (1.0 - mist * 0.70);
  if (starVis > 0.02 && relY < 0.78) {
    let starGrid = vec2<f32>(fragPx.x * 0.042 + camX * 0.0055, fragPx.y * 0.085);
    let cell = floor(starGrid);
    let local = fract(starGrid) - 0.5;
    let rnd = hash21(cell);
    if (rnd > 0.80) {
      let jitter = (vec2<f32>(hash21(cell + 13.7), hash21(cell + 29.3)) - 0.5) * 0.55;
      let d = length(local - jitter);
      let twinkle = 0.55 + 0.45 * sin(t * (1.4 + rnd * 2.4) + rnd * 37.0);
      let star = smoothstep(0.16, 0.02, d) * twinkle * starVis * smoothstep(0.78, 0.18, relY);
      let starTint = mix(vec3<f32>(0.84, 0.91, 1.0), vec3<f32>(1.0, 0.94, 0.84), fract(rnd * 17.0));
      sky += starTint * star * 0.72;
    }
  }

  // 5. Gentle luminance guard near the crest so the 1.45px pale-cream line stays crisp
  let luma = dot(sky, vec3<f32>(0.299, 0.587, 0.114));
  let brightExcess = smoothstep(0.56, 0.86, luma);
  sky *= 1.0 - brightExcess * smoothstep(0.68, 1.0, relY) * 0.18;

  // 6. Subtle washi paper grain
  let paperGrain = (hash21(fragPx * 0.75 + fract(t * 0.01)) - 0.5) * 0.018;
  sky = clamp(sky + paperGrain, vec3<f32>(0.0), vec3<f32>(1.0));

  return vec4<f32>(sky * alpha, alpha) + _src * 0.0;
}
`;

interface SkyRimMoodPreset {
  zenith: RGB;
  horizon: RGB;
  starIntensity: number;
  wispStrength: number;
}

const SKY_PRESETS: Record<TimeOfDay, SkyRimMoodPreset> = {
  dawn: {
    zenith: [74, 90, 120],
    horizon: [214, 166, 142],
    starIntensity: 0.12,
    wispStrength: 0.34,
  },
  jade: {
    zenith: [88, 146, 176],
    horizon: [176, 204, 196],
    starIntensity: 0.0,
    wispStrength: 0.38,
  },
  dusk: {
    zenith: [43, 46, 74],
    horizon: [198, 122, 82],
    starIntensity: 0.24,
    wispStrength: 0.32,
  },
  midnight: {
    zenith: [15, 26, 46],
    horizon: [41, 69, 94],
    starIntensity: 0.92,
    wispStrength: 0.24,
  },
};

/**
 * Dual WebGPU (WGSL) + WebGL2 (GLSL) thin painterly sky rim shader clipped
 * cleanly along HORIZON_CREST. Built natively for Stillwater's ~22px top rim.
 */
export class SkyCanopyFilter extends Filter {
  private mistBlend = 0;
  private rainBlend = 0;
  private breezeBlend = 0;
  private awakenedBlend = 1;
  private zenith: RGB = [...SKY_PRESETS.dusk.zenith];
  private horizon: RGB = [...SKY_PRESETS.dusk.horizon];
  private starIntensity = SKY_PRESETS.dusk.starIntensity;
  private wispStrength = SKY_PRESETS.dusk.wispStrength;
  private initialized = false;

  constructor() {
    const gpuProgram = GpuProgram.from({
      vertex: { source: WGSL_SRC, entryPoint: 'mainVertex' },
      fragment: { source: WGSL_SRC, entryPoint: 'mainFragment' },
    });
    const glProgram = GlProgram.from({
      vertex: GL_VERT,
      fragment: GL_FRAG,
      name: 'stillwater-sky-rim-filter',
    });

    super({
      gpuProgram,
      glProgram,
      resources: {
        skyUniforms: new UniformGroup({
          uResolution: {
            value: new Float32Array([1280, HORIZON_CREST.spriteHeightPx, 0, 0]),
            type: 'vec4<f32>',
          },
          uZenithColor: { value: new Float32Array([0.17, 0.18, 0.29, 0.24]), type: 'vec4<f32>' },
          uHorizonColor: { value: new Float32Array([0.78, 0.48, 0.32, 0.32]), type: 'vec4<f32>' },
          uWeather: { value: new Float32Array([0, 0, 0, 1.0]), type: 'vec4<f32>' },
          uCrestA: {
            value: new Float32Array([
              HORIZON_CREST.baseY,
              HORIZON_CREST.parallax,
              HORIZON_CREST.freq1,
              HORIZON_CREST.amp1,
            ]),
            type: 'vec4<f32>',
          },
          uCrestB: {
            value: new Float32Array([
              HORIZON_CREST.freq2,
              HORIZON_CREST.phase2,
              HORIZON_CREST.amp2,
              HORIZON_CREST.freq3,
            ]),
            type: 'vec4<f32>',
          },
          uCrestC: {
            value: new Float32Array([HORIZON_CREST.amp3, 0.04, 0, 0]),
            type: 'vec4<f32>',
          },
        }),
      },
    });
  }

  public update(
    dt: number,
    timeSec: number,
    camX: number,
    viewW: number,
    skyHeightPx: number,
    timeOfDay: TimeOfDay,
    weather: WeatherMode,
    awakenedRatio = 1,
  ): void {
    const preset = SKY_PRESETS[timeOfDay];
    const targetMist = weather === 'mist' ? 1 : 0;
    const targetRain = weather === 'rain' ? 1 : 0;
    const targetBreeze = weather === 'breeze' ? 1 : 0;
    const targetAwakened = Math.max(0, Math.min(1, awakenedRatio));

    if (!this.initialized) {
      this.zenith = [...preset.zenith];
      this.horizon = [...preset.horizon];
      this.starIntensity = preset.starIntensity;
      this.wispStrength = preset.wispStrength;
      this.mistBlend = targetMist;
      this.rainBlend = targetRain;
      this.breezeBlend = targetBreeze;
      this.awakenedBlend = targetAwakened;
      this.initialized = true;
    } else {
      const k = Math.min(1, dt * 1.4);
      const lerp3 = (cur: RGB, tgt: RGB) => {
        cur[0] += (tgt[0] - cur[0]) * k;
        cur[1] += (tgt[1] - cur[1]) * k;
        cur[2] += (tgt[2] - cur[2]) * k;
      };
      lerp3(this.zenith, preset.zenith);
      lerp3(this.horizon, preset.horizon);
      this.starIntensity += (preset.starIntensity - this.starIntensity) * k;
      this.wispStrength += (preset.wispStrength - this.wispStrength) * k;
      this.mistBlend += (targetMist - this.mistBlend) * k;
      this.rainBlend += (targetRain - this.rainBlend) * k;
      this.breezeBlend += (targetBreeze - this.breezeBlend) * k;
      this.awakenedBlend += (targetAwakened - this.awakenedBlend) * Math.min(1, dt * 0.9);
    }

    const windSpeed = 0.032 + this.breezeBlend * 0.09 + this.rainBlend * 0.05;

    const u = this.resources.skyUniforms.uniforms;
    const res = u.uResolution as Float32Array;
    res[0] = Math.max(1, viewW);
    res[1] = Math.max(1, skyHeightPx);
    res[2] = camX;
    res[3] = timeSec;

    const zc = u.uZenithColor as Float32Array;
    zc[0] = this.zenith[0] / 255;
    zc[1] = this.zenith[1] / 255;
    zc[2] = this.zenith[2] / 255;
    zc[3] = this.starIntensity;

    const hc = u.uHorizonColor as Float32Array;
    hc[0] = this.horizon[0] / 255;
    hc[1] = this.horizon[1] / 255;
    hc[2] = this.horizon[2] / 255;
    hc[3] = this.wispStrength;

    const w = u.uWeather as Float32Array;
    w[0] = this.mistBlend;
    w[1] = this.rainBlend;
    w[2] = this.breezeBlend;
    w[3] = this.awakenedBlend;

    const cc = u.uCrestC as Float32Array;
    cc[1] = windSpeed;
  }
}
