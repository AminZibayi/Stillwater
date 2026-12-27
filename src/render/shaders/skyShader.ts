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
uniform highp vec4 uOutputFrame; // filtered sky-canopy bounds (w, h)
uniform highp vec4 uResolution;  // x = viewW, y = skyHeightPx, z = camX, w = timeSec
uniform vec4 uZenithColor;  // rgb = zenith (0..1), a = starIntensity (0..1)
uniform vec4 uMidColor;     // rgb = mid-sky (0..1), a = cloudCover (0..1)
uniform vec4 uHorizonColor; // rgb = horizon (0..1), a = cloudSoftness (0..1)
uniform vec4 uSunParams;    // x = sunNx, y = sunRelY, z = sunRadiusPx, w = sunVisibility (0..1)
uniform vec4 uSunColor;     // rgb = sun disc/glow (0..1), a = horizonGlowStrength (0..1)
uniform vec4 uMoonParams;   // x = moonNx, y = moonRelY, z = moonRadiusPx, w = moonVisibility (0..1)
uniform vec4 uMoonColor;    // rgb = moon disc/glow (0..1), a = phaseAngleRad
uniform vec4 uWeather;      // x = mist, y = rain, z = breeze, w = awakened (0..1)
uniform vec4 uCrestA;       // x = baseY, y = parallax, z = freq1, w = amp1
uniform vec4 uCrestB;       // x = freq2, y = phase2, z = amp2, w = freq3
uniform vec4 uCrestC;       // x = amp3, y = windSpeed, z = cloudDrift, w = 0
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

vec2 rotOctave(vec2 p) {
  return vec2(0.8 * p.x + 0.6 * p.y, -0.6 * p.x + 0.8 * p.y);
}

float fbm4(vec2 p) {
  float sum = 0.0;
  sum += valueNoise(p) * 0.50;
  p = rotOctave(p) * 2.04 + vec2(11.3, 4.7);
  sum += valueNoise(p) * 0.25;
  p = rotOctave(p) * 2.02 + vec2(5.9, 13.1);
  sum += valueNoise(p) * 0.15;
  p = rotOctave(p) * 2.03 + vec2(19.7, 2.3);
  sum += valueNoise(p) * 0.10;
  return sum;
}

float sampleCloudDeck(vec2 fragPx, float relY, float camX, float drift, float breeze) {
  float stretchX = mix(0.0075, 0.0045, breeze);
  vec2 p = vec2(fragPx.x * stretchX + camX * 0.0009 + drift, relY * 1.85);
  vec2 warp = vec2(
    valueNoise(p * 0.72 + vec2(3.1, 1.7)) - 0.5,
    valueNoise(p * 0.72 + vec2(8.4, 5.2)) - 0.5
  ) * 0.48;
  float bank = fbm4(p + warp);
  // High feathery cirrus streaks layered in the upper rim
  vec2 cirrusP = vec2(fragPx.x * stretchX * 0.58 + camX * 0.0005 + drift * 1.35, relY * 3.2);
  float cirrus = valueNoise(cirrusP) * 0.65 + valueNoise(cirrusP * 2.15 + vec2(6.2, 2.9)) * 0.35;
  float cirrusWeight = (1.0 - smoothstep(0.10, 0.62, relY)) * 0.34;
  return clamp(bank * 0.82 + cirrus * cirrusWeight, 0.0, 1.0);
}

