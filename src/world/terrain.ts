import * as THREE from 'three';
import { buildGroundMaterial } from '../shaders/valley_ground';
import type { WorldData } from './worlddata';
import { WORLD_SIZE } from './worlddata';

/**
 * The valley floor, drawn by the original valley_ground.gdshader with the
 * baked height field, ground mask and fine detail map the game ships.
 *
 * The shader lifts each vertex to the baked height under it (its own vertex
 * stage reads the height texture), so the geometry here is a flat grid: the
 * displacement happens on the GPU exactly as it does in Bloomwind.
 */

export function buildTerrain(data: WorldData, sunDirection: THREE.Vector3): {
  mesh: THREE.Mesh;
  uniforms: Record<string, unknown>;
} {
  const GRID = 512;
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, GRID, GRID);
  geo.rotateX(-Math.PI / 2);

  // aSkirt = 0 everywhere: no chunk seams to hide in a single mesh.
  const skirt = new Float32Array(geo.attributes.position.count);
  geo.setAttribute('aSkirt', new THREE.BufferAttribute(skirt, 1));

  const { material, uniforms } = buildGroundMaterial(
    data.heights,
    data.heightsSmooth,
    data.groundMask,
    data.detailMap,
    data.wearMap,
  );

  uniforms.grid_origin = { value: [-WORLD_SIZE / 2, -WORLD_SIZE / 2] };
  uniforms.grid_spacing = { value: WORLD_SIZE / (data.heightSide - 1) };
  // The height texture is the downsampled field, so its texel count is what
  // the shader must divide by.
  uniforms.grid_size = { value: data.heightSide };
  // The fine map is the original 2201 texels a metre, centred on the origin.
  uniforms.detail_grid = { value: [-1100.5, -1100.5, 1, 2201] };
  uniforms.detail_ranges = { value: [8, -1, 3, 0] };
  // The shader's cell size must match this mesh's vertex spacing so its
  // texel stepping lines up with the geometry.
  uniforms.cell = { value: WORLD_SIZE / GRID };
  const sd = uniforms.sun_direction as { value: THREE.Vector3 };
  if (sd.value && typeof sd.value.set === "function") sd.value.set(sunDirection.x, sunDirection.y, sunDirection.z);

  // The ground grid is centred on the origin and already displaced on the
  // GPU, so nothing here needs a bounding volume from the CPU.
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.name = 'terrain';
  return { mesh, uniforms };
}
