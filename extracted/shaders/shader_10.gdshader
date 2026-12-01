shader_type spatial;
render_mode skip_vertex_transform, cull_disabled, specular_disabled;

// The valley's trees and bushes (art/build_valley_trees.py with
// art/tree_canopy.py; redone 2026-11-20 as stylized, warm anime trees, the
// user having found the leaf-spray trees perfunctory). What each vertex
// carries is in tree_canopy.py's docstring; in short:
// - Leaf-cluster cards (CUSTOM0.w 1, conifer tufts 2) are turned to face the
//   camera round their own centre (CUSTOM0.xyz), their corners UV2 metres
//   across and up the screen, so a crown's outline is always a scalloped edge
//   of leaves and never a card seen edge-on. A conifer's tufts turn out
//   towards the crown's sides, as boughs splay. Far off the cards grow a
//   little, so a far crown stays full as its leaves thin in the mipmaps. In
//   the sun's shadow pass the cards face the sun, so the shadow is a full,
//   leafy crown, and sink a little away from it: a card facing the sun is not
//   the card the camera sees there, and cast where they stand they speckled
//   the crown's own sunny side with bits of shadow.
// - Cores and wood (CUSTOM0.w 0) are drawn where they are.
// - Leaves are lit, pixel by pixel, as the soft shapes they belong to: the
//   way out from the centre of their clump (CUSTOM1: a puff, or a conifer's
//   tier) blended with the way out from the centre of the whole crown
//   (CUSTOM2). Lit card by card (one normal each), every card was a flat patch
//   of light or shade with a hard edge against the next, and the crown looked
//   cut from paper (the user, 2026-11-20: the edges were too hard); lit this
//   way the light runs smoothly over the cards of a clump, as over a painted
//   one. Each clump is also a little deeper in colour underneath.
// - The light: wrapped round and stepped very softly from shade to light, the
//   shade cool and bluish, the crown shading itself only partly (full
//   self-shadowing speckles it), the leaves glowing yellow-green against the
//   sun and a faint bright rim on their sunny edge.
// - The albedo is the vertex colour (deeper inside and under the crown and
//   where clumps meet, lighter on its sunny top), times the atlas's tone.
// - The whole tree leans and sways with the valley's wind, with the meadow's
//   gusts (valley_flora.gdshaderinc's flora_gust()), more the higher up; each
//   card flutters a little, always at the same pace (the gusts make it wider,
//   never faster: a pace that followed the gusts was time times a changing
//   number, and after a minute or two the leaves shook).

global uniform float island_wind_x;
global uniform float island_wind_z;

// The leaf atlas (art/tree_leaves.py): R a tone, A the cut-out.
uniform sampler2D leaves : hint_default_white, filter_linear_mipmap_anisotropic, repeat_disable;
// A card is its vertex colour times this at the atlas's darkest tone and at
// its lightest.
uniform vec2 leaf_tone = vec2(0.87, 1.03);
uniform float leaf_saturation = 0.865;
// How much bigger cards grow far off, between these distances (m).
uniform float far_grow = 0.2;
uniform vec2 far_over = vec2(60.0, 600.0);
// How far a conifer's tufts turn out at the crown's sides (radians).
uniform float droop_turn = 0.5;
// How far cards sink away from the sun in its shadow pass (share of their
// size).
uniform float shadow_sink = 0.8;
// How far (m) the wind pushes a point 10 m up (more higher, less lower),
// how slowly a tree sways to and fro (seconds), and how far (radians) and
// how fast (radians a second) each card flutters.
uniform float sway = 0.16;
uniform float sway_period = 5.5;
uniform float flutter = 0.03;
uniform float flutter_speed = 1.6;
// The leaves' soft shape: how much of it is the whole crown's rather than
// their clump's, how much it turns up, and how much deeper in colour a
// clump is underneath.
uniform float crown_share = 0.5;
uniform float lift = 0.12;
uniform float clump_shade = 0.135;
// The light: how far it wraps round, the soft step from shade to light, the
// light on the sunny side and that left in the shade with its cool tint, how
// much the crown shades itself, the glow of leaves against the sun and of
// their sunny rim.
uniform float light_wrap = 0.6;
uniform vec2 tone_step = vec2(0.16, 0.8);
uniform float sunny = 0.88;
uniform float shade_floor = 0.3;
uniform vec3 shade_tint : source_color = vec3(0.66, 0.8, 1.0);
uniform float self_shadow = 0.45;
uniform float translucency = 0.335;
uniform vec3 glow : source_color = vec3(1.0, 0.94, 0.66);
uniform float rim = 0.0675;

varying float foliage;
varying float card;
// The view-space centres of the leaf's clump and crown, and the clump's
// radius (0: wood).
varying vec4 clump;
varying vec3 crown;

