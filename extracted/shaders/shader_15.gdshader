shader_type spatial;
// The valley's ground (M1 greybox, TerrainChunks): every vertex of a flat grid
// chunk is lifted to the baked height under it (ValleyTerrain's samples, one
// texel each), so the GPU draws exactly the ground the flight keeps clear of.
// Normals come from the neighbouring samples a chunk's own cell apart, so a
// coarse far chunk is shaded as coarse as it is drawn. Grid vertices marked
// as skirt (UV.x = 1) hang below their edge to hide the cracks between chunks
// drawn at different detail.
//
// The colour: the meadow's greens (valley_grass_colour.gdshaderinc, which the
// grass and flowers share; 2026-11-19, after the user's painted meadow), deep
// green under the grass's blades, and past them the grass as the blades show
// it, the same swells tilting the same soft light as theirs (the blades duck
// into the ground over the same distances, so the meadow goes on without a
// line where they end), mottling close to the eye (it shows speed and height
// when skimming), rock on steep ground and the mountains, snow on the peaks.
// The bare earth (the paths and the bake's worn patches) is a light sandy
// earth with a ragged edge (earth_at(), where the grass stops too), darker and
// damper along it, with small stones and specks of green, a fringe of dry
// grass round it (2026-11-19: it had been a flat colour cut out of the grass).
// Where it is, and the gravel along the stream and round the lake, and how
// high the ground stands over the water, come from the fine ground map, a
// metre a texel (valley_detail.gdshaderinc, 2026-11-21: from the 2.5 m mask a
// path came out as beads and the bank strip as dashes); the ground is a little
// darker and damper just over the water. The meadow, its grass and earth,
// takes the meadow's light; rock, the wet banks and snow are lit plainly.

render_mode cull_back;

#include "res://shaders/valley_grass_colour.gdshaderinc"
#include "res://shaders/valley_detail.gdshaderinc"

uniform sampler2D heights : filter_nearest, repeat_disable;
// The same heights blended between samples (TerrainChunks sets it): close up
// the ground's light comes from normals worked out per pixel from these, not
// from the vertices' (their blend across each cell's two triangles showed as
// faint diagonal bands on smooth earth).
uniform sampler2D heights_smooth : filter_linear, repeat_disable;
// What grows where (ValleyTerrain.GROUND): R grass, G flowers, B their colour.
uniform sampler2D ground_mask : filter_linear, repeat_disable;
uniform vec2 grid_origin = vec2(-2000.0, -2000.0);
uniform float grid_spacing = 2.5;
uniform int grid_size = 1601;
// How far a skirt hangs below its edge per sample of cell (m).
uniform float skirt_depth = 3.0;
// This chunk's vertex spacing (m), set per chunk as its detail changes.
instance uniform float cell = 2.5;

