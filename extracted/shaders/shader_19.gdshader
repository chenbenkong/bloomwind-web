shader_type spatial;
// The meadow's ground (WORLD-01). Under the white-flowered shrubs, which fill
// the default view (meadow_flower_cover()), it is the deep green of their
// shade, as dark as the inside of a shrub, so where a gap between them opens
// it reads as more leaves rather than ground (user, 2026-10-25: no ground
// showing through the field). Outside the view it paints a meadow's grass,
// the blades' greens as the low view sees them over each other, in broad
// patches (meadow_patches()), streaked finely and more finely still until
// the streaks are smaller than a pixel. (Until 2026-11-01 low grass with
// small pink flowers grew there, MeadowGrass, and this painted only the
// shade at its feet close by and the grass from afar; the user had the grass
// taken out, meadow pass D.) It paints no white flowers: those grow only
// where FlowerField draws them, as thick far off as close by.
// The far hills (MeadowTerrain.HILLS) are a patchwork of meadows, paler
// fields and dark copses, sunnier towards their tops: in the haze they were
// one smooth grey shape (meadow look pass C, 2026-11-01).
// Either side of the house's path, where the shrubs gave way, it is grass
// again, a verge, and green in the stones' joints (MeadowPath; MeadowHouse
// sets path_points).
//
// The weather (step 3): a gust's waves lighten the painted grass as they
// pass; rain darkens the ground; the low mist after rain lies over it
// (meadow_weather.gdshaderinc).

#include "res://shaders/meadow_grass.gdshaderinc"
#include "res://shaders/meadow_weather.gdshaderinc"

global uniform float island_wet;
// Under the shrubs, its darker and lighter patches.
uniform vec3 field_dark : source_color = vec3(0.2, 0.3, 0.16);
uniform vec3 field_light : source_color = vec3(0.26, 0.37, 0.2);
// The grass, in its darker and lighter patches (muted, as the blades were).
uniform vec3 grass_dark : source_color = vec3(0.36, 0.47, 0.25);
uniform vec3 grass_light : source_color = vec3(0.52, 0.61, 0.34);
// The far hills' meadows, paler fields and copses.
uniform vec3 hill_meadow : source_color = vec3(0.4, 0.52, 0.27);
uniform vec3 hill_field : source_color = vec3(0.62, 0.64, 0.38);
uniform vec3 hill_copse : source_color = vec3(0.16, 0.27, 0.17);
// The house's path: its middle line (MeadowPath.verge(): x, z, and how far
// either side the shrubs gave way there), how many points of it there are (0:
// no house), and the box round its verge (lowest x, z, highest x, z).
uniform vec3 path_points[64];
uniform int path_count = 0;
uniform vec4 path_bounds = vec4(0.0);

varying vec3 world;

// 0..1 how far `point` is on the grass either side of the house's path:
// all of it on the ground the shrubs gave up, none under them.
float path_verge(vec2 point) {
	if (path_count < 2 || any(lessThan(point, path_bounds.xy)) || any(greaterThan(point, path_bounds.zw))) {
		return 0.0;
	}
	float nearest = 1e6;
	float reach = 0.0;
	for (int index = 0; index < path_count - 1; index++) {
		vec2 start = path_points[index].xy;
		vec2 way = path_points[index + 1].xy - start;
		float share = clamp(dot(point - start, way) / max(dot(way, way), 1e-6), 0.0, 1.0);
		float apart = length(point - start - way * share);
		if (apart < nearest) {
			nearest = apart;
			reach = mix(path_points[index].z, path_points[index + 1].z, share);
		}
	}
	return 1.0 - smoothstep(reach - 0.35, reach + 0.2, nearest);
}

void vertex() {
	world = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	vec2 point = world.xz;
	float patches = meadow_patches(point);
	vec3 color = mix(grass_dark, grass_light, patches);
	// Tuft-sized streaks, and blade-sized ones over them close by, each fading
	// to its average once below a pixel.
	vec2 tufts = point * vec2(3.1, 2.3);
	color *= 1.0 + (meadow_noise(tufts) - 0.5) * 0.3 * (1.0 - smoothstep(0.4, 1.2, length(fwidth(tufts))));
	vec2 blades = point * vec2(11.0, 7.5);
	color *= 1.0 + (meadow_noise(blades + 17.3) - 0.5) * 0.22 * (1.0 - smoothstep(0.4, 1.2, length(fwidth(blades))));
	color *= 1.0 + meadow_gust(point) * 0.14;
	// How far the ground stands over the slope here: on a far hill.
	float over = world.y - meadow_height(point);
	vec3 land = mix(hill_meadow, hill_field, smoothstep(0.42, 0.62, meadow_noise(point * 0.021 + vec2(3.1, 7.7))));
	land = mix(land, hill_copse, smoothstep(0.6, 0.68, meadow_noise(point * 0.043 + vec2(9.2, 1.3))));
	color = mix(color, land * mix(0.92, 1.08, smoothstep(3.0, 26.0, over)), smoothstep(0.4, 4.0, over));
	vec3 field = mix(field_dark, field_light, patches);
	color = mix(color, field, meadow_flower_cover(point) * (1.0 - path_verge(point))) * mix(1.0, 0.82, island_wet);
	float mist = meadow_mist_at(world, CAMERA_POSITION_WORLD);
	ALBEDO = color * (1.0 - mist);
	EMISSION = meadow_mist_color.rgb * mist;
	ROUGHNESS = mix(0.95, 0.82, island_wet);
	SPECULAR = 0.2;
}