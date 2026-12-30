// Fine structure of surfaces: eight tileable pictures drawn once by the graphics chip. Red and green: slope, blue: height, alpha: brightness of the material (.5 is neutral).
import * as THREE from 'three';
import { Pass } from './pass.js';

export const D = { asphalt: 0, concrete: 1, plaster: 2, turf: 3, ballast: 4, stone: 5, planks: 6, bark: 7 }, DET = { tDet: { value: null } };
// how a shader reads it: k repeats per metre, always with explicit gradients
export const DETAIL = `uniform highp sampler2DArray tDet;
vec4 det(float l,vec2 p,vec2 a,vec2 b,float k){vec4 t=textureGrad(tDet,vec3(p*k,l),a*k,b*k);t.rg=t.rg*2.-1.;return t;}
`;
const HEIGHT = [
  // asphalt: bitumen with small stones, some of them worn flat
  `vec4 c=cell(u,70.);vec4 d=cell(u,31.);float s=smoothstep(.62,.15,c.x),big=smoothstep(.55,.12,d.x)*step(.62,d.z);h=s*(.35+.65*c.z)*.55+big*.45*(.5+.5*d.w)+fbm(u,16.)*.25;a=.40+.30*s*(c.z-.35)+.16*big*(d.w-.3)+.16*(fbm(u,5.)-.5);`,
  // concrete: nearly smooth, pores and faint clouds
  `vec4 c=cell(u,24.);float p=smoothstep(.16,.05,c.x)*step(.78,c.z);h=.55+fbm(u,48.)*.22-p*.55;a=.5+.22*(fbm(u,4.)-.5)+.12*(fbm(u,60.)-.5)-p*.22;`,
  // plaster: rubbed grain
  `vec4 c=cell(u,58.),e=cell(u+.37,33.);h=smoothstep(.7,.1,c.x)*.55*(.4+.6*c.z)+smoothstep(.6,.1,e.x)*.35*e.z+fbm(u,9.)*.3;a=.5+.10*(c.z-.5)+.12*(fbm(u,6.)-.5);`,
  // turf seen from above: short strokes in all directions over dark earth
  `h=0.;a=.24;for(int i=0;i<3;i++){float f=22.+float(i)*13.;vec2 q=u*f+float(i)*3.7;vec2 b=floor(q);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=b+vec2(x,y);vec4 r=rnd4(mod(g,f)+float(i)*17.);vec2 w=q-g-r.xy;float t=r.z*6.283;vec2 e=vec2(cos(t),sin(t));float al=dot(w,e),ac=abs(dot(w,vec2(-e.y,e.x)));float k=smoothstep(.11,.03,ac)*smoothstep(.85,.6,abs(al));float z=.35+.65*r.w;if(k*z>h){h=k*z;a=.22+.62*z*(.6+.4*al);}}}`,
  // railway ballast: broken stones on top of each other
  `vec4 c=cell(u,17.),e=cell(u+.21,29.);float s=pow(clamp(1.-c.x*1.15,0.,1.),.55)*(.45+.55*c.z),t=pow(clamp(1.-e.x*1.2,0.,1.),.6)*.55*(.4+.6*e.z);bool k=s>t;h=max(s,t);vec4 m=k?c:e;a=.18+.75*m.w*(.5+.5*h)+.10*(fbm(u,50.)-.5);a*=smoothstep(0.,.35,c.y+.12);`,
  // rubble masonry with mortar
  `vec2 q=u*vec2(5.,8.);float r=floor(q.y);q.x+=.5*mod(r,2.)+(rnd4(vec2(r,3.)).x-.5)*.3;vec2 i=floor(q),f=fract(q);vec4 w=rnd4(vec2(mod(i.x,5.),mod(i.y,8.)));vec2 e=min(f,1.-f)*vec2(.2,.125);float g=smoothstep(.004,.020,min(e.x,e.y)+.006*(fbm(u,30.)-.5));h=g*(.55+.35*w.x)+fbm(u,28.)*.28;a=mix(.62,.34+.34*w.y,g)+.2*(fbm(u,20.)-.5);`,
  // weathered planks, upright
  `float q=u.x*9.,i=floor(q),f=fract(q);vec4 w=rnd4(vec2(mod(i,9.),5.));float g=smoothstep(0.,.05,f)*smoothstep(1.,.95,f);float s=fbm(vec2(u.x*1.,u.y*.0625)+w.xy,64.);h=g*(.6+.2*w.z)+s*.3*g;a=mix(.12,.36+.26*w.w,g)+.34*(s-.5);`,
  // bark: long cracked ridges
  `vec2 q=vec2(u.x,u.y*.25)+(fbm(u,6.)-.5)*.05;vec4 c=cell2(q,vec2(18.,18.));float s=smoothstep(.02,.35,c.y);h=s*.75+fbm(u,32.)*.3;a=.2+.42*s*(.5+.5*c.z)+.2*(fbm(u,40.)-.5);`
];
const NOISE = `uniform float uL;uniform float uN;
vec4 rnd4(vec2 p){vec4 q=fract(vec4(p.xyxy)*vec4(.1031,.1030,.0973,.1099));q+=dot(q,q.wzxy+33.33);return fract((q.xxyz+q.yzzw)*q.zywx);}
float val(vec2 p,float f){p*=f;vec2 i=floor(p),t=fract(p);t=t*t*(3.-2.*t);return mix(mix(rnd4(mod(i,f)).x,rnd4(mod(i+vec2(1.,0.),f)).x,t.x),mix(rnd4(mod(i+vec2(0.,1.),f)).x,rnd4(mod(i+1.,f)).x,t.x),t.y);}
float fbm(vec2 p,float f){return val(p,f)*.5+val(p+.13,f*2.)*.27+val(p+.31,f*4.)*.15+val(p+.57,f*8.)*.08;}
vec4 cell2(vec2 p,vec2 f){p*=f;vec2 i=floor(p),t=p-i;float a=9.,b=9.;vec2 w=vec2(0.);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y);vec4 r=rnd4(mod(i+g,f));vec2 d=g+r.xy-t;float l=dot(d,d);if(l<a){b=a;a=l;w=r.zw;}else if(l<b)b=l;}return vec4(sqrt(a),sqrt(b)-sqrt(a),w);}
vec4 cell(vec2 p,float f){return cell2(p,vec2(f));}
`;
export function makeDetail(r, size, aniso) {
  const t = new THREE.WebGLArrayRenderTarget(size, size, HEIGHT.length, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: aniso, colorSpace: THREE.NoColorSpace });
  const u = { uL: { value: 0 }, uN: { value: size } };
  HEIGHT.forEach((code, i) => {                              // each has its own small shader, needed only once
    const p = new Pass(NOISE + `float at(vec2 u,out float a){float h=0.;a=.5;${code}return h;}
      void main(){float a,b;vec2 e=vec2(1./uN,0.);float h=at(v,a),x=at(v+e,b)-at(v-e,b),y=at(v+e.yx,b)-at(v-e.yx,b);vec2 n=clamp(vec2(-x,-y)*uN*.006,-1.,1.);o=vec4(n*.5+.5,h,a);}`, u); p.draw(r, t, i); p.dispose();
  }); r.setRenderTarget(null); t.texture.userData.size = [size, size * HEIGHT.length]; return DET.tDet.value = t.texture;
}
