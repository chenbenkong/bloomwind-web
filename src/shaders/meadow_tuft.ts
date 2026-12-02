import * as THREE from 'three';
import { MEADOW_TERRAIN_GLSL } from './meadow_terrain.js';
import { MEADOW_GRASS_GLSL } from './meadow_grass.js';
import { MEADOW_WEATHER_GLSL, weatherUniforms } from './meadow_weather.js';

/**
 * The soft grass along the flagstone path - a line-for-line port of the Godot
 * `shaders/meadow_tuft.gdshader` (shader_type spatial, render_mode
 * cull_disabled, diffuse_lambert_wrap, world_vertex_coords).
 *
 * The model gives the colour, deep at the root and pale at the tip; each tuft
 * takes its own green, cooler or warmer, a little darker or lighter, and the
 * painted grass's broad patches under it, so it grows out of the verge rather
 * than sitting on it. The house lays the path: each tuft sprouts from its root
 * with a little bounce, a moment after the stones beside it, and shrinks back
 * the other way when the house folds away.
 *
 * Godot inputs -> WebGL port:
 *   MODEL_MATRIX[3]          -> modelMatrix[3] (the tuft's root)
 *   VERTEX (world, from      -> modelMatrix * vec4(position, 1.0): Godot hands
 *     world_vertex_coords)      the stage world-space vertices, three hands it
 *                               object space, so the matrix is applied first
 *   INSTANCE_CUSTOM.r/g/b/a  -> attribute vec4 instanceCustom, in that order
 *                               (when the tuft's turn comes, its green, its
 *                               phase, its shade)
 *   COLOR.rgb                -> attribute vec4 color (the model's own colour)
 *   TIME                     -> uTime
 *   FRONT_FACING             -> gl_FrontFacing (the material draws both sides)
 *   ALBEDO/BACKLIGHT/EMISSION/ROUGHNESS/SPECULAR -> folded into the fragment
 *                               stage: no term in this folded light model, the
 *                               backlight and the mist's own colour kept as emit
 *
 * The two includes are spliced verbatim. Godot's `global uniform`s become
 * ordinary uniforms, so every stage that splices an include declares the ones
 * it uses.
 */

export type TuftUniforms = Record<string, unknown>;

// meadow_weather.gdshaderinc's gust globals (meadow_gust reads all four).
const GUST_UNIFORMS = /* glsl */ `
uniform float island_gust_x;
uniform float island_gust_z;
uniform float island_gust_front;
uniform float island_gust_power;
`;

// The mist's thickness and colour, read by meadow_mist_at / the fragment.
const MIST_UNIFORMS = /* glsl */ `
uniform float meadow_mist;
uniform vec4 meadow_mist_color;
`;

