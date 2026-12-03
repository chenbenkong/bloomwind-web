import * as THREE from 'three';
import { loadWorldData } from './world/worlddata';
import { buildGroundMaterial } from './shaders/valley_ground';
import { WORLD_SIZE, GRID_ORIGIN } from './world/worlddata';

/**
 * Bakes the static ground material into one albedo texture.
 *
 * valley_ground.gdshader works out the grass palette, the paths, the gravel,
 * the rock and the snow line per pixel, every frame — but none of it depends
 * on time or on the camera. Rendering it once orthographically from above and
 * keeping the result turns that whole cost into a texture fetch.
 */

const SIZE = 2048;

async function run() {
  const status = document.getElementById('status')!;
  status.textContent = 'loading world data…';
  const data = await loadWorldData();

  const gl = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
  gl.setSize(SIZE, SIZE, false);
  document.body.appendChild(gl.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(
    -WORLD_SIZE / 2, WORLD_SIZE / 2, WORLD_SIZE / 2, -WORLD_SIZE / 2, 1, 20000,
  );
  camera.position.set(GRID_ORIGIN + WORLD_SIZE / 2, 9000, GRID_ORIGIN + WORLD_SIZE / 2);
  camera.up.set(0, 0, -1);
  camera.lookAt(GRID_ORIGIN + WORLD_SIZE / 2, 0, GRID_ORIGIN + WORLD_SIZE / 2);
  camera.updateMatrixWorld();

  // A flat plane covering the world; the shader lifts nothing and only colours
  // by world x/z, which is exactly what we want to capture.
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, 1, 1);
  geo.rotateX(-Math.PI / 2);
  geo.translate(GRID_ORIGIN + WORLD_SIZE / 2, 0, GRID_ORIGIN + WORLD_SIZE / 2);
  geo.setAttribute('aSkirt', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count), 1));

  const { material, uniforms } = buildGroundMaterial(
    data.heights, data.heightsSmooth, data.groundMask, data.detailMap, data.wearMap,
  );
  uniforms.grid_origin = { value: [GRID_ORIGIN, GRID_ORIGIN] };
  uniforms.grid_spacing = { value: 2.5 };
  uniforms.grid_size = { value: data.heightSide };
  uniforms.detail_grid = { value: [-1100, -1100, 1, 2201] };
  uniforms.detail_ranges = { value: [8, -1, 3, 0] };
  // Bake only what the material can express on a flat plane. The snow line,
  // the blue-violet rim and the rock-on-slope test all read world Y or the
  // surface normal, neither of which exists on this flat quad — leaving them
  // on painted the whole valley purple. They are re-applied at runtime from
  // the height field instead.
  uniforms.dapple = { value: 0.0 };
  uniforms.far_rock = { value: [0.4, 0.52, 0.27] };  // same as the meadow
  uniforms.snow = { value: [0.4, 0.52, 0.27] };
  uniforms.rock = { value: [0.42, 0.5, 0.32] };

  scene.add(new THREE.Mesh(geo, material));

  status.textContent = 'rendering ' + SIZE + '²…';
  const target = new THREE.WebGLRenderTarget(SIZE, SIZE, {
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
  });
  gl.setRenderTarget(target);
  gl.render(scene, camera);
  gl.setRenderTarget(null);

  status.textContent = 'reading back…';
  const pixels = new Uint8Array(SIZE * SIZE * 4);
  gl.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, pixels);

  // Flip Y (GL is bottom-up) into a canvas, then hand the PNG to the server.
  const canvas = document.createElement('canvas');
  canvas.width = SIZE; canvas.height = SIZE;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(SIZE, SIZE);
  for (let y = 0; y < SIZE; y++) {
    const src = (SIZE - 1 - y) * SIZE * 4;
    img.data.set(pixels.subarray(src, src + SIZE * 4), y * SIZE * 4);
  }
  ctx.putImageData(img, 0, 0);

  status.textContent = 'encoding png…';
  const blob: Blob = await new Promise((r) => canvas.toBlob((b) => r(b!), 'image/png'));
  status.textContent = 'uploading (' + Math.round(blob.size / 1024) + ' KB)…';
  const res = await fetch('/save?name=ground_albedo.png', { method: 'POST', body: blob });
  status.textContent = res.ok ? 'DONE ' + Math.round(blob.size / 1024) + ' KB' : 'SAVE FAILED';
}

run().catch((e) => {
  const s = document.getElementById('status');
  if (s) s.textContent = 'ERROR ' + String(e).slice(0, 200);
});
