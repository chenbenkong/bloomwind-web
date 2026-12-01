shader_type spatial;
// The valley's grass (FloraField; redone 2026-11-19 after the user's painted
// meadow, "è¾¾å°å¾ä¸­æç¤ºè¿ç§ææ"): a clump of some thirty long, thin blades
// (art/build_valley_grass.py's grass_patch) about every 44 cm, placed, sized
// and bent by valley_flora.gdshaderinc, and drawn the way the painting's
// meadow is:
// - Every blade's ribbon is turned square to the camera (the model tells each
//   vertex its blade's root, which way the blade leans and how far the vertex
//   is from the blade's middle line, so only the width turns and the blade
//   keeps its lean), and widened with distance, so a far blade stays a
//   brushstroke rather than a flickering hair.
// - It is lit as the ground and its clump's soft mound would be, not as a
//   flat blade, and the meadow's swells tilt the light: thousands of blades
//   then read as soft painted masses, dark down in the grass and bright on
//   the sunlit tops. The light is a soft two-tone step with some light left
//   in the shade, and shines through the tips towards the sun.
// - It is coloured mostly by how high up its clump each point is, partly by
//   how far along its own blade: a cool deep green at the roots, deep green
//   low down, a mid green, the tops' green on the tallest blades' tips
//   (valley_grass_colour.gdshaderinc, which the ground shares), so a clump's
//   short rim and the gaps between clumps are dark and its middle bright, as
//   the painting's masses are (coloured only along each blade, a low camera
//   saw only the blades' bright upper halves and the meadow was one flat
//   green), and every blade still lightens from its root to its tip, standing
//   out from the grass behind it (2026-11-21, the user, after a stylised-grass
//   talk: "å±æ¬¡ä¸å¤ä¸°å¯"). Broad zones of the meadow are lighter or deeper;
//   each clump leans a little warmer or cooler, each blade a little lighter or
//   darker, a few blades' tips are a pale dry gold, and the tips brighten as a
//   gust rolls over them.
// - Its roots take the colour of the ground they stand in (2026-11-21, the
//   user: "èè·å°é¢çè¿ä¸ªè¿æ¸¡ä¹ä¸æ¯å¾å¥½"; the talk's runtime virtual
//   texture, here worked out from the same fine ground map and colours the
//   ground draws with): the green down among the blades in the meadow, drier
//   along the bare earth and where the grass grows thin, so a blade grows out
//   of the ground rather than standing on it.
// - It casts no shadow (on itself that is only dark speckle; FloraField
//   turns it off), but takes the trees' and houses'.
// - It grows where the ground mask's grass is, blended between samples, and
//   stops at the bare earth (the paths and the worn patches) and the gravel
//   along the same ragged edges the ground draws (earth_at(), gravel_at(),
//   from the fine ground map since 2026-11-21), low and a little dry there,
//   and at the water's edge;
//   it is low where the bake made the grass short, taller where the meadow
//   swells and in its deeper zones (lush stands among lighter lawns), and it
//   thins blade by blade across its distance layers, taking on
//   the colour and light the ground goes on with past it (valley_ground.gdshader;
//   2026-11-21: keeping its own greens and grain to the end, it stopped in a
//   ring round a flier).

render_mode world_vertex_coords, cull_disabled, specular_disabled;

#include "res://shaders/valley_flora.gdshaderinc"
#include "res://shaders/valley_grass_colour.gdshaderinc"
#include "res://shaders/valley_detail.gdshaderinc"