// (How much lighter or darker the grass past the blades is than its greens:
// far_shade, valley_grass_colour.gdshaderinc, which the blades fade to at the
// end of their reach.) How much fine dappling it has close up (the blades'
// gaps and tips: without it, a smooth band where the blades ended).
uniform float dapple = 0.245;
uniform vec3 rock : source_color = vec3(0.63, 0.58, 0.63);
// The far mountains' slopes: blue-violet, as the concept's distant ranges.
uniform vec3 far_rock : source_color = vec3(0.46, 0.46, 0.66);
uniform vec3 snow : source_color = vec3(0.93, 0.94, 0.97);
// Bare wet banks where no grass grows.
uniform vec3 bank : source_color = vec3(0.42, 0.45, 0.33);
// The pebbles of the stream's bed and banks and the lake's shore (M4): a few
// stone colours, sand between them, and how far away they melt into one
// colour (m).
uniform vec3 pebble_a : source_color = vec3(0.72, 0.65, 0.56);
uniform vec3 pebble_b : source_color = vec3(0.74, 0.66, 0.55);
uniform vec3 pebble_c : source_color = vec3(0.84, 0.80, 0.70);
uniform vec3 pebble_d : source_color = vec3(0.62, 0.55, 0.51);
uniform vec3 sand : source_color = vec3(0.62, 0.57, 0.47);
uniform vec2 pebbles_until = vec2(45.0, 110.0);
// (The footpaths' packed sandy earth, path_light and path_dark, and how dry
// the grass round them is: valley_detail.gdshaderinc, which the grass's roots
// share.)
// How much of the grass's colour the bare earth takes far off (small patches
// there are mostly grass grown over them).
uniform float far_earth = 0.35;
// How much darker the ground is just over the water (damp), and up to how high
// over it (m); and the damp soil of a cut bank's face by the water.
uniform float damp_shore = 0.18;
uniform float damp_height = 0.12;
uniform vec3 bank_earth : source_color = vec3(0.5, 0.44, 0.37);
// The earth's small stones: the grid they sit in (m), the share of its cells
// with one, and how far off they are still drawn (m); how much darker the
// earth is along its edge, and how many specks of green there are.
uniform float stone_grid = 0.42;
uniform float stone_chance = 0.22;
uniform float stones_until = 60.0;
uniform float damp_edge = 0.16;
uniform float green_specks = 0.3;
// Kinds of bare earth, stretch by stretch (m across): stonier or barer
// (how much fewer and more stones), and sandier or more of a clay.
uniform float earth_kinds = 16.0;
uniform vec2 stoniness = vec2(0.35, 2.6);
// (0.72 0.58 0.45 at 0.6 turned stretches of a path orange.)
uniform vec3 clay : source_color = vec3(0.7, 0.6, 0.5);
uniform vec3 sandy : source_color = vec3(0.86, 0.8, 0.64);
// The flowers' colours, as valley_flower.gdshader's and
// ValleyTerrain.FLOWER_COLOURS, and how strongly the ground paints them.
uniform vec3 white : source_color = vec3(0.87, 0.86, 0.79);
uniform vec3 pink : source_color = vec3(0.87, 0.65, 0.71);
uniform vec3 lilac : source_color = vec3(0.73, 0.67, 0.85);
uniform float bloom_strength = 0.55;
// Where the flower models thin out (m from the eye), the ground takes over
// their colours as speckles, and far off as a soft tint.
uniform vec2 bloom_from = vec2(35.0, 75.0);
uniform vec2 bloom_flat = vec2(150.0, 420.0);

varying vec3 world_position;
// How much of this point is the meadow's grass (it takes the meadow's light)
// and its bare earth (a gentler soft light: the grass's two-tone step drew
// the ground's triangles as faint diagonal bands on the smooth earth).
varying float grassy;
varying float earthy;

float height_texel(ivec2 texel) {
	return texelFetch(heights, clamp(texel, ivec2(0), ivec2(grid_size - 1)), 0).r;
}

float hash(vec2 point) {
	vec3 value = fract(vec3(point.xyx) * 0.1031);
	value += dot(value, value.yzx + 33.33);
	return fract((value.x + value.y) * value.z);
}

float value_noise(vec2 point) {
	vec2 cell_index = floor(point);
	vec2 inside = fract(point);
	vec2 blend = inside * inside * (3.0 - 2.0 * inside);
	float a = hash(cell_index);
	float b = hash(cell_index + vec2(1.0, 0.0));
	float c = hash(cell_index + vec2(0.0, 1.0));
	float d = hash(cell_index + vec2(1.0, 1.0));
	return mix(mix(a, b, blend.x), mix(c, d, blend.x), blend.y);
}

void vertex() {
	vec2 world_xz = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xz;
	ivec2 texel = ivec2(round((world_xz - grid_origin) / grid_spacing));
	int step = max(1, int(round(cell / grid_spacing)));
	float height = height_texel(texel);
	float west = height_texel(texel - ivec2(step, 0));
	float east = height_texel(texel + ivec2(step, 0));
	float north = height_texel(texel - ivec2(0, step));
	float south = height_texel(texel + ivec2(0, step));
	NORMAL = normalize(vec3(west - east, 2.0 * float(step) * grid_spacing, north - south));
	// On steep ground a coarse chunk's edge can miss its finer neighbour's by
	// more than that: a skirt also hangs as far as the ground falls over one
	// cell (on the mountains' steep faces the sky showed through the cracks
	// in thin vertical lines once the haze no longer hid them).
	float drop = max(max(abs(west - height), abs(east - height)), max(abs(north - height), abs(south - height)));
	VERTEX.y = height - UV.x * (skirt_depth * float(step) + drop);
	world_position = vec3(world_xz.x, height, world_xz.y);
}

