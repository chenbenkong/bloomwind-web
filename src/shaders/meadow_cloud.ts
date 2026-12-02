import * as THREE from 'three';

/** Ported from meadow_cloud.gdshader (Bloomwind): the meadow's big clouds,
 * far out round the horizon, with their light painted here. */
const VERTEX_SHADER = 'attribute vec4 color;\nvarying vec3 vWorldNormal;\nvarying vec3 vWorldPos;\nvarying vec3 vModelPos;\nvarying float vHeight;\nvoid main() {\n  vec4 wp = modelMatrix * vec4(position, 1.0);\n  vWorldPos = wp.xyz;\n  vWorldNormal = normalize(mat3(modelMatrix) * normal);\n  vModelPos = position;\n  vHeight = color.r;\n  gl_Position = projectionMatrix * viewMatrix * wp;\n}';

const FRAGMENT_SHADER = 'precision highp float;\nvarying vec3 vWorldNormal;\nvarying vec3 vWorldPos;\nvarying vec3 vModelPos;\nvarying float vHeight;\nuniform vec3 light_direction;\nuniform vec4 top_color;\nuniform vec4 foot_color;\nuniform vec4 lit_color;\nuniform vec4 rim_color;\nuniform vec4 haze_color;\nuniform float haze;\nuniform float cover;\nuniform float fade;\nuniform float clock;\nuniform vec2 melt;\nuniform float tufts;\nuniform float tuft_size;\nuniform vec2 foot_fade;\nuniform vec3 cameraPosition;\n\nfloat chash(vec3 p) {\n  p = fract(p * 0.1031);\n  p += dot(p, p.zyx + 31.32);\n  return fract((p.x + p.y) * p.z);\n}\nfloat cnoise(vec3 p) {\n  vec3 c = floor(p);\n  vec3 f = fract(p);\n  f = f * f * (3.0 - 2.0 * f);\n  return mix(\n    mix(mix(chash(c), chash(c + vec3(1.0,0.0,0.0)), f.x),\n        mix(chash(c + vec3(0.0,1.0,0.0)), chash(c + vec3(1.0,1.0,0.0)), f.x), f.y),\n    mix(mix(chash(c + vec3(0.0,0.0,1.0)), chash(c + vec3(1.0,0.0,1.0)), f.x),\n        mix(chash(c + vec3(0.0,1.0,1.0)), chash(c + vec3(1.0,1.0,1.0)), f.x), f.y), f.z);\n}\nfloat fluff(vec3 p) {\n  return cnoise(p) * 0.55 + cnoise(p * 2.3 + 7.1) * 0.3 + cnoise(p * 5.1 + 3.7) * 0.15;\n}\nvoid main() {\n  vec3 normal = normalize(vWorldNormal);\n  vec3 to_eye = normalize(cameraPosition - vWorldPos);\n  vec3 light = normalize(light_direction);\n  vec3 color = mix(foot_color.rgb, top_color.rgb, smoothstep(0.0, 0.7, vHeight));\n  float turned = dot(normal, light);\n  vec3 shade = mix(foot_color.rgb, top_color.rgb, 0.6);\n  color = mix(shade, color, mix(0.5, 1.0, smoothstep(-0.5, 0.7, turned)));\n  color = mix(color, lit_color.rgb, smoothstep(0.3, 1.0, turned) * 0.5);\n  color = mix(color, foot_color.rgb, (1.0 - smoothstep(-0.65, 0.15, normal.y)) * 0.25);\n  float edge = pow(1.0 - clamp(dot(normal, to_eye), 0.0, 1.0), 3.0);\n  float against = clamp(dot(-to_eye, light) * 0.5 + 0.5, 0.0, 1.0);\n  color += rim_color.rgb * edge * (0.2 + 0.8 * against) * 0.45;\n  float grey = smoothstep(0.35, 0.9, cover);\n  color = mix(color, vec3(dot(color, vec3(0.3, 0.5, 0.2))) * 0.8, grey * 0.6);\n  float dist = length(vWorldPos - cameraPosition);\n  color = mix(color, haze_color.rgb, max(haze * smoothstep(150.0, 700.0, dist), fade));\n  float tuft = fluff(vModelPos * tuft_size + vec3(0.0, clock * 0.004, clock * 0.0025)) - 0.5;\n  float facing = clamp(dot(normal, to_eye), 0.0, 1.0);\n  float alpha = smoothstep(melt.x, melt.y, facing + tuft * tufts)\n    * smoothstep(foot_fade.x, foot_fade.y, vHeight + tuft * 0.15);\n  gl_FragColor = vec4(clamp(color, 0.0, 1.0), alpha);\n}';

export function buildMeadowCloudMaterial(): { material: THREE.ShaderMaterial; uniforms: Record<string, unknown> } {
  const uniforms: Record<string, unknown> = {
    light_direction: { value: new THREE.Vector3(0.4, 0.5, 0.7) },
    top_color: { value: new THREE.Vector4(1.0, 1.0, 1.0, 1.0) },
    foot_color: { value: new THREE.Vector4(0.65, 0.72, 0.84, 1.0) },
    lit_color: { value: new THREE.Vector4(1.0, 1.0, 1.0, 1.0) },
    rim_color: { value: new THREE.Vector4(1.0, 1.0, 1.0, 1.0) },
    haze_color: { value: new THREE.Vector4(0.77, 0.84, 0.90, 1.0) },
    haze: { value: 0.3 },
    cover: { value: 0.12 },
    fade: { value: 0.0 },
    clock: { value: 0.0 },
    melt: { value: new THREE.Vector2(0.08, 0.75) },
    tufts: { value: 0.55 },
    tuft_size: { value: 1.3 },
    foot_fade: { value: new THREE.Vector2(0.02, 0.24) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as { [k: string]: THREE.IUniform },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
  });
  return { material, uniforms };
}
