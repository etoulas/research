// Small real things on roofs and streets from data/details.bin, see tools/build_details.py: chimneys, solar panels, gutters, signs, lines, parking bays, kerbs of islands, cabinets, shrubs.
// Modes with extras: 0 in quality.js neither load nor build any of it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { tint, paint } from './town.js';
import { Pool, stand, pack } from './pool.js';
import { leafy } from './props.js';
import { signPictures } from './signs.js';
import { FAC } from './materials.js';

const B = (x, y, z, w, h, d, c) => tint(new THREE.BoxGeometry(w, h, d).toNonIndexed().translate(x, y, z), c), C = (x, y, z, r0, r1, h, c, n = 10) => tint(new THREE.CylinderGeometry(r0, r1, h, n).toNonIndexed().translate(x, y, z), c);
const J = a => mergeGeometries(a.map(g => (g.deleteAttribute('uv'), g))), SCALE = 80, S = 512;
const FAR = { roof: 360, panel: 420, gutter: 70, rim: 70, line: 130, tooth: 110, bush: 95, bed: 62 };      // metres, times q.extras
const SHAPES = {                                              // x axis points to the street
  cabinet: [J([B(0, .58, 0, .34, 1.06, .96, 0x8f9a8c), B(0, 1.14, 0, .4, .07, 1.02, 0x7c8779), B(0, .03, 0, .38, .1, 1, 0x8d8b85), B(.175, .58, 0, .01, .98, .015, 0x4c544b), B(.18, .62, .07, .02, .1, .03, 0x33383a)])],
  glass: [J([-1.25, 0, 1.25].flatMap((z, i) => [C(0, .78, z, .5, .56, 1.5, [0x2f6b46, 0x6d7a80, 0x2f6b46][i], 12), C(0, 1.58, z, .28, .5, .14, [0x255638, 0x59656a, 0x255638][i], 12), B(.5, 1.18, z, .1, .24, .28, 0x1c1f20), B(.545, .8, z, .02, .3, .4, 0xe6e6e0)]))],
  charger: [J([B(0, .72, 0, .3, 1.44, .4, 0xe8ebec), B(.155, 1.12, 0, .01, .3, .3, 0x16191b), B(.155, .7, .1, .03, .12, .1, 0x1b6f3a), B(.155, .7, -.1, .03, .12, .1, 0x1b6f3a), B(0, .02, 0, .5, .08, .6, 0x8d8b85)])],
  dogbag: [J([C(0, .55, 0, .03, .03, 1.1, 0x5d6468, 6), B(0, .95, 0, .3, .62, .36, 0x1f6b3a), B(.155, 1.08, 0, .01, .16, .24, 0xf1efe6), B(.155, .84, 0, .01, .07, .26, 0x14251a)])],
  ticket: [J([B(0, .8, 0, .3, 1.6, .44, 0x5d666c), B(.155, 1.22, 0, .01, .3, .32, 0x1a2430), B(.155, .8, 0, .02, .2, .26, 0xc9cdd0), B(0, 1.75, 0, .06, .3, .3, 0x0b4ea2)])],
  vending: [J([B(0, .92, 0, .8, 1.84, .95, 0xb4232a), B(.405, 1.05, -.08, .01, 1.3, .7, 0x1c2a33), B(.405, 1.1, .36, .02, .5, .12, 0xd9dcde)])],
  pole: [J([C(0, 4.2, 0, .1, .15, 8.4, 0x6b5744, 7), B(0, 7.8, 0, .1, .1, 1.5, 0x5b4a3a), ...[-.65, 0, .65].map(z => C(0, 7.95, z, .03, .04, .2, 0xd6d8d6, 6))]), 230]
};
const flatTo = m => Object.assign(m, { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });

