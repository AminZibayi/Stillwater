import { describe, expect, it } from 'vitest';
import skySrc from '../render/shaders/skyShader.ts?raw';
import waterSrc from '../render/shaders/waterShader.ts?raw';

function extractGlslCustomUniforms(src: string): string[] {
  const frag = src.split('const GL_FRAG =')[1]?.split('`;')[0] ?? '';
  const matches = frag.matchAll(/uniform\s+(?:highp\s+|mediump\s+|lowp\s+)?vec4\s+(\w+)\s*;/g);
  return [...matches]
    .map((m) => m[1])
    .filter((name) => name !== 'uInputSize' && name !== 'uOutputFrame' && name !== 'uOutputTexture')
    .sort();
}

function extractWgslStructFields(src: string, structName: string): string[] {
  const re = new RegExp(`struct\\s+${structName}\\s*\\{([\\s\\S]*?)\\}`);
  const body = src.match(re)?.[1] ?? '';
  const matches = body.matchAll(/(\w+)\s*:\s*vec4<f32>/g);
  return [...matches].map((m) => m[1]).sort();
}

describe('Shader GLSL <-> WGSL uniform contract', () => {
  it('waterShader GLSL custom uniforms match WGSL WaterUniforms struct', () => {
    const glsl = extractGlslCustomUniforms(waterSrc);
    const wgsl = extractWgslStructFields(waterSrc, 'WaterUniforms');
    expect(glsl.length).toBeGreaterThan(0);
    expect(wgsl).toEqual(glsl);
  });

  it('pins: skyShader uResolution and waterShader waveField declare highp precision', () => {
    expect(skySrc).toContain('uniform highp vec4 uResolution;');
    expect(waterSrc).toContain('highp float waveField(highp vec2 p, highp float t)');
  });

  it('skyShader GLSL custom uniforms match WGSL SkyUniforms struct', () => {
    const glsl = extractGlslCustomUniforms(skySrc);
    const wgsl = extractWgslStructFields(skySrc, 'SkyUniforms');
    expect(glsl.length).toBeGreaterThan(0);
    expect(wgsl).toEqual(glsl);
  });
});
