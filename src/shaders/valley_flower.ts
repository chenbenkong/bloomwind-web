import * as THREE from 'three';
import { VALLEY_FLORA_GLSL, floraUniforms } from './valley_flora.js';
import { VALLEY_GRASS_COLOUR_GLSL, grassColourUniforms } from './valley_grass_colour.js';
import { VALLEY_DETAIL_GLSL, detailUniforms } from './valley_detail.js';

/**
 * The valley's flowers — line-for-line port of the Godot
 * `shaders/valley_flower.gdshader` (clumps of up to three five-petalled
 * flowers placed and bent by valley_flora.gdshaderinc, in the colour the
 * ground mask gives the spot: white, pink, lilac).
 *
 * Godot inputs -> WebGL port:
 *   MODEL_MATRIX[3]  -> modelMatrix[3], the clump's origin in the world, which
 *                       the spot it stands at and every die it rolls come from.
 *                       Each clump is therefore its own Mesh (as each stone is
 *                       in valley_pebble.ts): three injects both modelMatrix and
 *                       — under USE_INSTANCING — its own instanceMatrix, so a
 *                       shader that declared instanceMatrix itself would fail to
 *                       link, and one that reads it would fail to compile
 *                       anywhere else. The model matrix's origin is the one
 *                       origin available in every case.
 *   VERTEX           -> position. Godot's render_mode world_vertex_coords made
 *                       VERTEX a world-space point, so the original's
 *                       VERTEX - origin was the clump-local corner; in three
 *                       position is already model-local, so local is position
 *                       and the world point is rebuilt from the spot.
 *   NORMAL           -> normal, turned about up with the clump (the model's own
 *                       turn is not carried into it, as the grass does not
 *                       either: a clump is turned only by this shader)
 *   UV.x             -> uv.x, the flower's rank in its clump (0, 1, 2); GLSL ES
 *                       1.00 has no round(), so it is floor(uv.x + 0.5)
 *   COLOR            -> the `color` attribute: alpha 1 marks a petal, rgb a
 *                       shade the petal colour is multiplied by; the greens mark
 *                       stems and leaves, the rest the heart
 *   TIME             -> uTime
 *   FRONT_FACING     -> gl_FrontFacing (the model is cull_disabled, so a back
 *                       face's normal is turned over before it is lit)
 *   light()          -> folded into the fragment stage: the meadow's wrap and
 *                       shade floor (meadow_light) plus the light through the
 *                       petals towards the sun, as the original had them
 *
 * Textures: heights, ground_mask, detail_map and valley_wear are the valley's
 * own (see valley_grass.ts); without them nothing grows, because the ground
 * mask's green is what says where a flower may stand.
 */

export type FlowerUniforms = Record<string, unknown>;

