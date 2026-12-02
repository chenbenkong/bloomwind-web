import * as THREE from 'three';

/**
 * The valley's trees and bushes — line-for-line port of the Godot
 * `shaders/valley_tree.gdshader` (tree_canopy.py's cards: leaf-cluster cards
 * turned to face the camera, conifer tufts, cores and wood).
 *
 * Godot inputs -> WebGL port:
 *   CUSTOM0        -> attribute custom0 (w: 1 leaf card, 2 conifer tuft, 0 wood;
 *                     xyz the card's own centre)
 *   CUSTOM1        -> attribute custom1 (xyz the clump's centre, w its radius)
 *   CUSTOM2        -> attribute custom2 (xyz the crown's centre)
 *   COLOR          -> attribute color (the tree's own colour, alpha 1 on leaves)
 *   UV / UV2       -> uv (the leaf atlas) / uv2 (the card's corners, metres
 *                     across and up the screen)
 *   MODEL_MATRIX   -> modelMatrix (each tree its own object: root, uniform
 *                     scale, and the model's turn about up)
 *   MODELVIEW_MATRIX -> modelViewMatrix
 *   PROJECTION_MATRIX[3][3] -> false: Godot's shadow pass is the
 *                     orthographic one. This port has no shadow pass, so the
 *                     cards always face the camera and never sink; both terms
 *                     stay in the code, driven by that one flag, so a shadow
 *                     pass added later inherits them
 *   VERTEX, NORMAL -> position, normal (render_mode skip_vertex_transform, so
 *                     the port builds the view-space vertex itself)
 *   TIME           -> uTime
 *   FRONT_FACING   -> gl_FrontFacing
 *   v * MODEL_MATRIX -> the same row-form product, written out as the dot with
 *                     each column (mat4 * vec4 is the other direction)
 *   light()        -> folded into the fragment stage: the tree's own wrap and
 *                     soft step from shade to light, the cool it leaves in the
 *                     shade, the glow of leaves against the sun and their sunny
 *                     rim, over the valley's sun and ambient. ATTENUATION is 1:
 *                     a ShaderMaterial gets no shadow map, so the crown's own
 *                     shading term (self_shadow) is the no-op it is in the
 *                     original when nothing is in the way.
 *   ALPHA_SCISSOR_THRESHOLD -> `if (alpha < 0.5) discard` (a raw ShaderMaterial
 *                     gets no alphatest chunk from three)
 *
 * The leaf atlas is optional here (null leaves the cards solid white).
 */

export type TreeUniforms = Record<string, unknown>;

