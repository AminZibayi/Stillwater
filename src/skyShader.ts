import { Filter, GlProgram, GpuProgram, UniformGroup } from 'pixi.js';
import type { RGB, TimeOfDay, WeatherMode } from './theme';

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

uniform vec4 uResolution;   // x = viewW, y = skyHeightPx, z = camX, w = timeSec
uniform vec4 uZenithColor;  // rgb = zenith (0..1), a = starIntensity (0..1)
uniform vec4 uHorizonColor; // rgb = horizonGlow (0..1), a = cloudCoverage (0..1)
uniform vec4 uAccentColor;  // rgb = sunMoonRim (0..1), a = windSpeed
uniform vec4 uRidgeColor;   // rgb = nearRidgeTint (0..1), a = awakenedRatio (0..1)
uniform vec4 uWeather;      // x = mist, y = rain, z = breeze, w = celestialElevation (0..1)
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

float fbm(vec2 p) {
  float v = 0.0;
  float amp = 0.52;
  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += amp * valueNoise(p);
    p = rot * p * 2.03 + vec2(17.1, 31.7);
    amp *= 0.48;
  }
  return v;
}

float sampleCloud(vec2 uv, float camX, float t, float windSpeed, float breeze, float coverage) {
  float stretchX = mix(1.0, 0.52, breeze);
  vec2 p = vec2(
    uv.x * 3.8 * stretchX + camX * 0.00018 + t * windSpeed,
    uv.y * 5.2 - t * 0.012
  );
  vec2 q = vec2(
    fbm(p + vec2(0.0, t * 0.018)),
    fbm(p + vec2(4.2, -t * 0.014))
  );
  float n = fbm(p + q * 0.72);
  float edge = mix(0.68, 0.30, coverage);
  float verticalMask = smoothstep(0.02, 0.24, uv.y) * smoothstep(0.86, 0.44, uv.y);
  return smoothstep(edge, edge + 0.30, n) * verticalMask;
}

float ridgeHeight(float wx, float freq, float seed) {
  float h1 = sin(wx * freq + seed) * 0.5 + 0.5;
  float h2 = sin(wx * freq * 2.37 + seed * 1.9) * 0.5 + 0.5;
  float h3 = valueNoise(vec2(wx * freq * 4.5, seed));
  return h1 * 0.54 + h2 * 0.28 + h3 * 0.18;
}

