shader_type particles;
// Petals, leaf bits and grass bits on the wind (WindBits, 2026-11-23, the
// user: "ç±å¶ä»é£å¸¦èµ·æ¥çç¢è±ç£ä»¥åç¢å¶ç¢èï¼è®©æ´ä¸ªç»é¢æ´å æä¸ç¹å¨æ"). Two
// kinds, both thicker under the waves of stronger wind rolling over the
// meadow (flora_gust(): the grass bows and its tips catch the light under
// them), so that they come in gusts:
// - Lifted: as a wave's crest passes over the meadow near the camera it lifts
//   a few bits off the plants under it, petals where flowers grow and bits of
//   grass and leaf in the grass, and carries them downwind; they rise a metre
//   or two (some higher) and sink back into the grass some seconds later.
// - Carried: bits already on the wind, from the meadow upwind, drifting
//   through the air round the camera from just over the grass to a little
//   above the camera, about half of them petals. Lifted off the ground alone,
//   they were seen against the meadow and its flowers, and lost there; in the
//   air round the camera they cross the far hills and the sky.
// The bits come round a middle a little ahead of the camera and upwind of
// it, so that they drift into the view; none right by the lens. They are in
// world space: the node stays at the origin (flying_bits.gdshaderinc).

#include "res://shaders/valley_flora.gdshaderinc"
#include "res://shaders/valley_grass_colour.gdshaderinc"
#include "res://shaders/valley_detail.gdshaderinc"
#include "res://shaders/flying_bits.gdshaderinc"

// The camera (m) and the way it looks over the ground (x, z), and the ground
// round it the bits come off: `spread` metres round a middle `lead` metres
// ahead of it and `upwind` metres upwind, more of them nearer the middle.
uniform vec3 eye = vec3(0.0);
uniform vec2 eye_ahead = vec2(0.0, -1.0);
uniform float spread = 18.0;
uniform float lead = 12.0;
uniform float upwind = 6.0;
// How many bits the wind lifts and carries now (0..1: WindBits.rate(), the
// wind's strength, the quality preset, the camera's height and speed); of
// the bits tried, the share that are carried ones, and how many of each are
// let through; how many grass bits and leaves the grass gives beside the
// flowers' petals.
uniform float rate = 0.0;
uniform float carried = 0.55;
uniform float lift_rate = 1.0;
uniform float carry_rate = 1.0;
uniform float greens = 0.6;
// How many of the lifted bits are lifted high (share), and how much higher.
uniform float lofted = 0.3;
uniform float loft = 2.6;
// How long a bit takes to grow in (s): softly, as the carried ones start in
// mid-air.
uniform float grow_in = 0.4;

void start() {
	uint seed = bits_hash(NUMBER * uint(7919) + RANDOM_SEED + uint(31));
	vec2 wind = vec2(island_wind_x, island_wind_z);
	vec2 way = length(wind) > 0.0001 ? normalize(wind) : vec2(1.0, 0.0);
	float angle = bits_random(seed) * 6.2832;
	float out_from = pow(bits_random(seed), 0.8) * spread;
	vec2 spot = eye.xz + eye_ahead * lead - way * upwind + vec2(cos(angle), sin(angle)) * out_from;
	float ground = flora_height(spot);
	float gust = flora_gust(spot, TIME);
	bool on_the_wind = bits_random(seed) < carried;
	vec2 meadow = bits_meadow(spot, greens);
	float chance;
	vec3 point;
	if (on_the_wind) {
		// From just over the grass to a little over the camera.
		float top = max(eye.y - ground + 2.5, 3.0);
		point = vec3(spot.x, ground + mix(0.9, top, bits_random(seed)), spot.y);
		chance = carry_rate * (0.3 + 0.7 * smoothstep(0.2, 0.8, gust)) * step(4.0, distance(point, eye));
		// About half of them petals, the rest grass and leaves.
		meadow.y = 0.5;
	} else {
		point = vec3(spot.x, ground + mix(0.3, 0.75, bits_random(seed)), spot.y);
		chance = lift_rate * smoothstep(0.4, 0.9, gust) * meadow.x * smoothstep(3.0, 6.0, distance(spot, eye.xz));
	}
	ACTIVE = bits_random(seed) < rate * chance;
	if (ACTIVE) {
		float own = bits_random(seed);
		float kind = bits_kind(meadow.y, bits_random(seed));
		mat4 xform;
		vec4 custom;
		vec4 colour;
		bits_start(xform, custom, colour, point, kind, own, mix(3.5, 7.0, bits_random(seed)));
		TRANSFORM = xform;
		CUSTOM = custom;
		if (on_the_wind) {
			// Coloured by the meadow upwind, where it came from.
			colour.rgb = bits_colour(kind, spot - way * mix(8.0, 40.0, bits_random(seed)), own);
			VELOCITY = bits_air(point, ground, TIME) + vec3(0.0, mix(-0.3, 0.6, bits_random(seed)), 0.0);
		} else {
			float high = bits_random(seed) < lofted ? loft : 1.0;
			VELOCITY = bits_air(point, ground, TIME) * 0.5 + vec3(0.0, mix(1.0, 2.4, bits_random(seed)) * high, 0.0);
		}
		COLOR = colour;
	}
}

void process() {
	// The flight works on copies of the built-ins, then hands them back.
	mat4 xform = TRANSFORM;
	vec3 velocity = VELOCITY;
	vec4 custom = CUSTOM;
	bool flying = bits_fly(xform, velocity, custom, grow_in, DELTA, TIME);
	TRANSFORM = xform;
	VELOCITY = velocity;
	CUSTOM = custom;
	if (!flying) {
		ACTIVE = false;
	}
}