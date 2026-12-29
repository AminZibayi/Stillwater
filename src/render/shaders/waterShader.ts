import type { RGB, WaterShaderParams, WeatherMode } from '@/content/palettes';
import { Filter, GlProgram, GpuProgram, UniformGroup } from 'pixi.js';

export interface WaterGuidanceInput {
  boatIsoRelCamX: number;
  boatIsoRelCamY: number;
  dirX: number;
  dirZ: number;
  targetDist: number;
}

/**
 * Reusable minimalist ink-wash water current band, decoupled from guidance.
 * Pass to `WaterSurfaceFilter.update(..., current)` for physical river/channel
 * currents elsewhere in the world; omit or pass `null` to keep currents off.
 */
export interface WaterCurrentInput {
  originIsoRelCamX: number;
  originIsoRelCamY: number;
  dirX: number;
  dirZ: number;
  length: number;
  strength: number;
}

interface BellWaveSlot {
  timer: number;
  originX: number;
  originY: number;
  dirX: number;
  dirZ: number;
  targetDist: number;
  directional: boolean;
}

const BELL_WAVE_DURATION_SEC = 2.6;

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

uniform highp vec4 uInputSize;
uniform highp vec4 uOutputFrame;
uniform highp vec4 uResolution;    // xy = viewport px, zw = camera world iso xy
uniform highp vec4 uWaterColor;    // rgb 0..1, a = time seconds
uniform vec4 uDeepColor;           // rgb 0..1, a = waveSpeed
uniform vec4 uSheenColor;          // rgb 0..1, a = sheenIntensity
uniform vec4 uParams;              // x = waveScale, y = causticStrength, z = horizonBandY, w = cameraZoom
uniform vec4 uSkyColor;            // rgb = sky horizon 0..1, a = awakeningRatio 0..1
uniform vec4 uWeatherState;        // x = mistBlend, y = rainBlend, z = breezeBlend, w = daylightAmount
uniform highp vec4 uBellWave0;     // xy = origin iso rel screen center, z = targetDist, w = progress 0..1
uniform vec4 uBellDir0;            // xy = world unit dir, z = directional (0 or 1), w = alpha 0..1
uniform highp vec4 uBellWave1;     // xy = origin iso rel screen center, z = targetDist, w = progress 0..1
uniform vec4 uBellDir1;            // xy = world unit dir, z = directional (0 or 1), w = alpha 0..1
uniform highp vec4 uCurrentOrigin; // xy = current origin iso rel screen center, z = length, w = unused
uniform vec4 uCurrentDir;          // xy = world unit flow dir, z = currentStrength, w = unused
uniform sampler2D uTexture;

highp float waveField(highp vec2 p, highp float t) {
  float w1 = sin(p.x * 0.0095 + t * 0.48 + cos(p.y * 0.014 - t * 0.28) * 1.45);
  float w2 = cos(p.y * 0.018 - t * 0.36 + sin(p.x * 0.012 + t * 0.24) * 1.15);
  return (w1 + w2) * 0.5;
}