const vertexShader = /* glsl */ `
  attribute vec4 color;

  uniform float uTime;
  uniform vec4 white;
  uniform vec4 pink;
  uniform vec4 lilac;
  uniform float flower_height;
  uniform float height_scale;
  uniform float stem_lift;
  uniform vec2 sizes;
  uniform float drift_size;
  uniform vec2 drift_thickness;
  uniform float facet_contrast;
  uniform float sky_light;

  varying vec3 vPetalColour;
  varying float vPetal;
  varying float vLeafy;
  varying vec2 vFlowerSpot;
  varying float vLeafUp;
  varying vec3 vWorldNormal;
  varying vec3 vView;

  ${VALLEY_FLORA_GLSL}
  ${VALLEY_GRASS_COLOUR_GLSL}
  ${VALLEY_DETAIL_GLSL}

  void main() {
    vPetalColour = vec3(0.0);
    vPetal = 0.0;
    vLeafy = 0.0;
    vFlowerSpot = vec2(0.0);
    vLeafUp = 0.0;

    vec3 origin = modelMatrix[3].xyz;
    vec4 dice;
    vec2 spot = flora_spot(origin, dice);
    vec4 ground = flora_ground(spot);
    // None on the bare earth or the gravel, or in the water (the fine ground
    // map: the mask's flowers are 2.5 m samples).
    vec4 detail = worn_detail(spot, detail_at_lod(spot));
    float open = (1.0 - max(earth_at(spot, detail.x), gravel_at(spot, detail.w, detail.z))) * step(0.06, detail.z)
      * (1.0 - 0.85 * detail.y);
    float drift = smoothstep(0.25, 0.8, grass_noise(spot / drift_size + 2.7));
    float here = ground.g * mix(drift_thickness.x, drift_thickness.y, drift) * flora_reach(spot) * open;
    float rank = floor(uv.x + 0.5);
    float thick = smoothstep(0.15 + rank * 0.2, 0.6 + rank * 0.2, here);
    float shown = rank < 0.5 ? 1.0 : step(fract((dice.y + rank * 0.37) * 11.3), thick);
    float size = step(dice.z, here) * shown * mix(sizes.x, sizes.y, dice.w) * smoothstep(0.0, 0.25, here);

    vec3 world = vec3(0.0);
    vec3 world_normal = vec3(0.0, 1.0, 0.0);
    if (size > 0.0) {
      vec3 local = position;
      float turn = dice.w * 6.2831 + dice.x * 3.0;
      local.xz = flora_turn(local.xz, turn);
      local *= size;
      float lift = stem_lift * mix(0.05, 1.2, fract(dice.x * 7.31 + rank * 0.43));
      local.y += lift * size * smoothstep(0.0, 0.22, local.y);
      local.y += flower_height * (height_scale - 1.0) * size
        * smoothstep(0.0, flower_height * size * 0.5, local.y);
      float full = (flower_height * height_scale + lift) * size;
      float share = clamp(local.y / full, 0.0, 1.0);
      vec2 bend = flora_wind(spot + dice.xy * 3.0, uTime) * 0.45 + flora_wake(spot) * 1.25;
      local.xz += bend * share * share * full;
      local.y -= dot(bend, bend) * share * 0.22 * full;
      world = vec3(spot.x, flora_height(spot), spot.y) + local;
      vec3 facet = vec3(flora_turn(normal.xz, turn), normal.y).xzy;
      world_normal = normalize(mix(facet, vec3(0.0, 1.0, 0.0), sky_light));
      // Down among the blades a flower is in their shade.
      float among = mix(0.72, 1.0, smoothstep(0.3, 0.85, local.y));
      if (color.a > 0.5) {
        vec3 chosen = ground.b < 0.33 ? white.rgb : (ground.b < 0.66 ? pink.rgb : lilac.rgb);
        float pick = fract(dice.y * 7.0 + rank * 0.31);
        chosen *= mix(vec3(1.0), vec3(0.98, 0.84, 0.88), smoothstep(0.55, 1.0, pick));
        chosen = mix(chosen, vec3(0.98, 0.95, 0.92), (1.0 - smoothstep(0.0, 0.45, pick)) * 0.3);
        // Among the blades the petals take some of their green.
        vec3 bounce = mix(vec3(0.86, 1.0, 0.84), vec3(1.0), smoothstep(0.72, 1.0, among));
        vPetalColour = chosen * mix(1.0, color.r, facet_contrast) * among * bounce;
        vPetal = 1.0;
      } else if (color.g > color.r * 1.1) {
        // Stems and leaves: the grass's greens (fragment()), as light or
        // dark as their own.
        vPetalColour = vec3(clamp(color.g / 0.42, 0.7, 1.15) * among);
        vLeafy = 1.0;
        vFlowerSpot = spot;
        vLeafUp = smoothstep(0.08, 0.6, local.y);
      } else {
        // The heart.
        vPetalColour = color.rgb * 0.92 * among;
      }
    }
    // Nothing grows here: every corner at one point, drawn as nothing, without
    // the wind and wake (the original moved VERTEX to the origin).

    vWorldNormal = world_normal;
    vec4 view = viewMatrix * vec4(world, 1.0);
    vView = view.xyz;
    gl_Position = projectionMatrix * view;
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;

  varying vec3 vPetalColour;
  varying float vPetal;
  varying float vLeafy;
  varying vec2 vFlowerSpot;
  varying float vLeafUp;
  varying vec3 vWorldNormal;
  varying vec3 vView;

  uniform float see_through;
  uniform vec3 sun_direction;
  uniform float sun_intensity;
  uniform vec3 ambient_color;
  uniform float ambient_intensity;

  ${VALLEY_GRASS_COLOUR_GLSL}

  void main() {
    vec3 nrm = gl_FrontFacing ? vWorldNormal : -vWorldNormal;
    // Stems and leaves take the grass's greens, lit as far up as they are.
    vec3 albedo = vLeafy > 0.5
      ? mix(grass_deep, mix(grass_mid, grass_top_at(vFlowerSpot), 0.5), vLeafUp) * vPetalColour.r
      : vPetalColour;

    // light(): the meadow's wrap and shade floor, and light through the petals.
    vec3 V = normalize(-vView);
    vec3 L = normalize(sun_direction);
    float through = pow(clamp(dot(V, -L), 0.0, 1.0), 3.0) * see_through * (0.4 + 0.6 * vPetal);
    float facing = dot(normalize(nrm), L);
    float lambert = meadow_light(facing) + through;

    vec3 lit = albedo * (sun_intensity * lambert * vec3(1.0, 0.96, 0.88) + ambient_color * ambient_intensity);
    gl_FragColor = vec4(clamp(lit, 0.0, 1.0), 1.0);
  }
`;

