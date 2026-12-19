import { Filter, GlProgram, GpuProgram, UniformGroup } from 'pixi.js';
import type { RGB, WaterShaderParams, WeatherMode } from './theme';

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

uniform vec4 uResolution;   // xy = viewport px, zw = camera world xy
uniform vec4 uWaterColor;   // rgb 0..1, a = time seconds
uniform vec4 uDeepColor;    // rgb 0..1, a = waveSpeed
uniform vec4 uSheenColor;   // rgb 0..1, a = sheenIntensity
uniform vec4 uParams;       // x = waveScale, y = causticStrength, z = horizonBandY, w = cameraZoom
uniform vec4 uSkyColor;     // rgb = sky horizon 0..1, a = awakeningRatio 0..1
uniform vec4 uWeatherState; // x = mistBlend, y = rainBlend, z = breezeBlend, w = daylightAmount
uniform sampler2D uTexture;

float waveField(vec2 p, float t) {
  float w1 = sin(p.x * 0.0095 + t * 0.48 + cos(p.y * 0.014 - t * 0.28) * 1.45);
  float w2 = cos(p.y * 0.018 - t * 0.36 + sin(p.x * 0.012 + t * 0.24) * 1.15);
  return (w1 + w2) * 0.5;
}

void main(void) {
  vec4 _src = texture(uTexture, vTextureCoord);
  vec2 fragPx = vTextureCoord * uResolution.xy;
  float zoom = max(uParams.w, 0.25);
  vec2 worldPos = (fragPx - uResolution.xy * 0.5) / zoom + uResolution.zw;
  float t = uWaterColor.a * uDeepColor.a;
  float scale = uParams.x;
  float awakening = clamp(uSkyColor.a, 0.0, 1.0);
  float mistBlend = clamp(uWeatherState.x, 0.0, 1.0);
  float rainBlend = clamp(uWeatherState.y, 0.0, 1.0);
  float breezeBlend = clamp(uWeatherState.z, 0.0, 1.0);
  float daylight = clamp(uWeatherState.w, 0.0, 1.0);

  vec2 sp = worldPos * scale;
  // Soft, broad organic watercolor depth swells (zero grid/wireframe lines)
  float swell = waveField(sp * 0.48, t) * 0.5 + 0.5;
  float swell2 = waveField(vec2(sp.x * 0.26 - sp.y * 0.12, sp.y * 0.44 + sp.x * 0.10), t * 0.58 + 2.1) * 0.5 + 0.5;
  float drift = sin(sp.x * 0.0038 - t * 0.20 + cos(sp.y * 0.0078 + t * 0.13) * 1.25) * 0.5 + 0.5;
  float washMix = clamp(0.36 + swell * 0.30 + swell2 * 0.16 + drift * 0.18, 0.0, 1.0);
  vec3 col = mix(uDeepColor.rgb, uWaterColor.rgb, washMix);

  // Subtle tonal mood tuning derived smoothly from existing vec4 uniforms:
  float waterLuma = dot(uWaterColor.rgb, vec3(0.299, 0.587, 0.114));
  float jadeClarity = clamp((uWaterColor.g - uWaterColor.r) * 2.4, 0.0, 1.0) * smoothstep(0.14, 0.32, waterLuma);
  float nightMirror = smoothstep(0.26, 0.12, waterLuma);
  float mistCalm = max(smoothstep(0.28, 0.10, uDeepColor.a), mistBlend * 0.85);

  // Luminous jade inner clarity wash (broad wet-on-wet translucency)
  float clarityPool = smoothstep(0.25, 0.88, swell2) * jadeClarity;
  col += (uWaterColor.rgb * 0.28 + uSheenColor.rgb * 0.18) * clarityPool * (0.28 + awakening * 0.08 * daylight);

  // Delicate broad horizontal dappled water light (softened further under mist calm)
  float dappleRaw = waveField(vec2(sp.x * 0.28, sp.y * 1.05), t * 0.65) * 0.5 + 0.5;
  float dapple = smoothstep(0.38, 0.96, dappleRaw);
  float dappleWeight = mix(0.22, 0.11, mistCalm);
  vec3 causticCol = mix(uSheenColor.rgb, vec3(0.96, 0.90, 0.72), daylight * awakening * 0.32);
  col += causticCol * dapple * uParams.y * dappleWeight * (1.0 + daylight * awakening * 0.35);

  // Soft horizontal moonlight / dawn / dusk reflection band right below upper shoreline
  vec2 uv = clamp(fragPx / max(uResolution.xy, vec2(1.0)), 0.0, 1.0);
  float bandDist = abs(uv.y - uParams.z);
  float bandTightness = mix(24.0, 32.0, nightMirror) * mix(1.0, 0.62, mistCalm);
  float band = exp(-bandDist * bandDist * bandTightness);
  float shimmer = 0.66 + 0.34 * sin(worldPos.x * 0.010 + t * 0.82 + sin(worldPos.y * 0.026 - t * 0.44) * 1.05);
  float mirrorBoost = 1.0 + nightMirror * 0.24;
  col += uSheenColor.rgb * band * shimmer * uSheenColor.a * 0.46 * mirrorBoost;

  // Reactive sky horizon reflection across upper water surface
  float skyFade = exp(-uv.y * 2.9);
  float skyWave = 0.86 + 0.14 * sin(worldPos.x * 0.0045 + t * 0.32 + swell * 1.8);
  float skyStrength = skyFade * skyWave * (0.14 + daylight * 0.11 + nightMirror * 0.04);
  col = mix(col, uSkyColor.rgb, clamp(skyStrength, 0.0, 0.36));

  // Breeze: wispy horizontal sunlit cloud bands drifting softly across the water
  if (breezeBlend > 0.01) {
    float bandX = sp.x * 0.0022 - t * 0.42;
    float bandY = sp.y * 0.0085 + sin(bandX * 0.7) * 0.45;
    float wisp = smoothstep(0.42, 0.90, (sin(bandX + cos(bandY) * 1.3) * 0.5 + 0.5) * (0.55 + 0.45 * sin(bandY * 1.6)));
    float breezeVis = breezeBlend * wisp * exp(-uv.y * 1.65) * 0.11;
    col = mix(col, mix(uSkyColor.rgb, vec3(0.95, 0.97, 0.94), 0.38), breezeVis);
  }

  // Mist: cool silver overcast veil across the upper pond
  float mistVeil = exp(-uv.y * 3.8) * mistCalm * 0.065 + exp(-uv.y * 2.2) * mistBlend * 0.14;
  col = mix(col, mix(uSheenColor.rgb, vec3(0.76, 0.81, 0.84), mistBlend), clamp(mistVeil, 0.0, 0.28));

  // Rain: moody storm slate darkening & gentle diffuse sheen
  if (rainBlend > 0.01) {
    vec3 stormSlate = vec3(0.08, 0.11, 0.15);
    col = mix(col, stormSlate, rainBlend * (0.28 + exp(-uv.y * 2.6) * 0.14));
  }

  // Daylight Light Ecology: cool misty desaturated overcast shadow-veil parts smoothly as Shrines awaken
  float veilStrength = smoothstep(0.1, 0.85, daylight) * (1.0 - awakening);
  if (veilStrength > 0.005) {
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    vec3 overcast = mix(vec3(luma), vec3(0.20, 0.27, 0.31), 0.36);
    col = mix(col, overcast * 0.90, veilStrength * 0.58);
  }
  if (daylight > 0.1 && awakening > 0.05) {
    // Awakened daylight sun-break warmth & botanical clarity
    float sunBreak = smoothstep(0.1, 0.9, daylight) * awakening * smoothstep(0.32, 0.92, swell) * exp(-uv.y * 1.9);
    col += vec3(0.05, 0.08, 0.04) * sunBreak * 0.55;
  }

  // Gentle vertical depth darkening toward bottom edge
  float depthFade = smoothstep(0.08, 1.0, uv.y);
  col = mix(col, uDeepColor.rgb, depthFade * mix(0.26, 0.20, jadeClarity));

  finalColor = vec4(col + _src.rgb * 0.0, 1.0);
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

struct WaterUniforms {
  uResolution: vec4<f32>,
  uWaterColor: vec4<f32>,
  uDeepColor: vec4<f32>,
  uSheenColor: vec4<f32>,
  uParams: vec4<f32>,
  uSkyColor: vec4<f32>,
  uWeatherState: vec4<f32>,
};

@group(0) @binding(0) var<uniform> gfu: GlobalFilterUniforms;
@group(0) @binding(1) var uTexture: texture_2d<f32>;
@group(0) @binding(2) var uSampler: sampler;

@group(1) @binding(0) var<uniform> waterUniforms: WaterUniforms;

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

fn waveField(p: vec2<f32>, t: f32) -> f32 {
  let w1 = sin(p.x * 0.0095 + t * 0.48 + cos(p.y * 0.014 - t * 0.28) * 1.45);
  let w2 = cos(p.y * 0.018 - t * 0.36 + sin(p.x * 0.012 + t * 0.24) * 1.15);
  return (w1 + w2) * 0.5;
}

@fragment
fn mainFragment(@location(0) uvIn: vec2<f32>) -> @location(0) vec4<f32> {
  let _src = textureSample(uTexture, uSampler, uvIn);
  let fragPx = uvIn * waterUniforms.uResolution.xy;
  let zoom = max(waterUniforms.uParams.w, 0.25);
  let worldPos = (fragPx - waterUniforms.uResolution.xy * 0.5) / zoom + waterUniforms.uResolution.zw;
  let t = waterUniforms.uWaterColor.a * waterUniforms.uDeepColor.a;
  let scale = waterUniforms.uParams.x;
  let awakening = clamp(waterUniforms.uSkyColor.a, 0.0, 1.0);
  let mistBlend = clamp(waterUniforms.uWeatherState.x, 0.0, 1.0);
  let rainBlend = clamp(waterUniforms.uWeatherState.y, 0.0, 1.0);
  let breezeBlend = clamp(waterUniforms.uWeatherState.z, 0.0, 1.0);
  let daylight = clamp(waterUniforms.uWeatherState.w, 0.0, 1.0);

  let sp = worldPos * scale;
  // Soft, broad organic watercolor depth swells (zero grid/wireframe lines)
  let swell = waveField(sp * 0.48, t) * 0.5 + 0.5;
  let swell2 = waveField(vec2<f32>(sp.x * 0.26 - sp.y * 0.12, sp.y * 0.44 + sp.x * 0.10), t * 0.58 + 2.1) * 0.5 + 0.5;
  let drift = sin(sp.x * 0.0038 - t * 0.20 + cos(sp.y * 0.0078 + t * 0.13) * 1.25) * 0.5 + 0.5;
  let washMix = clamp(0.36 + swell * 0.30 + swell2 * 0.16 + drift * 0.18, 0.0, 1.0);
  var col = mix(waterUniforms.uDeepColor.rgb, waterUniforms.uWaterColor.rgb, washMix);

  // Subtle tonal mood tuning derived smoothly from existing vec4 uniforms:
  let waterLuma = dot(waterUniforms.uWaterColor.rgb, vec3<f32>(0.299, 0.587, 0.114));
  let jadeClarity = clamp((waterUniforms.uWaterColor.g - waterUniforms.uWaterColor.r) * 2.4, 0.0, 1.0) * smoothstep(0.14, 0.32, waterLuma);
  let nightMirror = smoothstep(0.26, 0.12, waterLuma);
  let mistCalm = max(smoothstep(0.28, 0.10, waterUniforms.uDeepColor.a), mistBlend * 0.85);

  // Luminous jade inner clarity wash (broad wet-on-wet translucency)
  let clarityPool = smoothstep(0.25, 0.88, swell2) * jadeClarity;
  col += (waterUniforms.uWaterColor.rgb * 0.28 + waterUniforms.uSheenColor.rgb * 0.18) * clarityPool * (0.28 + awakening * 0.08 * daylight);

  // Delicate broad horizontal dappled water light (softened further under mist calm)
  let dappleRaw = waveField(vec2<f32>(sp.x * 0.28, sp.y * 1.05), t * 0.65) * 0.5 + 0.5;
  let dapple = smoothstep(0.38, 0.96, dappleRaw);
  let dappleWeight = mix(0.22, 0.11, mistCalm);
  let causticCol = mix(waterUniforms.uSheenColor.rgb, vec3<f32>(0.96, 0.90, 0.72), daylight * awakening * 0.32);
  col += causticCol * dapple * waterUniforms.uParams.y * dappleWeight * (1.0 + daylight * awakening * 0.35);

  // Soft horizontal moonlight / dawn / dusk reflection band right below upper shoreline
  let uv = clamp(fragPx / max(waterUniforms.uResolution.xy, vec2<f32>(1.0, 1.0)), vec2<f32>(0.0, 0.0), vec2<f32>(1.0, 1.0));
  let bandDist = abs(uv.y - waterUniforms.uParams.z);
  let bandTightness = mix(24.0, 32.0, nightMirror) * mix(1.0, 0.62, mistCalm);
  let band = exp(-bandDist * bandDist * bandTightness);
  let shimmer = 0.66 + 0.34 * sin(worldPos.x * 0.010 + t * 0.82 + sin(worldPos.y * 0.026 - t * 0.44) * 1.05);
  let mirrorBoost = 1.0 + nightMirror * 0.24;
  col += waterUniforms.uSheenColor.rgb * band * shimmer * waterUniforms.uSheenColor.a * 0.46 * mirrorBoost;

  // Reactive sky horizon reflection across upper water surface
  let skyFade = exp(-uv.y * 2.9);
  let skyWave = 0.86 + 0.14 * sin(worldPos.x * 0.0045 + t * 0.32 + swell * 1.8);
  let skyStrength = skyFade * skyWave * (0.14 + daylight * 0.11 + nightMirror * 0.04);
  col = mix(col, waterUniforms.uSkyColor.rgb, clamp(skyStrength, 0.0, 0.36));

  // Breeze: wispy horizontal sunlit cloud bands drifting softly across the water
  if (breezeBlend > 0.01) {
    let bandX = sp.x * 0.0022 - t * 0.42;
    let bandY = sp.y * 0.0085 + sin(bandX * 0.7) * 0.45;
    let wisp = smoothstep(0.42, 0.90, (sin(bandX + cos(bandY) * 1.3) * 0.5 + 0.5) * (0.55 + 0.45 * sin(bandY * 1.6)));
    let breezeVis = breezeBlend * wisp * exp(-uv.y * 1.65) * 0.11;
    col = mix(col, mix(waterUniforms.uSkyColor.rgb, vec3<f32>(0.95, 0.97, 0.94), 0.38), breezeVis);
  }

  // Mist: cool silver overcast veil across the upper pond
  let mistVeil = exp(-uv.y * 3.8) * mistCalm * 0.065 + exp(-uv.y * 2.2) * mistBlend * 0.14;
  col = mix(col, mix(waterUniforms.uSheenColor.rgb, vec3<f32>(0.76, 0.81, 0.84), mistBlend), clamp(mistVeil, 0.0, 0.28));

  // Rain: moody storm slate darkening & gentle diffuse sheen
  if (rainBlend > 0.01) {
    let stormSlate = vec3<f32>(0.08, 0.11, 0.15);
    col = mix(col, stormSlate, rainBlend * (0.28 + exp(-uv.y * 2.6) * 0.14));
  }

  // Daylight Light Ecology: cool misty desaturated overcast shadow-veil parts smoothly as Shrines awaken
  let veilStrength = smoothstep(0.1, 0.85, daylight) * (1.0 - awakening);
  if (veilStrength > 0.005) {
    let luma = dot(col, vec3<f32>(0.299, 0.587, 0.114));
    let overcast = mix(vec3<f32>(luma, luma, luma), vec3<f32>(0.20, 0.27, 0.31), 0.36);
    col = mix(col, overcast * 0.90, veilStrength * 0.58);
  }
  if (daylight > 0.1 && awakening > 0.05) {
    // Awakened daylight sun-break warmth & botanical clarity
    let sunBreak = smoothstep(0.1, 0.9, daylight) * awakening * smoothstep(0.32, 0.92, swell) * exp(-uv.y * 1.9);
    col += vec3<f32>(0.05, 0.08, 0.04) * sunBreak * 0.55;
  }

  // Gentle vertical depth darkening toward bottom edge
  let depthFade = smoothstep(0.08, 1.0, uv.y);
  col = mix(col, waterUniforms.uDeepColor.rgb, depthFade * mix(0.26, 0.20, jadeClarity));

  return vec4<f32>(col + _src.rgb * 0.0, 1.0);
}
`;

/**
 * Lightweight dual WebGPU (WGSL) + WebGL2 (GLSL) animated water surface filter.
 * Renders scrolling swells, subtle caustic interference, sky reflections, daylight ecology,
 * and theme-tuned horizon sheen strictly on a background sprite behind worldRoot.
 */
export class WaterSurfaceFilter extends Filter {
  private mistBlend = 0;
  private rainBlend = 0;
  private breezeBlend = 0;
  private awakeningBlend = 1;
  private daylightBlend = 0;
  private lastTimeSec: number | null = null;

  constructor() {
    const gpuProgram = GpuProgram.from({
      vertex: { source: WGSL_SRC, entryPoint: 'mainVertex' },
      fragment: { source: WGSL_SRC, entryPoint: 'mainFragment' },
    });
    const glProgram = GlProgram.from({
      vertex: GL_VERT,
      fragment: GL_FRAG,
      name: 'stillwater-surface-filter',
    });

    super({
      gpuProgram,
      glProgram,
      resources: {
        waterUniforms: new UniformGroup({
          uResolution: { value: new Float32Array([1280, 720, 0, 0]), type: 'vec4<f32>' },
          uWaterColor: { value: new Float32Array([0.09, 0.13, 0.16, 0]), type: 'vec4<f32>' },
          uDeepColor: { value: new Float32Array([0.07, 0.1, 0.13, 0.28]), type: 'vec4<f32>' },
          uSheenColor: { value: new Float32Array([0.67, 0.8, 0.88, 0.14]), type: 'vec4<f32>' },
          uParams: { value: new Float32Array([1.0, 0.08, 0.08, 1.0]), type: 'vec4<f32>' },
          uSkyColor: { value: new Float32Array([0.11, 0.17, 0.26, 1.0]), type: 'vec4<f32>' },
          uWeatherState: { value: new Float32Array([0, 0, 0, 0]), type: 'vec4<f32>' },
        }),
      },
    });
  }

  public update(
    timeSec: number,
    camX: number,
    camIsoY: number,
    width: number,
    height: number,
    waterRgb: RGB,
    deepRgb: RGB,
    params: WaterShaderParams,
    cameraZoom = 1.0,
    skyHorizonRgb?: RGB,
    awakeningRatio = 1,
    weather: WeatherMode = 'still',
    daylightAmount = 0,
  ): void {
    const clampedAwakening = Math.max(0, Math.min(1, awakeningRatio));
    const clampedDaylight = Math.max(0, Math.min(1, daylightAmount));
    if (this.lastTimeSec === null) {
      this.mistBlend = weather === 'mist' ? 1 : 0;
      this.rainBlend = weather === 'rain' ? 1 : 0;
      this.breezeBlend = weather === 'breeze' ? 1 : 0;
      this.awakeningBlend = clampedAwakening;
      this.daylightBlend = clampedDaylight;
      this.lastTimeSec = timeSec;
    } else {
      const dt = Math.min(0.25, Math.max(0, timeSec - this.lastTimeSec));
      this.lastTimeSec = timeSec;
      const blendRate = Math.min(1, dt * 1.45);
      const slowRate = Math.min(1, dt * 0.9);

      this.mistBlend += ((weather === 'mist' ? 1 : 0) - this.mistBlend) * blendRate;
      this.rainBlend += ((weather === 'rain' ? 1 : 0) - this.rainBlend) * blendRate;
      this.breezeBlend += ((weather === 'breeze' ? 1 : 0) - this.breezeBlend) * blendRate;
      this.awakeningBlend += (clampedAwakening - this.awakeningBlend) * slowRate;
      this.daylightBlend += (clampedDaylight - this.daylightBlend) * blendRate;
    }

    const u = this.resources.waterUniforms.uniforms;
    const res = u.uResolution as Float32Array;
    res[0] = width;
    res[1] = height;
    res[2] = camX;
    res[3] = camIsoY;

    const wc = u.uWaterColor as Float32Array;
    wc[0] = waterRgb[0] / 255;
    wc[1] = waterRgb[1] / 255;
    wc[2] = waterRgb[2] / 255;
    wc[3] = timeSec;

    const dc = u.uDeepColor as Float32Array;
    dc[0] = deepRgb[0] / 255;
    dc[1] = deepRgb[1] / 255;
    dc[2] = deepRgb[2] / 255;
    dc[3] = params.waveSpeed;

    const sc = u.uSheenColor as Float32Array;
    sc[0] = params.sheenColor[0] / 255;
    sc[1] = params.sheenColor[1] / 255;
    sc[2] = params.sheenColor[2] / 255;
    sc[3] = params.sheenIntensity;

    const p = u.uParams as Float32Array;
    p[0] = params.waveScale;
    p[1] = params.causticStrength;
    p[2] = params.horizonBandY;
    p[3] = Math.max(0.25, cameraZoom);

    const sky = skyHorizonRgb ?? params.sheenColor;
    const skyU = u.uSkyColor as Float32Array;
    skyU[0] = sky[0] / 255;
    skyU[1] = sky[1] / 255;
    skyU[2] = sky[2] / 255;
    skyU[3] = this.awakeningBlend;

    const ws = u.uWeatherState as Float32Array;
    ws[0] = this.mistBlend;
    ws[1] = this.rainBlend;
    ws[2] = this.breezeBlend;
    ws[3] = this.daylightBlend;
  }
}
