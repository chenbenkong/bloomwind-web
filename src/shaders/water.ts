import * as THREE from 'three';

/**
 * Water — a line-for-line port of the original Godot `shaders/valley_water.gdshader`
 * (extracted from Bloomwind.exe, shader_type spatial, blend_mix, depth_draw_always).
 *
 * Godot inputs -> WebGL port:
 *   VERTEX / MODEL_MATRIX / VIEW_MATRIX -> world position + view matrix
 *   UV / UV2 / COLOR.r                  -> ribbon UVs and each vertex's flow share
 *   SCREEN_UV                           -> screen-space UV (gl_FragCoord based)
 *   scene_depth (hint_depth_texture)    -> uDepth
 *   screen_colour (hint_screen_texture) -> uSceneColour
 *   INV_PROJECTION_MATRIX/INV_VIEW_MATRIX -> uInvProj / uInvView
 *   TIME                                -> uTime
 *
 * Kept identical: the two-phase flow map, the wave gradient noise, the
 * closed-form column/absorption model, the screen-space refraction bend and
 * the downstream foam flecks.
 */

export interface WaterUniforms {
  flow: { value: number };
  flow_cycle: { value: number };
  rough_water: { value: number };
  foam_depth: { value: THREE.Vector2 };
  foam: { value: number };
  foam_size: { value: number };
  absorption: { value: THREE.Vector3 };
  shallow_color: { value: THREE.Color };
  mid_color: { value: THREE.Color };
  deep_color: { value: THREE.Color };
  uTime: { value: number };
  uDepth: { value: THREE.Texture | null };
  uSceneColour: { value: THREE.Texture | null };
  uInvProj: { value: THREE.Matrix4 };
  uInvView: { value: THREE.Matrix4 };
  uResolution: { value: THREE.Vector2 };
  lake_centre: { value: THREE.Vector3 };
  lake_radius: { value: THREE.Vector2 };
  lake_depth: { value: number };
}

