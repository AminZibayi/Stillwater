/**
 * Single source of truth for Stillwater's top horizon crest curve and responsive sky canopy height.
 * Shared by World.renderHorizonLine (hand-inked cream line + distant reed/grass tufts)
 * and SkyCanopyFilter (GPU alpha clip uniforms) so they can never drift.
 */
export const HORIZON_CREST = {
  /** Default baseline horizon Y (px) when no viewport height is supplied. */
  baseY: 112,
  /** Responsive sky canopy bounds (px) scaled to viewport height. */
  minBaseY: 78,
  maxBaseY: 148,
  viewportRatio: 0.145,
  parallax: 0.14,
  freq1: 0.0046,
  amp1: 8.5,
  freq2: 0.0125,
  phase2: 1.4,
  amp2: 3.6,
  freq3: 0.0022,
  amp3: 4.4,
  /** Max curve amplitude (16.5px) + 4.5px AA headroom below the baseline. */
  crestHeadroomPx: 21,
  /** Default sprite height matching the default baseY + headroom. */
  spriteHeightPx: 133,
} as const;

/** Computes a responsive horizon baseline Y (px) proportional to viewport height. */
export function getHorizonBaseY(viewH?: number): number {
  if (typeof viewH !== 'number' || !Number.isFinite(viewH) || viewH <= 0) {
    return HORIZON_CREST.baseY;
  }
  const scaled = Math.round(viewH * HORIZON_CREST.viewportRatio);
  return Math.max(HORIZON_CREST.minBaseY, Math.min(HORIZON_CREST.maxBaseY, scaled));
}

/** Computes the sky canopy sprite height (px), including crest amplitude and AA headroom. */
export function getSkySpriteHeightPx(viewH?: number): number {
  return getHorizonBaseY(viewH) + HORIZON_CREST.crestHeadroomPx;
}

export function sampleHorizonY(
  screenX: number,
  camX: number,
  baseY: number = HORIZON_CREST.baseY,
): number {
  const wx = screenX + camX * HORIZON_CREST.parallax;
  return (
    baseY +
    Math.sin(wx * HORIZON_CREST.freq1) * HORIZON_CREST.amp1 +
    Math.sin(wx * HORIZON_CREST.freq2 + HORIZON_CREST.phase2) * HORIZON_CREST.amp2 +
    Math.cos(wx * HORIZON_CREST.freq3) * HORIZON_CREST.amp3
  );
}
