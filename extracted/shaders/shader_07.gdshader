shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled, depth_draw_never, blend_mix, fog_disabled;
// Wind lines (WindStreaks; user, 2026-10-12). Each instance is one line that
// runs again and again: every turn it lays a path through the air somewhere
// in the field round the camera's target, downwind with a gentle weave, and
// crawls along it. The head draws the line out along the path, the body
// follows exactly where the head went, as a snake's does, and at the end the
// tail catches up and the line is gone. About half coil up at the end: the
// head winds into a small swirl, slowing, and the body is drawn in after it.
// A few loop once part way, as Zelda's do. A soft white brush stroke, thin at
// the tail, pointed at the head, turned to face the camera. Which turns it
// shows in follows `gale`. Driven by the environment clock, so the game and
// the wallpaper agree.
// Tuned with the user: wider and brighter than the first hair-thin lines,
// then thinner again (about 2 px); three to five at a time, each drawn out in
// a third of a second, crawling for 2-3 s and gone in about as long; above
// the palms. Until 2026-10-13 each line slid along as one piece with waves
// run back along it, which read as something white flying past rather than
// the wind, and half the curls began with a kink back.

global uniform float island_wind_x;
global uniform float island_wind_z;
uniform vec2 centre = vec2(0.0, -8.0);
uniform float field = 70.0;
uniform float gale = 0.0;
uniform float clock = 0.0;
uniform float night = 0.0;
uniform float water_y = 0.52;
// How high above water_y the lines fly (from this to 2.5 m more), and how thin
// they may get close up (m): over the island's palms, or just over the
// meadow's flowers round its low camera (WindStreaks).
uniform float rise = 8.0;
uniform float min_width = 0.04;
varying float shown;

const float WHOLE_TURN = 6.28318;
// The coil winds in to this radius (m).
const float COIL_IN = 0.22;

float hash(float n) {
	return fract(sin(n * 12.9898 + 4.1) * 43758.5453);
}

// The path without its loop or coil: `s` metres downwind of `start`, weaving
// from side to side (`bend`: wavelength, amplitude, phase) and rising and
// falling a little.
vec3 weave(float s, vec3 start, vec3 way, vec3 across, vec3 bend) {
	float phase = WHOLE_TURN * s / bend.x + bend.z;
	return start + way * s + across * sin(phase) * bend.y
		+ vec3(0.0, sin(phase * 0.77 + bend.z * 1.7) * 0.25, 0.0);
}

// Which way the weave heads at `s`, level.
vec3 heading(float s, vec3 way, vec3 across, vec3 bend) {
	return normalize(way + across * cos(WHOLE_TURN * s / bend.x + bend.z) * bend.y * WHOLE_TURN / bend.x);
}

// Where the path is `s` metres along it. `loop`: where along it the loop
// begins, its radius, how much further on the line comes out of it and which
// way round (1 or -1); `coil`: where the coil at its end begins, its outer
// radius, how far round it winds (radians) and which way. 1e6 where for none.
vec3 path_point(float s, vec3 start, vec3 way, vec3 across, vec3 bend, vec4 loop, vec4 coil) {
	if (s > loop.x) {
		vec3 entry = weave(loop.x, start, way, across, bend);
		vec3 ahead = heading(loop.x, way, across, bend);
		vec3 side = vec3(-ahead.z, 0.0, ahead.x) * loop.w;
		float round_m = WHOLE_TURN * loop.y + loop.z;
		if (s < loop.x + round_m) {
			// Round once, coming out a little further on, lifting at the top.
			float f = (s - loop.x) / round_m;
			float angle = f * WHOLE_TURN;
			return entry + ahead * (sin(angle) * loop.y + f * loop.z)
				+ (side + vec3(0.0, 0.35, 0.0)) * (1.0 - cos(angle)) * loop.y;
		}
		return weave(s - round_m, start, way, across, bend) + ahead * loop.z;
	}
	if (s > coil.x) {
		vec3 entry = weave(coil.x, start, way, across, bend);
		vec3 ahead = heading(coil.x, way, across, bend);
		vec3 side = vec3(-ahead.z, 0.0, ahead.x) * coil.w;
		// Winds in from the outer radius to COIL_IN, rising a touch.
		float angle = min(coil.z, (s - coil.x) / (0.5 * (coil.y + COIL_IN)));
		float radius = mix(coil.y, COIL_IN, angle / coil.z);
		return entry + side * coil.y + (ahead * sin(angle) - side * cos(angle)) * radius
			+ vec3(0.0, angle / coil.z * coil.y * 0.3, 0.0);
	}
	return weave(s, start, way, across, bend);
}

