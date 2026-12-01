shader_type spatial;
render_mode unshaded, blend_mul, depth_draw_never, depth_test_disabled, cull_disabled, shadows_disabled, fog_disabled;

// Cloud shadows (LOOK-07, CloudShadows): one full-screen pass, multiplied over
// everything drawn before it. For each pixel it finds what the eye sees there
// from the depth buffer -- the ground, a plant, a prop, or, through the water,
// the sea's surface -- and darkens and cools it where a drifting cloud field
// stands over that spot, so the shadows lie the same way across sand, plants
// and sea. Drawn before the air's motes, which stay bright.
//
// The field is gradient noise, its domain warped a little, with a soft edge
// some 7 m wide: soft round shapes. It was value noise with a hard edge, whose
// outlines ran in straight lines along its grid, and on the smooth sea they
// cut it into panels (user, 2026-10-11). Over deep water the shadow is weaker:
// the sea mostly mirrors the sky.

uniform sampler2D depth_tex : hint_depth_texture, filter_nearest;
// How far the cloud field has drifted (m), wrapped by CloudShadows.PERIOD.
uniform vec2 drift = vec2(0.0);
// 0..1: how much of the ground lies in shadow, and how deep the shadow is.
uniform float coverage = 0.25;
uniform float strength = 0.0;
uniform float water_y = 0.52;
// Metres across a typical cloud's shadow; the field repeats every
// SCALE * CELLS metres (CloudShadows.PERIOD).
uniform float scale = 30.0;
uniform vec4 shade : source_color = vec4(0.80, 0.84, 0.93, 1.0);
// Metres from the eye beyond which nothing is shaded (fading over the last
// quarter): the meadow's model clouds stand far out and must not catch the
// shadows of other clouds. The island shades everything it draws.
uniform float reach = 1000000.0;

const float CELLS = 64.0;

float hash(vec2 p) {
	vec3 value = fract(vec3(p.xyx) * 0.1031);
	value += dot(value, value.yzx + 33.33);
	return fract((value.x + value.y) * value.z);
}

vec2 gradient(vec2 cell, float period) {
	float angle = hash(mod(cell, period)) * 6.283185;
	return vec2(cos(angle), sin(angle));
}

// Gradient noise (about -0.7..0.7) that repeats every `period` cells, so the
// drift can wrap.
float tiled_noise(vec2 p, float period) {
	vec2 cell = floor(p);
	vec2 f = fract(p);
	vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
	float a = dot(gradient(cell, period), f);
	float b = dot(gradient(cell + vec2(1.0, 0.0), period), f - vec2(1.0, 0.0));
	float c = dot(gradient(cell + vec2(0.0, 1.0), period), f - vec2(0.0, 1.0));
	float d = dot(gradient(cell + vec2(1.0, 1.0), period), f - vec2(1.0, 1.0));
	return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// 0..1, mean 0.5. Every octave and the warp repeat within CELLS, so the whole
// field does. Keep threshold() in step with its spread.
float clouds(vec2 p) {
	vec2 warp = vec2(tiled_noise(p * 0.5 + vec2(5.2, 1.3), CELLS * 0.5), tiled_noise(p * 0.5 + vec2(1.7, 9.2), CELLS * 0.5));
	vec2 q = p + warp * 0.6;
	float field = tiled_noise(q, CELLS) * 0.62;
	field += tiled_noise(q * 2.0 + vec2(17.0, 5.0), CELLS * 2.0) * 0.26;
	field += tiled_noise(q * 4.0 + vec2(3.0, 29.0), CELLS * 4.0) * 0.12;
	return 0.5 + field * 1.25;
}

// The field value above which `share` of the ground lies (fitted to the
// field's spread, 18-50% within 0.002).
float threshold(float share) {
	float x = 0.5 - share;
	return 0.5 + x * 0.42 + x * x * 0.39;
}

void vertex() {
	POSITION = vec4(VERTEX.xy, 1.0, 1.0);
}

void fragment() {
	float depth = texture(depth_tex, SCREEN_UV).x;
	vec4 view = INV_PROJECTION_MATRIX * vec4(SCREEN_UV * 2.0 - 1.0, depth, 1.0);
	view.xyz /= view.w;
	vec3 world = (INV_VIEW_MATRIX * vec4(view.xyz, 1.0)).xyz;
	vec3 eye = INV_VIEW_MATRIX[3].xyz;
	// Under water the eye sees the sea's surface: the shadow lies there, and
	// the deeper the water, the weaker it is.
	float sea = 0.0;
	if (world.y < water_y && eye.y > water_y) {
		sea = smoothstep(0.4, 2.5, water_y - world.y);
		world = eye + (world - eye) * ((water_y - eye.y) / (world.y - eye.y));
	}
	float field = clouds((world.xz - drift) / scale);
	// The field changes about 0.0325 a metre at an edge: +-0.11 is ~7 m soft.
	float edge = threshold(coverage);
	float under = smoothstep(edge - 0.11, edge + 0.11, field);
	// Nothing drawn (the sky beyond the far plane): no shadow.
	float ground = step(0.000001, depth) * (1.0 - smoothstep(reach * 0.75, reach, length(world - eye)));
	ALBEDO = mix(vec3(1.0), shade.rgb, under * strength * ground * mix(1.0, 0.4, sea));
}