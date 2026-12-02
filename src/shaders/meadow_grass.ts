/**
 * The meadow's grass patches and the white-flower cover — port of
 * `meadow_grass.gdshaderinc`. Constants kept verbatim.
 */
import { MEADOW_TERRAIN_GLSL } from './meadow_terrain.js';

export const MEADOW_GRASS_GLSL = MEADOW_TERRAIN_GLSL + /* glsl */ `






const vec2 MEADOW_EYE = vec2(29.576711, 55.625699);
const vec2 MEADOW_COVER_SPREAD = vec2(0.7812856, 1.1106125);
const float MEADOW_COVER_APEX = 3.0;
const vec2 MEADOW_COVER_NEAR = vec2(2.5, 3.5);
const vec2 MEADOW_COVER_FAR = vec2(104.0, 118.0);
const vec3 MEADOW_COVER_WANDER = vec3(0.1, 1.0, 6.0);
const vec4 MEADOW_WANDER_RIGHT = vec4(0.13, 0.7, 0.31, 2.1);
const vec4 MEADOW_WANDER_LEFT = vec4(0.11, 4.2, 0.29, 5.3);
const vec4 MEADOW_WANDER_ENDS = vec4(0.07, 1.1, 0.19, 3.4);

float meadow_hash(vec2 point) {
  vec3 value = fract(vec3(point.xyx) * 0.1031);
  value += dot(value, value.yzx + 33.33);
  return fract((value.x + value.y) * value.z);
}

vec2 meadow_hash2(vec2 point) {
  vec3 value = fract(vec3(point.xyx) * vec3(0.1031, 0.1030, 0.0973));
  value += dot(value, value.yzx + 33.33);
  return fract((value.xx + value.yz) * value.zy);
}

float meadow_noise(vec2 point) {
  vec2 cell = floor(point);
  vec2 blend = fract(point);
  blend = blend * blend * (3.0 - 2.0 * blend);
  return mix(mix(meadow_hash(cell), meadow_hash(cell + vec2(1.0, 0.0)), blend.x),
    mix(meadow_hash(cell + vec2(0.0, 1.0)), meadow_hash(cell + vec2(1.0)), blend.x), blend.y);
}

float meadow_patches(vec2 point) {
  return meadow_noise(point * 0.035) * 0.65 + meadow_noise(point * 0.17) * 0.35;
}

float meadow_wander(float at, vec4 sines) {
  return sin(at * sines.x + sines.y) * 0.6 + sin(at * sines.z + sines.w) * 0.4;
}

float meadow_flower_cover(vec2 point) {
  vec2 from_eye = point - MEADOW_EYE;
  float ahead = dot(from_eye, MEADOW_UP);
  float side = dot(from_eye, MEADOW_ACROSS);
  float sideways = side <= 0.0 ? meadow_wander(ahead, MEADOW_WANDER_LEFT) : meadow_wander(ahead, MEADOW_WANDER_RIGHT);
  float ends = meadow_wander(side, MEADOW_WANDER_ENDS);
  float spread = abs(side) / max(ahead + MEADOW_COVER_APEX, 0.01) - sideways * MEADOW_COVER_WANDER.x;
  float near_edge = MEADOW_COVER_NEAR.x + ends * MEADOW_COVER_WANDER.y;
  float far_edge = MEADOW_COVER_FAR.x + ends * MEADOW_COVER_WANDER.z;
  float across = 1.0 - smoothstep(MEADOW_COVER_SPREAD.x - sideways * MEADOW_COVER_WANDER.x,
    MEADOW_COVER_SPREAD.y - sideways * MEADOW_COVER_WANDER.x, spread);
  float along = smoothstep(near_edge, MEADOW_COVER_NEAR.y + ends * MEADOW_COVER_WANDER.y, ahead)
    * (1.0 - smoothstep(far_edge, MEADOW_COVER_FAR.y + ends * MEADOW_COVER_WANDER.y, ahead));
  return across * along;
}


`;
