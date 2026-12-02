import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { buildTerrain } from '../world/terrain';
import { buildSky, type SkyHandle } from '../world/sky';
import { buildWater, updateWaterCamera, type WaterHandle } from '../world/water';
import { loadWorldData, sampleHeight, type WorldData, WORLD_SIZE } from '../world/worlddata';
import { loadRider, type RiderHandle } from '../world/rider';
import { loadProps } from '../world/props';
import { buildMeadowCloudMaterial } from '../shaders/meadow_cloud';
import { buildFoliage, type Quality } from '../world/foliage';

export type QualityLevel = 'low' | 'medium' | 'high' | 'ultra';

const QUALITY: Record<QualityLevel, { q: Quality; pixelRatio: number; shadows: boolean }> = {
  low:    { q:{grass:8000,  trees:120, rocks:80 }, pixelRatio:0.75, shadows:false },
  medium: { q:{grass:20000, trees:300, rocks:180}, pixelRatio:1.0,  shadows:false },
  high:   { q:{grass:40000, trees:600, rocks:360}, pixelRatio:1.5,  shadows:true  },
  ultra:  { q:{grass:70000, trees:1000,rocks:600}, pixelRatio:2.0,  shadows:true  },
};

export interface HudState { fps:number; speed:number; altitude:number; quality:QualityLevel; auto:boolean }

export class Engine {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  clock = new THREE.Clock();
  running = false;
  worldReady = false;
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
  private rider!: RiderHandle;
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

