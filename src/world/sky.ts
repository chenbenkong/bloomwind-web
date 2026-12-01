import * as THREE from 'three';

export function buildSky(painting?: THREE.Texture): THREE.Mesh {
  const geo = new THREE.SphereGeometry(2400, 32, 20);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uSun: { value: new THREE.Vector3(0.55,0.72,0.42).normalize() },
      uPainting: { value: painting ?? null }, uHasPainting: { value: painting ? 1 : 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uSun; uniform sampler2D uPainting; uniform int uHasPainting; varying vec3 vDir;
      float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.0-2.0*f);return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x),u.y);}
      float fbm(vec2 p){float v=0.0,a=0.5;for(int i=0;i<4;i++){v+=a*noise(p);p*=2.02;a*=0.5;}return v;}
      void main(){
        float h = clamp(vDir.y*0.5+0.5,0.0,1.0);
        // Palette from the original Bloomwind sky.gdshader (artist-tuned, daytime).
        float sunward = clamp(dot(normalize(vDir),uSun)*0.5+0.5,0.0,1.0);
        vec3 zenith = vec3(0.12,0.30,0.64);
        vec3 middle = mix(vec3(0.30,0.50,0.78), vec3(0.86,0.84,0.80), sunward*0.35);
        vec3 horizon = mix(vec3(0.70,0.77,0.86), vec3(0.86,0.84,0.80), sunward);
        vec3 col = mix(horizon, middle, smoothstep(0.42,0.68,h));
        col = mix(col, zenith, smoothstep(0.62,0.95,h));
        float sd = max(dot(vDir,uSun),0.0);
        col += vec3(1.0,0.86,0.60) * pow(sd, 90.0) * 1.4;
        col += vec3(1.0,0.82,0.58) * pow(sd, 8.0) * 0.18;
        // soft layered clouds from fbm on the dome
        vec2 cuv = vDir.xz/(vDir.y+0.42)*0.6 + vec2(uTime*0.006,0.0);
        float c = fbm(cuv*2.0)*0.6 + fbm(cuv*5.0)*0.25;
        float cloud = smoothstep(0.48,0.72,c) * smoothstep(0.0,0.25,vDir.y);
        col = mix(col, vec3(0.95,0.94,0.88), cloud*0.75);
        if(uHasPainting==1){
          vec2 uv=vec2(atan(vDir.z,vDir.x)/6.2831853+0.5, clamp(vDir.y*0.5+0.5,0.0,1.0));
          vec3 paint=texture2D(uPainting,uv).rgb;
          float band=1.0-smoothstep(0.18,0.62,vDir.y);
          col=mix(col,paint,band*0.82);
        }
        gl_FragColor = vec4(col,1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'sky';
  mesh.frustumCulled = false;
  return mesh;
}

export function buildClouds(count = 26): THREE.Group {
  const g = new THREE.Group(); g.name='clouds';
  const geo = new THREE.PlaneGeometry(1,1);
  const mat = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, side:THREE.DoubleSide,
    uniforms:{ uTime:{value:0} },
    vertexShader: /* glsl */ `
      varying vec2 vUv; uniform float uTime;
      void main(){
        vUv=uv;
        vec3 p=position;
        vec4 world=modelMatrix*vec4(p,1.0);
        world.x += sin(uTime*0.08 + world.z*0.01)*6.0;
        gl_Position=projectionMatrix*viewMatrix*world;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.0-2.0*f);return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x),u.y);}
      void main(){
        vec2 p=vUv*3.0;
        float f=n(p)*0.55+n(p*2.3)*0.3+n(p*4.7)*0.15;
        float edge=smoothstep(0.0,0.35,vUv.x)*smoothstep(1.0,0.65,vUv.x)*smoothstep(0.0,0.35,vUv.y)*smoothstep(1.0,0.6,vUv.y);
        float a=smoothstep(0.42,0.7,f)*edge;
        vec3 col=mix(vec3(0.72,0.74,0.74),vec3(1.0,0.98,0.93),f);
        gl_FragColor=vec4(col,a*0.72);
      }
    `,
  });
  for(let i=0;i<count;i++){
    const m=new THREE.Mesh(geo,mat);
    const a=Math.random()*Math.PI*2, r=120+Math.random()*600;
    m.position.set(Math.cos(a)*r, 90+Math.random()*140, Math.sin(a)*r);
    const s=60+Math.random()*130; m.scale.set(s,s*0.42,1);
    m.rotation.y=-a+Math.PI/2;
    m.userData.billboard=true;
    g.add(m);
  }
  return g;
}