import * as THREE from 'three';
import { buildSky as buildSkyPort, type SkyUniforms } from '../shaders/sky';

/**
 * The meadow's sky, drawn by the ported meadow_sky.gdshader: the sun, the
 * gullies of loose cloud, the star layers and the crescent moon all come from
 * the original's own palette and falloffs.
 */

export interface SkyHandle {
  mesh: THREE.Mesh;
  uniforms: SkyUniforms;
}

export function buildSky(): SkyHandle {
  const { mesh, uniforms } = buildSkyPort();
  // A level view over the valley: the sun sits ahead and a little up.
  uniforms.sun_direction.value.set(0.4, 0.4, 0.7).normalize();
  uniforms.sun_shown.value = 1.0;
  uniforms.moon_shown.value = 0.0;
  return { mesh, uniforms };
}

export { buildSkyPort };
