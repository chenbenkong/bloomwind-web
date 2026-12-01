shader_type spatial;
render_mode cull_disabled;
// The meadow's butterflies (WORLD-01 step 5; art/build_meadow_fauna.py,
// MeadowWildlife). The model's colour is a mask: red 1 on the forewings, 0.5
// on the hindwings, 0 on the body; green 0 at a wing's middle to 1 at its
// edge. The species' colours come per butterfly: the wings, their margin
// and a spot on each wing; faint veins fan out from the root. The wings turn
// about the body's long axis (UV2.x 1 on a wing), held at `wing` radians
// above flat (MeadowWildlife beats them, and holds them up a moment to
// glide); thin as they are, they glow a little with the light behind them
// (less since 2026-11-01: the user wants the animals as touches).

instance uniform float wing = 0.0;
instance uniform vec3 base_color : source_color = vec3(0.95, 0.9, 0.55);
instance uniform vec3 margin_color : source_color = vec3(0.89, 0.76, 0.36);
instance uniform vec3 spot_color : source_color = vec3(0.9, 0.6, 0.3);
uniform vec3 body_color : source_color = vec3(0.24, 0.2, 0.18);

void vertex() {
	if (UV2.x > 0.5) {
		float side = sign(VERTEX.x);
		// The hindwings lag a little behind the forewings.
		float angle = wing * (COLOR.r > 0.75 ? 1.0 : 0.9) * side;
		vec2 hinge = vec2(side * 0.004, 0.0);
		mat2 turn = mat2(vec2(cos(angle), sin(angle)), vec2(-sin(angle), cos(angle)));
		VERTEX.xy = hinge + turn * (VERTEX.xy - hinge);
		NORMAL.xy = turn * NORMAL.xy;
	}
}

void fragment() {
	if (!FRONT_FACING) {
		NORMAL = -NORMAL;
	}
	vec3 color = body_color;
	if (COLOR.r > 0.25) {
		bool fore = COLOR.r > 0.75;
		// Darker at the root, a margin round the edge, a soft spot.
		color = mix(base_color * 0.8, base_color, smoothstep(0.0, 0.35, UV.x));
		color = mix(color, margin_color, smoothstep(0.74, 0.93, COLOR.g));
		vec2 spot = fore ? vec2(0.62, 0.66) : vec2(0.52, 0.38);
		float dot_size = fore ? 0.1 : 0.085;
		color = mix(color, spot_color, 1.0 - smoothstep(dot_size * 0.7, dot_size, length(UV - spot)));
		// Faint veins fanning out from the root (the forewing's a third of the
		// way up its chord, the hindwing's at the top of its), gone where they
		// would be finer than a pixel.
		float fan = atan(UV.y - (fore ? 0.3 : 0.95), max(UV.x, 0.001)) * (fore ? 3.2 : 2.6);
		float width = fwidth(fan);
		float vein = 1.0 - smoothstep(0.0, width * 1.5 + 0.02, abs(fract(fan) - 0.5));
		color *= 1.0 - 0.14 * vein * (1.0 - smoothstep(0.08, 0.25, width)) * smoothstep(0.1, 0.35, UV.x);
		BACKLIGHT = color * 0.3;
	}
	ALBEDO = color;
	ROUGHNESS = 0.8;
	SPECULAR = 0.2;
}