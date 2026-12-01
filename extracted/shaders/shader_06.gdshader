shader_type spatial;
render_mode unshaded, blend_mix, depth_draw_never, cull_disabled, shadows_disabled, world_vertex_coords;
// The smoke from the meadow house's chimney (WORLD-01 step 4; MeadowSmoke): a
// slender ribbon, as smoke is drawn in a picture book (user, 2026-11-03: the
// old wisp of soft round blots was plain; picked the ribbon). It rises from
// the pot swinging from side to side across the view, its S-bends travelling
// up it at a steady pace (`climb`), wider the higher they get. (Each bit
// keeping the swing it left the pot with, the bends crowded together where the
// smoke slows, tighter than its width, and it folded over itself.) Past
// `curl_from` of the way up it slows and
// curls over into a small swirl that slowly winds and unwinds, where it thins
// and breaks up and is gone. Straight up and curled in still air; in a wind it
// leans over downwind, its bends and its curl blown flat, and tears away
// sooner. All from the environment clock, so the game and the wallpaper draw
// the same smoke.
//
// It takes the clouds' light (MeadowAtmosphere.cloud_light()): its side towards
// the key light (sun or moon) in their tops' colour, the other in their feet's,
// a lining on its edge against the light; warmed at the pot by the fire under
// it (more so after dark), cooler as it rises. So white with blue-grey shade by
// day, peach and rose in the evening, faint blue-violet at night.

#include "res://shaders/meadow_grass.gdshaderinc"

// Where the smoke leaves the pot.
uniform vec3 origin = vec3(0.0);
// The way it drifts (x, z) times the wind's strength, 0-1 (MeadowSmoke.drift_way()).
uniform vec2 drift = vec2(0.0);
// Across the default view (x, z), the way its bends swing.
uniform vec2 across = vec2(1.0, 0.0);
// 0-1 how much smoke there is (evenings and nights).
uniform float amount = 0.0;
// The stretch of it there is (shares of the way up; MeadowSmoke.set_span()):
// from where it has stopped at the pot, as the last of it rises away, to
// where it has got to, coming up out of the pot.
uniform vec2 span = vec2(0.0, 1.1);
// Its swings (MeadowSmoke.SWAYS: two across, one in depth) and their phases
// now; the curl's winding and swelling now (MeadowSmoke.BREATHS); how fast
// (MeadowSmoke.FLOWS) the noises of its width, edges and wear change as it
// leaves the pot, where they are now, and after how many cells they repeat.
uniform vec3 sway_rates = vec3(2.2, 1.25, 1.3);
uniform vec3 sway_phases = vec3(0.0);
uniform vec2 breath_phases = vec2(0.0);
uniform vec3 flow_rates = vec3(0.9, 3.1, 1.6);
uniform vec3 flow_offsets = vec3(0.0);
uniform float loop = 256.0;
// How fast its bends climb (m/s).
uniform float climb = 0.62;
uniform vec3 light_direction = vec3(0.4, 0.5, 0.7);
uniform vec4 top_color : source_color = vec4(1.0);
uniform vec4 foot_color : source_color = vec4(0.65, 0.72, 0.84, 1.0);
uniform vec4 lit_color : source_color = vec4(1.0);
uniform vec4 rim_color : source_color = vec4(1.0);
// 0-1 how far into the night it is.
uniform float night = 0.0;
// The fire's warmth on the smoke at the pot.
uniform vec3 warm : source_color = vec3(1.0, 0.8, 0.64);
// Seconds from the pot to the ribbon's end, and how high it rises in still
// air (m).
uniform float life = 9.0;
uniform float height = 3.4;
// How wide it is at the pot and at its widest (m); it narrows through the
// curl, always well inside the curl's radius (wider, it folded over itself
// into a dark starburst).
uniform vec2 width = vec2(0.14, 0.42);
// The share of the way up where the curl begins, its radius (m) and how many
// turns it winds.
uniform float curl_from = 0.62;
uniform float curl_radius = 0.5;
uniform float curl_turns = 1.0;

varying float along;
varying float side;
// How long ago (s) the smoke here left the pot.
varying float ago;
varying vec3 out_way;
varying vec3 to_eye;

// 0-1 a noise along `x` (repeating every `loop` cells), one of a few `row`s.
float looped_noise(float x, float row) {
	float cell = floor(x);
	float blend = fract(x);
	blend = blend * blend * (3.0 - 2.0 * blend);
	return mix(meadow_hash(vec2(mod(cell, loop), row)), meadow_hash(vec2(mod(cell + 1.0, loop), row)), blend);
}

// The same over `point.y` too, between rows.
float looped_noise_2d(vec2 point) {
	float row = floor(point.y);
	float blend = fract(point.y);
	blend = blend * blend * (3.0 - 2.0 * blend);
	return mix(looped_noise(point.x, row), looped_noise(point.x, row + 1.0), blend);
}

// The ribbon's middle `u` of the way along it (0 at the pot, 1 at its end)
// before it curls: risen, carried downwind, swung across by bends climbing it,
// a little to and fro in depth too.
vec3 straight(float u, float strength, vec2 way) {
	float rise = height * (1.0 - pow(1.0 - u, 1.7)) * (1.0 - 0.65 * strength);
	float carried = strength * (2.2 * u + 3.8 * u * u);
	float swing = (0.04 + 0.55 * pow(u, 1.2)) * (1.0 - 0.6 * strength);
	vec3 phase = sway_phases - sway_rates * rise / climb;
	float sway = sin(phase.x + 0.3) * 0.65 + sin(phase.y + 2.1) * 0.35;
	float depth = sin(phase.z + 4.0) * 0.35;
	vec2 deep = vec2(-across.y, across.x);
	vec2 level = way * carried + across * swing * sway + deep * swing * depth;
	return origin + vec3(level.x, rise, level.y);
}

