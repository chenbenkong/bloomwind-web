shader_type spatial;
// The valley's flowers (FloraField, M2): clumps of up to three five-petalled
// flowers (art/build_valley_flora.py's flower_clump) placed and bent by
// valley_flora.gdshaderinc where the ground mask grows flowers, in the colour
// it gives the spot (white, pink, lilac), each a little different. A clump's
// first flower grows wherever one does; its second and third (the model's UV
// u: 1, 2) only where the meadow is thick, so its edges have single flowers
// and its middle clumps, as on the concept sheet. The model's petals are
// marked by vertex alpha 1, their rgb a shade the colour is multiplied by.
//
// Softened 2026-11-19 to sit in the painted meadow rather than on it (the
// user: "éè±ä¹æ¾å¾æç¹è¿äºçªå"):
// - They gather in drifts, with few between (scattered evenly over the thick
//   grass, they were a polka-dot pattern).
// - They are smaller, and of different heights: some heads among the blades,
//   darker there, some just above.
// - Their petals are softer colours, each flower a little rosier, paler or
//   deeper, their facets' light and dark evened out; they take the meadow's
//   soft light (valley_grass_colour.gdshaderinc) turned mostly to the sky
//   rather than their facets', without a shine, with a little light through.
// - Their stems and leaves take the grass's greens, deep down among the
//   blades (their own yellow-greens stood out against the new grass).

render_mode world_vertex_coords, cull_disabled, specular_disabled;

#include "res://shaders/valley_flora.gdshaderinc"
#include "res://shaders/valley_grass_colour.gdshaderinc"
#include "res://shaders/valley_detail.gdshaderinc"

// The flowers' colours, as valley_ground.gdshader's and
// ValleyTerrain.FLOWER_COLOURS (softer than the first, 0.97 0.96 0.93,
// 0.96 0.7 0.81 and 0.77 0.65 0.93, which glared against the grass).
uniform vec4 white : source_color = vec4(0.87, 0.86, 0.79, 1.0);
uniform vec4 pink : source_color = vec4(0.87, 0.65, 0.71, 1.0);
uniform vec4 lilac : source_color = vec4(0.73, 0.67, 0.85, 1.0);
uniform float flower_height = 0.7;
// Lengthen the lower stems so flower heads clear the taller grass.
uniform float height_scale = 1.5;
// How much longer the stems grow (m), below the leaves and heads, at most:
// each flower some share of it, so most heads are among the grass's tops and
// a few just above (0.16 stood too many on top of it; 0.07, then 0.18, as
// the grass grew longer twice, 2026-11-21).
uniform float stem_lift = 0.32;
// The flowers' sizes (share of the model).
uniform vec2 sizes = vec2(0.5, 0.85);
// The drifts: how big (m), and how much thinner and thicker the flowers grow
// between and in them.
uniform float drift_size = 5.0;
uniform vec2 drift_thickness = vec2(0.42, 1.6);
// How much of the petals' facets' own light and dark is kept, and how much of
// their light is turned to the sky.
uniform float facet_contrast = 0.6;
uniform float sky_light = 0.55;
// Light through the petals towards the sun.
uniform float see_through = 0.3;

varying vec3 petal_colour;
varying float petal;
// Stems and leaves (1) take the grass's green in fragment(): worked out per
// vertex it was most of the flowers' cost (40 000 clumps of 435 corners).
varying float leafy;
varying vec2 flower_spot;
varying float leaf_up;

