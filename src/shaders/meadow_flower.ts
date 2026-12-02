import * as THREE from 'three';

/** Ported from meadow_flower (Bloomwind). */
const VERTEX_SHADER = 'attribute vec4 color;\nattribute vec2 uv2;\nattribute vec4 instanceCustom;\nattribute float instanceId;\nuniform float uTime;\nuniform float gameClock;\nuniform float island_wind_x;\nuniform float island_wind_z;\nuniform float island_wet;\nuniform float island_night;\nuniform float island_gust_x;\nuniform float island_gust_z;\nuniform float island_gust_front;\nuniform float island_gust_power;\nuniform float meadow_mist;\nuniform float sway;\nuniform float sway_height;\nuniform float tinted;\nuniform float bloom_clock;\nuniform float bloom_time;\nuniform float close_time;\nuniform float night_colour;\nuniform vec3 bud;\nuniform vec3 lavender;\nuniform vec3 blush;\nuniform vec3 warm_leaves;\nuniform vec3 cool_leaves;\nuniform vec3 warm_petals;\nuniform vec3 cool_petals;\nuniform float drift;\nuniform float calm_from;\nuniform float calm_to;\nuniform float calm;\nuniform float midrib_reach;\nvarying vec3 vTint;\nvarying float vPetal;\nvarying float vGust;\nvarying float vNear;\nvarying vec2 vUv;\nvarying vec2 vUv2;\n\nfloat fhash(float value) {\n  return fract(sin(value * 12.9898) * 43758.5453);\n}\nfloat fhash2(vec2 point) {\n  vec3 p3 = fract(vec3(point.xyx) * 0.1031);\n  p3 += dot(p3, p3.yzx + 33.33);\n  return fract((p3.x + p3.y) * p3.z);\n}\nfloat fpatches(vec2 at) {\n  vec2 cell = floor(at);\n  vec2 inside = fract(at);\n  vec2 ease = inside * inside * (3.0 - 2.0 * inside);\n  float low = mix(fhash2(cell), fhash2(cell + vec2(1.0, 0.0)), ease.x);\n  float high = mix(fhash2(cell + vec2(0.0, 1.0)), fhash2(cell + vec2(1.0, 1.0)), ease.x);\n  return mix(low, high, ease.y) * 2.0 - 1.0;\n}\nfloat fcrest(float from_crest) {\n  float reach = from_crest < 0.0 ? 2.5 : 7.0;\n  return exp(-(from_crest / reach) * (from_crest / reach));\n}\nfloat fgust(vec2 point) {\n  float behind = island_gust_front - dot(point, vec2(island_gust_x, island_gust_z));\n  float bow = 0.75 * fcrest(behind) + fcrest(behind - 14.0) + 0.55 * fcrest(behind - 28.0);\n  return island_gust_power * bow;\n}\n\nvoid main() {\n  vUv = uv;\n  vUv2 = uv2;\n  vec3 pos = position;\n  float span = length(modelMatrix[3].xyz - cameraPosition);\n\n  vPetal = step(color.a, 0.75);\n  float open = clamp((bloom_clock - instanceCustom.r) / bloom_time, 0.0, 1.0);\n  if (instanceCustom.b > 0.5) {\n    open = 1.0 - clamp((bloom_clock - instanceCustom.g) / close_time, 0.0, 1.0);\n    pos *= vPetal;\n  }\n  float budding = 0.0;\n  if (vPetal > 0.5 && open < 1.0) {\n    vec3 offset = (vec3(uv, uv2.x) - 0.5) * 0.8;\n    float grow = 1.0 - pow(max(1.0 - open, 0.0), 4.0);\n    float size = mix(0.15, 1.0, grow) + sin(open * 3.14159265) * 0.12 * open;\n    pos += offset * (size - 1.0) - vec3(0.0, (1.0 - grow) * 0.12, 0.0);\n    budding = 1.0 - smoothstep(0.0, 0.25, open);\n  }\n\n  vec3 world = (modelMatrix * vec4(pos, 1.0)).xyz;\n  float seed = fhash(instanceId * 0.37 + 0.11);\n  float phase = world.x * 0.63 + world.z * 0.45 + uTime * 1.1 + seed * 6.28;\n  float bend = pow(clamp(pos.y / sway_height, 0.0, 1.6), 1.6);\n  float swing = sway * (1.0 + length(vec2(island_wind_x, island_wind_z)) * 1.4);\n  pos.x += sin(phase) * bend * swing;\n  pos.z += cos(phase * 0.77 + 0.8) * bend * swing * 0.55;\n\n  vec3 bx = normalize(modelMatrix[0].xyz);\n  vec3 by = normalize(modelMatrix[1].xyz);\n  vec3 bz = normalize(modelMatrix[2].xyz);\n  mat3 to_local = mat3(bx.x, by.x, bz.x, bx.y, by.y, bz.y, bx.z, by.z, bz.z);\n  vec3 wind = to_local * vec3(island_wind_x, 0.0, island_wind_z);\n  pos.xz += wind.xz * bend * sway_height * 0.16;\n  vGust = fgust(modelMatrix[3].xz);\n  vec3 gust_way = to_local * vec3(island_gust_x, 0.0, island_gust_z);\n  pos.xz += gust_way.xz * bend * sway_height * vGust * 0.2;\n  pos.y -= bend * sway_height * (vGust * 0.1 + island_wet * 0.04);\n\n  float head = floor(color.a * 16.0 + 0.5);\n  float pick = head < 7.5 ? fhash(instanceId * 7.13 + head * 1.37) : 1.0;\n  vec3 head_tint = pick < tinted * 0.5 ? lavender : (pick < tinted ? blush : vec3(1.0));\n  vec2 root = modelMatrix[3].xz;\n  float warmth = fpatches(root * 0.065 + vec2(3.7, 1.9)) * 0.65 + fpatches(root * 0.021 - vec2(5.1, 2.3)) * 0.35;\n  float depth = fpatches(root * 0.09 - vec2(1.3, 7.1)) * 0.6 + fpatches(root * 0.034 + vec2(8.2, 0.4)) * 0.4;\n  vec3 leaves = mix(cool_leaves, warm_leaves, warmth * 0.5 + 0.5) * (1.0 + depth * 0.08);\n  vec3 petals = mix(cool_petals, warm_petals, warmth * 0.5 + 0.5) * (1.0 + depth * 0.025);\n  vec3 shift = mix(vec3(1.0), mix(leaves, petals, vPetal), drift);\n  vTint = mix(color.rgb * shift * mix(vec3(0.93 + seed * 0.14), head_tint, vPetal), bud, budding);\n  float coloured = vPetal * step(7.5, head);\n  vTint = mix(vTint, vec3(dot(vTint, vec3(0.2126, 0.7152, 0.0722))), coloured * island_night * (1.0 - night_colour));\n  vNear = 1.0 - smoothstep(midrib_reach * 0.5, midrib_reach, span);\n  vTint = mix(vTint, vPetal > 0.5 ? vTint * 0.88 : vTint * 1.22 + vec3(0.012, 0.016, 0.006),\n    smoothstep(calm_from, calm_to, span) * calm);\n\n  gl_Position = projectionMatrix * viewMatrix * vec4((modelMatrix * vec4(pos, 1.0)).xyz, 1.0);\n}';

