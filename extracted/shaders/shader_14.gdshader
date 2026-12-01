shader_type spatial;
render_mode unshaded, blend_mix, depth_draw_never, depth_test_disabled, cull_disabled, shadows_disabled, fog_disabled;

// The valley's mist (ValleyMist; 2026-11-20, the user: "åå ä¸ç¹é¾æ°å§ï¼ä¸è¦å¤ªå¤ï¼
// åéå°±å¥½"): one full-screen pass over everything drawn before it, the
// water included. For each pixel it finds what the eye sees there from the
// depth buffer and lays over it as much mist as the air between holds:
// - mist that pools low, thickest on the valley floor and thinning by e every
//   `falloff` metres up (exponential height fog, summed along the eye's ray,
//   so it lies in the hollows, along the stream and over the lake, and from
//   up high it is a thin veil over the low ground);
// - none close by, coming on with distance, so the meadow round the rider
//   stays crisp and the mist is always something seen ahead (Godot's own
//   height fog takes no account of distance: it would have greyed the grass
//   at the rider's feet);
// - in soft patches some hundreds of metres across that drift with the wind;
// - a pale, cool white, warming towards the sun.
// The sky is left as it is (the haze there is the sky's own).

uniform sampler2D depth_tex : hint_depth_texture, filter_nearest;
// The mist's colour away from the sun and towards it (HDR: how bright it is
// is part of the colour).
uniform vec3 mist_colour : source_color = vec3(0.86, 0.89, 0.97);
uniform vec3 sun_colour : source_color = vec3(1.0, 0.88, 0.7);
uniform float brightness = 1.0;
// Unit vector towards the sun (world), and how much the mist warms there.
uniform vec3 sun_direction = vec3(-0.39, 0.62, 0.68);
uniform float sun_glow = 0.5;
// The height (m) where the mist is as thick as `density` (per metre), and
// how many metres up it thins by e.
uniform float floor_height = 10.0;
uniform float falloff = 24.0;
uniform float density = 0.0006;
// No mist this near (m), all of it from this far.
uniform vec2 near_fade = vec2(40.0, 260.0);
// The most the mist covers anything.
uniform float most = 0.35;
// How big (m) its thicker and thinner patches are, how much thicker and
// thinner (share), and how far they have drifted (m).
uniform float patch_size = 420.0;
uniform float patchiness = 0.5;
uniform vec2 drift = vec2(0.0);

void vertex() {
	POSITION = vec4(VERTEX.xy, 1.0, 1.0);
}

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
		mix(hash(cell + vec2(0.0, 1.0)), hash(cell + vec2(1.0, 1.0)), blend.x), blend.y);
}

// 0..1, soft, mean about 0.5.
float patches(vec2 point) {
	return noise(point) * 0.65 + noise(point * 2.3 + vec2(7.1, 3.7)) * 0.35;
}

void fragment() {
	float depth = texture(depth_tex, SCREEN_UV).x;
	// Nothing drawn here (the sky beyond the far plane): no mist.
	if (depth < 0.000001) {
		discard;
	}
	vec4 view = INV_PROJECTION_MATRIX * vec4(SCREEN_UV * 2.0 - 1.0, depth, 1.0);
	view.xyz /= view.w;
	vec3 world = (INV_VIEW_MATRIX * vec4(view.xyz, 1.0)).xyz;
	vec3 eye = INV_VIEW_MATRIX[3].xyz;
	vec3 ray = world - eye;
	float dist = length(ray);
	// The mist along the ray: density * exp(-(y - floor) / falloff) summed
	// from the eye to the point, in closed form.
	float rise = ray.y / falloff;
	float along = abs(rise) > 0.0001 ? (1.0 - exp(-rise)) / rise : 1.0 - 0.5 * rise;
	float optical = density * dist * exp(-(eye.y - floor_height) / falloff) * along;
	optical *= mix(1.0 - patchiness, 1.0 + patchiness, patches((world.xz - drift) / patch_size));
	float amount = (1.0 - exp(-optical)) * smoothstep(near_fade.x, near_fade.y, dist);
	float toward_sun = pow(max(dot(ray / dist, sun_direction), 0.0), 5.0);
	ALBEDO = mix(mist_colour, sun_colour, toward_sun * sun_glow) * brightness;
	ALPHA = min(amount, most);
}