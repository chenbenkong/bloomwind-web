import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { WorldData } from './worlddata';
import { sampleHeight } from './worlddata';

/**
 * Loads the game's imported models and places them on the valley floor.
 *
 * Each .glb is the whole part kit for one thing (the village holds a cottage,
 * fences, a bench, a well and a cart; the trees file holds eight species), so
 * the placement below picks parts out of each file and scatters them the way
 * ValleyLayout does: cottages and the bridge in the low ground round
 * (230, 260), the windmill on the rise at (-450, -190), trees and rocks over
 * the slopes, reeds along the water.
 */

const BASE = import.meta.env.BASE_URL;

export interface PropStats {
  loaded: string[];
  failed: string[];
  instances: number;
}

type Parts = Map<string, THREE.Object3D>;

async function loadParts(loader: GLTFLoader, file: string): Promise<Parts> {
  const gltf = await loader.loadAsync(BASE + 'assets/models/' + file);
  const parts: Parts = new Map();
  // Each named mesh becomes one part we can clone into the world.
  gltf.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.computeBoundingBox();
    parts.set(m.name || ('part' + parts.size), m);
  });
  return parts;
}

function pick(parts: Parts, ...names: string[]): THREE.Object3D | null {
  for (const n of names) {
    for (const [k, v] of parts) {
      if (k === n || k.startsWith(n)) return v;
    }
  }
  return null;
}

/** A tidy scale reference so imported kits read at world size. */
function prepared(src: THREE.Object3D, scale = 1): THREE.Object3D {
  const o = src.clone(true);
  o.scale.multiplyScalar(scale);
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (m.isMesh) {
      m.frustumCulled = true;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        const std = mat as THREE.MeshStandardMaterial;
        if (std && std.map) std.map.colorSpace = THREE.SRGBColorSpace;
        // The kits ship with vertex colours baked; keep them readable.
        if (std) {
          std.roughness = std.roughness ?? 0.9;
          std.metalness = std.metalness ?? 0.0;
        }
      }
    }
  });
  return o;
}


/** Merge a kit's parts into one geometry so a stand costs 1 draw call, not 8. */
function mergeKit(parts: THREE.Object3D[]): { geometry: THREE.BufferGeometry; material: THREE.Material } {
  const geos: THREE.BufferGeometry[] = [];
  let material: THREE.Material | null = null;
  for (const src of parts) {
    const m = src as THREE.Mesh;
    if (!m.isMesh || !m.geometry) continue;
    const g = m.geometry.clone();
    g.applyMatrix4(src.matrixWorld);
    if (!g.getAttribute('uv') && g.getAttribute('uv1')) g.setAttribute('uv', g.getAttribute('uv1')!);
    // These kits carry no textures at all: every colour lives in COLOR_0, and
    // Godot treats vertex colour as albedo. Dropping the attribute — as this
    // did — left the material's white base colour showing and the trees black.
    // TEXCOORD_1..7 are genuinely unused, so those go.
    for (const name of Object.keys(g.attributes)) {
      if (name.startsWith('TEXCOORD_') && name !== 'TEXCOORD_0') g.deleteAttribute(name);
      if (name === 'tangent' || name === 'TANGENT') g.deleteAttribute(name);
    }
    geos.push(g);
    if (!material) {
      const mat = m.material as THREE.Material;
      material = Array.isArray(mat) ? mat[0] : mat;
    }
  }
  if (!geos.length) {
    return { geometry: new THREE.BufferGeometry(), material: new THREE.MeshLambertMaterial({ color: 0x668855 }) };
  }
  // Manual merge: three's BufferGeometryUtils is a separate import and the
  // kits are small, so concatenating the attribute arrays is enough.
  const posArr: number[] = [], normArr: number[] = [], uvArr: number[] = [], colArr: number[] = [], idxArr: number[] = [];
  let offset = 0;
  let anyColor = false;
  for (const g of geos) {
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const u = g.getAttribute('uv');
    const c = g.getAttribute('color');
    if (c) anyColor = true;
    for (let i = 0; i < p.count; i++) {
      posArr.push(p.getX(i), p.getY(i), p.getZ(i));
      if (n) normArr.push(n.getX(i), n.getY(i), n.getZ(i)); else normArr.push(0, 1, 0);
      if (u) uvArr.push(u.getX(i), u.getY(i)); else uvArr.push(0, 0);
      if (c) colArr.push(c.getX(i), c.getY(i), c.getZ(i));
      else colArr.push(1, 1, 1);
    }
    if (g.index) {
      for (let i = 0; i < g.index.count; i++) idxArr.push(g.index.getX(i) + offset);
    } else {
      for (let i = 0; i < p.count; i++) idxArr.push(i + offset);
    }
    offset += p.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normArr, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  if (anyColor) out.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));
  out.setIndex(idxArr);
  out.computeBoundingSphere();
  const mat = material as THREE.Material;
  // Vertex colour is the only colour these kits have.
  if (anyColor) (mat as THREE.MeshStandardMaterial).vertexColors = true;
  if ((mat as THREE.MeshStandardMaterial).color === undefined) {
    return { geometry: out, material: new THREE.MeshLambertMaterial({ color: 0x6f8a52 }) };
  }
  return { geometry: out, material: mat };
}