// Embedded oval pebbles, with sand visible between their rounded rims.
float pebble_cover(vec2 spot, float size, out vec3 stone) {
	vec2 grid = spot / size;
	vec2 base = floor(grid);
	float nearest = 8.0;
	vec2 owner = base;
	vec2 offset = vec2(0.0);
	float footprint = length(fwidth(grid));
	for (int y = -1; y <= 1; y++) {
		for (int x = -1; x <= 1; x++) {
			vec2 stone_cell = base + vec2(float(x), float(y));
			vec2 centre = stone_cell + vec2(hash(stone_cell), hash(stone_cell + 19.7)) * 0.8 + 0.1;
			vec2 away = grid - centre;
			float seed = hash(stone_cell + 4.1);
			float angle = seed * 6.28318;
			vec2 axis = vec2(cos(angle), sin(angle));
			vec2 local = vec2(dot(away, axis), dot(away, vec2(-axis.y, axis.x)));
			local /= vec2(1.0, mix(0.56, 0.85, seed)) * mix(0.23, 0.52, hash(stone_cell + 9.2));
			float gap = dot(local, local);
			if (gap < nearest) {
				nearest = gap;
				owner = stone_cell;
				offset = away;
			}
		}
	}
	float pick = hash(owner + 7.3);
	stone = pick < 0.3 ? pebble_a : (pick < 0.55 ? pebble_b : (pick < 0.8 ? pebble_c : pebble_d));
	stone *= 0.9 + 0.2 * hash(owner + 3.1);
	stone *= 1.04 - 0.15 * min(nearest, 1.0) - dot(offset, vec2(0.15, 0.12));
	return 1.0 - smoothstep(0.72, 1.02 + min(footprint, 0.35), nearest);
}

// Small stones on the bare earth at `spot`: how much of it is stone (0..1),
// the stone's colour, and how much of the earth round them is in their
// shade. Each cell of a stone_grid grid holds one `chance` of the time, of
// its own size, a little oval, its top lit.
float earth_stones(vec2 spot, float chance, out vec3 stone, out float shade) {
	vec2 grid = spot / stone_grid;
	vec2 base = floor(grid);
	float cover = 0.0;
	shade = 0.0;
	stone = pebble_c;
	for (int y = -1; y <= 1; y++) {
		for (int x = -1; x <= 1; x++) {
			vec2 owner = base + vec2(float(x), float(y));
			if (hash(owner + 4.7) > chance) {
				continue;
			}
			vec2 centre = owner + vec2(hash(owner + 1.3), hash(owner + 8.9)) * 0.7 + 0.15;
			float radius = mix(0.1, 0.3, hash(owner + 2.2));
			vec2 away = (grid - centre) * vec2(1.0, 1.0 + 0.6 * hash(owner + 6.1));
			float inside = 1.0 - smoothstep(radius * 0.7, radius, length(away));
			if (inside > cover) {
				cover = inside;
				float pick = hash(owner + 9.4);
				stone = pick < 0.35 ? pebble_b : (pick < 0.6 ? pebble_c : (pick < 0.85 ? pebble_a : pebble_d));
				// Earthy, lit from above, shaded underneath.
				stone = mix(stone, path_dark, 0.35) * (0.8 + 0.32 * clamp(0.5 - away.y / max(radius, 0.001), 0.0, 1.0));
			}
			// The earth darkened round it, where it sits in it.
			shade = max(shade, 1.0 - smoothstep(radius, radius * 1.45, length(away + vec2(0.0, -0.25 * radius))));
		}
	}
	return cover;
}

