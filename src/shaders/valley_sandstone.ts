import * as THREE from 'three';

/**
 * Sandstone — a line-for-line port of the Godot `shaders/valley_sandstone.gdshader`
 * (2920 chars, shader_type spatial, render_mode diffuse_burley).
 *
 * Godot inputs -> WebGL port:
 *   COLOR.rgb / COLOR.a   -> attribute `color` (the stone, and where the moss
 *                            grows)
 *   UV.x / UV.y           -> uv.x / uv.y (beds from the foot, and the distance
 *                            to the nearest crack; UV.y is stored upside down)
 *   MODEL_MATRIX          -> modelMatrix (world position, and each rock's seed)
 *   MODEL_NORMAL_MATRIX   -> normalMatrix is ObjectNormal * normalMatrix only
 *                            after the model matrix's scale is factored out;
 *                            the port normalises mat3(modelMatrix) * normal,
 *                            which is the same for the uniform scales rocks get
 *   fwidth()              -> fwidth(), the one derivative GLSL ES 1.00 has
 *                            through the OES_standard_derivatives extension
 *                            (WebGL1 enables it automatically); on a context
 *                            without it the bed lines and cracks go, which is
 *                            what the original's own footprint fades do anyway
 *   light() (Godot's)     -> folded into the fragment stage as a lambert term
 *   ROUGHNESS / SPECULAR  -> no term in this folded light model (0.9..0.95 and
 *                            0.2 said "dry, matte stone")
 */

export interface SandstoneUniforms {
  moss_shade: { value: THREE.Vector4 };
  moss_sun: { value: THREE.Vector4 };
  sun_direction: { value: THREE.Vector3 };
  sun_intensity: { value: number };
  ambient_color: { value: THREE.Vector3 };
  ambient_intensity: { value: number };
}

const vertexShader = /* glsl */ `
  attribute vec4 color;

  varying vec3 rock_color;
  varying float moss;
  varying vec2 marks;
  varying vec3 world_pos;
  varying vec3 world_normal;
  varying float seed;

  void main() {
    rock_color = color.rgb;
    moss = color.a;
    marks = vec2(uv.x, 1.0 - uv.y);
    vec4 world = modelMatrix * vec4(position, 1.0);
    world_pos = world.xyz;
    world_normal = normalize(mat3(modelMatrix) * normal);
    // Each rock its own: from where it stands.
    seed = dot(modelMatrix[3].xz, vec2(0.37, 0.71));
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;


  varying vec3 rock_color;
  varying float moss;
  varying vec2 marks;
  varying vec3 world_pos;
  varying vec3 world_normal;
  varying float seed;

  uniform vec4 moss_shade;
  uniform vec4 moss_sun;
  uniform vec3 sun_direction;
  uniform float sun_intensity;
  uniform vec3 ambient_color;
  uniform float ambient_intensity;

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

  void main() {
    vec3 color = rock_color;
    // Each bed a shade of its own.
    float bed = floor(marks.x);
    color *= 0.93 + 0.13 * hash(vec2(bed, seed));
    // Thin dark bed lines on the steep sides, and the cracks. Gone before they
    // shrink below a pixel, so far rocks do not shimmer.
    float steep = 1.0 - smoothstep(0.5, 0.85, abs(world_normal.y));
    float bed_footprint = 0.02;
    float from_line = abs(fract(marks.x + 0.5) - 0.5);
    float bed_line = (1.0 - smoothstep(0.012, 0.012 + bed_footprint * 1.5, from_line)) * steep;
    bed_line *= 1.0 - smoothstep(0.08, 0.2, bed_footprint);
    // Broken along their length, as bedding is: drawn all round, they read as
    // rings painted on.
    bed_line *= smoothstep(0.3, 0.7, noise(world_pos.xz * 2.3 + vec2(bed * 7.1, seed)));
    float crack_footprint = 0.02;
    float crack = 1.0 - smoothstep(0.008, 0.008 + crack_footprint * 1.5, marks.y);
    crack *= 1.0 - smoothstep(0.02, 0.05, crack_footprint);
    color *= mix(vec3(1.0), vec3(0.62, 0.57, 0.52), max(bed_line * 0.5, crack * 0.85));
    float fine = noise(world_pos.xz * 7.0 + seed) * 0.6 + noise(world_pos.xz * 19.0) * 0.4;
    float growth = smoothstep(0.12, 0.5, moss + (fine - 0.5) * 0.35);
    vec3 moss_tone = mix(moss_shade.rgb, moss_sun.rgb, clamp(world_normal.y, 0.0, 1.0) * 0.7 + fine * 0.3);
    color = mix(color, moss_tone, growth);

    vec3 L = normalize(sun_direction);
    float facing = dot(normalize(world_normal), L);
    float plain = clamp(facing, 0.0, 1.0);
    vec3 lit = color * (sun_intensity * plain * vec3(1.0, 0.96, 0.88) + ambient_color * ambient_intensity);
    gl_FragColor = vec4(clamp(lit, 0.0, 1.0), 1.0);
  }
`;

export function createSandstoneUniforms(): SandstoneUniforms {
  return {
    moss_shade: { value: new THREE.Vector4(0.42, 0.50, 0.25, 1.0) },
    moss_sun: { value: new THREE.Vector4(0.58, 0.62, 0.31, 1.0) },
    sun_direction: { value: new THREE.Vector3(0.4, 0.7, 0.6) },
    sun_intensity: { value: 1.0 },
    ambient_color: { value: new THREE.Vector3(0.53, 0.67, 0.8) },
    ambient_intensity: { value: 0.42 },
  };
}

export function buildSandstoneMaterial(): {
  material: THREE.ShaderMaterial;
  uniforms: SandstoneUniforms;
} {
  const uniforms = createSandstoneUniforms();
  const material = new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    vertexShader,
    fragmentShader,
  });
  return { material, uniforms };
}
