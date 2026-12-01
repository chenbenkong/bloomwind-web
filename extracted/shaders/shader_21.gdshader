shader_type spatial;
render_mode cull_disabled;
// The meadow's flowering shrubs at the medium and high presets, each handing
// over to its own stand-in by itself (meadow_flower.gdshaderinc, which
// describes them; FlowerField). The low preset draws with
// meadow_flower_fade.gdshader.

#define HAND_OVER
#include "res://shaders/meadow_flower.gdshaderinc"