float smooth_height(vec2 spot) {
	return textureLod(heights_smooth, ((spot - grid_origin) / grid_spacing + 0.5) / float(grid_size), 0.0).r;
}

void fragment() {
	vec3 world_normal = normalize((INV_VIEW_MATRIX * vec4(NORMAL, 0.0)).xyz);
	vec2 spot = world_position.xz;
	float eye_distance = length(VERTEX);
	if (eye_distance < 90.0) {
		float west = smooth_height(spot - vec2(grid_spacing, 0.0));
		float east = smooth_height(spot + vec2(grid_spacing, 0.0));
		float north = smooth_height(spot - vec2(0.0, grid_spacing));
		float south = smooth_height(spot + vec2(0.0, grid_spacing));
		vec3 fine_normal = normalize(vec3(west - east, 2.0 * grid_spacing, north - south));
		world_normal = normalize(mix(fine_normal, world_normal, smoothstep(60.0, 90.0, eye_distance)));
	}
	float patches = value_noise(spot / 26.0 + 17.0);
	float fine = value_noise(spot / 4.0 + 3.0) * 0.6 + value_noise(spot / 1.6 + 9.0) * 0.4;
	float near = 1.0 - smoothstep(40.0, 160.0, eye_distance);
	vec4 growth = texture(ground_mask, ((spot - grid_origin) / grid_spacing + 0.5) / float(grid_size));
	// The fine map: (m from the bare earth's edge, thin grass, m over the
	// water, m from the gravel's edge), worn round the rocks and lone trees.
	vec4 detail = worn_detail(spot, detail_at(spot));
	float bare = earth_at(spot, detail.x);
	float gravel = gravel_at(spot, detail.w, detail.z);
	float under = 1.0 - smoothstep(-0.03, 0.03, detail.z);
	// The grass as the blades show it: the same swells (their tufts fading out
	// with distance, where they would only shimmer), greens and zones.
	vec3 swell = grass_swell_detail(spot, 1.0 - smoothstep(35.0, 110.0, eye_distance));
	// Far off the swells' colour evens out (whole hillsides came out blotchy).
	// The short grass is drier and lighter, as the blades are.
	vec3 colour = grass_far_colour(spot, mix(swell.x, 0.5, 0.7 * smoothstep(90.0, 260.0, eye_distance)), growth.r);
	float dapples = value_noise(spot / 0.85 + 23.0) * 0.6 + value_noise(spot / 0.37 + 41.0) * 0.4;
	colour *= (1.0 + (fine - 0.5) * 0.165 * near) * (1.0 + (dapples - 0.5) * dapple * (1.0 - smoothstep(55.0, 130.0, eye_distance)));
	// Keep the ground's green tied to the terrain. A moving dark undercoat
	// shows through sparse distant blades as a coloured ring.
	// Thin grass (on knolls and slopes, round rocks and lone trees, 2026-11-21):
	// close up, flecks of dry soil between the tufts (the grass drops its blades
	// on the same flecks); further off, the grass drier and lighter there.
	float close_flecks = 1.0 - smoothstep(60.0, 120.0, eye_distance);
	float gaps = thin_gaps(spot, detail.y) * close_flecks;
	vec3 dry_soil = dry_soil_colour() * (0.9 + 0.2 * fine);
	colour = mix(colour, dry_soil, gaps);
	colour = mix(colour, mix(colour, dry_soil, 0.3), detail.y * (1.0 - close_flecks));
	// Where nothing grows (the stream's bed and its gravel, the lake's shore
	// and bed): pebbles close up, their mixed colour further off.
	float shingle = max(max(gravel, under), 1.0 - smoothstep(0.05, 0.3, growth.r));
	vec3 ground_bare = mix(mix(pebble_a, pebble_b, 0.5), sand, 0.35);
	if (shingle > 0.001 && eye_distance < pebbles_until.y) {
		vec3 stone;
		float cover = pebble_cover(spot, 0.23, stone);
		vec3 close = mix(sand * (0.92 + 0.1 * value_noise(spot * 12.0)), stone, cover);
		ground_bare = mix(close, ground_bare, smoothstep(pebbles_until.x, pebbles_until.y, eye_distance));
	}
	colour = mix(colour, ground_bare, shingle);
	// Damp and a little darker just over the water (not under it, where the
	// water's own colour takes over).
	colour *= 1.0 - damp_shore * (1.0 - smoothstep(0.0, damp_height, detail.z)) * smoothstep(-0.03, 0.0, detail.z);
	// The dry fringe round the bare earth (its outer metre), patchy.
	float fringe = (1.0 - smoothstep(0.0, 1.0, detail.x)) * (1.0 - bare);
	float patchy = value_noise(spot / 0.9 + 33.0);
	colour = mix(colour, fringe_colour(), fringe * dry_fringe * smoothstep(0.2, 0.8, patchy));
	// The bare earth itself (worked out only where there is some).
	if (bare > 0.001) {
		vec3 earth = mix(path_dark, path_light, smoothstep(0.25, 0.75, fine * 0.7 + patches * 0.3));
		float kind = value_noise(spot / earth_kinds + 47.0);
		float soil = value_noise(spot / (earth_kinds * 1.8) + 83.0);
		earth = mix(earth, earth * clay / path_light, smoothstep(0.6, 0.85, soil) * 0.35);
		earth = mix(earth, sandy, (1.0 - smoothstep(0.15, 0.4, soil)) * 0.45);
		earth *= 1.0 + (value_noise(spot / 0.16 + 71.0) - 0.5) * 0.14 * near;
		earth *= 1.0 - damp_edge * (1.0 - smoothstep(0.0, 0.35, -detail.x));
		// A cut bank's face over the water (and any earth that low by it): damp,
		// darker soil (multiplied, the sandy earth turned a strong orange in
		// the warm light).
		earth = mix(earth, bank_earth * (0.92 + 0.16 * fine), 0.8 * (1.0 - smoothstep(0.8, 1.7, detail.z))
			* smoothstep(-0.05, 0.05, detail.z));
		if (eye_distance < stones_until) {
			vec3 stone;
			float shade;
			float cover = earth_stones(spot, stone_chance * mix(stoniness.x, stoniness.y, smoothstep(0.3, 0.8, kind)), stone, shade);
			float shown = 1.0 - smoothstep(stones_until * 0.6, stones_until, eye_distance);
			earth *= 1.0 - 0.22 * shade * shown;
			earth = mix(earth, stone, cover * shown);
		}
		float speck = smoothstep(0.66, 0.8, value_noise(spot / 0.28 + 15.0)) * (1.0 - smoothstep(0.0, 0.45, -detail.x));
		earth = mix(earth, grass_mid * 0.85, speck * green_specks * near);
		earth = mix(earth, colour, far_earth * smoothstep(70.0, 260.0, eye_distance));
		colour = mix(colour, earth, bare);
	}
	vec3 petals = growth.b < 0.33 ? white : (growth.b < 0.66 ? pink : lilac);
	// Soft dabs rather than sharp flecks (those glittered like noise).
	float speckle = smoothstep(0.5, 0.88, value_noise(spot * 1.1 + 5.0));
	float bloom = growth.g * smoothstep(bloom_from.x, bloom_from.y, eye_distance)
		* mix(speckle, 0.42, smoothstep(bloom_flat.x, bloom_flat.y, eye_distance));
	colour = mix(colour, petals, bloom * bloom_strength);
	float steep = smoothstep(0.17, 0.3, 1.0 - world_normal.y);
	colour = mix(colour, rock, steep);
	// The meadow, its grass and its earth: lit as the blades are, the grass's
	// swells tilting the light.
	float lowland = (1.0 - steep) * (1.0 - smoothstep(140.0, 280.0, world_position.y));
	earthy = max(bare, gaps) * lowland;
	grassy = smoothstep(0.05, 0.3, growth.r) * (1.0 - bare) * (1.0 - gaps) * (1.0 - shingle) * lowland;
	// (Less of it far off, where the swells mottled whole hillsides.)
	vec3 tilted = normalize(world_normal + vec3(-swell.y, 0.0, -swell.z) * swell_light
		* smoothstep(0.05, 0.3, growth.r) * (1.0 - bare) * (1.0 - shingle) * lowland
		* (1.0 - 0.75 * smoothstep(80.0, 260.0, eye_distance)));
	NORMAL = normalize((VIEW_MATRIX * vec4(tilted, 0.0)).xyz);
	// The ring of mountains: blue-violet slopes, snow on the highest peaks only
	// (from 540 m, most of the rim round the valley was white, and with the
	// haze the mountains were a white wall; reference 07 has one snowy peak).
	colour = mix(colour, far_rock, smoothstep(140.0, 280.0, world_position.y) * 0.85);
	colour = mix(colour, snow, smoothstep(680.0, 760.0, world_position.y) * (1.0 - steep * 0.5));
	ALBEDO = colour;
	ROUGHNESS = 0.92;
	SPECULAR = 0.25;
}