highp vec2 hash22(highp vec2 p) {
  highp vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

// GPU-owned ambient flat-ink water strokes (replaces per-frame CPU waveStrokesGfx loop)
float flatInkWaveStroke(highp vec2 wp, vec2 cellSize, highp float timeSec) {
  highp vec2 g = wp / cellSize;
  highp vec2 id = floor(g);
  vec2 f = fract(g);
  vec2 rnd = hash22(id + vec2(17.3, 41.9));
  vec2 center = vec2(0.26 + 0.48 * rnd.x, 0.26 + 0.48 * rnd.y);
  center.x += sin(timeSec * 0.72 + rnd.y * 6.2831) * (5.5 / cellSize.x);
  vec2 d = (f - center) * cellSize;
  float halfLen = 6.5 + rnd.x * 7.5;
  float nx = d.x / halfLen;
  if (abs(nx) > 1.0) return 0.0;
  float archY = (1.0 - nx * nx) * -1.7;
  float taper = 1.0 - smoothstep(0.18, 1.0, abs(nx));
  float stroke = 1.0 - smoothstep(0.42, 1.25, abs(d.y - archY));
  return stroke * taper * (0.20 + rnd.y * 0.14);
}

// Minimalist flat-ink sunlit glint: crisp arched shimmer tick composited post-veil
float flatInkGlint(highp vec2 wp, vec2 cellSize, highp float timeSec, float densityCut) {
  highp vec2 g = wp / cellSize;
  highp vec2 id = floor(g);
  vec2 f = fract(g);
  vec2 rnd = hash22(id);
  if (rnd.y < densityCut) return 0.0;

  float breath = pow(max(0.0, 0.5 + 0.5 * sin(timeSec * (0.85 + rnd.x * 0.85) + rnd.y * 6.2831)), 2.4);
  if (breath < 0.05) return 0.0;

  vec2 center = 0.22 + 0.56 * rnd + vec2(sin(timeSec * 0.42 + rnd.x * 6.2831) * 0.06, 0.0);
  vec2 d = (f - center) * cellSize;
  float halfLen = 7.5 + rnd.x * 8.5;
  float nx = d.x / halfLen;
  if (abs(nx) > 1.0) return 0.0;

  float archY = (1.0 - nx * nx) * -1.65;
  float distToCurve = abs(d.y - archY);
  float taper = 1.0 - smoothstep(0.16, 1.0, abs(nx));
  float stroke = 1.0 - smoothstep(0.55, 1.55, distToCurve);
  return stroke * taper * breath;
}

// Minimalist 1px tapered flat ink-wash streamline for reusable water currents
float inkCurrentLine(float along, float across, float laneY, float segLen, float speed, highp float timeSec, float seed) {
  float curve = laneY
    + sin(along * 0.011 - timeSec * 0.72 + seed) * 9.0
    + cos(along * 0.0055 - timeSec * 0.38 + seed * 1.6) * 4.5;

  float u = (along / segLen) - timeSec * speed + seed * 0.41;
  float segId = floor(u);
  float segF = fract(u);
  float taper = smoothstep(0.0, 0.32, segF) * smoothstep(0.0, 0.32, 1.0 - segF);
  float segHash = fract(sin(segId * 127.1 + seed * 311.7) * 43758.5453);
  if (segHash < 0.38) return 0.0;

  float dy = across - (curve + (segHash - 0.5) * 6.0);
  float w = 0.45 + 0.55 * taper;
  float line = 1.0 - smoothstep(w * 0.4, w + 0.75, abs(dy));
  return line * taper;
}

// Single delicate arched flat-ink guiding glint tick at center in boat-relative water space
float guidingGlintAt(highp vec2 rel, vec2 center, float halfLen, float strength) {
  if (strength <= 0.01) return 0.0;
  vec2 d = rel - center;
  float nx = d.x / max(halfLen, 1.0);
  if (abs(nx) > 1.0) return 0.0;
  float archY = (1.0 - nx * nx) * -1.45;
  float distToCurve = abs(d.y - archY);
  float taper = 1.0 - smoothstep(0.16, 1.0, abs(nx));
  float stroke = 1.0 - smoothstep(0.45, 1.35, distToCurve);
  return stroke * taper * strength;
}

// Evaluates one GPU Water Bell slot: soft circular hull ripple always, plus 5 sparse guiding glints when directional
float evalBellWave(highp vec2 isoRelCam, highp vec4 waveOrigin, vec4 waveDir) {
  float alpha = clamp(waveDir.w, 0.0, 1.0);
  if (alpha <= 0.005) return 0.0;
  highp vec2 rel = vec2(isoRelCam.x - waveOrigin.x, (isoRelCam.y - waveOrigin.y) / 0.58);
  float dist = length(rel);
  float progress = clamp(waveOrigin.w, 0.0, 1.0);
  float isDirectional = step(0.5, waveDir.z);
  float sum = 0.0;

  // Soft circular hull acoustic ripple on every chime
  if (dist > 10.0) {
    float ease = 1.0 - pow(1.0 - progress, 2.2);
    float r1 = mix(22.0, 68.0, ease);
    float r2 = r1 - 20.0;
    float hullFade = 1.0 - smoothstep(0.55, 1.0, progress);
    float ring1 = (1.0 - smoothstep(0.5, 1.65, abs(dist - r1))) * 0.62;
    float ring2 = (1.0 - smoothstep(0.45, 1.4, abs(dist - r2))) * 0.34;
    sum += (ring1 + ring2) * hullFade;
  }

  // Sparse sequence of 5 guiding glints stepping outward along the active target bearing
  if (isDirectional > 0.5) {
    vec2 dir = waveDir.xy;
    vec2 perp = vec2(-dir.y, dir.x);
    float maxDist = min(max(waveOrigin.z, 140.0) - 20.0, 320.0);
    for (int i = 0; i < 5; i++) {
      float fi = float(i);
      float frac = fi / 4.0;
      float d = mix(38.0, maxDist, frac);
      float sway = sin(fi * 1.9 + 0.4) * 14.0;
      vec2 pos = dir * d + perp * sway;
      float p = clamp((progress - fi * 0.11) / 0.46, 0.0, 1.0);
      float pulse = sin(p * 3.14159) * mix(1.0, 0.72, frac);
      float halfLen = mix(11.5, 7.5, frac);
      sum += guidingGlintAt(rel, pos, halfLen, pulse);
    }
  }
  return clamp(sum, 0.0, 1.0) * alpha;
}

void main(void) {
  vec4 _src = texture(uTexture, vTextureCoord);
  vec2 screenUv = clamp(
    (vTextureCoord * uInputSize.xy) / max(uOutputFrame.zw, vec2(1.0)),
    0.0,
    1.0
  );
  vec2 fragPx = screenUv * uResolution.xy;
  float zoom = max(uParams.w, 0.25);
  highp vec2 isoRelCam = (fragPx - uResolution.xy * 0.5) / zoom;
  highp vec2 worldPos = isoRelCam + uResolution.zw;
  highp float timeSec = uWaterColor.a;
  highp float t = timeSec * uDeepColor.a;
  float scale = uParams.x;
  float awakening = clamp(uSkyColor.a, 0.0, 1.0);
  float mistBlend = clamp(uWeatherState.x, 0.0, 1.0);
  float rainBlend = clamp(uWeatherState.y, 0.0, 1.0);
  float breezeBlend = clamp(uWeatherState.z, 0.0, 1.0);
  float daylight = clamp(uWeatherState.w, 0.0, 1.0);

  highp vec2 sp = worldPos * scale;
  float swell = waveField(sp * 0.48, t) * 0.5 + 0.5;
  float swell2 = waveField(vec2(sp.x * 0.26 - sp.y * 0.12, sp.y * 0.44 + sp.x * 0.10), t * 0.58 + 2.1) * 0.5 + 0.5;
  float drift = sin(sp.x * 0.0038 - t * 0.20 + cos(sp.y * 0.0078 + t * 0.13) * 1.25) * 0.5 + 0.5;
  float washMix = clamp(0.36 + swell * 0.30 + swell2 * 0.16 + drift * 0.18, 0.0, 1.0);
  vec3 col = mix(uDeepColor.rgb, uWaterColor.rgb, washMix);

  float waterLuma = dot(uWaterColor.rgb, vec3(0.299, 0.587, 0.114));
  float jadeClarity = clamp((uWaterColor.g - uWaterColor.r) * 2.4, 0.0, 1.0) * smoothstep(0.14, 0.32, waterLuma);
  float mistCalm = max(1.0 - smoothstep(0.10, 0.28, uDeepColor.a), mistBlend * 0.85);

  float clarityPool = smoothstep(0.25, 0.88, swell2) * jadeClarity;
  col += (uWaterColor.rgb * 0.28 + uSheenColor.rgb * 0.18) * clarityPool * (0.28 + awakening * 0.08 * daylight);

  float dappleRaw = waveField(vec2(sp.x * 0.28, sp.y * 1.05), t * 0.65) * 0.5 + 0.5;
  float dapple = smoothstep(0.38, 0.96, dappleRaw);
  float dappleWeight = mix(0.22, 0.11, mistCalm);
  vec3 causticCol = mix(uSheenColor.rgb, vec3(0.96, 0.90, 0.72), daylight * awakening * 0.32);
  col += causticCol * dapple * uParams.y * dappleWeight * (1.0 + daylight * awakening * 0.35);

  // Reusable minimalist water-ink current (independent of guidance; active only when currentStrength > 0)
  float currentStrength = clamp(uCurrentDir.z, 0.0, 1.0);
  if (currentStrength > 0.01) {
    highp vec2 relCurrent = vec2(isoRelCam.x - uCurrentOrigin.x, (isoRelCam.y - uCurrentOrigin.y) / 0.58);
    vec2 cDir = uCurrentDir.xy;
    vec2 cPerp = vec2(-cDir.y, cDir.x);
    float cAlong = dot(relCurrent, cDir);
    float cAcross = dot(relCurrent, cPerp);
    float maxLen = max(uCurrentOrigin.z, 120.0);

    float startFade = smoothstep(0.0, 56.0, cAlong);
    float endFade = 1.0 - smoothstep(maxLen * 0.72, maxLen + 24.0, cAlong);
    float halfW = 38.0 + max(0.0, cAlong) * 0.08;
    float lateral = exp(-(cAcross * cAcross) / (halfW * halfW * 1.35));
    float corridorMask = startFade * endFade * lateral;

    if (corridorMask > 0.005) {
      float wash = smoothstep(0.18, 0.52, corridorMask);
      col = mix(col, mix(uWaterColor.rgb * 1.18, uSheenColor.rgb, 0.22), wash * 0.11 * currentStrength);

      float l1 = inkCurrentLine(cAlong, cAcross, -19.0, 128.0, 0.24, timeSec, 1.3);
      float l2 = inkCurrentLine(cAlong, cAcross,   0.0, 142.0, 0.28, timeSec, 2.9);
      float l3 = inkCurrentLine(cAlong, cAcross,  20.0, 122.0, 0.23, timeSec, 4.7);
      float lines = clamp(l1 + l2 + l3, 0.0, 1.0);

      vec3 inkCurrentCol = mix(uSheenColor.rgb, vec3(0.92, 0.87, 0.74), 0.28);
      col = mix(col, inkCurrentCol, lines * corridorMask * currentStrength * 0.30);
    }
  }

  vec2 uv = clamp(fragPx / max(uResolution.xy, vec2(1.0)), 0.0, 1.0);

  if (breezeBlend > 0.01) {
    float bandX = sp.x * 0.0022 - t * 0.42;
    float bandY = sp.y * 0.0085 + sin(bandX * 0.7) * 0.45;
    float wisp = smoothstep(0.42, 0.90, (sin(bandX + cos(bandY) * 1.3) * 0.5 + 0.5) * (0.55 + 0.45 * sin(bandY * 1.6)));
    float breezeVis = breezeBlend * wisp * exp(-uv.y * 1.65) * 0.11;
    col = mix(col, mix(uSkyColor.rgb, vec3(0.95, 0.97, 0.94), 0.38), breezeVis);
  }

  float mistVeil = exp(-uv.y * 3.8) * mistCalm * 0.065 + exp(-uv.y * 2.2) * mistBlend * 0.14;
  col = mix(col, mix(uSheenColor.rgb, vec3(0.76, 0.81, 0.84), mistBlend), clamp(mistVeil, 0.0, 0.28));

  if (rainBlend > 0.01) {
    vec3 stormSlate = vec3(0.08, 0.11, 0.15);
    col = mix(col, stormSlate, rainBlend * (0.28 + exp(-uv.y * 2.6) * 0.14));
  }

  float veilStrength = smoothstep(0.1, 0.85, daylight) * (1.0 - awakening);
  if (veilStrength > 0.005) {
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    vec3 overcast = mix(vec3(luma), vec3(0.20, 0.27, 0.31), 0.36);
    col = mix(col, overcast * 0.90, veilStrength * 0.58);
  }
  if (daylight > 0.1 && awakening > 0.05) {
    float sunBreak = smoothstep(0.1, 0.9, daylight) * awakening * smoothstep(0.32, 0.92, swell) * exp(-uv.y * 1.9);
    col += vec3(0.05, 0.08, 0.04) * sunBreak * 0.55;
  }

  float depthFade = smoothstep(0.08, 1.0, uv.y);
  col = mix(col, uDeepColor.rgb, depthFade * mix(0.26, 0.20, jadeClarity));

  // Post-veil GPU surface details so glints, wave strokes, and Water Bell arcs stay crisp on unawakened coves
  float ambientStroke = flatInkWaveStroke(worldPos, vec2(148.0, 92.0), timeSec);
  col = mix(col, uSheenColor.rgb, ambientStroke * (1.0 - rainBlend * 0.45));

  float weatherDamp = (1.0 - rainBlend * 0.68) * (1.0 - mistBlend * 0.38);
  if (weatherDamp > 0.02) {
    highp vec2 gp = worldPos + vec2(sin(worldPos.y * 0.01 + t * 0.3) * 8.0, 0.0);
    float gA = flatInkGlint(gp, vec2(176.0, 92.0), timeSec, 0.78);
    float gB = flatInkGlint(gp + vec2(88.0, 46.0), vec2(228.0, 118.0), timeSec * 0.85 + 1.9, 0.82);
    float glint = clamp(gA * 0.85 + gB * 0.68, 0.0, 1.0);

    float timeVis = mix(0.32, 1.0, daylight);
    vec3 glintCol = mix(uSheenColor.rgb, vec3(0.98, 0.95, 0.84), 0.55 + daylight * 0.38);
    col = mix(col, glintCol, clamp(glint * 0.52 * timeVis * weatherDamp, 0.0, 0.6));
  }

  // 2-slot overlapping GPU Water Bell guiding glints
  float bellGlints = clamp(
    evalBellWave(isoRelCam, uBellWave0, uBellDir0) + evalBellWave(isoRelCam, uBellWave1, uBellDir1),
    0.0,
    1.0
  );
  if (bellGlints > 0.004) {
    vec3 bellCol = mix(uSheenColor.rgb, vec3(0.98, 0.92, 0.72), 0.68);
    col = mix(col, bellCol, bellGlints * 0.82);
  }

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
  uBellWave0: vec4<f32>,
  uBellDir0: vec4<f32>,
  uBellWave1: vec4<f32>,
  uBellDir1: vec4<f32>,
  uCurrentOrigin: vec4<f32>,
  uCurrentDir: vec4<f32>,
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

fn hash22(p: vec2<f32>) -> vec2<f32> {
  var p3 = fract(vec3<f32>(p.x, p.y, p.x) * vec3<f32>(0.1031, 0.1030, 0.0973));
  p3 += vec3<f32>(dot(p3, p3.yzx + vec3<f32>(33.33)));
  return fract((p3.xx + p3.yz) * p3.zy);
}

fn flatInkWaveStroke(wp: vec2<f32>, cellSize: vec2<f32>, timeSec: f32) -> f32 {
  let g = wp / cellSize;
  let id = floor(g);
  let f = fract(g);
  let rnd = hash22(id + vec2<f32>(17.3, 41.9));
  var center = vec2<f32>(0.26 + 0.48 * rnd.x, 0.26 + 0.48 * rnd.y);
  center.x += sin(timeSec * 0.72 + rnd.y * 6.2831) * (5.5 / cellSize.x);
  let d = (f - center) * cellSize;
  let halfLen = 6.5 + rnd.x * 7.5;
  let nx = d.x / halfLen;
  if (abs(nx) > 1.0) { return 0.0; }
  let archY = (1.0 - nx * nx) * -1.7;
  let taper = 1.0 - smoothstep(0.18, 1.0, abs(nx));
  let stroke = 1.0 - smoothstep(0.42, 1.25, abs(d.y - archY));
  return stroke * taper * (0.20 + rnd.y * 0.14);
}

fn flatInkGlint(wp: vec2<f32>, cellSize: vec2<f32>, timeSec: f32, densityCut: f32) -> f32 {
  let g = wp / cellSize;
  let id = floor(g);
  let f = fract(g);
  let rnd = hash22(id);
  if (rnd.y < densityCut) { return 0.0; }

  let breath = pow(max(0.0, 0.5 + 0.5 * sin(timeSec * (0.85 + rnd.x * 0.85) + rnd.y * 6.2831)), 2.4);
  if (breath < 0.05) { return 0.0; }

  let center = vec2<f32>(0.22) + 0.56 * rnd + vec2<f32>(sin(timeSec * 0.42 + rnd.x * 6.2831) * 0.06, 0.0);
  let d = (f - center) * cellSize;
  let halfLen = 7.5 + rnd.x * 8.5;
  let nx = d.x / halfLen;
  if (abs(nx) > 1.0) { return 0.0; }

  let archY = (1.0 - nx * nx) * -1.65;
  let distToCurve = abs(d.y - archY);
  let taper = 1.0 - smoothstep(0.16, 1.0, abs(nx));
  let stroke = 1.0 - smoothstep(0.55, 1.55, distToCurve);
  return stroke * taper * breath;
}

fn inkCurrentLine(along: f32, across: f32, laneY: f32, segLen: f32, speed: f32, timeSec: f32, seed: f32) -> f32 {
  let curve = laneY
    + sin(along * 0.011 - timeSec * 0.72 + seed) * 9.0
    + cos(along * 0.0055 - timeSec * 0.38 + seed * 1.6) * 4.5;

  let u = (along / segLen) - timeSec * speed + seed * 0.41;
  let segId = floor(u);
  let segF = fract(u);
  let taper = smoothstep(0.0, 0.32, segF) * smoothstep(0.0, 0.32, 1.0 - segF);
  let segHash = fract(sin(segId * 127.1 + seed * 311.7) * 43758.5453);
  if (segHash < 0.38) { return 0.0; }

  let dy = across - (curve + (segHash - 0.5) * 6.0);
  let w = 0.45 + 0.55 * taper;
  let line = 1.0 - smoothstep(w * 0.4, w + 0.75, abs(dy));
  return line * taper;
}

fn guidingGlintAt(rel: vec2<f32>, center: vec2<f32>, halfLen: f32, strength: f32) -> f32 {
  if (strength <= 0.01) { return 0.0; }
  let d = rel - center;
  let nx = d.x / max(halfLen, 1.0);
  if (abs(nx) > 1.0) { return 0.0; }
  let archY = (1.0 - nx * nx) * -1.45;
  let distToCurve = abs(d.y - archY);
  let taper = 1.0 - smoothstep(0.16, 1.0, abs(nx));
  let stroke = 1.0 - smoothstep(0.45, 1.35, distToCurve);
  return stroke * taper * strength;
}

fn evalBellWave(isoRelCam: vec2<f32>, waveOrigin: vec4<f32>, waveDir: vec4<f32>) -> f32 {
  let alpha = clamp(waveDir.w, 0.0, 1.0);
  if (alpha <= 0.005) { return 0.0; }
  let rel = vec2<f32>(isoRelCam.x - waveOrigin.x, (isoRelCam.y - waveOrigin.y) / 0.58);
  let dist = length(rel);
  let progress = clamp(waveOrigin.w, 0.0, 1.0);
  let isDirectional = step(0.5, waveDir.z);
  var sum = 0.0;

  if (dist > 10.0) {
    let ease = 1.0 - pow(1.0 - progress, 2.2);
    let r1 = mix(22.0, 68.0, ease);
    let r2 = r1 - 20.0;
    let hullFade = 1.0 - smoothstep(0.55, 1.0, progress);
    let ring1 = (1.0 - smoothstep(0.5, 1.65, abs(dist - r1))) * 0.62;
    let ring2 = (1.0 - smoothstep(0.45, 1.4, abs(dist - r2))) * 0.34;
    sum += (ring1 + ring2) * hullFade;
  }

  if (isDirectional > 0.5) {
    let dir = waveDir.xy;
    let perp = vec2<f32>(-dir.y, dir.x);
    let maxDist = min(max(waveOrigin.z, 140.0) - 20.0, 320.0);
    for (var i = 0; i < 5; i = i + 1) {
      let fi = f32(i);
      let frac = fi / 4.0;
      let d = mix(38.0, maxDist, frac);
      let sway = sin(fi * 1.9 + 0.4) * 14.0;
      let pos = dir * d + perp * sway;
      let p = clamp((progress - fi * 0.11) / 0.46, 0.0, 1.0);
      let pulse = sin(p * 3.14159) * mix(1.0, 0.72, frac);
      let halfLen = mix(11.5, 7.5, frac);
      sum += guidingGlintAt(rel, pos, halfLen, pulse);
    }
  }
  return clamp(sum, 0.0, 1.0) * alpha;
}

@fragment
fn mainFragment(@location(0) uvIn: vec2<f32>) -> @location(0) vec4<f32> {
  let _src = textureSample(uTexture, uSampler, uvIn);
  let screenUv = clamp(
    (uvIn * gfu.uInputSize.xy) / max(gfu.uOutputFrame.zw, vec2<f32>(1.0)),
    vec2<f32>(0.0),
    vec2<f32>(1.0)
  );
  let fragPx = screenUv * waterUniforms.uResolution.xy;
  let zoom = max(waterUniforms.uParams.w, 0.25);
  let isoRelCam = (fragPx - waterUniforms.uResolution.xy * 0.5) / zoom;
  let worldPos = isoRelCam + waterUniforms.uResolution.zw;
  let timeSec = waterUniforms.uWaterColor.a;
  let t = timeSec * waterUniforms.uDeepColor.a;
  let scale = waterUniforms.uParams.x;
  let awakening = clamp(waterUniforms.uSkyColor.a, 0.0, 1.0);
  let mistBlend = clamp(waterUniforms.uWeatherState.x, 0.0, 1.0);
  let rainBlend = clamp(waterUniforms.uWeatherState.y, 0.0, 1.0);
  let breezeBlend = clamp(waterUniforms.uWeatherState.z, 0.0, 1.0);
  let daylight = clamp(waterUniforms.uWeatherState.w, 0.0, 1.0);

  let sp = worldPos * scale;
  let swell = waveField(sp * 0.48, t) * 0.5 + 0.5;
  let swell2 = waveField(vec2<f32>(sp.x * 0.26 - sp.y * 0.12, sp.y * 0.44 + sp.x * 0.10), t * 0.58 + 2.1) * 0.5 + 0.5;
  let drift = sin(sp.x * 0.0038 - t * 0.20 + cos(sp.y * 0.0078 + t * 0.13) * 1.25) * 0.5 + 0.5;
  let washMix = clamp(0.36 + swell * 0.30 + swell2 * 0.16 + drift * 0.18, 0.0, 1.0);
  var col = mix(waterUniforms.uDeepColor.rgb, waterUniforms.uWaterColor.rgb, washMix);

  let waterLuma = dot(waterUniforms.uWaterColor.rgb, vec3<f32>(0.299, 0.587, 0.114));
  let jadeClarity = clamp((waterUniforms.uWaterColor.g - waterUniforms.uWaterColor.r) * 2.4, 0.0, 1.0) * smoothstep(0.14, 0.32, waterLuma);
  let mistCalm = max(1.0 - smoothstep(0.10, 0.28, waterUniforms.uDeepColor.a), mistBlend * 0.85);

  let clarityPool = smoothstep(0.25, 0.88, swell2) * jadeClarity;
  col += (waterUniforms.uWaterColor.rgb * 0.28 + waterUniforms.uSheenColor.rgb * 0.18) * clarityPool * (0.28 + awakening * 0.08 * daylight);

  let dappleRaw = waveField(vec2<f32>(sp.x * 0.28, sp.y * 1.05), t * 0.65) * 0.5 + 0.5;
  let dapple = smoothstep(0.38, 0.96, dappleRaw);
  let dappleWeight = mix(0.22, 0.11, mistCalm);
  let causticCol = mix(waterUniforms.uSheenColor.rgb, vec3<f32>(0.96, 0.90, 0.72), daylight * awakening * 0.32);
  col += causticCol * dapple * waterUniforms.uParams.y * dappleWeight * (1.0 + daylight * awakening * 0.35);

  let currentStrength = clamp(waterUniforms.uCurrentDir.z, 0.0, 1.0);
  if (currentStrength > 0.01) {
    let relCurrent = vec2<f32>(
      isoRelCam.x - waterUniforms.uCurrentOrigin.x,
      (isoRelCam.y - waterUniforms.uCurrentOrigin.y) / 0.58
    );
    let cDir = waterUniforms.uCurrentDir.xy;
    let cPerp = vec2<f32>(-cDir.y, cDir.x);
    let cAlong = dot(relCurrent, cDir);
    let cAcross = dot(relCurrent, cPerp);
    let maxLen = max(waterUniforms.uCurrentOrigin.z, 120.0);

    let startFade = smoothstep(0.0, 56.0, cAlong);
    let endFade = 1.0 - smoothstep(maxLen * 0.72, maxLen + 24.0, cAlong);
    let halfW = 38.0 + max(0.0, cAlong) * 0.08;
    let lateral = exp(-(cAcross * cAcross) / (halfW * halfW * 1.35));
    let corridorMask = startFade * endFade * lateral;

    if (corridorMask > 0.005) {
      let wash = smoothstep(0.18, 0.52, corridorMask);
      col = mix(col, mix(waterUniforms.uWaterColor.rgb * 1.18, waterUniforms.uSheenColor.rgb, 0.22), wash * 0.11 * currentStrength);

      let l1 = inkCurrentLine(cAlong, cAcross, -19.0, 128.0, 0.24, timeSec, 1.3);
      let l2 = inkCurrentLine(cAlong, cAcross,   0.0, 142.0, 0.28, timeSec, 2.9);
      let l3 = inkCurrentLine(cAlong, cAcross,  20.0, 122.0, 0.23, timeSec, 4.7);
      let lines = clamp(l1 + l2 + l3, 0.0, 1.0);

      let inkCurrentCol = mix(waterUniforms.uSheenColor.rgb, vec3<f32>(0.92, 0.87, 0.74), 0.28);
      col = mix(col, inkCurrentCol, lines * corridorMask * currentStrength * 0.30);
    }
  }

  let uv = clamp(fragPx / max(waterUniforms.uResolution.xy, vec2<f32>(1.0, 1.0)), vec2<f32>(0.0, 0.0), vec2<f32>(1.0, 1.0));

  if (breezeBlend > 0.01) {
    let bandX = sp.x * 0.0022 - t * 0.42;
    let bandY = sp.y * 0.0085 + sin(bandX * 0.7) * 0.45;
    let wisp = smoothstep(0.42, 0.90, (sin(bandX + cos(bandY) * 1.3) * 0.5 + 0.5) * (0.55 + 0.45 * sin(bandY * 1.6)));
    let breezeVis = breezeBlend * wisp * exp(-uv.y * 1.65) * 0.11;
    col = mix(col, mix(waterUniforms.uSkyColor.rgb, vec3<f32>(0.95, 0.97, 0.94), 0.38), breezeVis);
  }

  let mistVeil = exp(-uv.y * 3.8) * mistCalm * 0.065 + exp(-uv.y * 2.2) * mistBlend * 0.14;
  col = mix(col, mix(waterUniforms.uSheenColor.rgb, vec3<f32>(0.76, 0.81, 0.84), mistBlend), clamp(mistVeil, 0.0, 0.28));

  if (rainBlend > 0.01) {
    let stormSlate = vec3<f32>(0.08, 0.11, 0.15);
    col = mix(col, stormSlate, rainBlend * (0.28 + exp(-uv.y * 2.6) * 0.14));
  }

  let veilStrength = smoothstep(0.1, 0.85, daylight) * (1.0 - awakening);
  if (veilStrength > 0.005) {
    let luma = dot(col, vec3<f32>(0.299, 0.587, 0.114));
    let overcast = mix(vec3<f32>(luma, luma, luma), vec3<f32>(0.20, 0.27, 0.31), 0.36);
    col = mix(col, overcast * 0.90, veilStrength * 0.58);
  }
  if (daylight > 0.1 && awakening > 0.05) {
    let sunBreak = smoothstep(0.1, 0.9, daylight) * awakening * smoothstep(0.32, 0.92, swell) * exp(-uv.y * 1.9);
    col += vec3<f32>(0.05, 0.08, 0.04) * sunBreak * 0.55;
  }

  let depthFade = smoothstep(0.08, 1.0, uv.y);
  col = mix(col, waterUniforms.uDeepColor.rgb, depthFade * mix(0.26, 0.20, jadeClarity));

  let ambientStroke = flatInkWaveStroke(worldPos, vec2<f32>(148.0, 92.0), timeSec);
  col = mix(col, waterUniforms.uSheenColor.rgb, ambientStroke * (1.0 - rainBlend * 0.45));

  let weatherDamp = (1.0 - rainBlend * 0.68) * (1.0 - mistBlend * 0.38);
  if (weatherDamp > 0.02) {
    let gp = worldPos + vec2<f32>(sin(worldPos.y * 0.01 + t * 0.3) * 8.0, 0.0);
    let gA = flatInkGlint(gp, vec2<f32>(176.0, 92.0), timeSec, 0.78);
    let gB = flatInkGlint(gp + vec2<f32>(88.0, 46.0), vec2<f32>(228.0, 118.0), timeSec * 0.85 + 1.9, 0.82);
    let glint = clamp(gA * 0.85 + gB * 0.68, 0.0, 1.0);

    let timeVis = mix(0.32, 1.0, daylight);
    let glintCol = mix(waterUniforms.uSheenColor.rgb, vec3<f32>(0.98, 0.95, 0.84), 0.55 + daylight * 0.38);
    col = mix(col, glintCol, clamp(glint * 0.52 * timeVis * weatherDamp, 0.0, 0.6));
  }

  let bellGlints = clamp(
    evalBellWave(isoRelCam, waterUniforms.uBellWave0, waterUniforms.uBellDir0) +
      evalBellWave(isoRelCam, waterUniforms.uBellWave1, waterUniforms.uBellDir1),
    0.0,
    1.0
  );
  if (bellGlints > 0.004) {
    let bellCol = mix(waterUniforms.uSheenColor.rgb, vec3<f32>(0.98, 0.92, 0.72), 0.68);
    col = mix(col, bellCol, bellGlints * 0.82);
  }

  return vec4<f32>(col + _src.rgb * 0.0, 1.0);
}
`;

function createEmptyBellSlot(): BellWaveSlot {
  return {
    timer: 0,
    originX: 0,
    originY: 0,
    dirX: 1,
    dirZ: 0,
    targetDist: 0,
    directional: false,
  };
}

/**
 * Lightweight dual WebGPU (WGSL) + WebGL2 (GLSL) animated water surface filter.
 * Owns Stillwater's flat watercolor pond washes, ambient arched wave strokes,
 * post-veil sunlit glints, 2-slot overlapping GPU Water Bell waves, and optional
 * decoupled water-current bands.
 */
export class WaterSurfaceFilter extends Filter {
  private mistBlend = 0;
  private rainBlend = 0;
  private breezeBlend = 0;
  private awakeningBlend = 1;
  private daylightBlend = 0;
  private currentStrengthBlend = 0;
  private lastTimeSec: number | null = null;
  private lastGuidance: WaterGuidanceInput | null = null;
  private nextBellSlot = 0;
  private readonly bellSlots: [BellWaveSlot, BellWaveSlot] = [
    createEmptyBellSlot(),
    createEmptyBellSlot(),
  ];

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
          uBellWave0: { value: new Float32Array([0, 0, 0, 0]), type: 'vec4<f32>' },
          uBellDir0: { value: new Float32Array([1, 0, 0, 0]), type: 'vec4<f32>' },
          uBellWave1: { value: new Float32Array([0, 0, 0, 0]), type: 'vec4<f32>' },
          uBellDir1: { value: new Float32Array([1, 0, 0, 0]), type: 'vec4<f32>' },
          uCurrentOrigin: { value: new Float32Array([0, 0, 0, 0]), type: 'vec4<f32>' },
          uCurrentDir: { value: new Float32Array([1, 0, 0, 0]), type: 'vec4<f32>' },
        }),
      },
    });
  }

  /**
   * Launches an overlapping GPU Water Bell wave. Snapshots the latest guidance
   * bearing when a distant target exists, or emits a clean close-range GPU pulse
   * when near a shrine or without an active target.
   */
  public triggerBellWave(guidanceOverride?: WaterGuidanceInput | null): void {
    const g = guidanceOverride ?? this.lastGuidance;
    const slot = this.bellSlots[this.nextBellSlot];
    this.nextBellSlot = (this.nextBellSlot + 1) % 2;
    slot.timer = BELL_WAVE_DURATION_SEC;
    slot.originX = g ? g.boatIsoRelCamX : 0;
    slot.originY = g ? g.boatIsoRelCamY : 0;
    slot.dirX = g ? g.dirX : 1;
    slot.dirZ = g ? g.dirZ : 0;
    slot.targetDist = g ? g.targetDist : 0;
    slot.directional = Boolean(g && g.targetDist > 36);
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
    guidance?: WaterGuidanceInput | null,
    current?: WaterCurrentInput | null,
  ): void {
    this.lastGuidance = guidance ?? null;
    const clampedAwakening = Math.max(0, Math.min(1, awakeningRatio));
    const clampedDaylight = Math.max(0, Math.min(1, daylightAmount));
    const targetCurrentStrength = current ? Math.max(0, Math.min(1, current.strength)) : 0;

    if (this.lastTimeSec === null) {
      this.mistBlend = weather === 'mist' ? 1 : 0;
      this.rainBlend = weather === 'rain' ? 1 : 0;
      this.breezeBlend = weather === 'breeze' ? 1 : 0;
      this.awakeningBlend = clampedAwakening;
      this.daylightBlend = clampedDaylight;
      this.currentStrengthBlend = targetCurrentStrength;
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
      this.currentStrengthBlend += (targetCurrentStrength - this.currentStrengthBlend) * blendRate;
      for (const slot of this.bellSlots) {
        if (slot.timer > 0) {
          slot.timer = Math.max(0, slot.timer - dt);
        }
      }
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

    const writeBellSlot = (
      slot: BellWaveSlot,
      waveArr: Float32Array,
      dirArr: Float32Array,
    ): void => {
      const active = slot.timer > 0;
      const progress = active ? 1 - slot.timer / BELL_WAVE_DURATION_SEC : 0;
      const alpha = active ? Math.sin(progress * Math.PI) * (1 - progress * 0.18) : 0;
      waveArr[0] = guidance ? guidance.boatIsoRelCamX : slot.originX;
      waveArr[1] = guidance ? guidance.boatIsoRelCamY : slot.originY;
      waveArr[2] = slot.targetDist;
      waveArr[3] = progress;
      dirArr[0] = slot.dirX;
      dirArr[1] = slot.dirZ;
      dirArr[2] = slot.directional ? 1 : 0;
      dirArr[3] = alpha;
    };

    writeBellSlot(this.bellSlots[0], u.uBellWave0 as Float32Array, u.uBellDir0 as Float32Array);
    writeBellSlot(this.bellSlots[1], u.uBellWave1 as Float32Array, u.uBellDir1 as Float32Array);

    const co = u.uCurrentOrigin as Float32Array;
    co[0] = current ? current.originIsoRelCamX : 0;
    co[1] = current ? current.originIsoRelCamY : 0;
    co[2] = current ? current.length : 0;
    co[3] = 0;

    const cd = u.uCurrentDir as Float32Array;
    cd[0] = current ? current.dirX : 1;
    cd[1] = current ? current.dirZ : 0;
    cd[2] = this.currentStrengthBlend;
    cd[3] = 0;
  }
}
