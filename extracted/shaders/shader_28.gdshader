shader_type canvas_item;

uniform sampler2D screen_texture : hint_screen_texture, repeat_disable, filter_linear_mipmap;
uniform vec4 fog_color : source_color = vec4(0.34, 0.56, 0.58, 1.0);
uniform float blur_strength = 0.10;
uniform float tint_strength = 0.045;
// A soft, warm darkening toward the corners (LOOK-01) that gathers the eye on
// the island; blue drops a little more than red, so the corners warm up.
uniform float vignette_strength = 0.16;
// Warm light, cool shade (the valley's, 2026-11-20; nothing unless a world
// sets them): added to the warm colours of the picture (the grass, the
// trees, the earth, the roofs: more red and green than blue), by how light
// they are. The shade (luma below shade_range.x fully, none above .y) takes
// `shade_tint`, the light (none below light_range.x, fully above .y)
// `light_tint`. Blue things, the sky, the haze, the mountains and the
// water, are left as they are: the grade's channel curves, tried first, took
// blue out of the sky too and greyed it.
uniform vec3 shade_tint = vec3(0.0);
uniform vec3 light_tint = vec3(0.0);
uniform vec2 shade_range = vec2(0.32, 0.6);
uniform vec2 light_range = vec2(0.5, 0.8);
// The view's lens at speed (FollowCamera, 2026-11-21: "å¾®é±¼ç¼"): how much it
// bows the picture as a wide lens does (barrel distortion, the corners kept
// where they are, so the middle comes a little nearer and the stretched edges
// are drawn in), and how much the edges streak out from the middle (a burst).
uniform float lens = 0.0;
uniform float rush = 0.0;
// Lines rushing out from the middle towards the edges, as drawn speed is in
// comics and anime (a burst): how strongly, and in how many lanes round the
// middle; none within `lines_clear` of it (she flies there; 0.3 crossed in
// front of her, the user 2026-11-21), screen heights.
uniform float lines = 0.0;
uniform float lines_lanes = 210.0;
uniform float lines_clear = 0.42;

float lines_hash(float n) {
	return fract(sin(n * 12.9898) * 43758.5453);
}

// How much of a speed line covers the point `uv` (0..1).
float speed_line(vec2 uv, vec2 pixel) {
	vec2 away = (uv - 0.5) * vec2(pixel.y / pixel.x, 1.0);
	float radius = length(away);
	float lane_at = (atan(away.y, away.x) / 6.2831853 + 0.5) * lines_lanes;
	float lane = floor(lane_at);
	float pick = lines_hash(lane);
	if (pick < 0.5) {
		return 0.0;
	}
	float shape = lines_hash(lane + 71.3);
	float across = abs(fract(lane_at) - 0.5) * 2.0;
	float thin = 1.0 - smoothstep(0.08, 0.2 + 0.25 * shape, across);
	// A dash running outwards, each lane at its own pace.
	float dash_at = fract(radius * 1.4 - TIME * (1.6 + 1.4 * pick) + shape * 7.0);
	float dash = smoothstep(0.0, 0.06, dash_at) * (1.0 - smoothstep(0.22 + 0.3 * shape, 0.62, dash_at));
	return thin * dash * smoothstep(lines_clear, lines_clear + 0.22, radius);
}

// Where the picture is read for the point `uv` of the screen, through the lens.
vec2 through_lens(vec2 uv, vec2 pixel) {
	if (lens <= 0.0) {
		return uv;
	}
	vec2 aspect = vec2(1.0, pixel.x / pixel.y);
	vec2 away = (uv - 0.5) * 2.0 * aspect;
	float corner = 1.0 + aspect.y * aspect.y;
	away *= (1.0 + lens * dot(away, away)) / (1.0 + lens * corner);
	return away / aspect * 0.5 + 0.5;
}


void fragment() {
	vec2 uv = through_lens(SCREEN_UV, SCREEN_PIXEL_SIZE);
	vec2 texel = SCREEN_PIXEL_SIZE * 2.0;
	vec3 center = texture(screen_texture, uv).rgb;
	vec3 blur = center * 0.28;
	blur += texture(screen_texture, uv + vec2(texel.x, 0.0)).rgb * 0.12;
	blur += texture(screen_texture, uv - vec2(texel.x, 0.0)).rgb * 0.12;
	blur += texture(screen_texture, uv + vec2(0.0, texel.y)).rgb * 0.12;
	blur += texture(screen_texture, uv - vec2(0.0, texel.y)).rgb * 0.12;
	blur += texture(screen_texture, uv + texel).rgb * 0.06;
	blur += texture(screen_texture, uv - texel).rgb * 0.06;
	blur += texture(screen_texture, uv + vec2(texel.x, -texel.y)).rgb * 0.06;
	blur += texture(screen_texture, uv + vec2(-texel.x, texel.y)).rgb * 0.06;
	float edge = max(abs(uv.x * 2.0 - 1.0), abs(uv.y * 2.0 - 1.0));
	float blur_mask = smoothstep(0.72, 0.985, edge);
	float tint_mask = smoothstep(0.84, 1.0, edge);
	vec3 color = mix(center, blur, blur_mask * blur_strength);
	// Streaking out from the middle towards the edges.
	float streak = rush * smoothstep(0.22, 0.62, length((SCREEN_UV - 0.5) * vec2(1.0, 0.7)));
	if (streak > 0.002) {
		vec2 inward = (vec2(0.5) - uv) * 0.022 * streak;
		vec3 trail = color;
		for (int tap = 1; tap <= 6; tap++) {
			trail += texture(screen_texture, uv + inward * float(tap)).rgb;
		}
		color = trail / 7.0;
	}
	if (lines > 0.002) {
		color = mix(color, vec3(1.0), lines * 0.5 * speed_line(SCREEN_UV, SCREEN_PIXEL_SIZE));
	}
	float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
	float warm = smoothstep(0.02, 0.16, (color.r + color.g) * 0.5 - color.b);
	color += shade_tint * (1.0 - smoothstep(shade_range.x, shade_range.y, luma)) * warm;
	color += light_tint * smoothstep(light_range.x, light_range.y, luma) * warm;
	color = mix(color, fog_color.rgb, tint_mask * tint_strength);
	float vignette = smoothstep(0.30, 0.95, length((SCREEN_UV - 0.5) * vec2(1.0, 0.85)) * 1.25);
	color *= 1.0 - vignette * vignette_strength * vec3(0.85, 1.0, 1.15);
	COLOR = vec4(color, 1.0);
}