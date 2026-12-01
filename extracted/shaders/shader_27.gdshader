shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, depth_draw_never, blend_add;

// Fireflies (LOOK-07, AirMotes): at night, over the island's grass and by
// the camp, small yellow-green lights wandering in slow loops round their
// spot, each blinking on its own beat. Bright enough for the night glow.

uniform float clock;
// 0..1: night, no rain.
uniform float amount = 0.0;
uniform vec4 tint : source_color = vec4(0.86, 1.0, 0.45, 1.0);
uniform float brightness = 2.2;
// How big a firefly is, per metre away (it keeps its size on screen): the
// meadow's, seen low across the flowers, are drawn larger than the island's.
uniform float size = 0.0032;

varying float v_alpha;

float hash(float value) {
	return fract(sin(value * 12.9898) * 43758.5453);
}

void vertex() {
	vec3 home = MODEL_MATRIX[3].xyz;
	float seed = hash(float(INSTANCE_ID) + 0.71);
	float t = clock + seed * 50.0;
	vec3 point = home + vec3(
		sin(t * 0.37 + seed * 9.0) * 0.55 + sin(t * 0.91 + seed * 3.0) * 0.18,
		sin(t * 0.53 + seed * 5.0) * 0.22,
		cos(t * 0.29 + seed * 7.0) * 0.55 + cos(t * 0.83 + seed * 2.0) * 0.18);
	float reach = length(CAMERA_POSITION_WORLD - point);
	float radius = max(0.03, reach * size);
	vec3 right = INV_VIEW_MATRIX[0].xyz;
	vec3 up = INV_VIEW_MATRIX[1].xyz;
	// VERTEX is the quad's corner (+-0.5); the result goes back to model space.
	vec3 world = point + (right * VERTEX.x + up * VERTEX.y) * radius * 2.0;
	VERTEX = (inverse(MODEL_MATRIX) * vec4(world, 1.0)).xyz;
	// On for about a second in every five to eight (2026-10-19; every three
	// or four read as constant flicker).
	float beat = fract(clock / mix(5.0, 8.0, seed) + seed * 3.1);
	v_alpha = smoothstep(0.0, 0.08, beat) * (1.0 - smoothstep(0.16, 0.32, beat));
}

void fragment() {
	float d = length(UV - 0.5) * 2.0;
	float glow = exp(-d * d * 12.0) + exp(-d * d * 3.0) * 0.3;
	ALBEDO = tint.rgb * brightness;
	ALPHA = clamp(glow * v_alpha * amount, 0.0, 1.0);
}