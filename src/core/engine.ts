import * as THREE from 'three';
import { makeTerrain } from '../world/terrain';
import { buildFoliage, type Quality } from '../world/foliage';
import { buildSky, buildClouds } from '../world/sky';
import { buildWater } from '../world/water';
import { heightAt } from '../world/height';

export type QualityLevel = 'low' | 'medium' | 'high' | 'ultra';

const QUALITY: Record<QualityLevel, { q: Quality; pixelRatio: number; shadows: boolean }> = {
  low:    { q:{grass:14000, trees:180, rocks:120}, pixelRatio:0.75, shadows:false },
  medium: { q:{grass:32000, trees:420, rocks:260}, pixelRatio:1.0,  shadows:false },
  high:   { q:{grass:60000,trees:820, rocks:480}, pixelRatio:1.5,  shadows:true  },
  ultra:  { q:{grass:100000,trees:1400,rocks:760}, pixelRatio:2.0,  shadows:true  },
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

  private grassMat!: THREE.ShaderMaterial;
  private skyMat!: THREE.ShaderMaterial;
  private cloudMat!: THREE.ShaderMaterial;
  private waterMat!: THREE.ShaderMaterial;
  private clouds!: THREE.Group;
  private foliage!: THREE.Group;
  private keys = new Set<string>();
  private yaw = Math.PI * 0.25;
  private pitch = -0.06;
  private speed = 24;
  private velY = 0;
  private mouseDown = false;
  private lastX = 0; private lastY = 0;
  private fpsAcc = 0; private fpsFrames = 0; private fpsShow = 60;
  private qualityTimer = 0;
  private touchId: number|null = null;
  private touchLX=0; private touchLY=0;

  constructor(private container: HTMLElement, quality: QualityLevel = 'high') {
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, QUALITY[quality].pixelRatio));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(68, container.clientWidth/container.clientHeight, 0.5, 3000);
    this.camera.position.set(0, 0, 120);
    this.scene.fog = new THREE.FogExp2(0x9fb6b8, 0.0016);

    this.bindInput();
    window.addEventListener('resize', this.resize);
    this.initWorld();
  }

  private initWorld() {
    this.buildWorld();
    this.camera.position.y = Math.max(heightAt(0, 120), this.waterLevel) + 24;
    this.worldReady = true;
  }

  private waterLevel = -18;

  private buildWorld() {
    const sun = new THREE.DirectionalLight(0xfff0d0, 2.1);
    sun.position.set(120, 180, 100);
    this.scene.add(sun);
    this.scene.add(new THREE.HemisphereLight(0xbdd8e0, 0x4a5233, 1.35));

    const loader = new THREE.TextureLoader();
    const painting = loader.load(import.meta.env.BASE_URL + 'assets/original/title_far.webp');
    painting.colorSpace = THREE.SRGBColorSpace;
    // Sample the world to place the waterline under most of the ground.
    const samples: number[] = [];
    for (let gx = -8; gx <= 8; gx++) for (let gz = -8; gz <= 8; gz++) {
      samples.push(heightAt(gx * 40, gz * 40));
    }
    samples.sort((a, b) => a - b);
    this.waterLevel = samples[Math.floor(samples.length * 0.12)] - 2.0;

    const sky = buildSky(painting);
    this.skyMat = sky.material as THREE.ShaderMaterial;
    this.scene.add(sky);
    const mask = loader.load(import.meta.env.BASE_URL + 'assets/original/mask_1024.webp');
    mask.colorSpace = THREE.SRGBColorSpace;
    this.scene.add(makeTerrain(mask));

    const water = buildWater(this.waterLevel);
    this.waterMat = water.material as THREE.ShaderMaterial;
    this.scene.add(water);

    const clouds = buildClouds();
    this.clouds = clouds;
    this.cloudMat = (clouds.children[0] as THREE.Mesh).material as THREE.ShaderMaterial;
    this.scene.add(clouds);

    const f = buildFoliage(QUALITY[this.quality].q);
    this.foliage = f.group; this.grassMat = f.grassMat;
    this.scene.add(f.group);
  }

  setQuality(q: QualityLevel, auto = false) {
    if (q === this.quality && auto === this.autoQuality) return;
    this.quality = q; this.autoQuality = auto;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, QUALITY[q].pixelRatio));
    this.resize();
    // rebuild foliage density
    this.scene.remove(this.foliage);
    this.foliage.traverse(o=>{const m=o as THREE.Mesh; if(m.geometry)m.geometry.dispose();});
    const f = buildFoliage(QUALITY[q].q);
    this.foliage = f.group; this.grassMat = f.grassMat;
    this.scene.add(f.group);
  }

  private resize = () => {
    const w=this.container.clientWidth, h=this.container.clientHeight;
    this.camera.aspect=w/h; this.camera.updateProjectionMatrix();
    this.renderer.setSize(w,h);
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

    // flight dynamics
    const boost=this.keys.has('ShiftLeft')?2.0:1.0;
    const brake=this.keys.has('Space')?0.25:1.0;
    const forward=(this.keys.has('KeyW')||this.keys.has('ArrowUp')?1:0)-(this.keys.has('KeyS')||this.keys.has('ArrowDown')?1:0);
    const strafe=(this.keys.has('KeyD')||this.keys.has('ArrowRight')?1:0)-(this.keys.has('KeyA')||this.keys.has('ArrowLeft')?1:0);
    const sp=this.speed*boost*brake;
    const dir=new THREE.Vector3(Math.sin(this.yaw)*Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw)*Math.cos(this.pitch));
    const right=new THREE.Vector3(Math.cos(this.yaw),0,-Math.sin(this.yaw));
    this.camera.position.addScaledVector(dir, sp*dt*forward);
    this.camera.position.addScaledVector(right, sp*dt*strafe*0.7);
    // gentle auto-forward when nothing pressed? no — user flies
    const climb=(this.keys.has('KeyE')?1:0)-(this.keys.has('KeyQ')?1:0);
    this.camera.position.y+=climb*sp*dt*0.6;
    // keep above terrain
    const groundY = heightAt(this.camera.position.x, this.camera.position.z) + 3.0;
    if(this.camera.position.y < groundY) this.camera.position.y = groundY;
    this.camera.lookAt(this.camera.position.clone().add(dir));

    // animate shaders
    this.grassMat.uniforms.uTime.value=t;
    this.skyMat.uniforms.uTime.value=t;
    this.waterMat.uniforms.uTime.value=t;
    this.cloudMat.uniforms.uTime.value=t;
    this.clouds.children.forEach((c,i)=>{c.rotation.y+=dt*0.002*(i%2?1:-1);});

    this.renderer.render(this.scene,this.camera);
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