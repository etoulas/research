// The Greifensee: its surface and the reeds. The bed below it belongs to the ground (materials.js), boats and furniture are in harbour.js.
// Shore and reeds are surveyed, the depth is not.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { AIR, SKYUV, SHADE } from './air.js';
import { U, G } from './materials.js';
import { canvasTex } from './town.js';

// ---------------------------------------------------------------- the surface
// It only adds what the water mirrors, on top of the bed that is drawn already. `mirror`: the picture pipeline replaces the sky by what really stands there, where the alpha channel says so (post.js)
function water(tShore, box, mirror, plain) {
  return new THREE.ShaderMaterial({
    transparent: true, fog: false, defines: { TAPS: plain ? 2 : 6, ...(plain && { PLAIN: 1 }) }, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: mirror ? THREE.ZeroFactor : THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    uniforms: { ...AIR, tNoise: U.noise, uTime: U.time, uWind: U.wind, tShore: { value: tShore }, uBox: { value: box }, uFogC: { value: new THREE.Color() }, uFogD: { value: 0 } },
    vertexShader: 'varying vec3 vW;void main(){vW=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}',
    fragmentShader: SHADE + SKYUV + `varying vec3 vW;uniform sampler2D tSky,tCloudA,tCloudB,tNoise,tShore;uniform vec4 uBox;uniform float uMix,uDay,uTime,uOver,uWind,uFogD;uniform vec3 uSun,uSunCol,uHigh,uMoon,uAmb,uGrey,uFogC;
#define W_(k,o) (texture2D(tNoise,p*k+uTime*o).gb-.5)
void main(){
  vec2 p=vW.xz;vec3 v=vW-cameraPosition;float dc=length(v);v/=dc;
  float sh=texture2D(tShore,(p-uBox.xy)*uBox.zw).r*255.-128.,blow=.45+.7*uWind,k=mix(.30,1.,smoothstep(-2.,60.,sh))*blow,wet=uCl[1].w;      // sh: metres from the shore, where the water is calmer
  const mat2 T_=mat2(.8,.6,-.6,.8);vec2 p2=T_*p,p3=T_*p2;float mid=1.-smoothstep(90.,480.,dc),wide=mix(.30,1.45,smoothstep(.34,.66,texture2D(tNoise,p2*.0037+uTime*.0006).g*.6+texture2D(tNoise,p3*.0113-uTime*.0011).b*.4));      // turned against each other, or the noise shows its pattern from the air; wide: calm and ruffled patches, seen best from above
  vec2 s=(W_(.031,vec2(.008,.005))*.10+(texture2D(tNoise,p2*.117+uTime*vec2(-.017,.011)).gb-.5)*.075)*mid;
  #ifndef PLAIN
  s+=((texture2D(tNoise,p3*.43+uTime*vec2(.05,-.035)).gb-.5)*.06+W_(1.7,vec2(-.11,.13))*(.035+.09*wet))*mid;
  #endif
  // swell: three long waves that get smaller than a pixel far away
  float f=1.-smoothstep(60.,320.,dc);if(f>0.){vec2 a=vec2(.81,.59),b=vec2(.36,.93),c=vec2(.98,-.17);s+=f*(a*cos(dot(p,a)*1.05-uTime*1.7+s.x*9.)*.022+b*cos(dot(p,b)*1.63-uTime*2.2+s.y*9.)*.017+c*cos(dot(p,c)*2.4-uTime*2.7)*.012);}
  float rough=smoothstep(15.,700.,dc);s*=k*mix(1.,wide,min(rough*4.,1.));vec3 n=normalize(vec3(s.x*1.6,1.,s.y*1.6)),r=reflect(v,n);r.y=abs(r.y);vec3 r0=r;r.y+=rough*.095*blow*wide;r=normalize(r);      // from far away many waves share a pixel: on average they mirror the sky a little higher up
  float F=.02+.98*pow(1.-clamp(dot(-v,n),0.,1.),5.);F*=1.-.38*rough*blow*wide;
  vec3 c=texture2D(tSky,skyUv(r)).rgb,low=mix(texture2D(tSky,skyUv(normalize(vec3(r.x,.035,r.z)))).rgb,uGrey,uOver*.9),key=uSun.y>-.05?uSun:uMoon;float mu=dot(r,key);
  vec4 cl=vec4(0.);for(int i=0;i<TAPS;i++){float a=float(i)*2.4,b=.035*sqrt(float(i)+.3)*(1.+2.*rough);vec2 q=domeUv(normalize(r+vec3(cos(a)*b,abs(sin(a*1.7))*b*1.6,sin(a)*b)));cl+=mix(texture2D(tCloudA,q),texture2D(tCloudB,q),uMix);}cl/=float(TAPS);cl.xy*=cl.xy;      // small waves blur the clouds
  vec3 lit=uHigh*cl.x*(.24+.35*pow(max(mu,0.),6.))+uAmb*(.42+.95*cl.y);float haze=1.-exp(-1.1/max(r.y+.025,.012)*.065);c=mix(mix(lit,low,haze),c,cl.z);
  c=mix(c,uGrey,uOver*mix(.82,.25,smoothstep(0.,.35,r.y))*(1.-smoothstep(.0,.5,r.y)*.5));
  // the far shore and the hills behind it stand in front of the lowest part of the sky
  float e=r.y/max(length(r.xz),.05),az=atan(r.z,r.x);float ridge=.035+.03*texture2D(tNoise,vec2(az*.35,.37)).g;c=mix(c,mix((uAmb*1.5+uSunCol*.10*(1.-uOver))*vec3(.13,.17,.10),low,.30),smoothstep(ridge+.022,ridge-.012,e));
  float cs=cloudShade(vW),sp=mix(5000.,120.,sqrt(rough));if(uSun.y>-.02){c+=uSunCol*pow(max(dot(r,uSun),0.),sp)*min(sp,900.)*.045*cs*(1.-uOver)*(1.-rough*.8);
    // far away the sun lights up all waves that happen to lean the right way: a long path towards it, brightest where the water is ruffled
    float se=.05+.13*blow*wide,sa=se*clamp(-v.y,.05,1.),de=r0.y-uSun.y,da=1.-dot(r0.xz,uSun.xz)/max(length(r0.xz)*length(uSun.xz),1e-4);c+=uSunCol*exp(-da/(sa*sa)-de*de/(2.*se*se))*min(.016/(se*sa),7.)*rough*cs*(1.-uOver);}c+=vec3(.62,.72,.95)*(1.-uDay)*pow(max(dot(r,uMoon),0.),sp*.6)*(1.-uOver)*.55;
  c+=uAmb*vec3(.8,1.,1.05)*(wide-.3)*rough*.035/F;      // foam and small waves scatter some light of the sky, in patches
  gl_FragColor=vec4(min(c,vec3(60.)),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  float fog=1.-exp(-uFogD*uFogD*dc*dc);gl_FragColor=vec4(mix(gl_FragColor.rgb,uFogC,fog)*F,F);
}`
  });
}

