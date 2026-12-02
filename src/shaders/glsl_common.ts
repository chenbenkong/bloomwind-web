/**
 * Shared GLSL helpers, ported verbatim from the original Bloomwind shaders
 * extracted from Bloomwind.exe. Every hash / noise here is numerically
 * identical to the Godot source so the look matches.
 */

export const GLSL_HASH = /* glsl */ `
float hash(vec2 point) {
  vec3 value = fract(vec3(point.xyx) * 0.1031);
  value += dot(value, value.yzx + 33.33);
  return fract((value.x + value.y) * value.z);
}
`;

export const GLSL_NOISE = /* glsl */ `
float noise(vec2 point) {
  vec2 cell = floor(point);
  vec2 blend = fract(point);
  blend = blend * blend * (3.0 - 2.0 * blend);
  return mix(mix(hash(cell), hash(cell + vec2(1.0, 0.0)), blend.x),
    mix(hash(cell + vec2(0.0, 1.0)), hash(cell + vec2(1.0)), blend.x), blend.y);
}
`;

export const GLSL_FBM = /* glsl */ `
float fbm(vec2 point, int octaves) {
  float sum = 0.0;
  float amplitude = 0.5;
  for (int octave = 0; octave < 8; octave++) {
    if (octave >= octaves) break;
    sum += noise(point) * amplitude;
    point = point * 2.03 + vec2(1.7, 9.2);
    amplitude *= 0.5;
  }
  return sum;
}
`;

export const GLSL_HASH_NOISE = GLSL_HASH + GLSL_NOISE;