const vertexShader = /* glsl */ `
  attribute vec4 color;
  attribute vec4 custom0;
  attribute vec4 custom1;
  attribute vec4 custom2;
  attribute vec2 uv2;

  uniform float uTime;
  uniform float island_wind_x;
  uniform float island_wind_z;
  uniform float far_grow;
  uniform vec2 far_over;
  uniform float droop_turn;
  uniform float shadow_sink;
  uniform float sway_period;
  uniform float sway;
  uniform float flutter;
  uniform float flutter_speed;

  varying float vFoliage;
  varying float vCard;
  varying vec4 vClump;
  varying vec3 vCrown;
  varying vec3 vView;
  varying vec3 vNormal;
  varying vec3 vColor;
  varying vec2 vUv;

  // The wind's push (world space, m) on a point 'height' m up a tree whose
  // root is at 'root'.
  vec3 wind_push(vec3 root, float height, float time) {
    vec2 wind = vec2(island_wind_x, island_wind_z);
    float strength = length(wind);
    vec2 way = strength > 0.0001 ? wind / strength : vec2(1.0, 0.0);
    vec2 across = vec2(-way.y, way.x);
    // The meadow's gusts rolling past, and a slow sway of the tree's own.
    float wave = 0.5 + 0.5 * sin(dot(root.xz, way) * 0.16 - time * 0.75 + sin(dot(root.xz, across) * 0.05) * 1.7);
    wave *= wave;
    float phase = dot(root.xz, vec2(0.37, 0.23));
    float swing = 6.2831853 / sway_period;
    vec2 lean = way * clamp(strength * 4.0, 0.0, 1.0) * (0.3 + 0.9 * wave)
      + way * 0.2 * sin(time * swing + phase) + across * 0.12 * sin(time * swing * 0.77 + phase * 1.7);
    float bend = max(height, 0.0) * max(height, 0.0) / 100.0;
    return vec3(lean.x, 0.0, lean.y) * sway * bend;
  }

  // The wind's push into the model's space (a uniform scale and a turn about
  // up), as Godot's row-form product vec4 * MODEL_MATRIX.
  vec3 push_to_model(vec3 push, float scale) {
    return vec3(dot(push, modelMatrix[0].xyz), dot(push, modelMatrix[1].xyz),
      dot(push, modelMatrix[2].xyz)) / (scale * scale);
  }

  void main() {
    float kind = custom0.w;
    vCard = step(0.5, kind);
    float conifer = step(1.5, kind);
    vFoliage = color.a;
    vColor = color.rgb;
    vUv = uv;
    vec3 local = mix(position, custom0.xyz, vCard);
    float scale = length(modelMatrix[0].xyz);
    vec3 root = modelMatrix[3].xyz;
    local += push_to_model(wind_push(root, local.y * scale, uTime), scale);
    vec3 clump_centre = custom1.xyz
      + push_to_model(wind_push(root, custom1.y * scale, uTime), scale);
    vec3 crown_centre = custom2.xyz
      + push_to_model(wind_push(root, custom2.y * scale, uTime), scale);
    vClump = vec4((modelViewMatrix * vec4(clump_centre, 1.0)).xyz, custom1.w * scale);
    vCrown = (modelViewMatrix * vec4(crown_centre, 1.0)).xyz;

    vec4 view = modelViewMatrix * vec4(local, 1.0);
    vec3 view_normal = normalize((modelViewMatrix * vec4(normal, 0.0)).xyz);
    if (vCard > 0.5) {
      // The sun's shadow pass is the orthographic one.
      float shadow_pass = 0.0;
      float far = smoothstep(far_over.x, far_over.y, -view.z) * (1.0 - shadow_pass);
      float phase = dot(custom0.xyz, vec3(1.3, 0.7, 1.1)) + dot(root.xz, vec2(0.37, 0.23));
      float turn = conifer * view_normal.x * droop_turn
        + flutter * vFoliage * sin(uTime * flutter_speed + phase) * (0.6 + 0.4 * sin(uTime * 0.31 + phase * 0.5));
      float c = cos(turn);
      float s = sin(turn);
      vec2 offset = mat2(vec2(c, s), vec2(-s, c)) * uv2;
      view.xy += offset * scale * (1.0 + far_grow * far);
      view.z -= shadow_pass * shadow_sink * length(uv2) * scale;
    }
    vView = view.xyz;
    vNormal = view_normal;
    gl_Position = projectionMatrix * view;
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;

  // viewMatrix is three's own fragment-stage uniform: declaring it here again
  // fails the compile.
  varying float vFoliage;
  varying float vCard;
  varying vec4 vClump;
  varying vec3 vCrown;
  varying vec3 vView;
  varying vec3 vNormal;
  varying vec3 vColor;
  varying vec2 vUv;

  uniform sampler2D leaves;
  uniform vec2 leaf_tone;
  uniform float leaf_saturation;
  uniform float crown_share;
  uniform float lift;
  uniform float clump_shade;
  uniform float light_wrap;
  uniform vec2 tone_step;
  uniform float sunny;
  uniform float shade_floor;
  uniform vec3 shade_tint;
  uniform float self_shadow;
  uniform float translucency;
  uniform vec3 glow;
  uniform float rim;
  uniform vec3 sun_direction;
  uniform float sun_intensity;
  uniform vec3 ambient_color;
  uniform float ambient_intensity;

  void main() {
    vec4 leaf = texture2D(leaves, vUv);
    float alpha = mix(1.0, leaf.a, vCard);
    // ALPHA_SCISSOR_THRESHOLD: the atlas's cut-out, card by card.
    if (alpha < 0.5) {
      discard;
    }
    vec3 tint = vColor * mix(1.0, mix(leaf_tone.x, leaf_tone.y, leaf.r), vCard);
    vec3 nrm = vNormal;
    if (vClump.w > 0.0) {
      vec3 up = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
      vec3 out_of_clump = normalize(vView - vClump.xyz);
      vec3 out_of_crown = normalize(vView - vCrown);
      nrm = normalize(mix(out_of_clump, out_of_crown, crown_share) + up * lift);
      tint *= 1.0 - clump_shade * (0.5 - 0.5 * dot(out_of_clump, up));
    } else if (!gl_FrontFacing) {
      // Wood: lit by its own normal whichever side is seen.
      nrm = -nrm;
    }
    float gray = dot(tint, vec3(0.2126, 0.7152, 0.0722));
    vec3 albedo = mix(tint, vec3(gray), vFoliage * (1.0 - leaf_saturation));

    // light(): the tree's own wrap, the cool it leaves in the shade, the glow
    // of leaves against the sun and their sunny rim.
    vec3 L = normalize(sun_direction);
    vec3 V = normalize(-vView);
    float facing = dot(normalize(nrm), L);
    float wrapped = clamp((facing + light_wrap) / (1.0 + light_wrap), 0.0, 1.0);
    float attenuation = 1.0;
    float lit = smoothstep(tone_step.x, tone_step.y, wrapped)
      * mix(1.0, attenuation, self_shadow);
    vec3 shade = mix(shade_tint * shade_floor, vec3(0.36, 0.39, 0.42), vFoliage * 0.5);
    vec3 tone = mix(shade, vec3(sunny), lit);
    float side = 1.0 - abs(dot(normalize(nrm), V));
    float against = pow(clamp(dot(V, -L), 0.0, 1.0), 3.0);
    float through = against * (0.35 + 0.65 * side) * translucency * vFoliage
      * mix(1.0, attenuation, 0.5);
    float edge = side * side * side * rim * lit * vFoliage;
    vec3 light_tone = tone + glow * (through + edge);

    vec3 out_lit = albedo * (sun_intensity * light_tone * vec3(1.0, 0.96, 0.88)
      + ambient_color * ambient_intensity);
    gl_FragColor = vec4(clamp(out_lit, 0.0, 1.0), alpha);
  }
`;