void main(void) {
  vec4 _src = texture(uTexture, vTextureCoord);
  vec2 bandUv = clamp(
    (vTextureCoord * uInputSize.xy) / max(uOutputFrame.zw, vec2(1.0)),
    0.0,
    1.0
  );
  vec2 fragPx = bandUv * uResolution.xy;
  float viewW = max(uResolution.x, 1.0);
  float camX = uResolution.z;
  float t = uResolution.w;
  float baseY = max(uCrestA.x, 1.0);

  // 1. Shared curved crest (identical to src/render/shaders/horizonCurve.ts & horizonView.ts)
  float bankWx = fragPx.x + camX * uCrestA.y;
  float shorePxY = uCrestA.x
    + sin(bankWx * uCrestA.z) * uCrestA.w
    + sin(bankWx * uCrestB.x + uCrestB.y) * uCrestB.z
    + cos(bankWx * uCrestB.w) * uCrestC.x;

  float alpha = 1.0 - smoothstep(shorePxY - 0.65, shorePxY + 0.65, fragPx.y);
  if (alpha <= 0.001) {
    finalColor = vec4(0.0) + _src * 0.0;
    return;
  }

  float relY = clamp(fragPx.y / max(shorePxY, 1.0), 0.0, 1.0);

  float mist = clamp(uWeather.x, 0.0, 1.0);
  float rain = clamp(uWeather.y, 0.0, 1.0);
  float breeze = clamp(uWeather.z, 0.0, 1.0);
  float awakened = clamp(uWeather.w, 0.0, 1.0);
  float dormant = 1.0 - awakened;

  // 2. Three-stop atmospheric watercolor sky wash
  vec3 zenithCol = mix(uZenithColor.rgb, vec3(0.24, 0.30, 0.36), dormant * 0.22);
  vec3 midCol = mix(uMidColor.rgb, vec3(0.36, 0.42, 0.48), dormant * 0.20);
  vec3 horizonCol = mix(uHorizonColor.rgb, vec3(0.48, 0.54, 0.58), dormant * 0.20);

  zenithCol = mix(zenithCol, vec3(0.56, 0.62, 0.66), mist * 0.44);
  midCol = mix(midCol, vec3(0.64, 0.69, 0.72), mist * 0.46);
  horizonCol = mix(horizonCol, vec3(0.73, 0.77, 0.79), mist * 0.50);

  zenithCol = mix(zenithCol, vec3(0.11, 0.15, 0.21), rain * 0.66);
  midCol = mix(midCol, vec3(0.17, 0.22, 0.29), rain * 0.62);
  horizonCol = mix(horizonCol, vec3(0.24, 0.30, 0.36), rain * 0.56);

  vec3 sky = mix(zenithCol, midCol, smoothstep(0.0, 0.58, relY));
  sky = mix(sky, horizonCol, pow(smoothstep(0.34, 1.0, relY), 1.15));

  // 3. Celestial positions (pixel-space, gentle bounded parallax so they never collide with HUD)
  float sunParallax = sin(camX * 0.00018) * 0.045;
  vec2 sunPx = vec2(clamp(uSunParams.x + sunParallax, 0.16, 0.84) * viewW, uSunParams.y * baseY);
  float sunR = max(uSunParams.z, 1.0);
  float sunVis = clamp(uSunParams.w, 0.0, 1.0);

  float moonParallax = sin(camX * 0.00014 + 1.1) * 0.045;
  vec2 moonPx = vec2(clamp(uMoonParams.x + moonParallax, 0.16, 0.84) * viewW, uMoonParams.y * baseY);
  float moonR = max(uMoonParams.z, 1.0);
  float moonVis = clamp(uMoonParams.w, 0.0, 1.0);

  float dSun = length(fragPx - sunPx);
  float dMoon = length(fragPx - moonPx);

  // Directional atmospheric horizon scattering beneath sun & moon
  if (sunVis > 0.005) {
    float sunHoriz = exp(-abs(fragPx.x - sunPx.x) / (viewW * 0.26));
    float sunScatter = sunHoriz * smoothstep(0.18, 1.0, relY) * sunVis * uSunColor.a * (1.0 - rain * 0.78);
    sky = mix(sky, uSunColor.rgb, clamp(sunScatter * 0.44, 0.0, 0.55));
  }
  if (moonVis > 0.005) {
    float moonHoriz = exp(-abs(fragPx.x - moonPx.x) / (viewW * 0.22));
    float moonScatter = moonHoriz * smoothstep(0.22, 1.0, relY) * moonVis * (1.0 - rain * 0.82);
    sky += uMoonColor.rgb * moonScatter * 0.14;
  }

  // 4. Two-tier twinkling starfield (drawn before clouds so clouds naturally occlude stars)
  float starVis = uZenithColor.a * (1.0 - rain * 0.96) * (1.0 - mist * 0.80);
  if (starVis > 0.005 && relY < 0.86) {
    float horizonFade = 1.0 - smoothstep(0.14, 0.86, relY);
    float moonDim = mix(1.0, smoothstep(moonR * 1.2, moonR * 4.4, dMoon), moonVis * 0.75);

    // Tier A: primary bright stars with subtle 4-point sparkle
    vec2 heroGrid = vec2(fragPx.x * 0.042 + camX * 0.0045, fragPx.y * 0.095);
    vec2 hCell = floor(heroGrid);
    vec2 hLocal = fract(heroGrid) - 0.5;
    float hRnd = hash21(hCell);
    if (hRnd > 0.77) {
      vec2 hJit = (vec2(hash21(hCell + 13.7), hash21(hCell + 29.3)) - 0.5) * 0.58;
      vec2 hDelta = hLocal - hJit;
      float hd = length(hDelta);
      float hTwinkle = 0.58 + 0.42 * sin(t * (1.2 + hRnd * 2.1) + hRnd * 41.0);
      float core = 1.0 - smoothstep(0.015, 0.13, hd);
      float crossArm = exp(-abs(hDelta.x) * 34.0) * (1.0 - smoothstep(0.0, 0.22, abs(hDelta.y)))
        + exp(-abs(hDelta.y) * 34.0) * (1.0 - smoothstep(0.0, 0.22, abs(hDelta.x)));
      float star = (core + crossArm * 0.32 * hRnd) * hTwinkle * starVis * horizonFade * moonDim;
      vec3 starTint = mix(vec3(0.82, 0.90, 1.0), vec3(1.0, 0.93, 0.82), fract(hRnd * 19.0));
      sky += starTint * star * 0.88;
    }

    // Tier B: fine background star dust
    vec2 dustGrid = vec2(fragPx.x * 0.072 + camX * 0.0032, fragPx.y * 0.14);
    vec2 dCell = floor(dustGrid);
    vec2 dLocal = fract(dustGrid) - 0.5;
    float dRnd = hash21(dCell + 71.1);
    if (dRnd > 0.82) {
      vec2 dJit = (vec2(hash21(dCell + 43.1), hash21(dCell + 17.9)) - 0.5) * 0.62;
      float dd = length(dLocal - dJit);
      float dTwinkle = 0.65 + 0.35 * sin(t * (0.9 + dRnd * 1.8) + dRnd * 53.0);
      float dust = (1.0 - smoothstep(0.015, 0.11, dd)) * dTwinkle * starVis * horizonFade * moonDim;
      sky += vec3(0.88, 0.93, 1.0) * dust * 0.44;
    }
  }

  // 5. Illustrated Sun (disc + soft corona + delicate crepuscular shafts)
  float sunDiscVis = sunVis * (1.0 - rain * 0.94) * (1.0 - smoothstep(0.05, 0.75, mist));
  float sunHaloVis = sunVis * (1.0 - rain * 0.82);
  if (sunHaloVis > 0.005) {
    float sunEdge = mix(1.2, sunR * 0.52, mist);
    float sunDisc = 1.0 - smoothstep(sunR - sunEdge, sunR + sunEdge, dSun);
    float innerCorona = exp(-dSun / (sunR * mix(2.2, 3.4, mist)));
    float outerAureole = exp(-dSun / (sunR * mix(6.8, 9.2, mist)));

    // Delicate downward crepuscular sun-shafts when not obscured by rain/thick mist
    float shaftVis = sunDiscVis * (1.0 - mist * 0.72);
    float sunAng = atan(fragPx.y - sunPx.y, fragPx.x - sunPx.x);
    float rayPattern = 0.5 + 0.5 * sin(sunAng * 7.0 + t * 0.14) * cos(sunAng * 4.0 - t * 0.09);
    float rayDown = smoothstep(-0.15, 0.55, (fragPx.y - sunPx.y) / max(dSun, 1.0));
    float shafts = pow(max(rayPattern, 0.0), 2.2) * rayDown
      * smoothstep(sunR * 0.6, sunR * 2.0, dSun)
      * exp(-dSun / (sunR * 8.5))
      * shaftVis;

    vec3 sunCoreCol = mix(uSunColor.rgb, vec3(1.0, 0.98, 0.92), 0.52);
    sky += uSunColor.rgb * (outerAureole * 0.32 + innerCorona * 0.56) * sunHaloVis;
    sky += uSunColor.rgb * shafts * 0.22;
    sky = mix(sky, sunCoreCol, sunDisc * sunDiscVis * 0.94);
  }

  // 6. Illustrated Moon (3D sphere phase terminator + watercolor maria + lunar halo)
  float moonDiscVis = moonVis * (1.0 - rain * 0.95) * (1.0 - smoothstep(0.05, 0.75, mist));
  float moonHaloVis = moonVis * (1.0 - rain * 0.85);
  if (moonHaloVis > 0.005) {
    float moonEdge = mix(1.15, moonR * 0.45, mist);
    float moonCircle = 1.0 - smoothstep(moonR - moonEdge, moonR + moonEdge, dMoon);
    float moonHalo = exp(-dMoon / (moonR * mix(2.8, 4.4, mist))) * 0.42
      + exp(-dMoon / (moonR * 8.0)) * 0.16;
    // Soft moon-ring halo accentuated under mist
    float ringD = (dMoon - moonR * 2.9) / max(moonR * 0.85, 1.0);
    float mistRing = exp(-(ringD * ringD)) * mist * 0.18;
    sky += uMoonColor.rgb * (moonHalo + mistRing) * moonHaloVis;

    if (moonCircle > 0.005 && moonDiscVis > 0.01) {
      vec2 mLocal = (fragPx - moonPx) / moonR;
      float r2 = dot(mLocal, mLocal);
      float mz = sqrt(max(0.0, 1.0 - r2));
      float pAng = uMoonColor.a;
      vec3 mLightDir = normalize(vec3(cos(pAng), 0.18, sin(pAng)));
      float ndotl = dot(vec3(mLocal.x, -mLocal.y, mz), mLightDir);
      float litPhase = smoothstep(-0.08, 0.22, ndotl);

      float maria = valueNoise(mLocal * 3.1 + vec2(4.1, 2.7)) * 0.65
        + valueNoise(mLocal * 6.5 + vec2(1.3, 8.9)) * 0.35;
      vec3 litSurface = mix(uMoonColor.rgb * 0.82, vec3(0.99, 0.98, 0.94), smoothstep(0.26, 0.78, maria));
      vec3 earthshine = mix(sky, uMoonColor.rgb * 0.26, 0.30);
      vec3 moonFace = mix(earthshine, litSurface, litPhase);
      float faceAlpha = moonCircle * moonDiscVis * mix(0.28, 0.96, litPhase);
      sky = mix(sky, moonFace, faceAlpha);
    }
  }

  // 7. Two-layer painterly clouds with directional celestial lighting & silver-lining rims
  float cloudCover = clamp(uMidColor.a, 0.0, 1.0);
  if (cloudCover > 0.005) {
    float cloudSoftness = clamp(uHorizonColor.a, 0.05, 1.0);
    float cloudDrift = uCrestC.z;
    float rawCloud = sampleCloudDeck(fragPx, relY, camX, cloudDrift, breeze);

    float threshLow = mix(0.66, 0.22, cloudCover);
    float threshHigh = min(0.99, threshLow + mix(0.24, 0.42, cloudSoftness));
    float verticalEnv = smoothstep(0.02, 0.24, relY) * (1.0 - smoothstep(0.72, 0.99, relY));
    float cloudDensity = smoothstep(threshLow, threshHigh, rawCloud) * verticalEnv;

    if (cloudDensity > 0.005) {
      // Pick dominant celestial light for directional top/rim lighting & underside shading
      bool useSun = sunVis >= moonVis;
      vec2 lightPx = useSun ? sunPx : moonPx;
      float lightVis = useSun ? sunHaloVis : moonHaloVis;
      float lightR = useSun ? sunR : moonR;
      vec3 lightCol = useSun ? uSunColor.rgb : uMoonColor.rgb;
      float dLight = useSun ? dSun : dMoon;

      vec2 toLight = normalize(lightPx - fragPx + vec2(0.001, -0.001));
      vec2 shadowPx = fragPx + toLight * 9.0;
      float shadowRelY = clamp(shadowPx.y / max(shorePxY, 1.0), 0.0, 1.0);
      float shadowSample = sampleCloudDeck(shadowPx, shadowRelY, camX, cloudDrift, breeze);
      float directionalLit = clamp(0.54 + (rawCloud - shadowSample) * 2.1, 0.0, 1.0);

      vec3 cloudShadowCol = mix(zenithCol * 0.88, vec3(0.14, 0.19, 0.25), rain * 0.72);
      cloudShadowCol = mix(cloudShadowCol, vec3(0.56, 0.62, 0.66), mist * 0.50);

      vec3 cloudLitCol = mix(horizonCol * 1.12, vec3(0.94, 0.93, 0.90), 0.32 * (1.0 - rain * 0.75));
      cloudLitCol = mix(cloudLitCol, lightCol, clamp(lightVis * 0.48, 0.0, 0.55));
      cloudLitCol = mix(cloudLitCol, vec3(0.76, 0.80, 0.83), mist * 0.46);
      cloudLitCol = mix(cloudLitCol, vec3(0.32, 0.37, 0.44), rain * 0.62);

      vec3 cloudCol = mix(cloudShadowCol, cloudLitCol, directionalLit);

      // Forward-scattering silver/gold lining when clouds drift across sun or moon
      float forwardScatter = exp(-dLight / (lightR * 4.6)) * lightVis * (1.0 - rain * 0.65);
      float rimMask = smoothstep(0.12, 0.58, cloudDensity) * (1.0 - smoothstep(0.62, 0.96, cloudDensity));
      cloudCol += lightCol * forwardScatter * (0.28 + rimMask * 0.55);

      float maxOpacity = mix(0.62, 0.94, max(rain, mist * 0.78));
      float cloudFade = smoothstep(0.005, 0.08, cloudCover);
      float cloudAlpha = clamp(cloudDensity * maxOpacity * cloudFade, 0.0, 0.95);
      sky = mix(sky, cloudCol, cloudAlpha);

      // Soft veiled celestial bleed through thin passing clouds
      sky += lightCol * forwardScatter * (1.0 - cloudAlpha * 0.65) * 0.14;
    }
  }

  // 8. Soft horizon atmospheric perspective mist & crest luminance guard
  float horizonMist = smoothstep(0.74, 1.0, relY) * mix(0.12, 0.36, mist);
  sky = mix(sky, mix(horizonCol, vec3(0.76, 0.80, 0.82), mist * 0.55), horizonMist);

  float luma = dot(sky, vec3(0.299, 0.587, 0.114));
  float brightExcess = smoothstep(0.58, 0.88, luma);
  sky *= 1.0 - brightExcess * smoothstep(0.76, 1.0, relY) * 0.16;

  // 9. Subtle washi paper grain (eliminates 8-bit banding)
  float paperGrain = (hash21(fragPx * 0.75 + fract(t * 0.01)) - 0.5) * 0.015;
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
  uMidColor: vec4<f32>,
  uHorizonColor: vec4<f32>,
  uSunParams: vec4<f32>,
  uSunColor: vec4<f32>,
  uMoonParams: vec4<f32>,
  uMoonColor: vec4<f32>,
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
  p += vec2<f32>(dot(p, p + vec2<f32>(45.32)));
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

fn rotOctave(p: vec2<f32>) -> vec2<f32> {
  return vec2<f32>(0.8 * p.x + 0.6 * p.y, -0.6 * p.x + 0.8 * p.y);
}

fn fbm4(pIn: vec2<f32>) -> f32 {
  var p = pIn;
  var sum = 0.0;
  sum += valueNoise(p) * 0.50;
  p = rotOctave(p) * 2.04 + vec2<f32>(11.3, 4.7);
  sum += valueNoise(p) * 0.25;
  p = rotOctave(p) * 2.02 + vec2<f32>(5.9, 13.1);
  sum += valueNoise(p) * 0.15;
  p = rotOctave(p) * 2.03 + vec2<f32>(19.7, 2.3);
  sum += valueNoise(p) * 0.10;
  return sum;
}

fn sampleCloudDeck(
  fragPx: vec2<f32>,
  relY: f32,
  camX: f32,
  drift: f32,
  breeze: f32,
) -> f32 {
  let stretchX = mix(0.0075, 0.0045, breeze);
  let p = vec2<f32>(fragPx.x * stretchX + camX * 0.0009 + drift, relY * 1.85);
  let warp = vec2<f32>(
    valueNoise(p * 0.72 + vec2<f32>(3.1, 1.7)) - 0.5,
    valueNoise(p * 0.72 + vec2<f32>(8.4, 5.2)) - 0.5
  ) * 0.48;
  let bank = fbm4(p + warp);
  let cirrusP = vec2<f32>(fragPx.x * stretchX * 0.58 + camX * 0.0005 + drift * 1.35, relY * 3.2);
  let cirrus = valueNoise(cirrusP) * 0.65 + valueNoise(cirrusP * 2.15 + vec2<f32>(6.2, 2.9)) * 0.35;
  let cirrusWeight = (1.0 - smoothstep(0.10, 0.62, relY)) * 0.34;
  return clamp(bank * 0.82 + cirrus * cirrusWeight, 0.0, 1.0);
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
  let viewW = max(skyUniforms.uResolution.x, 1.0);
  let camX = skyUniforms.uResolution.z;
  let t = skyUniforms.uResolution.w;

  let cA = skyUniforms.uCrestA;
  let cB = skyUniforms.uCrestB;
  let cC = skyUniforms.uCrestC;
  let baseY = max(cA.x, 1.0);

  // 1. Shared curved crest (identical to src/render/shaders/horizonCurve.ts & horizonView.ts)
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

  let mist = clamp(skyUniforms.uWeather.x, 0.0, 1.0);
  let rain = clamp(skyUniforms.uWeather.y, 0.0, 1.0);
  let breeze = clamp(skyUniforms.uWeather.z, 0.0, 1.0);
  let awakened = clamp(skyUniforms.uWeather.w, 0.0, 1.0);
  let dormant = 1.0 - awakened;

  // 2. Three-stop atmospheric watercolor sky wash
  var zenithCol = mix(skyUniforms.uZenithColor.rgb, vec3<f32>(0.24, 0.30, 0.36), dormant * 0.22);
  var midCol = mix(skyUniforms.uMidColor.rgb, vec3<f32>(0.36, 0.42, 0.48), dormant * 0.20);
  var horizonCol = mix(skyUniforms.uHorizonColor.rgb, vec3<f32>(0.48, 0.54, 0.58), dormant * 0.20);

  zenithCol = mix(zenithCol, vec3<f32>(0.56, 0.62, 0.66), mist * 0.44);
  midCol = mix(midCol, vec3<f32>(0.64, 0.69, 0.72), mist * 0.46);
  horizonCol = mix(horizonCol, vec3<f32>(0.73, 0.77, 0.79), mist * 0.50);

  zenithCol = mix(zenithCol, vec3<f32>(0.11, 0.15, 0.21), rain * 0.66);
  midCol = mix(midCol, vec3<f32>(0.17, 0.22, 0.29), rain * 0.62);
  horizonCol = mix(horizonCol, vec3<f32>(0.24, 0.30, 0.36), rain * 0.56);

  var sky = mix(zenithCol, midCol, smoothstep(0.0, 0.58, relY));
  sky = mix(sky, horizonCol, pow(smoothstep(0.34, 1.0, relY), 1.15));

  // 3. Celestial positions (pixel-space, gentle bounded parallax so they never collide with HUD)
  let sunParallax = sin(camX * 0.00018) * 0.045;
  let sunPx = vec2<f32>(
    clamp(skyUniforms.uSunParams.x + sunParallax, 0.16, 0.84) * viewW,
    skyUniforms.uSunParams.y * baseY
  );
  let sunR = max(skyUniforms.uSunParams.z, 1.0);
  let sunVis = clamp(skyUniforms.uSunParams.w, 0.0, 1.0);

  let moonParallax = sin(camX * 0.00014 + 1.1) * 0.045;
  let moonPx = vec2<f32>(
    clamp(skyUniforms.uMoonParams.x + moonParallax, 0.16, 0.84) * viewW,
    skyUniforms.uMoonParams.y * baseY
  );
  let moonR = max(skyUniforms.uMoonParams.z, 1.0);
  let moonVis = clamp(skyUniforms.uMoonParams.w, 0.0, 1.0);

  let dSun = length(fragPx - sunPx);
  let dMoon = length(fragPx - moonPx);

  if (sunVis > 0.005) {
    let sunHoriz = exp(-abs(fragPx.x - sunPx.x) / (viewW * 0.26));
    let sunScatter = sunHoriz * smoothstep(0.18, 1.0, relY) * sunVis * skyUniforms.uSunColor.a * (1.0 - rain * 0.78);
    sky = mix(sky, skyUniforms.uSunColor.rgb, clamp(sunScatter * 0.44, 0.0, 0.55));
  }
  if (moonVis > 0.005) {
    let moonHoriz = exp(-abs(fragPx.x - moonPx.x) / (viewW * 0.22));
    let moonScatter = moonHoriz * smoothstep(0.22, 1.0, relY) * moonVis * (1.0 - rain * 0.82);
    sky += skyUniforms.uMoonColor.rgb * moonScatter * 0.14;
  }

  // 4. Two-tier twinkling starfield (drawn before clouds so clouds naturally occlude stars)
  let starVis = skyUniforms.uZenithColor.a * (1.0 - rain * 0.96) * (1.0 - mist * 0.80);
  if (starVis > 0.005 && relY < 0.86) {
    let horizonFade = 1.0 - smoothstep(0.14, 0.86, relY);
    let moonDim = mix(1.0, smoothstep(moonR * 1.2, moonR * 4.4, dMoon), moonVis * 0.75);

    let heroGrid = vec2<f32>(fragPx.x * 0.042 + camX * 0.0045, fragPx.y * 0.095);
    let hCell = floor(heroGrid);
    let hLocal = fract(heroGrid) - vec2<f32>(0.5);
    let hRnd = hash21(hCell);
    if (hRnd > 0.77) {
      let hJit = (vec2<f32>(hash21(hCell + vec2<f32>(13.7)), hash21(hCell + vec2<f32>(29.3))) - vec2<f32>(0.5)) * 0.58;
      let hDelta = hLocal - hJit;
      let hd = length(hDelta);
      let hTwinkle = 0.58 + 0.42 * sin(t * (1.2 + hRnd * 2.1) + hRnd * 41.0);
      let core = 1.0 - smoothstep(0.015, 0.13, hd);
      let crossArm = exp(-abs(hDelta.x) * 34.0) * (1.0 - smoothstep(0.0, 0.22, abs(hDelta.y)))
        + exp(-abs(hDelta.y) * 34.0) * (1.0 - smoothstep(0.0, 0.22, abs(hDelta.x)));
      let star = (core + crossArm * 0.32 * hRnd) * hTwinkle * starVis * horizonFade * moonDim;
      let starTint = mix(vec3<f32>(0.82, 0.90, 1.0), vec3<f32>(1.0, 0.93, 0.82), fract(hRnd * 19.0));
      sky += starTint * star * 0.88;
    }

    let dustGrid = vec2<f32>(fragPx.x * 0.072 + camX * 0.0032, fragPx.y * 0.14);
    let dCell = floor(dustGrid);
    let dLocal = fract(dustGrid) - vec2<f32>(0.5);
    let dRnd = hash21(dCell + vec2<f32>(71.1));
    if (dRnd > 0.82) {
      let dJit = (vec2<f32>(hash21(dCell + vec2<f32>(43.1)), hash21(dCell + vec2<f32>(17.9))) - vec2<f32>(0.5)) * 0.62;
      let dd = length(dLocal - dJit);
      let dTwinkle = 0.65 + 0.35 * sin(t * (0.9 + dRnd * 1.8) + dRnd * 53.0);
      let dust = (1.0 - smoothstep(0.015, 0.11, dd)) * dTwinkle * starVis * horizonFade * moonDim;
      sky += vec3<f32>(0.88, 0.93, 1.0) * dust * 0.44;
    }
  }

  // 5. Illustrated Sun (disc + soft corona + delicate crepuscular shafts)
  let sunDiscVis = sunVis * (1.0 - rain * 0.94) * (1.0 - smoothstep(0.05, 0.75, mist));
  let sunHaloVis = sunVis * (1.0 - rain * 0.82);
  if (sunHaloVis > 0.005) {
    let sunEdge = mix(1.2, sunR * 0.52, mist);
    let sunDisc = 1.0 - smoothstep(sunR - sunEdge, sunR + sunEdge, dSun);
    let innerCorona = exp(-dSun / (sunR * mix(2.2, 3.4, mist)));
    let outerAureole = exp(-dSun / (sunR * mix(6.8, 9.2, mist)));

    let shaftVis = sunDiscVis * (1.0 - mist * 0.72);
    let sunAng = atan2(fragPx.y - sunPx.y, fragPx.x - sunPx.x);
    let rayPattern = 0.5 + 0.5 * sin(sunAng * 7.0 + t * 0.14) * cos(sunAng * 4.0 - t * 0.09);
    let rayDown = smoothstep(-0.15, 0.55, (fragPx.y - sunPx.y) / max(dSun, 1.0));
    let shafts = pow(max(rayPattern, 0.0), 2.2) * rayDown
      * smoothstep(sunR * 0.6, sunR * 2.0, dSun)
      * exp(-dSun / (sunR * 8.5))
      * shaftVis;

    let sunCoreCol = mix(skyUniforms.uSunColor.rgb, vec3<f32>(1.0, 0.98, 0.92), 0.52);
    sky += skyUniforms.uSunColor.rgb * (outerAureole * 0.32 + innerCorona * 0.56) * sunHaloVis;
    sky += skyUniforms.uSunColor.rgb * shafts * 0.22;
    sky = mix(sky, sunCoreCol, sunDisc * sunDiscVis * 0.94);
  }

  // 6. Illustrated Moon (3D sphere phase terminator + watercolor maria + lunar halo)
  let moonDiscVis = moonVis * (1.0 - rain * 0.95) * (1.0 - smoothstep(0.05, 0.75, mist));
  let moonHaloVis = moonVis * (1.0 - rain * 0.85);
  if (moonHaloVis > 0.005) {
    let moonEdge = mix(1.15, moonR * 0.45, mist);
    let moonCircle = 1.0 - smoothstep(moonR - moonEdge, moonR + moonEdge, dMoon);
    let moonHalo = exp(-dMoon / (moonR * mix(2.8, 4.4, mist))) * 0.42
      + exp(-dMoon / (moonR * 8.0)) * 0.16;
    let ringD = (dMoon - moonR * 2.9) / max(moonR * 0.85, 1.0);
    let mistRing = exp(-(ringD * ringD)) * mist * 0.18;
    sky += skyUniforms.uMoonColor.rgb * (moonHalo + mistRing) * moonHaloVis;

    if (moonCircle > 0.005 && moonDiscVis > 0.01) {
      let mLocal = (fragPx - moonPx) / moonR;
      let r2 = dot(mLocal, mLocal);
      let mz = sqrt(max(0.0, 1.0 - r2));
      let pAng = skyUniforms.uMoonColor.a;
      let mLightDir = normalize(vec3<f32>(cos(pAng), 0.18, sin(pAng)));
      let ndotl = dot(vec3<f32>(mLocal.x, -mLocal.y, mz), mLightDir);
      let litPhase = smoothstep(-0.08, 0.22, ndotl);

      let maria = valueNoise(mLocal * 3.1 + vec2<f32>(4.1, 2.7)) * 0.65
        + valueNoise(mLocal * 6.5 + vec2<f32>(1.3, 8.9)) * 0.35;
      let litSurface = mix(skyUniforms.uMoonColor.rgb * 0.82, vec3<f32>(0.99, 0.98, 0.94), smoothstep(0.26, 0.78, maria));
      let earthshine = mix(sky, skyUniforms.uMoonColor.rgb * 0.26, 0.30);
      let moonFace = mix(earthshine, litSurface, litPhase);
      let faceAlpha = moonCircle * moonDiscVis * mix(0.28, 0.96, litPhase);
      sky = mix(sky, moonFace, faceAlpha);
    }
  }

  // 7. Two-layer painterly clouds with directional celestial lighting & silver-lining rims
  let cloudCover = clamp(skyUniforms.uMidColor.a, 0.0, 1.0);
  if (cloudCover > 0.005) {
    let cloudSoftness = clamp(skyUniforms.uHorizonColor.a, 0.05, 1.0);
    let cloudDrift = cC.z;
    let rawCloud = sampleCloudDeck(fragPx, relY, camX, cloudDrift, breeze);

    let threshLow = mix(0.66, 0.22, cloudCover);
    let threshHigh = min(0.99, threshLow + mix(0.24, 0.42, cloudSoftness));
    let verticalEnv = smoothstep(0.02, 0.24, relY) * (1.0 - smoothstep(0.72, 0.99, relY));
    let cloudDensity = smoothstep(threshLow, threshHigh, rawCloud) * verticalEnv;

    if (cloudDensity > 0.005) {
      let useSun = sunVis >= moonVis;
      let lightPx = select(moonPx, sunPx, useSun);
      let lightVis = select(moonHaloVis, sunHaloVis, useSun);
      let lightR = select(moonR, sunR, useSun);
      let lightCol = select(skyUniforms.uMoonColor.rgb, skyUniforms.uSunColor.rgb, useSun);
      let dLight = select(dMoon, dSun, useSun);

      let toLight = normalize(lightPx - fragPx + vec2<f32>(0.001, -0.001));
      let shadowPx = fragPx + toLight * 9.0;
      let shadowRelY = clamp(shadowPx.y / max(shorePxY, 1.0), 0.0, 1.0);
      let shadowSample = sampleCloudDeck(shadowPx, shadowRelY, camX, cloudDrift, breeze);
      let directionalLit = clamp(0.54 + (rawCloud - shadowSample) * 2.1, 0.0, 1.0);

      var cloudShadowCol = mix(zenithCol * 0.88, vec3<f32>(0.14, 0.19, 0.25), rain * 0.72);
      cloudShadowCol = mix(cloudShadowCol, vec3<f32>(0.56, 0.62, 0.66), mist * 0.50);

      var cloudLitCol = mix(horizonCol * 1.12, vec3<f32>(0.94, 0.93, 0.90), 0.32 * (1.0 - rain * 0.75));
      cloudLitCol = mix(cloudLitCol, lightCol, clamp(lightVis * 0.48, 0.0, 0.55));
      cloudLitCol = mix(cloudLitCol, vec3<f32>(0.76, 0.80, 0.83), mist * 0.46);
      cloudLitCol = mix(cloudLitCol, vec3<f32>(0.32, 0.37, 0.44), rain * 0.62);

      var cloudCol = mix(cloudShadowCol, cloudLitCol, directionalLit);

      let forwardScatter = exp(-dLight / (lightR * 4.6)) * lightVis * (1.0 - rain * 0.65);
      let rimMask = smoothstep(0.12, 0.58, cloudDensity) * (1.0 - smoothstep(0.62, 0.96, cloudDensity));
      cloudCol += lightCol * forwardScatter * (0.28 + rimMask * 0.55);

      let maxOpacity = mix(0.62, 0.94, max(rain, mist * 0.78));
      let cloudFade = smoothstep(0.005, 0.08, cloudCover);
      let cloudAlpha = clamp(cloudDensity * maxOpacity * cloudFade, 0.0, 0.95);
      sky = mix(sky, cloudCol, cloudAlpha);
      sky += lightCol * forwardScatter * (1.0 - cloudAlpha * 0.65) * 0.14;
    }
  }

  // 8. Soft horizon atmospheric perspective mist & crest luminance guard
  let horizonMist = smoothstep(0.74, 1.0, relY) * mix(0.12, 0.36, mist);
  sky = mix(sky, mix(horizonCol, vec3<f32>(0.76, 0.80, 0.82), mist * 0.55), horizonMist);

  let luma = dot(sky, vec3<f32>(0.299, 0.587, 0.114));
  let brightExcess = smoothstep(0.58, 0.88, luma);
  sky *= 1.0 - brightExcess * smoothstep(0.76, 1.0, relY) * 0.16;

  // 9. Subtle washi paper grain (eliminates 8-bit banding)
  let paperGrain = (hash21(fragPx * 0.75 + vec2<f32>(fract(t * 0.01))) - 0.5) * 0.015;
  sky = clamp(sky + vec3<f32>(paperGrain), vec3<f32>(0.0), vec3<f32>(1.0));

  return vec4<f32>(sky * alpha, alpha) + _src * 0.0;
}
`;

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

interface WeatherSkyModifier {
  cloudCoverAdd: number;
  cloudSoftness: number;
  sunMul: number;
  moonMul: number;
  starMul: number;
  windSpeed: number;
}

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
 * Dual WebGPU (WGSL) + WebGL2 (GLSL) atmospheric sky canopy shader clipped cleanly
 * along HORIZON_CREST. Renders a 3-stop watercolor sky, sun, phased moon, multi-layer
 * lit clouds, and cloud-occluded twinkling stars driven by time of day and weather.
 */
export class SkyCanopyFilter extends Filter {
  private mistBlend = 0;
  private rainBlend = 0;
  private breezeBlend = 0;
  private awakenedBlend = 1;
  private cloudDrift = 0;
  private state: SkyMoodState = resolveSkyState('dusk', 'still');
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
          uResolution: {
            value: new Float32Array([1280, HORIZON_CREST.spriteHeightPx, 0, 0]),
            type: 'vec4<f32>',
          },
          uZenithColor: { value: new Float32Array([0.14, 0.14, 0.27, 0.0]), type: 'vec4<f32>' },
          uMidColor: { value: new Float32Array([0.42, 0.29, 0.38, 0.0]), type: 'vec4<f32>' },
          uHorizonColor: { value: new Float32Array([0.87, 0.49, 0.31, 0.38]), type: 'vec4<f32>' },
          uSunParams: { value: new Float32Array([0.28, 0.94, 8.0, 1.0]), type: 'vec4<f32>' },
          uSunColor: { value: new Float32Array([0.99, 0.65, 0.38, 1.0]), type: 'vec4<f32>' },
          uMoonParams: { value: new Float32Array([0.66, 0.42, 5.5, 0.0]), type: 'vec4<f32>' },
          uMoonColor: { value: new Float32Array([0.91, 0.92, 0.95, 1.18]), type: 'vec4<f32>' },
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
            value: new Float32Array([HORIZON_CREST.amp3, 0.024, 0, 0]),
            type: 'vec4<f32>',
          },
        }),
      },
    });
  }

  /**
   * Immediately snaps all sky mood colors, celestial visibility, cloud, star, and weather
   * uniforms to the resolved target state with zero lerp lag (e.g., dev instant-snap).
   */
  public snapTo(
    timeOfDay: TimeOfDay,
    weather: WeatherMode,
    awakenedRatio = 1,
    starAlphaMul = 1,
  ): void {
    this.state = resolveSkyState(timeOfDay, weather);
    this.mistBlend = weather === 'mist' ? 1 : 0;
    this.rainBlend = weather === 'rain' ? 1 : 0;
    this.breezeBlend = weather === 'breeze' ? 1 : 0;
    this.awakenedBlend = Math.max(0, Math.min(1, awakenedRatio));
    this.initialized = true;
    this.syncMoodUniforms(starAlphaMul);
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
    starAlphaMul = 1,
  ): void {
    const target = resolveSkyState(timeOfDay, weather);
    const targetMist = weather === 'mist' ? 1 : 0;
    const targetRain = weather === 'rain' ? 1 : 0;
    const targetBreeze = weather === 'breeze' ? 1 : 0;
    const targetAwakened = Math.max(0, Math.min(1, awakenedRatio));

    if (!this.initialized) {
      this.state = target;
      this.mistBlend = targetMist;
      this.rainBlend = targetRain;
      this.breezeBlend = targetBreeze;
      this.awakenedBlend = targetAwakened;
      this.initialized = true;
    } else {
      const k = Math.min(1, dt * 1.4);
      // Celestials cross-fade smoothly across hour and weather changes, briefly overlapping
      // sun/moon during dusk<->midnight instead of popping in or out on a single frame.
      stepSkyMoodState(this.state, target, dt);
      this.mistBlend += (targetMist - this.mistBlend) * k;
      this.rainBlend += (targetRain - this.rainBlend) * k;
      this.breezeBlend += (targetBreeze - this.breezeBlend) * k;
      this.awakenedBlend += (targetAwakened - this.awakenedBlend) * Math.min(1, dt * 0.9);
    }

    this.cloudDrift = (this.cloudDrift + dt * this.state.windSpeed) % 4096;

    const u = this.resources.skyUniforms.uniforms;
    const res = u.uResolution as Float32Array;
    res[0] = Math.max(1, viewW);
    res[1] = Math.max(1, skyHeightPx);
    res[2] = camX;
    res[3] = timeSec;

    this.syncMoodUniforms(starAlphaMul);
  }

  private syncMoodUniforms(starAlphaMul: number): void {
    const u = this.resources.skyUniforms.uniforms;

    const zc = u.uZenithColor as Float32Array;
    zc[0] = this.state.zenith[0] / 255;
    zc[1] = this.state.zenith[1] / 255;
    zc[2] = this.state.zenith[2] / 255;
    const starMul = Number.isFinite(starAlphaMul) ? Math.max(0, starAlphaMul) : 1;
    zc[3] = Math.max(0, Math.min(1, this.state.starIntensity * starMul));

    const mc = u.uMidColor as Float32Array;
    mc[0] = this.state.mid[0] / 255;
    mc[1] = this.state.mid[1] / 255;
    mc[2] = this.state.mid[2] / 255;
    mc[3] = this.state.cloudCover;

    const hc = u.uHorizonColor as Float32Array;
    hc[0] = this.state.horizon[0] / 255;
    hc[1] = this.state.horizon[1] / 255;
    hc[2] = this.state.horizon[2] / 255;
    hc[3] = this.state.cloudSoftness;

    const sp = u.uSunParams as Float32Array;
    sp[0] = this.state.sunNx;
    sp[1] = this.state.sunRelY;
    sp[2] = this.state.sunRadiusPx;
    sp[3] = this.state.sunVisibility;

    const sc = u.uSunColor as Float32Array;
    sc[0] = this.state.sunColor[0] / 255;
    sc[1] = this.state.sunColor[1] / 255;
    sc[2] = this.state.sunColor[2] / 255;
    sc[3] = this.state.sunGlowStrength;

    const mp = u.uMoonParams as Float32Array;
    mp[0] = this.state.moonNx;
    mp[1] = this.state.moonRelY;
    mp[2] = this.state.moonRadiusPx;
    mp[3] = this.state.moonVisibility;

    const mcol = u.uMoonColor as Float32Array;
    mcol[0] = this.state.moonColor[0] / 255;
    mcol[1] = this.state.moonColor[1] / 255;
    mcol[2] = this.state.moonColor[2] / 255;
    mcol[3] = this.state.moonPhaseAngle;

    const w = u.uWeather as Float32Array;
    w[0] = this.mistBlend;
    w[1] = this.rainBlend;
    w[2] = this.breezeBlend;
    w[3] = this.awakenedBlend;

    const ca = u.uCrestA as Float32Array;
    ca[0] = HORIZON_CREST.baseY;

    const cc = u.uCrestC as Float32Array;
    cc[1] = this.state.windSpeed;
    cc[2] = this.cloudDrift;
  }
}
