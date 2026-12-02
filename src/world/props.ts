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
      m.frustumCulled = false;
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

  // ---- Trees: eight species, in stands rather than evenly sprinkled ----
  const trees = await kit('valley_trees.glb');
  if (trees) {
    const species = [...trees.values()];
    // A valley reads as wooded when the trees come in copses: pick a few
    // hundred centres and cluster round them, rather than scattering one tree
    // every 40 m over the whole bowl.
    const stands: [number, number, number][] = [];
    for (let i = 0; i < 46; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 90 + rnd() * 1250;
      stands.push([230 + Math.cos(a) * r, 260 + Math.sin(a) * r, 26 + rnd() * 70]);
    }
    for (const [sx, sz, sr] of stands) {
      const count = 22 + Math.floor(rnd() * 34);
      for (let i = 0; i < count; i++) {
        const a = rnd() * Math.PI * 2;
        const rad = Math.sqrt(rnd()) * sr;
        const x = sx + Math.cos(a) * rad, z = sz + Math.sin(a) * rad;
        const y = sampleHeight(data, x, z);
        if (y > 330) continue;              // the peaks are bare
        if (y < 38) continue;               // and so is the lake
        const src = species[Math.floor(rnd() * species.length)];
        place(prepared(src, 0.8 + rnd() * 1.5), x, y, z, rnd() * 6.283);
      }
    }
  }

  // ---- Rocks over the meadow ----
  const rocks = await kit('valley_rocks.glb');
  if (rocks) {
    const species = [...rocks.values()];
    for (let i = 0; i < 260; i++) {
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
    for (let i = 0; i < 300; i++) {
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
