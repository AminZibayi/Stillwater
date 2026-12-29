export interface PaperSheetSnapshotRequest {
  sheetEl: HTMLElement | null;
  width: number;
  height: number;
  kicker?: string;
  title?: string;
  body?: string;
  backgroundImage?: HTMLImageElement | null;
  previewImage?: HTMLImageElement | null;
  previewSvg?: SVGElement | null;
  maxDimension?: number;
}

export interface PaperSheetTextures {
  front: HTMLCanvasElement;
  back: HTMLCanvasElement;
  width: number;
  height: number;
}

const DEFAULT_MAX_DIMENSION = 640;
let cachedBackWashiCanvas: HTMLCanvasElement | null = null;

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

function getBackWashiBase(width: number, height: number): HTMLCanvasElement {
  if (
    cachedBackWashiCanvas &&
    cachedBackWashiCanvas.width === width &&
    cachedBackWashiCanvas.height === height
  ) {
    return cachedBackWashiCanvas;
  }
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#e6d8bd');
    grad.addColorStop(0.55, '#dfd0b2');
    grad.addColorStop(1, '#d5c29f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Subtle horizontal laid-paper rib lines
    ctx.strokeStyle = 'rgba(130, 108, 76, 0.08)';
    ctx.lineWidth = 1;
    for (let y = 6; y < height; y += 8) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Sparse delicate mulberry fiber wisps
    ctx.strokeStyle = 'rgba(148, 124, 88, 0.14)';
    for (let i = 0; i < 42; i++) {
      const fx = (((Math.sin(i * 91.3 + 1.7) * 43758.5453) % 1) + 1) % 1;
      const fy = (((Math.sin(i * 47.9 + 5.1) * 24634.6345) % 1) + 1) % 1;
      const angle = ((Math.sin(i * 17.1) * 19384.2) % 1) * Math.PI;
      const len = 8 + (i % 5) * 4;
      const x0 = fx * width;
      const y0 = fy * height;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x0 + Math.cos(angle) * len, y0 + Math.sin(angle) * len);
      ctx.stroke();
    }
  }
  cachedBackWashiCanvas = canvas;
  return canvas;
}

function drawProceduralParchment(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const grad = ctx.createRadialGradient(
    w * 0.42,
    h * 0.34,
    w * 0.08,
    w * 0.5,
    h * 0.5,
    Math.max(w, h) * 0.72,
  );
  grad.addColorStop(0, '#f7f0e0');
  grad.addColorStop(0.7, '#efe4cb');
  grad.addColorStop(1, '#e1d1b1');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle botanical mulberry fibers
  ctx.strokeStyle = 'rgba(154, 130, 96, 0.11)';
  ctx.lineWidth = 0.85;
  for (let i = 0; i < 36; i++) {
    const fx = (((Math.sin(i * 73.1 + 3.2) * 43758.5453) % 1) + 1) % 1;
    const fy = (((Math.sin(i * 39.7 + 9.4) * 24634.6345) % 1) + 1) % 1;
    const angle = ((Math.sin(i * 13.7) * 12345.6) % 1) * Math.PI;
    const len = 6 + (i % 4) * 5;
    ctx.beginPath();
    ctx.moveTo(fx * w, fy * h);
    ctx.lineTo(fx * w + Math.cos(angle) * len, fy * h + Math.sin(angle) * len);
    ctx.stroke();
  }
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let line = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${line} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
    } else {
      lines.push(line);
      line = words[i];
      if (lines.length >= maxLines - 1) break;
    }
  }
  lines.push(line);
  return lines.slice(0, maxLines);
}

function isImageDrawable(img: HTMLImageElement | null | undefined): img is HTMLImageElement {
  return Boolean(img?.complete && img.naturalWidth > 0 && img.naturalHeight > 0);
}

function getElementDirection(el: HTMLElement | null): 'ltr' | 'rtl' {
  if (!el || typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') {
    return 'ltr';
  }
  const dir = window.getComputedStyle(el).direction;
  return dir === 'rtl' ? 'rtl' : 'ltr';
}

/**
 * Captures the active bottle letter or journal reveal sheet into paired front/back Canvas2D
 * textures sized within `maxDimension` (default `640px`). Never throws; degrades gracefully
 * to styled procedural parchment with the sheet's title if image/SVG rasterization fails.
 */
