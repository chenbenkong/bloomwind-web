import * as THREE from 'three';
import { buildGroundMaterial } from '../shaders/valley_ground';
import type { WorldData } from './worlddata';
import { WORLD_SIZE, GRID_ORIGIN, GRID_SPACING } from './worlddata';

/**
 * The valley floor, drawn by the original valley_ground.gdshader with the
 * baked height field, ground mask and fine detail map the game ships.
 *
 * Every placement below comes from the game's own terrain.json:
 *   size 1601, spacing 2.5, origin [-2000, -2000]  -> a 4000 m square
 *   detail: size 2201, spacing 1.0, origin [-1100, -1100],
 *           edge_range 8.0, water_range [-1, 3]
 *
 * The shader lifts each vertex to the baked height under it, so the geometry
 * here is a flat grid displaced entirely on the GPU.
 */

export function buildTerrain(data: WorldData, sunDirection: THREE.Vector3): {
  mesh: THREE.Mesh;
  uniforms: Record<string, unknown>;
} {
  // The vertex stage samples the baked height field, so the mesh only has to be
  // dense enough to follow the shape: 256^2 (131k triangles) reads the same as
  // 512^2 (524k) at any distance the player sees, and costs a quarter as much.
  const GRID = 256;
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, GRID, GRID);
  geo.rotateX(-Math.PI / 2);
  // Move the flat grid so its corner sits at the game's origin.
  geo.translate(GRID_ORIGIN + WORLD_SIZE / 2, 0, GRID_ORIGIN + WORLD_SIZE / 2);

  const skirt = new Float32Array(geo.attributes.position.count);
  geo.setAttribute('aSkirt', new THREE.BufferAttribute(skirt, 1));

  const { material, uniforms } = buildGroundMaterial(
    data.heights,
    data.heightsSmooth,
    data.groundMask,
    data.detailMap,
    data.wearMap,
  );

  // Height grid: 801 samples spanning 4000 m from x/z = -2000.
  uniforms.grid_origin = { value: [GRID_ORIGIN, GRID_ORIGIN] };
  uniforms.grid_spacing = { value: GRID_SPACING };
  uniforms.grid_size = { value: data.heightSide };

  // Fine map: the original 2201 texels a metre, origin [-1100, -1100].
  uniforms.detail_grid = { value: [-1100, -1100, 1, 2201] };
  uniforms.detail_ranges = { value: [8, -1, 3, 0] };
  uniforms.earth_ragged = { value: 0.3 };
  uniforms.earth_soft = { value: 0.05 };

  uniforms.cell = { value: WORLD_SIZE / GRID };

  const sd = uniforms.sun_direction as { value: THREE.Vector3 | number[] };
  if (sd.value && typeof (sd.value as THREE.Vector3).set === 'function') {
    (sd.value as THREE.Vector3).set(sunDirection.x, sunDirection.y, sunDirection.z);
  } else {
    sd.value = [sunDirection.x, sunDirection.y, sunDirection.z];
  }

  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.name = 'terrain';
  return { mesh, uniforms };
}
