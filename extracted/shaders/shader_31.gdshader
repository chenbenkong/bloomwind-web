shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, depth_draw_never, blend_add;

// Motes in the air (LOOK-07, AirMotes): tiny soft lights, like down off a
// seed head or pollen caught in the sun, drifting slowly down and along with
// the wind, fluttering a little, now and then flashing as they turn to the
// sun. Each instance's origin is its home in a square of FIELD metres; its
// world position wraps into the square round the camera's target, so the
// motes stay put in the world when the view moves and it never runs out.

global uniform float island_wind_x;
global uniform float island_wind_z;
uniform float clock;
// 0..1: how many show (day, no rain).
uniform float amount = 1.0;
uniform vec4 tint : source_color = vec4(1.0, 0.97, 0.88, 1.0);
// 0..1: how much they catch the sun (clear skies).
uniform float sparkle = 1.0;
uniform vec2 centre = vec2(0.0);
uniform float field = 120.0;
uniform float water_y = 0.52;
// Towards the sun (LOOK-11): a mote shows where it floats against the light,
// between the eye and a low sun, the way down catches the evening sun; with
// the sun to the side or behind, as at noon or in the morning, hardly at all
// (`facing_floor` of them: the meadow's few motes keep more, MeadowMotes).
uniform vec3 sun_direction = vec3(0.0, 1.0, 0.0);
uniform float facing_floor = 0.1;

varying float v_alpha;
varying float v_flash;

float hash(float value) {
	return fract(sin(value * 12.9898) * 43758.5453);
}

void vertex() {
	vec3 home = MODEL_MATRIX[3].xyz;
	float seed = hash(float(INSTANCE_ID) + 0.37);
	float period = mix(24.0, 40.0, seed);
	float age = clock / period + seed * 7.13;
	float life = fract(age);
	float cycle = floor(age);
	float t = life * period;
	// A fresh start each time round, so no mote repeats the same path.
	vec2 hop = (vec2(hash(cycle * 1.31 + seed * 17.0), hash(cycle * 2.17 + seed * 31.0)) - 0.5) * field * 0.5;
	float top = water_y + mix(1.6, 6.0, hash(cycle * 0.71 + seed * 5.0));
	vec2 wind = vec2(island_wind_x, island_wind_z);
	vec3 point = vec3(home.x + hop.x, top, home.z + hop.y);
	point.xz += (wind * 0.6 + vec2(0.12, 0.08)) * t;
	point.y -= mix(0.06, 0.14, seed) * t;
	point += vec3(sin(t * 0.8 + seed * 20.0) * 0.4, sin(t * 1.1 + seed * 11.0) * 0.15, cos(t * 0.6 + seed * 7.0) * 0.4);
	// Into the square round the camera's target.
	vec2 offset = mod(point.xz - centre + field * 0.5, field) - field * 0.5;
	point.xz = centre + offset;
	float edge = 1.0 - smoothstep(field * 0.4, field * 0.5, max(abs(offset.x), abs(offset.y)));
	// About five pixels across at any distance, the bright core smaller.
	float reach = length(CAMERA_POSITION_WORLD - point);
	float radius = max(0.035, reach * 0.0036);
	vec3 right = INV_VIEW_MATRIX[0].xyz;
	vec3 up = INV_VIEW_MATRIX[1].xyz;
	// VERTEX is the quad's corner (+-0.5); the result goes back to model space.
	vec3 world = point + (right * VERTEX.x + up * VERTEX.y) * radius * 2.0;
	VERTEX = (inverse(MODEL_MATRIX) * vec4(world, 1.0)).xyz;
	v_alpha = smoothstep(0.0, 0.15, life) * (1.0 - smoothstep(0.75, 1.0, life)) * edge * (0.55 + 0.45 * seed);
	float against_light = dot((point - CAMERA_POSITION_WORLD) / max(reach, 0.001), normalize(sun_direction));
	v_alpha *= mix(facing_floor, 1.0, smoothstep(0.3, 0.85, against_light));
	// Now and then it turns to the sun and flashes.
	v_flash = pow(max(0.0, sin(clock * (0.6 + seed * 0.8) + seed * 40.0)), 60.0) * sparkle;
}

void fragment() {
	float d = length(UV - 0.5) * 2.0;
	float core = exp(-d * d * 16.0);
	float halo = exp(-d * d * 4.5) * 0.45;
	ALBEDO = tint.rgb * (1.0 + v_flash * 2.5);
	ALPHA = clamp((core + halo) * v_alpha * amount, 0.0, 1.0);
}