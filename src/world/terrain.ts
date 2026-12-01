import * as THREE from 'three';
import { HEIGHT, NOISE } from '../shaders/painterly';
import { terrainHeight } from '../shaders/noise';

const SIZE = 900;
const SEG = 224;

export function makeTerrain(): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    pos.setY(i, terrainHeight(x, z));
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();

  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uSun: { value: new THREE.Vector3(0.55, 0.72, 0.42).normalize() } },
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
      uniform float uTime; uniform vec3 uSun;
      varying vec3 vWorld; varying vec3 vNormal;
      ${NOISE}
      void main(){
        vec3 n = normalize(vNormal);
        float slope = 1.0 - n.y;
        float ptch = fbm(vWorld.xz*0.03);
        float fine = fbm(vWorld.xz*0.22);
        vec3 grass = mix(vec3(0.20,0.33,0.22), vec3(0.40,0.50,0.29), ptch);
        vec3 meadow = mix(grass, vec3(0.55,0.56,0.32), fine*0.45);
        vec3 earth = mix(vec3(0.34,0.27,0.20), vec3(0.46,0.38,0.27), fine);
        vec3 rock = mix(vec3(0.34,0.36,0.35), vec3(0.49,0.48,0.43), ptch);
        float rockMix = smoothstep(0.28,0.62,slope + fbm(vWorld.xz*0.012)*0.25);
        vec3 col = mix(meadow, rock, rockMix);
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