// ---------------------------------------------------------------- reeds
const REEDS = 0x9aa05a;
function reedTex() {                                         // stalks with long leaves, some with a brown plume
  return canvasTex(256, 256, (c, W) => {
    let s = 7; const r = () => (s = s * 16807 % 2147483647) / 2147483647; c.clearRect(0, 0, W, W); c.lineCap = 'round';
    for (let i = 0; i < 46; i++) {
      const x = 14 + r() * (W - 28), h = W * (.55 + r() * .42), lean = (r() - .5) * 34, l = 26 + r() * 24, hue = 62 + r() * 22, tip = W - h; c.strokeStyle = `hsl(${hue},${26 + r() * 16}%,${l * .8}%)`; c.lineWidth = 2 + r() * 1.6; c.beginPath(); c.moveTo(x, W); c.quadraticCurveTo(x, W - h * .5, x + lean, tip); c.stroke();
      for (let k = 0; k < 5; k++) { const t = .25 + k * .15 + r() * .06, X = x + lean * t * t, Y = W - h * t, d = (k % 2 ? 1 : -1) * (24 + r() * 22); c.fillStyle = `hsl(${hue + r() * 8},${30 + r() * 14}%,${l * (.8 + .5 * t)}%)`; c.beginPath(); c.moveTo(X, Y); c.quadraticCurveTo(X + d * .45, Y - 30, X + d, Y - 16 + r() * 22); c.quadraticCurveTo(X + d * .4, Y - 22, X, Y + 5); c.fill(); }
      if (r() < .3) { c.fillStyle = `hsl(${26 + r() * 10},24%,${26 + r() * 14}%)`; c.beginPath(); c.ellipse(x + lean + 2, tip + 13, 4.5, 15, lean * .01, 0, 7); c.fill(); }
    }
  });
}
class Reeds {                                               // all tufts of the lake in one draw call; far away only some of them are left, and those are broader
  constructor(q) {
    const a = new THREE.PlaneGeometry(1.5, 1).translate(0, .5, 0), g = this.g = new THREE.InstancedBufferGeometry().copy(mergeGeometries([a, a.clone().rotateY(Math.PI / 2)])); this.n = 0; this.max = q.reeds; this.a = []; this.uAt = { value: new THREE.Vector3() }; this.uEnd = { value: q.view > 5000 ? 900 : 260 };
    const m = new THREE.MeshStandardMaterial({ map: reedTex(), alphaTest: .35, side: THREE.DoubleSide, roughness: .85, alphaToCoverage: false });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uTime: U.time, uWind: U.wind, uAt: this.uAt, uEnd: this.uEnd }); s.vertexShader = 'attribute vec4 aR;uniform float uTime,uWind,uEnd;uniform vec3 uAt;varying vec2 vR;\n' + s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.,1.,0.);').replace('#include <begin_vertex>', `
      float r1=fract(aR.x*.713+aR.z*.317),far=distance(uAt.xz,aR.xz)/uEnd,keep=mix(1.,.16,smoothstep(.05,.6,far));vec3 transformed=position;float an=r1*6.283,co=cos(an),si=sin(an),size=step(r1,keep)*(1.-smoothstep(.85,1.,far+r1*.1));transformed.xz=mat2(co,-si,si,co)*transformed.xz*(1.+1.3*(1.-keep));transformed*=vec3(1.,aR.w,1.)*size;
      float gu=(.55+.45*sin(aR.x*.05+aR.z*.04-uTime*.9)+.35*sin(aR.x*.02-aR.z*.06-uTime*.5))*uWind;transformed.x+=(gu*.16+sin(uTime*1.7+aR.x*.8+aR.z)*.05*gu)*position.y*position.y;transformed+=aR.xyz;vR=vec2(position.y,r1);`);
      s.fragmentShader = 'varying vec2 vR;\n' + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb*=mix(.35,1.25,vR.x)*(.8+.4*fract(vR.y*7.3));').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);');
    }; m.customProgramCacheKey = () => 'reeds'; this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.visible = false;
  }
  add(list, ter) {                                           // x, z, height in cm from the map file
    if (!list.length) return; for (let i = 0; i < list.length; i += 3) { const x = list[i] / 100, z = list[i + 1] / 100; if ((Math.abs(Math.sin(x * 91.7 + z * 47.3)) * 43758.5) % 1 < this.max) this.a.push(x, ter.h(x, z) - .1, z, list[i + 2] / 100 * 2.3); }
    this.n = this.a.length / 4; this.g.setAttribute('aR', new THREE.InstancedBufferAttribute(Float32Array.from(this.a), 4)); this.g.instanceCount = this.n;
  }
}

export class Lake {
  constructor(d, w, ter, q) {                               // d: lake.bin
    this.y = ter.lake = d.y / 100; ter.water = this; this.ter = ter; this.q = q; this.d = d; this.w = w; G.uLake.value = this.y; this.grp = new THREE.Group();
    const n = d.v.length / 2, P = new Float32Array(n * 3), g = new THREE.BufferGeometry(); for (let i = 0; i < n; i++) { P[i * 3] = d.v[i * 2] / 100; P[i * 3 + 1] = this.y; P[i * 3 + 2] = d.v[i * 2 + 1] / 100; }
    const ix = d.i.slice(); for (let i = 0; i < ix.length; i += 3) { const [a, b, c] = [ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3]; if ((P[b] - P[a]) * (P[c + 2] - P[a + 2]) - (P[b + 2] - P[a + 2]) * (P[c] - P[a]) > 0) [ix[i + 1], ix[i + 2]] = [ix[i + 2], ix[i + 1]]; }      // all face up
    g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(new THREE.BufferAttribute(ix, 1)); g.computeBoundingSphere();
    const t = this.shoreTex = new THREE.DataTexture(d.d, d.w, d.h, THREE.RedFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
    this.mat = water(t, new THREE.Vector4(d.x0, d.z0, 1 / (d.w * d.res), 1 / (d.h * d.res)), !!q.post, q.view < 5000); this.mesh = new THREE.Mesh(g, this.mat); this.mesh.renderOrder = -.5; this.mesh.name = 'lake'; this.reeds = new Reeds(q); this.grp.add(this.mesh, this.reeds.mesh);
  }
  shore(x, z) {                                              // metres from the shore, positive on the water, 127 at most
    const { d } = this; if (x < d.x0 || z < d.z0 || x > d.x0 + d.w * d.res || z > d.z0 + d.h * d.res) return -128; const u = THREE.MathUtils.clamp((x - d.x0) / d.res - .5, 0, d.w - 1.001), v = THREE.MathUtils.clamp((z - d.z0) / d.res - .5, 0, d.h - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * d.w + i, D = d.d; return (D[o] * (1 - a) + D[o + 1] * a) * (1 - b) + (D[o + d.w] * (1 - a) + D[o + d.w + 1] * a) * b - 128;
  }
  over(x, z) { return this.ter.h(x, z) < this.y; }          // on the lake, or on something that stands in it
  deep(x, z, y) { return this.over(x, z) ? this.y - y : -1e9; }      // how far below the surface height y is
  edge(x, z, ok) {                                           // nearest point of the shore; ok: which points count
    let d = 1e9, X = x, Z = z; for (const p of this.w.lake.p) for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { const ax = p[j] / 10, az = p[j + 1] / 10, dx = p[i] / 10 - ax, dz = p[i + 1] / 10 - az, t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1), D = Math.hypot(ax + dx * t - x, az + dz * t - z); if (D < d && (!ok || ok(ax + dx * t, az + dz * t))) { d = D; X = ax + dx * t; Z = az + dz * t; } } return [X, Z, d];
  }
  land(x, z, free) {                                         // nearest dry place, and its distance; inside the map. free(x, z): what else it has to be
    const { w } = this, e = w.edge + 2, ok = (u, v) => u > w.x0 + e && v > w.z0 + e && u < w.x1 - e && v < w.z1 - e, [X, Z, d] = this.edge(x, z, ok); for (let r = 1; r < 60; r += 1) for (let a = 0; a < 6.28; a += .39) { const u = X + Math.cos(a) * r, v = Z + Math.sin(a) * r; if (ok(u, v) && this.ter.h(u, v) > this.y + .3 && (!free || free(u, v))) return [u, v, d]; } return [X, Z, d];
  }
  away(x, z) {                                               // how far the lake is, also from the other end of the map; within 20 m of the truth
    const s = -this.shore(x, z); if (s < 120) return Math.max(0, s); const o = this.last; if (o && Math.hypot(o.x - x, o.z - z) < 20) return o.d; let d = 1e9; for (const p of this.w.lake.p) for (let i = 0; i < p.length; i += 2) d = Math.min(d, Math.hypot(p[i] / 10 - x, p[i + 1] / 10 - z)); this.last = { x, z, d }; return d;
  }
  update(cam, fog, post) {
    const { x, y, z } = cam.position, near = this.away(x, z), view = this.q.view > 5000 ? 1e9 : cam.far; this.near = near; this.mesh.visible = near < view; if (post) post.keep = near < 125 && y - this.y < 160 ? 1 : 0;      // reflections of things that stand there only where you can see them
    this.reeds.uAt.value.copy(cam.position); this.reeds.mesh.visible = this.reeds.n > 0 && near < this.reeds.uEnd.value; const u = this.mat.uniforms; u.uFogC.value.copy(fog.color); u.uFogD.value = post ? 0 : fog.density;
  }
}