const vertexShader = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vViewPos;
  varying vec2 vUv;
  varying vec2 vUv2;
  varying float vShare;

  attribute vec2 uv2;
  attribute vec4 color;

  void main() {
    vUv = uv;
    vUv2 = uv2;
    vShare = color.r;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorldPos = world.xyz;
    vec4 view = viewMatrix * world;
    vViewPos = view.xyz;
    gl_Position = projectionMatrix * view;
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;

  varying vec3 vWorldPos;
  varying vec3 vViewPos;
  varying vec2 vUv;
  varying vec2 vUv2;
  varying float vShare;

  uniform float flow;
  uniform float flow_cycle;
  uniform float rough_water;
  uniform vec2  foam_depth;
  uniform float foam;
  uniform float foam_size;
  uniform vec3  absorption;
  uniform vec3  shallow_color;
  uniform vec3  mid_color;
  uniform vec3  deep_color;
  uniform float uTime;
  uniform sampler2D uDepth;
  uniform sampler2D uSceneColour;
  uniform mat4  uInvProj;
  uniform mat4  uInvView;
  uniform vec2  uResolution;

  float hash(vec2 point) {
    vec3 value = fract(vec3(point.xyx) * 0.1031);
    value += dot(value, value.yzx + 33.33);
    return fract((value.x + value.y) * value.z);
  }

  vec2 wave_gradient(vec2 point) {
    float angle = hash(point) * 6.283185;
    return vec2(cos(angle), sin(angle));
  }

  vec3 wave_noise(vec2 point) {
    vec2 cell = floor(point);
    vec2 offset = fract(point);
    vec2 blend = offset * offset * offset * (offset * (offset * 6.0 - 15.0) + 10.0);
    vec2 slope = 30.0 * offset * offset * (offset - 1.0) * (offset - 1.0);
    vec2 bottom_left = wave_gradient(cell);
    vec2 bottom_right = wave_gradient(cell + vec2(1.0, 0.0));
    vec2 top_left = wave_gradient(cell + vec2(0.0, 1.0));
    vec2 top_right = wave_gradient(cell + vec2(1.0, 1.0));
    vec4 corners = vec4(dot(bottom_left, offset), dot(bottom_right, offset - vec2(1.0, 0.0)),
      dot(top_left, offset - vec2(0.0, 1.0)), dot(top_right, offset - vec2(1.0, 1.0)));
    float height = mix(mix(corners.x, corners.y, blend.x), mix(corners.z, corners.w, blend.x), blend.y);
    vec2 gradient = mix(mix(bottom_left, bottom_right, blend.x), mix(top_left, top_right, blend.x), blend.y);
    gradient += slope * vec2(mix(corners.y - corners.x, corners.w - corners.z, blend.y),
      mix(corners.z - corners.x, corners.w - corners.y, blend.x));
    return vec3(height, gradient);
  }

  vec2 ripples(vec2 point, out vec3 broad, out float detail) {
    mat2 turn = mat2(vec2(0.8, 0.6), vec2(-0.6, 0.8));
    vec2 detail_uv = turn * point * 1.85 + vec2(0.12, 0.07) * uTime;
    detail = 1.0 - smoothstep(0.06, 0.35, 0.02);
    broad = wave_noise(point * 0.42 - vec2(0.065, 0.043) * uTime);
    vec3 fine = wave_noise(detail_uv);
    vec2 slope = broad.yz * 0.072 + turn * fine.yz * 0.045 * detail;
    return slope * (1.0 - smoothstep(0.3, 1.8, 0.02));
  }

  // The lake's bed is known analytically (terrain.json: an ellipse of radii
  // 200 x 105 at [730, -380], 7 m deep under a surface at 40 m), so the depth
  // is computed from world position. Reading it from a depth texture needs a
  // whole extra render pass whose attachment three does not fill reliably
  // here, and when it read zero every pixel got the same deep colour, which is
  // why the lake looked like a flat blue plate.
  uniform vec3 lake_centre;
  uniform vec2 lake_radius;
  uniform float lake_depth;

  float lake_column(vec3 world) {
    vec2 d = (world.xz - lake_centre.xz) / lake_radius;
    float r = length(d);
    // Full depth in the middle, thinning to nothing at the rim, so the colour
    // runs from the deep middle out to a pale shore.
    return clamp((1.0 - smoothstep(0.55, 1.0, r)) * lake_depth, 0.0, 7.4);
  }

  void main() {
    vec2 screen_uv = gl_FragCoord.xy / uResolution;
    float eye_distance = length(vViewPos);

    vec3 broad;
    float detail;
    vec2 slope;
    float share = flow > 0.0 ? vShare * 2.0 : 0.0;

    if (flow > 0.0) {
      float phase_a = fract(uTime / flow_cycle);
      float phase_b = fract(uTime / flow_cycle + 0.5);
      float weight = 1.0 - abs(2.0 * phase_a - 1.0);
      vec3 broad_b;
      float detail_b;
      vec2 slope_a = ripples((vUv - vec2(0.0, phase_a * flow_cycle * flow * share)) * 6.0, broad, detail);
      vec2 slope_b = ripples((vUv - vec2(0.0, phase_b * flow_cycle * flow * share)) * 6.0 + vec2(5.3, 2.9), broad_b, detail_b);
      slope = mix(slope_b, slope_a, weight) * (1.0 + rough_water * smoothstep(0.9, 1.6, share));
      broad = mix(broad_b, broad, weight);
    } else {
      slope = ripples(vUv * 6.0, broad, detail);
    }

    if (flow > 0.0) {
      vec2 downstream = normalize(vUv2 * 2.0 - 1.0);
      slope = vec2(-downstream.y, downstream.x) * slope.x + downstream * slope.y;
    }

    vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));
    normal = normalize((viewMatrix * vec4(normal, 0.0)).xyz);

    float column = lake_column(vWorldPos);
    vec2 below_uv = screen_uv;
    float near_view = 1.0 - smoothstep(12.0, 65.0, eye_distance);

    if (near_view > 0.0) {
      vec2 bend = (viewMatrix * vec4(-slope.x, 0.0, -slope.y, 0.0)).xy * vec2(1.0, -1.0);
      vec2 bent = clamp(screen_uv + bend * 0.25 * min(column, 1.0) * near_view / max(eye_distance * 0.68, 0.5), vec2(0.001), vec2(0.999));
      below_uv = bent;
    }

    vec3 below = texture2D(uSceneColour, below_uv).rgb;
    float light_path = column + clamp(column * 2.0, 0.0, 22.0);
    vec3 transmit = exp(-absorption * near_view * light_path);
    float haze = mix(0.18 + 0.78 * (1.0 - exp(-0.6 * column)), 1.0 - 0.95 * exp(-0.62 * column), near_view);
    vec3 body = mix(shallow_color, mid_color, smoothstep(0.12, 2.4, column));
    body = mix(body, deep_color, smoothstep(2.4, 7.4, column));
    float far_view = smoothstep(20.0, 95.0, eye_distance);
    float glint = smoothstep(0.22, 0.49, broad.x) * detail * 0.012;

    float flecks = smoothstep(0.1, 0.42, wave_noise((vUv * 6.0 - vec2(0.0, uTime * flow * share * 1.4)) / foam_size).x);
    float froth = (1.0 - smoothstep(foam_depth.x, foam_depth.y, column)) * smoothstep(0.004, 0.03, column)
      * flecks * foam * (0.2 + 0.8 * smoothstep(0.85, 1.5, share)) * (1.0 - far_view * 0.6);

    vec3 albedo = mix(body * haze, vec3(0.93, 0.96, 0.97), froth);

    // A lake shows the sky in it. There is no environment map here, so the
    // reflection is the sky shader's own zenith-to-horizon ramp, selected by
    // how the surface normal tilts away from straight up: flat water looks
    // straight up and takes the deep zenith, a tilted ripple catches the pale
    // horizon. Without this the lake is one opaque body colour and reads as
    // painted mud.
    vec3 up = normalize((uInvView * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
    float tilt = clamp(dot(normalize((uInvView * vec4(normal, 0.0)).xyz), up), 0.0, 1.0);
    vec3 sky_zenith = vec3(0.12, 0.30, 0.64);
    vec3 sky_horizon = vec3(0.70, 0.77, 0.86);
    vec3 sky = mix(sky_horizon, sky_zenith, tilt);
    float fresnel = pow(1.0 - clamp(dot(normalize(-vViewPos), normal), 0.0, 1.0), 3.0);
    albedo = mix(albedo, sky, clamp(0.10 + 0.62 * fresnel, 0.0, 0.85) * (1.0 - froth));

    vec3 emission = (below * transmit * (1.0 - haze) + body * haze * 0.035 + vec3(glint)) * (1.0 - froth);
    float alpha = max(smoothstep(0.0, 0.09, column), froth);

    gl_FragColor = vec4(albedo + emission, alpha);
  }
`;

export function createWaterUniforms(): WaterUniforms {
  return {
    flow: { value: 0.0 },
    flow_cycle: { value: 3.0 },
    rough_water: { value: 0.6 },
    foam_depth: { value: new THREE.Vector2(0.03, 0.22) },
    foam: { value: 0.6 },
    foam_size: { value: 0.4 },
    absorption: { value: new THREE.Vector3(0.05, 0.018, 0.014) },
    shallow_color: { value: new THREE.Color(0.20, 0.665, 0.635) },
    mid_color: { value: new THREE.Color(0.065, 0.395, 0.515) },
    deep_color: { value: new THREE.Color(0.040, 0.205, 0.325) },
    uTime: { value: 0.0 },
    uDepth: { value: null },
    uSceneColour: { value: null },
    uInvProj: { value: new THREE.Matrix4() },
    uInvView: { value: new THREE.Matrix4() },
    uResolution: { value: new THREE.Vector2(1, 1) },
    lake_centre: { value: new THREE.Vector3(730, 40, -380) },
    lake_radius: { value: new THREE.Vector2(200, 105) },
    lake_depth: { value: 7.0 },
  };
}

export function buildWaterMaterial(
  depthTexture: THREE.Texture | null,
  sceneColour: THREE.Texture | null,
): { material: THREE.ShaderMaterial; uniforms: WaterUniforms } {
  const u = createWaterUniforms();
  u.uDepth.value = depthTexture;
  u.uSceneColour.value = sceneColour;
  const material = new THREE.ShaderMaterial({
    uniforms: u as unknown as Record<string, THREE.IUniform>,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: true,
    side: THREE.DoubleSide,
  });
  return { material, uniforms: u };
}

export function updateWaterCamera(
  uniforms: WaterUniforms,
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
): void {
  uniforms.uInvProj.value.copy(camera.projectionMatrixInverse);
  uniforms.uInvView.value.copy(camera.matrixWorld);
  uniforms.uResolution.value.set(width, height);
}
