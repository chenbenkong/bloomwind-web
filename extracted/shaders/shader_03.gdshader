shader_type spatial;
// Streaks of air rushing past (SpeedLines, M1): long thin soft white strokes in
// a loose tube round the camera, flowing back along the way she travels. Each
// streak is one quad of the mesh; its CUSTOM0 holds its place round the tube
// (angle, radius), where along it starts (0..1) and how long it is (share of
// `span`); COLOR.r its rank: as `strength` grows (0 at cruise), streaks of
// higher rank come in, so more air shows as more streaks. Through a burst
// they are longer and brighter. Everything is in the camera's own space (the
// node is the camera's child), so the vertex shader writes POSITION itself.

render_mode unshaded, blend_mix, depth_draw_never, cull_disabled, shadows_disabled, fog_disabled;

uniform float strength = 0.0;
uniform float burst = 0.0;
// How far the streaks have travelled (m): scrolls them back.
uniform float travel = 0.0;
// The way she is travelling, in the camera's space.
uniform vec3 flow = vec3(0.0, 0.0, -1.0);
uniform float span = 46.0;
uniform float near_start = 2.5;
uniform float width = 0.04;
uniform vec4 tint : source_color = vec4(1.0, 1.0, 1.0, 0.75);
// None in the middle of the view, where she flies (2026-11-21, the user: the
// lines in front of her are to go): faded in from this distance from the
// middle to the next (half screen heights, as the projection measures).
uniform vec2 clear_middle = vec2(0.8, 1.05);

varying float fade;

void vertex() {
	vec4 seed = CUSTOM0;
	vec3 axis = normalize(flow);
	vec3 helper = abs(axis.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
	vec3 side = normalize(cross(axis, helper));
	vec3 up = cross(side, axis);
	// Distance ahead along the flow, falling as she travels, wrapping far.
	float ahead = near_start + span * fract(seed.z - travel / span);
	float length_m = span * seed.w * (1.0 + 0.8 * burst);
	float along = ahead + UV.y * length_m;
	vec3 centre = axis * along + (side * cos(seed.x) + up * sin(seed.x)) * seed.y;
	vec3 across = normalize(cross(axis, centre));
	vec3 point = centre + across * (UV.x - 0.5) * width * (1.0 + along * 0.02);
	POSITION = PROJECTION_MATRIX * vec4(point, 1.0);
	vec2 on_screen = POSITION.xy / max(POSITION.w, 0.001);
	on_screen.x *= PROJECTION_MATRIX[1][1] / PROJECTION_MATRIX[0][0];
	// Soft at both ends of the stroke, gone near the camera and far away; only
	// the streaks whose rank the air reaches.
	float shown = smoothstep(COLOR.r, COLOR.r + 0.12, strength * 1.12);
	fade = shown * smoothstep(clear_middle.x, clear_middle.y, length(on_screen)) * sin(UV.y * PI) * smoothstep(near_start, near_start + 6.0, ahead) * (1.0 - smoothstep(span * 0.6, span, ahead));
}

void fragment() {
	float soft = 1.0 - abs(UV.x - 0.5) * 2.0;
	ALBEDO = tint.rgb;
	ALPHA = tint.a * (0.55 + 0.45 * strength) * (1.0 + 0.3 * burst) * fade * soft;
}