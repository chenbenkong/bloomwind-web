shader_type spatial;
render_mode unshaded, cull_disabled, fog_disabled, depth_prepass_alpha;

// Reconstructed dist clouds: vertex illumination and a soft two-tile mask.
uniform sampler2D cloud_mask : filter_linear_mipmap, repeat_disable;
uniform vec3 haze_colour : source_color = vec3(0.67, 0.71, 0.89);
uniform vec3 sun_colour : source_color = vec3(1.0, 0.97, 0.92);
uniform float glow = 0.3;

void fragment() {
	float density = texture(cloud_mask, UV).r;
	float opacity = smoothstep(0.06, 0.85, density);
	if (opacity < 0.02) { discard; }
	float haze = smoothstep(1800.0, 6500.0, length(VERTEX)) * 0.16;
	vec3 colour = COLOR.rgb * mix(vec3(1.0), sun_colour, 0.32);
	colour *= mix(0.35, 1.0, clamp(glow / 0.3, 0.0, 1.0));
	ALBEDO = mix(colour, haze_colour, haze);
	ALPHA = opacity;
}