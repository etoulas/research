// What all shaders know about the air: sun, sky, clouds and weather. sky.js fills it, materials and the picture pipeline read it.
import * as THREE from 'three';

// Shared numbers for every lit material: sun direction and strength of cloud shadows, drift of the clouds (km), how much of the sky they cover, wetness of the ground.
// A typed array, because three.js copies vectors for each material but passes this one on as it is.
export const CLOUD = new Float32Array(8);                    // sun x, y, z, shadow; drift x, z, cover, wet
export const AIR = {
  tSky: { value: null }, tCloudA: { value: null }, tCloudB: { value: null }, uMix: { value: 1 },      // light of the clear sky by direction; the clouds now and a moment ago
  uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() }, uHigh: { value: new THREE.Color() },      // direction and light of the sun, on the ground and up at the clouds
  uMoon: { value: new THREE.Vector3(.4, .8, .3).normalize() }, uDay: { value: 1 }, uAmb: { value: new THREE.Color() },          // uAmb: mean light of the sky
  uFog: { value: new THREE.Vector4(0, 0, .00006, 90) }, uGrey: { value: new THREE.Color() }, uOver: { value: 0 }, uFlash: { value: 0 },      // uFog: height of its base, -, density there, how fast it thins out (m); uOver: 1 below closed clouds; uFlash: lightning
  uCl: { value: CLOUD }
};

// where in the picture of the sky a direction is found: finer towards the horizon
export const SKYUV = `vec2 skyUv(vec3 d){float l=asin(clamp(d.y,-1.,1.));return vec2(atan(d.z,d.x)*.15915494+.5,.5+.5*sign(l)*sqrt(abs(l)*.63661977));}
vec3 skyDir(vec2 u){float a=(u.x-.5)*6.2831853,s=u.y*2.-1.,l=sign(s)*s*s*1.5707963;return vec3(cos(l)*cos(a),sin(l),cos(l)*sin(a));}
vec2 domeUv(vec3 d){return vec2(atan(d.z,d.x)*.15915494+.5,sqrt(max(asin(clamp(d.y,0.,1.))*.63661977,0.)));}
`;
// how closed the clouds are above a point (km); the same function draws the clouds and their shadows
export const COVER = `float ch_(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float cn_(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(ch_(i),ch_(i+vec2(1.,0.)),f.x),mix(ch_(i+vec2(0.,1.)),ch_(i+vec2(1.)),f.x),f.y);}
float cover(vec2 km,float c){float n=cn_(km*.36+31.)*.58+cn_(km*.93+77.)*.42;return smoothstep(1.02-c*1.12,1.24-c*.98,n);}
`;
export const BASE = 1.15, TOP = 2.9;                          // height of the clouds in km
// shadow of the clouds at a point of the world in metres
export const SHADE = `uniform vec4 uCl[2];
` + COVER + `float cloudShade(vec3 w){vec4 a=uCl[0];if(a.w<.01)return 1.;vec2 k=(w.xz+a.xz/max(a.y,.08)*(${(BASE * 1000).toFixed(1)}-w.y))*.001+uCl[1].xy;return 1.-a.w*cover(k,uCl[1].z);}
`;
