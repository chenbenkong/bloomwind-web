shader_type spatial;
// The valley's reeds (ValleyProps; art/build_valley_waterside.py's reeds_a and
// reeds_b, 2026-11-21): clumps of rush and cattail in the slow water on the
// inside of the stream's bends and in the lake's grassy bays. Their colours
// are the model's (deep green at the root to a light yellow-green at the tip),
// lit as the meadow is (valley_grass_colour.gdshaderinc: soft, some light left
// in the shade, a little through the blades towards the sun), and they bend
// in the wind with the grass's gusts, more towards their tips.

render_mode cull_disabled, specular_disabled;

#include "res://shaders/valley_flora.gdshaderinc"
#include "res://shaders/valley_grass_colour.gdshaderinc"

// How far the wind leans a reed (m at a metre up, more higher) and how much
// each sways on its own.
uniform float wind_bend = 0.2;
uniform float flutter = 0.035;
// Light through the blades towards the sun.
uniform float translucency = 0.34;

varying float tip;

void vertex() {
	vec3 root = MODEL_MATRIX[3].xyz;
	float height = max(VERTEX.y, 0.0);
	tip = clamp(height / 1.3, 0.0, 1.0);
	vec2 wind_way = normalize(vec2(island_wind_x, island_wind_z) + vec2(0.0001, 0.0));
	float phase = dot(root.xz, vec2(0.71, 0.37)) + VERTEX.x * 2.3;
	vec2 push = flora_wind(root.xz, TIME) * wind_bend + wind_way * sin(TIME * 1.9 + phase) * flutter;
	vec3 lean = vec3(push.x, -dot(push, push) * 0.3, push.y) * height * height;
	// The push is the world's: into the model's own space (turned and scaled).
	VERTEX += inverse(mat3(MODEL_MATRIX)) * lean;
}

void fragment() {
	float gray = dot(COLOR.rgb, vec3(0.2126, 0.7152, 0.0722));
	ALBEDO = mix(vec3(gray), COLOR.rgb, 0.89);
	// Lit by the normal it was given whichever side is seen.
	if (!FRONT_FACING) {
		NORMAL = -NORMAL;
	}
}

void light() {
	float through = pow(clamp(dot(VIEW, -LIGHT), 0.0, 1.0), 4.0) * tip * translucency;
	DIFFUSE_LIGHT += LIGHT_COLOR / PI * ATTENUATION * (meadow_light(dot(NORMAL, LIGHT)) + through);
}