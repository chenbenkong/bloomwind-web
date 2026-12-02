import * as THREE from 'three';

/**
 * Fireflies - port of fireflies.gdshader.
 * At night, over the grass and by the camp: small yellow-green lights
 * wandering in slow loops, each blinking on its own beat.
 */
const vertexShader = [
  'attribute float instanceId;',
  'uniform float clock;',
  'uniform float size;',
  'varying float vAlpha;',
  'varying vec2 vUv;',
  'float hash(float value) {',
  '  return fract(sin(value * 12.9898) * 43758.5453);',
  '}',
  'void main() {',
  '  vUv = uv;',
  '  vec3 home = modelMatrix[3].xyz;',
  '  float seed = hash(instanceId + 0.71);',
  '  float t = clock + seed * 50.0;',
  '  vec3 point = home + vec3(',
  '    sin(t * 0.37 + seed * 9.0) * 0.55 + sin(t * 0.91 + seed * 3.0) * 0.18,',
  '    sin(t * 0.53 + seed * 5.0) * 0.22,',
  '    cos(t * 0.29 + seed * 7.0) * 0.55 + cos(t * 0.83 + seed * 2.0) * 0.18);',
  '  float reach = length(cameraPosition - point);',
  '  float radius = max(0.03, reach * size);',
  '  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);',
  '  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);',
  '  vec3 world = point + (right * position.x + up * position.y) * radius * 2.0;',
  '  float beat = fract(clock / mix(5.0, 8.0, seed) + seed * 3.1);',
  '  vAlpha = smoothstep(0.0, 0.08, beat) * (1.0 - smoothstep(0.16, 0.32, beat));',
  '  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);',
  '}',
].join('\n');

const fragmentShader = [
  'precision highp float;',
  'varying float vAlpha;',
  'varying vec2 vUv;',
  'uniform vec4 tint;',
  'uniform float brightness;',
  'uniform float amount;',
  'void main() {',
  '  float d = length(vUv - 0.5) * 2.0;',
  '  float glowAmt = exp(-d * d * 12.0) + exp(-d * d * 3.0) * 0.3;',
  '  gl_FragColor = vec4(tint.rgb * brightness, clamp(glowAmt * vAlpha * amount, 0.0, 1.0));',
  '}',
].join('\n');

export function buildFirefliesMaterial(): { material: THREE.ShaderMaterial; uniforms: Record<string, unknown> } {
  const uniforms: Record<string, unknown> = {
    clock: { value: 0.0 },
    amount: { value: 0.0 },
    tint: { value: new THREE.Vector4(0.86, 1.0, 0.45, 1.0) },
    brightness: { value: 2.2 },
    size: { value: 0.0032 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as { [k: string]: THREE.IUniform },
    vertexShader,
    fragmentShader,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  return { material, uniforms };
}
