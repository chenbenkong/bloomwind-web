import * as THREE from 'three';
import { VALLEY_GRASS_COLOUR_GLSL, grassColourUniforms } from './valley_grass_colour.js';

/**
 * Pebbles — a line-for-line port of the Godot `shaders/valley_pebble.gdshader`
 * (1967 chars, shader_type spatial, render_mode diffuse_burley).
 *
 * Godot inputs -> WebGL port:
 *   MODEL_MATRIX          -> modelMatrix (three applies it, as Godot applied the
 *                            MultiMesh instance's turn and size)
 *   MODEL_NORMAL_MATRIX   -> the original avoided it (it left the normals
 *                            pointing down) and turned them with
 *                            mat3(MODEL_MATRIX); the port does the same
 *   INSTANCE_ID           -> ES 1.0 has no per-instance id, and no per-instance
 *                            uniforms either, so each stone's own draw of the
 *                            dice comes from where it stands (the model
 *                            matrix's origin) instead
 *   COLOR                 -> the model's own colour, unused by the original
 *   light()               -> folded into the fragment stage, with the meadow's
 *                            wrap and the light it leaves in the shade, as the
 *                            original's valley_grass_colour include had it
 *
 * The original's `const vec3 TINTS[5] = vec3[5](...)` uses an array
 * constructor, which GLSL ES 1.00 does not have: it is unrolled into an
 * if-chain over the same five colours, picked by the same
 * `min(int(pick * 5.0), 4)`.
 */

export type PebbleUniforms = Record<string, unknown>;

const vertexShader = /* glsl */ `
  varying vec3 world_pos;
  varying vec3 world_normal;
  varying vec3 tint;

  float hash(float value) {
    return fract(sin(value * 12.9898) * 43758.5453);
  }

  vec3 pebble_tint(float index) {
    if (index < 0.5) {
      return vec3(0.80, 0.66, 0.50);
    } else if (index < 1.5) {
      return vec3(0.74, 0.56, 0.45);
    } else if (index < 2.5) {
      return vec3(0.88, 0.83, 0.71);
    } else if (index < 3.5) {
      return vec3(0.79, 0.67, 0.62);
    }
    return vec3(0.67, 0.62, 0.56);
  }

  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    world_pos = world.xyz;
    world_normal = normalize(mat3(modelMatrix) * normal);
    // The stone's own draw of the dice, from the place it stands.
    float stone = dot(modelMatrix[3].xz, vec2(0.713, 0.371)) + 0.37;
    float pick = hash(stone);
    float index = min(floor(pick * 5.0), 4.0);
    tint = pebble_tint(index) * (0.8 + hash(stone * 1.7) * 0.14);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;

  varying vec3 world_pos;
  varying vec3 world_normal;
  varying vec3 tint;

  uniform vec3 sun_direction;
  uniform float sun_intensity;
  uniform vec3 ambient_color;
  uniform float ambient_intensity;

  ${VALLEY_GRASS_COLOUR_GLSL}

  void main() {
    float strata = sin(world_pos.y * 7.0 + sin(world_pos.x * 2.1 + world_pos.z) * 0.9);
    vec3 color = tint * mix(0.62, 1.0, clamp(world_normal.y * 0.45 + 0.55 + strata * 0.06, 0.0, 1.0));

    // light(): the valley's bare earth, the meadow's wrap and shade floor.
    vec3 L = normalize(sun_direction);
    float facing = dot(normalize(world_normal), L);
    float soft = mix(shade_floor, 1.0, clamp((facing + light_wrap) / (1.0 + light_wrap) * 1.3 - 0.05, 0.0, 1.0));
    vec3 lit = color * (sun_intensity * soft * vec3(1.0, 0.96, 0.88) + ambient_color * ambient_intensity);
    gl_FragColor = vec4(clamp(lit, 0.0, 1.0), 1.0);
  }
`;

export function createPebbleUniforms(): PebbleUniforms {
  return {
    ...grassColourUniforms(),
    sun_direction: { value: new THREE.Vector3(0.4, 0.7, 0.6) },
    sun_intensity: { value: 1.0 },
    ambient_color: { value: new THREE.Vector3(0.53, 0.67, 0.8) },
    ambient_intensity: { value: 0.42 },
  };
}

export function buildPebbleMaterial(): {
  material: THREE.ShaderMaterial;
  uniforms: PebbleUniforms;
} {
  const uniforms = createPebbleUniforms();
  const material = new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    vertexShader,
    fragmentShader,
  });
  return { material, uniforms };
}
