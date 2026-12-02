import * as THREE from 'three';
import { MEADOW_GRASS_GLSL } from './meadow_grass.js';
import { MEADOW_WEATHER_GLSL, weatherUniforms } from './meadow_weather.js';

/**
 * The meadow's ground - port of `meadow_ground.gdshader`.
 * Under the white-flowered shrubs it is the deep green of their shade; outside
 * the view it paints a meadow's grass in broad patches, streaked finely and
 * more finely still until the streaks are smaller than a pixel. The far hills
 * are a patchwork of meadows, paler fields and dark copses, sunnier towards
 * their tops. Either side of the house's path, where the shrubs gave way, it
 * is grass again, and green in the stones' joints.
 *
 * Godot inputs -> WebGL port:
 *   MODEL_MATRIX            -> modelMatrix
 *   CAMERA_POSITION_WORLD   -> cameraPosition
 *   fwidth                  -> fwidth (WebGL2 core; the 0.5 m ground grid
 *                              never has to fall back to the WebGL1 extension)
 *   path_points[64]         -> a constant 64-entry loop, broken at path_count
 */

// The weather include's globals: Godot's `global uniform`s become ordinary
// uniforms here, so each stage that splices the include declares them.
const WEATHER_UNIFORMS = /* glsl */ `
uniform float island_gust_x;
uniform float island_gust_z;
uniform float island_gust_front;
uniform float island_gust_power;
uniform float meadow_mist;
uniform vec4 meadow_mist_color;
`;

const vertexShader = /* glsl */ `
precision highp float;

varying vec3 vWorld;
varying vec3 vNormalW;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const fragmentShader = /* glsl */ `
precision highp float;

varying vec3 vWorld;
varying vec3 vNormalW;

uniform vec3 cameraPosition;
uniform float island_wet;
// Under the shrubs, its darker and lighter patches.
uniform vec3 field_dark;
uniform vec3 field_light;
// The grass, in its darker and lighter patches (muted, as the blades were).
uniform vec3 grass_dark;
uniform vec3 grass_light;
// The far hills' meadows, paler fields and copses.
uniform vec3 hill_meadow;
uniform vec3 hill_field;
uniform vec3 hill_copse;
// The house's path: its middle line (MeadowPath.verge(): x, z, and how far
// either side the shrubs gave way there), how many points of it there are (0:
// no house), and the box round its verge (lowest x, z, highest x, z).
uniform vec3 path_points[64];
uniform int path_count;
uniform vec4 path_bounds;

uniform vec3 sun_direction;
uniform float sun_intensity;
uniform vec3 ambient_color;
uniform float ambient_intensity;

${WEATHER_UNIFORMS}
${MEADOW_GRASS_GLSL}
${MEADOW_WEATHER_GLSL}

// 0..1 how far \`point\` is on the grass either side of the house's path:
// all of it on the ground the shrubs gave up, none under them.
float path_verge(vec2 point) {
  if (path_count < 2 || any(lessThan(point, path_bounds.xy)) || any(greaterThan(point, path_bounds.zw))) {
    return 0.0;
  }
  float nearest = 1e6;
  float reach = 0.0;
  for (int index = 0; index < 63; index++) {
    if (index >= path_count - 1) {
      break;
    }
    vec2 start = path_points[index].xy;
    vec2 way = path_points[index + 1].xy - start;
    float share = clamp(dot(point - start, way) / max(dot(way, way), 1e-6), 0.0, 1.0);
    float apart = length(point - start - way * share);
    if (apart < nearest) {
      nearest = apart;
      reach = mix(path_points[index].z, path_points[index + 1].z, share);
    }
  }
  return 1.0 - smoothstep(reach - 0.35, reach + 0.2, nearest);
}

void main() {
  vec2 point = vWorld.xz;
  float patches = meadow_patches(point);
  vec3 color = mix(grass_dark, grass_light, patches);
  // Tuft-sized streaks, and blade-sized ones over them close by, each fading
  // to its average once below a pixel.
  vec2 tufts = point * vec2(3.1, 2.3);
  color *= 1.0 + (meadow_noise(tufts) - 0.5) * 0.3 * (1.0 - smoothstep(0.4, 1.2, 0.02));
  vec2 blades = point * vec2(11.0, 7.5) + 17.3;
  color *= 1.0 + (meadow_noise(blades) - 0.5) * 0.22 * (1.0 - smoothstep(0.4, 1.2, 0.02));
  color *= 1.0 + meadow_gust(point) * 0.14;
  // How far the ground stands over the slope here: on a far hill.
  float over = vWorld.y - meadow_height(point);
  vec3 land = mix(hill_meadow, hill_field, smoothstep(0.42, 0.62, meadow_noise(point * 0.021 + vec2(3.1, 7.7))));
  land = mix(land, hill_copse, smoothstep(0.6, 0.68, meadow_noise(point * 0.043 + vec2(9.2, 1.3))));
  color = mix(color, land * mix(0.92, 1.08, smoothstep(3.0, 26.0, over)), smoothstep(0.4, 4.0, over));
  vec3 field = mix(field_dark, field_light, patches);
  color = mix(color, field, meadow_flower_cover(point) * (1.0 - path_verge(point))) * mix(1.0, 0.82, island_wet);
  float mist = meadow_mist_at(vWorld, cameraPosition);
  vec3 albedo = color * (1.0 - mist);
  vec3 emit = meadow_mist_color.rgb * mist;
  vec3 L = normalize(sun_direction);
  float facing = clamp(dot(normalize(vNormalW), L), 0.0, 1.0);
  vec3 lit = albedo * (sun_intensity * facing * vec3(1.0, 0.96, 0.88) + ambient_color * ambient_intensity);
  gl_FragColor = vec4(clamp(lit + emit, 0.0, 1.0), 1.0);
}
`;

export function buildGroundMaterial(): { material: THREE.ShaderMaterial; uniforms: Record<string, unknown> } {
  // three uploads an array uniform as ONE uniform object holding the values.
  const pathPoints: THREE.Vector3[] = [];
  for (let i = 0; i < 64; i++) pathPoints.push(new THREE.Vector3(0.0, 0.0, 0.0));
  const uniforms: Record<string, unknown> = {
    ...weatherUniforms(),
    island_wet: { value: 0.0 },
    field_dark: { value: new THREE.Vector3(0.2, 0.3, 0.16) },
    field_light: { value: new THREE.Vector3(0.26, 0.37, 0.2) },
    grass_dark: { value: new THREE.Vector3(0.36, 0.47, 0.25) },
    grass_light: { value: new THREE.Vector3(0.52, 0.61, 0.34) },
    hill_meadow: { value: new THREE.Vector3(0.4, 0.52, 0.27) },
    hill_field: { value: new THREE.Vector3(0.62, 0.64, 0.38) },
    hill_copse: { value: new THREE.Vector3(0.16, 0.27, 0.17) },
    path_points: { value: pathPoints },
    path_count: { value: 0 },
    path_bounds: { value: new THREE.Vector4(0.0, 0.0, 0.0, 0.0) },
    sun_direction: { value: new THREE.Vector3(0.4, 0.7, 0.6) },
    sun_intensity: { value: 1.0 },
    ambient_color: { value: new THREE.Vector3(0.53, 0.67, 0.8) },
    ambient_intensity: { value: 0.42 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as { [k: string]: THREE.IUniform },
    vertexShader,
    fragmentShader,
    side: THREE.DoubleSide,
  });
  return { material, uniforms };
}

export const buildMeadowGroundMaterial = buildGroundMaterial;
