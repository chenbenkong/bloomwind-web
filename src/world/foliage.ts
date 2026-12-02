import * as THREE from 'three';
import { buildGrassMaterial } from '../shaders/valley_grass';
import type { WorldData } from './worlddata';
import { sampleHeight, WORLD_SIZE, GRID_ORIGIN, GRID_SPACING } from './worlddata';

export interface Quality { grass: number; trees: number; rocks: number }

function rng(seed: number) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

/**
 * A clump of long thin blades, shaped the way art/build_valley_grass.py packs
 * one: each vertex knows its blade's root (uv2), which way the blade leans
 * (color.g) and how far it is from the blade's middle line (color.b). The
 * shader turns the ribbon square to the camera and bends it in the wind.
 */
function makeBladeGeometry(blades = 26): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const uv2: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const SEGS = 3;
  let v = 0;

  for (let b = 0; b < blades; b++) {
    const r = ((b * 9301 + 49297) % 233280) / 233280;
    const r2 = ((b * 4801 + 9973) % 104729) / 104729;
    // Blades stand up rather than fanning out: a small lean over most of the
    // height, the tip curling only in the last third, and a tip that tapers to
    // nothing so a clump reads as grass and not as a flat green rosette.
    const ang = r * Math.PI * 2;
    const lean = 0.05 + r2 * 0.16;
    const height = 0.42 + r * 0.30;
    const rootW = 0.016 + r2 * 0.010;
    const dx = Math.cos(ang), dz = Math.sin(ang);
    const rootX = (r - 0.5) * 0.20, rootZ = (r2 - 0.5) * 0.20;
    const bladeShade = r2;
    const start = v;

    for (let s = 0; s <= SEGS; s++) {
      const t = s / SEGS;
      const w = rootW * (1 - t * t * 0.98);
      const arc = lean * t * t * t;
      const cx = rootX + dx * arc, cz = rootZ + dz * arc, cy = height * t;
      const px = -dz * w, pz = dx * w;
      for (let side = 0; side < 2; side++) {
        pos.push(cx + (side ? px : -px), cy, cz + (side ? pz : -pz));
        uv.push(side, t);
        uv2.push(rootX, rootZ);
        col.push(bladeShade, ang / (Math.PI * 2), side, r);
        v++;
      }
      if (s < SEGS) {
        const a = start + s * 2;
        idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
      }
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('uv2', new THREE.Float32BufferAttribute(uv2, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function scatter(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  count: number,
  seed: number,
  place: (r: () => number) => { x: number; z: number; s: number; ry: number },
  data: WorldData,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const r = rng(seed);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const p = place(r);
    const y = sampleHeight(data, p.x, p.z);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.ry);
    v.set(p.x, y, p.z);
    sc.setScalar(p.s);
    m.compose(v, q, sc);
    mesh.setMatrixAt(i, m);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  return mesh;
}

export function buildFoliage(q: Quality, data: WorldData): {
  group: THREE.Group;
  grassUniforms: Record<string, { value: unknown }>[];
} {
  const group = new THREE.Group();
  group.name = 'foliage';
  const uniforms: Record<string, { value: unknown }>[] = [];

  // Grass, drawn by the ported valley_grass.gdshader on the real ground.
  const { material, uniforms: gu } = buildGrassMaterial(
    data.heights, data.heightsSmooth, data.groundMask, data.groundMask,
    data.detailMap, data.wearMap, false,
  );
  gu.grid_origin = { value: [GRID_ORIGIN, GRID_ORIGIN] };
  gu.grid_spacing = { value: GRID_SPACING };
  gu.cell = { value: 0.44 };
  gu.tallness = { value: [0.6, 1.35] };
  gu.patch_height = { value: 0.81 };
  gu.reach = { value: 200 };
  gu.fade_from = { value: 0.75 };
  gu.field_centre = { value: [230, 260] };
  gu.uTime = { value: 0 };

  // terrain.json places: the cottages and the bridge sit round (230, 260).
  // Grass reads as a meadow only when it is dense, so it is packed into a
  // tight ring round the rider's ground rather than smeared over the valley:
  // the same 40k clumps over 900 m would be one blade every 64 m^2.
  const CX = 230, CZ = 260;
  const radius = 120;
  const grass = scatter(makeBladeGeometry(26), material, q.grass, 1337, (r) => {
    const a = r() * Math.PI * 2;
    const rad = Math.sqrt(r()) * radius;
    return { x: CX + Math.cos(a) * rad, z: CZ + Math.sin(a) * rad, s: 1.0, ry: r() * 6.283 };
  }, data);
  group.add(grass);
  uniforms.push(gu as unknown as Record<string, { value: unknown }>);

  // Trees: a tapered canopy over a trunk, scattered on the slopes.
  const canopy = new THREE.ConeGeometry(1.6, 5.2, 6, 1);
  canopy.translate(0, 3.4, 0);
  const trunk = new THREE.CylinderGeometry(0.28, 0.36, 2.6, 5);
  trunk.translate(0, 1.3, 0);
  const merged = mergeGeometries([canopy, trunk]);
  const treeMat = new THREE.MeshLambertMaterial({ color: 0x5b7a3a });
  const trees = scatter(merged, treeMat, 0, 99, (r) => {
    const a = r() * Math.PI * 2;
    const rad = 300 + r() * 1400;
    return { x: CX + Math.cos(a) * rad, z: CZ + Math.sin(a) * rad, s: 0.7 + r() * 1.6, ry: r() * 6.283 };
  }, data);
  group.add(trees);

  // Rocks: low, wide stones on the meadow.
  const rockGeo = new THREE.DodecahedronGeometry(1.1, 0);
  rockGeo.scale(1.0, 0.62, 0.85);
  const rockMat = new THREE.MeshLambertMaterial({ color: 0x8a8278 });
  const rocks = scatter(rockGeo, rockMat, 0, 555, (r) => {
    const a = r() * Math.PI * 2;
    const rad = Math.sqrt(r()) * radius;
    return { x: CX + Math.cos(a) * rad, z: CZ + Math.sin(a) * rad, s: 0.5 + r() * 1.4, ry: r() * 6.283 };
  }, data);
  group.add(rocks);

  return { group, grassUniforms: uniforms };
}

function mergeGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [], norm: number[] = [], idx: number[] = [];
  let off = 0;
  for (const g of geos) {
    const p = g.attributes.position.array as ArrayLike<number>;
    const n = g.attributes.normal.array as ArrayLike<number>;
    for (let i = 0; i < p.length; i++) pos.push(p[i]);
    for (let i = 0; i < n.length; i++) norm.push(n[i]);
    const gi = g.index;
    if (gi) for (let i = 0; i < gi.count; i++) idx.push(gi.getX(i) + off);
    else for (let i = 0; i < p.length / 3; i++) idx.push(i + off);
    off += p.length / 3;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  out.setIndex(idx);
  return out;
}
