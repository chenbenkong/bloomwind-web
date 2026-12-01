shader_type sky;
// The meadow's sky (WORLD-01 step 2): a clean blue by day that pales into a
// soft haze at the horizon, a peach and rose evening, and a violet-blue night
// full of stars with a warm crescent moon low ahead of the default view. The
// big clouds are models in front of it (meadow_clouds.gd); this sky only
// draws a few loose ones and the grey deck when the weather is cloudy.
// Colours stay within the wallpaper's ceiling: softer than the reference.
// Since 2026-11-03 (user: more charm) a deeper blue overhead and a warmer,
// creamier horizon, warmest towards the sun, with a wide faint glow round it.
// The weather (step 3): in cloud and rain the band over the horizon takes the
// haze's colour; after about one
// rain in three a faint rainbow stands low ahead.

uniform float sunset_blend = 0.0;
uniform float night_blend = 0.0;
uniform float cloud_cover = 0.12;
uniform float weather_clock = 0.0;
// Unit vectors towards the sun and the moon, and how much of each shows.
uniform vec3 sun_direction = vec3(0.4, 0.4, 0.7);
uniform vec3 moon_direction = vec3(-0.4, 0.45, -0.8);
uniform float sun_shown = 1.0;
uniform float moon_shown = 0.0;
// The depth fog's colour and how far the band over the horizon takes it
// (MeadowAtmosphere: none on a clear day, when the two are the same already).
uniform vec4 haze_color : source_color = vec4(0.82, 0.88, 0.94, 1.0);
uniform float haze_amount = 0.0;
// The rainbow (MeadowWeather.rainbow): how strongly it shows, and the point
// below the horizon ahead of the view that it stands round.
uniform float rainbow = 0.0;
uniform vec3 rainbow_centre = vec3(-0.4, -0.5, -0.75);

float hash(vec2 point) {
	vec3 value = fract(vec3(point.xyx) * 0.1031);
	value += dot(value, value.yzx + 33.33);
	return fract((value.x + value.y) * value.z);
}

float noise(vec2 point) {
	vec2 cell = floor(point);
	vec2 blend = fract(point);
	blend = blend * blend * (3.0 - 2.0 * blend);
	return mix(mix(hash(cell), hash(cell + vec2(1.0, 0.0)), blend.x),
		mix(hash(cell + vec2(0.0, 1.0)), hash(cell + vec2(1.0)), blend.x), blend.y);
}

float fbm(vec2 point, int octaves) {
	float sum = 0.0;
	float amplitude = 0.5;
	for (int octave = 0; octave < octaves; octave++) {
		sum += noise(point) * amplitude;
		point = point * 2.03 + vec2(1.7, 9.2);
		amplitude *= 0.5;
	}
	return sum;
}

