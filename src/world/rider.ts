import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/**
 * The rider: the game's own witch on her broom, loaded from the imported
 * witch.glb (46 nodes, one skin, 16 clips). She is the thing the camera
 * follows, so her position drives the view.
 */

const BASE = import.meta.env.BASE_URL;

export interface RiderHandle {
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Record<string, THREE.AnimationAction>;
  /** Play a clip by name (ride, climb, dive, hover, turn_left, ...). */
  play: (name: string, fade?: number) => void;
  current: string;
}

export async function loadRider(): Promise<RiderHandle> {
  const loader = new GLTFLoader();
  const gltf = await loader.loadAsync(BASE + 'assets/models/witch.glb');

  const root = new THREE.Group();
  root.name = 'rider';
  root.add(gltf.scene);

  const mixer = new THREE.AnimationMixer(gltf.scene);
  const actions: Record<string, THREE.AnimationAction> = {};
  for (const clip of gltf.animations) {
    actions[clip.name] = mixer.clipAction(clip);
  }

  let current = '';
  const play = (name: string, fade = 0.25) => {
    const next = actions[name];
    if (!next || name === current) return;
    const prev = actions[current];
    next.reset().setEffectiveWeight(1).fadeIn(fade).play();
    if (prev) prev.fadeOut(fade);
    current = name;
  };

  // The witch model faces -Z; keep her upright and at the broom's scale.
  gltf.scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.frustumCulled = false;
      const m = mesh.material as THREE.Material | THREE.Material[];
      const list = Array.isArray(m) ? m : [m];
      for (const mat of list) {
        const std = mat as THREE.MeshStandardMaterial;
        if (std && std.map) std.map.colorSpace = THREE.SRGBColorSpace;
      }
    }
  });

  if (actions['ride']) {
    actions['ride'].play();
    current = 'ride';
  }

  return { root, mixer, actions, play, current };
}