// As art/build_valley_grass.py packs a vertex's distance from its blade's
// middle line (m); and the model's tallest blade (m, as the build prints it).
uniform float max_half_width = 0.025;
uniform float patch_height = 0.81;
uniform bool distant_grass = false;
// How much of a blade's width turns to face the camera.
uniform float face_camera : hint_range(0.0, 1.0) = 1.0;
// Blades this far away (m) widen, by up to `widen` times more at the second.
uniform vec2 widen_over = vec2(8.0, 45.0);
uniform float widen = 1.5;
// How tall the meadow stands where it is lowest and where it swells (share of
// the model; 0.5 and 1.25 of the shorter first patch), and how much taller
// and shorter in its deepest and its lightest zones (2026-11-21: lush stands
// of tall grass, light lawns of shorter between, the zones' light and dark
// given a reason).
// 1.5 times the original blade height throughout the meadow.
uniform vec2 tallness = vec2(0.6, 1.95);
uniform vec2 zone_tallness = vec2(1.2, 0.8);
// How tall the short grass grows (where the bake lowered the mask's R), and
// the grass along the bare earth and the gravel (shares), rising to its full
// height over `edge_reach` metres from their edges. (0.42 and 0.45 of the
// first patch, 0.34 and 0.36 of the second: they stay as low in metres as
// they were while the meadow grew.)
uniform float short_grass = 0.27;
uniform float edge_grass = 0.28;
uniform float edge_reach = 1.2;
// Shorter by this share where the flowers are thick (0: the flowers grow in
// the grass; 0.18 stood them all on top of it).
uniform float under_flowers = 0.0;
// The clump's mound: how far below the ground its middle is (m) and how much
// it tilts the light.
uniform float mound_depth = 0.22;
uniform float mound = 0.49;
// Light through the tips towards the sun (the light itself is the meadow's,
// valley_grass_colour.gdshaderinc).
uniform float translucency = 0.40;
// How much of a point's colour comes from how far along its own blade it is
// (the rest from how high up the meadow it is), and over what share of its
// length from the root a blade takes the colour of the ground it stands in.
uniform float along_light = 0.25;
uniform float root_blend = 0.3;
// How much lighter or darker each blade is, at most either way.
uniform float blade_shades = 0.045;
// How far each clump leans warmer or cooler, and the share of blades with
// pale dry tips and how pale.
uniform float clump_hues = 0.26;
uniform float dry_tips = 0.12;
uniform vec3 dry_tip : source_color = vec3(0.81, 0.795, 0.53);
// How hard the wind, each blade's flutter and the broom's wake bend it.
uniform float wind_bend = 0.45;
uniform float flutter = 0.07;
uniform float wake_bend = 1.15;
// How much a gust lights the tips.
uniform float gust_light = 0.39;

varying float along;
varying float height_share;
varying float blade_shade;
varying float gust;
varying float clump_hue;
varying float worn;
varying float shortness;
// The clump's colours, the same for all its blades (worked out once a corner
// rather than once a pixel): its tops' green, how light its zone is, and the
// ground its roots stand in.
varying vec3 top_colour;
varying float zone;
varying vec3 floor_colour;
// How far the clump has ducked away at the end of its reach (0 not at all ..
// 1 gone), and the colour the ground paints past it, which it takes on.
varying float ducked;
varying vec3 far_colour;

