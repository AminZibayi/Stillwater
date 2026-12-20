export const ISO_SQUASH = 0.58;
export const CHUNK_SIZE = 940;

export interface IsoPoint {
  x: number;
  y: number;
}

export interface WorldPoint {
  x: number;
  z: number;
}

/** Zero-allocation isometric projection for hot render/VFX loops. */
export function worldToIsoInto(wx: number, wz: number, out: IsoPoint): IsoPoint {
  out.x = wx;
  out.y = wz * ISO_SQUASH;
  return out;
}

/** Zero-allocation inverse isometric projection. */
export function isoToWorldInto(ix: number, iy: number, out: WorldPoint): WorldPoint {
  out.x = ix;
  out.z = iy / ISO_SQUASH;
  return out;
}

export function worldToIso(wx: number, wz: number): IsoPoint {
  return { x: wx, y: wz * ISO_SQUASH };
}

export function isoToWorld(ix: number, iy: number): WorldPoint {
  return { x: ix, z: iy / ISO_SQUASH };
}