export function capturePaperSheetTextures(req: PaperSheetSnapshotRequest): PaperSheetTextures {
  const maxDim = Math.max(128, req.maxDimension ?? DEFAULT_MAX_DIMENSION);
  const srcW = Math.max(1, req.width || 360);
  const srcH = Math.max(1, req.height || 460);
  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const w = Math.max(64, Math.round(srcW * scale));
  const h = Math.max(64, Math.round(srcH * scale));

  const front = createCanvas(w, h);
  const back = createCanvas(w, h);
  const fCtx = front.getContext('2d');
  const bCtx = back.getContext('2d');

  if (fCtx) {
    drawProceduralParchment(fCtx, w, h);

    if (isImageDrawable(req.backgroundImage)) {
      try {
        fCtx.drawImage(req.backgroundImage, 0, 0, w, h);
      } catch {
        // Fallback already painted beneath.
      }
    }

    // Hairline botanical frame
    const inset = Math.round(Math.min(w, h) * 0.045);
    fCtx.strokeStyle = 'rgba(138, 114, 80, 0.28)';
    fCtx.lineWidth = Math.max(1, scale * 1.2);
    fCtx.strokeRect(inset, inset, w - inset * 2, h - inset * 2);

    const dir = getElementDirection(req.sheetEl);
    const padX = Math.round(w * 0.1);
    const contentW = w - padX * 2;
    const textX = dir === 'rtl' ? w - padX : padX;
    fCtx.textAlign = dir === 'rtl' ? 'right' : 'left';
    fCtx.textBaseline = 'top';

    let cursorY = Math.round(h * 0.1);
    if (req.kicker) {
      fCtx.fillStyle = 'rgba(92, 74, 52, 0.72)';
      fCtx.font = `600 ${Math.max(10, Math.round(12 * scale))}px system-ui, sans-serif`;
      fCtx.fillText(req.kicker.toUpperCase(), textX, cursorY, contentW);
      cursorY += Math.round(22 * scale);
    }

    if (req.title) {
      fCtx.fillStyle = '#241c14';
      fCtx.font = `500 ${Math.max(16, Math.round(28 * scale))}px Georgia, serif`;
      const titleLines = wrapTextLines(fCtx, req.title, contentW, 2);
      for (const line of titleLines) {
        fCtx.fillText(line, textX, cursorY, contentW);
        cursorY += Math.round(32 * scale);
      }
      cursorY += Math.round(10 * scale);
    }

    // Optional preview artwork (circular medallion image or chart preview)
    const maxPreviewH = Math.round(h * 0.42);
    if (isImageDrawable(req.previewImage) && maxPreviewH > 40) {
      try {
        const aspect = req.previewImage.naturalWidth / Math.max(1, req.previewImage.naturalHeight);
        let drawH = maxPreviewH;
        let drawW = Math.round(drawH * aspect);
        if (drawW > contentW) {
          drawW = contentW;
          drawH = Math.round(drawW / Math.max(0.1, aspect));
        }
        const drawX = Math.round((w - drawW) * 0.5);
        fCtx.save();
        fCtx.globalCompositeOperation = 'multiply';
        fCtx.drawImage(req.previewImage, drawX, cursorY, drawW, drawH);
        fCtx.restore();
        cursorY += drawH + Math.round(16 * scale);
      } catch {
        // Ignore preview rasterization failure and keep text parchment clean.
      }
    }

    if (req.body && cursorY < h - inset - 24) {
      fCtx.fillStyle = 'rgba(42, 34, 24, 0.86)';
      fCtx.font = `400 ${Math.max(11, Math.round(15 * scale))}px Georgia, serif`;
      const lines = wrapTextLines(fCtx, req.body, contentW, 6);
      for (const line of lines) {
        if (cursorY > h - inset - 20) break;
        fCtx.fillText(line, textX, cursorY, contentW);
        cursorY += Math.round(22 * scale);
      }
    }
  }

  if (bCtx) {
    try {
      bCtx.drawImage(getBackWashiBase(w, h), 0, 0, w, h);
      // Faint 6% mirrored bleed-through so 180° folds read organically in 3D
      bCtx.save();
      bCtx.globalAlpha = 0.06;
      bCtx.translate(w, 0);
      bCtx.scale(-1, 1);
      bCtx.drawImage(front, 0, 0, w, h);
      bCtx.restore();
    } catch {
      bCtx.fillStyle = '#dfd0b2';
      bCtx.fillRect(0, 0, w, h);
    }
  }

  return { front, back, width: w, height: h };
}