const FRAGMENT_SHADER = 'precision highp float;\nvarying vec3 vTint;\nvarying float vPetal;\nvarying float vGust;\nvarying float vNear;\nvarying vec2 vUv;\nvarying vec2 vUv2;\nuniform float island_wet;\nuniform vec3 midrib_colour;\nuniform float midrib;\nuniform float saturation;\nuniform float ao_ambient;\nuniform float ao_direct;\nuniform float glow_in_shade;\nuniform float shade_floor;\nuniform vec3 shade_warm;\nuniform vec3 sun_direction;\nuniform float sun_intensity;\nuniform vec3 ambient_color;\nuniform float ambient_intensity;\n\nvoid main() {\n  float across = abs(vUv.x * 2.0 - 1.0);\n  float width = 0.06 + 0.02;\n\n  vec3 color = vTint * mix(1.0, mix(0.8, 0.94, vPetal), island_wet);\n  color = mix(vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), color, saturation);\n\n  float glow = 0.22;\n  if (vPetal > 0.5) {\n    float edge = clamp(length(vec3(vUv, vUv2.x) - 0.5) * 0.8 / 0.22, 0.0, 1.0);\n    glow = mix(0.24, 0.5, edge);\n  } else if (vNear > 0.0) {\n    float line = 1.0 - smoothstep(width * 0.5, width, across);\n    line *= smoothstep(0.04, 0.2, vUv.y) * (1.0 - smoothstep(0.72, 0.96, vUv.y)) * vNear;\n    color = mix(color, color * midrib_colour * 1.45, line * midrib);\n  }\n\n  vec3 backlight = color * glow;\n  float ao = mix(1.0, vUv2.y, ao_ambient);\n  float aoDirect = mix(1.0, vUv2.y, ao_direct);\n\n  vec3 L = normalize(sun_direction);\n  float facing = dot(normalize(vec3(0.0, 1.0, 0.0)), L);\n  float diffuse = max(0.0, (facing + 0.9) / ((1.0 + 0.9) * (1.0 + 0.9))) / 3.14159265;\n  vec3 reach = mix(shade_warm * shade_floor, vec3(1.0), 1.0);\n  float g = mix(glow_in_shade, 1.0, 1.0);\n  vec3 lighting = vec3(1.0) * diffuse * reach * aoDirect\n    + vec3(1.0) * max(1.0 / 3.14159265 - diffuse, 0.0) * backlight * g * aoDirect;\n\n  vec3 lit = color * lighting * sun_intensity * vec3(1.0, 0.96, 0.88)\n    + color * ambient_color * ambient_intensity * ao;\n  gl_FragColor = vec4(clamp(lit + backlight * 0.25, 0.0, 1.0), 1.0);\n}';

