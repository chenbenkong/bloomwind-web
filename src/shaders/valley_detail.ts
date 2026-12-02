/**
 * The fine ground map — port of `valley_detail.gdshaderinc`.
 * The wear texture is optional here (null when the game has none).
 */
export const VALLEY_DETAIL_GLSL = /* glsl */ `






uniform sampler2D detail_map;
uniform vec4 detail_grid;
uniform vec4 detail_ranges;
uniform float earth_ragged;
uniform float earth_soft;
uniform float grass_islands;
uniform float gravel_ragged;
uniform float gravel_tufts;
uniform float thin_fleck;
uniform float wear_bare;
uniform vec3 path_light;
uniform vec3 path_dark;
uniform float dry_fringe;
uniform sampler2D valley_wear;

const vec3 WEAR_GRID = vec3(-1100.0, 2.0, 1101.0);

float wear_at(vec2 spot) {
  return texture2D(valley_wear, ((spot - WEAR_GRID.x) / WEAR_GRID.y + 0.5) / WEAR_GRID.z).r;
}

vec4 worn_detail(vec2 spot, vec4 detail) {
  float wear = wear_at(spot);
  detail.y = max(detail.y, wear * 0.9);
  detail.x = min(detail.x, (wear_bare - wear) * 6.0);
  return detail;
}

float thin_gaps(vec2 spot, float thin) {
  if (thin < 0.01) {
    return 0.0;
  }
  float gap = grass_noise(spot / thin_fleck + 61.0) * 0.7 + grass_noise(spot / (thin_fleck * 0.37) + 13.0) * 0.3;
  return 1.0 - smoothstep(thin * 0.9 - 0.06, thin * 0.9 + 0.06, gap);
}

vec2 detail_uv(vec2 spot) {
  return ((spot - detail_grid.xy) / detail_grid.z + 0.5) / detail_grid.w;
}

vec4 detail_decode(vec4 raw) {
  return vec4((0.5 - raw.r) * detail_ranges.x, raw.g, mix(detail_ranges.y, detail_ranges.z, raw.b),
    (0.5 - raw.a) * detail_ranges.x);
}

vec4 detail_at(vec2 spot) {
  return detail_decode(texture2D(detail_map, detail_uv(spot)));
}

vec4 detail_at_lod(vec2 spot) {
  return detail_decode(texture2D(detail_map, detail_uv(spot)));
}

float earth_at(vec2 spot, float edge) {
  if (edge > earth_ragged + earth_soft) {
    return 0.0;
  }
  float ragged = grass_noise(spot / 1.3 + 3.7) * 0.65 + grass_noise(spot / 0.4 + 9.1) * 0.35;
  float bare = 1.0 - smoothstep(-earth_soft, earth_soft, edge + (ragged - 0.5) * 2.0 * earth_ragged);
  float island = smoothstep(1.0 - grass_islands, 1.0 - grass_islands + 0.12, grass_noise(spot / 2.3 + 51.0))
    * (1.0 - smoothstep(0.35, 1.0, -edge));
  return bare * (1.0 - island);
}

float gravel_at(vec2 spot, float edge, float above) {
  if (edge > gravel_ragged + earth_soft) {
    return 0.0;
  }
  float ragged = grass_noise(spot / 0.9 + 21.3) * 0.6 + grass_noise(spot / 0.33 + 4.9) * 0.4;
  float gravel = 1.0 - smoothstep(-earth_soft, earth_soft, edge + (ragged - 0.5) * 2.0 * gravel_ragged);
  float tufts = smoothstep(1.0 - gravel_tufts, 1.0 - gravel_tufts + 0.1, grass_noise(spot / 1.6 + 77.0))
    * smoothstep(0.15, 0.35, above);
  return gravel * (1.0 - tufts);
}

float above_water(float above) {
  return smoothstep(0.02, 0.07, above);
}

vec3 dry_soil_colour() {
  return mix(path_dark, grass_gold * 0.85, 0.35);
}

vec3 fringe_colour() {
  return mix(grass_gold, path_dark, 0.35);
}

vec3 worn_floor(vec3 floor_col, vec4 detail) {
  float fringe = 1.0 - smoothstep(0.0, 1.0, detail.x);
  floor_col = mix(floor_col, fringe_colour(), fringe * dry_fringe * 0.5);
  return mix(floor_col, dry_soil_colour(), detail.y * 0.5);
}
`;

export function detailUniforms() {
  return {
    detail_map: { value: null as unknown },
    detail_grid: { value: [-1100.0, -1100.0, 1.0, 2201.0] },
    detail_ranges: { value: [8.0, -1.0, 3.0, 0.0] },
    earth_ragged: { value: 0.3 },
    earth_soft: { value: 0.05 },
    grass_islands: { value: 0.3 },
    gravel_ragged: { value: 0.35 },
    gravel_tufts: { value: 0.22 },
    thin_fleck: { value: 0.8 },
    wear_bare: { value: 0.9 },
    path_light: { value: [0.82, 0.75, 0.58] },
    path_dark: { value: [0.68, 0.6, 0.46] },
    dry_fringe: { value: 0.4 },
    valley_wear: { value: null as unknown },
  };
}
