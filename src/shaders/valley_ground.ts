import * as THREE from 'three';
import { VALLEY_GRASS_COLOUR_GLSL, grassColourUniforms } from './valley_grass_colour.js';
import { VALLEY_DETAIL_GLSL, detailUniforms } from './valley_detail.js';
import { MEADOW_GRASS_GLSL } from './meadow_grass.js';

/**
 * Ground — a line-for-line port of `valley_ground.gdshader` (18,240 chars).
 *
 * Godot inputs -> WebGL port:
 *   VERTEX/MODEL_MATRIX  -> position / modelMatrix (skirt via attribute `skirt`)
 *   heights (texelFetch) -> uHeights (R32F, NEAREST)
 *   heights_smooth       -> uHeightsSmooth (R32F, LINEAR)
 *   ground_mask          -> uGroundMask (RGBA8, LINEAR)
 *   UV.x = 1 (skirt)     -> aSkirt attribute
 *   light()              -> folded into the fragment stage as a lambert term
 *                           modulated by meadow_light()/earth_light() exactly
 *                           as the original's DIFFUSE_LIGHT line does.
 */

export interface GroundUniforms extends Record<string, { value: unknown }> {}

const vertexShader = /* glsl */ `
  attribute float aSkirt;

  uniform sampler2D heights;
  uniform vec2 grid_origin;
  uniform float grid_spacing;
  uniform int grid_size;
  uniform float skirt_depth;
  uniform float cell;

  varying vec3 vWorldPos;
  varying float vEyeDistance;

  float height_texel(vec2 texel) {
    return texture2D(heights, (clamp(texel, vec2(0.0), vec2(float(grid_size - 1))) + 0.5) / float(grid_size)).r;
  }

  void main() {
    vec2 world_xz = (modelMatrix * vec4(position, 1.0)).xz;
    vec2 texel = floor((world_xz - grid_origin) / grid_spacing + 0.5);
    float stp = max(1.0, floor(cell / grid_spacing + 0.5));
    float height = height_texel(texel);
    float west = height_texel(texel - vec2(stp, 0.0));
    float east = height_texel(texel + vec2(stp, 0.0));
    float north = height_texel(texel - vec2(0.0, stp));
    float south = height_texel(texel + vec2(0.0, stp));
    float drop = max(max(abs(west - height), abs(east - height)), max(abs(north - height), abs(south - height)));
    vec3 p = vec3(world_xz.x, height - aSkirt * (skirt_depth * stp + drop), world_xz.y);
    vWorldPos = vec3(world_xz.x, height, world_xz.y);
    vec4 mv = viewMatrix * vec4(p, 1.0);
    vEyeDistance = length(mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;

  varying vec3 vWorldPos;
  varying float vGrassy;
  varying float vEarthy;
  varying float vEyeDistance;

  uniform sampler2D heights;
  uniform sampler2D heights_smooth;
  uniform sampler2D ground_mask;
  uniform vec2 grid_origin;
  uniform float grid_spacing;
  uniform int grid_size;
  uniform float dapple;
  uniform vec3 rock;
  uniform vec3 far_rock;
  uniform vec3 snow;
  uniform vec3 bank;
  uniform vec3 pebble_a;
  uniform vec3 pebble_b;
  uniform vec3 pebble_c;
  uniform vec3 pebble_d;
  uniform vec3 sand;
  uniform vec2 pebbles_until;
  uniform float far_earth;
  uniform float damp_shore;
  uniform float damp_height;
  uniform vec3 bank_earth;
  uniform float stone_grid;
  uniform float stone_chance;
  uniform float stones_until;
  uniform float damp_edge;
  uniform float green_specks;
  uniform float earth_kinds;
  uniform vec2 stoniness;
  uniform vec3 clay;
  uniform vec3 sandy;
  uniform vec3 white;
  uniform vec3 pink;
  uniform vec3 lilac;
  uniform float bloom_strength;
  uniform vec2 bloom_from;
  uniform vec2 bloom_flat;
  uniform vec3 sun_direction;
  uniform float sun_intensity;
  uniform vec3 ambient_color;
  uniform float ambient_intensity;

  ${VALLEY_GRASS_COLOUR_GLSL}
  ${VALLEY_DETAIL_GLSL}

  float height_texel2(vec2 texel) {
    return texture2D(heights, (clamp(texel, vec2(0.0), vec2(float(grid_size - 1))) + 0.5) / float(grid_size)).r;
  }


  float hash(vec2 point) {
    vec3 value = fract(vec3(point.xyx) * 0.1031);
    value += dot(value, value.yzx + 33.33);
    return fract((value.x + value.y) * value.z);
  }

  float value_noise(vec2 point) {
    vec2 cell_index = floor(point);
    vec2 inside = fract(point);
    vec2 blend = inside * inside * (3.0 - 2.0 * inside);
    float a = hash(cell_index);
    float b = hash(cell_index + vec2(1.0, 0.0));
    float c = hash(cell_index + vec2(0.0, 1.0));
    float d = hash(cell_index + vec2(1.0, 1.0));
    return mix(mix(a, b, blend.x), mix(c, d, blend.x), blend.y);
  }

  float pebble_cover(vec2 spot, float size, out vec3 stone) {
    vec2 grid = spot / size;
    vec2 base = floor(grid);
    float nearest = 8.0;
    vec2 owner = base;
    vec2 offset = vec2(0.0);
    float footprint = 0.02;
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec2 stone_cell = base + vec2(float(x), float(y));
        vec2 centre = stone_cell + vec2(hash(stone_cell), hash(stone_cell + 19.7)) * 0.8 + 0.1;
        vec2 away = grid - centre;
        float seed = hash(stone_cell + 4.1);
        float angle = seed * 6.28318;
        vec2 axis = vec2(cos(angle), sin(angle));
        vec2 local = vec2(dot(away, axis), dot(away, vec2(-axis.y, axis.x)));
        local /= vec2(1.0, mix(0.56, 0.85, seed)) * mix(0.23, 0.52, hash(stone_cell + 9.2));
        float gap = dot(local, local);
        if (gap < nearest) {
          nearest = gap;
          owner = stone_cell;
          offset = away;
        }
      }
    }
    float pick = hash(owner + 7.3);
    stone = pick < 0.3 ? pebble_a : (pick < 0.55 ? pebble_b : (pick < 0.8 ? pebble_c : pebble_d));
    stone *= 0.9 + 0.2 * hash(owner + 3.1);
    stone *= 1.04 - 0.15 * min(nearest, 1.0) - dot(offset, vec2(0.15, 0.12));
    return 1.0 - smoothstep(0.72, 1.02 + min(footprint, 0.35), nearest);
  }

  float earth_stones(vec2 spot, float chance, out vec3 stone, out float shade) {
    vec2 grid = spot / stone_grid;
    vec2 base = floor(grid);
    float cover = 0.0;
    shade = 0.0;
    stone = pebble_c;
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec2 owner = base + vec2(float(x), float(y));
        if (hash(owner + 4.7) > chance) {
          continue;
        }
        vec2 centre = owner + vec2(hash(owner + 1.3), hash(owner + 8.9)) * 0.7 + 0.15;
        float radius = mix(0.1, 0.3, hash(owner + 2.2));
        vec2 away = (grid - centre) * vec2(1.0, 1.0 + 0.6 * hash(owner + 6.1));
        float inside = 1.0 - smoothstep(radius * 0.7, radius, length(away));
        if (inside > cover) {
          cover = inside;
          float pick = hash(owner + 9.4);
          stone = pick < 0.35 ? pebble_b : (pick < 0.6 ? pebble_c : (pick < 0.85 ? pebble_a : pebble_d));
          stone = mix(stone, path_dark, 0.35) * (0.8 + 0.32 * clamp(0.5 - away.y / max(radius, 0.001), 0.0, 1.0));
        }
        shade = max(shade, 1.0 - smoothstep(radius, radius * 1.45, length(away + vec2(0.0, -0.25 * radius))));
      }
    }
    return cover;
  }

  float smooth_height(vec2 spot) {
    return texture2D(heights_smooth, ((spot - grid_origin) / grid_spacing + 0.5) / float(grid_size), 0.0).r;
  }

  void main() {
    vec2 spot = vWorldPos.xz;
    float eye_distance = vEyeDistance;
    vec3 world_normal = vec3(0.0, 1.0, 0.0);

    if (eye_distance < 90.0) {
      float west = smooth_height(spot - vec2(grid_spacing, 0.0));
      float east = smooth_height(spot + vec2(grid_spacing, 0.0));
      float north = smooth_height(spot - vec2(0.0, grid_spacing));
      float south = smooth_height(spot + vec2(0.0, grid_spacing));
      world_normal = normalize(vec3(west - east, 2.0 * grid_spacing, north - south));
    }

    float patches = value_noise(spot / 26.0 + 17.0);
    float fine = value_noise(spot / 4.0 + 3.0) * 0.6 + value_noise(spot / 1.6 + 9.0) * 0.4;
    float near = 1.0 - smoothstep(40.0, 160.0, eye_distance);
    vec4 growth = texture2D(ground_mask, ((spot - grid_origin) / grid_spacing + 0.5) / float(grid_size));
    vec4 detail = worn_detail(spot, detail_at(spot));
    float bare = earth_at(spot, detail.x);
    float gravel = gravel_at(spot, detail.w, detail.z);
    float under = 1.0 - smoothstep(-0.03, 0.03, detail.z);

    vec3 swell = grass_swell_detail(spot, 1.0 - smoothstep(35.0, 110.0, eye_distance));
    vec3 colour = grass_far_colour(spot, mix(swell.x, 0.5, 0.7 * smoothstep(90.0, 260.0, eye_distance)), growth.r);

    float dapples = value_noise(spot / 0.85 + 23.0) * 0.6 + value_noise(spot / 0.37 + 41.0) * 0.4;
    colour *= (1.0 + (fine - 0.5) * 0.165 * near) * (1.0 + (dapples - 0.5) * dapple * (1.0 - smoothstep(55.0, 130.0, eye_distance)));

    float close_flecks = 1.0 - smoothstep(60.0, 120.0, eye_distance);
    float gaps = thin_gaps(spot, detail.y) * close_flecks;
    vec3 dry_soil = dry_soil_colour() * (0.9 + 0.2 * fine);
    colour = mix(colour, dry_soil, gaps);
    colour = mix(colour, mix(colour, dry_soil, 0.3), detail.y * (1.0 - close_flecks));

    float shingle = max(max(gravel, under), 1.0 - smoothstep(0.05, 0.3, growth.r));
    vec3 ground_bare = mix(mix(pebble_a, pebble_b, 0.5), sand, 0.35);
    if (shingle > 0.001 && eye_distance < pebbles_until.y) {
      vec3 stone;
      float cover = pebble_cover(spot, 0.23, stone);
      vec3 close_col = mix(sand * (0.92 + 0.1 * value_noise(spot * 12.0)), stone, cover);
      ground_bare = mix(close_col, ground_bare, smoothstep(pebbles_until.x, pebbles_until.y, eye_distance));
    }
    colour = mix(colour, ground_bare, shingle);

    colour *= 1.0 - damp_shore * (1.0 - smoothstep(0.0, damp_height, detail.z)) * smoothstep(-0.03, 0.0, detail.z);

    float fringe = (1.0 - smoothstep(0.0, 1.0, detail.x)) * (1.0 - bare);
    float patchy = value_noise(spot / 0.9 + 33.0);
    colour = mix(colour, fringe_colour(), fringe * dry_fringe * smoothstep(0.2, 0.8, patchy));

    if (bare > 0.001) {
      vec3 earth = mix(path_dark, path_light, smoothstep(0.25, 0.75, fine * 0.7 + patches * 0.3));
      float kind = value_noise(spot / earth_kinds + 47.0);
      float soil = value_noise(spot / (earth_kinds * 1.8) + 83.0);
      earth = mix(earth, earth * clay / path_light, smoothstep(0.6, 0.85, soil) * 0.35);
      earth = mix(earth, sandy, (1.0 - smoothstep(0.15, 0.4, soil)) * 0.45);
      earth *= 1.0 + (value_noise(spot / 0.16 + 71.0) - 0.5) * 0.14 * near;
      earth *= 1.0 - damp_edge * (1.0 - smoothstep(0.0, 0.35, -detail.x));
      earth = mix(earth, bank_earth * (0.92 + 0.16 * fine), 0.8 * (1.0 - smoothstep(0.8, 1.7, detail.z))
        * smoothstep(-0.05, 0.05, detail.z));
      if (eye_distance < stones_until) {
        vec3 stone;
        float shade;
        float cover = earth_stones(spot, stone_chance * mix(stoniness.x, stoniness.y, smoothstep(0.3, 0.8, kind)), stone, shade);
        float shown = 1.0 - smoothstep(stones_until * 0.6, stones_until, eye_distance);
        earth *= 1.0 - 0.22 * shade * shown;
        earth = mix(earth, stone, cover * shown);
      }
      float speck = smoothstep(0.66, 0.8, value_noise(spot / 0.28 + 15.0)) * (1.0 - smoothstep(0.0, 0.45, -detail.x));
      earth = mix(earth, grass_mid * 0.85, speck * green_specks * near);
      earth = mix(earth, colour, far_earth * smoothstep(70.0, 260.0, eye_distance));
      colour = mix(colour, earth, bare);
    }

    vec3 petals = growth.b < 0.33 ? white : (growth.b < 0.66 ? pink : lilac);
    float speckle = smoothstep(0.5, 0.88, value_noise(spot * 1.1 + 5.0));
    float bloom = growth.g * smoothstep(bloom_from.x, bloom_from.y, eye_distance)
      * mix(speckle, 0.42, smoothstep(bloom_flat.x, bloom_flat.y, eye_distance));
    colour = mix(colour, petals, bloom * bloom_strength);

    float steep = smoothstep(0.17, 0.3, 1.0 - world_normal.y);
    colour = mix(colour, rock, steep);

    float lowland = (1.0 - steep) * (1.0 - smoothstep(140.0, 280.0, vWorldPos.y));
    float earthy = max(bare, gaps) * lowland;
    float grassy = smoothstep(0.05, 0.3, growth.r) * (1.0 - bare) * (1.0 - gaps) * (1.0 - shingle) * lowland;

    vec3 tilted = normalize(world_normal + vec3(-swell.y, 0.0, -swell.z) * swell_light
      * smoothstep(0.05, 0.3, growth.r) * (1.0 - bare) * (1.0 - shingle) * lowland
      * (1.0 - 0.75 * smoothstep(80.0, 260.0, eye_distance)));

    colour = mix(colour, far_rock, smoothstep(140.0, 280.0, vWorldPos.y) * 0.85);
    colour = mix(colour, snow, smoothstep(680.0, 760.0, vWorldPos.y) * (1.0 - steep * 0.5));

    // light(): the meadow's two-tone step for grass, a gentler one for earth.
    vec3 L = normalize(sun_direction);
    float facing = dot(normalize(tilted), L);
    float plain = clamp(facing, 0.0, 1.0);
    float earth_light = mix(shade_floor, 1.0, clamp((facing + light_wrap) / (1.0 + light_wrap) * 1.3 - 0.05, 0.0, 1.0));
    float lambert = mix(mix(plain, earth_light, earthy), meadow_light(facing), grassy);
    vec3 lit = colour * (sun_intensity * lambert * vec3(1.0, 0.96, 0.88) + ambient_color * ambient_intensity);

    gl_FragColor = vec4(clamp(lit, 0.0, 1.0), 1.0);
  }
`;