void vertex() {
	petal_colour = vec3(0.0);
	petal = 0.0;
	leafy = 0.0;
	flower_spot = vec2(0.0);
	leaf_up = 0.0;
	vec3 origin = MODEL_MATRIX[3].xyz;
	vec4 dice;
	vec2 spot = flora_spot(origin, dice);
	vec4 ground = flora_ground(spot);
	// None on the bare earth or the gravel, or in the water (the fine ground
	// map: the mask's flowers are 2.5 m samples).
	vec4 detail = worn_detail(spot, detail_at_lod(spot));
	float open = (1.0 - max(earth_at(spot, detail.x), gravel_at(spot, detail.w, detail.z))) * step(0.06, detail.z)
		* (1.0 - 0.85 * detail.y);
	float drift = smoothstep(0.25, 0.8, grass_noise(spot / drift_size + 2.7));
	float here = ground.g * mix(drift_thickness.x, drift_thickness.y, drift) * flora_reach(spot) * open;
	float rank = round(UV.x);
	float thick = smoothstep(0.15 + rank * 0.2, 0.6 + rank * 0.2, here);
	float shown = rank < 0.5 ? 1.0 : step(fract((dice.y + rank * 0.37) * 11.3), thick);
	float size = step(dice.z, here) * shown * mix(sizes.x, sizes.y, dice.w) * smoothstep(0.0, 0.25, here);
	if (size > 0.0) {
		vec3 local = VERTEX - origin;
		float turn = dice.w * 6.2831 + dice.x * 3.0;
		local.xz = flora_turn(local.xz, turn);
		local *= size;
		float lift = stem_lift * mix(0.05, 1.2, fract(dice.x * 7.31 + rank * 0.43));
		local.y += lift * size * smoothstep(0.0, 0.22, local.y);
		local.y += flower_height * (height_scale - 1.0) * size
			* smoothstep(0.0, flower_height * size * 0.5, local.y);
		float full = (flower_height * height_scale + lift) * size;
		float share = clamp(local.y / full, 0.0, 1.0);
		vec2 bend = flora_wind(spot + dice.xy * 3.0, TIME) * 0.45 + flora_wake(spot) * 1.25;
		local.xz += bend * share * share * full;
		local.y -= dot(bend, bend) * share * 0.22 * full;
		VERTEX = vec3(spot.x, flora_height(spot), spot.y) + local;
		vec3 facet = vec3(flora_turn(NORMAL.xz, turn), NORMAL.y).xzy;
		NORMAL = normalize(mix(facet, vec3(0.0, 1.0, 0.0), sky_light));
		// Down among the blades a flower is in their shade.
		float among = mix(0.72, 1.0, smoothstep(0.3, 0.85, local.y));
		if (COLOR.a > 0.5) {
			vec3 chosen = ground.b < 0.33 ? white.rgb : (ground.b < 0.66 ? pink.rgb : lilac.rgb);
			float pick = fract(dice.y * 7.0 + rank * 0.31);
			chosen *= mix(vec3(1.0), vec3(0.98, 0.84, 0.88), smoothstep(0.55, 1.0, pick));
			chosen = mix(chosen, vec3(0.98, 0.95, 0.92), (1.0 - smoothstep(0.0, 0.45, pick)) * 0.3);
			// Among the blades the petals take some of their green.
			vec3 bounce = mix(vec3(0.86, 1.0, 0.84), vec3(1.0), smoothstep(0.72, 1.0, among));
			petal_colour = chosen * mix(1.0, COLOR.r, facet_contrast) * among * bounce;
			petal = 1.0;
		} else if (COLOR.g > COLOR.r * 1.1) {
			// Stems and leaves: the grass's greens (fragment()), as light or
			// dark as their own.
			petal_colour = vec3(clamp(COLOR.g / 0.42, 0.7, 1.15) * among);
			leafy = 1.0;
			flower_spot = spot;
			leaf_up = smoothstep(0.08, 0.6, local.y);
		} else {
			// The heart.
			petal_colour = COLOR.rgb * 0.92 * among;
		}
	} else {
		// Nothing grows here: every corner at one point, drawn as nothing,
		// without the wind and wake.
		VERTEX = vec3(0.0);
	}
}

void fragment() {
	ALBEDO = leafy > 0.5 ? mix(grass_deep, mix(grass_mid, grass_top_at(flower_spot), 0.5), leaf_up) * petal_colour.r
		: petal_colour;
	// Lit as the side the model faces (up and out) whichever side is seen:
	// Godot turns a back face's normal over, which left the undersides of
	// petals and leaves dark against the sun.
	if (!FRONT_FACING) {
		NORMAL = -NORMAL;
	}
}

void light() {
	float through = pow(clamp(dot(VIEW, -LIGHT), 0.0, 1.0), 3.0) * see_through * (0.4 + 0.6 * petal);
	DIFFUSE_LIGHT += LIGHT_COLOR / PI * ATTENUATION * (meadow_light(dot(NORMAL, LIGHT)) + through);
}