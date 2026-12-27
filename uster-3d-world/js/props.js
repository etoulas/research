// Street furniture, hedges and parked cars. All shapes are generic and generated here.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { tint, pairs, chunks } from './town.js';
import { U } from './materials.js';
const B = (x, y, z, w, h, d, c) => tint(new THREE.BoxGeometry(w, h, d).toNonIndexed().translate(x, y, z), c);
const C = (x, y, z, r0, r1, h, c, n = 10) => tint(new THREE.CylinderGeometry(r0, r1, h, n).toNonIndexed().translate(x, y, z), c);
const J = a => mergeGeometries(a.map(g => (g.index ? g.toNonIndexed() : g)).map(g => (g.deleteAttribute('uv'), g)));

export function carGeo(kind) {                          // 0 hatchback, 1 estate, 2 SUV; x is forward
  const L = [3.95, 4.6, 4.45][kind], W = [1.74, 1.8, 1.86][kind], h = kind === 2 ? 1.64 : 1.45, b = kind === 2 ? .92 : .8, f = L / 2, lo = kind === 2 ? .3 : .22;
  // body and cabin as cross-sections along x: [x, bottom, top, half width at bottom, half width at top]
  const loft = (S, col) => { const P = [], w = [0, .55, 1]; const ring = ([x, y0, y1, w0, w1]) => [[x, y0, -w0 * .94], [x, y0 + (y1 - y0) * .45, -w0], [x, y1 - (y1 - y0) * .12, -w1], [x, y1, -w1 * .86], [x, y1 + .015, 0], [x, y1, w1 * .86], [x, y1 - (y1 - y0) * .12, w1], [x, y0 + (y1 - y0) * .45, w0], [x, y0, w0 * .94]];
    const R = S.map(ring), t = (a, b, c) => P.push(...a, ...b, ...c); for (let i = 0; i + 1 < R.length; i++) for (let k = 0; k < 8; k++) { t(R[i][k], R[i][k + 1], R[i + 1][k]); t(R[i][k + 1], R[i + 1][k + 1], R[i + 1][k]); }
    for (let k = 1; k < 8; k++) { t(R[0][0], R[0][k + 1], R[0][k]); const e = R.at(-1); t(e[0], e[k], e[k + 1]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return tint(g, col); };
  const w = W / 2, body = loft([[-f, lo + .16, b * .84, w * .86, w * .8], [-f + .18, lo, b, w * .97, w * .93], [-f * .35, lo, b, w, w * .95], [f * .3, lo, b * .985, w, w * .95], [f * .72, lo, b * .9, w * .98, w * .9], [f - .14, lo + .03, b * .78, w * .92, w * .82], [f, lo + .15, b * .66, w * .8, w * .7]], 0xffffff);
  const rear = kind === 0 ? -f + .22 : -f + .12, cab = [[rear, b - .06, b + .04, w * .86, w * .8], [rear + (kind ? .28 : .42), b - .06, h - .05, w * .9, w * .68], [-.1, b - .06, h, w * .92, w * .7], [f * .12, b - .06, h - .04, w * .91, w * .68], [f * .52, b - .08, b + .02, w * .88, w * .8]];
  const glass = loft(cab, 0x0c1114), roof = loft(cab.slice(1, 4).map(([x, , t], i) => [x + (i ? (i === 2 ? .04 : 0) : -.04), t - .035, t + .012, w * .69, w * .67]), 0xffffff);
  const paint = J([body, roof]), D = [glass]; for (const x of [-f * .62, f * .62]) for (const s of [-1, 1]) { D.push(tint(new THREE.CylinderGeometry(.32, .32, .2, 18).rotateX(Math.PI / 2).translate(x, .32, s * (w - .1)), 0x15161a), tint(new THREE.CylinderGeometry(.2, .2, .03, 10).rotateX(Math.PI / 2).translate(x, .32, s * (w + .004)), 0x9a9da0)); }
  for (const s of [-1, 1]) { D.push(B(f - .1, b * .7, s * w * .62, .16, .13, .34, 0xe8edf0), B(-f + .07, b * .82, s * w * .68, .12, .15, .26, 0x9c1210), B(f * .32, b + .05, s * (w + .07), .12, .11, .17, 0x15161a)); for (const x of [-.12]) D.push(B(x, (b + h) / 2 - .03, s * w * .82, .07, h - b, .05, 0x111111)); }
  D.push(B(f - .02, .42, 0, .06, .11, .5, 0xe9e9e4), B(-f + .01, .5, 0, .06, .11, .5, 0xe9e9e4), B(f - .03, .3, 0, .08, .16, W * .7, 0x141416), B(-f + .03, .3, 0, .08, .14, W * .7, 0x141416), B(0, lo + .02, 0, L * .7, .1, W * .8, 0x101010));
  return { paint, detail: J(D), L, W };
}
export const PAINT = [0xc9ccce, 0xf0f0ee, 0x15171a, 0x3a3f45, 0x7d8388, 0x1e3a5f, 0x7c1b1b, 0x2f4a3a, 0x8c8678, 0x24272b, 0xe4e5e6, 0x40617c];
export const paintMat = () => new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: .35, roughness: .38, clearcoat: 1, clearcoatRoughness: .08, side: THREE.DoubleSide });
export const detailMat = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .22, metalness: .1, side: THREE.DoubleSide });

