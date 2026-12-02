/**
 * The meadow's ground — port of `meadow_terrain.gdshaderinc`.
 * Twin of MeadowTerrain.height(); every constant kept verbatim.
 */

export const MEADOW_TERRAIN_GLSL = /* glsl */ `



const vec2 MEADOW_UP = vec2(-0.4694716, -0.8829476);
const vec2 MEADOW_ACROSS = vec2(0.8829476, -0.4694716);
const vec2 MEADOW_FOOT = vec2(25.820938, 48.562118);
const float MEADOW_CREST = 90.0;
const float MEADOW_RISE = 4.5;
const vec4 MEADOW_RIDGE = vec4(1.1, 74.0, 104.0, 160.0);
const vec3 MEADOW_RIDGE_A = vec3(0.105, 3.9, 0.55);
const vec3 MEADOW_RIDGE_B = vec3(0.046, 2.1, 0.3);
const vec3 MEADOW_RIDGE_C = vec3(0.23, 4.0, 0.15);

float meadow_height(vec2 point) {
  vec2 from_foot = point - MEADOW_FOOT;
  float along = dot(from_foot, MEADOW_UP);
  float side = dot(from_foot, MEADOW_ACROSS);
  float rise = smoothstep(0.0, MEADOW_CREST, along) - 0.7 * smoothstep(MEADOW_CREST, MEADOW_CREST + 150.0, along);
  float wave = sin(side * MEADOW_RIDGE_A.x + MEADOW_RIDGE_A.y) * MEADOW_RIDGE_A.z
    + sin(side * MEADOW_RIDGE_B.x + MEADOW_RIDGE_B.y) * MEADOW_RIDGE_B.z
    + sin(side * MEADOW_RIDGE_C.x + MEADOW_RIDGE_C.y) * MEADOW_RIDGE_C.z;
  float ridge = MEADOW_RIDGE.x * wave * smoothstep(MEADOW_RIDGE.y, MEADOW_CREST, along)
    * (1.0 - smoothstep(MEADOW_RIDGE.z, MEADOW_RIDGE.w, along));
  return MEADOW_RISE * rise * (1.0 - 0.55 * smoothstep(50.0, 140.0, abs(side))) + ridge;
}


`;
