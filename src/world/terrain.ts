import * as THREE from 'three';
import { HEIGHT, NOISE } from '../shaders/painterly';
import { terrainHeight } from '../shaders/noise';

const SIZE = 900;
const SEG = 224;

export function makeTerrain(groundMask?: THREE.Texture, heights?: Uint8Array): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    let h = terrainHeight(x, z);
    if (heights && heights.length === 512*512) {
      // Sample the original baked height map (R channel) over the world footprint.
      const u = Math.min(1, Math.max(0, (x / SIZE) + 0.5));
      const v = Math.min(1, Math.max(0, (z / SIZE) + 0.5));
      const px = Math.min(511, Math.floor(u * 512));
      const py = Math.min(511, Math.floor(v * 512));
      const hv = heights[py * 512 + px] / 255;
      // Blend original layout (60%) with procedural detail (40%).
      h = (hv - 0.5) * 120 * 0.6 + h * 0.4;
    }
    pos.setY(i, h);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();

  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uSun: { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() },
      uMask: { value: groundMask ?? null }, uHasMask: { value: groundMask ? 1 : 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vWorld; varying vec3 vNormal;
      ${NOISE}
      ${HEIGHT}
      void main(){
        vec3 p = position;
        vWorld = p;
        float e = 1.6;
        float hx = terrainHeight(vec2(p.x+e,p.z))-terrainHeight(vec2(p.x-e,p.z));
        float hz = terrainHeight(vec2(p.x,p.z+e))-terrainHeight(vec2(p.x,p.z-e));
        vNormal = normalize(vec3(-hx, 2.0*e, -hz));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uSun; uniform sampler2D uMask; uniform int uHasMask;
      varying vec3 vWorld; varying vec3 vNormal;
      ${NOISE}
      void main(){
        vec3 n = normalize(vNormal);
        float slope = 1.0 - n.y;
        float ptch = fbm(vWorld.xz*0.03);
        float fine = fbm(vWorld.xz*0.22);
        // Palette from the original Bloomwind valley_ground.gdshader (artist-tuned).
        vec3 grass_deep=vec3(0.343,0.526,0.285), grass_mid=vec3(0.453,0.625,0.303);
        vec3 grass_top=vec3(0.574,0.706,0.336), grass_lime=vec3(0.664,0.764,0.412);
        vec3 grass_sage=vec3(0.542,0.660,0.455);
        vec3 meadow = mix(grass_deep, grass_mid, ptch);
        meadow = mix(meadow, grass_top, smoothstep(0.4,0.85,fine));
        meadow = mix(meadow, grass_lime, smoothstep(0.62,0.95,ptch)*0.45);
        meadow = mix(meadow, grass_sage, smoothstep(0.5,0.9,fbm(vWorld.xz*0.02))*0.35);
        vec3 earth = mix(vec3(0.7,0.6,0.5), vec3(0.86,0.8,0.64), fine);
        vec3 rock = mix(vec3(0.63,0.58,0.63), vec3(0.46,0.46,0.66), ptch);
        float rockMix = smoothstep(0.30,0.62,slope + fbm(vWorld.xz*0.012)*0.25);
        vec3 col = mix(meadow, rock, rockMix);
        float snowLine = smoothstep(70.0,105.0,vWorld.y) * smoothstep(0.25,0.5,slope);
        col = mix(col, vec3(0.93,0.94,0.97), snowLine*0.8);
        if(uHasMask==1){
          vec2 muv = fract(vWorld.xz/300.0 + 0.5);
          vec3 gm = texture2D(uMask, muv).rgb;
          float grassAmt = smoothstep(0.15,0.85,gm.r);
          col = mix(earth, col, grassAmt);
          // flower speckles from the mask's green channel, in the original's pink/lilac/white
          vec3 flowerCol = mix(vec3(0.87,0.65,0.71), vec3(0.73,0.67,0.85), gm.b);
          float flower = smoothstep(0.62,0.92,gm.g)*0.5;
          col = mix(col, flowerCol, flower);
        }
        float path = smoothstep(0.06,0.0,abs(vWorld.x + sin(vWorld.z*0.006)*38.0) - (2.0+ptch*3.0));
        col = mix(col, earth, path*0.72);
        float diff = clamp(dot(n,uSun)*0.5+0.55,0.0,1.0);
        col *= diff;
        col = mix(col*vec3(0.72,0.82,0.86), col*vec3(1.12,1.06,0.92), smoothstep(0.25,0.9,diff));
        float d = length(vWorld.xz - cameraPosition.xz);
        col = mix(col, vec3(0.66,0.76,0.78), smoothstep(180.0, 620.0, d)*0.86);
        gl_FragColor = vec4(col,1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'terrain';
  mesh.frustumCulled = false;
  return mesh;
}