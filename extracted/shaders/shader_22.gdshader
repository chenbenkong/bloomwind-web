shader_type spatial;
// The depth prepass keeps a cloud's solid middle in front of its own far side;
// its melting edges and foot blend over the sky and the billows behind.
render_mode unshaded, fog_disabled, cull_back, shadows_disabled, depth_prepass_alpha;
// The meadow's big clouds (art/build_meadow_clouds.py; MeadowClouds), far out
// round the horizon. Their light is painted here, the way the reference
// paints its clouds: white tops and soft blue-grey feet by day, brighter on
// the side the light falls on, with a bright lining where the edge turns
// away towards the light; peach and rose in the evening; violet-blue and
// moon-lined at night. The colours come from MeadowAtmosphere's palette.
// Shaded like billows (meadow look pass C, 2026-11-01: they were nearly all
// white): the side away from the light and the undersides take a soft shade
// between the feet's colour and the tops', deepest in the creases where one
// billow tucks under the next.
// Soft (2026-11-02, the user: they looked hard): the outline melts into the
// sky over a broad band, broken into tufts by a slowly changing noise that
// travels with the cloud, and the flat foot fades away instead of ending on
// a ruled line; the shading is gentler. (Opaque, every edge was a cut-out.)
// Unshaded and unfogged: the depth fog would have hidden them; a little haze
// of the sky's colour sits them in the distance instead. The model's colour
// red channel is how high up the cloud a vertex is.

uniform vec3 light_direction = vec3(0.4, 0.5, 0.7);
uniform vec4 top_color : source_color = vec4(1.0);
uniform vec4 foot_color : source_color = vec4(0.65, 0.72, 0.84, 1.0);
uniform vec4 lit_color : source_color = vec4(1.0);
uniform vec4 rim_color : source_color = vec4(1.0);
uniform vec4 haze_color : source_color = vec4(0.77, 0.84, 0.90, 1.0);
uniform float haze = 0.3;
// 0..1 how cloudy the weather is: a cloudier sky greys them.
uniform float cover = 0.12;
// 0..1 how far they are lost in the rain's haze (MeadowAtmosphere).
uniform float fade = 0.0;
// The environment clock (s): the tufts slowly change.
uniform float clock = 0.0;
// How the edges melt: over how wide a band of the outline (in how squarely
// the surface faces the eye, 0 at the outline), how far the tufts reach in
// and out of it, and how big they are (per metre of the ~10 m model); how
// far up from the foot it fades in (share of the cloud's height).
uniform vec2 melt = vec2(0.08, 0.75);
uniform float tufts = 0.55;
uniform float tuft_size = 1.3;
uniform vec2 foot_fade = vec2(0.02, 0.24);

varying vec3 world_normal;
varying vec3 world_position;
varying vec3 model_position;
varying float height;

void vertex() {
	world_normal = normalize((MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz);
	world_position = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	model_position = VERTEX;
	height = COLOR.r;
}

float hash(vec3 p) {
	p = fract(p * 0.1031);
	p += dot(p, p.zyx + 31.32);
	return fract((p.x + p.y) * p.z);
}

float value_noise(vec3 p) {
	vec3 cell = floor(p);
	vec3 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(
		mix(mix(hash(cell), hash(cell + vec3(1.0, 0.0, 0.0)), f.x),
			mix(hash(cell + vec3(0.0, 1.0, 0.0)), hash(cell + vec3(1.0, 1.0, 0.0)), f.x), f.y),
		mix(mix(hash(cell + vec3(0.0, 0.0, 1.0)), hash(cell + vec3(1.0, 0.0, 1.0)), f.x),
			mix(hash(cell + vec3(0.0, 1.0, 1.0)), hash(cell + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}

// 0..1 tufts on the cloud, big ones with smaller ones in them.
float fluff(vec3 p) {
	return value_noise(p) * 0.55 + value_noise(p * 2.3 + 7.1) * 0.3 + value_noise(p * 5.1 + 3.7) * 0.15;
}

void fragment() {
	vec3 normal = normalize(world_normal);
	vec3 to_eye = normalize(CAMERA_POSITION_WORLD - world_position);
	vec3 light = normalize(light_direction);
	vec3 color = mix(foot_color.rgb, top_color.rgb, smoothstep(0.0, 0.7, height));
	float turned = dot(normal, light);
	vec3 shade = mix(foot_color.rgb, top_color.rgb, 0.6);
	color = mix(shade, color, mix(0.5, 1.0, smoothstep(-0.5, 0.7, turned)));
	color = mix(color, lit_color.rgb, smoothstep(0.3, 1.0, turned) * 0.5);
	// Undersides and the creases between billows.
	color = mix(color, foot_color.rgb, (1.0 - smoothstep(-0.65, 0.15, normal.y)) * 0.25);
	// The lining: brightest on edges seen against the light.
	float edge = pow(1.0 - clamp(dot(normal, to_eye), 0.0, 1.0), 3.0);
	float against = clamp(dot(-to_eye, light) * 0.5 + 0.5, 0.0, 1.0);
	color += rim_color.rgb * edge * (0.2 + 0.8 * against) * 0.45;
	float grey = smoothstep(0.35, 0.9, cover);
	color = mix(color, vec3(dot(color, vec3(0.3, 0.5, 0.2))) * 0.8, grey * 0.6);
	float distance_out = length(world_position - CAMERA_POSITION_WORLD);
	color = mix(color, haze_color.rgb, max(haze * smoothstep(150.0, 700.0, distance_out), fade));
	ALBEDO = color;
	// The melting outline and foot, broken into tufts.
	float tuft = fluff(model_position * tuft_size + vec3(0.0, clock * 0.004, clock * 0.0025)) - 0.5;
	float facing = clamp(dot(normal, to_eye), 0.0, 1.0);
	ALPHA = smoothstep(melt.x, melt.y, facing + tuft * tufts)
		* smoothstep(foot_fade.x, foot_fade.y, height + tuft * 0.15);
}