export function buildGroundMaterial(
  heights: THREE.Texture,
  heightsSmooth: THREE.Texture,
  groundMask: THREE.Texture,
  detailMap: THREE.Texture,
  wearMap: THREE.Texture,
): { material: THREE.ShaderMaterial; uniforms: GroundUniforms } {
  const uniforms: GroundUniforms = {
    ...grassColourUniforms(),
    ...detailUniforms(),
    heights: { value: heights },
    heights_smooth: { value: heightsSmooth },
    ground_mask: { value: groundMask },
    grid_origin: { value: [-2000.0, -2000.0] },
    grid_spacing: { value: 2.5 },
    grid_size: { value: 1601 },
    skirt_depth: { value: 3.0 },
    cell: { value: 2.5 },
    dapple: { value: 0.245 },
    rock: { value: [0.63, 0.58, 0.63] },
    far_rock: { value: [0.46, 0.46, 0.66] },
    snow: { value: [0.93, 0.94, 0.97] },
    bank: { value: [0.42, 0.45, 0.33] },
    pebble_a: { value: [0.72, 0.65, 0.56] },
    pebble_b: { value: [0.74, 0.66, 0.55] },
    pebble_c: { value: [0.84, 0.80, 0.70] },
    pebble_d: { value: [0.62, 0.55, 0.51] },
    sand: { value: [0.62, 0.57, 0.47] },
    pebbles_until: { value: [45.0, 110.0] },
    far_earth: { value: 0.35 },
    damp_shore: { value: 0.18 },
    damp_height: { value: 0.12 },
    bank_earth: { value: [0.5, 0.44, 0.37] },
    stone_grid: { value: 0.42 },
    stone_chance: { value: 0.22 },
    stones_until: { value: 60.0 },
    damp_edge: { value: 0.16 },
    green_specks: { value: 0.3 },
    earth_kinds: { value: 16.0 },
    stoniness: { value: [0.35, 2.6] },
    clay: { value: [0.7, 0.6, 0.5] },
    sandy: { value: [0.86, 0.8, 0.64] },
    white: { value: [0.87, 0.86, 0.79] },
    pink: { value: [0.87, 0.65, 0.71] },
    lilac: { value: [0.73, 0.67, 0.85] },
    bloom_strength: { value: 0.55 },
    bloom_from: { value: [35.0, 75.0] },
    bloom_flat: { value: [150.0, 420.0] },
    sun_direction: { value: new THREE.Vector3(0.4, 0.7, 0.6) },
    sun_intensity: { value: 1.0 },
    ambient_color: { value: new THREE.Vector3(0.53, 0.67, 0.8) },
    ambient_intensity: { value: 0.42 },
  };
  (uniforms.detail_map as { value: unknown }).value = detailMap;
  (uniforms.valley_wear as { value: unknown }).value = wearMap;

  const material = new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    vertexShader,
    fragmentShader,
    side: THREE.FrontSide,
  });
  return { material, uniforms };
}