void vertex() {
	vec3 origin = MODEL_MATRIX[3].xyz;
	vec4 dice;
	vec2 spot = flora_spot(origin, dice);
	// Thin individual blades across a broad overlap. Keeping the surviving
	// blades tall avoids the flat, uniformly shorn band at a layer boundary.
	float edge_distance = distance(spot, field_centre) + (grass_noise(spot / 13.0) - 0.5) * 16.0;
	float handover = smoothstep(50.0, 68.0, edge_distance);
	float coverage = distant_grass ? handover * (1.0 - smoothstep(68.0, reach, edge_distance)) : 1.0 - handover;
	float pick = flora_hash(UV2 * 731.0 + dice.xy * 97.0);
	float reach_left = smoothstep(pick * 0.78, pick * 0.78 + 0.22, coverage);
	vec4 ground;
	vec4 detail;
	vec3 swell;
	float growth;
	float stature = 0.0;
	float grows = 0.0;
	// A fully faded blade needs neither terrain samples nor meadow noise.
	if (reach_left > 0.0) {
		ground = flora_ground_smooth(spot);
		detail = worn_detail(spot, detail_at_lod(spot));
		swell = grass_swell(spot);
		// Leave the flecks of bare earth between the tufts exposed.
		grows = smoothstep(0.2, 0.42, ground.r) * (1.0 - max(earth_at(spot, detail.x), gravel_at(spot, detail.w, detail.z)))
			* above_water(detail.z) * (1.0 - thin_gaps(spot, detail.y));
		growth = mix(short_grass, 1.0, smoothstep(0.5, 0.88, ground.r))
			* mix(edge_grass, 1.0, smoothstep(0.0, edge_reach, min(detail.x, detail.w))) * (1.0 - 0.35 * detail.y);
		stature = mix(tallness.x, tallness.y, swell.x) * mix(0.88, 1.12, dice.w) * growth
			* mix(zone_tallness.x, zone_tallness.y, grass_zone_share(spot)) * (1.0 - under_flowers * smoothstep(0.3, 0.8, ground.g));
	}
	float tall = stature * reach_left;
	// Thinning out over the meadow's edges.
	if (grows > 0.02 + dice.z * 0.35 && tall > 0.05) {
		// Both layers use the same shading at the same camera distance.
		float eye_distance = distance(INV_VIEW_MATRIX[3].xz, spot);
		float appearance = smoothstep(10.0, 88.0, eye_distance);
		float spread = mix(0.9, 1.15, dice.x) * (distant_grass ? 2.3 : 1.0);
		float turn = dice.y * 6.2831853;
		// The blade (UV2 its root, COLOR.g which way it leans) and this
		// vertex's place across it (COLOR.b).
		float lean_angle = COLOR.g * 6.2831853;
		vec2 across = vec2(sin(lean_angle), -cos(lean_angle));
		float offset = (COLOR.b * 2.0 - 1.0) * max_half_width;
		vec3 middle = VERTEX - origin - vec3(across.x, 0.0, across.y) * offset;
		vec2 root = flora_turn(UV2, turn) * spread;
		vec2 lean = flora_turn(middle.xz - UV2, turn) * tall;
		float lift = middle.y * tall;
		across = flora_turn(across, turn);
		vec2 root_world = spot + root;
		// Bent by the wind (the field's gusts, each blade's own flutter) and
		// the wake, more towards the tip.
		vec2 wind_way = normalize(vec2(island_wind_x, island_wind_z) + vec2(0.0001, 0.0));
		float phase = COLOR.r * 23.0 + dot(root_world, vec2(1.9, 1.3));
		vec2 wake_push = vec2(0.0);
		if (!distant_grass) {
			wake_push = flora_wake(root_world) * wake_bend;
		}
		vec2 push = flora_wind(root_world, TIME) * wind_bend
			+ wind_way * sin(TIME * (2.1 + COLOR.r * 1.4) + phase) * flutter
			+ vec2(-wind_way.y, wind_way.x) * sin(TIME * 1.7 + phase * 1.3) * flutter * 0.5
			+ wake_push;
		float bend = UV.y * lift;
		lean += push * bend;
		lift -= dot(push, push) * bend * 0.3;
		// Its ribbon square to the camera, wider far off.
		vec2 right = INV_VIEW_MATRIX[0].xz;
		right = length(right) > 0.001 ? normalize(right) : across;
		vec2 width_way = normalize(mix(across * (dot(across, right) < 0.0 ? -1.0 : 1.0), right, face_camera));
		float eye = distance(INV_VIEW_MATRIX[3].xz, root_world);
		float widened = 1.0 + widen * smoothstep(widen_over.x, widen_over.y, eye);
		// On the ground under its own root (the clump spans a slope).
		vec3 slope_normal = flora_normal(spot);
		float ground_y = flora_height(spot) - dot(slope_normal.xz, root) / slope_normal.y;
		VERTEX = vec3(root_world.x, ground_y, root_world.y) + vec3(lean.x, lift, lean.y)
			+ vec3(width_way.x, 0.0, width_way.y) * offset * widened * (distant_grass ? 1.7 : 1.0);
		// Lit as the ground, its clump's mound and the meadow's swells are (as
		// the ground alone at the end of its reach).
		vec3 mound_way = normalize(vec3(root.x + lean.x, lift + mound_depth, root.y + lean.y));
		vec3 swell_tilt = vec3(-swell.y, 0.0, -swell.z) * swell_light;
		NORMAL = normalize(slope_normal + ((mound_way - vec3(0.0, 1.0, 0.0)) * mound + swell_tilt)
			* (1.0 - appearance));
		along = UV.y;
		// How high up the meadow this point is (the swells' tallest tips 1;
		// short grass by its own height, its tips in the open): not shrunk
		// with the reach, which would darken the grass where the ground takes
		// over.
		height_share = clamp(middle.y * stature / (patch_height * tallness.y * growth), 0.0, 1.0);
		worn = max(1.0 - smoothstep(0.0, edge_reach, detail.x), detail.y * 0.6);
		shortness = grass_short(ground.r) * smoothstep(0.2, 0.42, ground.r);
		blade_shade = COLOR.r;
		gust = flora_gust(root_world, TIME);
		clump_hue = (dice.x - 0.5) * 0.6 + (grass_noise(spot / 4.0 + 17.0) - 0.5) * 1.2;
		top_colour = grass_top_at(spot);
		zone = grass_zone(spot);
		// Colour and light depend on view distance, independently of which
		// layer draws this blade. The ground uses the same fading tuft detail.
		ducked = appearance;
		vec3 ground_swell = grass_swell_detail(spot, 1.0 - smoothstep(35.0, 110.0, eye_distance));
		far_colour = grass_far_colour(spot,
			mix(ground_swell.x, 0.5, 0.7 * smoothstep(90.0, 260.0, eye_distance)), ground.r);
		floor_colour = worn_floor(far_colour, detail);
	} else {
		// Nothing grows here: every corner at one point, drawn as nothing.
		VERTEX = vec3(0.0);
		along = 0.0;
		height_share = 0.0;
		blade_shade = 0.0;
		gust = 0.0;
		clump_hue = 0.0;
		worn = 0.0;
		shortness = 0.0;
		top_colour = vec3(0.0);
		zone = 0.0;
		floor_colour = vec3(0.0);
		ducked = 0.0;
		far_colour = vec3(0.0);
	}
}