const vertexShader = /* glsl */ `
  precision highp float;

  attribute vec4 color;
  attribute vec4 instanceCustom;

  uniform float uTime;
  uniform float laid;
  uniform float pop;
  uniform float tuft_height;
  uniform float sway;
  uniform vec3 cool;
  uniform vec3 warm;
  uniform float island_wind_x;
  uniform float island_wind_z;
  uniform float island_wet;

  varying vec3 vTint;
  varying float vBend;
  varying float vGust;
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying float vWet;

  ${GUST_UNIFORMS}
  ${MIST_UNIFORMS}
  ${MEADOW_GRASS_GLSL}
  ${MEADOW_WEATHER_GLSL}

  void main() {
    // world_vertex_coords: the original reads VERTEX already in world space,
    // so the model matrix is applied here instead of being left to three.
    vec3 root = modelMatrix[3].xyz;
    vec3 vertex = (modelMatrix * vec4(position, 1.0)).xyz;
    float t = clamp((laid - instanceCustom.r) / pop, 0.0, 1.0);
    // Up out of the ground, a little past, and back (an ease-out-back).
    float u = t - 1.0;
    vec3 shape = (vertex - root) * (1.0 + 2.70158 * u * u * u + 1.70158 * u * u);
    vBend = pow(clamp(shape.y / tuft_height, 0.0, 1.5), 1.5);
    vec2 wind = vec2(island_wind_x, island_wind_z);
    float phase = root.x * 0.63 + root.z * 0.45 + uTime * 1.3 + instanceCustom.b * 6.28;
    vec2 push = vec2(sin(phase), cos(phase * 0.77 + 0.8) * 0.55) * sway * (1.0 + length(wind) * 1.6)
      + wind * tuft_height * 0.22;
    vGust = meadow_gust(root.xz);
    push += vec2(island_gust_x, island_gust_z) * tuft_height * vGust * 0.6;
    float lean = length(push);
    push *= min(1.0, tuft_height * 0.8 / max(lean, 0.0001));
    lean = min(lean, tuft_height * 0.8);
    shape.xz += push * vBend;
    // Pressed over, a blade's tip comes down as far as it leans over (its
    // length kept); rain weighs it a little too.
    shape.y -= vBend * (tuft_height - sqrt(tuft_height * tuft_height - lean * lean)
      + tuft_height * island_wet * 0.08);
    vWorld = root + shape;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vWet = island_wet;
    float patches = meadow_patches(root.xz);
    vTint = color.rgb * mix(cool, warm, instanceCustom.g) * instanceCustom.a
      * mix(vec3(0.9, 0.92, 0.88), vec3(1.05, 1.04, 0.96), patches);
    gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;
  uniform vec3 cameraPosition;

  varying vec3 vTint;
  varying float vBend;
  varying float vGust;
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying float vWet;

  uniform vec3 sun_direction;
  uniform float sun_intensity;
  uniform vec3 ambient_color;
  uniform float ambient_intensity;

  ${GUST_UNIFORMS}
  ${MIST_UNIFORMS}
  ${MEADOW_TERRAIN_GLSL}
  ${MEADOW_WEATHER_GLSL}

  void main() {
    vec3 color = vTint * mix(1.0, 0.8, vWet);
    // Pressed over by a gust's wave, the blades show their paler sides.
    color *= 1.0 + vGust * vBend * 0.3;
    float mist = meadow_mist_at(vWorld, cameraPosition);
    vec3 albedo = color * (1.0 - mist);
    // BACKLIGHT (lit from behind, the blades glow) and the mist's EMISSION.
    vec3 emit = color * 0.3 * vBend * (1.0 - mist) + meadow_mist_color.rgb * mist;

    vec3 L = normalize(sun_direction);
    // FRONT_FACING: the blades are drawn both sides, so the back faces the sun.
    vec3 N = normalize(vNormalW) * (gl_FrontFacing ? 1.0 : -1.0);
    float facing = clamp(dot(N, L), 0.0, 1.0);
    vec3 lit = albedo * (sun_intensity * facing * vec3(1.0, 0.96, 0.88)
      + ambient_color * ambient_intensity);
    gl_FragColor = vec4(clamp(lit + emit, 0.0, 1.0), 1.0);
  }
`;

export function createTuftUniforms(): TuftUniforms {
  return {
    ...weatherUniforms(),
    uTime: { value: 0.0 },
    // Seconds since the house began laying the path; past every turn if left.
    laid: { value: 1000.0 },
    // How long a tuft takes to sprout (s; MeadowPath.TUFT_POP).
    pop: { value: 0.5 },
    // About how tall a tuft is (m), which the sway is measured by.
    tuft_height: { value: 0.16 },
    sway: { value: 0.02 },
    // The two ends of the greens a tuft may take (multipliers of the model's).
    cool: { value: new THREE.Vector3(0.9, 1.0, 0.97) },
    warm: { value: new THREE.Vector3(1.06, 1.02, 0.86) },
    island_wet: { value: 0.0 },
    island_wind_x: { value: 1.0 },
    island_wind_z: { value: 0.0 },
    sun_direction: { value: new THREE.Vector3(0.4, 0.7, 0.6) },
    sun_intensity: { value: 1.0 },
    ambient_color: { value: new THREE.Vector3(0.53, 0.67, 0.8) },
    ambient_intensity: { value: 0.42 },
  };
}

export function buildTuftMaterial(): {
  material: THREE.ShaderMaterial;
  uniforms: TuftUniforms;
} {
  const uniforms = createTuftUniforms();
  const material = new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as { [k: string]: THREE.IUniform },
    vertexShader,
    fragmentShader,
    // cull_disabled: a blade is a single quad, seen from both sides.
    side: THREE.DoubleSide,
  });
  return { material, uniforms };
}
