import * as THREE from 'three';

/**
 * Sky — a line-for-line port of the original Godot `shaders/meadow_sky.gdshader`
 * (extracted from Bloomwind.exe, 10039 chars, shader_type sky).
 *
 * Godot's sky shader inputs map onto this WebGL port as:
 *   EYEDIR       -> vDir          (normalized view direction)
 *   SKY_COORDS   -> skyCoords()   (equirect UV, same formula Godot uses)
 *   AT_CUBEMAP_PASS -> false      (we never bake a cubemap here)
 *   COLOR        -> gl_FragColor
 *
 * The day / sunset / dusk / night palettes, the sun glow falloffs, the star
 * layers, the crescent moon and the rainbow are kept numerically identical.
 */

export interface SkyUniforms {
  sunset_blend: { value: number };
  night_blend: { value: number };
  cloud_cover: { value: number };
  weather_clock: { value: number };
  sun_direction: { value: THREE.Vector3 };
  moon_direction: { value: THREE.Vector3 };
  sun_shown: { value: number };
  moon_shown: { value: number };
  haze_color: { value: THREE.Color };
  haze_amount: { value: number };
  rainbow: { value: number };
  rainbow_centre: { value: THREE.Vector3 };
}

const vertexShader = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const fragmentShader = /* glsl */ `
  precision highp float;

  varying vec3 vDir;

  uniform float sunset_blend;
  uniform float night_blend;
  uniform float cloud_cover;
  uniform float weather_clock;
  uniform vec3  sun_direction;
  uniform vec3  moon_direction;
  uniform float sun_shown;
  uniform float moon_shown;
  uniform vec4  haze_color;
  uniform float haze_amount;
  uniform float rainbow;
  uniform vec3  rainbow_centre;

  // ---- helpers (verbatim from the Godot source) ----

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

  vec3 bow_colour(float band) {
    float hue = (1.0 - clamp(band, 0.0, 1.0)) * 0.78;
    vec3 pure = clamp(abs(fract(vec3(hue) + vec3(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
    return mix(vec3(1.0), pure, 0.75);
  }

  float twilight() {
    return clamp(4.0 * sunset_blend * night_blend, 0.0, 1.0);
  }

  vec3 palette(vec3 day, vec3 sunset, vec3 dusk, vec3 night) {
    vec3 color = mix(mix(day, sunset, sunset_blend), night, night_blend);
    return mix(color, dusk, twilight());
  }

  vec3 sky_gradient(float above, float sunward) {
    vec3 zenith = palette(vec3(0.12, 0.30, 0.64), vec3(0.22, 0.24, 0.46), vec3(0.09, 0.10, 0.27), vec3(0.020, 0.030, 0.105));
    vec3 middle = palette(vec3(0.30, 0.50, 0.78), mix(vec3(0.54, 0.42, 0.58), vec3(0.74, 0.48, 0.47), sunward),
      mix(vec3(0.22, 0.19, 0.40), vec3(0.42, 0.28, 0.42), sunward), vec3(0.042, 0.048, 0.150));
    vec3 horizon = palette(mix(vec3(0.70, 0.77, 0.86), vec3(0.86, 0.84, 0.80), sunward),
      mix(vec3(0.66, 0.52, 0.60), vec3(0.88, 0.56, 0.38), sunward * sunward),
      mix(vec3(0.36, 0.28, 0.46), vec3(0.74, 0.44, 0.38), sunward * sunward),
      mix(vec3(0.090, 0.075, 0.185), vec3(0.120, 0.085, 0.200), sunward));
    float low = mix(0.12, 0.07, max(sunset_blend, twilight()));
    vec3 color = mix(horizon, middle, smoothstep(0.0, low, above));
    return mix(color, zenith, smoothstep(low * 0.5, low * 3.0, above));
  }

  // Godot's SKY_COORDS for a sky shader: equirectangular UV of the view dir.
  vec2 sky_coords(vec3 dir) {
    return vec2(atan(dir.z, dir.x) / 6.28318530718 + 0.5,
                asin(clamp(dir.y, -1.0, 1.0)) / 3.14159265359 + 0.5);
  }

  void main() {
    vec3 eye = normalize(vDir);
    float height = eye.y;
    float above = max(height, 0.0);
    vec3 sun = normalize(sun_direction);
    vec3 moon = normalize(moon_direction);
    vec2 flat_eye = normalize(eye.xz + vec2(0.00001));
    float sunward = dot(flat_eye, normalize(sun.xz + vec2(0.00001))) * 0.5 + 0.5;
    sunward *= sunward;
    vec3 horizon = sky_gradient(0.0, sunward);
    vec3 color = sky_gradient(above, sunward);
    color = height < 0.0 ? horizon : color;

    // The sun: disc, close glow, wide glow.
    float sun_alignment = max(dot(eye, sun), 0.0);
    vec3 sunlight = mix(vec3(1.0, 0.92, 0.76), vec3(1.0, 0.58, 0.30), sunset_blend);
    float sun_disc = smoothstep(0.99985, 0.99993, sun_alignment) * smoothstep(-0.01, 0.01, height);
    float sun_glow = pow(sun_alignment, 900.0) * 1.2 + pow(sun_alignment, 90.0) * 0.12
                   + pow(sun_alignment, 8.0) * 0.03 * (1.0 + sunset_blend);
    color += sunlight * (sun_disc * 8.0 + sun_glow) * sun_shown;
    color += sunlight * pow(sun_alignment, 5.0) * 0.05 * (1.0 - sunset_blend) * sun_shown;

    // Loose clouds overhead and the overcast deck.
    float cover = clamp(cloud_cover, 0.0, 1.0);
    vec2 drift = vec2(weather_clock * 0.0035, weather_clock * 0.0018);
    vec2 sky_uv = eye.xz / (above + 0.09);
    float loose_noise = fbm(sky_uv * 1.3 + drift, 4);
    float loose_edge = mix(0.78, 0.40, smoothstep(0.25, 0.85, cover));
    float loose = smoothstep(loose_edge, loose_edge + 0.10, loose_noise)
                * smoothstep(0.03, 0.2, above) * smoothstep(0.2, 0.45, cover);
    vec3 cloud_top = palette(vec3(1.02, 1.0, 0.98), vec3(1.0, 0.74, 0.60), vec3(0.38, 0.30, 0.46), vec3(0.10, 0.11, 0.24));
    vec3 cloud_foot = palette(vec3(0.62, 0.68, 0.80), vec3(0.45, 0.36, 0.50), vec3(0.16, 0.14, 0.28), vec3(0.040, 0.045, 0.110));
    float grey = smoothstep(0.35, 0.9, cover);
    float dark = max(night_blend, twilight() * 0.6);
    cloud_top = mix(cloud_top, vec3(0.62, 0.66, 0.70) * mix(1.0, 0.12, dark), grey * 0.75);
    cloud_foot = mix(cloud_foot, vec3(0.36, 0.40, 0.45) * mix(1.0, 0.12, dark), grey * 0.75);
    float thick = smoothstep(loose_edge, loose_edge + 0.28, loose_noise);
    color = mix(color, mix(cloud_foot, cloud_top, thick), loose * 0.9);
    float deck = smoothstep(0.55, 0.95, cover) * smoothstep(-0.02, 0.06, height);
    vec3 deck_color = mix(vec3(0.58, 0.62, 0.66), vec3(0.05, 0.055, 0.11), night_blend)
                    * (0.92 + loose_noise * 0.16) * mix(1.0, 0.72, smoothstep(0.8, 0.95, cover));
    color = mix(color, deck_color, deck * 0.85);
    float clouded = max(loose, deck);
    float hazed = haze_amount * (1.0 - smoothstep(0.0, 0.10, above));
    color = mix(color, haze_color.rgb, hazed);

    // The rainbow.
    if (rainbow > 0.001) {
      float from_centre = acos(clamp(dot(eye, normalize(rainbow_centre)), -1.0, 1.0));
      float band = (from_centre - 0.703) / 0.030;
      float bow = smoothstep(0.0, 0.3, band) * (1.0 - smoothstep(0.7, 1.0, band));
      float feet = smoothstep(0.0, 0.07, above);
      color += bow_colour(band) * bow * rainbow * 0.14 * feet;
      color *= 1.0 + rainbow * 0.04 * (1.0 - smoothstep(0.64, 0.70, from_centre)) * feet;
    }

    // Night: two star layers with a slow twinkle.
    if (night_blend > 0.01) {
      vec2 sc = sky_coords(eye);
      float stars = 0.0;
      for (int layer = 0; layer < 2; layer++) {
        vec2 star_uv = sc * (layer == 0 ? vec2(1500.0, 750.0) : vec2(700.0, 350.0));
        vec2 star_cell = floor(star_uv);
        float star_seed = hash(star_cell + float(layer) * 31.7);
        vec2 star_spot = star_cell + 0.25 + 0.5 * vec2(hash(star_cell + 1.7), hash(star_cell + 4.3));
        float star_shape = 1.0 - smoothstep(0.05, layer == 0 ? 0.30 : 0.36, length(star_uv - star_spot));
        float bright = (layer == 0 ? 0.30 : 0.55) + pow(hash(star_cell + 9.1), 4.0) * 1.4;
        float twinkle = 0.7 + 0.3 * sin(weather_clock * (1.3 + star_seed * 2.6) + star_seed * 40.0);
        stars += star_shape * step(layer == 0 ? 0.972 : 0.988, star_seed) * bright * twinkle;
      }
      color += vec3(0.80, 0.84, 1.0) * stars * night_blend * smoothstep(0.02, 0.14, above) * (1.0 - clouded);
    }

    // The crescent moon.
    float moon_alignment = max(dot(eye, moon), 0.0);
    vec3 moon_side = normalize(cross(moon, vec3(0.0, 1.0, 0.0)) + vec3(0.0001));
    vec3 moon_up = cross(moon_side, moon);
    vec2 on_disc = vec2(dot(eye, moon_side), dot(eye, moon_up)) / 0.034;
    float in_front = step(0.0, dot(eye, moon));
    float disc = 1.0 - smoothstep(0.94, 1.0, length(on_disc));
    float bite = 1.0 - smoothstep(0.90, 0.98, length(on_disc - vec2(-0.42, 0.36)));
    float crescent = disc * (1.0 - bite) * in_front * smoothstep(-0.01, 0.01, height)
                   * smoothstep(0.1, 0.6, max(night_blend, twilight()));
    vec3 moonlight = vec3(1.0, 0.86, 0.58);
    float moon_glow = pow(moon_alignment, 700.0) * 0.30 + pow(moon_alignment, 60.0) * 0.06;
    color += (moonlight * crescent * 2.2 + vec3(0.70, 0.62, 0.80) * moon_glow) * (1.0 - clouded) * moon_shown;

    gl_FragColor = vec4(color, 1.0);
  }
`;

export function createSkyUniforms(): SkyUniforms {
  return {
    sunset_blend: { value: 0.0 },
    night_blend: { value: 0.0 },
    cloud_cover: { value: 0.12 },
    weather_clock: { value: 0.0 },
    sun_direction: { value: new THREE.Vector3(0.4, 0.4, 0.7).normalize() },
    moon_direction: { value: new THREE.Vector3(-0.4, 0.45, -0.8).normalize() },
    sun_shown: { value: 1.0 },
    moon_shown: { value: 0.0 },
    haze_color: { value: new THREE.Color(0.82, 0.88, 0.94) },
    haze_amount: { value: 0.0 },
    rainbow: { value: 0.0 },
    rainbow_centre: { value: new THREE.Vector3(-0.4, -0.5, -0.75) },
  };
}

export function buildSky(): { mesh: THREE.Mesh; uniforms: SkyUniforms } {
  const u = createSkyUniforms();
  const geo = new THREE.SphereGeometry(2400, 48, 32);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: u as unknown as Record<string, THREE.IUniform>,
    vertexShader,
    fragmentShader,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'sky';
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  return { mesh, uniforms: u };
}
