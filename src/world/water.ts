import * as THREE from 'three';
import { buildWaterMaterial as buildWaterPort, updateWaterCamera, type WaterUniforms } from '../shaders/water';
import { WORLD_SIZE } from './worlddata';

/**
 * The lake on the valley floor, drawn by the ported valley_water.gdshader:
 * the two-phase flow map, the wave gradient noise and the absorption model
 * are the original's.
 *
 * The original reads the scene colour and depth to refract the bed; on the
 * web we feed it the depth texture and the rendered frame from the engine.
 */

export interface WaterHandle {
  mesh: THREE.Mesh;
  uniforms: WaterUniforms;
}

export function buildWater(level: number, depthTexture: THREE.Texture | null, sceneColour: THREE.Texture | null): WaterHandle {
  const { material, uniforms } = buildWaterPort(depthTexture, sceneColour);
  // terrain.json: the lake is an ellipse at [730, -380] with radii [200, 105].
  // A rectangular plane cut the water off in four straight lines, so the sheet
  // is a disc scaled to that ellipse: the outline is now the lake's own.
  const geo = new THREE.CircleGeometry(1, 72);
  geo.rotateX(-Math.PI / 2);
  geo.scale(200, 1, 105);
  // The ribbon UVs the shader scrolls along, and each vertex's flow share.
  const n = geo.attributes.position.count;
  const uv2 = new Float32Array(n * 2);
  const col = new Float32Array(n * 4).fill(1);
  const pos = geo.attributes.position;
  for (let i = 0; i < n; i++) {
    uv2[i * 2] = (pos.getX(i) / 200) * 0.5 + 0.5;
    uv2[i * 2 + 1] = (pos.getZ(i) / 105) * 0.5 + 0.5;
  }
  geo.setAttribute('uv2', new THREE.BufferAttribute(uv2, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 4));

  // A lake is not glass: a slow drift keeps the ripple noise alive so the
  // surface catches highlights instead of reading as one flat plate.
  uniforms.flow.value = 0.06;
  uniforms.flow_cycle.value = 9.0;
  uniforms.rough_water.value = 0.8;
  uniforms.foam.value = 0.35;
  uniforms.foam_size.value = 0.6;
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(730, level, -380);
  mesh.frustumCulled = false;
  mesh.name = 'water';
  return { mesh, uniforms };
}

export { updateWaterCamera };
