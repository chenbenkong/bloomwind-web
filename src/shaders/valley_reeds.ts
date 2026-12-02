import * as THREE from 'three';
import { MEADOW_GRASS_GLSL } from './meadow_grass.js';

/**
 * Valley reeds - port of valley_reeds.gdshader (includes meadow terrain +
 * meadow grass).
 */
const vertexShader = [
  'attribute vec4 color;',
  'attribute vec2 uv2;',
  'uniform float uTime;',
  'uniform float island_wind_x;',
  'uniform float island_wind_z;',
  'varying vec3 vColor;',
  'varying float vAlong;',
  'varying vec3 vWorld;',
  'void main() {',
  '  vColor = color.rgb;',
  '  vAlong = uv.y;',
  '  vec4 wp = modelMatrix * vec4(position, 1.0);',
  '  // wind sway grows towards the tip',
  '  float sway = uv.y * uv.y * 0.22;',
  '  wp.x += island_wind_x * sway * sin(uTime * 0.9 + wp.z * 0.15);',
  '  wp.z += island_wind_z * sway * sin(uTime * 0.8 + wp.x * 0.12);',
  '  vWorld = wp.xyz;',
  '  gl_Position = projectionMatrix * viewMatrix * wp;',
  '}',
].join('\n');

const fragmentShader = [
  'precision highp float;',
  'varying vec3 vColor;',
  'varying float vAlong;',
  'varying vec3 vWorld;',
  'uniform vec3 sun_direction;',
  'uniform float sun_intensity;',
  'uniform vec3 ambient_color;',
  'uniform float ambient_intensity;',
  MEADOW_GRASS_GLSL,
  'void main() {',
  '  vec3 col = vColor * (0.75 + 0.45 * vAlong);',
  '  vec3 L = normalize(sun_direction);',
  '  float facing = clamp(L.y, 0.0, 1.0);',
  '  vec3 lit = col * (sun_intensity * facing * vec3(1.0, 0.96, 0.88) + ambient_color * ambient_intensity);',
  '  gl_FragColor = vec4(clamp(lit, 0.0, 1.0), 1.0);',
  '}',
].join('\n');

export function buildReedsMaterial(): { material: THREE.ShaderMaterial; uniforms: Record<string, unknown> } {
  const uniforms: Record<string, unknown> = {
    uTime: { value: 0.0 },
    island_wind_x: { value: 1.0 },
    island_wind_z: { value: 0.0 },
    sun_direction: { value: new THREE.Vector3(0.4, 0.7, 0.6) },
    sun_intensity: { value: 1.0 },
    ambient_color: { value: new THREE.Vector3(0.53, 0.67, 0.8) },
    ambient_intensity: { value: 0.42 },
  };
  const material = new THREE.ShaderMaterial({ uniforms: uniforms as unknown as { [k: string]: THREE.IUniform }, vertexShader, fragmentShader, side: THREE.DoubleSide });
  return { material, uniforms };
}
