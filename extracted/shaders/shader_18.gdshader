shader_type spatial;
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