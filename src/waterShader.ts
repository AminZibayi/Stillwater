import { Filter, GlProgram, GpuProgram, UniformGroup } from 'pixi.js';
import type { RGB, WaterShaderParams } from './theme';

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
uniform sampler2D uTexture;

float waveField(vec2 p, float t) {
  float w1 = sin(p.x * 0.011 + t * 0.55 + cos(p.y * 0.016 - t * 0.31) * 1.4);
  float w2 = cos(p.y * 0.022 - t * 0.42 + sin(p.x * 0.014 + t * 0.27) * 1.1);
  return (w1 + w2) * 0.5;
}

void main(void) {
  vec4 _src = texture(uTexture, vTextureCoord);
  vec2 fragPx = vTextureCoord * uResolution.xy;
  float zoom = max(uParams.w, 0.25);
  vec2 worldPos = (fragPx - uResolution.xy * 0.5) / zoom + uResolution.zw;
  float t = uWaterColor.a * uDeepColor.a;
  float scale = uParams.x;

  vec2 sp = worldPos * scale;
  // Soft, broad organic watercolor depth swells (no sharp grid/web lines!)
  float swell = waveField(sp * 0.55, t) * 0.5 + 0.5;
  float drift = sin(sp.x * 0.0045 - t * 0.22 + cos(sp.y * 0.009 + t * 0.14) * 1.2) * 0.5 + 0.5;
  vec3 col = mix(uDeepColor.rgb, uWaterColor.rgb, 0.42 + swell * 0.38 + drift * 0.2);

  // Delicate broad horizontal dappled water light (very soft, low-contrast)
  float dapple = smoothstep(0.35, 0.95, waveField(vec2(sp.x * 0.32, sp.y * 1.15), t * 0.7) * 0.5 + 0.5);
  col += uSheenColor.rgb * dapple * uParams.y * 0.22;

  // Soft horizontal moonlight / dawn / dusk reflection band right below upper shoreline
  vec2 uv = clamp(fragPx / max(uResolution.xy, vec2(1.0)), 0.0, 1.0);
  float bandDist = abs(uv.y - uParams.z);
  float band = exp(-bandDist * bandDist * 26.0);
  float shimmer = 0.65 + 0.35 * sin(worldPos.x * 0.011 + t * 0.9 + sin(worldPos.y * 0.03 - t * 0.5) * 1.1);
  col += uSheenColor.rgb * band * shimmer * uSheenColor.a * 0.45;

  // Gentle vertical depth darkening toward bottom edge
  float depthFade = smoothstep(0.08, 1.0, uv.y);
  col = mix(col, uDeepColor.rgb, depthFade * 0.26);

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
  let w1 = sin(p.x * 0.011 + t * 0.55 + cos(p.y * 0.016 - t * 0.31) * 1.4);
  let w2 = cos(p.y * 0.022 - t * 0.42 + sin(p.x * 0.014 + t * 0.27) * 1.1);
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

  let sp = worldPos * scale;
  // Soft, broad organic watercolor depth swells (no sharp grid/web lines!)
  let swell = waveField(sp * 0.55, t) * 0.5 + 0.5;
  let drift = sin(sp.x * 0.0045 - t * 0.22 + cos(sp.y * 0.009 + t * 0.14) * 1.2) * 0.5 + 0.5;
  var col = mix(waterUniforms.uDeepColor.rgb, waterUniforms.uWaterColor.rgb, 0.42 + swell * 0.38 + drift * 0.2);

  // Delicate broad horizontal dappled water light (very soft, low-contrast)
  let dapple = smoothstep(0.35, 0.95, waveField(vec2<f32>(sp.x * 0.32, sp.y * 1.15), t * 0.7) * 0.5 + 0.5);
  col += waterUniforms.uSheenColor.rgb * dapple * waterUniforms.uParams.y * 0.22;

  // Soft horizontal moonlight / dawn / dusk reflection band right below upper shoreline
  let uv = clamp(fragPx / max(waterUniforms.uResolution.xy, vec2<f32>(1.0, 1.0)), vec2<f32>(0.0, 0.0), vec2<f32>(1.0, 1.0));
  let bandDist = abs(uv.y - waterUniforms.uParams.z);
  let band = exp(-bandDist * bandDist * 26.0);
  let shimmer = 0.65 + 0.35 * sin(worldPos.x * 0.011 + t * 0.9 + sin(worldPos.y * 0.03 - t * 0.5) * 1.1);
  col += waterUniforms.uSheenColor.rgb * band * shimmer * waterUniforms.uSheenColor.a * 0.45;

  // Gentle vertical depth darkening toward bottom edge
  let depthFade = smoothstep(0.08, 1.0, uv.y);
  col = mix(col, waterUniforms.uDeepColor.rgb, depthFade * 0.26);

  return vec4<f32>(col + _src.rgb * 0.0, 1.0);
}
`;

/**
 * Lightweight dual WebGPU (WGSL) + WebGL2 (GLSL) animated water surface filter.
 * Renders scrolling swells, subtle caustic interference, and theme-tuned horizon sheen
 * strictly on a background sprite behind worldRoot so crisp ink strokes stay untouched.
 */
export class WaterSurfaceFilter extends Filter {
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
  ): void {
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
  }
}