// A soft rainbow colour: 0 the violet inside, 1 the red outside.
vec3 bow_colour(float band) {
	float hue = (1.0 - clamp(band, 0.0, 1.0)) * 0.78;
	vec3 pure = clamp(abs(fract(vec3(hue) + vec3(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
	return mix(vec3(1.0), pure, 0.75);
}

// Twilight is its own palette, not a mix of the sunset and night ones (which
// goes grey): it peaks halfway between them, at dusk and before dawn.
float twilight() {
	return clamp(4.0 * sunset_blend * night_blend, 0.0, 1.0);
}

vec3 palette(vec3 day, vec3 sunset, vec3 dusk, vec3 night) {
	vec3 color = mix(mix(day, sunset, sunset_blend), night, night_blend);
	return mix(color, dusk, twilight());
}

vec3 sky_gradient(float above, float sunward) {
	vec3 zenith = palette(vec3(0.12, 0.30, 0.64), vec3(0.22, 0.24, 0.46), vec3(0.09, 0.10, 0.27), vec3(0.020, 0.030, 0.105));
	vec3 middle = palette(vec3(0.30, 0.50, 0.78), mix(vec3(0.54, 0.42, 0.58), vec3(0.74, 0.48, 0.47), sunward),
		mix(vec3(0.22, 0.19, 0.40), vec3(0.42, 0.28, 0.42), sunward), vec3(0.042, 0.048, 0.150));
	// Paler and hazier at the horizon than over the island's sea; at night a
	// violet glow lingers low down, warmer towards where the sun went.
	vec3 horizon = palette(mix(vec3(0.70, 0.77, 0.86), vec3(0.86, 0.84, 0.80), sunward),
		mix(vec3(0.66, 0.52, 0.60), vec3(0.88, 0.56, 0.38), sunward * sunward),
		mix(vec3(0.36, 0.28, 0.46), vec3(0.74, 0.44, 0.38), sunward * sunward),
		mix(vec3(0.090, 0.075, 0.185), vec3(0.120, 0.085, 0.200), sunward));
	float low = mix(0.12, 0.07, max(sunset_blend, twilight()));
	vec3 color = mix(horizon, middle, smoothstep(0.0, low, above));
	// The meadow's view is level, its top edge only some 16 degrees up: the
	// blue deepens sooner than over the island so the frame still has it.
	return mix(color, zenith, smoothstep(low * 0.5, low * 3.0, above));
}

void sky() {
	vec3 eye = normalize(EYEDIR);
	float height = eye.y;
	float above = max(height, 0.0);
	vec3 sun = normalize(sun_direction);
	vec3 moon = normalize(moon_direction);
	vec2 flat_eye = normalize(eye.xz + vec2(0.00001));
	// 0..1: how far round towards the sun this bearing looks.
	float sunward = dot(flat_eye, normalize(sun.xz + vec2(0.00001))) * 0.5 + 0.5;
	sunward *= sunward;
	vec3 horizon = sky_gradient(0.0, sunward);
	vec3 color = sky_gradient(above, sunward);
	// Below the horizon (past the far edge of the plain) the haze carries on.
	color = height < 0.0 ? horizon : color;

	// The sun: a disc, a close glow and a wide one that warms the evening sky.
	float sun_alignment = max(dot(eye, sun), 0.0);
	vec3 sunlight = mix(vec3(1.0, 0.92, 0.76), vec3(1.0, 0.58, 0.30), sunset_blend);
	float sun_disc = smoothstep(0.99985, 0.99993, sun_alignment) * smoothstep(-0.01, 0.01, height);
	// Its glows kept small: when the evening sun stood right ahead of the
	// view, a wide glow washed the whole golden-hour sky out to white.
	float sun_glow = pow(sun_alignment, 900.0) * 1.2 + pow(sun_alignment, 90.0) * 0.12 + pow(sun_alignment, 8.0) * 0.03 * (1.0 + sunset_blend);
	color += sunlight * (sun_disc * 8.0 + sun_glow) * sun_shown;
	// By day a wide, faint warm glow round the sun.
	color += sunlight * pow(sun_alignment, 5.0) * 0.05 * (1.0 - sunset_blend) * sun_shown;

	// A cloudier sky brings loose clouds overhead; a clear one stays clean, the
	// big clouds being models. Overcast closes into one grey deck.
	float cover = clamp(cloud_cover, 0.0, 1.0);
	vec2 drift = vec2(weather_clock * 0.0035, weather_clock * 0.0018);
	vec2 sky_uv = eye.xz / (above + 0.09);
	float loose_noise = fbm(sky_uv * 1.3 + drift, 4);
	float loose_edge = mix(0.78, 0.40, smoothstep(0.25, 0.85, cover));
	float loose = smoothstep(loose_edge, loose_edge + 0.10, loose_noise) * smoothstep(0.03, 0.2, above) * smoothstep(0.2, 0.45, cover);
	vec3 cloud_top = palette(vec3(1.02, 1.0, 0.98), vec3(1.0, 0.74, 0.60), vec3(0.38, 0.30, 0.46), vec3(0.10, 0.11, 0.24));
	vec3 cloud_foot = palette(vec3(0.62, 0.68, 0.80), vec3(0.45, 0.36, 0.50), vec3(0.16, 0.14, 0.28), vec3(0.040, 0.045, 0.110));
	float grey = smoothstep(0.35, 0.9, cover);
	float dark = max(night_blend, twilight() * 0.6);
	cloud_top = mix(cloud_top, vec3(0.62, 0.66, 0.70) * mix(1.0, 0.12, dark), grey * 0.75);
	cloud_foot = mix(cloud_foot, vec3(0.36, 0.40, 0.45) * mix(1.0, 0.12, dark), grey * 0.75);
	float thick = smoothstep(loose_edge, loose_edge + 0.28, loose_noise);
	color = mix(color, mix(cloud_foot, cloud_top, thick), loose * 0.9);
	float deck = smoothstep(0.55, 0.95, cover) * smoothstep(-0.02, 0.06, height);
	vec3 deck_color = mix(vec3(0.58, 0.62, 0.66), vec3(0.05, 0.055, 0.11), night_blend) * (0.92 + loose_noise * 0.16)
		* mix(1.0, 0.72, smoothstep(0.8, 0.95, cover));
	color = mix(color, deck_color, deck * 0.85);
	float clouded = max(loose, deck);
	// In cloud and rain the haze closes in (MeadowAtmosphere): the band over
	// the horizon takes its colour, so the plain runs into the sky unbroken.
	float hazed = haze_amount * (1.0 - smoothstep(0.0, 0.10, above));
	color = mix(color, haze_color.rgb, hazed);

	if (!AT_CUBEMAP_PASS) {
		// The rainbow: violet inside at about 40 degrees round its centre, red
		// outside at 42, its feet fading into the haze; inside it the sky is a
		// shade lighter.
		if (rainbow > 0.001) {
			float from_centre = acos(clamp(dot(eye, normalize(rainbow_centre)), -1.0, 1.0));
			float band = (from_centre - 0.703) / 0.030;
			float bow = smoothstep(0.0, 0.3, band) * (1.0 - smoothstep(0.7, 1.0, band));
			float feet = smoothstep(0.0, 0.07, above);
			color += bow_colour(band) * bow * rainbow * 0.14 * feet;
			color *= 1.0 + rainbow * 0.04 * (1.0 - smoothstep(0.64, 0.70, from_centre)) * feet;
		}
	}

	// Night: many stars, small and large, with a slow twinkle.
	if (night_blend > 0.01 && !AT_CUBEMAP_PASS) {
		float stars = 0.0;
		for (int layer = 0; layer < 2; layer++) {
			vec2 star_uv = SKY_COORDS * (layer == 0 ? vec2(1500.0, 750.0) : vec2(700.0, 350.0));
			vec2 star_cell = floor(star_uv);
			float star_seed = hash(star_cell + float(layer) * 31.7);
			vec2 star_spot = star_cell + 0.25 + 0.5 * vec2(hash(star_cell + 1.7), hash(star_cell + 4.3));
			float star_shape = 1.0 - smoothstep(0.05, layer == 0 ? 0.30 : 0.36, length(star_uv - star_spot));
			float bright = (layer == 0 ? 0.30 : 0.55) + pow(hash(star_cell + 9.1), 4.0) * 1.4;
			float twinkle = 0.7 + 0.3 * sin(weather_clock * (1.3 + star_seed * 2.6) + star_seed * 40.0);
			stars += star_shape * step(layer == 0 ? 0.972 : 0.988, star_seed) * bright * twinkle;
		}
		vec3 night_sky = vec3(0.80, 0.84, 1.0) * stars;
		color += night_sky * night_blend * smoothstep(0.02, 0.14, above) * (1.0 - clouded);
	}

	// The moon: a warm crescent, lit on its lower right like the reference's,
	// with a soft glow round it.
	float moon_alignment = max(dot(eye, moon), 0.0);
	vec3 moon_side = normalize(cross(moon, vec3(0.0, 1.0, 0.0)) + vec3(0.0001));
	vec3 moon_up = cross(moon_side, moon);
	vec2 on_disc = vec2(dot(eye, moon_side), dot(eye, moon_up)) / 0.034;
	float in_front = step(0.0, dot(eye, moon));
	float disc = 1.0 - smoothstep(0.94, 1.0, length(on_disc));
	float bite = 1.0 - smoothstep(0.90, 0.98, length(on_disc - vec2(-0.42, 0.36)));
	// Only from dusk: in the golden hour a moon in the bright sky looked odd.
	float crescent = disc * (1.0 - bite) * in_front * smoothstep(-0.01, 0.01, height)
		* smoothstep(0.1, 0.6, max(night_blend, twilight()));
	vec3 moonlight = vec3(1.0, 0.86, 0.58);
	float moon_glow = pow(moon_alignment, 700.0) * 0.30 + pow(moon_alignment, 60.0) * 0.06;
	// Hidden behind the clouds, and under a storm's deck.
	color += (moonlight * crescent * 2.2 + vec3(0.70, 0.62, 0.80) * moon_glow) * (1.0 - clouded) * moon_shown;

	COLOR = color;
}
   shader_type spatial;
render_mode cull_disabled, diffuse_lambert_wrap;
// Petals in a gale (MeadowPetals). Each instance is one petal with its own
// spot in the patch in front of the camera. It waits there, unseen, until one
// of the gust's waves (meadow_weather.gdshaderinc) reaches its spot; then it
// lifts off the flowers and flies downwind, slower than the wave, swept up
// two to six metres over the slope (meadow_height()), weaving and tumbling,
// and is gone some five seconds later. From the low camera most of them are
// then above the horizon,
// against the blue: lower down, among the white flowers and the white clouds
// along the horizon and in the camera's near blur, they could not be seen.
// Several times a real petal's size, and half of them blush or lavender.
// Where each is follows from the gust's front alone, so the game and the
// wallpaper agree. The node sits at the origin with every instance unmoved:
// VERTEX is written in world space.

#include "res://shaders/meadow_weather.gdshaderinc"

uniform vec2 centre = vec2(0.0);
uniform vec2 patch_size = vec2(44.0, 26.0);
// 0..1 how many of them fly, and the gust's waves' speed (m/s).
uniform float gale = 0.0;
uniform float speed = 9.0;
// The heads' white, and their blush and lavender a little deeper.
uniform vec3 white : source_color = vec3(0.97, 0.95, 0.90);
uniform vec3 lavender : source_color = vec3(0.86, 0.82, 0.98);
uniform vec3 blush : source_color = vec3(1.0, 0.82, 0.86);

// Seconds a petal flies.
const float LIFE = 5.5;
// How far behind the front each of the gust's waves runs
// (MeadowWeather.WAVES): the petals take turns among them.
const float WAVE_GAP = 14.0;

varying vec3 tint;

float hash(float n) {
	return fract(sin(n * 12.9898 + 4.1) * 43758.5453);
}

// `v` turned round the unit `axis` by `angle`.
vec3 turn(vec3 v, vec3 axis, float angle) {
	float c = cos(angle);
	float s = sin(angle);
	return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
}

void vertex() {
	float id = float(INSTANCE_ID);
	vec2 way = vec2(island_gust_x, island_gust_z);
	vec2 across = vec2(-way.y, way.x);
	vec2 spot = centre + across * (hash(id * 1.3) - 0.5) * patch_size.x + way * (hash(id * 2.7) - 0.5) * patch_size.y;
	float age = (island_gust_front - mod(id, 3.0) * WAVE_GAP - dot(spot, way)) / max(speed, 0.1);
	float shown = step(hash(id * 3.1), gale) * step(0.0, age) * step(age, LIFE) * step(0.001, island_gust_power);
	float t = clamp(age, 0.0, LIFE);
	// Off from rest, up to its pace within half a second.
	float along = speed * 0.6 * (t - 0.35 * (1.0 - exp(-t / 0.35)));
	float lift = 0.45 + (1.6 + hash(id * 4.1) * 4.0) * (1.0 - exp(-t / 1.1)) + sin(t * (1.4 + hash(id * 5.3))) * 0.25;
	float weave = sin(t * (2.0 + hash(id * 6.1) * 2.0) + hash(id * 7.7) * 6.28) * 0.4;
	vec2 at = spot + way * along + across * weave;
	vec3 axis = normalize(vec3(hash(id * 8.3), hash(id * 9.1), hash(id * 9.9)) - 0.5 + 0.001);
	float angle = t * (6.0 + hash(id * 10.7) * 8.0) + hash(id * 11.3) * 6.28;
	vec3 centre_now = vec3(at.x, meadow_height(at) + lift, at.y);
	// In and out of sight softly, and never a blot right on the lens.
	float size = smoothstep(0.0, 0.25, t) * (1.0 - smoothstep(LIFE - 1.2, LIFE, t)) * shown
		* smoothstep(0.8, 2.5, distance(centre_now, CAMERA_POSITION_WORLD));
	VERTEX = centre_now + turn(vec3(VERTEX.x * 0.14, VERTEX.y * 0.09, 0.0) * size, axis, angle);
	NORMAL = turn(vec3(0.0, 0.0, 1.0), axis, angle);
	float pick = hash(id * 12.9);
	tint = pick < 0.2 ? lavender : (pick < 0.5 ? blush : white);
}

void fragment() {
	if (!FRONT_FACING) {
		NORMAL = -NORMAL;
	}
	ALPHA = 1.0 - smoothstep(0.8, 1.0, length((UV - 0.5) * 2.0));
	ALPHA_SCISSOR_THRESHOLD = 0.5;
	ALBEDO = tint;
	// Thin: the light through it when it turns against the sun.
	BACKLIGHT = tint * 0.6;
	ROUGHNESS = 0.55;
	SPECULAR = 0.35;
}
   shader_type spatial;
render_mode cull_disabled;
// The meadow's house and the stake that marks its place (WORLD-01 step 4;
// art/build_meadow_house.py, MeadowHouse). The model gives the colour; on
// glass the colour's alpha is the window's number + 1, / 16, and UV runs 0-1
// across and up the pane. By day a pane holds a little of the sky; after dark
// each window lights on its own (`lit`, by its number, from MeadowHouse's
// timetable): a warm room, brightest round a lamp, curtains drawn back at the
// sides, a pot plant on some sills. The lantern (number 10) is all glow.
//
// The weather: rain darkens the boards and wets the roof; the low mist after
// rain lies over the footing. The stake's pennant (`flutter`) streams and
// ripples with the wind; the stake brightens under the pointer (`highlight`).

#include "res://shaders/meadow_weather.gdshaderinc"

global uniform float island_wet;
global uniform float island_wind_x;
global uniform float island_wind_z;
// How brightly each window is lit, 0-1, by its number (10 is the lantern).
uniform float lit[11];
// The rooms' lamplight, and how bright a lit window shines.
uniform vec3 lamp : source_color = vec3(1.0, 0.76, 0.45);
uniform float glow = 2.6;
// The pennant: 1 on its mesh, 0 on everything else.
uniform float flutter = 0.0;
uniform float highlight = 0.0;

// The window's number + 1 (0 off glass): flat, as interpolated it came out
// a hair under a whole number and the first window read lit[-1].
varying flat float pane;

void vertex() {
	pane = COLOR.a < 0.95 ? floor(COLOR.a * 16.0 + 0.5) : 0.0;
	if (flutter > 0.0) {
		// UV.x: 0 at the stake, 1 at the tip. Limp and drooping in still air,
		// out straight and rippling faster in a wind.
		float wind = clamp(length(vec2(island_wind_x, island_wind_z)), 0.0, 1.0);
		float along = UV.x;
		float ripple = sin(TIME * (4.0 + wind * 7.0) - along * 6.5);
		VERTEX.z += ripple * along * (0.035 + wind * 0.07);
		VERTEX.y -= along * along * mix(0.12, 0.01, wind);
	}
}

// 0-1 how much of a lit pane at `uv` the room shows (not curtain), and the
// curtain's folds.
float curtains(vec2 uv, out float folds) {
	// Tied back a third of the way up, fuller above and below the ties.
	float from_tie = (uv.y - 0.36) / 0.13;
	float width = 0.2 - 0.08 * exp(-from_tie * from_tie);
	float from_side = min(uv.x, 1.0 - uv.x);
	float side = smoothstep(width + 0.015, width - 0.015, from_side);
	// A valance across the top.
	float valance = smoothstep(0.87, 0.9, uv.y + sin(uv.x * 31.4) * 0.012);
	folds = 0.82 + 0.18 * sin(uv.x * 70.0);
	return 1.0 - max(side, valance);
}

// 0-1 a pot plant's silhouette on the sill, on some windows.
float plant(vec2 uv, float number) {
	if (mod(number, 3.0) != 1.0) {
		return 0.0;
	}
	float pot = step(abs(uv.x - 0.5), 0.06 - uv.y * 0.12) * step(uv.y, 0.13);
	vec2 leaves = (uv - vec2(0.5, 0.22)) / vec2(0.11, 0.1);
	float bush = smoothstep(1.05, 0.95, length(leaves) + sin(atan(leaves.y, leaves.x) * 5.0) * 0.08);
	return max(pot, bush);
}

void fragment() {
	if (!FRONT_FACING) {
		NORMAL = -NORMAL;
	}
	vec3 color = COLOR.rgb;
	vec3 glow_out = vec3(0.0);
	if (pane > 0.5) {
		int number = clamp(int(round(pane)) - 1, 0, 10);
		float on = lit[number];
		// By day the pane holds a little of the sky, lighter towards its top.
		vec3 day = mix(color, color * 1.45 + vec3(0.02, 0.03, 0.05), smoothstep(0.1, 1.0, UV.y));
		vec3 room = lamp;
		if (number < 10) {
			float folds;
			float open = curtains(UV, folds);
			float from_lamp = length((UV - vec2(0.5, 0.48)) * vec2(1.4, 1.0)) / 0.45;
			float near_lamp = exp(-from_lamp * from_lamp);
			room = mix(lamp * vec3(0.95, 0.72, 0.55) * 0.55 * folds, lamp * (0.55 + 0.45 * near_lamp), open);
			room *= 1.0 - 0.85 * plant(UV, float(number)) * open;
		} else {
			room *= 1.3;
		}
		color = day * (1.0 - 0.9 * on);
		glow_out = room * glow * on;
		ROUGHNESS = 0.25;
		SPECULAR = 0.45;
	} else {
		color *= mix(1.0, 0.8, island_wet);
		ROUGHNESS = mix(0.86, 0.6, island_wet);
		SPECULAR = mix(0.25, 0.35, island_wet);
	}
	float mist = meadow_mist_at((INV_VIEW_MATRIX * vec4(VERTEX, 1.0)).xyz, CAMERA_POSITION_WORLD);
	ALBEDO = color * (1.0 - mist);
	EMISSION = glow_out + meadow_mist_color.rgb * mist + color * highlight * 0.4;
}