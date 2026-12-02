import * as THREE from 'three';
import { VALLEY_FLORA_GLSL, floraUniforms } from './valley_flora.js';
import { VALLEY_GRASS_COLOUR_GLSL, grassColourUniforms } from './valley_grass_colour.js';
import { VALLEY_DETAIL_GLSL, detailUniforms } from './valley_detail.js';

/**
 * Grass — line-for-line port of `valley_grass.gdshader` (14,609 chars).
 *
 * Godot inputs -> WebGL port:
 *   MODEL_MATRIX[3]      -> instance origin (per-clump model matrix)
 *   INV_VIEW_MATRIX[0/3] -> camera basis / eye position
 *   VERTEX / NORMAL      -> position / normal
 *   UV / UV2 / COLOR     -> uv / uv2 / color attributes
 *   TIME                 -> uTime
 *   FRONT_FACING         -> gl_FrontFacing
 *   light()              -> folded into the fragment stage (meadow_light + through)
 */

export type GrassUniforms = Record<string, unknown>;

const vertexShader = /* glsl */ `
  attribute vec2 uv2;
  attribute vec4 color;

  // Packed into vec4s to stay inside WebGL1's varying budget
  // (13 varyings / 21 slots would overflow the common 16-slot limit).
  varying vec4 vA;   // along, heightShare, bladeShade, gust
  varying vec4 vB;   // clumpHue, worn, shortness, zone
  varying vec4 vT;   // topColour.rgb, ducked
  varying vec3 vF;   // floorColour.rgb
  varying vec3 vR;   // farColour.rgb
  varying vec3 vViewPos;


  uniform float uTime;
  uniform float max_half_width;
  uniform float patch_height;
  uniform bool distant_grass;
  uniform float face_camera;
  uniform vec2 widen_over;
  uniform float widen;
  uniform vec2 tallness;
  uniform vec2 zone_tallness;
  uniform float short_grass;
  uniform float edge_grass;
  uniform float edge_reach;
  uniform float under_flowers;
  uniform float mound_depth;
  uniform float mound;
  uniform float wind_bend;
  uniform float flutter;
  uniform float wake_bend;

  ${VALLEY_FLORA_GLSL}
  ${VALLEY_GRASS_COLOUR_GLSL}
  ${VALLEY_DETAIL_GLSL}

  void main() {
    // Under InstancedMesh three hands us instanceMatrix (and never touches
    // modelMatrix, which stays the identity), so each clump takes its own
    // world origin from there; a plain Mesh still works through modelMatrix.
#ifdef USE_INSTANCING
    mat4 worldMat = modelMatrix * instanceMatrix;
#else
    mat4 worldMat = modelMatrix;
#endif
    vec3 origin = worldMat[3].xyz;
    vec4 dice;
    vec2 spot = flora_spot(origin, dice);

    float edge_distance = distance(spot, field_centre) + (grass_noise(spot / 13.0) - 0.5) * 16.0;
    float handover = smoothstep(50.0, 68.0, edge_distance);
    float coverage = distant_grass ? handover * (1.0 - smoothstep(68.0, reach, edge_distance)) : 1.0 - handover;
    float pick = flora_hash(uv2 * 731.0 + dice.xy * 97.0);
    float reach_left = smoothstep(pick * 0.78, pick * 0.78 + 0.22, coverage);

    vec4 ground = vec4(0.0);
    vec4 detail = vec4(0.0);
    vec3 swell = vec3(0.0);
    float growth = 1.0;
    float stature = 0.0;
    float grows = 0.0;

    if (reach_left > 0.0) {
      ground = flora_ground_smooth(spot);
      detail = worn_detail(spot, detail_at_lod(spot));
      swell = grass_swell(spot);
      grows = smoothstep(0.2, 0.42, ground.r) * (1.0 - max(earth_at(spot, detail.x), gravel_at(spot, detail.w, detail.z)))
        * above_water(detail.z) * (1.0 - thin_gaps(spot, detail.y));
      growth = mix(short_grass, 1.0, smoothstep(0.5, 0.88, ground.r))
        * mix(edge_grass, 1.0, smoothstep(0.0, edge_reach, min(detail.x, detail.w))) * (1.0 - 0.35 * detail.y);
      stature = mix(tallness.x, tallness.y, swell.x) * mix(0.88, 1.12, dice.w) * growth
        * mix(zone_tallness.x, zone_tallness.y, grass_zone_share(spot))
        * (1.0 - under_flowers * smoothstep(0.3, 0.8, ground.g));
    }
    float tall = stature * reach_left;

    if (grows > 0.02 + dice.z * 0.35 && tall > 0.05) {
      float eye_distance = distance(cameraPosition.xz, spot);
      float appearance = smoothstep(10.0, 88.0, eye_distance);
      float spread = mix(0.9, 1.15, dice.x) * (distant_grass ? 2.3 : 1.0);
      float turn = dice.y * 6.2831853;

      float lean_angle = color.g * 6.2831853;
      vec2 across = vec2(sin(lean_angle), -cos(lean_angle));
      float offset = (color.b * 2.0 - 1.0) * max_half_width;
      vec3 middle = position - vec3(across.x, 0.0, across.y) * offset;
      vec2 root = flora_turn(uv2, turn) * spread;
      vec2 lean = flora_turn(middle.xz - uv2, turn) * tall;
      float lift = middle.y * tall;
      across = flora_turn(across, turn);
      vec2 root_world = spot + root;

      vec2 wind_way = normalize(vec2(island_wind_x, island_wind_z) + vec2(0.0001, 0.0));
      float phase = color.r * 23.0 + dot(root_world, vec2(1.9, 1.3));
      vec2 wake_push = vec2(0.0);
      if (!distant_grass) {
        wake_push = flora_wake(root_world) * wake_bend;
      }
      vec2 push = flora_wind(root_world, uTime) * wind_bend
        + wind_way * sin(uTime * (2.1 + color.r * 1.4) + phase) * flutter
        + vec2(-wind_way.y, wind_way.x) * sin(uTime * 1.7 + phase * 1.3) * flutter * 0.5
        + wake_push;
      float bend = uv.y * lift;
      lean += push * bend;
      lift -= dot(push, push) * bend * 0.3;

      vec2 right = vec2(viewMatrix[0][0], viewMatrix[2][0]);
      right = length(right) > 0.001 ? normalize(right) : across;
      vec2 width_way = normalize(mix(across * (dot(across, right) < 0.0 ? -1.0 : 1.0), right, face_camera));
      float eye = distance(cameraPosition.xz, root_world);
      float widened = 1.0 + widen * smoothstep(widen_over.x, widen_over.y, eye);

      vec3 slope_normal = flora_normal(spot);
      float ground_y = flora_height(spot) - dot(slope_normal.xz, root) / slope_normal.y;
      vec3 world_pos = vec3(root_world.x, ground_y, root_world.y) + vec3(lean.x, lift, lean.y)
        + vec3(width_way.x, 0.0, width_way.y) * offset * widened * (distant_grass ? 1.7 : 1.0);

      vec3 mound_way = normalize(vec3(root.x + lean.x, lift + mound_depth, root.y + lean.y));
      vec3 swell_tilt = vec3(-swell.y, 0.0, -swell.z) * swell_light;
      vec3 nrm = normalize(slope_normal + ((mound_way - vec3(0.0, 1.0, 0.0)) * mound + swell_tilt)
        * (1.0 - appearance));

      vA = vec4(uv.y,
        clamp(middle.y * stature / max(patch_height * tallness.y * growth, 0.0001), 0.0, 1.0),
        color.r,
        flora_gust(root_world, uTime));
      vB = vec4((dice.x - 0.5) * 0.6 + (grass_noise(spot / 4.0 + 17.0) - 0.5) * 1.2,
        max(1.0 - smoothstep(0.0, edge_reach, detail.x), detail.y * 0.6),
        grass_short(ground.r) * smoothstep(0.2, 0.42, ground.r),
        grass_zone(spot));
      vT = vec4(grass_top_at(spot), appearance);
      vec3 ground_swell = grass_swell_detail(spot, 1.0 - smoothstep(35.0, 110.0, eye_distance));
      vR = grass_far_colour(spot,
        mix(ground_swell.x, 0.5, 0.7 * smoothstep(90.0, 260.0, eye_distance)), ground.r);
      vF = worn_floor(vR, detail);

      vec4 mv = viewMatrix * vec4(world_pos, 1.0);
      vViewPos = mv.xyz;
      gl_Position = projectionMatrix * mv;
      // normal is unused downstream (light is folded in the fragment stage)
    } else {
      vA = vec4(0.0); vB = vec4(0.0); vT = vec4(0.0);
      vF = vec3(0.0); vR = vec3(0.0); vViewPos = vec3(0.0);
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    }
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;

  // Packed into vec4s to stay inside WebGL1's varying budget
  // (13 varyings / 21 slots would overflow the common 16-slot limit).
  varying vec4 vA;   // along, heightShare, bladeShade, gust
  varying vec4 vB;   // clumpHue, worn, shortness, zone
  varying vec4 vT;   // topColour.rgb, ducked
  varying vec3 vF;   // floorColour.rgb
  varying vec3 vR;   // farColour.rgb
  varying vec3 vViewPos;

  uniform float translucency;
  uniform float along_light;
  uniform float root_blend;
  uniform float blade_shades;
  uniform float clump_hues;
  uniform float dry_tips;
  uniform vec3 dry_tip;
  uniform float gust_light;
  uniform vec3 grass_root;
  uniform vec3 grass_deep;
  uniform vec3 grass_mid;
  uniform vec3 grass_lime;
  uniform vec3 grass_gold;
  uniform float short_tint;
  uniform vec3 sun_direction;
  uniform float sun_intensity;
  uniform vec3 ambient_color;
  uniform float ambient_intensity;
  uniform float light_wrap;
  uniform vec2 tone_step;
  uniform float shade_floor;

  float meadow_light_f(float facing) {
    float wrapped = clamp((facing + light_wrap) / (1.0 + light_wrap), 0.0, 1.0);
    return mix(shade_floor, 1.0, smoothstep(tone_step.x, tone_step.y, wrapped));
  }

  void main() {
    float up = mix(vA.y, vA.x, along_light);
    vec3 colour = mix(grass_root, grass_deep, smoothstep(0.02, 0.16, up));
    colour = mix(colour, grass_mid, smoothstep(0.08, 0.34, up));
    colour = mix(colour, vT.rgb, smoothstep(0.45, 0.85, up));
    colour = mix(colour, grass_lime, smoothstep(0.8, 1.0, up) * 0.5);
    colour *= (1.0 + (vA.z - 0.5) * 2.0 * blade_shades) * vB.w;
    colour = mix(colour, grass_gold, max(vB.y * 0.35, vB.z * short_tint));

    float hue = clamp(vB.x, -1.0, 1.0) * clump_hues;
    colour *= hue > 0.0 ? mix(vec3(1.0), vec3(1.12, 1.02, 0.72), hue) : mix(vec3(1.0), vec3(0.84, 0.97, 1.25), -hue);
    colour = mix(colour, dry_tip, step(1.0 - dry_tips, vA.z) * smoothstep(0.6, 1.0, vA.x) * smoothstep(0.4, 0.8, vA.y) * 0.6);
    colour = mix(colour, grass_lime * 1.1, vA.w * vA.x * vA.x * gust_light);
    colour = mix(colour, vR, vT.w);

    vec3 albedo = mix(vF, colour, smoothstep(0.0, root_blend, vA.x));

    // light(): meadow_light on the facing, plus light through the tips.
    vec3 V = normalize(-vViewPos);
    vec3 L = normalize(sun_direction);
    float facing = gl_FrontFacing ? dot(normalize(vec3(0.0, 1.0, 0.0)), L) : dot(normalize(vec3(0.0, -1.0, 0.0)), L);
    float through = pow(clamp(dot(V, -L), 0.0, 1.0), 4.0) * vA.x * vA.x * translucency * (1.0 - vT.w);
    float lambert = meadow_light_f(facing) + through;

    vec3 lit = albedo * (sun_intensity * lambert * vec3(1.0, 0.96, 0.88) + ambient_color * ambient_intensity);
    gl_FragColor = vec4(clamp(lit, 0.0, 1.0), 1.0);
  }
`;