/** One instanced draw call for a whole species of prop. */
function instanceProps(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  spots: { x: number; y: number; z: number; s: number; ry: number }[],
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, spots.length));
  const d = new THREE.Object3D();
  spots.forEach((sp, i) => {
    d.position.set(sp.x, sp.y, sp.z);
    d.rotation.set(0, sp.ry, 0);
    d.scale.setScalar(sp.s);
    d.updateMatrix();
    mesh.setMatrixAt(i, d.matrix);
  });
  mesh.count = spots.length;
  mesh.instanceMatrix.needsUpdate = true;
  // InstancedMesh.computeBoundingSphere() only measures the base geometry, not
  // where the instances actually sit, so culling against it removes stands the
  // camera is looking straight at. Expand it over every instance instead.
  mesh.computeBoundingSphere();
  const bs = mesh.boundingSphere;
  if (bs) {
    const d = new THREE.Object3D();
    const v = new THREE.Vector3();
    for (const sp of spots) {
      d.position.set(sp.x, sp.y, sp.z);
      d.scale.setScalar(sp.s);
      d.updateMatrix();
      v.set(0, 0, 0).applyMatrix4(d.matrix);
      bs.center.lerp(v, 0.02);
      bs.radius = Math.max(bs.radius, bs.center.distanceTo(v) + 12 * sp.s);
    }
    mesh.boundingSphere = bs;
  }
  mesh.frustumCulled = true;
  return mesh;
}

