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
  // terrain.json: lake at [730, -380], radius [200, 105].
  const geo = new THREE.PlaneGeometry(400, 210, 1, 1);
  geo.rotateX(-Math.PI / 2);
  // The ribbon UVs the shader scrolls along, and each vertex's flow share.
  geo.setAttribute('uv2', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), 2));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(16).fill(1), 4));

  uniforms.flow.value = 0.0; // still water on the lake
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(730, level, -380);
  mesh.frustumCulled = false;
  mesh.name = 'water';
  return { mesh, uniforms };
}

export { updateWaterCamera };
