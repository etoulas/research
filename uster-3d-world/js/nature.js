// Trees (full model near, impostor far) and grass around the player. Everything is drawn here, no external assets.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTex, tint } from './town.js';
import { U, G, LOOKUP, MEADOW } from './materials.js';
import { DET, DETAIL } from './detail.js';
import { Pool, stand } from './pool.js';

const rng = s => () => (s = s * 16807 % 2147483647) / 2147483647;
function leafTex(kind) {                              // twigs with leaves, dark ones at the back; 0 broadleaf, 1 fir branch, 2 garden tree, 3 birch
  return canvasTex(512, 512, (c, W) => {
    const r = rng(77 + kind); c.clearRect(0, 0, W, W); c.lineCap = 'round';
    if (kind === 1) {                                    // the branch grows from left to right, its twigs get shorter towards the tip
      const needle = (x, y, a, l, t) => { c.strokeStyle = `hsl(${106 + r() * 26},${24 + r() * 14}%,${8 + t * 11 + r() * 6}%)`; c.lineWidth = 2.2 + r() * 1.4; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke(); };
      const twig = (x, y, a, l, t) => { c.strokeStyle = '#3a2c20'; c.lineWidth = 3; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke(); for (let i = 0; i < l; i += 2.4) for (const s of [-1, 1]) needle(x + Math.cos(a) * i, y + Math.sin(a) * i, a + s * (.7 + r() * .5), 11 + r() * 9, t); };
      for (const t of [0, .5, 1]) for (let i = 0; i < 17; i++) { const u = i / 17 + r() * .04, l = (1 - u * .82) * 215 * (.72 + r() * .35); for (const s of [-1, 1]) twig(8 + u * 470, 256 + (r() - .5) * 8, s * (.72 + r() * .35), l * (.6 + t * .4), t); } twig(4, 256, 0, 494, 1); return;
    }
    const n = [430, 0, 420, 560][kind], L = [27, 0, 22, 17][kind], hue = [86, 0, 92, 78][kind];
    c.strokeStyle = '#4b3d2c'; for (let i = 0; i < 13; i++) { const a = r() * 6.283, l = 120 + r() * 100; c.lineWidth = 2 + r() * 2; c.beginPath(); c.moveTo(256, 256); c.quadraticCurveTo(256 + Math.cos(a + .4) * l * .5, 256 + Math.sin(a + .4) * l * .5, 256 + Math.cos(a) * l, 256 + Math.sin(a) * l); c.stroke(); }
    for (let i = 0; i < n; i++) {
      const t = i / n, a = r() * 6.283, d = Math.sqrt(r()) * (222 - 26 * Math.sin(a * 5 + kind)), l = L * (.75 + r() * .5), w = l * (.40 + r() * .16); c.save(); c.translate(256 + Math.cos(a) * d, 256 + Math.sin(a) * d); c.rotate(a + (r() - .5) * 2.6);
      const sh = 13 + t * 21 + r() * 7; c.fillStyle = `hsl(${hue + r() * 22 - 6},${34 + r() * 18}%,${sh}%)`; c.beginPath(); c.moveTo(-l, 0); c.quadraticCurveTo(-l * .1, -w * 1.5, l, 0); c.quadraticCurveTo(-l * .1, w * 1.5, -l, 0); c.fill();
      c.strokeStyle = `hsla(${hue},30%,${sh + 14}%,.6)`; c.lineWidth = 1.2; c.beginPath(); c.moveTo(-l, 0); c.lineTo(l * .8, 0); c.stroke(); c.restore();
    }
  });
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function limb(a, b, r0, r1, n = 6, h = 1) {              // a branch from a to b; its texture runs in metres
  const d = b.clone().sub(a), l = d.length(), g = new THREE.CylinderGeometry(r1, r0, l, n, h, true), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(r0 * 12)) * .5, uv.getY(i) * l * .5);
  return g.translate(0, l / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())).translate(a.x, a.y, a.z);
}
// 0 broadleaf 10 m, 1 fir 14 m, 2 garden tree 5 m, 3 birch 12 m; many: how many leaf pictures compared with the least
function treeGeo(kind, many) {
  const r = rng(5 + kind * 31), L = [], T = [], H = [10, 14, 4.5, 12][kind];
  const card = (at, n, w, h, turn, shade) => {
    const g = new THREE.PlaneGeometry(w, h); turn(g); g.translate(at.x, at.y, at.z); const N = g.attributes.normal, P = g.attributes.position, cc = new Float32Array(12);
    for (let k = 0; k < 4; k++) { const v = V(P.getX(k), P.getY(k), P.getZ(k)).sub(at).multiplyScalar(.5).add(n).normalize(); N.setXYZ(k, v.x, v.y, v.z); cc.set([shade, shade, shade], k * 3); } g.setAttribute('color', new THREE.BufferAttribute(cc, 3)); L.push(g);
  };
  if (kind === 1) {
    const rows = Math.round(13 * Math.sqrt(many)), tip = H - .3; for (let j = 0; j < rows; j++) { const t = j / (rows - 1), y = 1.5 + Math.pow(t, .92) * (tip - 2.3), R = 2.25 * (1 - t) ** .85 + .42, n = Math.max(4, Math.round((9 - 4 * t) * Math.sqrt(many)));
      for (let i = 0; i < n; i++) { const a = (i + r() * .6 + j * .5) / n * 6.283, l = R * (.85 + r() * .3), droop = -.42 + t * .75 + (r() - .5) * .18, roll = (r() - .5) * 1.5, dir = V(Math.cos(a) * Math.cos(droop), Math.sin(droop), Math.sin(a) * Math.cos(droop)); card(dir.clone().multiplyScalar(l * .5).add(V(0, y, 0)), V(dir.x, .55, dir.z).normalize(), l, l * .86, g => g.rotateX(-Math.PI / 2 + roll).rotateZ(droop).rotateY(-a), .62 + .38 * t + r() * .12); } }
    for (let i = 0; i < 3; i++) card(V(0, tip - .35, 0), V(0, 1, 0), 1.5, .8, g => g.rotateZ(Math.PI / 2).rotateY(i * 1.05), 1.05); T.push(limb(V(0, -.3, 0), V(0, 1.2, 0), .24, .17, 9, 2), limb(V(0, 1.2, 0), V(0, tip, 0), .17, .03, 7, 3));
    return { leaf: mergeGeometries(L), trunk: mergeGeometries(T) };
  }
  const [cy, rx, ry, clumps, cr, per, size] = [[6.55, 1.62, 2.25, 12, 1.32, 13, 1.6], 0, [2.85, .78, .9, 6, .80, 10, 1.0], [7.3, .98, 3.4, 13, .95, 10, 1.35]][kind], mid = V(0, cy, 0), top = V((r() - .5) * .5, cy, (r() - .5) * .5), fork = V(top.x * .4, cy - ry * (kind === 3 ? 1.25 : 1.05) - cr * .25, top.z * .4);
  T.push(limb(V(0, -.3, 0), V(0, .35, 0), [.30, 0, .10, .17][kind], [.21, 0, .075, .12][kind], 9), limb(V(0, .35, 0), fork, [.21, 0, .075, .12][kind], [.16, 0, .055, .095][kind], 9, 2), limb(fork, top, [.15, 0, .05, .09][kind], .03, 6));
  for (let i = 0; i < clumps; i++) {
    const u = 1 - 2 * (i + .5) / clumps, a = i * 2.4 + r() * .7, k = Math.sqrt(1 - u * u), c = i ? V(Math.cos(a) * k * rx * (.85 + r() * .3), cy + u * ry * (.9 + r() * .2), Math.sin(a) * k * rx * (.85 + r() * .3)) : mid.clone().add(V(0, ry * .6, 0)), R = cr * (.82 + r() * .36);
    if (i && u < .75) T.push(limb(fork.clone().lerp(top, Math.max(0, (c.y - fork.y) / (top.y - fork.y + .1)) * .45), c, [.075, 0, .03, .04][kind], .012, 5));
    for (let j = 0; j < Math.round(per * many); j++) {
      const v = 1 - 2 * r(), b = r() * 6.283, w = Math.sqrt(1 - v * v), n = V(Math.cos(b) * w, v, Math.sin(b) * w), at = c.clone().addScaledVector(n, R * (.35 + .6 * Math.sqrt(r()))), out = at.clone().sub(mid); out.y *= rx / ry; const deep = Math.min(1.25, out.length() / (rx + cr * .6)), s = size * (.75 + r() * .5);
      card(at, n.clone().multiplyScalar(.65).add(out.normalize().multiplyScalar(.8)).normalize(), s, s, g => g.rotateZ(r() * 6.28).rotateX((r() - .5) * 2.8).rotateY(r() * 6.28), THREE.MathUtils.clamp((.34 + .62 * deep) * (.74 + .34 * (v * .5 + .5)) * (.80 + .26 * ((at.y - cy) / (ry + cr) * .5 + .5)), .22, 1.1));
    }
  }
  return { leaf: mergeGeometries(L), trunk: mergeGeometries(T) };
}
const WIND = `uniform float uTime,uWind;float gust(vec2 p){return (.55+.45*sin(p.x*.031+p.y*.023-uTime*.9)+.35*sin(p.x*.011-p.y*.037-uTime*.43))*uWind;}\n`;
const lean = (amp, leaf) => `{vec3 io=instanceMatrix[3].xyz;float gu=gust(io.xz),ph=io.x*.7+io.z*.3,hh=position.y;transformed.x+=(gu*.7+sin(uTime*1.1+ph+hh*.4)*.5*gu)*${amp}*hh*hh*.12;transformed.z+=cos(uTime*.8+ph+position.x)*gu*${amp}*.35*hh;${leaf ? 'float fl=dot(floor(position*2.1),vec3(3.1,5.7,2.3));transformed+=vec3(sin(uTime*2.7+fl),sin(uTime*3.3+fl*1.7)*.8,cos(uTime*2.3+fl))*.028*gu;' : ''}}`;
// leaves: seen from the edge a leaf picture fades out instead of turning into a streak; the sun shines through them
const leafy = m => { m.onBeforeCompile = s => { s.uniforms.uTime = U.time; s.uniforms.uWind = U.wind; s.vertexShader = WIND + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + lean('.012', true));
  s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n{vec2 e=fwidth(vMapUv)*512.;diffuseColor.a*=1.+.28*max(0.,log2(max(e.x,e.y)));vec3 fn=cross(dFdx(vViewPosition),dFdy(vViewPosition));diffuseColor.a*=smoothstep(.08,.38,abs(dot(fn,normalize(vViewPosition)))/max(length(fn),1e-12));}')
    .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);')
    .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n{float bk=pow(clamp(dot(normalize(vViewPosition),-directLight.direction),0.,1.),3.),nl=dot(normal,directLight.direction);reflectedLight.directDiffuse+=directLight.color*diffuseColor.rgb*vec3(1.15,1.25,.42)*(.10+.55*bk)*smoothstep(-.9,.5,nl)*vColor.r;reflectedLight.indirectSpecular*=vColor.r*.45;reflectedLight.directSpecular*=.6;reflectedLight.indirectDiffuse*=.55+.5*vColor.r;}'); }; m.customProgramCacheKey = () => 'leaf'; return m; };