export async function loadProps(data: WorldData): Promise<{ group: THREE.Group; stats: PropStats }> {
  const loader = new GLTFLoader();
  const group = new THREE.Group();
  group.name = 'props';
  const stats: PropStats = { loaded: [], failed: [], instances: 0 };

  const rnd = (() => { let s = 20261116; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; })();

  async function kit(file: string): Promise<Parts | null> {
    try {
      const p = await loadParts(loader, file);
      stats.loaded.push(file);
      return p;
    } catch (e) {
      console.warn('prop load failed', file, e);
      stats.failed.push(file);
      return null;
    }
  }

  const place = (obj: THREE.Object3D, x: number, y: number, z: number, ry: number) => {
    obj.position.set(x, y, z);
    obj.rotation.y = ry;
    group.add(obj);
    stats.instances++;
  };

  // ---- The village: cottages, fences, a bench, a well, a cart ----
  const village = await kit('valley_village.glb');
  if (village) {
    const cottage = pick(village, 'lake_cottage', 'cottage');
    const fence = pick(village, 'fence');
    const bench = pick(village, 'bench');
    const well = pick(village, 'well');
    const cart = pick(village, 'cart');
    // terrain.json places: cottages at (195..275, 225..310), about 12 m up.
    const spots: [number, number][] = [[195, 250], [240, 225], [275, 265], [210, 300]];
    for (const [x, z] of spots) {
      if (cottage) place(prepared(cottage, 1.0), x, sampleHeight(data, x, z), z, rnd() * 6.283);
    }
    if (well) place(prepared(well, 1.0), 235, sampleHeight(data, 235, 245), 245, 0.4);
    if (bench) place(prepared(bench, 1.0), 250, sampleHeight(data, 250, 262), 262, 1.2);
    if (cart) place(prepared(cart, 1.0), 214, sampleHeight(data, 214, 288), 288, 2.1);
    if (fence) {
      for (let i = 0; i < 14; i++) {
        const a = i / 14 * Math.PI * 2;
        const x = 230 + Math.cos(a) * 34, z = 260 + Math.sin(a) * 34;
        place(prepared(fence, 1.0), x, sampleHeight(data, x, z), z, a);
      }
    }
  }

  // ---- Landmarks: the bridge over the stream, the windmill on the rise ----
  const marks = await kit('valley_landmarks.glb');
  if (marks) {
    const bridge = pick(marks, 'bridge');
    const mill = pick(marks, 'windmill');
    const sails = pick(marks, 'windmill_sails');
    if (bridge) place(prepared(bridge, 1.0), 95, sampleHeight(data, 95, 205), 205, 0.2);
    if (mill) place(prepared(mill, 1.0), -450, sampleHeight(data, -450, -190), -190, 1.0);
    if (sails && mill) place(prepared(sails, 1.0), -450, sampleHeight(data, -450, -190) + 9, -190, 1.0);
  }

  // ---- Trees: eight species in copses, one instanced draw call per species ----
  const trees = await kit('valley_trees.glb');
  if (trees) {
    // Gather the placements per species first, then draw each species once.
    const buckets: { x: number; y: number; z: number; s: number; ry: number }[][] =
      [...trees.values()].map(() => []);

    const stands: [number, number, number][] = [];
    for (let i = 0; i < 28; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 90 + rnd() * 1250;
      stands.push([230 + Math.cos(a) * r, 260 + Math.sin(a) * r, 26 + rnd() * 70]);
    }
    for (const [sx, sz, sr] of stands) {
      const count = 12 + Math.floor(rnd() * 18);
      for (let i = 0; i < count; i++) {
        const a = rnd() * Math.PI * 2;
        const rad = Math.sqrt(rnd()) * sr;
        const x = sx + Math.cos(a) * rad, z = sz + Math.sin(a) * rad;
        const y = sampleHeight(data, x, z);
        if (y > 330 || y < 38) continue;
        const which = Math.floor(rnd() * buckets.length);
        buckets[which].push({ x, y, z, s: 0.8 + rnd() * 1.5, ry: rnd() * 6.283 });
      }
    }

    const values = [...trees.values()];
    values.forEach((src, i) => {
      const list = buckets[i];
      if (!list.length) return;
      src.updateMatrixWorld(true);
      const { geometry, material } = mergeKit([src]);
      group.add(instanceProps(geometry, material, list));
      stats.instances += list.length;
    });
  }

  // ---- Rocks over the meadow ----
  const rocks = await kit('valley_rocks.glb');
  if (rocks) {
    const species = [...rocks.values()];
    for (let i = 0; i < 120; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 80 + rnd() * 1200;
      const x = 230 + Math.cos(a) * r, z = 260 + Math.sin(a) * r;
      const src = species[Math.floor(rnd() * species.length)];
      place(prepared(src, 0.4 + rnd() * 1.2), x, sampleHeight(data, x, z), z, rnd() * 6.283);
    }
  }

  // ---- Reeds along the lake and the stream ----
  const shore = await kit('valley_waterside.glb');
  if (shore) {
    const species = [...shore.values()];
    // terrain.json: lake at [730, -380], radius [200, 105].
    for (let i = 0; i < 140; i++) {
      const a = rnd() * Math.PI * 2;
      const rx = 200 * (0.9 + rnd() * 0.15), rz = 105 * (0.9 + rnd() * 0.15);
      const x = 730 + Math.cos(a) * rx, z = -380 + Math.sin(a) * rz;
      const src = species[Math.floor(rnd() * species.length)];
      place(prepared(src, 0.8 + rnd() * 0.8), x, sampleHeight(data, x, z), z, rnd() * 6.283);
    }
  }

  // ---- Meadow buildings: house, windmill, turret ----
  for (const [file, at] of [['meadow_house.glb', [300, 180]], ['meadow_windmill.glb', [-380, 300]], ['meadow_turret.glb', [420, 120]]] as [string, [number, number]][]) {
    const kitParts = await kit(file);
    if (!kitParts) continue;
    const first = [...kitParts.values()][0];
    if (first) {
      const [x, z] = at;
      place(prepared(first, 1.0), x, sampleHeight(data, x, z), z, rnd() * 6.283);
    }
  }

  return { group, stats };
}