export function buildGrassMaterial(
  heights: THREE.Texture,
  heightsSmooth: THREE.Texture,
  groundMask: THREE.Texture,
  groundSmooth: THREE.Texture,
  detailMap: THREE.Texture,
  wearMap: THREE.Texture,
  distant = false,
): { material: THREE.ShaderMaterial; uniforms: GrassUniforms } {
  const uniforms: GrassUniforms = {
    ...floraUniforms(),
    ...grassColourUniforms(),
    ...detailUniforms(),
    uTime: { value: 0 },
    max_half_width: { value: 0.025 },
    patch_height: { value: 0.81 },
    distant_grass: { value: distant },
    face_camera: { value: 1.0 },
    widen_over: { value: [8.0, 45.0] },
    widen: { value: 1.5 },
    tallness: { value: [0.6, 1.95] },
    zone_tallness: { value: [1.2, 0.8] },
    short_grass: { value: 0.27 },
    edge_grass: { value: 0.28 },
    edge_reach: { value: 1.2 },
    under_flowers: { value: 0.0 },
    mound_depth: { value: 0.22 },
    mound: { value: 0.49 },
    translucency: { value: 0.40 },
    along_light: { value: 0.25 },
    root_blend: { value: 0.3 },
    blade_shades: { value: 0.045 },
    clump_hues: { value: 0.26 },
    dry_tips: { value: 0.12 },
    dry_tip: { value: [0.81, 0.795, 0.53] },
    wind_bend: { value: 0.45 },
    flutter: { value: 0.07 },
    wake_bend: { value: 1.15 },
    gust_light: { value: 0.39 },
    sun_direction: { value: new THREE.Vector3(0.4, 0.7, 0.6) },
    sun_intensity: { value: 1.0 },
    ambient_color: { value: new THREE.Vector3(0.53, 0.67, 0.8) },
    ambient_intensity: { value: 0.42 },
  };
  (uniforms.heights as { value: unknown }).value = heights;
  (uniforms.heights_smooth as { value: unknown }).value = heightsSmooth;
  (uniforms.ground_mask as { value: unknown }).value = groundMask;
  (uniforms.ground_smooth as { value: unknown }).value = groundSmooth;
  (uniforms.detail_map as { value: unknown }).value = detailMap;
  (uniforms.valley_wear as { value: unknown }).value = wearMap;

  const material = new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    vertexShader,
    fragmentShader,
    side: THREE.DoubleSide,
  });
  return { material, uniforms };
}
