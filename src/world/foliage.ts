import * as THREE from 'three';
import { heightAt } from './height';

export interface Quality { grass: number; trees: number; rocks: number }

function rng(seed:number){ let s=seed>>>0; return ()=>{ s=(s*1664525+1013904223)>>>0; return s/4294967296; }; }

function makeBladeGeometry(): THREE.BufferGeometry {
  // A tuft of 5 thin, curved grass blades. Each blade is a narrow tapered quad
  // strip (wide at the root, pointed at the tip) with a slight arc, so clumps
  // read as grass rather than as small cones.
  const pos:number[]=[]; const uvs:number[]=[]; const idx:number[]=[];
  const BLADES=5, SEGS=3;
  for(let b=0;b<BLADES;b++){
    const a=(b/BLADES)*Math.PI*2 + 0.7;
    const lean=0.22+Math.random()*0.16;
    const height=0.85+Math.random()*0.45;
    const rootW=0.05+Math.random()*0.02;
    const dx=Math.cos(a), dz=Math.sin(a);
    const base=pos.length/3;
    for(let s=0;s<=SEGS;s++){
      const t=s/SEGS;
      const w=rootW*(1-t)*(1-t*0.5);
      const arc=lean*t*t;
      const cx=dx*arc, cz=dz*arc, cy=height*t;
      // perpendicular in ground plane
      const px=-dz*w, pz=dx*w;
      pos.push(cx-px,cy,cz-pz, cx+px,cy,cz+pz);
      uvs.push(0,t, 1,t);
    }
    for(let s=0;s<SEGS;s++){
      const i0=base+s*2;
      idx.push(i0,i0+1,i0+2, i0+2,i0+1,i0+3);
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function makeGrassMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms:{ uTime:{value:0}, uWind:{value:new THREE.Vector2(1,0.4)} },
    side:THREE.DoubleSide,
    vertexShader:/* glsl */`
      uniform float uTime; uniform vec2 uWind;
      varying float vH; varying float vTint; varying float vFog; varying float vGust;
      void main(){
        vec3 p = position;
        float ph = instanceMatrix[3].x*1.9 + instanceMatrix[3].z*1.3;
        float tint = fract(ph*0.13);
        // Original Bloomwind wind model: directional bend + two-frequency flutter.
        vec2 windWay = normalize(uWind + vec2(0.0001));
        float push = sin(uTime*(2.1 + tint*1.4) + ph)*0.07;
        push += sin(uTime*1.7 + ph*1.3)*0.035;
        vec2 bend = windWay*0.45 + windWay*push;
        p.x += bend.x * p.y;
        p.z += bend.y * p.y;
        vec4 world = modelMatrix * instanceMatrix * vec4(p,1.0);
        vH = uv.y;
        vTint = tint;
        vGust = sin(world.x*0.02 + world.z*0.015 - uTime*0.9)*0.5+0.5;
        vFog = length(world.xz - cameraPosition.xz);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader:/* glsl */`
      varying float vH; varying float vTint; varying float vFog; varying float vGust;
      void main(){
        vec3 root = vec3(0.335,0.515,0.305);
        vec3 body = mix(vec3(0.243,0.426,0.185), vec3(0.353,0.525,0.203), vTint);
        vec3 tip = mix(vec3(0.474,0.606,0.236), vec3(0.622,0.601,0.350), vTint*0.5);
        vec3 col = mix(root, body, smoothstep(0.0,0.55,vH));
        col = mix(col, tip, smoothstep(0.5,1.0,vH));
        col = mix(col, vec3(0.664,0.764,0.412)*1.1, vGust*vH*vH*0.39);
        col = mix(col, vec3(0.82,0.88,0.94), smoothstep(200.0, 460.0, vFog)*0.55);
        gl_FragColor = vec4(col,1.0);
      }
    `,
  });
}

function scatter(geo:THREE.BufferGeometry, mat:THREE.Material, count:number, seed:number,
                 place:(r:()=>number)=>{x:number,z:number,s:number,ry:number} ):THREE.InstancedMesh {
  const mesh=new THREE.InstancedMesh(geo,mat,count);
  const r=rng(seed); const m=new THREE.Matrix4(); const q=new THREE.Quaternion(); const v=new THREE.Vector3(); const sc=new THREE.Vector3();
  for(let i=0;i<count;i++){
    const p=place(r);
    const y=heightAt(p.x,p.z);
    q.setFromAxisAngle(new THREE.Vector3(0,1,0),p.ry);
    v.set(p.x,y,p.z); sc.setScalar(p.s);
    m.compose(v,q,sc); mesh.setMatrixAt(i,m);
  }
  mesh.instanceMatrix.needsUpdate=true;
  mesh.frustumCulled=false;
  return mesh;
}

export function buildFoliage(q:Quality): { group:THREE.Group; grassMat:THREE.ShaderMaterial } {
  const group=new THREE.Group(); group.name='foliage';
  const grassMat=makeGrassMaterial();
  const grass=scatter(makeBladeGeometry(),grassMat,q.grass,1337,()=>{
    const a=Math.random()*Math.PI*2, r=Math.sqrt(Math.random())*150;
    const x=Math.cos(a)*r, z=Math.sin(a)*r;
    return {x,z,s:1.0+Math.random()*1.0,ry:Math.random()*6.28};
  });
  group.add(grass);

  // Trees: tapered canopy + trunk merged, instanced
  const treeGeo=new THREE.ConeGeometry(1.6,5.2,6,1);
  treeGeo.translate(0,3.4,0);
  const trunkGeo=new THREE.CylinderGeometry(0.28,0.36,2.6,5);
  trunkGeo.translate(0,1.3,0);
  const merged=merge([treeGeo,trunkGeo]);
  const treeMat=new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:false});
  const trees=scatter(merged,treeMat,q.trees,99,()=>{
    const x=(Math.random()-0.5)*840, z=(Math.random()-0.5)*840;
    return {x,z,s:0.7+Math.random()*1.6,ry:Math.random()*6.28};
  });
  const colors=new Float32Array(q.trees*3);
  for(let i=0;i<q.trees;i++){ const t=Math.random(); colors[i*3]=0.22+t*0.18; colors[i*3+1]=0.34+t*0.22; colors[i*3+2]=0.20+t*0.10; }
  trees.instanceColor=new THREE.InstancedBufferAttribute(colors,3);
  group.add(trees);

  const rockGeo=new THREE.DodecahedronGeometry(1,0);
  const rockMat=new THREE.MeshLambertMaterial({color:0x6c6a60,flatShading:true});
  const rocks=scatter(rockGeo,rockMat,q.rocks,7,()=>{
    const x=(Math.random()-0.5)*820, z=(Math.random()-0.5)*820;
    return {x,z,s:0.4+Math.random()*2.2,ry:Math.random()*6.28};
  });
  group.add(rocks);
  return {group,grassMat};
}

function merge(geos:THREE.BufferGeometry[]):THREE.BufferGeometry {
  const positions:number[]=[]; const normals:number[]=[]; const indices:number[]=[];
  for(const g of geos){
    const base=positions.length/3;
    const p=g.attributes.position.array, n=g.attributes.normal.array;
    for(let i=0;i<p.length;i++){positions.push(p[i]);normals.push(n[i]);}
    if(g.index){const ix=g.index.array;for(let i=0;i<ix.length;i++)indices.push(base+ix[i]);}
  }
  const out=new THREE.BufferGeometry();
  out.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  out.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  out.setIndex(indices);
  return out;
}