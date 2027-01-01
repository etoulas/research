// Street furniture, hedges and parked cars. All shapes are generic and generated here.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { tint, pairs } from './town.js';
import { Pool, stand, withShade, pack } from './pool.js';
import { ground } from './cars.js';
import { U } from './materials.js';
import { autoGeo, autoMat, beamMat } from './autos.js';
import { GLOW } from './fx.js';
import { DET, DETAIL } from './detail.js';
const B = (x, y, z, w, h, d, c) => tint(new THREE.BoxGeometry(w, h, d).toNonIndexed().translate(x, y, z), c);
const C = (x, y, z, r0, r1, h, c, n = 10) => tint(new THREE.CylinderGeometry(r0, r1, h, n).toNonIndexed().translate(x, y, z), c);
const J = a => mergeGeometries(a.map(g => (g.index ? g.toNonIndexed() : g)).map(g => (g.deleteAttribute('uv'), g)));

export const PAINT = [0xc9ccce, 0xf0f0ee, 0x15171a, 0x3a3f45, 0x7d8388, 0x1e3a5f, 0x7c1b1b, 0x2f4a3a, 0x8c8678, 0x24272b, 0xe4e5e6, 0x40617c];
const FLEET = [0, 1, 3, 2, 0, 4, 1, 5, 3, 2, 6, 4, 1, 0, 3, 2, 5, 1];      // how often each kind of car stands at the kerb

