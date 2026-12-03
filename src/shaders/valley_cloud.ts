import * as THREE from 'three';

/**
 * Distant clouds — a line-for-line port of the Godot `shaders/valley_cloud.gdshader`
 * (786 chars, shader_type spatial, render_mode unshaded, cull_disabled,
 * fog_disabled, depth_prepass_alpha).
 *
 * Godot inputs -> WebGL port:
 *   COLOR (the model's vertex colour) -> attribute `color`, declared here so the
 *                          material does not depend on three's USE_COLOR flag
 *   VERTEX (local position) -> `position`, kept as a varying for the haze term
 *   UV / texture(cloud_mask, UV) -> uv / texture2D(cloud_mask, uv).r  (ES 1.0)
 *   ALBEDO + ALPHA, unshaded -> gl_FragColor
 *
 * depth_prepass_alpha is a depth prepass in Godot; the port draws the shells
 * transparent with depthWrite off, which sorts them the same way.
 */

export interface CloudUniforms {
  cloud_mask: { value: THREE.Texture | null };
  haze_colour: { value: number[] };
  sun_colour: { value: number[] };
  glow: { value: number };
}

const vertexShader = /* glsl */ `
  attribute vec4 color;

  varying vec2 vUv;
  varying vec3 vColour;
  varying vec3 vLocal;

  void main() {
    vUv = uv;
    vColour = color.rgb;
    vLocal = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;

  varying vec2 vUv;
  varying vec3 vColour;
  varying vec3 vLocal;

  uniform sampler2D cloud_mask;
  uniform vec3 haze_colour;
  uniform vec3 sun_colour;
  uniform float glow;

  void main() {
    float density = texture2D(cloud_mask, vUv).r;
    float opacity = smoothstep(0.06, 0.85, density);
    if (opacity < 0.02) {
      discard;
    }
    float haze = smoothstep(1800.0, 6500.0, length(vLocal)) * 0.16;
    vec3 colour = vColour * mix(vec3(1.0), sun_colour, 0.32);
    colour *= mix(0.35, 1.0, clamp(glow / 0.3, 0.0, 1.0));
    gl_FragColor = vec4(mix(colour, haze_colour, haze), opacity);
  }
`;

export function createCloudUniforms(): CloudUniforms {
  return {
    cloud_mask: { value: null },
    haze_colour: { value: [0.67, 0.71, 0.89] },
    sun_colour: { value: [1.0, 0.97, 0.92] },
    glow: { value: 0.3 },
  };
}

export function buildCloudMaterial(cloudMask: THREE.Texture | null = null): {
  material: THREE.ShaderMaterial;
  uniforms: CloudUniforms;
} {
  const uniforms = createCloudUniforms();
  uniforms.cloud_mask.value = cloudMask;
  const material = new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  return { material, uniforms };
}

export const buildValleyCloudMaterial = buildCloudMaterial;