void main(void) {
  vec4 _src = texture(uTexture, vTextureCoord);
  vec2 fragPx = vTextureCoord * uResolution.xy;
  vec2 uv = clamp(fragPx / max(uResolution.xy, vec2(1.0)), 0.0, 1.0);
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float camX = uResolution.z;
  float t = uResolution.w;

  float mist = uWeather.x;
  float rain = uWeather.y;
  float breeze = uWeather.z;
  float celestialElev = uWeather.w;
  float awakened = clamp(uRidgeColor.a, 0.0, 1.0);
  float dormant = 1.0 - awakened;

  // Dormant Waters carry a subtle cool overcast veil even in bright Jade daylight
  vec3 overcastCool = vec3(0.32, 0.38, 0.44);
  vec3 zenithCol = mix(uZenithColor.rgb, overcastCool, dormant * 0.28);
  vec3 horizonCol = mix(uHorizonColor.rgb, vec3(0.56, 0.62, 0.66), dormant * 0.24);
  vec3 accentCol = uAccentColor.rgb;
  vec3 nearRidgeCol = mix(uRidgeColor.rgb, vec3(0.16, 0.20, 0.25), dormant * 0.25);

  // Weather atmospheric pigment shifts
  zenithCol = mix(zenithCol, vec3(0.62, 0.68, 0.72), mist * 0.42);
  horizonCol = mix(horizonCol, vec3(0.80, 0.84, 0.86), mist * 0.52);
  zenithCol = mix(zenithCol, vec3(0.14, 0.19, 0.26), rain * 0.62);
  horizonCol = mix(horizonCol, vec3(0.28, 0.34, 0.41), rain * 0.54);

  // 1. Continuous 3-stop Rayleigh/Mie atmospheric sky wash (zero banding)
  float gradCurve = pow(uv.y, 1.28);
  vec3 midSky = mix(zenithCol, horizonCol, 0.46) + accentCol * 0.06 * (1.0 - rain);
  vec3 sky = mix(zenithCol, midSky, smoothstep(0.0, 0.58, gradCurve));
  sky = mix(sky, horizonCol, smoothstep(0.38, 0.92, gradCurve));

  // Subtle sun / moon Mie glow & disc
  float celestialX = fract(0.68 - camX * 0.000025);
  vec2 cPos = vec2(celestialX, mix(0.26, 0.68, celestialElev));
  vec2 cDelta = vec2((uv.x - cPos.x) * aspect * 0.32, uv.y - cPos.y);
  float cDist = length(cDelta);
  float weatherClear = (1.0 - rain * 0.82) * (1.0 - mist * 0.55);
  float mieHalo = exp(-cDist * 3.4) * 0.42 * weatherClear * (0.72 + 0.28 * awakened);
  float disc = smoothstep(0.11, 0.045, cDist) * 0.48 * weatherClear;
  sky += accentCol * (mieHalo + disc);

  // Delicate diagonal crepuscular sun-shafts during Dawn/Jade when clear
  float dayGlow = (1.0 - uZenithColor.a) * (1.0 - rain * 0.9) * (1.0 - mist * 0.6);
  float rayAngle = atan(cDelta.y + 0.15, cDelta.x);
  float rays = pow(0.5 + 0.5 * sin(rayAngle * 9.0 + t * 0.14), 3.0);
  rays *= exp(-cDist * 1.9) * smoothstep(0.92, 0.2, uv.y) * dayGlow * (0.06 + 0.09 * awakened);
  sky += accentCol * rays;

  // 2. Domain-warped FBM watercolor clouds with directional rim-lighting
  float coverage = clamp(uHorizonColor.a + dormant * 0.18 + rain * 0.34 - mist * 0.12, 0.0, 0.96);
  float cloud = sampleCloud(uv, camX, t, uAccentColor.a, breeze, coverage);
  vec2 lightDir = normalize(cPos - uv + vec2(0.001));
  float cloudLitSample = sampleCloud(uv + lightDir * vec2(0.018, 0.055), camX, t, uAccentColor.a, breeze, coverage);
  float rim = clamp(cloud - cloudLitSample, 0.0, 1.0) * 1.8;

  vec3 cloudShadow = mix(zenithCol, nearRidgeCol, 0.42);
  vec3 cloudBody = mix(horizonCol * 1.06, vec3(0.95, 0.93, 0.89), 0.32 * (1.0 - rain));
  vec3 cloudCol = mix(cloudShadow, cloudBody, smoothstep(0.08, 0.85, cloud));
  cloudCol += accentCol * rim * (0.55 * weatherClear + 0.12);
  sky = mix(sky, cloudCol, cloud * mix(0.68, 0.86, rain));

  // 3. Twinkling micro-stars in Midnight / late Dusk (naturally occluded by clouds & mist)
  float starVis = uZenithColor.a * (1.0 - cloud * 0.92) * (1.0 - rain * 0.85) * (1.0 - mist * 0.72);
  if (starVis > 0.02 && uv.y < 0.72) {
    vec2 starGrid = vec2((uv.x * aspect * 18.0) + camX * 0.0005, uv.y * 12.0);
    vec2 cell = floor(starGrid);
    vec2 local = fract(starGrid) - 0.5;
    float rnd = hash21(cell);
    if (rnd > 0.76) {
      vec2 jitter = (vec2(hash21(cell + 13.7), hash21(cell + 29.3)) - 0.5) * 0.65;
      float d = length(local - jitter);
      float twinkle = 0.5 + 0.5 * sin(t * (1.6 + rnd * 2.8) + rnd * 40.0);
      float star = smoothstep(0.14, 0.02, d) * twinkle * starVis;
      vec3 starTint = mix(vec3(0.84, 0.92, 1.0), vec3(1.0, 0.94, 0.84), fract(rnd * 17.0));
      sky += starTint * star * 0.85 * smoothstep(0.72, 0.12, uv.y);
    }
  }

  // 4. Two-depth mist-washed far/mid ridges (near bank is hand-inked in 4b)
  // Far mountain range (70% melted into horizon mist)
  float farX = fragPx.x + camX * 0.05;
  float farY = 0.62 - ridgeHeight(farX, 0.0024, 1.1) * 0.18;
  float farMask = smoothstep(farY - 0.015, farY + 0.012, uv.y);
  vec3 farCol = mix(nearRidgeCol, horizonCol, 0.70 + mist * 0.16);
  sky = mix(sky, farCol, farMask * 0.88);

  // Mid wooded hills with soft pine/bamboo treeline micro-undulation (42% melted into horizon)
  float midX = fragPx.x + camX * 0.11;
  float midTree = (valueNoise(vec2(midX * 0.09, 2.3)) - 0.5) * 0.028;
  float midY = 0.72 - ridgeHeight(midX, 0.0042, 4.7) * 0.14 + midTree;
  float midMask = smoothstep(midY - 0.012, midY + 0.010, uv.y);
  vec3 midCol = mix(nearRidgeCol, horizonCol, 0.42 + mist * 0.22);
  sky = mix(sky, midCol, midMask * 0.94);

  // Soft valley mist hugging the far shore (sits underneath the near bank silhouette)
  float valleyMist = exp(-pow((uv.y - 0.80) * 9.0, 2.0)) * (0.18 + mist * 0.36 + dormant * 0.10);
  sky = mix(sky, mix(horizonCol, vec3(0.92, 0.94, 0.96), 0.35), clamp(valleyMist, 0.0, 0.60));

  // 4b. Hand-inked near bank with the curved shoreline crest (the playfield horizon edge)
  float bankWx = fragPx.x + camX * 0.14;
  float shorePxY = 60.0
    + sin(bankWx * 0.0055) * 5.2
    + sin(bankWx * 0.014 + 1.4) * 2.2
    + cos(bankWx * 0.0026) * 2.8;
  float bankRidge = 11.5
    + sin(bankWx * 0.0085 + 0.7) * 4.4
    + cos(bankWx * 0.021 + 2.1) * 2.4
    + sin(bankWx * 0.0034) * 2.6;
  float shoreN = shorePxY / 70.0;
  float bankTopN = (shorePxY - max(6.0, bankRidge)) / 70.0;
  float bankMask = smoothstep(bankTopN - 0.004, bankTopN + 0.004, uv.y);
  vec3 bankCol = mix(nearRidgeCol, horizonCol, 0.06 + mist * 0.20);
  sky = mix(sky, bankCol, bankMask);

  // Crisp cream hand-inked rim riding the curved crest
  float pxUv = 1.0 / max(uResolution.y, 1.0);
  float rimEdge = 1.0 - smoothstep(0.55, 1.35, abs(uv.y - shoreN) / pxUv);
  sky = mix(sky, mix(vec3(0.94, 0.92, 0.86), accentCol, 0.20), rimEdge * 0.82);

  // Subtle hand-made washi paper grain (kills any 8-bit color banding)
  float paperGrain = (hash21(fragPx * 0.75 + fract(t * 0.01)) - 0.5) * 0.022;
  sky = clamp(sky + paperGrain, 0.0, 1.0);

  // 5. Curved shoreline alpha edge: opaque sky + bank down to the crest, pond below
  float alpha = 1.0 - smoothstep(shoreN + 0.40 * pxUv, shoreN + 1.30 * pxUv, uv.y);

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
  uAccentColor: vec4<f32>,
  uRidgeColor: vec4<f32>,
  uWeather: vec4<f32>,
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

fn fbm(pIn: vec2<f32>) -> f32 {
  var p = pIn;
  var v = 0.0;
  var amp = 0.52;
  let rot = mat2x2<f32>(0.80, -0.60, 0.60, 0.80);
  for (var i = 0; i < 4; i = i + 1) {
    v += amp * valueNoise(p);
    p = rot * p * 2.03 + vec2<f32>(17.1, 31.7);
    amp *= 0.48;
  }
  return v;
}

fn sampleCloud(uv: vec2<f32>, camX: f32, t: f32, windSpeed: f32, breeze: f32, coverage: f32) -> f32 {
  let stretchX = mix(1.0, 0.52, breeze);
  let p = vec2<f32>(
    uv.x * 3.8 * stretchX + camX * 0.00018 + t * windSpeed,
    uv.y * 5.2 - t * 0.012
  );
  let q = vec2<f32>(
    fbm(p + vec2<f32>(0.0, t * 0.018)),
    fbm(p + vec2<f32>(4.2, -t * 0.014))
  );
  let n = fbm(p + q * 0.72);
  let edge = mix(0.68, 0.30, coverage);
  let verticalMask = smoothstep(0.02, 0.24, uv.y) * smoothstep(0.86, 0.44, uv.y);
  return smoothstep(edge, edge + 0.30, n) * verticalMask;
}

fn ridgeHeight(wx: f32, freq: f32, seed: f32) -> f32 {
  let h1 = sin(wx * freq + seed) * 0.5 + 0.5;
  let h2 = sin(wx * freq * 2.37 + seed * 1.9) * 0.5 + 0.5;
  let h3 = valueNoise(vec2<f32>(wx * freq * 4.5, seed));
  return h1 * 0.54 + h2 * 0.28 + h3 * 0.18;
}

@fragment
fn mainFragment(@location(0) uvIn: vec2<f32>) -> @location(0) vec4<f32> {
  let _src = textureSample(uTexture, uSampler, uvIn);
  let res = skyUniforms.uResolution;
  let fragPx = uvIn * res.xy;
  let uv = clamp(fragPx / max(res.xy, vec2<f32>(1.0, 1.0)), vec2<f32>(0.0), vec2<f32>(1.0));
  let aspect = res.x / max(res.y, 1.0);
  let camX = res.z;
  let t = res.w;

  let mist = skyUniforms.uWeather.x;
  let rain = skyUniforms.uWeather.y;
  let breeze = skyUniforms.uWeather.z;
  let celestialElev = skyUniforms.uWeather.w;
  let awakened = clamp(skyUniforms.uRidgeColor.a, 0.0, 1.0);
  let dormant = 1.0 - awakened;

  let overcastCool = vec3<f32>(0.32, 0.38, 0.44);
  var zenithCol = mix(skyUniforms.uZenithColor.rgb, overcastCool, dormant * 0.28);
  var horizonCol = mix(skyUniforms.uHorizonColor.rgb, vec3<f32>(0.56, 0.62, 0.66), dormant * 0.24);
  let accentCol = skyUniforms.uAccentColor.rgb;
  let nearRidgeCol = mix(skyUniforms.uRidgeColor.rgb, vec3<f32>(0.16, 0.20, 0.25), dormant * 0.25);

  zenithCol = mix(zenithCol, vec3<f32>(0.62, 0.68, 0.72), mist * 0.42);
  horizonCol = mix(horizonCol, vec3<f32>(0.80, 0.84, 0.86), mist * 0.52);
  zenithCol = mix(zenithCol, vec3<f32>(0.14, 0.19, 0.26), rain * 0.62);
  horizonCol = mix(horizonCol, vec3<f32>(0.28, 0.34, 0.41), rain * 0.54);

  let gradCurve = pow(uv.y, 1.28);
  let midSky = mix(zenithCol, horizonCol, 0.46) + accentCol * 0.06 * (1.0 - rain);
  var sky = mix(zenithCol, midSky, smoothstep(0.0, 0.58, gradCurve));
  sky = mix(sky, horizonCol, smoothstep(0.38, 0.92, gradCurve));

  let celestialX = fract(0.68 - camX * 0.000025);
  let cPos = vec2<f32>(celestialX, mix(0.26, 0.68, celestialElev));
  let cDelta = vec2<f32>((uv.x - cPos.x) * aspect * 0.32, uv.y - cPos.y);
  let cDist = length(cDelta);
  let weatherClear = (1.0 - rain * 0.82) * (1.0 - mist * 0.55);
  let mieHalo = exp(-cDist * 3.4) * 0.42 * weatherClear * (0.72 + 0.28 * awakened);
  let disc = smoothstep(0.11, 0.045, cDist) * 0.48 * weatherClear;
  sky += accentCol * (mieHalo + disc);

  let dayGlow = (1.0 - skyUniforms.uZenithColor.a) * (1.0 - rain * 0.9) * (1.0 - mist * 0.6);
  let rayAngle = atan2(cDelta.y + 0.15, cDelta.x);
  var rays = pow(0.5 + 0.5 * sin(rayAngle * 9.0 + t * 0.14), 3.0);
  rays *= exp(-cDist * 1.9) * smoothstep(0.92, 0.2, uv.y) * dayGlow * (0.06 + 0.09 * awakened);
  sky += accentCol * rays;

  let coverage = clamp(skyUniforms.uHorizonColor.a + dormant * 0.18 + rain * 0.34 - mist * 0.12, 0.0, 0.96);
  let cloud = sampleCloud(uv, camX, t, skyUniforms.uAccentColor.a, breeze, coverage);
  let lightDir = normalize(cPos - uv + vec2<f32>(0.001, 0.001));
  let cloudLitSample = sampleCloud(uv + lightDir * vec2<f32>(0.018, 0.055), camX, t, skyUniforms.uAccentColor.a, breeze, coverage);
  let rim = clamp(cloud - cloudLitSample, 0.0, 1.0) * 1.8;

  let cloudShadow = mix(zenithCol, nearRidgeCol, 0.42);
  let cloudBody = mix(horizonCol * 1.06, vec3<f32>(0.95, 0.93, 0.89), 0.32 * (1.0 - rain));
  var cloudCol = mix(cloudShadow, cloudBody, smoothstep(0.08, 0.85, cloud));
  cloudCol += accentCol * rim * (0.55 * weatherClear + 0.12);
  sky = mix(sky, cloudCol, cloud * mix(0.68, 0.86, rain));

  let starVis = skyUniforms.uZenithColor.a * (1.0 - cloud * 0.92) * (1.0 - rain * 0.85) * (1.0 - mist * 0.72);
  if (starVis > 0.02 && uv.y < 0.72) {
    let starGrid = vec2<f32>((uv.x * aspect * 18.0) + camX * 0.0005, uv.y * 12.0);
    let cell = floor(starGrid);
    let local = fract(starGrid) - 0.5;
    let rnd = hash21(cell);
    if (rnd > 0.76) {
      let jitter = (vec2<f32>(hash21(cell + 13.7), hash21(cell + 29.3)) - 0.5) * 0.65;
      let d = length(local - jitter);
      let twinkle = 0.5 + 0.5 * sin(t * (1.6 + rnd * 2.8) + rnd * 40.0);
      let star = smoothstep(0.14, 0.02, d) * twinkle * starVis;
      let starTint = mix(vec3<f32>(0.84, 0.92, 1.0), vec3<f32>(1.0, 0.94, 0.84), fract(rnd * 17.0));
      sky += starTint * star * 0.85 * smoothstep(0.72, 0.12, uv.y);
    }
  }

  let farX = fragPx.x + camX * 0.05;
  let farY = 0.62 - ridgeHeight(farX, 0.0024, 1.1) * 0.18;
  let farMask = smoothstep(farY - 0.015, farY + 0.012, uv.y);
  let farCol = mix(nearRidgeCol, horizonCol, 0.70 + mist * 0.16);
  sky = mix(sky, farCol, farMask * 0.88);

  let midX = fragPx.x + camX * 0.11;
  let midTree = (valueNoise(vec2<f32>(midX * 0.09, 2.3)) - 0.5) * 0.028;
  let midY = 0.72 - ridgeHeight(midX, 0.0042, 4.7) * 0.14 + midTree;
  let midMask = smoothstep(midY - 0.012, midY + 0.010, uv.y);
  let midCol = mix(nearRidgeCol, horizonCol, 0.42 + mist * 0.22);
  sky = mix(sky, midCol, midMask * 0.94);

  let valleyMist = exp(-pow((uv.y - 0.80) * 9.0, 2.0)) * (0.18 + mist * 0.36 + dormant * 0.10);
  sky = mix(sky, mix(horizonCol, vec3<f32>(0.92, 0.94, 0.96), 0.35), clamp(valleyMist, 0.0, 0.60));

  // 4b. Hand-inked near bank with the curved shoreline crest (the playfield horizon edge)
  let bankWx = fragPx.x + camX * 0.14;
  let shorePxY = 60.0
    + sin(bankWx * 0.0055) * 5.2
    + sin(bankWx * 0.014 + 1.4) * 2.2
    + cos(bankWx * 0.0026) * 2.8;
  let bankRidge = 11.5
    + sin(bankWx * 0.0085 + 0.7) * 4.4
    + cos(bankWx * 0.021 + 2.1) * 2.4
    + sin(bankWx * 0.0034) * 2.6;
  let shoreN = shorePxY / 70.0;
  let bankTopN = (shorePxY - max(6.0, bankRidge)) / 70.0;
  let bankMask = smoothstep(bankTopN - 0.004, bankTopN + 0.004, uv.y);
  let bankCol = mix(nearRidgeCol, horizonCol, 0.06 + mist * 0.20);
  sky = mix(sky, bankCol, bankMask);

  // Crisp cream hand-inked rim riding the curved crest
  let pxUv = 1.0 / max(res.y, 1.0);
  let rimEdge = 1.0 - smoothstep(0.55, 1.35, abs(uv.y - shoreN) / pxUv);
  sky = mix(sky, mix(vec3<f32>(0.94, 0.92, 0.86), accentCol, 0.20), rimEdge * 0.82);

  let paperGrain = (hash21(fragPx * 0.75 + fract(t * 0.01)) - 0.5) * 0.022;
  sky = clamp(sky + paperGrain, vec3<f32>(0.0), vec3<f32>(1.0));

  // 5. Curved shoreline alpha edge: opaque sky + bank down to the crest, pond below
  let alpha = 1.0 - smoothstep(shoreN + 0.40 * pxUv, shoreN + 1.30 * pxUv, uv.y);

  return vec4<f32>(sky * alpha, alpha) + _src * 0.0;
}
`;

interface SkyMoodPreset {
  zenith: RGB;
  horizon: RGB;
  accent: RGB;
  ridge: RGB;
  starIntensity: number;
  baseCloudCoverage: number;
  celestialElev: number;
}

const SKY_PRESETS: Record<TimeOfDay, SkyMoodPreset> = {
  dawn: {
    zenith: [74, 90, 120],
    horizon: [233, 180, 152],
    accent: [251, 224, 190],
    ridge: [61, 70, 89],
    starIntensity: 0.12,
    baseCloudCoverage: 0.36,
    celestialElev: 0.62,
  },
  jade: {
    zenith: [91, 152, 184],
    horizon: [203, 227, 216],
    accent: [255, 245, 214],
    ridge: [45, 76, 73],
    starIntensity: 0.0,
    baseCloudCoverage: 0.42,
    celestialElev: 0.24,
  },
  dusk: {
    zenith: [43, 46, 74],
    horizon: [217, 130, 84],
    accent: [248, 198, 126],
    ridge: [38, 40, 61],
    starIntensity: 0.22,
    baseCloudCoverage: 0.34,
    celestialElev: 0.68,
  },
  midnight: {
    zenith: [15, 26, 46],
    horizon: [41, 69, 94],
    accent: [220, 234, 245],
    ridge: [22, 36, 56],
    starIntensity: 0.95,
    baseCloudCoverage: 0.24,
    celestialElev: 0.32,
  },
};

/**
 * Dual WebGPU (WGSL) + WebGL2 (GLSL) painterly sky, cloud, and atmospheric ridge shader.
 * Replaces stepped Graphics rectangles, oval clouds, and solid black horizon cutouts.
 */
export class SkyCanopyFilter extends Filter {
  private mistBlend = 0;
  private rainBlend = 0;
  private breezeBlend = 0;
  private awakenedBlend = 1;
  private zenith: RGB = [...SKY_PRESETS.dusk.zenith];
  private horizon: RGB = [...SKY_PRESETS.dusk.horizon];
  private accent: RGB = [...SKY_PRESETS.dusk.accent];
  private ridge: RGB = [...SKY_PRESETS.dusk.ridge];
  private starIntensity = SKY_PRESETS.dusk.starIntensity;
  private cloudCoverage = SKY_PRESETS.dusk.baseCloudCoverage;
  private celestialElev = SKY_PRESETS.dusk.celestialElev;
  private initialized = false;

  constructor() {
    const gpuProgram = GpuProgram.from({
      vertex: { source: WGSL_SRC, entryPoint: 'mainVertex' },
      fragment: { source: WGSL_SRC, entryPoint: 'mainFragment' },
    });
    const glProgram = GlProgram.from({
      vertex: GL_VERT,
      fragment: GL_FRAG,
      name: 'stillwater-sky-canopy-filter',
    });

    super({
      gpuProgram,
      glProgram,
      resources: {
        skyUniforms: new UniformGroup({
          uResolution: { value: new Float32Array([1280, 112, 0, 0]), type: 'vec4<f32>' },
          uZenithColor: { value: new Float32Array([0.17, 0.18, 0.29, 0.22]), type: 'vec4<f32>' },
          uHorizonColor: { value: new Float32Array([0.85, 0.51, 0.33, 0.34]), type: 'vec4<f32>' },
          uAccentColor: { value: new Float32Array([0.97, 0.78, 0.49, 0.025]), type: 'vec4<f32>' },
          uRidgeColor: { value: new Float32Array([0.15, 0.16, 0.24, 1.0]), type: 'vec4<f32>' },
          uWeather: { value: new Float32Array([0, 0, 0, 0.68]), type: 'vec4<f32>' },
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
      this.accent = [...preset.accent];
      this.ridge = [...preset.ridge];
      this.starIntensity = preset.starIntensity;
      this.cloudCoverage = preset.baseCloudCoverage;
      this.celestialElev = preset.celestialElev;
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
      lerp3(this.accent, preset.accent);
      lerp3(this.ridge, preset.ridge);
      this.starIntensity += (preset.starIntensity - this.starIntensity) * k;
      this.cloudCoverage += (preset.baseCloudCoverage - this.cloudCoverage) * k;
      this.celestialElev += (preset.celestialElev - this.celestialElev) * k;
      this.mistBlend += (targetMist - this.mistBlend) * k;
      this.rainBlend += (targetRain - this.rainBlend) * k;
      this.breezeBlend += (targetBreeze - this.breezeBlend) * k;
      this.awakenedBlend += (targetAwakened - this.awakenedBlend) * Math.min(1, dt * 0.9);
    }

    const windSpeed = 0.018 + this.breezeBlend * 0.055 + this.rainBlend * 0.032;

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
    hc[3] = this.cloudCoverage;

    const ac = u.uAccentColor as Float32Array;
    ac[0] = this.accent[0] / 255;
    ac[1] = this.accent[1] / 255;
    ac[2] = this.accent[2] / 255;
    ac[3] = windSpeed;

    const rc = u.uRidgeColor as Float32Array;
    rc[0] = this.ridge[0] / 255;
    rc[1] = this.ridge[1] / 255;
    rc[2] = this.ridge[2] / 255;
    rc[3] = this.awakenedBlend;

    const w = u.uWeather as Float32Array;
    w[0] = this.mistBlend;
    w[1] = this.rainBlend;
    w[2] = this.breezeBlend;
    w[3] = this.celestialElev;
  }
}