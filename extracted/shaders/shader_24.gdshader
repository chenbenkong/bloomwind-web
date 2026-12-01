shader_type spatial;
render_mode cull_disabled;
// The meadow's little nectar birds (WORLD-01 step 5; art/build_meadow_fauna.py,
// MeadowWildlife): low-poly, flat facets each coloured by the model
// (2026-11-01, the user: angular, not round). A wing (UV2.x 1; UV2.y how far
// out along its span, 0 at the shoulder) moves at two joints as a bird's
// does: at the wrist the hand bends back and down (`flex`), and at the
// shoulder the whole wing sweeps back (`sweep`) and rises or falls (`wing`,
// radians above flat). MeadowWildlife beats them, the hand folding in on the
// way up, and tucks them along the body between bursts of beats.

instance uniform float wing = 0.0;
instance uniform float sweep = 0.0;
instance uniform float flex = 0.0;

// The joints as the model has them (build_meadow_fauna.py SHOULDER, WRIST,
// SPAN): the right shoulder in Godot's axes, how far out along the span the
// wrist is, and its share of the span.
const vec3 SHOULDER = vec3(0.009, 0.010, -0.010);
const float WRIST = 0.026;
const float WRIST_SHARE = 0.3939;

// Turns by `angle` about the up axis, and about the body's long axis.
mat3 turn_up(float angle) {
	float c = cos(angle);
	float s = sin(angle);
	return mat3(vec3(c, 0.0, -s), vec3(0.0, 1.0, 0.0), vec3(s, 0.0, c));
}

mat3 turn_axis(float angle) {
	float c = cos(angle);
	float s = sin(angle);
	return mat3(vec3(c, s, 0.0), vec3(-s, c, 0.0), vec3(0.0, 0.0, 1.0));
}

void vertex() {
	if (UV2.x > 0.5) {
		float side = sign(VERTEX.x);
		vec3 shoulder = SHOULDER * vec3(side, 1.0, 1.0);
		vec3 wrist = vec3(side * WRIST, 0.0, 0.0);
		// The hand bends at the wrist, easing in across it so the wing does
		// not tear there.
		float hand = smoothstep(WRIST_SHARE - 0.08, WRIST_SHARE + 0.08, UV2.y);
		mat3 bend = turn_up(-flex * 0.9 * side * hand) * turn_axis(-flex * 0.45 * side * hand);
		mat3 turn = turn_axis(wing * side) * turn_up(-sweep * side);
		vec3 offset = VERTEX - shoulder;
		offset = wrist + bend * (offset - wrist);
		VERTEX = shoulder + turn * offset;
		NORMAL = turn * (bend * NORMAL);
	}
}

void fragment() {
	if (!FRONT_FACING) {
		NORMAL = -NORMAL;
	}
	ALBEDO = COLOR.rgb;
	ROUGHNESS = 0.75;
	SPECULAR = 0.25;
}