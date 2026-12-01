// Shared GLSL chunks: value noise + fbm used across terrain, grass and sky.
export const NOISE = /* glsl */ `
float hash21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){
  vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f);
  float a=hash21(i), b=hash21(i+vec2(1,0)), c=hash21(i+vec2(0,1)), d=hash21(i+vec2(1,1));
  return mix(mix(a,b,u.x),mix(c,d,u.x),u.y);
}
float fbm(vec2 p){
  float v=0.0, a=0.5; mat2 r=mat2(0.8,0.6,-0.6,0.8);
  for(int i=0;i<5;i++){ v+=a*vnoise(p); p=r*p*2.03; a*=0.5; }
  return v;
}
`;

// Height field shared by CPU (worldgen) and GPU (terrain normals/detail).
export const HEIGHT = /* glsl */ `
float terrainHeight(vec2 p){
  float h = fbm(p*0.012)*24.0 + fbm(p*0.045)*6.0;
  float valley = smoothstep(10.0, 100.0, abs(p.x + sin(p.y*0.006)*38.0));
  h *= mix(0.18, 1.0, valley);
  h += fbm(p*0.0021)*38.0;
  return h;
}
`;
