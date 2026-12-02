/**
 * Gusts and the low mist after rain — port of `meadow_weather.gdshaderinc`.
 * Godot's `global uniform`s become ordinary uniforms here.
 */
export const MEADOW_WEATHER_GLSL = /* glsl */ `






const float MIST_HEIGHT = 0.45;
const float MIST_DENSITY = 0.06;

float meadow_crest(float from_crest) {
  float reach = from_crest < 0.0 ? 2.5 : 7.0;
  return exp(-(from_crest / reach) * (from_crest / reach));
}

float meadow_gust(vec2 point) {
  float behind = island_gust_front - dot(point, vec2(island_gust_x, island_gust_z));
  float bow = 0.75 * meadow_crest(behind) + meadow_crest(behind - 14.0) + 0.55 * meadow_crest(behind - 28.0);
  return island_gust_power * bow;
}

float meadow_mist_at(vec3 world, vec3 eye) {
  if (meadow_mist <= 0.001) {
    return 0.0;
  }
  float point_over = max(world.y - meadow_height(world.xz), 0.0);
  float eye_over = max(eye.y - meadow_height(eye.xz), 0.0);
  float rise = eye_over - point_over;
  float low = exp(-point_over / MIST_HEIGHT);
  float high = exp(-eye_over / MIST_HEIGHT);
  float through = abs(rise) > 0.01 ? (low - high) * MIST_HEIGHT / rise : low;
  float span = length(world - eye);
  return (1.0 - exp(-meadow_mist * MIST_DENSITY * span * through)) * smoothstep(6.0, 30.0, span);
}
`;

/** Uniforms the weather include expects to exist on the material. */
export function weatherUniforms() {
  return {
    island_gust_x: { value: 1.0 },
    island_gust_z: { value: 0.0 },
    island_gust_front: { value: -100000.0 },
    island_gust_power: { value: 0.0 },
    meadow_mist: { value: 0.0 },
    meadow_mist_color: { value: [0.86, 0.89, 0.97, 1.0] },
  };
}