export function buildMeadowFlowerMaterial(): { material: THREE.ShaderMaterial; uniforms: Record<string, unknown> } {
  const uniforms: Record<string, unknown> = {
    uTime: { value: 0.0 },
    gameClock: { value: 0.0 },
    island_wind_x: { value: 1.0 },
    island_wind_z: { value: 0.0 },
    island_wet: { value: 0.0 },
    island_night: { value: 0.0 },
    island_gust_x: { value: 1.0 },
    island_gust_z: { value: 0.0 },
    island_gust_front: { value: -100000.0 },
    island_gust_power: { value: 0.0 },
    meadow_mist: { value: 0.0 },
    sway: { value: 0.012 },
    sway_height: { value: 0.6 },
    tinted: { value: 0.06 },
    bloom_clock: { value: 0.0 },
    bloom_time: { value: 1.1 },
    close_time: { value: 0.5 },
    night_colour: { value: 0.15 },
    bud: { value: new THREE.Vector3(0.47, 0.6, 0.36) },
    lavender: { value: new THREE.Vector3(0.88, 0.86, 0.97) },
    blush: { value: new THREE.Vector3(0.99, 0.88, 0.90) },
    warm_leaves: { value: new THREE.Vector3(1.08, 1.04, 0.86) },
    cool_leaves: { value: new THREE.Vector3(0.93, 1.0, 1.1) },
    warm_petals: { value: new THREE.Vector3(1.02, 1.0, 0.95) },
    cool_petals: { value: new THREE.Vector3(0.98, 0.99, 1.03) },
    drift: { value: 1.0 },
    calm_from: { value: 25.0 },
    calm_to: { value: 110.0 },
    calm: { value: 0.45 },
    midrib_reach: { value: 16.0 },
    midrib: { value: 0.35 },
    midrib_colour: { value: new THREE.Vector3(0.86, 0.93, 0.6) },
    saturation: { value: 0.86 },
    ao_ambient: { value: 0.7 },
    ao_direct: { value: 0.35 },
    shade_floor: { value: 0.3 },
    shade_warm: { value: new THREE.Vector3(1.0, 0.93, 0.84) },
    glow_in_shade: { value: 0.5 },
    sun_direction: { value: new THREE.Vector3(0.4, 0.7, 0.6) },
    sun_intensity: { value: 1.0 },
    ambient_color: { value: new THREE.Vector3(0.53, 0.67, 0.8) },
    ambient_intensity: { value: 0.42 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as { [k: string]: THREE.IUniform },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    side: THREE.DoubleSide,
  });
  return { material, uniforms };
}