void light() {
	float facing = dot(NORMAL, LIGHT);
	float plain = clamp(facing, 0.0, 1.0);
	float earth_light = mix(shade_floor, 1.0, clamp((facing + light_wrap) / (1.0 + light_wrap) * 1.3 - 0.05, 0.0, 1.0));
	DIFFUSE_LIGHT += LIGHT_COLOR / PI * ATTENUATION * mix(mix(plain, earth_light, earthy), meadow_light(facing), grassy);
}
// The meadow's colours and light (2026-11-19, from the user's painted
// meadow), shared by the grass (valley_grass.gdshader), the ground it grows on
// (valley_ground.gdshader) and the flowers in it (valley_flower.gdshader), so
// that where the blades give out the ground goes on in the same greens, the
// same swells and the same light, and the flowers sit in the meadow rather
// than shine off it (a first pass lit the ground plainly and painted it one
// flat green: where the blades ended there was a line, and the flowers looked
// pasted on).
//
// The greens: a mid-deep green down in the grass, a mid green, a sunlit
// yellow-green on top, a light lime where the light catches, cooler sage
// stretches and drier olive-gold ones. Soft and light (the user, 2026-11-19,
// with a second, brighter reference: the first set, after the painted
// meadow's deep #255935 to lime #8cb52a, was "ç¨å¾®æç¹åºç¼", too saturated
// and too contrasty: its darks were near black-green under the tops' acid
// lime).
// Below them all, down at the roots, a cooler deep green (2026-11-21, the
// user: "å±æ¬¡ä¸å¤ä¸°å¯", after a stylised-grass talk: dark roots, a body
// between, bright tips; the blades had started at grass_deep, and the meadow
// was light green all the way down; lighter the same day, the user: "è¿å¤ç
// ç»¿å¤ªæ·±äº", from 0.208 0.42 0.255, then "åæµä¸ç¹", from 0.27 0.5 0.275).
uniform vec3 grass_root : source_color = vec3(0.335, 0.515, 0.305);
uniform vec3 grass_deep : source_color = vec3(0.343, 0.526, 0.285);
uniform vec3 grass_mid : source_color = vec3(0.453, 0.625, 0.303);
uniform vec3 grass_top : source_color = vec3(0.574, 0.706, 0.336);
uniform vec3 grass_lime : source_color = vec3(0.664, 0.764, 0.412);
uniform vec3 grass_sage : source_color = vec3(0.542, 0.660, 0.455);
uniform vec3 grass_gold : source_color = vec3(0.722, 0.701, 0.450);
// How big the patches of lime on the tops are (m: broad and fine), and the
// stretches of sage and of olive-gold.
uniform vec2 lime_patches = vec2(11.0, 3.4);
uniform float sage_patches = 26.0;
uniform float gold_patches = 38.0;
// How much of the deep green the ground down among the blades has over the
// roots' (grass_floor_at(); 0.5 and 0.65 left the near grass too deep).
uniform float floor_light = 0.8;
// How much lighter or darker the grass past the blades is than its greens (lit
// as the blades are, it came out a seventh lighter than they were where they
// ended): grass_far_colour(), which the ground paints past the blades and the
// blades fade to at the end of their reach.
uniform float far_shade = 0.77;
// Broad zones of the meadow a little deeper or lighter all through (m across,
// how much darker and lighter), as the painting's are.
uniform float zone_size = 17.0;
// (0.9 and 0.93 at the deepest were too deep, 2026-11-21.)
uniform vec2 zone_light = vec2(0.96, 1.06);
// Fields of the landscape some hundred metres across, cooler and deeper or
// warmer and lighter (m across, how far they go): without them the far
// meadows were one lime.
uniform float field_size = 150.0;
uniform float fields = 0.31;
// The meadow's light: how far it wraps round, the step from shade to light
// and the share of light left in the shade.
uniform float light_wrap = 0.5;
uniform vec2 tone_step = vec2(0.26, 0.68);
uniform float shade_floor = 0.55;
// How much the meadow's swells tilt its light (2.2 made long dark stripes of
// their far sides, 1.5 still a strong ripple).
uniform float swell_light = 0.84;
// (Where the bare earth begins and how ragged its edge is: the fine ground
// map's, valley_detail.gdshaderinc, since 2026-11-21.)
// How much drier and lighter the short grass is (the bake's short stretches:
// another kind of ground, grazed or thin-soiled).
// (0.22 turned whole stretches olive.)
uniform float short_tint = 0.1;

