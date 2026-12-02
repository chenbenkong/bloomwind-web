import * as THREE from 'three';

/**
 * Mist — a line-for-line port of the original Godot `shaders/valley_mist.gdshader`
 * (extracted from Bloomwind.exe, shader_type spatial, unshaded, full-screen pass).
 *
 * Godot inputs -> WebGL port:
 *   VERTEX / POSITION (clip-space quad) -> gl_Position = vec4(position.xy, 0, 1)
 *   SCREEN_UV                          -> vUv (0..1)
 *   depth_tex (hint_depth_texture)     -> uDepth (DepthTexture, nearest)
 *   INV_PROJECTION_MATRIX / INV_VIEW_MATRIX -> uInvProj / uInvView
 *   ALBEDO / ALPHA                     -> gl_FragColor
 *
 * Exponential height fog integrated in closed form along the eye ray, with a
 * near fade so the meadow round the rider stays crisp, drifting patches and a
 * warm tint towards the sun — all numerically identical to the original.
 */

export interface MistUniforms {
  mist_colour: { value: THREE.Color };
  sun_colour: { value: THREE.Color };
  brightness: { value: number };
  sun_direction: { value: THREE.Vector3 };
  sun_glow: { value: number };
  floor_height: { value: number };
  falloff: { value: number };
  density: { value: number };
  near_fade: { value: THREE.Vector2 };
  most: { value: number };
  patch_size: { value: number };
  patchiness: { value: number };
  drift: { value: THREE.Vector2 };
  uDepth: { value: THREE.Texture | null };
  uInvProj: { value: THREE.Matrix4 };
  uInvView: { value: THREE.Matrix4 };
  uCameraPos: { value: THREE.Vector3 };
}

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = position.xy * 0.5 + 0.5;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;

  varying vec2 vUv;

  uniform vec3  mist_colour;
  uniform vec3  sun_colour;
  uniform float brightness;
  uniform vec3  sun_direction;
  uniform float sun_glow;
  uniform float floor_height;
  uniform float falloff;
  uniform float density;
  uniform vec2  near_fade;
  uniform float most;
  uniform float patch_size;
  uniform float patchiness;
  uniform vec2  drift;

  uniform sampler2D uDepth;
  uniform mat4  uInvProj;
  uniform mat4  uInvView;

  float hash(vec2 point) {
    vec3 value = fract(vec3(point.xyx) * 0.1031);
    value += dot(value, value.yzx + 33.33);
    return fract((value.x + value.y) * value.z);
  }

  float noise(vec2 point) {
    vec2 cell = floor(point);
    vec2 blend = fract(point);
    blend = blend * blend * (3.0 - 2.0 * blend);
    return mix(mix(hash(cell), hash(cell + vec2(1.0, 0.0)), blend.x),
      mix(hash(cell + vec2(0.0, 1.0)), hash(cell + vec2(1.0)), blend.x), blend.y);
  }

  // 0..1, soft, mean about 0.5.
  float patches(vec2 point) {
    return noise(point) * 0.65 + noise(point * 2.3 + vec2(7.1, 3.7)) * 0.35;
  }

  void main() {
    float depth = texture2D(uDepth, vUv).x;
    // Nothing drawn here (the sky beyond the far plane): no mist.
    if (depth >= 0.999999) {
      discard;
    }

    vec4 view = uInvProj * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    view.xyz /= view.w;
    vec3 world = (uInvView * vec4(view.xyz, 1.0)).xyz;
    vec3 eye = (uInvView * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vec3 ray = world - eye;
    float dist = length(ray);

    // density * exp(-(y - floor) / falloff) summed from the eye to the point.
    float rise = ray.y / falloff;
    float along = abs(rise) > 0.0001 ? (1.0 - exp(-rise)) / rise : 1.0 - 0.5 * rise;
    float optical = density * dist * exp(-(eye.y - floor_height) / falloff) * along;
    optical *= mix(1.0 - patchiness, 1.0 + patchiness, patches((world.xz - drift) / patch_size));

    float amount = (1.0 - exp(-optical)) * smoothstep(near_fade.x, near_fade.y, dist);
    float toward_sun = pow(max(dot(ray / dist, sun_direction), 0.0), 5.0);
    vec3 albedo = mix(mist_colour, sun_colour, toward_sun * sun_glow) * brightness;

    gl_FragColor = vec4(albedo, min(amount, most));
  }
`;

export function createMistUniforms(): MistUniforms {
  return {
    mist_colour: { value: new THREE.Color(0.86, 0.89, 0.97) },
    sun_colour: { value: new THREE.Color(1.0, 0.88, 0.7) },
    brightness: { value: 1.0 },
    sun_direction: { value: new THREE.Vector3(-0.39, 0.62, 0.68).normalize() },
    sun_glow: { value: 0.5 },
    floor_height: { value: 10.0 },
    falloff: { value: 24.0 },
    density: { value: 0.0006 },
    near_fade: { value: new THREE.Vector2(40.0, 260.0) },
    most: { value: 0.35 },
    patch_size: { value: 420.0 },
    patchiness: { value: 0.5 },
    drift: { value: new THREE.Vector2(0.0, 0.0) },
    uDepth: { value: null },
    uInvProj: { value: new THREE.Matrix4() },
    uInvView: { value: new THREE.Matrix4() },
    uCameraPos: { value: new THREE.Vector3() },
  };
}

/**
 * A full-screen mist pass. Add it last to the scene; it samples the depth
 * buffer that the renderer produced for everything drawn before it.
 */
export function buildMist(depthTexture: THREE.Texture | null): {
  mesh: THREE.Mesh;
  uniforms: MistUniforms;
} {
  const u = createMistUniforms();
  u.uDepth.value = depthTexture;
  const geo = new THREE.PlaneGeometry(2, 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: u as unknown as Record<string, THREE.IUniform>,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'mist';
  mesh.frustumCulled = false;
  mesh.renderOrder = 10000;
  return { mesh, uniforms: u };
}

/** Call every frame before rendering: the pass needs the camera's matrices. */
export function updateMistCamera(
  uniforms: MistUniforms,
  camera: THREE.PerspectiveCamera,
): void {
  uniforms.uInvProj.value.copy(camera.projectionMatrixInverse);
  uniforms.uInvView.value.copy(camera.matrixWorld);
  uniforms.uCameraPos.value.setFromMatrixPosition(camera.matrixWorld);
}