  constructor(private container: HTMLElement, quality: QualityLevel = 'high') {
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
      this.buildWorld();
      const props = await loadProps(this.world);
      this.scene.add(props.group);
      console.log('props loaded:', props.stats.loaded.join(', '), '| instances:', props.stats.instances, '| failed:', props.stats.failed.join(',') || 'none');

      this.worldReady = true;
      this.onReady?.();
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
    }
  }

  private buildWorld() {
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

    // Clouds from the ported meadow_cloud shader, far out on the horizon.
    this.clouds = new THREE.Group();
    const mask = new THREE.DataTexture(new Uint8Array([255,255,255,255]), 1, 1, THREE.RGBAFormat);
    mask.needsUpdate = true;
    const cloudMat = buildMeadowCloudMaterial().material;
    this.cloudUniforms = (cloudMat.uniforms as unknown) as Record<string, { value: unknown }>;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + 0.3;
      const rad = WORLD_SIZE * (0.32 + (i % 3) * 0.06);
      const geo = new THREE.IcosahedronGeometry(1, 2);
      const m = new THREE.Mesh(geo, cloudMat);
      m.position.set(Math.cos(a) * rad, 620 + (i % 5) * 90, Math.sin(a) * rad);
      const sc = 180 + (i % 4) * 90;
      m.scale.set(sc * 1.6, sc * 0.7, sc);
      m.frustumCulled = false;
      this.clouds.add(m);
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

  /** Put the witch on the valley floor at the village, facing down the valley. */
  private placeRider() {
    if (!this.rider) return;
    this.scene.add(this.rider.root);
    const x = 230, z = 260;
    const y = sampleHeight(this.world, x, z) + 2.2;
    this.rider.root.position.set(x, y, z);
    this.rider.root.rotation.y = Math.PI * 0.75;
    this.camera.position.set(x + 10, y + 5, z + 10);
  }

  /** Advance the rider and keep the camera behind her. */
  private updateRider(dt: number) {
    if (!this.rider) return;
    this.rider.mixer.update(dt);
    const p = this.rider.root.position;
    if (!(this as any).__diag) {
      (this as any).__diag = true;
      const d = document.createElement('pre');
      d.id = 'diag';
      d.textContent = 'rider=' + p.x.toFixed(1) + ',' + p.y.toFixed(1) + ',' + p.z.toFixed(1)
        + ' ground=' + sampleHeight(this.world, p.x, p.z).toFixed(1)
        + ' cam=' + this.camera.position.x.toFixed(1) + ',' + this.camera.position.y.toFixed(1) + ',' + this.camera.position.z.toFixed(1);
      d.style.cssText = 'position:fixed;top:0;left:0;z-index:9999;background:#000c;color:#0f0;font:12px monospace;padding:4px';
      document.body.appendChild(d);
    }
    const dir = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.camera.position.copy(p).addScaledVector(dir, -11).add(new THREE.Vector3(0, 4.5, 0));
    this.camera.lookAt(p.x, p.y + 1.2, p.z);
    const gy = sampleHeight(this.world, p.x, p.z) + 2.2;
    if (Math.abs(p.y - gy) < 40) p.y += (gy - p.y) * Math.min(1, dt * 4);
  }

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
      for (const m of meshes) {
        const geom = m.geometry as THREE.BufferGeometry;
        if (geom.getAttribute('tangent')) geom.deleteAttribute('tangent');
        if (geom.getAttribute('color')) geom.deleteAttribute('color');
        m.frustumCulled = false;
        if ((m as unknown as { isSkinnedMesh?: boolean }).isSkinnedMesh) {
        const old = m as unknown as THREE.SkinnedMesh;
        const skinned = new THREE.SkinnedMesh(geom, old.material);
        skinned.bind(old.skeleton, old.bindMatrix);
        skinned.frustumCulled = false;
        if (old.parent) { old.parent.add(skinned); old.parent.remove(old); }
        }
      }
      const y = sampleHeight(this.world, 460, 420) + 1.0;
      g.scene.position.set(460, y, 420);
      g.scene.scale.setScalar(6);
      this.scene.add(g.scene);
      console.log('witch added, meshes=' + meshes.length + ' clips=' + g.animations.length);
    } catch (e) {
      console.error('witch load failed', e);
    }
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
    window.addEventListener('keydown',e=>this.keys.add(e.code));
    window.addEventListener('keyup',e=>this.keys.delete(e.code));
    el.addEventListener('mousedown',e=>{this.mouseDown=true;this.lastX=e.clientX;this.lastY=e.clientY;});
    window.addEventListener('mouseup',()=>this.mouseDown=false);
    window.addEventListener('mousemove',e=>{
      if(!this.mouseDown)return;
      this.yaw -= (e.clientX-this.lastX)*0.0026;
      this.pitch -= (e.clientY-this.lastY)*0.0022;
      this.pitch=Math.max(-1.1,Math.min(1.1,this.pitch));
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
      this.pitch=Math.max(-1.1,Math.min(1.1,this.pitch));
      this.touchLX=t.clientX;this.touchLY=t.clientY;
    },{passive:true});
    el.addEventListener('touchend',()=>{this.touchId=null;},{passive:true});
  }

  start(){ if(this.running||!this.worldReady)return; this.running=true; this.clock.start(); this.loop(); }
  stop(){ this.running=false; }

  private loop = () => {
    if(!this.running)return;
    requestAnimationFrame(this.loop);
    const dt=Math.min(this.clock.getDelta(),0.05);
    const t=this.clock.elapsedTime;

    const boost=this.keys.has('ShiftLeft')?2.0:1.0;
    const brake=this.keys.has('Space')?0.25:1.0;
    const forward=(this.keys.has('KeyW')||this.keys.has('ArrowUp')?1:0)-(this.keys.has('KeyS')||this.keys.has('ArrowDown')?1:0);
    const strafe=(this.keys.has('KeyD')||this.keys.has('ArrowRight')?1:0)-(this.keys.has('KeyA')||this.keys.has('ArrowLeft')?1:0);
    const sp=this.speed*boost*brake;
    const dir=new THREE.Vector3(Math.sin(this.yaw)*Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw)*Math.cos(this.pitch));
    const right=new THREE.Vector3(Math.cos(this.yaw),0,-Math.sin(this.yaw));
    this.camera.position.addScaledVector(dir, sp*dt*forward);
    this.camera.position.addScaledVector(right, sp*dt*strafe*0.7);
    const climb=(this.keys.has('KeyE')?1:0)-(this.keys.has('KeyQ')?1:0);
    this.camera.position.y+=climb*sp*dt*0.6;

    // Keep above the baked ground and inside the world.
    const lim = WORLD_SIZE * 0.46;
    this.camera.position.x = Math.max(-lim, Math.min(lim, this.camera.position.x));
    this.camera.position.z = Math.max(-lim, Math.min(lim, this.camera.position.z));
    if (this.world) {
      const gy = sampleHeight(this.world, this.camera.position.x, this.camera.position.z) + 4.0;
      if(this.camera.position.y < gy) this.camera.position.y = gy;
    }
    if (this.rider) {
      const p = this.rider.root.position;
      p.addScaledVector(dir, sp * dt * forward);
      p.addScaledVector(right, sp * dt * strafe * 0.7);
      p.y += climb * sp * dt * 0.6;
      const gy = sampleHeight(this.world, p.x, p.z) + 2.2;
      if (p.y < gy) p.y = gy;
      // Face where she flies.
      this.rider.root.rotation.y = Math.atan2(dir.x, dir.z);
      if (forward > 0) this.rider.play(climb > 0 ? "climb" : (climb < 0 ? "dive" : "ride"));
      else if (strafe !== 0) this.rider.play(strafe > 0 ? "turn_right" : "turn_left");
      else this.rider.play("hover");
    }
    this.updateRider(dt);

    // Animate the ported shaders.
    this.sky.uniforms.weather_clock.value = t;
    this.water.uniforms.uTime.value = t;
    for (const u of this.grassUniforms) { const x = u.uTime; if (x) x.value = t; }
    const cc = this.cloudUniforms.clock ?? this.cloudUniforms.uTime;
    if (cc) cc.value = t;

    // Water needs the camera matrices and the frame size each frame.
    updateWaterCamera(this.water.uniforms, this.camera, this.renderer.domElement.width, this.renderer.domElement.height);

    this.renderer.render(this.scene,this.camera);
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
        if(this.fpsShow<42&&idx>0) this.setQuality(order[idx-1],true);
        else if(this.fpsShow>58&&idx<order.length-1) this.setQuality(order[idx+1],true);
      }
    }
  };
}