float grass_hash(vec2 point) {
	vec3 value = fract(vec3(point.xyx) * 0.1031);
	value += dot(value, value.yzx + 33.33);
	return fract((value.x + value.y) * value.z);
}

// Smooth value noise 0..1 and how it changes along x and z (per unit of
// `point`).
vec3 grass_noise_d(vec2 point) {
	vec2 cell_index = floor(point);
	vec2 inside = point - cell_index;
	vec2 blend = inside * inside * (3.0 - 2.0 * inside);
	vec2 blend_d = 6.0 * inside * (1.0 - inside);
	float a = grass_hash(cell_index);
	float b = grass_hash(cell_index + vec2(1.0, 0.0));
	float c = grass_hash(cell_index + vec2(0.0, 1.0));
	float d = grass_hash(cell_index + vec2(1.0, 1.0));
	float k1 = b - a;
	float k2 = c - a;
	float k4 = a - b - c + d;
	return vec3(a + k1 * blend.x + k2 * blend.y + k4 * blend.x * blend.y,
		blend_d * vec2(k1 + k4 * blend.y, k2 + k4 * blend.x));
}

float grass_noise(vec2 point) {
	return grass_noise_d(point).x;
}

// The meadow's soft two-tone light for a surface `facing` the light (its
// normal dotted with the light's way): wrapped round, stepped softly from
// shade to light, some light left in the shade.
float meadow_light(float facing) {
	float wrapped = clamp((facing + light_wrap) / (1.0 + light_wrap), 0.0, 1.0);
	return mix(shade_floor, 1.0, smoothstep(tone_step.x, tone_step.y, wrapped));
}