void vertex() {
	vec2 wind = vec2(island_wind_x, island_wind_z);
	float power = length(wind);
	vec2 way2 = power > 0.001 ? wind / power : vec2(1.0, 0.0);
	vec3 way = vec3(way2.x, 0.0, way2.y);
	vec3 across = vec3(-way2.y, 0.0, way2.x);
	float id = float(INSTANCE_ID);
	// A turn of 4-5 s: shown for the first 2.2-3 s of it, then out of sight.
	float life = 4.0 + hash(id * 1.7) * 1.0;
	float cycle = clock / life + hash(id * 3.1);
	float age = fract(cycle);
	float turn = floor(cycle);
	float seconds = age * life;
	float show_for = 2.2 + hash(id * 5.9 + turn) * 0.8;
	// Each line runs only in some of its turns: more of them the harder it
	// blows, three to five on screen at once in a gale (WindStreaks.COUNT).
	float on = step(hash(id * 5.3 + turn * 7.7), gale * 0.85);
	vec2 spot = (vec2(hash(id + turn * 1.31), hash(id * 2.1 + turn * 3.7)) - 0.5) * field;
	// How fast the head and the tail run along the path.
	float speed = 6.0 + power * 6.0;
	float length_m = 6.0 + hash(id * 4.4 + turn) * 5.0;
	// One weave every 9-15 m, 0.35-0.85 m to either side.
	vec3 bend = vec3(9.0 + hash(id * 2.3 + turn) * 6.0, 0.35 + hash(id * 4.1 + turn) * 0.5, hash(id * 6.7 + turn) * WHOLE_TURN);
	float round_way = hash(id * 7.7 + turn * 1.1) < 0.5 ? -1.0 : 1.0;
	float kind = hash(id * 8.3 + turn * 2.9);
	vec4 loop = vec4(1e6, 1.0, 0.0, 1.0);
	vec4 coil = vec4(1e6, 1.0, 1.0, 1.0);
	// How far along the path the line starts out downwind of where it ends.
	float span = 0.0;
	float head = 0.0;
	float tail = 0.0;
	if (kind < 0.45) {
		// The coil: 1.1-1.5 turns, from 0.6-0.95 m round in to COIL_IN. The
		// head runs into it and slows to a stop at its middle while the tail,
		// running on at the same pace, draws the body in after it and reaches
		// the middle as its time is up. Short enough to be fully drawn out
		// before its head gets there.
		float outer = 0.6 + hash(id * 3.9 + turn) * 0.35;
		float winds = WHOLE_TURN * (1.1 + hash(id * 2.6 + turn) * 0.4);
		float coil_m = winds * 0.5 * (outer + COIL_IN);
		coil = vec4(speed * show_for - coil_m, outer, winds, round_way);
		length_m = min(length_m, speed * (show_for - 0.3) - coil_m - 0.5);
		float reached = (coil.x - length_m) / speed;
		float wound = clamp((seconds - reached) / (2.0 * coil_m / speed), 0.0, 1.0);
		head = seconds > reached
			? coil.x + coil_m * (1.0 - (1.0 - wound) * (1.0 - wound))
			: speed * seconds + length_m * smoothstep(0.0, 0.3, seconds);
		tail = min(head, speed * seconds);
		span = coil.x + outer;
	} else {
		// Drawn out in a third of a second, then running on along the path;
		// in its last third of a second the tail catches up with the head.
		head = speed * seconds + length_m * smoothstep(0.0, 0.3, seconds);
		tail = speed * seconds + length_m * smoothstep(show_for - 0.35, show_for, seconds);
		span = speed * show_for + length_m;
		if (kind < 0.65) {
			// A loop of 0.7-1.1 m somewhere in the middle third of the path.
			float radius = 0.7 + hash(id * 3.3 + turn) * 0.4;
			loop = vec4(span * (0.3 + hash(id * 5.5 + turn) * 0.2), radius, 0.9, round_way);
			span -= WHOLE_TURN * radius;
		}
	}
	// Centred on its spot, the whole path drifting downwind a little.
	vec2 ground = centre + spot + way2 * (seconds * 1.2 - span * 0.5);
	// Above the tallest palm (6.2 m on sand some 1 m up; user, 2026-10-12:
	// lower down they ran through the plants).
	vec3 start = vec3(ground.x, water_y + rise + hash(id * 9.1 + turn * 0.7) * 2.5, ground.y);
	// The quad runs from the tail (x = -0.5) to the head (x = 0.5).
	float t = VERTEX.x + 0.5;
	float s = mix(tail, head, t);
	vec3 point = path_point(s, start, way, across, bend, loop, coil);
	float nudge = max((head - tail) * 0.012, 0.02);
	vec3 ahead = path_point(s + nudge, start, way, across, bend, loop, coil);
	vec3 behind = path_point(s - nudge, start, way, across, bend, loop, coil);
	vec3 tangent = normalize(ahead - behind + way * 0.0001);
	vec3 to_eye = CAMERA_POSITION_WORLD - point;
	float reach = length(to_eye);
	vec3 side = normalize(cross(tangent, to_eye));
	// A brush stroke: thin at the tail, full from a little before the middle,
	// pointed at the head; some 2 pixels at its widest from the usual views
	// (user: 3-4 was too thick).
	float body = pow(clamp(t / 0.45, 0.0, 1.0), 0.8) * (1.0 - smoothstep(0.8, 1.0, t) * 0.75);
	float width = max(min_width, reach * 0.0017) * body;
	point += side * VERTEX.y * 2.0 * width;
	VERTEX = (inverse(MODEL_MATRIX) * vec4(point, 1.0)).xyz;
	shown = on * step(seconds, show_for) * smoothstep(0.0, 0.25, t);
}

void fragment() {
	float core = 1.0 - abs(UV.y * 2.0 - 1.0);
	ALBEDO = vec3(1.0);
	// Soft-edged, clearly there in a gale, softer at night.
	ALPHA = shown * smoothstep(0.0, 0.8, core) * mix(0.55, 0.25, night) * mix(0.5, 1.0, gale);
}