function glassy() {                                          // solar cells: modules of about 1 m x 1,7 m with their frames, counted from the size of the field
  const m = new THREE.MeshStandardMaterial({ color: 0x0c1322, roughness: .22, metalness: .15 });
  m.onBeforeCompile = s => {
    s.vertexShader = 'varying vec2 vQ,vL;varying float vT;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvL=vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[2].xyz));vQ=position.xz+.5;vT=normal.y;');
    s.fragmentShader = 'varying vec2 vQ,vL;varying float vT;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  float lie=step(vL.y,vL.x*.6);vec2 mod_=max(vec2(1.),floor(vL/mix(vec2(1.7,1.04),vec2(1.04,1.7),lie)+.5)),q=vQ*mod_,fw=max(fwidth(q),vec2(1e-5)),e=abs(fract(q-.5)-.5),size=vL/mod_;
  float fr=max(1.-smoothstep(.022,.022+max(fw.x*size.x,.004),e.x*size.x),1.-smoothstep(.022,.022+max(fw.y*size.y,.004),e.y*size.y)),far_=clamp(max(fw.x,fw.y)*1.6,0.,1.);
  vec2 k=q*floor(size/.158+.5),fk=max(fwidth(k),vec2(1e-5)),c=abs(fract(k-.5)-.5);float cell=(1.-smoothstep(.02,.02+fk.x,c.x)+1.-smoothstep(.02,.02+fk.y,c.y))*(1.-smoothstep(.25,.7,max(fk.x,fk.y)));
  if(vT>.5)diffuseColor.rgb=mix(diffuseColor.rgb*(1.+.5*cell),vec3(.21,.22,.235),mix(fr,.09,far_)*.8);else diffuseColor.rgb=vec3(.16,.165,.175);`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif(vT<=.5||fr>.5&&far_<.5)roughnessFactor=.6;');
  }; return m;
}
function signMaterial(map) {                                 // the colour of a copy says which picture it shows; its back is bare metal
  const m = new THREE.MeshStandardMaterial({ roughness: .5, side: THREE.DoubleSide, alphaTest: .5, map }); const { cols, rows } = map.userData;
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>\nfloat pic=floor(instanceColor.r*255.+.5);vPlate=step(0.,uv.x);vMapUv=vec2((mod(pic,${cols}.)+.02+uv.x*.96)/${cols}.,1.-(floor(pic/${cols}.)+1.-.02-uv.y*.96)/${rows}.);`).replace('#include <color_vertex>', '').replace('#include <common>', '#include <common>\nvarying float vPlate;');
    s.fragmentShader = 'varying float vPlate;\n' + s.fragmentShader.replace('#include <color_fragment>', '').replace('#include <map_fragment>', 'if(vPlate>.5){vec4 t=texture2D(map,vMapUv);diffuseColor=vec4(gl_FrontFacing?t.rgb/max(t.a,.01):vec3(.32,.33,.34),t.a);}else diffuseColor.rgb=vec3(.36,.38,.39);');
  }; return m;
}
function plate() {                                           // a field of the picture on a post; corners with u = -1 belong to the post
  const p = new THREE.PlaneGeometry(.96, .96).rotateY(Math.PI / 2).translate(.045, 2.38, 0).toNonIndexed(), o = new THREE.CylinderGeometry(.03, .03, 2.7, 6, 1, true).translate(0, 1.33, 0).toNonIndexed(); o.attributes.uv.array.fill(-1); return mergeGeometries([p, o]);
}
function board(w, h, y, legs) {                              // poster board: frame, a sheet on both sides, legs. Corners with u = -1 belong to the frame
  const G = [B(0, y, 0, .07, h + .12, w + .12, 0x33383b), ...legs.map(z => B(0, y / 2 - .1, z, .07, y + .2, .07, 0x3b4043))]; for (const g of G) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2).fill(-1), 2));
  for (const s of [1, -1]) { const p = new THREE.PlaneGeometry(w, h).toNonIndexed().rotateY(s * Math.PI / 2).translate(s * .042, y, 0); tint(p, 0xffffff); G.push(p); } return mergeGeometries(G);
}
function posters() {                                         // the colour of a copy says which poster hangs there, the pictures lie below the photos of the facades
  const m = new THREE.MeshStandardMaterial({ roughness: .55, vertexColors: true }); m.onBeforeCompile = s => {
    Object.assign(s.uniforms, FAC); s.vertexShader = 'uniform vec4 uPost[15];uniform vec3 uPics;varying vec3 vPo;\n' + s.vertexShader.replace('#include <color_vertex>', 'vColor=vec4(color,1.);vec4 po=uPost[int(instanceColor.r*255.+.5)];vPo=vec3((po.xy+vec2(uv.x,1.-uv.y)*po.zw)/vec2(2048.,uPics.z),step(0.,uv.x));');
    s.fragmentShader = 'uniform sampler2D tPic;varying vec3 vPo;\n' + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb=vColor.rgb;if(vPo.z>.5)diffuseColor.rgb=pow(texture2D(tPic,vPo.xy).rgb,vec3(2.2))*.92;');
  }; return m;
}
const gutter = () => { const g = new THREE.CylinderGeometry(.5, .5, 1, 6, 1, true, Math.PI, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).toNonIndexed(); g.deleteAttribute('uv'); return tint(g, 0x858a8b); };
const stack = () => J([B(0, .47, 0, 1, .94, 1, 0xffffff), B(0, .96, 0, 1.16, .08, 1.16, 0x8f8f8f)]);
function shrub() {                                           // three clumps grown into each other, open below
  const one = (d, r, x, y, z, seed) => { const g = new THREE.IcosahedronGeometry(r, d), p = g.attributes.position; g.deleteAttribute('uv'); for (let i = 0; i < p.count; i++) { const X = p.getX(i) / r, Y = p.getY(i) / r, Z = p.getZ(i) / r, k = 1 + .2 * Math.sin(X * 6.1 + Z * 4.3 + seed) * Math.cos(Y * 5.7 + X * 3.9 + seed * 2); p.setXYZ(i, X * r * k + x, Y * r * k + y, Z * r * k + z); } return g; };
  const g = mergeGeometries([one(1, .78, 0, .1, 0, 0), one(0, .6, .5, -.12, .28, 2), one(0, .55, -.42, -.05, -.4, 4)]); g.computeVertexNormals(); const n = g.attributes.normal, p = g.attributes.position; for (let i = 0; i < p.count; i++) { const l = Math.hypot(p.getX(i), p.getY(i) + .4, p.getZ(i)) || 1; n.setXYZ(i, n.getX(i) * .45 + p.getX(i) / l * .55, n.getY(i) * .45 + (p.getY(i) + .4) / l * .55, n.getZ(i) * .45 + p.getZ(i) / l * .55); } return g;
}
function bed() {                                             // one metre of flowers: soil, leaves and blossoms. White corners take the colour of the copy
  let seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, G = [B(0, -.02, 0, 1.04, .1, .74, 0x3a2b1f)], up = g => { const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, n.getX(i) * .5, .8, n.getZ(i) * .5); return g; };
  for (let i = 0; i < 34; i++) { const h = .15 + rnd() * .2; G.push(up(tint(new THREE.ConeGeometry(.028 + rnd() * .03, h, 3, 1, true).toNonIndexed().translate(0, h / 2, 0).rotateX((rnd() - .5) * 1.1).rotateZ((rnd() - .5) * 1.1).translate((rnd() - .5) * .9, .02, (rnd() - .5) * .58), [0x3f5a26, 0x4c6b2d, 0x35491f, 0x587a35][i % 4]))); }
  for (let i = 0; i < 22; i++) G.push(up(tint(new THREE.TetrahedronGeometry(.034 + rnd() * .022).rotateY(rnd() * 6).translate((rnd() - .5) * .94, .17 + rnd() * .17, (rnd() - .5) * .62), 0xffffff))); return J(G);
}
function flowers() { const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 }); m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <color_vertex>', 'vColor=vec4(color.r>.99?instanceColor.rgb:color,1.);'); }; m.customProgramCacheKey = () => 'flowers'; return m; }