// The green of the grass's tops at `spot`: lime where the patches are
// sunniest, sage in some cooler stretches, olive-gold in drier ones.
vec3 grass_top_at(vec2 spot) {
	float broad = grass_noise(spot / lime_patches.x);
	float fine = grass_noise(spot / lime_patches.y + 7.3);
	float lime = smoothstep(0.42, 0.82, broad * 0.62 + fine * 0.38);
	float sage = smoothstep(0.58, 0.86, grass_noise(spot / sage_patches + 3.1));
	float gold = smoothstep(0.6, 0.88, grass_noise(spot / gold_patches + 21.7));
	vec3 colour = mix(mix(grass_top, grass_lime, lime * 0.75), grass_sage, sage * 0.5);
	colour = mix(colour, grass_gold, gold * 0.45);
	float field = grass_noise(spot / field_size + 61.0) * 0.7 + grass_noise(spot / (field_size * 0.42) + 13.0) * 0.3;
	colour = mix(colour, grass_sage, (1.0 - smoothstep(0.1, 0.45, field)) * fields);
	return mix(colour, grass_gold, smoothstep(0.6, 0.9, field) * fields * 0.7);
}

// Where in the meadow's broad zones `spot` is: 0 the deepest .. 1 the
// lightest (the grass grows taller in the deep ones, valley_grass.gdshader).
float grass_zone_share(vec2 spot) {
	float zone = grass_noise(spot / zone_size + 5.7) * 0.7 + grass_noise(spot / (zone_size * 0.37) + 1.3) * 0.3;
	return smoothstep(0.25, 0.75, zone);
}

