shader_type spatial;

// The vertex colours contain the finished clay roof for Blender previews.
// The roof mask lets each cottage use the same mesh with a different tile colour.
instance uniform vec4 roof_tint : source_color = vec4(0.741176, 0.474510, 0.384314, 1.0);
uniform vec4 clay : source_color = vec4(0.741176, 0.474510, 0.384314, 1.0);
varying vec3 paint;

void vertex() {
	paint = COLOR.rgb * mix(vec3(1.0), roof_tint.rgb / clay.rgb, COLOR.a);
}

void fragment() {
	ALBEDO = paint;
	EMISSION = paint * 0.065;
	ROUGHNESS = 0.95;
	SPECULAR = 0.25;
}
shader_type spatial;
// The petals, leaf bits and grass bits in the air (FlyingBits, WindBits),
// one particle each: a small quad cut to its kind's shape (a petal
// narrow at its base and round at its head, a leaf pointed at both ends with
// a paler midrib, a thin grass tip), cupped or curled a little so it reads as
// a thing in the air rather than a flat sticker as it turns, and lit as the
// meadow's flowers are (meadow_light(), turned partly to the sky, light
// through it towards the sun), so that it looks like the flower or the grass
// it came off. Its kind and own number from INSTANCE_CUSTOM.z, its colour
// from COLOR (flying_bits.gdshaderinc). (The first petals, 2026-11-16, were
// flat ovals turned to the camera and spinning in its plane, a third of a
// metre across: pale stickers.)

render_mode cull_disabled, specular_disabled;

#include "res://shaders/valley_grass_colour.gdshaderinc"

// Light through the bits towards the sun (petals most), how much of the
// sun's light a side turned from it still has through the thin bit (they
// turned a dull grey there), and how far their light is turned to the sky
// (their facets' light and dark evened out).
uniform float see_through = 0.4;
uniform float back_light = 0.8;
uniform float sky_light = 0.3;
// Past `grow_from` m a bit is drawn this share larger a metre, so that far
// off it stays a speck rather than flickering out; and none near the lens
// (none within the first distance (m), whole from the second: a petal two
// metres off was a pink balloon a tenth of the screen across).
uniform float grow_from = 6.0;
uniform float grow = 0.045;
uniform vec2 lens_clear = vec2(1.5, 3.5);

varying float kind;
varying float own;

void vertex() {
	kind = floor(INSTANCE_CUSTOM.z + 0.001);
	own = fract(INSTANCE_CUSTOM.z);
	// Across and along the quad, -1..1.
	vec2 at = VERTEX.xy * 2.0;
	float cup;
	if (kind < 0.5) {
		// A petal: a shallow spoon, its head curled back a little.
		cup = 0.14 * at.x * at.x - 0.06 * max(at.y, 0.0) * max(at.y, 0.0);
	} else if (kind < 1.5) {
		// A leaf: folded a little along its midrib, its tip curled.
		cup = 0.1 * abs(at.x) + 0.05 * at.y * at.y;
	} else {
		// A grass tip: curled along its length, one way or the other.
		cup = (own < 0.5 ? 0.12 : -0.12) * (at.y + 1.0) * (at.y + 1.0);
	}
	VERTEX.z += cup;
	float far = distance(MODEL_MATRIX[3].xyz, CAMERA_POSITION_WORLD);
	VERTEX *= (1.0 + max(far - grow_from, 0.0) * grow) * smoothstep(lens_clear.x, lens_clear.y, far);
}

void fragment() {
	// Across (-1..1) and along (base -1 .. tip 1).
	vec2 p = vec2(UV.x * 2.0 - 1.0, 1.0 - UV.y * 2.0);
	float t = p.y * 0.5 + 0.5;
	float inside;
	vec3 shade;
	if (kind < 0.5) {
		// Narrow at its base, widening to two thirds of the way up and rounded
		// off at its head (an oval head on a wedge read as a balloon).
		float widening = sqrt(smoothstep(0.0, 0.65, t));
		float head = sqrt(max(1.0 - pow(max(t - 0.62, 0.0) / 0.38, 2.0), 0.0));
		inside = step(abs(p.x), mix(0.14, 0.92, widening) * head);
		// Deeper and warmer at its base, faint veins.
		shade = mix(vec3(0.9, 0.88, 0.7), vec3(1.0), smoothstep(0.0, 0.5, t)) * (1.0 - 0.035 * cos(p.x * 14.0));
	} else if (kind < 1.5) {
		float half_width = 0.95 * pow(sin(3.14159 * clamp(t, 0.0, 1.0)), 0.85) * (1.05 - 0.2 * t);
		inside = step(abs(p.x), half_width);
		float midrib = 1.0 - smoothstep(0.04, 0.12, abs(p.x));
		shade = vec3(1.0 + 0.12 * midrib - 0.1 * smoothstep(0.4, 1.0, abs(p.x) / max(half_width, 0.01)));
	} else {
		// Pointed at the tip, snapped off at the base.
		inside = step(abs(p.x), 0.95 * (1.0 - pow(t, 5.0))) * step(-0.97 + 0.06 * own, p.y);
		shade = vec3(mix(0.82, 1.06, t));
	}
	ALPHA = inside;
	ALPHA_SCISSOR_THRESHOLD = 0.5;
	ALBEDO = COLOR.rgb * shade;
	// Lit as the side the light falls on whichever side is seen, and partly
	// as the sky's way up.
	if (!FRONT_FACING) {
		NORMAL = -NORMAL;
	}
	NORMAL = normalize(mix(NORMAL, (VIEW_MATRIX * vec4(0.0, 1.0, 0.0, 0.0)).xyz, sky_light));
}

void light() {
	float through = pow(clamp(dot(VIEW, -LIGHT), 0.0, 1.0), 3.0) * see_through * (kind < 0.5 ? 1.0 : 0.6);
	float facing = dot(NORMAL, LIGHT);
	float lit = max(meadow_light(facing), meadow_light(-facing) * back_light);
	DIFFUSE_LIGHT += LIGHT_COLOR / PI * ATTENUATION * (lit + through);
}