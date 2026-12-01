import * as THREE from 'three';

export function buildWater(y = -2.5): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(1200,1200,1,1);
  geo.rotateX(-Math.PI/2);
  const mat = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false,
    uniforms:{ uTime:{value:0}, uSun:{value:new THREE.Vector3(0.55,0.72,0.42).normalize()} },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main(){ vec4 w=modelMatrix*vec4(position,1.0); vWorld=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uSun; varying vec3 vWorld;
      float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.0-2.0*f);return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x),u.y);}
      void main(){
        vec2 p=vWorld.xz;
        float w1=n(p*0.06+vec2(uTime*0.05,uTime*0.02));
        float w2=n(p*0.14-vec2(uTime*0.07,0.0));
        float ripple=sin((p.x*0.5+p.y*0.3)+uTime*1.2+w1*6.0)*0.5+0.5;
        // Original Bloomwind water palette (valley_water shader_09), depth-graded by noise.
        vec3 deep_c=vec3(0.040,0.205,0.325);
        vec3 mid_c=vec3(0.065,0.395,0.515);
        vec3 shallow_c=vec3(0.20,0.665,0.635);
        float depthMix=clamp(w1*0.55+w2*0.45,0.0,1.0);
        vec3 col=mix(deep_c,mid_c,smoothstep(0.0,0.55,depthMix));
        col=mix(col,shallow_c,smoothstep(0.55,1.0,depthMix));
        vec3 viewDir=normalize(cameraPosition-vWorld);
        float fres=pow(1.0-max(dot(viewDir,vec3(0.0,1.0,0.0)),0.0),3.0);
        col=mix(col,vec3(0.93,0.96,0.97),fres*0.6);
        col+=vec3(1.0,0.95,0.78)*pow(ripple,18.0)*0.12;
        float d=length(p-cameraPosition.xz);
        col=mix(col,vec3(0.82,0.88,0.94),smoothstep(200.0,700.0,d)*0.9);
        gl_FragColor=vec4(col,0.9);
      }
    `,
  });
  const m=new THREE.Mesh(geo,mat);
  m.position.y=y; m.name='water'; m.frustumCulled=false;
  return m;
}