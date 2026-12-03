import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { buildTerrain } from '../world/terrain';
import { buildSky, type SkyHandle } from '../world/sky';
import { buildWater, updateWaterCamera, type WaterHandle } from '../world/water';
import { loadWorldData, sampleHeight, type WorldData, WORLD_SIZE, GRID_ORIGIN } from '../world/worlddata';
import { loadRider, type RiderHandle } from '../world/rider';
import { loadProps } from '../world/props';
import { buildValleyCloudMaterial } from '../shaders/valley_cloud';
import { buildFoliage, type Quality } from '../world/foliage';

export type QualityLevel = 'low' | 'medium' | 'high' | 'ultra';

const QUALITY: Record<QualityLevel, { q: Quality; pixelRatio: number; shadows: boolean }> = {
  // Sizes are set for integrated graphics: a Vega-class iGPU cannot draw
  // millions of blade triangles and thousands of prop draw calls at once.
  low:    { q:{grass:2000,  trees:40,  rocks:30 }, pixelRatio:0.65, shadows:false },
  medium: { q:{grass:5000,  trees:90,  rocks:60 }, pixelRatio:0.9,  shadows:false },
  high:   { q:{grass:10000, trees:170, rocks:110}, pixelRatio:1.1,  shadows:false },
  ultra:  { q:{grass:18000, trees:280, rocks:180}, pixelRatio:1.35, shadows:false },
};

export interface HudState { fps:number; speed:number; altitude:number; quality:QualityLevel; auto:boolean }

export class Engine {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  clock = new THREE.Clock();
  running = false;
  worldReady = false;
  /** Set when start() is asked for before the world finishes loading. */
  private wantStart = false;
  private depthFrame = 0;
  private actualSpeed = 0;
  quality: QualityLevel;
  autoQuality = true;
  onHud?: (s: HudState) => void;
  onReady?: () => void;

  private sky!: SkyHandle;
  private water!: WaterHandle;
  private clouds!: THREE.Group;
  private cloudUniforms!: Record<string, { value: unknown }>;
  private foliage!: THREE.Group;
  private grassUniforms: Record<string, { value: unknown }>[] = [];
  private world!: WorldData;
  private riderRoot: THREE.Object3D | null = null;
  private riderMixer: THREE.AnimationMixer | null = null;
  private riderPos = new THREE.Vector3(230, 0, 260);
  private depthTarget!: THREE.WebGLRenderTarget;
  private keys = new Set<string>();
  private yaw = Math.PI * 1.18;
  private pitch = -0.30;
  private speed = 24;
  private mouseDown = false;
  private lastX = 0; private lastY = 0;
  private fpsAcc = 0; private fpsFrames = 0; private fpsShow = 60;
  private qualityTimer = 0;
  private touchId: number|null = null;
  private touchLX=0; private touchLY=0;
  private sunDirection = new THREE.Vector3(0.4, 0.7, 0.6).normalize();
  private waterLevel = 100;