// The ribbon's middle `u` of the way along it, now: straight() below
// curl_from; above it, what follows on from there slows (but for in a wind)
// and winds round a shrinking circle, rolling over across the view.
vec3 middle(float u, float strength, vec2 way) {
	vec3 below = straight(u, strength, way);
	if (u <= curl_from) {
		return below;
	}
	vec3 start = straight(curl_from, strength, way);
	float v = (u - curl_from) / (1.0 - curl_from);
	vec3 on = start + (below - start) * mix(1.0, 0.3 + 0.7 * strength, smoothstep(0.0, 0.35, v));
	float turns = curl_turns * (1.0 + 0.22 * sin(breath_phases.x));
	float angle = turns * TAU * pow(v, 1.25);
	// Gone in a stiff breeze (squashed, a remnant of it hooked the end of the
	// blown ribbon).
	float radius = curl_radius * (1.0 + 0.2 * sin(breath_phases.y + 1.0)) * (1.0 - 0.5 * v)
		* (1.0 - smoothstep(0.15, 0.55, strength));
	vec2 roll = across * radius * (1.0 - cos(angle));
	return on + vec3(roll.x, radius * sin(angle), roll.y);
}

// How wide the ribbon is `u` of the way along it (m): thin at the pot, wider
// as it rises, swelling and narrowing as it goes, narrower through the curl.
float ribbon_width(float u, float strength) {
	return mix(width.x, width.y, smoothstep(0.0, 0.55, u)) * (1.0 - 0.6 * smoothstep(curl_from, 1.0, u))
		* (0.78 + 0.44 * looped_noise(flow_offsets.x - flow_rates.x * u * life, 3.7)) * (1.0 + 0.3 * strength);
}

void vertex() {
	float strength = clamp(length(drift), 0.0, 1.0);
	vec2 way = strength > 0.001 ? drift / strength : across;
	float u = UV.x;
	float nudge = 0.5 / 96.0;
	vec3 here = middle(u, strength, way);
	vec3 tangent = middle(min(u + nudge, 1.0), strength, way) - middle(max(u - nudge, 0.0), strength, way);
	vec3 eye = normalize(CAMERA_POSITION_WORLD - here);
	// Its width square to the way it runs and turned to the eye.
	vec3 out_dir = cross(tangent, eye);
	out_dir = length(out_dir) > 1e-5 ? normalize(out_dir) : normalize(INV_VIEW_MATRIX[0].xyz);
	along = u;
	side = UV.y * 2.0 - 1.0;
	ago = u * life;
	out_way = out_dir;
	to_eye = eye;
	VERTEX = here + out_dir * side * ribbon_width(u, strength) * 0.5;
}

void fragment() {
	float strength = clamp(length(drift), 0.0, 1.0);
	// Lit as a soft tube: facing out to its side at its edges, towards the eye
	// in its middle.
	vec3 eye = normalize(to_eye);
	vec3 normal = normalize(normalize(out_way) * side + eye * sqrt(max(1.0 - side * side, 0.0)));
	vec3 light = normalize(light_direction);
	float turned = dot(normal, light);
	// Its shade never as deep as a cloud's foot: it is thin.
	vec3 shade = mix(foot_color.rgb, top_color.rgb, 0.45);
	vec3 color = mix(shade, top_color.rgb, smoothstep(-0.55, 0.75, turned));
	color = mix(color, lit_color.rgb, smoothstep(0.35, 1.0, turned) * 0.45);
	// Seen against the light (the low sun, the moon, both ahead of the view),
	// the light comes through it: it glows, brightest at its edges, rather than
	// standing dark against the sky.
	float against = clamp(dot(-eye, light) * 0.5 + 0.5, 0.0, 1.0);
	float through = smoothstep(0.5, 1.0, against);
	color = mix(color, mix(lit_color.rgb, rim_color.rgb, 0.5), through * (0.45 + 0.3 * abs(side)));
	// Warm at the pot, more so after dark; cooler as it rises.
	color = mix(color, color * warm * 1.15, (1.0 - smoothstep(0.0, 0.3, along)) * mix(0.45, 0.8, night));
	color = mix(color, foot_color.rgb, smoothstep(0.45, 1.0, along) * 0.3);
	// Soft edges, a little ragged; past half way up it wears into holes, more
	// and more, and its end frays away. The wear goes up with the smoke.
	float rag = looped_noise(flow_offsets.y - flow_rates.y * ago, 2.0) - 0.5;
	float body = 1.0 - smoothstep(0.62, 1.0, abs(side) + rag * 0.25);
	float grain = looped_noise_2d(vec2(flow_offsets.z - flow_rates.z * ago, side * 1.4 + 5.0));
	float wear = smoothstep(0.5, 1.0, along) * 0.85;
	float holes = mix(1.0, smoothstep(wear - 0.12, wear + 0.12, grain), smoothstep(0.45, 0.7, along));
	float ends = smoothstep(0.0, 0.04, along) * (1.0 - smoothstep(0.8, 1.0, along + rag * 0.15))
		* smoothstep(span.x - 0.08, span.x, along) * (1.0 - smoothstep(span.y - 0.08, span.y, along));
	ALBEDO = color;
	ALPHA = clamp(amount * body * holes * ends * mix(0.8, 0.45, strength), 0.0, 1.0);
}