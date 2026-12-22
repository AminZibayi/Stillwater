/**
 * Single source of truth for Stillwater's top horizon crest curve.
 * Shared by World.renderHorizonLine (hand-inked cream line + grass tufts)
 * and SkyCanopyFilter (GPU alpha clip uniforms) so they can never drift.
 */
export const HORIZON_CREST = {
  baseY: 22,
  parallax: 0.14,
  freq1: 0.0055,
  amp1: 6.5,
  freq2: 0.014,
  phase2: 1.4,
  amp2: 2.8,
  freq3: 0.0026,
  amp3: 3.5,
  /** 22px baseline + 12.8px max curve amplitude + 3.2px AA headroom. */
  spriteHeightPx: 38,
} as const;

export function sampleHorizonY(screenX: number, camX: number): number {
  const wx = screenX + camX * HORIZON_CREST.parallax;
  return (
    HORIZON_CREST.baseY +
    Math.sin(wx * HORIZON_CREST.freq1) * HORIZON_CREST.amp1 +
    Math.sin(wx * HORIZON_CREST.freq2 + HORIZON_CREST.phase2) * HORIZON_CREST.amp2 +
    Math.cos(wx * HORIZON_CREST.freq3) * HORIZON_CREST.amp3
  );
}
