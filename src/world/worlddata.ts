import * as THREE from 'three';

/**
 * Loads the original Bloomwind world data extracted from Bloomwind.exe:
 * the baked height field, the 2.5 m ground mask and the 1 m fine detail map,
 * plus the 16 imported models. Sizes are the originals' — see README.
 */

export interface WorldData {
  heights: THREE.DataTexture;
  heightsSmooth: THREE.DataTexture;
  groundMask: THREE.DataTexture;
  detailMap: THREE.DataTexture;
  wearMap: THREE.DataTexture;
  heightField: Float32Array;
  heightSide: number;
}

const BASE = import.meta.env.BASE_URL;

// The height field is the game's own 1601x1601: its spacing (2.5 m) and
// origin only line up at that size.
export const HEIGHT_SIDE = 1601;
export const HEIGHT_ORIGINAL_SIDE = 1601;
/** The game's grid origin (terrain.json): the world starts here, not centred. */
export const GRID_ORIGIN = -2000;
/** The game grid: 1601 samples 2.5 m apart. Downsampling keeps the spacing. */
export const GRID_SPACING = 2.5;
export const GROUND_SIDE = 1601;
export const DETAIL_SIDE = 2201;
/** World size the data covers (metres), matching ValleyTerrain. */
export const WORLD_SIZE = 4000;  // 1601 samples x 2.5 m, from terrain.json

async function fetchBinary(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error('fetch failed: ' + url + ' ' + res.status);
  return res.arrayBuffer();
}

function makeFloatTexture(data: Float32Array, side: number, linear: boolean): THREE.DataTexture {
  const tex = new (THREE.DataTexture as any)(data, side, side, THREE.RedFormat, THREE.FloatType);
  tex.minFilter = linear ? THREE.LinearFilter : THREE.NearestFilter;
  tex.magFilter = linear ? THREE.LinearFilter : THREE.NearestFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

function makeByteTexture(data: Uint8Array, side: number, mip: boolean): THREE.DataTexture {
  const tex = new (THREE.DataTexture as any)(data, side, side, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = mip;
  tex.needsUpdate = true;
  return tex;
}

export async function loadWorldData(): Promise<WorldData> {
  const [heightBuf, groundBuf, detailBuf] = await Promise.all([
    fetchBinary(BASE + 'assets/terrain/height_r32f.bin'),
    fetchBinary(BASE + 'assets/terrain/ground_rgba.bin'),
    fetchBinary(BASE + 'assets/terrain/detail_rgba.bin'),
  ]);

  const heightField = new Float32Array(heightBuf);
  const groundBytes = new Uint8Array(groundBuf);
  const detailBytes = new Uint8Array(detailBuf);

  const heights = makeFloatTexture(heightField, HEIGHT_SIDE, false);
  const heightsSmooth = makeFloatTexture(heightField, HEIGHT_SIDE, true);
  const groundMask = makeByteTexture(groundBytes, GROUND_SIDE, false);
  const detailMap = makeByteTexture(detailBytes, DETAIL_SIDE, true);

  // No wear map in the extraction: a 1x1 zero texture keeps the shader happy.
  const wearMap = new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat, THREE.UnsignedByteType);
  wearMap.needsUpdate = true;

  return { heights, heightsSmooth, groundMask, detailMap, wearMap, heightField, heightSide: HEIGHT_SIDE };
}

/** Bilinear sample of the height field, in metres. */
export function sampleHeight(data: WorldData, x: number, z: number): number {
  const side = data.heightSide;
  // The field spans origin..origin+4000 in both axes (terrain.json).
  const SPACING = 2.5;
  const u = (x - GRID_ORIGIN) / SPACING;
  const v = (z - GRID_ORIGIN) / SPACING;
  const x0 = Math.max(0, Math.min(side - 1, Math.floor(u)));
  const z0 = Math.max(0, Math.min(side - 1, Math.floor(v)));
  const x1 = Math.min(side - 1, x0 + 1);
  const z1 = Math.min(side - 1, z0 + 1);
  const fx = u - x0, fz = v - z0;
  const f = data.heightField;
  const a = f[z0 * side + x0], b = f[z0 * side + x1];
  const c = f[z1 * side + x0], d = f[z1 * side + x1];
  return (a * (1 - fx) + b * fx) * (1 - fz) + (c * (1 - fx) + d * fx) * fz;
}