// How light the meadow is all through at `spot` (a factor): broad zones.
float grass_zone(vec2 spot) {
	float field = grass_noise(spot / field_size + 61.0);
	return mix(zone_light.x, zone_light.y, grass_zone_share(spot)) * mix(1.0 - 0.25 * fields, 1.0 + 0.1 * fields, field);
}

// The ground down among the blades at `spot`, as the ground draws it under
// them and the blades' roots take it (valley_ground.gdshader,
// valley_grass.gdshader): between the roots' green and the deep green.
vec3 grass_floor_at(vec2 spot) {
	return mix(grass_root, grass_deep, floor_light) * grass_zone(spot);
}

// How tall the meadow stands at `spot` (0..1: rolling swells some metres
// across, and smaller tufts on them, as much of those as `tufts` 0..1 says)
// and how that changes per metre along x and z: the grass is drawn this tall,
// and lit as if its tops were a surface rising and falling with it; the
// ground goes on painting the same past the blades, the tufts fading out with
// distance (they would only shimmer there). The tufts are sharpened, with
// lower grass between them, as the painting's (soft noise alone made an even
// lawn).
vec3 grass_swell_detail(vec2 spot, float tufts) {
	vec3 broad = grass_noise_d(spot / 6.5);
	vec3 clumps = grass_noise_d(spot / 1.7 + 11.0);
	float tuft = smoothstep(0.28, 0.78, clumps.x);
	float tuft_d = 6.0 * (clumps.x - 0.28) * (0.78 - clumps.x) / (0.5 * 0.5 * 0.5) * step(0.28, clumps.x) * step(clumps.x, 0.78);
	float tuft_share = 0.55 * tufts;
	float broad_share = 1.0 - tuft_share;
	return vec3(broad.x * broad_share + tuft * tuft_share,
		broad.yz * (broad_share / 6.5) + clumps.yz * tuft_d * (tuft_share / 1.7));
}

vec3 grass_swell(vec2 spot) {
	return grass_swell_detail(spot, 1.0);
}

// How short the grass is at `spot` (0 tall .. 1 the bake's short grass), from
// the ground mask's R there.
float grass_short(float grass) {
	return 1.0 - smoothstep(0.5, 0.88, grass);
}

// What the grass looks like from afar at `spot`, `swell` tall (0..1): the
// tops' green where it stands tall, the mid green where it is low (there the
// blades' tips only reach so far up their green), as the blades show it.
vec3 grass_far_at(vec2 spot, float swell) {
	return mix(grass_mid, grass_top_at(spot), mix(0.18, 0.8, smoothstep(0.12, 0.92, swell)));
}

// The meadow as the ground paints it past the blades at `spot`, `swell` tall,
// where the ground mask's grass is `grass` (its R): grass_far_at(), shaded
// and zoned as the blades are, the short grass drier and lighter. The blades
// take it on as they duck away at the end of their reach (2026-11-21: they
// kept their own greens and grain to the end, and a flier saw a ring round
// her where they stopped).
vec3 grass_far_colour(vec2 spot, float swell, float grass) {
	vec3 colour = grass_far_at(spot, swell) * far_shade * grass_zone(spot);
	return mix(colour, grass_gold * far_shade, grass_short(grass) * smoothstep(0.2, 0.42, grass) * short_tint);
}