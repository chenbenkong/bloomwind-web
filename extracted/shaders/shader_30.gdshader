shader_type spatial;
render_mode world_vertex_coords, blend_mix, depth_draw_never, cull_disabled, diffuse_lambert_wrap, specular_disabled, shadows_disabled;

global uniform float island_wind_x;
global uniform float island_wind_z;
uniform sampler2D noise_tex : repeat_enable, filter_linear_mipmap;
uniform vec4 smoke_color : source_color = vec4(0.94, 0.93, 0.92, 1.0);
const float HEIGHT = 5.8;
const float RISE_SPEED = 0.45;

varying float twist;
varying float scroll;

void vertex() {
	float t = 1.0 - UV.y;
	float s = t * HEIGHT;
	vec3 mouth = MODEL_MATRIX[3].xyz;
	float scale = length(MODEL_MATRIX[1].xyz);
	float phase = fract(dot(mouth.xz, vec2(0.1031, 0.1137))) * 6.283185;
	scroll = s - TIME * RISE_SPEED + phase;
	float p = scroll * 1.05;
	vec2 curl = vec2(sin(p), sin(p * 0.83 + 1.9)) + 0.3 * vec2(sin(p * 2.3 + 0.7), sin(p * 1.9 + 2.6));
	vec2 bend = curl * 0.37 * smoothstep(0.0, 0.45, t) * (0.5 + 0.5 * t)
			+ vec2(island_wind_x, island_wind_z) * 1.65 * t * t;
	twist = abs(cos(scroll * 1.6));
	float width = mix(0.17, 0.64, pow(t, 0.85)) * mix(1.0, 0.35 + 0.65 * twist, 0.45 * smoothstep(0.05, 0.3, t));
	vec3 centre = mouth + vec3(bend.x, s - 0.09, bend.y) * scale;
	vec3 to_eye = CAMERA_POSITION_WORLD - centre;
	vec3 right = vec3(to_eye.z, 0.0, -to_eye.x);
	if (dot(right, right) < 0.0001) {
		right = INV_VIEW_MATRIX[0].xyz;
	}
	right = normalize(right);
	VERTEX = centre + right * (UV.x - 0.5) * width * scale;
	NORMAL = normalize(cross(right, vec3(0.0, 1.0, 0.0)) + right * (UV.x - 0.5) * 1.6 + vec3(0.0, 0.35, 0.0));
}

void fragment() {
	float t = 1.0 - UV.y;
	float across = abs(UV.x * 2.0 - 1.0);
	float noise_value = texture(noise_tex, vec2(UV.x * 0.3 + 0.17, scroll * 0.12)).r;
	float breakup = 0.5 * smoothstep(0.2, 1.0, t);
	float core = 1.0 - smoothstep(0.42 - 0.2 * t, 1.0, across + (noise_value - 0.5) * breakup);
	float fade = smoothstep(0.0, 0.025, t) * (1.0 - smoothstep(0.56, 1.0, t));
	float density = 0.9 + 0.1 * sin(scroll * 2.6);
	vec3 colour = smoke_color.rgb * mix(0.82, 1.0, twist);
	ALBEDO = colour;
	EMISSION = colour * 0.3;
	ALPHA = core * fade * density * 0.76 * (1.0 - 0.2 * t);
}