// solid parts of the furniture: kind (0 box, 1 cylinder), centre and half sizes seen from the thing; bins are loose, see cars.js
const HARD = {
  bench: [[0, 0, .23, 0, .24, .23, .9], [0, -.33, .73, 0, .04, .27, .9]], hydrant: [[1, 0, .4, 0, .15, .4, 0]], post: [[0, 0, .73, 0, .17, .73, .22]], bollard: [[1, 0, .45, 0, .07, .45, 0]], fountain: [[1, 0, .35, 0, .82, .35, 0], [1, -.5, .85, 0, .17, .85, 0]],
  bikes: [[0, 0, .42, .06, .45, .42, 1.3]], bus: [[1, 0, 1.45, 0, .05, 1.45, 0], [0, -1.9, 1.2, 0, .04, 1.2, 1.6], [0, -1.15, 2.42, 0, .85, .05, 1.75], [0, -1.6, .24, 0, .2, .24, 1.1], [0, -.45, 1.2, -1.6, .04, 1.2, .04], [0, -.45, 1.2, 1.6, .04, 1.2, .04]],
  plate: [[1, 0, 1.35, 0, .04, 1.35, 0]], lamp: [[1, 0, 3.1, 0, .09, 3.1, 0]], sign: [[1, 0, 1.35, 0, .04, 1.35, 0]], dogbag: [[0, 0, .63, 0, .15, .63, .18]], way: [[1, 0, 1.6, 0, .045, 1.6, 0]], mast: [[1, 0, 2, 0, .06, 2, 0]], board: [[0, 0, 1.2, 0, .05, 1.1, .54]], wide: [[0, 0, 1.2, 0, .05, 1.1, 1.44]],
  cabinet: [[0, 0, .59, 0, .2, .59, .51]], glass: [[1, 0, .8, -1.25, .55, .8, 0], [1, 0, .8, 0, .55, .8, 0], [1, 0, .8, 1.25, .55, .8, 0]], charger: [[0, 0, .72, 0, .16, .72, .2]], ticket: [[0, 0, .9, 0, .16, .9, .22]], vending: [[0, 0, .92, 0, .4, .92, .48]], pole: [[1, 0, 4.2, 0, .13, 4.2, 0]]
};
// boxes in the green of hedges get leaves, all others a little unevenness
export const leafy = m => { m.onBeforeCompile = s => { Object.assign(s.uniforms, DET, { uNo: U.noise }); s.vertexShader = 'varying vec3 vB,vBn;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvB=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;vBn=normalize(mat3(instanceMatrix)*objectNormal/vec3(1.));');
  s.fragmentShader = 'varying vec3 vB,vBn;uniform sampler2D uNo;vec3 hN;\n' + DETAIL + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  {vec3 a=abs(vBn);vec2 q=a.y>.7?vB.xz:a.x>a.z?vB.zy:vB.xy,ax=dFdx(q),ay=dFdy(q);hN=vec3(0.);float gr=step(vColor.r*1.25,vColor.g)*step(vColor.b*1.4,vColor.g);if(gr>.5){vec4 t=det(3.,q,ax,ay,1.05),u=det(3.,q+.37,ax,ay,.47);diffuseColor.rgb*=(.25+1.9*t.a)*(.5+1.1*u.a)*(.7+.6*textureGrad(uNo,q*.12,ax*.12,ay*.12).g);vec2 n=t.xy*.9+u.xy*.7;hN=a.y>.7?vec3(n.x,0.,n.y):a.x>a.z?vec3(0.,n.y,n.x):vec3(n.x,n.y,0.);}else diffuseColor.rgb*=.9+.2*textureGrad(uNo,q*.31,ax*.31,ay*.31).g;}`).replace('#include <normal_fragment_maps>', 'normal=normalize(normal+(viewMatrix*vec4(hN,0.)).xyz);'); }; m.customProgramCacheKey = () => 'hedge'; return m; };
const LOOSE = new Set(['lamp', 'plate', 'post', 'hydrant', 'sign', 'dogbag', 'way', 'mast', 'board', 'wide']), PICTURE = new Set(['sign', 'board', 'wide']);      // these can be knocked over, see breaks.js
const FAR = { lamp: 420, bus: 300 };                        // furniture is drawn up to 170 m unless listed here
const box = new THREE.BoxGeometry(1, 1, 1); box.deleteAttribute('uv');
export class Props {
  constructor(ter, q, hard) {                            // hard: takes solid parts, see Physics.small
    this.ter = ter; this.hard = hard; this.q = q; this.grp = new THREE.Group(); this.lamps = []; this.parked = []; this.bins = []; this.things = new Map(); this.loose = []; this.steps = -1;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6 }), inst = (geo, k, lite, far = (FAR[k] || 170) * q.things) => {
      const part = (g, cast) => [{ geo: g, mat, cast }], cast = q.things > .7 || !['hydrant', 'post', 'bollard'].includes(k), levels = lite ? [{ to: 45 * q.things, parts: part(geo, cast) }, { to: far, parts: part(lite) }] : [{ to: far, parts: part(geo, cast) }]; this.things.set(k, new Pool(levels));
    }; this.make = (k, geo, lite, far) => { inst(geo, k, lite, far); this.kind(k, this.things.get(k)); };      // for details.js
    const slats = []; for (let i = 0; i < 4; i++) slats.push(B(-.18 + i * .12, .45, 0, .1, .04, 1.8, 0x8a5a35)); for (let i = 0; i < 3; i++) slats.push(B(-.3 - i * .03, .6 + i * .13, 0, .035, .1, 1.8, 0x8a5a35));
    for (const s of [-.7, .7]) slats.push(B(0, .22, s, .46, .44, .06, 0x3a3d40), B(-.32, .65, s, .05, .5, .06, 0x3a3d40));
    inst(J(slats), 'bench', J([B(0, .45, 0, .46, .04, 1.8, 0x8a5a35), B(-.33, .73, 0, .04, .36, 1.8, 0x8a5a35), B(0, .22, 0, .4, .44, 1.4, 0x3a3d40)]));
    inst(J([C(0, .35, 0, .11, .13, .7, 0xb3261e), C(0, .74, 0, .05, .12, .1, 0xb3261e), C(0, .05, 0, .18, .18, .1, 0x8d1c16), B(0, .52, 0, .14, .1, .34, 0x9aa0a4)]), 'hydrant');
    inst(J([C(0, .55, 0, .22, .2, .85, 0x59625e, 14), C(0, 1.02, 0, .24, .24, .08, 0x33393a, 14)]), 'bin');
    inst(J([B(0, 1.15, 0, .34, .62, .44, 0xf2c200), B(.175, 1.32, 0, .01, .05, .3, 0x222222), B(0, .42, 0, .08, .84, .08, 0x44484a)]), 'post');
    inst(J([C(0, .45, 0, .06, .07, .9, 0x3d4244), C(0, .8, 0, .065, .065, .08, 0xe8e8e8)]), 'bollard');
    inst(J([C(0, .35, 0, .85, .75, .7, 0x9b968c, 8), C(0, .69, 0, .74, .74, .04, 0x2f5a62, 8), C(-.5, .85, 0, .14, .18, 1.7, 0x8f8a80, 8), B(-.2, 1.25, 0, .5, .05, .05, 0x6b5a34)]), 'fountain');
    const rack = [], far = []; for (let i = -2; i <= 2; i++) {
      rack.push(B(0, .4, i * .6, .9, .04, .04, 0x9aa0a4), B(-.43, .2, i * .6, .04, .4, .04, 0x9aa0a4), B(.43, .2, i * .6, .04, .4, .04, 0x9aa0a4)); if (i % 2) continue; const z = i * .6 + .12, c = [0x2a5fa0, 0xa02a2a, 0x2a7a4a][(i + 2) / 2];
      for (const x of [-.5, .5]) { rack.push(tint(new THREE.TorusGeometry(.32, .025, 5, 16).translate(x, .34, z), 0x17181a)); far.push(tint(new THREE.CircleGeometry(.33, 7).translate(x, .34, z), 0x2a2b2d)); }
      rack.push(B(0, .62, z, .75, .04, .04, c), B(.38, .98, z, .05, .05, .5, 0x222222), B(-.28, .9, z, .26, .06, .14, 0x222222)); far.push(B(0, .62, z, .75, .05, .05, c), B(.38, .98, z, .05, .05, .5, 0x222222));
    } inst(J(rack), 'bikes', J([...far, B(0, .4, 0, .9, .04, 2.4, 0x9aa0a4)]));
    inst(J([C(0, 1.45, 0, .04, .04, 2.9, 0x8d9296), B(0, 2.6, 0, .05, .5, .62, 0xf3d21b), B(0, 1.5, 0, .06, .8, .5, 0xe9ecee), B(-1.9, 1.2, 0, .05, 2.4, 3.2, 0xb9c9cb), B(-1.15, 2.42, 0, 1.7, .1, 3.5, 0x4a5155), B(-1.6, .45, 0, .4, .06, 2.2, 0x8a5a35), B(-.45, 1.2, -1.6, .06, 2.4, .06, 0x4a5155), B(-.45, 1.2, 1.6, .06, 2.4, .06, 0x4a5155)]), 'bus');
    inst(J([C(0, 1.35, 0, .035, .035, 2.7, 0x8d9296, 6)]), 'plate');                                                                          // post of a street name sign
    this.bulb = new THREE.MeshStandardMaterial({ color: 0xdddddd, emissive: 0xffd9a0, emissiveIntensity: 0 }); const to = FAR.lamp * q.things;
    this.things.set('lamp', new Pool([{ to, parts: [{ geo: J([C(0, 3.1, 0, .055, .09, 6.2, 0x6c7377, 8), B(.55, 6.2, 0, 1.2, .06, .08, 0x6c7377), B(1.0, 6.17, 0, .6, .09, .24, 0x5a6064)]), mat, cast: true }, { geo: new THREE.BoxGeometry(.5, .03, .2).translate(1, 6.11, 0), mat: this.bulb }] }]));
    // warm light pool under every lamp, visible at night only
    const glow = new THREE.ShaderMaterial({ ...GLOW, uniforms: { n: U.night }, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, vertexShader: 'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;uniform float n;void main(){float d=max(0.,1.-length(u));gl_FragColor=vec4(vec3(1.,.72,.42)*d*d*.26*n,1.);}' });
    this.glow = new Pool([{ to, parts: [{ geo: new THREE.PlaneGeometry(17, 17).rotateX(-Math.PI / 2).translate(1, .16, 0), mat: glow, receive: false }] }], { size: 9 });
    // balconies, doors, hedges and fences are all boxes
    this.boxes = new Pool([{ to: q.boxes, parts: [{ geo: box, mat: leafy(new THREE.MeshStandardMaterial({ roughness: .8 })), cast: true, tint: true }] }], { size: 4 });
    const close = autoMat(true, q.msaa && !!q.post), away = autoMat(false); this.kinds = q.autos;
    this.cars = Array.from({ length: q.autos }, (_, k) => [autoGeo(k, q.fineCars), autoGeo(k, 0)]).map(([near, far]) => new Pool([{ to: q.cars[0], parts: [{ geo: withShade(near, far), mat: close, cast: true, tint: true }] }, { to: q.cars[1], parts: [{ geo: pack(far), mat: away, tint: true }] }], { size: 3, extra: true }));
    this.beams = new Pool([{ to: q.cars[1], parts: [{ geo: new THREE.PlaneGeometry(24, 7.6).rotateX(-Math.PI / 2).translate(14, .14, 0), mat: beamMat(), receive: false }] }], { size: 20 });      // headlights on the road
    this.pools = [...this.things.values(), this.boxes, ...this.cars]; this.grp.add(...this.pools.map(p => p.grp), this.glow.grp, this.beams.grp);
  }
  kind(k, pool) { this.things.set(k, pool); this.pools.push(pool); this.grp.add(pool.grp); }
  place(k, list) { const m = new Float32Array(list.length * 16); list.forEach(([x, y, z, a], i) => stand(m, i, x, y, z, -a)); const pool = this.things.get(k), n = pool.add(m, PICTURE.has(k) ? Float32Array.from(list.flatMap(o => [o[4] / 255, 1, 1])) : null); if (k === 'lamp') this.glow.add(m); this.solid(k, list); if (LOOSE.has(k)) list.forEach(([x, y, z, a, move], i) => this.loose.push(PICTURE.has(k) ? [k, n + i, x, y, z, a, null, [move / 255, 1, 1]] : [k, n + i, x, y, z, a, move]));
    if (k === 'bin') list.forEach(([x, y, z, a], i) => this.bins.push({ bin: true, x, y, z, q: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a), hide: () => { pool.hide(n + i); this.stale = true; } }));
  }
  solid(k, list) { for (const [x, y, z, a] of list) for (const [t, u, v, w, ...size] of HARD[k] || []) { const c = Math.cos(a), s = Math.sin(a); this.hard(t, x + u * c - w * s, y + v, z + u * s + w * c, -a, ...size); } }
  add(P, boxes) {                                        // furniture and cars of one map piece
    const { ter } = this, L = k => (P[k] || []).map(o => [o[0] / 100, o[1] / 100, o[2] / 1000, ...o.slice(3)]);                                          // x axis points to the street
    for (const k of this.things.keys()) this.place(k, L(k).map(([x, z, a, ...more]) => [x, ter.walk(x, z), z, a, ...more])); this.boxes.add(boxes.m, boxes.c);
    this.lamps.push(...L('lamp').map(([x, z, a]) => new THREE.Vector3(x + Math.cos(a), ter.at(x, z) + 5.9, z + Math.sin(a))));
    const M = [], K = []; for (const [k, wd, h, c] of [['hedge', .8, 1.5, 0x2f4420], ['fence', .06, 1.3, 0x77705f]]) { const col = new THREE.Color(c).toArray(); for (const l of P[k] || []) { const p = pairs(l); for (let i = 0; i + 1 < p.length; i++) {
      const [a, b] = [p[i], p[i + 1]], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(len / 3), turn = -Math.atan2(b[1] - a[1], b[0] - a[0]); if (len < .2) continue;
      for (let q = 0; q < n; q++) { const t = (q + .5) / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, m = []; if ([-.5, -.25, 0, .25, .5].some(s => { const X = x + (b[0] - a[0]) * s / n, Z = z + (b[1] - a[1]) * s / n; return ter.levels.pit(X, Z, ter.h(X, Z), .5); })) continue; const y = ter.at(x, z) + h / 2 - .1; stand({ set: v => m.push(...v) }, 0, x, y, z, turn, len / n + .05, h, wd); M.push(...m); K.push(...col); this.hard(0, x, y, z, turn, len / n / 2 + .03, h / 2, wd / 2); }
    } } } this.boxes.add(Float32Array.from(M), Float32Array.from(K));
    // parked cars are kept as records so that the player can take one
    const n0 = this.parked.length, kinds = this.cars.map(() => []); L('car').forEach((o, j) => { const i = j + n0, c = { x: o[0], z: o[1], a: o[2] + (i % 3 === 0 ? Math.PI : 0), k: FLEET[i % FLEET.length] % this.kinds, c: PAINT[(i * 5 + (i / 7 | 0)) % PAINT.length], q: new THREE.Quaternion() }; c.y = ground(ter, c.x, c.z, c.a, c.q); kinds[c.k].push(c); this.parked.push(c); });
    kinds.forEach((list, k) => { const m = new Float32Array(list.length * 16), col = new Float32Array(list.length * 3), pool = this.cars[k]; const M = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1); list.forEach((c, i) => { M.compose(c, c.q, one).toArray(m, i * 16); new THREE.Color(c.c).toArray(col, i * 3); }); const n = pool.add(m, col); list.forEach((c, i) => { c.hide = () => { pool.hide(n + i); this.stale = true; }; }); });
  }
  update(view, refill) {
    const night = U.night.value > .04; if (refill || this.stale) for (const p of this.pools) p.fill(view); if (refill || night !== this.night) { if (night) this.glow.fill(view); this.glow.grp.visible = night; } this.night = night; this.stale = false;
  }
}
