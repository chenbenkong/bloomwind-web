/**
 * The meadow's colours and light — port of `valley_grass_colour.gdshaderinc`.
 * Shared by grass, ground and flowers so the greens carry through.
 */
import { MEADOW_GRASS_GLSL } from './meadow_grass.js';

export const VALLEY_GRASS_COLOUR_GLSL = MEADOW_GRASS_GLSL + /* glsl */ `






uniform vec3 grass_root;
uniform vec3 grass_deep;
uniform vec3 grass_mid;
uniform vec3 grass_top;
uniform vec3 grass_lime;
uniform vec3 grass_sage;
uniform vec3 grass_gold;
uniform vec2 lime_patches;
uniform float sage_patches;
uniform float gold_patches;
uniform float floor_light;
uniform float far_shade;
uniform float zone_size;
uniform vec2 zone_light;
uniform float field_size;
uniform float fields;
uniform float light_wrap;
uniform vec2 tone_step;
uniform float shade_floor;
uniform float swell_light;
uniform float short_tint;

float grass_hash(vec2 point) {
  vec3 value = fract(vec3(point.xyx) * 0.1031);
  value += dot(value, value.yzx + 33.33);
  return fract((value.x + value.y) * value.z);
}

vec3 grass_noise_d(vec2 point) {
  vec2 cell_index = floor(point);
  vec2 inside = point - cell_index;
  vec2 blend = inside * inside * (3.0 - 2.0 * inside);
  vec2 blend_d = 6.0 * inside * (1.0 - inside);
  float a = grass_hash(cell_index);
  float b = grass_hash(cell_index + vec2(1.0, 0.0));
  float c = grass_hash(cell_index + vec2(0.0, 1.0));
  float d = grass_hash(cell_index + vec2(1.0, 1.0));
  float k1 = b - a;
  float k2 = c - a;
  float k4 = a - b - c + d;
  return vec3(a + k1 * blend.x + k2 * blend.y + k4 * blend.x * blend.y,
    blend_d * vec2(k1 + k4 * blend.y, k2 + k4 * blend.x));
}

float grass_noise(vec2 point) {
  return grass_noise_d(point).x;
}

float meadow_light(float facing) {
  float wrapped = clamp((facing + light_wrap) / (1.0 + light_wrap), 0.0, 1.0);
  return mix(shade_floor, 1.0, smoothstep(tone_step.x, tone_step.y, wrapped));
}

vec3 grass_top_at(vec2 spot) {
  float broad = grass_noise(spot / lime_patches.x);
  float fine = grass_noise(spot / lime_patches.y + 7.3);
  float lime = smoothstep(0.42, 0.82, broad * 0.62 + fine * 0.38);
  float sage = smoothstep(0.58, 0.86, grass_noise(spot / sage_patches + 3.1));
  float gold = smoothstep(0.6, 0.88, grass_noise(spot / gold_patches + 21.7));
  vec3 colour = mix(mix(grass_top, grass_lime, lime * 0.75), grass_sage, sage * 0.5);
  colour = mix(colour, grass_gold, gold * 0.45);
  float field = grass_noise(spot / field_size + 61.0) * 0.7 + grass_noise(spot / (field_size * 0.42) + 13.0) * 0.3;
  colour = mix(colour, grass_sage, (1.0 - smoothstep(0.1, 0.45, field)) * fields);
  return mix(colour, grass_gold, smoothstep(0.6, 0.9, field) * fields * 0.7);
}

float grass_zone_share(vec2 spot) {
  float zone = grass_noise(spot / zone_size + 5.7) * 0.7 + grass_noise(spot / (zone_size * 0.37) + 1.3) * 0.3;
  return smoothstep(0.25, 0.75, zone);
}

float grass_zone(vec2 spot) {
  float field = grass_noise(spot / field_size + 61.0);
  return mix(zone_light.x, zone_light.y, grass_zone_share(spot)) * mix(1.0 - 0.25 * fields, 1.0 + 0.1 * fields, field);
}

vec3 grass_floor_at(vec2 spot) {
  return mix(grass_root, grass_deep, floor_light) * grass_zone(spot);
}

vec3 grass_swell_detail(vec2 spot, float tufts) {
  vec3 broad = grass_noise_d(spot / 6.5);
  vec3 clumps = grass_noise_d(spot / 1.7 + 11.0);
  float tuft = smoothstep(0.28, 0.78, clumps.x);
  float tuft_d = 6.0 * (clumps.x - 0.28) * (0.78 - clumps.x) / (0.5 * 0.5 * 0.5) * step(0.28, clumps.x) * step(clumps.x, 0.78);
  float tuft_share = 0.55 * tufts;
  float broad_share = 1.0 - tuft_share;
  return vec3(broad.x * broad_share + tuft * tuft_share,
    broad.yz * (broad_share / 6.5) + clumps.yz * tuft_d * (tuft_share / 1.7));
}

vec3 grass_swell(vec2 spot) {
  return grass_swell_detail(spot, 1.0);
}

float grass_short(float grass) {
  return 1.0 - smoothstep(0.5, 0.88, grass);
}

vec3 grass_far_at(vec2 spot, float swell) {
  return mix(grass_mid, grass_top_at(spot), mix(0.18, 0.8, smoothstep(0.12, 0.92, swell)));
}

vec3 grass_far_colour(vec2 spot, float swell, float grass) {
  vec3 colour = grass_far_at(spot, swell) * far_shade * grass_zone(spot);
  return mix(colour, grass_gold * far_shade, grass_short(grass) * smoothstep(0.2, 0.42, grass) * short_tint);
}
`;

export function grassColourUniforms() {
  return {
    grass_root: { value: [0.335, 0.515, 0.305] },
    grass_deep: { value: [0.343, 0.526, 0.285] },
    grass_mid: { value: [0.453, 0.625, 0.303] },
    grass_top: { value: [0.574, 0.706, 0.336] },
    grass_lime: { value: [0.664, 0.764, 0.412] },
    grass_sage: { value: [0.542, 0.660, 0.455] },
    grass_gold: { value: [0.722, 0.701, 0.450] },
    lime_patches: { value: [11.0, 3.4] },
    sage_patches: { value: 26.0 },
    gold_patches: { value: 38.0 },
    floor_light: { value: 0.8 },
    far_shade: { value: 0.77 },
    zone_size: { value: 17.0 },
    zone_light: { value: [0.96, 1.06] },
    field_size: { value: 150.0 },
    fields: { value: 0.31 },
    light_wrap: { value: 0.5 },
    tone_step: { value: [0.26, 0.68] },
    shade_floor: { value: 0.55 },
    swell_light: { value: 0.84 },
    short_tint: { value: 0.1 },
  };
}