export function createFlowerUniforms(): FlowerUniforms {
  return {
    ...floraUniforms(),
    ...grassColourUniforms(),
    ...detailUniforms(),
    uTime: { value: 0.0 },
    white: { value: new THREE.Vector4(0.87, 0.86, 0.79, 1.0) },
    pink: { value: new THREE.Vector4(0.87, 0.65, 0.71, 1.0) },
    lilac: { value: new THREE.Vector4(0.73, 0.67, 0.85, 1.0) },
    flower_height: { value: 0.7 },
    height_scale: { value: 1.5 },
    stem_lift: { value: 0.32 },
    sizes: { value: [0.5, 0.85] },
    drift_size: { value: 5.0 },
    drift_thickness: { value: [0.42, 1.6] },
    facet_contrast: { value: 0.6 },
    sky_light: { value: 0.55 },
    see_through: { value: 0.3 },
    sun_direction: { value: new THREE.Vector3(0.4, 0.7, 0.6) },
    sun_intensity: { value: 1.0 },
    ambient_color: { value: new THREE.Vector3(0.53, 0.67, 0.8) },
    ambient_intensity: { value: 0.42 },
  };
}

export function buildFlowerMaterial(
  heights?: THREE.Texture | null,
  groundMask?: THREE.Texture | null,
  detailMap?: THREE.Texture | null,
  wearMap?: THREE.Texture | null,
): { material: THREE.ShaderMaterial; uniforms: FlowerUniforms } {
  const uniforms = createFlowerUniforms();
  if (heights) (uniforms.heights as { value: unknown }).value = heights;
  if (groundMask) (uniforms.ground_mask as { value: unknown }).value = groundMask;
  if (detailMap) (uniforms.detail_map as { value: unknown }).value = detailMap;
  if (wearMap) (uniforms.valley_wear as { value: unknown }).value = wearMap;

  const material = new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as { [k: string]: THREE.IUniform },
    vertexShader,
    fragmentShader,
    // render_mode cull_disabled
    side: THREE.DoubleSide,
  });
  return { material, uniforms };
}

export const buildValleyFlowerMaterial = buildFlowerMaterial;