export class Props {
  constructor(ter) {
    this.ter = ter; this.grp = new THREE.Group(); this.lamps = []; this.parked = []; this.kinds = []; this.cut = []; this.last = null;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6 }), inst = (geo, k, m = mat, cast = true) => this.kinds.push({ geo, k, m, cast });
    const slats = []; for (let i = 0; i < 4; i++) slats.push(B(-.18 + i * .12, .45, 0, .1, .04, 1.8, 0x8a5a35)); for (let i = 0; i < 3; i++) slats.push(B(-.3 - i * .03, .6 + i * .13, 0, .035, .1, 1.8, 0x8a5a35));
    for (const s of [-.7, .7]) slats.push(B(0, .22, s, .46, .44, .06, 0x3a3d40), B(-.32, .65, s, .05, .5, .06, 0x3a3d40));
    inst(J(slats), 'bench');
    inst(J([C(0, .35, 0, .11, .13, .7, 0xb3261e), C(0, .74, 0, .05, .12, .1, 0xb3261e), C(0, .05, 0, .18, .18, .1, 0x8d1c16), B(0, .52, 0, .14, .1, .34, 0x9aa0a4)]), 'hydrant');
    inst(J([C(0, .55, 0, .22, .2, .85, 0x59625e, 14), C(0, 1.02, 0, .24, .24, .08, 0x33393a, 14)]), 'bin');
    inst(J([B(0, 1.15, 0, .34, .62, .44, 0xf2c200), B(.175, 1.32, 0, .01, .05, .3, 0x222222), B(0, .42, 0, .08, .84, .08, 0x44484a)]), 'post');
    inst(J([C(0, .45, 0, .06, .07, .9, 0x3d4244), C(0, .8, 0, .065, .065, .08, 0xe8e8e8)]), 'bollard');
    inst(J([C(0, .35, 0, .85, .75, .7, 0x9b968c, 8), C(0, .69, 0, .74, .74, .04, 0x2f5a62, 8), C(-.5, .85, 0, .14, .18, 1.7, 0x8f8a80, 8), B(-.2, 1.25, 0, .5, .05, .05, 0x6b5a34)]), 'fountain');
    const rack = []; for (let i = -2; i <= 2; i++) { rack.push(B(0, .4, i * .6, .9, .04, .04, 0x9aa0a4), B(-.43, .2, i * .6, .04, .4, .04, 0x9aa0a4), B(.43, .2, i * .6, .04, .4, .04, 0x9aa0a4)); if (i % 2 === 0) { for (const x of [-.5, .5]) rack.push(tint(new THREE.TorusGeometry(.32, .025, 5, 16).translate(x, .34, i * .6 + .12), 0x17181a)); rack.push(B(0, .62, i * .6 + .12, .75, .04, .04, [0x2a5fa0, 0xa02a2a, 0x2a7a4a][(i + 2) / 2]), B(.38, .98, i * .6 + .12, .05, .05, .5, 0x222222), B(-.28, .9, i * .6 + .12, .26, .06, .14, 0x222222)); } } inst(J(rack), 'bikes');
    inst(J([C(0, 1.45, 0, .04, .04, 2.9, 0x8d9296), B(0, 2.6, 0, .05, .5, .62, 0xf3d21b), B(0, 1.5, 0, .06, .8, .5, 0xe9ecee), B(-1.9, 1.2, 0, .05, 2.4, 3.2, 0xb9c9cb), B(-1.15, 2.42, 0, 1.7, .1, 3.5, 0x4a5155), B(-1.6, .45, 0, .4, .06, 2.2, 0x8a5a35), B(-.45, 1.2, -1.6, .06, 2.4, .06, 0x4a5155), B(-.45, 1.2, 1.6, .06, 2.4, .06, 0x4a5155)]), 'bus');
    const lampG = J([C(0, 3.1, 0, .055, .09, 6.2, 0x6c7377, 8), B(.55, 6.2, 0, 1.2, .06, .08, 0x6c7377), B(1.0, 6.17, 0, .6, .09, .24, 0x5a6064)]); inst(lampG, 'lamp');
    this.bulb = new THREE.MeshStandardMaterial({ color: 0xdddddd, emissive: 0xffd9a0, emissiveIntensity: 0 }); inst(new THREE.BoxGeometry(.5, .03, .2).translate(1, 6.11, 0), 'lamp', this.bulb, false);
    // warm light pool under every lamp, visible at night only
    const pool = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { n: U.night }, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, vertexShader: 'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 u;uniform float n;void main(){float d=max(0.,1.-length(u));gl_FragColor=vec4(vec3(1.,.72,.42)*d*d*.26*n,1.);}' });
    this.pool = pool; inst(new THREE.PlaneGeometry(17, 17).rotateX(-Math.PI / 2).translate(1, .16, 0), 'lamp', pool, false);
    this.solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }); this.carGeos = [0, 1, 2].map(carGeo); this.pm = paintMat(); this.dm = detailMat();
  }
  add(P) {                                               // furniture and cars of one chunk; returns the line segments that block the way
    const { ter, grp } = this, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), V = new THREE.Vector3(), solids = [], L = k => (P[k] || []).map(o => [o[0] / 100, o[1] / 100, o[2] / 1000]);      // x axis points to the street
    for (const { geo, k, m, cast } of this.kinds) {
      const list = L(k); if (!list.length) continue; const I = new THREE.InstancedMesh(geo, m, list.length); list.forEach((o, i) => I.setMatrixAt(i, M.compose(V.set(o[0], ter.walk(o[0], o[1]), o[1]), Q.setFromAxisAngle(Y, -o[2]), one)));
      I.castShadow = cast; I.receiveShadow = true; this.keep(I, k === 'lamp' ? 420 : k === 'bus' ? 300 : 170);
    }
    this.lamps.push(...L('lamp').map(([x, z, a]) => new THREE.Vector3(x + Math.cos(a), ter.h(x, z) + 5.9, z + Math.sin(a))));
    const G = []; for (const [k, wd, h, c] of [['hedge', .8, 1.5, 0x2f4420], ['fence', .06, 1.3, 0x77705f]]) for (const l of P[k] || []) { const p = pairs(l); for (let i = 0; i + 1 < p.length; i++) { const [a, b] = [p[i], p[i + 1]], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(len / 3); if (len < .2) continue; for (let q = 0; q < n; q++) { const t = (q + .5) / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; G.push(tint(new THREE.BoxGeometry(len / n + .05, h, wd).rotateY(-Math.atan2(b[1] - a[1], b[0] - a[0])).translate(x, ter.h(x, z) + h / 2 - .1, z), c)); } solids.push([...a, ...b, Math.max(ter.h(...a), ter.h(...b)) + h]); } }
    if (G.length) grp.add(...chunks(G, this.solid));
    // parked cars are kept as records so that the player can take one
    const n0 = this.parked.length, parked = L('car').map((o, j) => { const i = j + n0; return { x: o[0], z: o[1], a: o[2] + (i % 3 === 0 ? Math.PI : 0), k: (i * 7) % 3, c: PAINT[(i * 5 + (i / 7 | 0)) % PAINT.length], y: ter.h(o[0], o[1]) }; }), T = new Map(); for (const c of parked) { const k = c.k + '|' + Math.floor(c.x / 256) + '|' + Math.floor(c.z / 256); (T.get(k) || T.set(k, []).get(k)).push(c); }
    for (const a of T.values()) { const g = this.carGeos[a[0].k], I = [g.paint, g.detail].map((q, j) => { const m = new THREE.InstancedMesh(q, j ? this.dm : this.pm, a.length); m.castShadow = !j; m.receiveShadow = true; return m; }); a.forEach((c, i) => { M.compose(V.set(c.x, c.y, c.z), Q.setFromAxisAngle(Y, -c.a), one); I[0].setMatrixAt(i, M); I[1].setMatrixAt(i, M); I[0].setColorAt(i, new THREE.Color(c.c)); c.hide = () => { M.makeScale(0, 0, 0); for (const m of I) { m.setMatrixAt(i, M); m.instanceMatrix.needsUpdate = true; } c.gone = true; }; }); this.keep(I[0], 300); this.keep(I[1], 300); }
    this.parked.push(...parked); this.last = null; return solids;
  }
  keep(m, R) { m.computeBoundingSphere(); m.frustumCulled = true; this.grp.add(m); this.cut.push([m, m.boundingSphere.center, m.boundingSphere.radius + R]); }      // R: drawn up to this distance
  update(p) {
    const night = U.night.value > .05; if (this.last && this.night === night && Math.hypot(p.x - this.last.x, p.z - this.last.z) < 10) return; this.last = { x: p.x, z: p.z }; this.night = night;
    for (const [m, c, R] of this.cut) m.visible = Math.hypot(c.x - p.x, c.z - p.z) < R && (m.material !== this.pool || night);
  }
}
