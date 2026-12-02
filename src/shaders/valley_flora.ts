import * as THREE from 'three';

/**
 * What grass and flowers share — port of `valley_flora.gdshaderinc`.
 *
 * GLSL1 notes: Godot's `texelFetch`/`textureLod` become `texture2D` with an
 * explicit texel-centre offset, and `ivec2` becomes `vec2` + `floor()`.
 * Every constant and formula is otherwise verbatim.
 */

export const VALLEY_FLORA_GLSL = /* glsl */ `
uniform sampler2D heights;
uniform sampler2D ground_mask;
uniform sampler2D heights_smooth;
uniform sampler2D ground_smooth;
uniform vec2 grid_origin;
uniform float grid_spacing;
uniform float grid_size_f;
uniform float cell;
uniform float reach;
uniform float fade_from;
uniform vec2 field_centre;
uniform vec4 wake[16];
uniform float wake_clock;
uniform float wake_radius;
uniform vec4 wake_bounds;
uniform float island_wind_x;
uniform float island_wind_z;

float flora_hash(vec2 point) {
  vec3 value = fract(vec3(point.xyx) * 0.1031);
  value += dot(value, value.yzx + 33.33);
  return fract((value.x + value.y) * value.z);
}

float flora_texel_height(vec2 texel) {
  return texture2D(heights, (clamp(texel, vec2(0.0), vec2(grid_size_f - 1.0)) + 0.5) / grid_size_f).r;
}

float flora_height(vec2 spot) {
  vec2 grid = clamp((spot - grid_origin) / grid_spacing, vec2(0.0), vec2(grid_size_f - 1.0 - 0.0001));
  vec2 cell_index = floor(grid);
  vec2 inside = grid - cell_index;
  float h10 = flora_texel_height(cell_index + vec2(1.0, 0.0));
  float h01 = flora_texel_height(cell_index + vec2(0.0, 1.0));
  if (inside.x + inside.y <= 1.0) {
    float h00 = flora_texel_height(cell_index);
    return h00 + inside.x * (h10 - h00) + inside.y * (h01 - h00);
  }
  float h11 = flora_texel_height(cell_index + vec2(1.0, 1.0));
  return h11 + (1.0 - inside.x) * (h01 - h11) + (1.0 - inside.y) * (h10 - h11);
}

vec4 flora_ground(vec2 spot) {
  vec2 texel = floor((spot - grid_origin) / grid_spacing + 0.5);
  return texture2D(ground_mask, (clamp(texel, vec2(0.0), vec2(grid_size_f - 1.0)) + 0.5) / grid_size_f);
}

vec4 flora_ground_smooth(vec2 spot) {
  return texture2D(ground_smooth, ((spot - grid_origin) / grid_spacing + 0.5) / grid_size_f);
}

float flora_smooth_height(vec2 spot) {
  return texture2D(heights_smooth, ((spot - grid_origin) / grid_spacing + 0.5) / grid_size_f).r;
}

vec3 flora_normal(vec2 spot) {
  float west = flora_smooth_height(spot - vec2(grid_spacing, 0.0));
  float east = flora_smooth_height(spot + vec2(grid_spacing, 0.0));
  float north = flora_smooth_height(spot - vec2(0.0, grid_spacing));
  float south = flora_smooth_height(spot + vec2(0.0, grid_spacing));
  return normalize(vec3(west - east, 2.0 * grid_spacing, north - south));
}

vec2 flora_spot(vec3 origin, out vec4 dice) {
  vec2 id = floor(origin.xz / cell + 0.5);
  dice = vec4(flora_hash(id), flora_hash(id + 31.7), flora_hash(id + 57.3), flora_hash(id + 91.1));
  return (id + (dice.xy - 0.5) * 0.92) * cell;
}

float flora_reach(vec2 spot) {
  return 1.0 - smoothstep(reach * fade_from, reach, distance(spot, field_centre));
}

float flora_gust_phase(vec2 spot, float time) {
  vec2 wind = vec2(island_wind_x, island_wind_z);
  float strength = length(wind);
  vec2 way = strength > 0.0001 ? wind / strength : vec2(1.0, 0.0);
  float along = dot(spot, way);
  float across = dot(spot, vec2(-way.y, way.x));
  return along * 0.16 - time * 0.75 + sin(across * 0.05) * 1.7;
}

float flora_gust(vec2 spot, float time) {
  float wave = 0.5 + 0.5 * sin(flora_gust_phase(spot, time));
  return wave * wave;
}

vec2 flora_wind(vec2 spot, float time) {
  vec2 wind = vec2(island_wind_x, island_wind_z);
  float strength = length(wind);
  vec2 way = strength > 0.0001 ? wind / strength : vec2(1.0, 0.0);
  float wave = flora_gust(spot, time);
  float flutter = sin(dot(spot, vec2(0.83, 0.41)) * 1.3 + time * 2.6) * 0.18;
  return way * clamp(strength * 4.0, 0.0, 1.0) * (0.3 + 1.1 * wave + flutter);
}

vec2 flora_wake(vec2 spot) {
  if (any(lessThan(spot, wake_bounds.xy)) || any(greaterThan(spot, wake_bounds.zw))) {
    return vec2(0.0);
  }
  vec2 push = vec2(0.0);
  for (int index = 0; index < 16; index++) {
    vec4 point = wake[index];
    if (point.z <= 0.0) {
      continue;
    }
    vec2 away = spot - point.xy;
    float distance_m = length(away);
    if (distance_m > wake_radius) {
      continue;
    }
    float age = max(wake_clock - point.w, 0.0);
    float spring = smoothstep(0.0, 0.06, age) * exp(-age * 1.6) * cos(age * 1.9);
    float near = 1.0 - smoothstep(wake_radius * 0.2, wake_radius, distance_m);
    push += away / max(distance_m, 0.05) * near * point.z * spring;
  }
  float amount = length(push);
  return amount > 1.3 ? push / amount * 1.3 : push;
}

vec2 flora_turn(vec2 v, float angle) {
  float c = cos(angle);
  float s = sin(angle);
  return vec2(c * v.x - s * v.y, s * v.x + c * v.y);
}
`;

export function floraUniforms() {
  // three expects an array uniform as ONE uniform object holding an array of values
  const wakeValues = [];
  for (let i = 0; i < 16; i++) wakeValues.push(new THREE.Vector4(0, 0, 0, 0));
  const wake = { value: wakeValues };
  return {
    heights: { value: null as unknown },
    ground_mask: { value: null as unknown },
    heights_smooth: { value: null as unknown },
    ground_smooth: { value: null as unknown },
    grid_origin: { value: [-2600, -2600] },
    grid_spacing: { value: 3.25 },
    grid_size_f: { value: 1601 },
    cell: { value: 0.5 },
    reach: { value: 50.0 },
    fade_from: { value: 0.5 },
    field_centre: { value: [0, 0] },
    wake,
    wake_clock: { value: 0.0 },
    wake_radius: { value: 3.0 },
    wake_bounds: { value: [1, 1, -1, -1] },
    island_wind_x: { value: 1.0 },
    island_wind_z: { value: 0.0 },
  };
}