const barky = (m, k) => { m.defines = { ...m.defines, USE_UV: '' }; m.onBeforeCompile = s => { Object.assign(s.uniforms, DET, { uTime: U.time, uWind: U.wind }); s.vertexShader = WIND + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + lean('.012', false));
  s.fragmentShader = 'vec4 bk_;\n' + DETAIL + s.fragmentShader.replace('#include <color_fragment>', `bk_=det(7.,vUv,dFdx(vUv),dFdy(vUv),1.);diffuseColor.rgb*=${k ? 'mix(vec3(1.),vec3(.16,.15,.14),smoothstep(.42,.30,bk_.a*.6+.4*texture2D(uNo,vUv*vec2(.2,.9)).g))' : '.35+1.3*bk_.a'};`).replace('#include <normal_fragment_maps>', 'normal=normalize(normal+.7*(bk_.x*normalize(dFdx(vViewPosition))-bk_.y*(viewMatrix*vec4(0.,1.,0.,0.)).xyz));'); if (k) { s.uniforms.uNo = U.noise; s.fragmentShader = 'uniform sampler2D uNo;\n' + s.fragmentShader; } }; m.customProgramCacheKey = () => 'bark' + k; return m; };

const SIZE = [[7.4, 11], [5.8, 15], [4.2, 5], [5, 12.6]], BASE = [2.9, .9, 1.1, 2.6], flat = '#include <normal_fragment_begin>\nnormal=normalize(vNormal);';      // width and height of the pictures; BASE: height of the lowest leaves
const inside = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; };
class Nearest {                                              // how far it is to the next of many lines
  constructor() { this.m = new Map(); }
  line(p, k, r) {                                            // p: x, z, x, z ... in steps of k metres, r: half its width
    for (let i = 0; i + 3 < p.length; i += 2) { const l = [p[i] * k, p[i + 1] * k, p[i + 2] * k, p[i + 3] * k, r], n = Math.ceil(Math.hypot(l[2] - l[0], l[3] - l[1]) / 8), seen = new Set(); for (let j = 0; j <= n; j++) seen.add(this.key(l[0] + (l[2] - l[0]) * j / (n || 1), l[1] + (l[3] - l[1]) * j / (n || 1))); for (const c of seen) (this.m.get(c) || this.m.set(c, []).get(c)).push(l); }
  }
  key(x, z, i = 0, j = 0) { return (Math.floor(x / 16) + i) * 4096 + Math.floor(z / 16) + j; }
  at(x, z, far, to) {                                        // metres to the edge of the nearest line, at most far; to: gets the direction away from it
    let d = far; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const [a, b, c, e, r] of this.m.get(this.key(x, z, i, j)) || []) { const u = c - a, v = e - b, t = Math.max(0, Math.min(1, ((x - a) * u + (z - b) * v) / (u * u + v * v || 1))); const X = x - a - u * t, Z = z - b - v * t, D = Math.hypot(X, Z); if (D - r < d) { d = D - r; if (to) { const l = Math.hypot(u, v) || 1; [to[0], to[1]] = D > .05 ? [X / D, Z / D] : [-v / l, u / l]; } } } return d;
  }
}
export class Trees {                                      // near ones as models, all others as crossed pictures in a single draw call
  constructor(w, ter, renderer, q, total) {
    const R = q.trees; this.kerbs = new Nearest(); for (const [c, , wd, p] of w.roads) if (!/foot|path|steps|cycle|bridle/.test(c)) this.kerbs.line(p, .1, wd / 2); this.ter = ter; this.R = R; this.birch = q.kinds > 3; this.grp = new THREE.Group(); this.count = 0; const shapes = [0, 1, 2, 3].slice(0, q.kinds).map(k => ({ geo: treeGeo(k, q.leaves), map: leafTex(k), bark: [0x7d6e5e, 0x6b4f3c, 0x75685a, 0xd8d4c8][k], k }));
    this.near = shapes.map(({ geo, map, bark, k }) => new Pool([{ to: R, parts: [
      { geo: geo.leaf, mat: leafy(new THREE.MeshStandardMaterial({ map, alphaTest: .4, alphaToCoverage: q.msaa, side: THREE.DoubleSide, vertexColors: true, roughness: k === 1 ? .95 : .7, envMapIntensity: .75, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor })), cast: true, tint: true }, { geo: geo.trunk, mat: barky(new THREE.MeshStandardMaterial({ color: bark, roughness: .95 }), k === 3 ? 1 : 0), cast: true }] }], { keep: 1e9, wide: true }));
    const g = new THREE.InstancedBufferGeometry().copy(mergeGeometries([0, Math.PI / 2].map(a => new THREE.PlaneGeometry(1, 1).translate(0, .5, 0).rotateY(a)))); g.instanceCount = 0;
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(total * 4), 4); this.kind = new THREE.InstancedBufferAttribute(new Uint8Array(total * 4), 4, true); g.setAttribute('aT', this.at); g.setAttribute('aC', this.kind);
    this.u = { uAt: { value: new THREE.Vector3(1e9, 0, R) } }; const m = new THREE.MeshStandardMaterial({ map: pictures(renderer, shapes, q.pics), alphaTest: .35, side: THREE.DoubleSide, roughness: 1 });
    m.onBeforeCompile = s => {                            // aT: place and scale, aC: tint, then kind and width in one number; trees nearer than uAt.z are left out, they are drawn as models
      Object.assign(s.uniforms, this.u); s.vertexShader = 'attribute vec4 aT,aC;uniform vec3 uAt;varying vec3 vT;varying float vH;\n' + s.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
    float k=floor(aC.a*255.+.5),wide=floor(k*.25)/63.;k-=floor(k*.25)*4.;vT=aC.rgb;vec2 sz=k<.5?vec2(${SIZE[0].map(v => v.toFixed(1))}):k<1.5?vec2(${SIZE[1].map(v => v.toFixed(1))}):k<2.5?vec2(${SIZE[2].map(v => v.toFixed(1))}):vec2(${SIZE[3].map(v => v.toFixed(1))});
    float r=mod(aT.x*7.3+aT.z*3.1,6.2832),cr=cos(r),sr=sin(r);sz*=vec2(wide,mix(.7,1.,wide));vec3 q=position*sz.xyx,e=cameraPosition-aT.xyz;
    float up=smoothstep(.3,.75,e.y/length(e)),top=0.;vH=uv.y;      // up: 0 seen from the side, 1 from above
    if(up>0.){if(abs(position.x)<.01){float a=up*1.5708,f=(uv.y-.5)*mix(sz.y,sz.x,up);q=vec3(f*sin(a),mix(.5,.62,up)*sz.y+f*cos(a),q.z);if(up>.35){top=1.;vH=.85;}}      // one card lies down and shows the crown,
    else{vec2 g=normalize(vec2(-e.z,e.x)+1e-4),w=vec2(cr*g.x-sr*g.y,cr*g.y+sr*g.x);w=normalize(mix(vec2(1.,0.),w*sign(w.x+1e-5),up));q=vec3(w.x*q.x,q.y,w.y*q.x);}}      // the other one turns to the camera
    vMapUv=vec2((uv.x+k)*.25,(uv.y+top)*.5);q=vec3(cr*q.x+sr*q.z,q.y,cr*q.z-sr*q.x);`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal=normalize(vec3(q.x,2.5,q.z));').replace('#include <begin_vertex>', 'vec3 transformed=q*aT.w*step(uAt.z,distance(aT.xz,uAt.xy))+aT.xyz;');
      s.fragmentShader = 'varying vec3 vT;varying float vH;\n' + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb*=vT;').replace('#include <normal_fragment_begin>', flat)
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nfloat own=mix(.12,.55,vH);reflectedLight.directDiffuse*=own;reflectedLight.directSpecular*=own;reflectedLight.indirectDiffuse*=.75+.3*vH;reflectedLight.indirectSpecular*=.7;');      // the models shade themselves, below more than above
    };
    this.far = new THREE.Mesh(g, m); this.far.frustumCulled = false; this.grp.add(this.far, ...this.near.map(p => p.grp));
  }
  // How wide a crown may be, 1 is as grown: it ends at the kerb and in front of a wall. Only high above the street it reaches a little over it
  room(x, z, s, k, walls) { const r = SIZE[k][0] / 2 * s; return THREE.MathUtils.clamp(Math.min(this.kerbs.at(x, z, r) + (BASE[k] * s > 4.3 ? 1.1 : -.1), walls.at(x, z, r) + .3) / r, .46, 1); }
  // The survey saw the crowns from above and the streets are drawn as wide as their class, so some trunks would stand on the street. They move to the verge,
  // behind the people on the pavement or, where there is no room, right next to the kerb
  verge(x, z, walls, houses) {
    const n = [0, 0], d = this.kerbs.at(x, z, 1.7, n); if (d >= 1.7) return null; for (const [side, to] of [[1, 1.7], [1, .5], [-1, 1.7], [-1, .5]]) { if (side > 0 && d >= to || side < 0 && d > -1) continue; const r = side > 0 ? to - d : 0, w = side > 0 ? 0 : this.wide(x, z, n) + to, X = x + n[0] * (r - w), Z = z + n[1] * (r - w);
      if (this.kerbs.at(X, Z, 9) > to - .15 && walls.at(X, Z, 3) > .8 && !houses.some(b => b.p[0] && inside(b.p[0], X * 100, Z * 100))) return [X, Z]; } return null;
  }
  wide(x, z, [a, b]) { let s = 0; while (s < 16 && this.kerbs.at(x - a * s, z - b * s, 1) < 0) s += .25; return s; }      // metres across the street to the other kerb
  add(q, houses) {                                       // q: x, z, scale in cm and % plus kind, from the map file; houses: outlines around them
    const walls = new Nearest(); for (const b of houses) for (const p of b.p) { walls.line(p, .01, 0); walls.line([p.at(-2), p.at(-1), p[0], p[1]], .01, 0); }
    const n = q.length / 4, f = v => v - Math.floor(v), c = new THREE.Color(), M = [[], [], [], []], C = [[], [], [], []];
    for (let i = 0, o = this.count * 4; i < q.length; i += 4, o += 4) {
      const to = this.verge(q[i] / 100, q[i + 1] / 100, walls, houses); if (to) { q[i] = Math.round(to[0] * 100); q[i + 1] = Math.round(to[1] * 100); }      // q as well: main.js makes the trunks solid from it
      const x = q[i] / 100, z = q[i + 1] / 100, s = q[i + 2] / 100, k = q[i + 3] === 0 && this.birch && f(x * .37 + z * .71) > .72 ? 3 : q[i + 3], y = this.ter.h(x, z) - .1, e = Math.round(this.room(x, z, s, k, walls) * 63); c.setHSL(.17 + f(x * 13.7 + z * 7.7) * .13, .10 + f(z * 5.1) * .22, .74 + f(x * 3.3) * .18);
      this.at.array.set([x, y, z, s], o); this.kind.array.set([c.r * 255, c.g * 255, c.b * 255, k + e * 4], o); stand({ set: v => M[k].push(...v) }, 0, x, y, z, x * 7.3 + z * 3.1, s * e / 63, s * (.7 + .3 * e / 63), s * e / 63); C[k].push(c.r, c.g, c.b);
    }
    for (const a of [this.at, this.kind]) { a.addUpdateRange(this.count * 4, q.length); a.needsUpdate = true; } this.count += n; this.far.geometry.instanceCount = this.count; this.near.forEach((p, k) => p.add(Float32Array.from(M[k]), Float32Array.from(C[k])));
  }
  update(view, refill) { if (!refill) return; for (const p of this.near) { p.levels[0].to = this.R; p.fill(view); } this.u.uAt.value.set(view.x, view.z, Math.sqrt(Math.max(0, this.R ** 2 - view.h ** 2))); }
}
function pictures(r, shapes, n) {                            // two pictures per kind: from the side below, from above on top of it
  const rt = new THREE.WebGLRenderTarget(n * 4, n * 2, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, colorSpace: THREE.SRGBColorSpace }), tm = r.toneMapping; r.toneMapping = THREE.NoToneMapping; r.setClearColor(0x3a4a20, 0); rt.scissorTest = true;
  shapes.forEach(({ geo, map, bark }, k) => {
    const [W, H] = SIZE[k], s = new THREE.Scene(), cam = new THREE.OrthographicCamera(-W / 2, W / 2, H, 0, -30, 30); rt.viewport.set(k * n, 0, n, n); rt.scissor.set(k * n, 0, n, n);
    s.add(new THREE.Mesh(geo.leaf, new THREE.MeshBasicMaterial({ map, alphaTest: .3, side: THREE.DoubleSide, vertexColors: true })), new THREE.Mesh(geo.trunk, new THREE.MeshBasicMaterial({ color: bark }))); r.setRenderTarget(rt); r.clear(); r.render(s, cam);
    const top = new THREE.OrthographicCamera(-W / 2, W / 2, W / 2, -W / 2, -30, 30); top.rotation.x = -Math.PI / 2; rt.viewport.y = rt.scissor.y = n; r.setRenderTarget(rt); r.clear(); r.render(s, top);
  });
  r.setRenderTarget(null); r.toneMapping = tm; return rt.texture;
}

// Grass around the player: fine tufts close by and coarse ones, broader the farther away, up to three times as far. Every tuft has its own distance at which it is gone,
// so there is no line where the grass ends, and it has the colour that materials.js gives the meadow at this place. The vertex shader reads the ground masks.
export class Lawn {
  constructor(ter, noise, [near, R], [far, F]) {      // how many tufts and how far they reach, in metres
    const ht = new THREE.DataTexture(ter.d, ter.nx, ter.nz, THREE.RedFormat, THREE.FloatType); ht.minFilter = ht.magFilter = THREE.NearestFilter; ht.needsUpdate = true; this.grp = new THREE.Group(); this.n = [near, far];
    this.u = { uP: { value: new THREE.Vector3() }, tH: { value: ht }, tNoise: noise, ...G }; this.grp.add(...[[near, R, 0], [far, F, 1]].map(a => this.ring(ter, ...a)));
  }
  thin(k) { this.grp.children.forEach((m, i) => { m.geometry.instanceCount = this.n[i] * k; }); }
  follow(p, high) { this.u.uP.value.copy(p); this.grp.visible = high < 25; }
  ring(ter, count, R, far) {
    const P = [], N = []; for (let i = 0; i < (far ? 5 : 7); i++) {      // close by three bent blades of two parts, one of them with a flower or an ear, and four simple ones; far away five simple ones
      const bent = !far && i < 3, a = i * 2.4, h = [.23, .18, .15, .12, .09, .14, .07][i] * (far ? 1.05 : 1), dx = Math.cos(a), dz = Math.sin(a), d = far ? .05 + .06 * i : .04 * (i % 4), ox = dx * d, oz = dz * d, w = far ? .016 : .0095, t = [ox + dx * .55 * h, h, oz + dz * .55 * h], m = [ox + dx * .18 * h, h * .58, oz + dz * .18 * h], L = [ox - dz * w, 0, oz + dx * w], R = [ox + dz * w, 0, oz - dx * w];
      if (bent) { const l = [m[0] - dz * w * .8, m[1], m[2] + dx * w * .8], r = [m[0] + dz * w * .8, m[1], m[2] - dx * w * .8]; P.push(...L, ...R, ...r, ...L, ...r, ...l, ...l, ...r, ...t); } else P.push(...L, ...R, ...t); for (let k = 0; k < (bent ? 9 : 3); k++) N.push(dx * .35, .94, dz * .35);
    } const tuft = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(P, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    const g = new THREE.InstancedBufferGeometry().copy(tuft), o = new Float32Array(count * 3), r = rng(far ? 4242 : 99); for (let i = 0; i < count; i++) o.set([r(), r(), r()], i * 3); g.setAttribute('aO', new THREE.InstancedBufferAttribute(o, 3)); g.instanceCount = count;
    const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .9 });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, this.u, { uTime: U.time, uWind: U.wind }); s.vertexShader = WIND + `attribute vec3 aO;uniform vec3 uP;uniform highp sampler2D tH;uniform sampler2D tNoise;varying vec3 vC;\n` + LOOKUP + MEADOW + s.vertexShader.replace('#include <begin_vertex>', `
    const float R=${R.toFixed(1)};vec2 w=mod(aO.xy*2.*R-uP.xz,2.*R)-R+uP.xz;float lay=layersAt(w).y,k=0.,dw=distance(w,uP.xz),end=R*(${far ? '.30+.70' : '.42+.58'}*fract(aO.z*53.3));
    if(lay<250.&&dw<end){vec3 m=vec3(maskUv(w),lay);vec4 A=(textureLod(tMa,m,0.)*255.-128.)/32.;vec2 B=(textureLod(tMb,m,0.).rg*255.-128.)/32.;k=step(A.r,-.15)*step(A.g,-.1)*step(A.b,-.2)*step(A.a,-.4)*step(B.r,-.1)*step(B.g,-.1);}
    vec2 f=clamp((w-uMap.xy)/${ter.c.toFixed(1)},vec2(0.),vec2(${ter.nx - 1}.01,${ter.nz - 1}.01)-.02);vec2 ij=floor(f),q=f-ij;float a_=texelFetch(tH,ivec2(ij),0).r,b_=texelFetch(tH,ivec2(ij)+ivec2(1,0),0).r,c_=texelFetch(tH,ivec2(ij)+ivec2(0,1),0).r,d_=texelFetch(tH,ivec2(ij)+ivec2(1,1),0).r;
    float y=q.x+q.y<=1.?a_+(b_-a_)*q.x+(c_-a_)*q.y:d_+(c_-d_)*(1.-q.x)+(b_-d_)*(1.-q.y);
    float hh=fract(aO.z*91.7),tall=.55+.45*sin(w.x*.21+sin(w.y*.17)*2.)*sin(w.y*.19),s_=k*step(abs(fract(a_*100.+.5)-.5),.15)*(.6+.75*aO.z)*(.8+.5*tall)*smoothstep(0.,.22*R,end-dw)${far ? '*smoothstep(3.,9.,dw)' : ''};float an=aO.z*40.;mat2 ro=mat2(cos(an),-sin(an),sin(an),cos(an));
    float wide=1.15${far ? '+dw*.045' : '+dw*.03'};vec3 transformed=position*s_*vec3(wide,1.,wide);transformed.xz=ro*transformed.xz;float gu=gust(w*2.5);transformed.x+=(gu*.5+sin(uTime*3.1+w.x*1.8+w.y*1.5)*.22*gu)*position.y*transformed.y*4.;
    vec2 away=w-uP.xz;float tread=1.-smoothstep(.15,.55,length(away));transformed.y*=1.-.75*tread;transformed.xz+=normalize(away+1e-3)*tread*.12*step(.01,position.y);transformed+=vec3(w.x,y,w.y);
    float tip=position.y*4.6,own=1.-smoothstep(4.,26.,dw);vC=meadow(softAt(w),textureLod(tNoise,w*.013,0.),textureLod(tNoise,w*.11,0.))*mix(1.,.62+.95*fract(aO.z*37.3),own)*(mix(.72,.42,own)+mix(.36,.95,own)*tip);vC=mix(vC,vC*vec3(1.55,1.22,.75),step(.88,hh)*tip*(.3+.7*own));
    ${far ? '' : 'if(position.y>.19&&hh<.10)vC=hh<.055?vec3(.62,.62,.56):vec3(.65,.48,.03);'}`);
      s.fragmentShader = 'varying vec3 vC;\n' + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb=vC*(1.-.23*uCl[1].w);').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);').replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse+=directLight.color*diffuseColor.rgb*vec3(1.2,1.25,.4)*.40*pow(clamp(dot(normalize(vViewPosition),-directLight.direction),0.,1.),3.);');
    }; m.customProgramCacheKey = () => 'grass' + far;
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.receiveShadow = true; return mesh;
  }
}
