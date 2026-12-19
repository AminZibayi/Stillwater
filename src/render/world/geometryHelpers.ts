import type { Graphics } from 'pixi.js';

export function traceSmoothClosedLoop(g: Graphics, pts: { x: number; y: number }[]): void {
  const n = pts.length;
  if (n < 3) return;
  const firstMidX = (pts[n - 1].x + pts[0].x) * 0.5;
  const firstMidY = (pts[n - 1].y + pts[0].y) * 0.5;
  g.moveTo(firstMidX, firstMidY);
  for (let i = 0; i < n; i++) {
    const next = pts[(i + 1) % n];
    const midX = (pts[i].x + next.x) * 0.5;
    const midY = (pts[i].y + next.y) * 0.5;
    g.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
  }
  g.closePath();
}