export class Details {
  constructor(d, ter, q, props, phys) {
    this.d = d; this.ter = ter; this.q = q; this.props = props; this.phys = phys; this.grp = new THREE.Group(); this.isles = []; const k = q.extras, pool = (n, geo, mat, o = {}) => this.pools[n] = new Pool([{ to: FAR[n] * k, parts: [{ geo, mat, cast: !!o.cast, tint: !!o.tint }] }], { size: o.size || 2 }); this.pools = {};
    const plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 }), metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .45, metalness: .3, side: THREE.DoubleSide }), white = flatTo(paint(0xe6e6e1));
    pool('roof', stack(), plain, { cast: true, tint: true }); pool('panel', new THREE.BoxGeometry(1, 1, 1), glassy(), { size: 8 }); pool('gutter', gutter(), metal, { size: 12 }); pool('rim', tint((g => (g.deleteAttribute('uv'), g))(new THREE.BoxGeometry(1, 1, 1)), 0xa3a6a5), metal, { size: 12 });
    pool('line', new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), white, { size: 3 }); const t = new THREE.BufferGeometry(); t.setAttribute('position', new THREE.Float32BufferAttribute([-.3, 0, -.25, -.3, 0, .25, .3, 0, 0], 3)); t.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); pool('tooth', t, white);
    pool('bush', shrub(), leafy(new THREE.MeshStandardMaterial({ roughness: .85 })), { cast: q.things > .9, tint: true });
    pool('bed', bed(), flowers(), { tint: true });
    this.grp.add(...Object.values(this.pools).map(p => p.grp)); for (const [n, [geo, far]] of Object.entries(SHAPES)) props.make(n, geo, null, (far || 170) * k);
    props.kind('sign', new Pool([{ to: 190 * k, parts: [{ geo: plate(), mat: signMaterial(signPictures(q.text < 1 ? 64 : q.msaa && q.photos > 8 && q.things >= 1 ? 160 : 96)), cast: true, tint: true }] }]));
    props.make('way', J([C(0, 1.6, 0, .038, .038, 3.2, 0x8d9296, 7)]), null, 170 * k); props.make('mast', J([C(0, 2.05, 0, .05, .06, 4.2, 0x8d9296, 8)]), null, 170 * k);      // posts of direction signs, the plates are in labels.js
    if (FAC.uPics.value.x) { const mat = posters(); for (const [n, geo] of [['board', board(.95, 1.35, 1.55, [-.4, .4])], ['wide', board(2.75, 1.32, 1.6, [-1.1, 1.1])]]) props.kind(n, new Pool([{ to: 190 * k, parts: [{ geo, mat, cast: true, tint: true }] }])); }
    this.curb = new THREE.MeshStandardMaterial({ color: 0xa9a69e, roughness: .85 });
  }
  *rows(k, n) { const [w, ...at] = this.d.first[k], a = this.d[k]; for (let i = at[n]; i < at[n + 1]; i++) yield a.subarray(i * w, i * w + w); }
  tilt(m, x, z, a, l, w, y = .03) {                          // something flat on the ground, l long in direction a
    const { ter } = this, c = Math.cos(a), s = Math.sin(a), h = (u, v) => ter.at(x + c * u - s * v, z + s * u + c * v), e = Math.max(l, .6) / 2, f = Math.max(w, .6) / 2, p = h(-e, 0), q = h(e, 0), r = h(0, -f), t = h(0, f), U = (q - p) / (2 * e), V = (t - r) / (2 * f); m.push(c * l, U * l, s * l, 0, 0, 1, 0, 0, -s * w, V * w, c * w, 0, x, Math.max((p + q) / 2, h(0, 0)) + y, z, 1);
  }
  add(c, d) {                                                // everything of one map piece; furniture joins what is there already
    const { ter, pools } = this, ni = Math.round((ter.w.x1 - ter.w.x0) / S), k = c.j * ni + c.i, X = v => c.cx + v / SCALE, Z = v => c.cz + v / SCALE, put = (p, m, col) => pools[p].add(Float32Array.from(m), col && Float32Array.from(col));
    for (const [name, list] of Object.entries(this.d.props[c.i + '_' + c.j] || {})) d.props[name] = (d.props[name] || []).concat(list);
    { const m = [], col = [], K = new THREE.Color(); let i = 0; for (const [x, z, y, a, l, w, h, L] of this.rows('roof', k)) { stand({ set: v => m.push(...v) }, i++, X(x), y / 100 - .35, Z(z), -a / 1000, l / 100, h / 100 + .35, w / 100); this.phys.small(0, X(x), y / 100 + h / 200 - .1, Z(z), -a / 1000, l / 200, h / 200 + .1, w / 200); const g = .14 + Math.min(1, L / 210) * .5; K.setRGB(g * 1.02, g * .97, g * .91); col.push(K.r, K.g, K.b); } put('roof', m, col); }
    { const m = []; for (const [x, z, y, a, l, w, p, q] of this.rows('panel', k)) { const A = a / 1000, C = Math.cos(A), T = Math.sin(A), P = p / 1000, Q = q / 1000, L = l / 100, V = w / 100, up = Math.hypot(P, 1, Q), r = .07 + (Math.hypot(P, Q) < .05 ? .12 : 0); m.push(C * L, (P * C + Q * T) * L, T * L, 0, -P / up * .05, .05 / up, -Q / up * .05, 0, -T * V, (Q * C - P * T) * V, C * V, 0, X(x) - P / up * r, y / 100 + r / up, Z(z) - Q / up * r, 1); } put('panel', m); }
    { const g = [], r = []; for (const [x, z, y, a, l, steep] of this.rows('edge', k)) { const A = a / 1000, o = steep ? .05 : -.08; stand({ set: v => (steep ? g : r).push(...v) }, 0, X(x) + Math.cos(A) * o, y / 100 + (steep ? .01 : .02), Z(z) + Math.sin(A) * o, -A, steep ? .15 : .24, steep ? .15 : .1, l / 100); } put('gutter', g); put('rim', r); }
    { const m = []; for (const [x, z, a, l, w] of this.rows('line', k)) { const N = Math.max(1, Math.ceil(l / 170)), A = a / 1000, L = l / 100 / N; for (let i = 0; i < N; i++) { const o = (i + .5 - N / 2) * L; this.tilt(m, X(x) + Math.cos(A) * o, Z(z) + Math.sin(A) * o, A, L + .02, w / 100); } } put('line', m); }
    { const m = []; for (const [x, z, a] of this.rows('tooth', k)) this.tilt(m, X(x), Z(z), a / 1000, 1, 1); put('tooth', m); }
    { const m = [], col = [], K = new THREE.Color(), hue = [0x35491f, 0x3f5a26, 0x4a5a2c, 0x2f4a26, 0x55602c, 0x3b4f2a]; let i = 0; for (const [x, z, r, h, kind] of this.rows('bush', k)) { const R = r / 100, H = h / 100, px = X(x), pz = Z(z); if (ter.levels.pit(px, pz, ter.h(px, pz), .5)) continue; stand({ set: v => m.push(...v) }, i++, px, ter.at(px, pz) + H * .45, pz, x + z, R, H * .62, R * (.85 + (x & 7) * .04)); K.set(hue[(kind + (x & 3)) % 6]); col.push(K.r, K.g, K.b); } put('bush', m, col); }
    { const m = [], col = [], K = new THREE.Color(), hue = [0xd8342c, 0xf0ece0, 0xe9b32a, 0x8a4fb5, 0xe58fb0, 0xe2702a]; let i = 0; for (const [x, z, a, kind] of this.rows('bed', k)) { const px = X(x), pz = Z(z); if (ter.levels.pit(px, pz, ter.h(px, pz), .5)) continue; stand({ set: v => m.push(...v) }, i++, px, ter.at(px, pz), pz, -a / 1000, 1, .85 + (x & 3) * .12, 1); K.set(hue[kind]); col.push(K.r, K.g, K.b); } put('bed', m, col); }
    this.kerbs(c);
  }
  kerbs(c) {                                                 // paved islands: 10 cm high, a stone all around, the top is the ground as it was
    const L = this.d.isles[c.i + '_' + c.j]; if (!L) return; const { ter } = this, top = { p: [], i: [] }, side = [], ix = [], H = .1;
    for (const rings of L) {
      const R = rings.map(r => { const q = []; for (let i = 0; i < r.length; i += 2) q.push(new THREE.Vector2(r[i] / 100, r[i + 1] / 100)); return q; }); if (THREE.ShapeUtils.area(R[0]) < 0) R[0].reverse(); for (const q of R.slice(1)) if (THREE.ShapeUtils.area(q) > 0) q.reverse();
      const fine = R.map(r => r.flatMap((a, i) => { const b = r[(i + 1) % r.length], n = Math.max(1, Math.ceil(a.distanceTo(b) / 2)); return Array.from({ length: n }, (_, k) => a.clone().lerp(b, k / n)); })), all = fine.flat(), y = all.map(v => ter.at(v.x, v.y)), o = top.p.length / 3; all.forEach((v, i) => top.p.push(v.x, y[i] + H, v.y)); for (const [a, b, e] of THREE.ShapeUtils.triangulateShape(fine[0], fine.slice(1))) top.i.push(o + a, o + e, o + b);
      let s = 0; for (const r of fine) { const n = r.length, inn = r.map((v, i) => { const a = r[(i + n - 1) % n], b = r[(i + 1) % n], u = v.clone().sub(a).normalize(), w = b.clone().sub(v).normalize(), m = new THREE.Vector2(-u.y - w.y, u.x + w.x), l = m.length() || 1, k = .14 / Math.max(.5, l / 2); return v.clone().addScaledVector(m.divideScalar(l), k); });
        for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = r[i], b = r[j], A = y[s + i], E = y[s + j], q = inn[i], w = inn[j]; const o = side.length / 3, T = H + .004; side.push(a.x, A + T, a.y, q.x, A + T, q.y, b.x, E + T, b.y, w.x, E + T, w.y, a.x, A - .15, a.y, a.x, A + T, a.y, b.x, E - .15, b.y, b.x, E + T, b.y); ix.push(o, o + 1, o + 2, o + 2, o + 1, o + 3, o + 4, o + 5, o + 6, o + 6, o + 5, o + 7); } s += n; }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(top.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(top.p.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setAttribute('aD', new THREE.Float32BufferAttribute(new Float32Array(top.p.length / 3), 1)); g.setIndex(top.i); pack(g);
    const k = new THREE.BufferGeometry(); k.setAttribute('position', new THREE.Float32BufferAttribute(side, 3)); k.setIndex(ix); k.computeVertexNormals(); pack(k); const M = [new THREE.Mesh(g, ter.mat), new THREE.Mesh(k, this.curb)]; for (const m of M) m.receiveShadow = true; this.isles.push({ x: c.x, z: c.z, M });
    const v = side.concat(top.p), base = side.length / 3; this.phys.fix(this.phys.R.ColliderDesc.trimesh(Float32Array.from(v), Uint32Array.from([...ix, ...top.i.map(i => i + base)])), 'ground');
  }
  update(view, refill) {
    if (!refill) return; for (const p of Object.values(this.pools)) p.fill(view); const R = 170 * this.q.extras; for (const { x, z, M } of this.isles) { const on = Math.hypot(Math.max(x - view.x, 0, view.x - x - S), Math.max(z - view.z, 0, view.z - z - S), view.h) < R; if (on && !M[0].parent) this.grp.add(...M); else if (!on && M[0].parent) for (const m of M) { this.grp.remove(m); m.geometry.dispose(); } }      // far away they leave the graphics memory
  }
}