export function createTreeUniforms(): TreeUniforms {
  return {
    uTime: { value: 0.0 },
    leaves: { value: null as unknown },
    island_wind_x: { value: 1.0 },
    island_wind_z: { value: 0.0 },
    leaf_tone: { value: [0.87, 1.03] },
    leaf_saturation: { value: 0.865 },
    far_grow: { value: 0.2 },
    far_over: { value: [60.0, 600.0] },
    droop_turn: { value: 0.5 },
    shadow_sink: { value: 0.8 },
    sway: { value: 0.16 },
    sway_period: { value: 5.5 },
    flutter: { value: 0.03 },
    flutter_speed: { value: 1.6 },
    crown_share: { value: 0.5 },
    lift: { value: 0.12 },
    clump_shade: { value: 0.135 },
    light_wrap: { value: 0.6 },
    tone_step: { value: [0.16, 0.8] },
    sunny: { value: 0.88 },
    shade_floor: { value: 0.3 },
    shade_tint: { value: new THREE.Vector3(0.66, 0.8, 1.0) },
    self_shadow: { value: 0.45 },
    translucency: { value: 0.335 },
    glow: { value: new THREE.Vector3(1.0, 0.94, 0.66) },
    rim: { value: 0.0675 },
    sun_direction: { value: new THREE.Vector3(0.4, 0.7, 0.6) },
    sun_intensity: { value: 1.0 },
    ambient_color: { value: new THREE.Vector3(0.53, 0.67, 0.8) },
    ambient_intensity: { value: 0.42 },
  };
}

export function buildTreeMaterial(
  leafAtlas?: THREE.Texture | null,
): { material: THREE.ShaderMaterial; uniforms: TreeUniforms } {
  const uniforms = createTreeUniforms();
  if (leafAtlas) (uniforms.leaves as { value: unknown }).value = leafAtlas;

  const material = new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as { [k: string]: THREE.IUniform },
    vertexShader,
    fragmentShader,
    // render_mode cull_disabled, with ALPHA_SCISSOR_THRESHOLD in the shader.
    side: THREE.DoubleSide,
  });
  return { material, uniforms };
}

export const buildValleyTreeMaterial = buildTreeMaterial;