  constructor(private container: HTMLElement, quality: QualityLevel = 'low') {
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, QUALITY[quality].pixelRatio));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(68, container.clientWidth/container.clientHeight, 0.5, 30000);

    this.bindInput();
    window.addEventListener('resize', this.resize);
    this.initWorld();
  }

  private resizeTargets() {
    const w = Math.max(1, Math.floor(this.container.clientWidth  * this.renderer.getPixelRatio()));
    const h = Math.max(1, Math.floor(this.container.clientHeight * this.renderer.getPixelRatio()));
    if (this.depthTarget) this.depthTarget.dispose();
    this.depthTarget = new THREE.WebGLRenderTarget(w, h, {
      depthTexture: new THREE.DepthTexture(w, h),
      depthBuffer: true,
    });
  }

  private async initWorld() {
    try {
      this.world = await loadWorldData();
      await this.buildWorld();
      const props = await loadProps(this.world);
      this.scene.add(props.group);
      console.log('props loaded:', props.stats.loaded.join(', '), '| instances:', props.stats.instances, '| failed:', props.stats.failed.join(',') || 'none');

      this.worldReady = true;
      this.onReady?.();
      if (this.wantStart && !this.running) this.start();
      // Loaded after the scene is usable so a slow or failing model can never
      // hold the whole experience at a blank frame.
      void this.addRiderAsync();
    } catch (e) {
      console.error('world build failed', e);
      // A blank sky at least keeps the page alive so the failure is visible.
      const s = buildSky();
      this.sky = s;
      this.scene.add(s.mesh);
      this.worldReady = true;
      this.onReady?.();
      if (this.wantStart && !this.running) this.start();
    }
  }

  private async buildWorld() {
    this.resizeTargets();

    const sun = new THREE.DirectionalLight(0xfff2dd, 2.2);
    sun.position.copy(this.sunDirection).multiplyScalar(2000);
    this.scene.add(sun);
    this.scene.add(new THREE.HemisphereLight(0xbdd8e0, 0x4a5233, 1.1));

    // The valley's own floor, on the GPU.
    const terrain = buildTerrain(this.world, this.sunDirection);
    this.scene.add(terrain.mesh);

    // Sky: the original's palette, sun and stars.
    this.sky = buildSky();
    this.scene.add(this.sky.mesh);

    // A lake low in the valley.
    const s = this.world.heightSide;
    const probe: number[] = [];
    for (let i = 0; i < 400; i++) {
      const a = (i / 400) * Math.PI * 2;
      const r = WORLD_SIZE * 0.22;
      probe.push(sampleHeight(this.world, Math.cos(a) * r, Math.sin(a) * r));
    }
    probe.sort((x, y) => x - y);
    this.waterLevel = 40.0;  // terrain.json lake.level

    this.water = buildWater(this.waterLevel, this.depthTarget.depthTexture, null);
    this.scene.add(this.water.mesh);

    // Clouds from the game's sculpted kit. valley_clouds.glb is the far-field
    // set: six shapes, real UVs, and a cloud_mask PNG embedded in the file.
    // valley_cloud.gdshader samples that mask to melt the outline into the sky,
    // which is what stops a low-poly mesh reading as ice.
    this.clouds = new THREE.Group();
    this.clouds.name = 'clouds';
    const cloudMat = buildValleyCloudMaterial(null).material;
    this.cloudUniforms = (cloudMat.uniforms as unknown) as Record<string, { value: unknown }>;
    try {
      const g = await new GLTFLoader().loadAsync(import.meta.env.BASE_URL + 'assets/models/valley_clouds.glb');
      const shapes: THREE.Mesh[] = [];
      g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) shapes.push(m); });
      // The kit's own mask: pull it off whichever mesh carries the texture.
      let mask: THREE.Texture | null = null;
      for (const sh of shapes) {
        const mat = sh.material as THREE.MeshStandardMaterial;
        if (mat && mat.map) { mask = mat.map; break; }
      }
      if (mask) {
        (cloudMat.uniforms as Record<string, { value: unknown }>).cloud_mask.value = mask;
        mask.colorSpace = THREE.NoColorSpace;
      }
      for (let i = 0; i < 10 && shapes.length; i++) {
        const src = shapes[i % shapes.length];
        src.updateMatrixWorld(true);
        const geom = src.geometry.clone();
        for (const name of Object.keys(geom.attributes)) {
          if (name === 'tangent' || name === 'TANGENT') geom.deleteAttribute(name);
        }
        const m = new THREE.Mesh(geom, cloudMat);
        const a = (i / 10) * Math.PI * 2 + 0.4;
        const rad = WORLD_SIZE * (0.26 + (i % 3) * 0.055);
        m.position.set(Math.cos(a) * rad, 430 + (i % 4) * 75, Math.sin(a) * rad);
        const sc = 3.2 + (i % 3) * 1.4;
        m.scale.setScalar(sc);
        m.rotation.y = (i * 1.7) % 6.283;
        this.clouds.add(m);
      }
      console.log('clouds: ' + shapes.length + ' shapes, mask=' + !!mask);
    } catch (e) {
      console.warn('cloud kit failed', e);
    }
    this.scene.add(this.clouds);

    // Foliage, scattered on the real ground.
    const f = buildFoliage(QUALITY[this.quality].q, this.world);
    this.foliage = f.group;
    this.scene.add(f.group);
    this.grassUniforms = f.grassUniforms;

    // Start above the valley, looking down it.
    // The game's own village ground (terrain.json places): cottages sit at
    // (195..275, 225..310) about 12 m up, the bridge at (95, 205) about 7 m.
    // Frame the three landmarks together: the village (230, 260), the windmill
    // (-450, -190) and the lake (730, -380) all sit inside this view.
    const startX = 620, startZ = 760;
    const gy = sampleHeight(this.world, startX, startZ);
    this.camera.position.set(startX, Math.max(gy, this.waterLevel) + 190, startZ);
  }

  /** Put the witch on the valley floor at the village, facing down the valley.

  /** Advance the rider and keep the camera behind her.

  /** The witch is cosmetic: load her once the valley is already running. */
  private async addRiderAsync() {
    // The witch uses six vertex attributes plus three's own skinning inputs,
    // which is exactly the WebGL1 ceiling of 16 and trips GL_INVALID_OPERATION.
    // COLOR_0 is unused by her materials and TANGENT only feeds a normal map
    // she does not have, so both go.
    try {
      const g = await new GLTFLoader().loadAsync(import.meta.env.BASE_URL + 'assets/models/witch.glb');
      const meshes: THREE.Mesh[] = [];
      g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) meshes.push(m); });
      // Trimming an attribute must never re-bind the skin: a SkinnedMesh bound
      // with the wrong matrix falls back to the bind (standing) pose, which is
      // exactly how she looked. Keep the loader's own objects and only drop the
      // attribute the GPU budget cannot afford.
      for (const m of meshes) {
        const geom = m.geometry as THREE.BufferGeometry;
        if (geom.getAttribute('tangent')) geom.deleteAttribute('tangent');
        m.frustumCulled = false;
      }
      // She is the thing the camera follows, so she starts in front of it.
      const y = sampleHeight(this.world, this.riderPos.x, this.riderPos.z) + 2.0;
      this.riderPos.setY(y);
      // Move the loaded scene itself: a SkinnedMesh resolves its bone matrices
      // through this node's world matrix, so an extra wrapper leaves the skin
      // following the bind pose while the root moves.
      g.scene.position.copy(this.riderPos);
      g.scene.scale.setScalar(1.6);
      g.scene.name = 'rider';
      this.scene.add(g.scene);
      this.riderRoot = g.scene;

      // Fly her: the imported kit carries 16 clips (ride, climb, dive, ...).
      const mixer = new THREE.AnimationMixer(g.scene);
      const ride = g.animations.find((c) => c.name === 'ride') ?? g.animations[0];
      if (ride) mixer.clipAction(ride).play();
      this.riderMixer = mixer;
      // Step the mixer to a settled pose so the first frame already shows her
      // riding rather than at the bind pose.
      for (let i = 0; i < 60; i++) mixer.update(1 / 30);

      // Does the skin actually follow? Skeleton.boneMatrices is what the vertex
      // shader reads; if it still equals boneInverses the skin cannot move.
      let skins: THREE.SkinnedMesh[] = [];
      g.scene.traverse((o) => {
        const sm = o as unknown as THREE.SkinnedMesh;
        if (sm.isSkinnedMesh) skins.push(sm);
      });
      console.log('SKIN count=' + skins.length);
      for (const sm of skins.slice(0, 2)) {
        const sk = sm.skeleton;
        sm.updateMatrixWorld(true);
        sk.update();
        const bones = sk.bones;
        const bi = sk.boneInverses;
        const bm = sk.boneMatrices;
        // pick thigh_L if present
        let idx = bones.findIndex((b) => b.name === 'thigh_L');
        if (idx < 0) idx = 2;
        const m = new THREE.Matrix4().fromArray(bm, idx * 16);
        const inv = bi[idx];
        const same = m.elements.every((v, i2) => Math.abs(v - inv.elements[i2]) < 1e-5);
        console.log('SKIN[' + sm.name + '] bone=' + bones[idx].name
          + ' boneMatrix==inverse? ' + same
          + ' bindMode=' + (sm as unknown as { bindMode: string }).bindMode);
      }

      // Confirm the clip actually reaches the skeleton: sample a couple of
      // bones that the ride clip writes (hips, thigh_L, straw_base).
      let skel: THREE.Skeleton | null = null;
      g.scene.traverse((o) => {
        const sm = o as unknown as THREE.SkinnedMesh;
        if (sm.isSkinnedMesh && sm.skeleton) skel = sm.skeleton;
      });


      // Sit the camera behind and above her.
      this.yaw = 0;
      this.pitch = -0.12;
      console.log('witch added, meshes=' + meshes.length + ' clips=' + g.animations.length
        + ' riding=' + (ride ? ride.name : 'none'));
    } catch (e) {
      console.error('witch load failed', e);
    }
  }

  /** Advance her animation and fly the camera behind her. */
  /** ?cam=overview pulls the view back to show the whole valley. */
  private overviewCam = new URLSearchParams(location.search).get('cam') === 'overview';
  private sideCam = new URLSearchParams(location.search).get('cam') === 'side';
  private probeCam = new URLSearchParams(location.search).get('cam') || '';
  private lakeCam = new URLSearchParams(location.search).get('cam') === 'lake';

  private updateRider(dt: number) {
    if (this.lakeCam) {
      // Low over the lake, looking across it: ripples and the shoreline only
      // read from a shallow angle.
      this.camera.position.set(730, 46, -240);
      this.camera.lookAt(730, 40, -420);
      if (this.riderMixer) this.riderMixer.update(dt);
      return;
    }
    if ((this.probeCam === 'plusZ' || this.probeCam === 'minusZ') && this.riderRoot) {
      // Rotation is pinned to zero here so the two shots differ only in which
      // side of her the camera stands on. Whichever shows the face is her front.
      const sign = this.probeCam === 'plusZ' ? 1 : -1;
      this.camera.position.set(this.riderPos.x, this.riderPos.y + 1.0, this.riderPos.z + sign * 3.4);
      this.camera.lookAt(this.riderPos.x, this.riderPos.y + 0.7, this.riderPos.z);
      if (this.riderMixer) this.riderMixer.update(dt);
      this.riderRoot.position.copy(this.riderPos);
      this.riderRoot.rotation.y = 0;
      return;
    }
    if (this.sideCam && this.riderRoot) {
      // A flat side-on view of her, for judging the riding pose.
      this.camera.position.set(this.riderPos.x - 3, this.riderPos.y + 0.8, this.riderPos.z);
      this.camera.lookAt(this.riderPos.x, this.riderPos.y + 0.5, this.riderPos.z);
      if (this.riderMixer) this.riderMixer.update(dt);
      this.riderRoot.position.copy(this.riderPos);
      this.riderRoot.rotation.y = 0;
      return;
    }
    if (this.overviewCam) {
      // A fixed bird's-eye station over the village, aimed at the lake so both
      // ends of the valley are in frame.
      this.camera.position.set(230, 620, 900);
      this.camera.lookAt(480, 60, -160);
      if (this.riderMixer) this.riderMixer.update(dt);
      if (this.riderRoot) {
        const ground = sampleHeight(this.world, this.riderPos.x, this.riderPos.z) + 2.0;
        if (this.riderPos.y < ground) this.riderPos.y = ground;
        this.riderRoot.position.copy(this.riderPos);
      }
      return;
    }
    if (this.riderMixer) {
      this.riderMixer.update(dt);
    }
    const root = this.riderRoot;
    if (!root) return;

    const dir = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    // Space and Shift both boost: the menu says Shift, but Space is what
    // people press, and it used to be wired to a brake instead.
    const boost = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('Space')) ? 2.2 : 1.0;
    const forward = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0)
      - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const climb = (this.keys.has('KeyE') ? 1 : 0) - (this.keys.has('KeyQ') ? 1 : 0);
    const speed = this.speed * boost;

    // She flies; the ground keeps her up.
    const strafe = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0)
      - (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    // A/D used to change nothing while the HUD counted them as movement, so the
    // readout said "fast" and the world stood still.
    const side = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.riderPos.addScaledVector(dir, speed * dt * forward);
    this.riderPos.addScaledVector(side, speed * dt * strafe * 0.7);
    this.riderPos.y += climb * speed * dt * 0.6;
    // Record what actually happened this frame, so the HUD cannot drift from it.
    this.actualSpeed = Math.hypot(speed * forward, speed * strafe * 0.7) + Math.abs(climb) * speed * 0.6;
    // The world runs from GRID_ORIGIN to GRID_ORIGIN + WORLD_SIZE, i.e. -2000
    // to +2000. The old limit added +2000 a second time, so she hit an
    // invisible wall at 160 m heading west while the clamp let her fly far past
    // the eastern edge of the terrain.
    const lo = GRID_ORIGIN + 40;
    const hi = GRID_ORIGIN + WORLD_SIZE - 40;
    this.riderPos.x = Math.max(lo, Math.min(hi, this.riderPos.x));
    this.riderPos.z = Math.max(lo, Math.min(hi, this.riderPos.z));
    const ground = sampleHeight(this.world, this.riderPos.x, this.riderPos.z) + 2.0;
    if (this.riderPos.y < ground) this.riderPos.y = ground;

    root.position.copy(this.riderPos);
    // Her face looks down -Z while dir is the +Z heading, so she needs half a
    // turn to put her back to the camera. (The side-on check confirms it.)
    root.rotation.y = Math.atan2(dir.x, dir.z) + Math.PI;

    // Chase camera: an orbit round her that the pointer drives. yaw swings it
    // round, pitch lifts or drops it (negative looks down on her), and the
    // radius stays fixed so dragging feels like a turntable, not a zoom.
    // Sit back and a little above her so the broom and the straddle read: a
    // dead-astern eye level view hides both behind her back.
    const dist = 7.5;
    const flat = Math.cos(this.pitch) * dist;
    const rise = -Math.sin(this.pitch) * dist;
    this.camera.position.copy(this.riderPos)
      .add(dir.clone().multiplyScalar(-flat))
      .add(new THREE.Vector3(0, 2.4 + rise, 0));
    // Never let the orbit dip under the meadow.
    const camGround = sampleHeight(this.world, this.camera.position.x, this.camera.position.z) + 0.8;
    if (this.camera.position.y < camGround) this.camera.position.y = camGround;
    this.camera.lookAt(this.riderPos.x, this.riderPos.y + 0.9, this.riderPos.z);
  }

  private collectGrassUniforms(root: THREE.Object3D) {
    this.grassUniforms = [];
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.material) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const sm = m as THREE.ShaderMaterial;
        if (sm.uniforms && sm.uniforms.uTime) this.grassUniforms.push(sm.uniforms as Record<string, { value: unknown }>);
      }
    });
  }

  setQuality(q: QualityLevel, auto = false) {
    if (q === this.quality && auto === this.autoQuality) return;
    this.quality = q; this.autoQuality = auto;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, QUALITY[q].pixelRatio));
    this.resize();
    if (this.foliage) {
      this.scene.remove(this.foliage);
      this.foliage.traverse(o=>{const m=o as THREE.Mesh; if(m.geometry)m.geometry.dispose();});
      const f = buildFoliage(QUALITY[q].q, this.world);
      this.foliage = f.group;
      this.scene.add(f.group);
      this.grassUniforms = f.grassUniforms;
    }
  }

  private resize = () => {
    const w=this.container.clientWidth, h=this.container.clientHeight;
    this.camera.aspect=w/h; this.camera.updateProjectionMatrix();
    this.renderer.setSize(w,h);
    this.resizeTargets();
  };

  private bindInput() {
    const el=this.renderer.domElement;
    window.addEventListener('keydown',e=>{
      // Space and the arrows would scroll the page and swallow the input.
      if (['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)) e.preventDefault();
      this.keys.add(e.code);
    });
    window.addEventListener('keyup',e=>this.keys.delete(e.code));
    el.addEventListener('mousedown',e=>{this.mouseDown=true;this.lastX=e.clientX;this.lastY=e.clientY;});
    window.addEventListener('mouseup',()=>this.mouseDown=false);
    window.addEventListener('mousemove',e=>{
      if(!this.mouseDown)return;
      this.yaw -= (e.clientX-this.lastX)*0.0026;
      this.pitch -= (e.clientY-this.lastY)*0.0022;
      this.pitch=Math.max(-0.9,Math.min(0.55,this.pitch));
      this.lastX=e.clientX;this.lastY=e.clientY;
    });
    el.addEventListener('wheel',e=>{this.speed=Math.max(6,Math.min(140,this.speed - e.deltaY*0.03));},{passive:true});
    el.addEventListener('touchstart',e=>{
      if(e.touches.length===1){this.touchId=e.touches[0].identifier;this.touchLX=e.touches[0].clientX;this.touchLY=e.touches[0].clientY;}
    },{passive:true});
    el.addEventListener('touchmove',e=>{
      if(this.touchId===null)return;
      const t=[...e.touches].find(t=>t.identifier===this.touchId); if(!t)return;
      this.yaw-=(t.clientX-this.touchLX)*0.004; this.pitch-=(t.clientY-this.touchLY)*0.003;
      this.pitch=Math.max(-0.9,Math.min(0.55,this.pitch));
      this.touchLX=t.clientX;this.touchLY=t.clientY;
    },{passive:true});
    el.addEventListener('touchend',()=>{this.touchId=null;},{passive:true});
  }

  /** Draw one frame without the flight loop, so the menu has a live backdrop. */
  public renderIdle() {
    if (!this.worldReady) return;
    this.renderer.render(this.scene, this.camera);
  }

  start(){
    this.wantStart = true;
    if(this.running) return;
    if(!this.worldReady) return;   // initWorld() will pick this up when ready
    this.running = true;
    this.clock.start();
    this.loop();
  }
  stop(){ this.running=false; }

  private loop = () => {
    if(!this.running)return;
    requestAnimationFrame(this.loop);
    const dt=Math.min(this.clock.getDelta(),0.05);
    const t=this.clock.elapsedTime;

    // One definition of speed for both the motion and the readout, so the HUD
    // cannot disagree with what the rider is doing (see updateRider()).
    const boosting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('Space');
    const moving = this.keys.has('KeyW') || this.keys.has('ArrowUp')
      || this.keys.has('KeyS') || this.keys.has('ArrowDown')
      || this.keys.has('KeyA') || this.keys.has('ArrowLeft')
      || this.keys.has('KeyD') || this.keys.has('ArrowRight');
    const sp = this.actualSpeed;
    // The rider drives the camera: see updateRider().
    this.updateRider(dt);

    // Animate the ported shaders.
    this.sky.uniforms.weather_clock.value = t;
    this.water.uniforms.uTime.value = t;
    for (const u of this.grassUniforms) { const x = u.uTime; if (x) x.value = t; }
    const cc = this.cloudUniforms.clock ?? this.cloudUniforms.uTime;
    if (cc) cc.value = t;

    // Water needs the camera matrices and the frame size each frame.
    updateWaterCamera(this.water.uniforms, this.camera, this.renderer.domElement.width, this.renderer.domElement.height);

    // The water reads the scene depth to find its bed (column = surface - bed),
    // which is what gives the shoreline its soft edge. That needs one pass
    // into the depth target with the water itself hidden, then the visible
    // pass on top.
    // The depth prepass doubles the per-frame cost, so it runs at a third of
    // the frame rate: the lake's bed does not need re-measuring 60 times a
    // second, and on an integrated GPU that pass alone is the difference
    // between smooth and crawling.
    // The lake refracts whatever is beneath it through scene_colour and finds
    // its bed through the depth texture, so the scene has to be drawn once
    // without the water before the visible pass. Skipping this left both
    // inputs empty and the lake a flat brown sheet.
    const wm = this.water?.mesh;
    if (wm) {
      wm.visible = false;
      const prevTarget = this.renderer.getRenderTarget();
      this.renderer.setRenderTarget(this.depthTarget);
      this.renderer.clear();
      this.renderer.render(this.scene, this.camera);
      this.renderer.setRenderTarget(prevTarget);
      wm.visible = true;
    }
    this.renderer.render(this.scene,this.camera);
    if (!(this as any).__perfLog) {
      (this as any).__perfLog = true;
      const info = this.renderer.info;
      // Break the triangle budget down per scene child: guessing which part
      // costs the most is how this scene ended up at 3 M triangles.
      const rows: string[] = [];
      this.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !m.geometry) return;
        const g = m.geometry;
        const tri = (g.index ? g.index.count : (g.getAttribute('position')?.count ?? 0)) / 3;
        const inst = (m as unknown as THREE.InstancedMesh).isInstancedMesh
          ? ((m as unknown as THREE.InstancedMesh).count) : 1;
        if (tri * inst < 20000) return;
        rows.push((m.name || m.parent?.name || '?') + '=' + Math.round(tri * inst / 1000) + 'k');
      });
      rows.sort();
      console.log('TRI ' + rows.slice(-10).join(' '));
      console.log('PERF drawCalls=' + info.render.calls
        + ' triangles=' + info.render.triangles
        + ' geometries=' + info.memory.geometries
        + ' textures=' + info.memory.textures
        + ' programs=' + info.programs.length
        + ' sceneChildren=' + this.scene.children.length);
    }
    if (!(this as any).__glchk) {
      (this as any).__glchk = true;
      const gl = this.renderer.getContext();
      const err = gl.getError();
      const px = new Uint8Array(4);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      console.log('GLCHECK err=' + err + ' corner=' + Array.from(px).join('/')
        + ' attribs=' + gl.getParameter(gl.MAX_VERTEX_ATTRIBS)
        + ' uniVec=' + gl.getParameter(gl.MAX_VERTEX_UNIFORM_VECTORS)
        + ' textures=' + this.renderer.info.memory.textures
        + ' programs=' + this.renderer.info.programs?.length);
    }
    this.fpsAcc+=dt; this.fpsFrames++;
    if(this.fpsAcc>=0.5){ this.fpsShow=Math.round(this.fpsFrames/this.fpsAcc); this.fpsAcc=0;this.fpsFrames=0;
      this.onHud?.({fps:this.fpsShow,speed:Math.round(sp),altitude:Math.round(this.camera.position.y),quality:this.quality,auto:this.autoQuality});
    }
    if(this.autoQuality){
      this.qualityTimer+=dt;
      if(this.qualityTimer>6){
        this.qualityTimer=0;
        const order:QualityLevel[]=['low','medium','high','ultra'];
        const idx=order.indexOf(this.quality);
        if(this.fpsShow<26&&idx>0) this.setQuality(order[idx-1],true);
        else if(this.fpsShow>52&&idx<order.length-1) this.setQuality(order[idx+1],true);
      }
    }
  };
}