void fragment() {
	// How far up the grass this point is: mostly how high up the meadow, partly
	// how far along its own blade.
	float up = mix(height_share, along, along_light);
	// (Only the lowest sixth at the roots' green, mid green from a third of
	// the way: from 0.28 and 0.55, then 0.2 and 0.42, the near grass was too
	// deep.)
	vec3 colour = mix(grass_root, grass_deep, smoothstep(0.02, 0.16, up));
	colour = mix(colour, grass_mid, smoothstep(0.08, 0.34, up));
	colour = mix(colour, top_colour, smoothstep(0.45, 0.85, up));
	colour = mix(colour, grass_lime, smoothstep(0.8, 1.0, up) * 0.5);
	colour *= (1.0 + (blade_shade - 0.5) * 2.0 * blade_shades) * zone;
	// Drier along the bare earth, and where it is short.
	colour = mix(colour, grass_gold, max(worn * 0.35, shortness * short_tint));
	// Warmer (yellower) or cooler (bluer) clumps.
	float hue = clamp(clump_hue, -1.0, 1.0) * clump_hues;
	colour *= hue > 0.0 ? mix(vec3(1.0), vec3(1.12, 1.02, 0.72), hue) : mix(vec3(1.0), vec3(0.84, 0.97, 1.25), -hue);
	// A few dry tips.
	colour = mix(colour, dry_tip, step(1.0 - dry_tips, blade_shade) * smoothstep(0.6, 1.0, along) * smoothstep(0.4, 0.8, height_share) * 0.6);
	colour = mix(colour, grass_lime * 1.1, gust * along * along * gust_light);
	// As the ground past it at the end of its reach.
	colour = mix(colour, far_colour, ducked);
	// Out of the ground it stands in.
	ALBEDO = mix(floor_colour, colour, smoothstep(0.0, root_blend, along));
	// Lit by the normal it was given whichever side is seen: Godot turns a
	// back face's normal over.
	if (!FRONT_FACING) {
		NORMAL = -NORMAL;
	}
}

void light() {
	float through = pow(clamp(dot(VIEW, -LIGHT), 0.0, 1.0), 4.0) * along * along * translucency * (1.0 - ducked);
	DIFFUSE_LIGHT += LIGHT_COLOR / PI * ATTENUATION * (meadow_light(dot(NORMAL, LIGHT)) + through);
}
   shader_type spatial;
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