// The wind's push (world space, m) on a point `height` m up a tree whose
// root is at `root`.
vec3 wind_push(vec3 root, float height, float time) {
	vec2 wind = vec2(island_wind_x, island_wind_z);
	float strength = length(wind);
	vec2 way = strength > 0.0001 ? wind / strength : vec2(1.0, 0.0);
	vec2 across = vec2(-way.y, way.x);
	// The meadow's gusts rolling past, and a slow sway of the tree's own.
	float wave = 0.5 + 0.5 * sin(dot(root.xz, way) * 0.16 - time * 0.75 + sin(dot(root.xz, across) * 0.05) * 1.7);
	wave *= wave;
	float phase = dot(root.xz, vec2(0.37, 0.23));
	float swing = 6.2831853 / sway_period;
	vec2 lean = way * clamp(strength * 4.0, 0.0, 1.0) * (0.3 + 0.9 * wave)
		+ way * 0.2 * sin(time * swing + phase) + across * 0.12 * sin(time * swing * 0.77 + phase * 1.7);
	float bend = max(height, 0.0) * max(height, 0.0) / 100.0;
	return vec3(lean.x, 0.0, lean.y) * sway * bend;
}

void vertex() {
	float kind = CUSTOM0.w;
	card = step(0.5, kind);
	float conifer = step(1.5, kind);
	foliage = COLOR.a;
	vec3 local = mix(VERTEX, CUSTOM0.xyz, card);
	float scale = length(MODEL_MATRIX[0].xyz);
	vec3 root = MODEL_MATRIX[3].xyz;
	// The wind's push into the model's space (a uniform scale and a turn
	// about up).
	local += (vec4(wind_push(root, local.y * scale, TIME), 0.0) * MODEL_MATRIX).xyz / (scale * scale);
	vec3 clump_centre = CUSTOM1.xyz + (vec4(wind_push(root, CUSTOM1.y * scale, TIME), 0.0) * MODEL_MATRIX).xyz / (scale * scale);
	vec3 crown_centre = CUSTOM2.xyz + (vec4(wind_push(root, CUSTOM2.y * scale, TIME), 0.0) * MODEL_MATRIX).xyz / (scale * scale);
	clump = vec4((MODELVIEW_MATRIX * vec4(clump_centre, 1.0)).xyz, CUSTOM1.w * scale);
	crown = (MODELVIEW_MATRIX * vec4(crown_centre, 1.0)).xyz;

	vec4 view = MODELVIEW_MATRIX * vec4(local, 1.0);
	vec3 view_normal = normalize((MODELVIEW_MATRIX * vec4(NORMAL, 0.0)).xyz);
	if (card > 0.5) {
		// The sun's shadow pass is the orthographic one.
		float shadow_pass = PROJECTION_MATRIX[3][3];
		float far = smoothstep(far_over.x, far_over.y, -view.z) * (1.0 - shadow_pass);
		float phase = dot(CUSTOM0.xyz, vec3(1.3, 0.7, 1.1)) + dot(root.xz, vec2(0.37, 0.23));
		float turn = conifer * view_normal.x * droop_turn
			+ flutter * foliage * sin(TIME * flutter_speed + phase) * (0.6 + 0.4 * sin(TIME * 0.31 + phase * 0.5));
		vec2 offset = mat2(vec2(cos(turn), sin(turn)), vec2(-sin(turn), cos(turn))) * UV2;
		view.xy += offset * scale * (1.0 + far_grow * far);
		view.z -= shadow_pass * shadow_sink * length(UV2) * scale;
	}
	VERTEX = view.xyz;
	NORMAL = view_normal;
}

void fragment() {
	vec4 leaf = texture(leaves, UV);
	ALPHA = mix(1.0, leaf.a, card);
	ALPHA_SCISSOR_THRESHOLD = 0.5;
	vec3 albedo = COLOR.rgb * mix(1.0, mix(leaf_tone.x, leaf_tone.y, leaf.r), card);
	if (clump.w > 0.0) {
		vec3 up = (VIEW_MATRIX * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
		vec3 out_of_clump = normalize(VERTEX - clump.xyz);
		vec3 out_of_crown = normalize(VERTEX - crown);
		NORMAL = normalize(mix(out_of_clump, out_of_crown, crown_share) + up * lift);
		albedo *= 1.0 - clump_shade * (0.5 - 0.5 * dot(out_of_clump, up));
	} else if (!FRONT_FACING) {
		// Wood: lit by its own normal whichever side is seen (Godot turns
		// a back face's normal over).
		NORMAL = -NORMAL;
	}
	float gray = dot(albedo, vec3(0.2126, 0.7152, 0.0722));
	ALBEDO = mix(albedo, vec3(gray), foliage * (1.0 - leaf_saturation));
	ROUGHNESS = 1.0;
}

void light() {
	float facing = dot(NORMAL, LIGHT);
	float wrapped = clamp((facing + light_wrap) / (1.0 + light_wrap), 0.0, 1.0);
	float lit = smoothstep(tone_step.x, tone_step.y, wrapped) * mix(1.0, ATTENUATION, self_shadow);
	vec3 shade = mix(shade_tint * shade_floor, vec3(0.36, 0.39, 0.42), foliage * 0.5);
	vec3 tint = mix(shade, vec3(sunny), lit);
	float side = 1.0 - abs(dot(NORMAL, VIEW));
	float against = pow(clamp(dot(VIEW, -LIGHT), 0.0, 1.0), 3.0);
	float through = against * (0.35 + 0.65 * side) * translucency * foliage * mix(1.0, ATTENUATION, 0.5);
	float edge = side * side * side * rim * lit * foliage;
	DIFFUSE_LIGHT += LIGHT_COLOR / PI * (tint + glow * (through + edge));
}