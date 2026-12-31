// The Greifensee: its surface, the piers and the boats of the harbour. Outline and height of the lake are surveyed, piers come from the map; boats and the depth of the water are invented.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lakeMaterial } from './materials.js';
import { inPoly, pairs, tint } from './town.js';

const DECK = .36, HARBOUR = [-2100, 890, -2025, 1020];      // height of the piers above the water; where boats are moored, x0 z0 x1 z1
const shell = L => {                                         // an open hull, bow towards +x
  const W = L * .33, H = .62, R = [[-.5, .8, 0], [-.15, 1, 0], [.2, .86, .04], [.4, .45, .1], [.5, .02, .18]].map(([x, w, up]) => [x * L, w * W / 2, up]), v = [], tri = (...q) => v.push(...q.flat()), at = ([x, w, up], s, k) => [x, k ? H + up - .22 : -.25, s * w * (k ? 1 : .55)];
  for (let i = 0; i + 1 < R.length; i++) { const [a, b] = [R[i], R[i + 1]]; for (const s of [1, -1]) { const q = [at(a, s, 0), at(b, s, 0), at(b, s, 1), at(a, s, 1)]; s > 0 ? tri(q[0], q[1], q[2], q[0], q[2], q[3]) : tri(q[0], q[2], q[1], q[0], q[3], q[2]); } const f = q => [[q[0], .12, q[1] * .9], [q[0], .12, -q[1] * .9]], [p, r] = f(a), [s, t] = f(b); tri(p, s, t, p, t, r); }
  const a = R[0]; tri(at(a, 1, 0), at(a, 1, 1), at(a, -1, 1), at(a, 1, 0), at(a, -1, 1), at(a, -1, 0)); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return g;
};
const bare = g => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; };

export class Lake {
  constructor(w, ter, q) {
    this.y = w.lake.y / 100; this.w = w; this.ter = ter; this.piers = w.piers.map(r => { const P = pairs(r[0]), X = P.map(p => p[0]), Z = P.map(p => p[1]); return { r, box: [Math.min(...X), Math.min(...Z), Math.max(...X), Math.max(...Z)] }; }); this.solid = []; this.grp = new THREE.Group();
    const v = w.lake.v, pos = new Float32Array(v.length / 2 * 3), nor = new Float32Array(pos.length), g = new THREE.BufferGeometry(), ix = w.lake.i.slice(); for (let i = 0, o = 0; i < v.length; i += 2, o += 3) { pos[o] = v[i] / 10; pos[o + 1] = this.y; pos[o + 2] = v[i + 1] / 10; nor[o + 1] = 1; }
    for (let i = 0; i < ix.length; i += 3) { const [a, b, c] = [ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3]; if ((pos[b + 2] - pos[a + 2]) * (pos[c] - pos[a]) - (pos[b] - pos[a]) * (pos[c + 2] - pos[a + 2]) < 0) [ix[i + 1], ix[i + 2]] = [ix[i + 2], ix[i + 1]]; }      // all of them look up
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(ix); this.mesh = new THREE.Mesh(g, lakeMaterial(!!q.post)); this.mesh.receiveShadow = true; this.grp.add(this.mesh);
    const wood = this.jetties(), boats = this.boats(); this.solid.push(...wood, ...boats.hulls); const all = new THREE.Mesh(mergeGeometries([...wood, ...boats.hulls, ...boats.rest].map(bare)), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7, side: THREE.DoubleSide })); all.castShadow = all.receiveShadow = true; this.grp.add(all);
  }
  over(x, z) { const L = this.ter.h(x, z); return L < this.y - .04 && L > this.y - 1.6; }      // is there lake here?
  depth(x, z) { return this.over(x, z) ? this.y - this.ter.h(x, z) : 0; }
  pier(x, z) { for (const { r, box: b } of this.piers) if (x > b[0] && x < b[2] && z > b[1] && z < b[3] && inPoly(r[0], x * 10, z * 10) && !r.slice(1).some(h => inPoly(h, x * 10, z * 10))) return this.y + DECK; }
  jetties() {
    const out = []; for (const { r } of this.piers) {
      const R = r.map(p => { const q = pairs(p).map(([x, z]) => new THREE.Vector2(x, -z)); if (q[0].equals(q.at(-1))) q.pop(); return q; }), sh = new THREE.Shape(R[0]); sh.holes = R.slice(1).map(h => new THREE.Path(h)); out.push(tint(new THREE.ExtrudeGeometry(sh, { depth: .22, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, this.y + DECK - .22, 0), 0x8b7a63));
      const P = pairs(r[0]); for (let i = 0; i + 1 < P.length; i++) { const [a, b] = [P[i], P[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let t = 1.5; t < L - .5; t += 4) { const x = a[0] + (b[0] - a[0]) * t / L, z = a[1] + (b[1] - a[1]) * t / L; if (this.depth(x, z) > .3) out.push(tint(new THREE.CylinderGeometry(.11, .11, 2.1, 6).translate(x, this.y - .6, z), 0x5d5142)); } }
    } return out;
  }
  boats() {                                                  // along the piers of the harbour, bow to the pier
    const hulls = [], rest = [], used = [], near = [], HULL = [0xe9e7e0, 0x2c4a6b, 0xf2f0ea, 0x7b2d26, 0x35524a, 0xdcd3bd], COVER = [0x2b4f7d, 0x47545c, 0x8a3a2c, 0x3b5d49]; let n = 0;
    for (const { r } of this.piers) { const P = pairs(r[0]); for (let i = 0; i + 1 < P.length; i++) {
      const [a, b] = [P[i], P[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L; if (L < 6) continue;
      for (let t = 2; t < L - 1; t += 3.1) for (const s of [1, -1]) {
        const len = 5 + (n * 7 % 5) * .35, nx = -dz * s, nz = dx * s, at = d => [a[0] + dx * t + nx * d, a[1] + dz * t + nz * d], [x, z] = at(len / 2 + .5); if (x < HARBOUR[0] || x > HARBOUR[2] || z < HARBOUR[1] || z > HARBOUR[3]) continue;
        if ([.4, 1.2, 2, 3, 4, 5, len + .4].some(d => [-1.1, 0, 1.1].some(e => { const [X, Z] = at(d); return this.pier(X + dx * e, Z + dz * e) !== undefined || this.depth(X, Z) < .7; })) || used.some(q => Math.hypot(q[0] - x, q[1] - z) < 2.9) || n > 70) continue; if (n++ % 6 === 4) { used.push([x, z]); continue; }      // here and there a free berth
        used.push([x, z]); const turn = Math.atan2(nz, -nx), put = (g, c) => tint(g.rotateY(turn).translate(x, this.y, z), c); hulls.push(put(shell(len), HULL[n * 5 % 6]));
        if (n % 3) rest.push(put(new THREE.CylinderGeometry(.045, .06, len * 1.35, 5).translate(len * .08, len * .675 + .1, 0), 0xb9bdbf), put(new THREE.CylinderGeometry(.12, .1, len * .46, 6).rotateZ(Math.PI / 2).translate(-len * .16, 1.25, 0), COVER[n % 4])); else rest.push(put(new THREE.BoxGeometry(len * .62, .08, len * .28).translate(-len * .12, .62, 0), COVER[n % 4]));
      }
    } } this.count = hulls.length; return { hulls, rest };
  }
}
