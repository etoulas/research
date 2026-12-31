// Terrain, building meshes, road markings, railway, platforms and signs.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { groundMaterial, facadeMaterial, roofMaterial, fenceMaterial } from './materials.js';

// Heights for the whole map in memory; the drawn surface gets coarser with distance.
// Near the player the ground is drawn in 128 m blocks of 2 or 4 m cells, everywhere else as one mesh of 8 or 16 m cells per map piece.
const BLOCK = 128;
export class Terrain {
  constructor(w, data, q, levels, pass) {                    // levels: bridges and underpasses, see levels.js; pass: what the underpasses look like
    this.w = w; this.levels = levels; this.pass = pass; this.q = q; this.nx = data.nx; this.nz = data.nz; this.c = data.cell; this.d = data.h; this.far = data.far; this.farN = Math.round(Math.sqrt(data.far.length)); this.farHalf = 8000;
    this.plats = w.platforms.map(([p, h, roof], i) => ({ p, h: h / 100, roof, open: levels.slabs.get(i) }));
    this.grp = new THREE.Group(); this.mat = groundMaterial(!!q.post); this.index = new Map(); this.blocks = new Map(); this.coarse = []; this.last = null;
    for (let j = 0; j < w.nj; j++) for (let i = 0; i < w.ni; i++) { this.coarse.push({ m: [], x: w.x0 + i * w.chunk, z: w.z0 + j * w.chunk }); }
    // no grass over an opening: such a cell gets 3 mm more at its corner, which the shader of the grass notices
    for (const k of levels.gone) for (let i = 0; i < 4; i++) { const x = w.x0 + (k % levels.n * 2 + i % 2) * this.c, z = w.z0 + (Math.floor(k / levels.n) * 2 + (i >> 1)) * this.c; for (let s = 0; s < 25; s++) { const X = x + .05 + s % 5 * .47, Z = z + .05 + (s / 5 | 0) * .47, h = this.h(X, Z); if (!levels.pit(X, Z, h, .15) && Math.abs(this.at(X, Z) - h) < .15) continue; this.d[Math.round((z - w.z0) / this.c) * this.nx + Math.round((x - w.x0) / this.c)] += .003; break; } }
    this.soft = this.calm(); this.hill = this.hills(); this.grp.add(...this.hill, pass.mesh);      // the Fallback mode shows them only from the air
  }
  bare(x, z) { const k = Math.floor((z - this.w.z0) / this.c) * this.nx + Math.floor((x - this.w.x0) / this.c), v = this.d[k]; if (Math.abs(v * 100 - Math.round(v * 100)) < .1) this.d[k] += .003; }      // the same for something built on a lawn
  h(x, z) {
    const { nx, nz, d, c, w } = this, fx = THREE.MathUtils.clamp((x - w.x0) / c, 0, nx - 1.001), fz = THREE.MathUtils.clamp((z - w.z0) / c, 0, nz - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j;
    const a = d[j * nx + i], b = d[j * nx + i + 1], e = d[(j + 1) * nx + i], f = d[(j + 1) * nx + i + 1];
    return u + v <= 1 ? a + (b - a) * u + (e - a) * v : f + (e - f) * (1 - u) + (b - f) * (1 - v);
  }
  // The height of the ground for something at height y, for example the floor of an underpass below a street. Without y the highest one, with -99 the lowest
  at(x, z, y = 1e9) { const L = this.levels; if (!L.any(x, z)) return this.h(x, z); const g = L.list(x, z) ? this.h(x, z) : null; return L.c ? L.pick(y, g) : g; }
  slab(x, z) { for (const p of this.plats) if (inPoly(p.p, x * 10, z * 10) && (!p.open || p.open.some(([o, ...h]) => inPoly(o, x, z) && !h.some(q => inPoly(q, x, z))))) return p.y + p.h; }      // station platforms
  top(x, z, y) { return Math.max(this.at(x, z, y), this.lake ?? -1e9); }      // the same, or the surface of the lake: nowhere in the map is dry ground lower than that
  walk(x, z, y = 1e9) { const L = this.levels, s = this.slab(x, z); if (!L.any(x, z)) return s ?? this.h(x, z); const g = L.list(x, z) ? this.h(x, z) : null; return L.pick(y, s === undefined ? g : null, s); }
  calm() {                                                // heights without the unrest of the laser scan, only for the shading: streets look even although every bump is still there to feel
    const { nx, nz, d } = this; let a = Float32Array.from(d), b = new Float32Array(a.length); for (const s of [1, 2]) { for (let j = 0, o = 0; j < nz; j++) for (let i = 0; i < nx; i++, o++) { const l = Math.min(i, s), k = Math.min(nx - 1 - i, s); b[o] = a[o] * .5 + (a[o - l] + a[o + k]) * .25; } for (let j = 0, o = 0; j < nz; j++) { const u = Math.min(j, s) * nx, v = Math.min(nz - 1 - j, s) * nx; for (let i = 0; i < nx; i++, o++) a[o] = b[o] * .5 + (b[o - u] + b[o + v]) * .25; } } return a;
  }
  grid(n) {                                               // n x n vertices plus a skirt that hides the steps between detail levels
    if (this.index.has(n)) return this.index.get(n); const ix = [];
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; ix.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
    const rim = []; for (let i = 0; i < n - 1; i++) rim.push(i); for (let j = 0; j < n - 1; j++) rim.push(j * n + n - 1); for (let i = n - 1; i > 0; i--) rim.push((n - 1) * n + i); for (let j = n - 1; j > 0; j--) rim.push(j * n);
    rim.forEach((v, k) => { const q = (k + 1) % rim.length; ix.push(v, rim[q], n * n + k, rim[q], n * n + q, n * n + k); });
    const r = { ix: new THREE.BufferAttribute(new Uint16Array(ix), 1), rim }; this.index.set(n, r); return r;
  }
  patch(x0, z0, size, step, sink, lid) {                  // step = how many 2 m cells one drawn cell covers, lid: bits of the underpasses whose openings are closed
    const { nx, nz, c, d, w } = this, n = size / (c * step) + 1, { ix, rim } = this.grid(n), N = n * n + rim.length, pos = new Float32Array(N * 3), nor = new Int8Array(N * 4), I = Math.round((x0 - w.x0) / c), J = Math.round((z0 - w.z0) / c);
    let lo = 1e9, hi = -1e9; const at = (i, j) => Math.round(d[THREE.MathUtils.clamp(j, 0, nz - 1) * nx + THREE.MathUtils.clamp(i, 0, nx - 1)] * 100) / 100;      // whole centimetres, without the mark for the grass
    const { soft } = this, even = (i, j) => soft[THREE.MathUtils.clamp(j, 0, nz - 1) * nx + THREE.MathUtils.clamp(i, 0, nx - 1)];
    for (let j = 0, o = 0; j < n; j++) for (let i = 0; i < n; i++, o++) {
      const a = I + i * step, b = J + j * step, y = at(a, b), gx = even(a - 1, b) - even(a + 1, b), gz = even(a, b - 1) - even(a, b + 1), l = Math.hypot(gx, 2 * c, gz); lo = Math.min(lo, y); hi = Math.max(hi, y);
      pos[o * 3] = x0 + i * c * step; pos[o * 3 + 1] = y - sink; pos[o * 3 + 2] = z0 + j * c * step; nor[o * 4] = gx / l * 127; nor[o * 4 + 1] = 2 * c / l * 127; nor[o * 4 + 2] = gz / l * 127;
    }
    rim.forEach((v, k) => { const o = n * n + k; pos[o * 3] = pos[v * 3]; pos[o * 3 + 1] = pos[v * 3 + 1] - 1.5 * step; pos[o * 3 + 2] = pos[v * 3 + 2]; nor.copyWithin(o * 4, v * 4, v * 4 + 4); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setIndex(ix); const far = this.more(g, x0, z0, size, n, step, sink, lid);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(x0 + size / 2, (lo + hi) / 2, z0 + size / 2), Math.max(far, Math.hypot(size * .7072, (hi - lo) / 2 + 3))); slim(g); const m = new THREE.Mesh(g, this.mat); m.receiveShadow = true; this.grp.add(m); return m;
  }
  more(g, x0, z0, size, n, step, sink, lid) {               // pieces around the openings of underpasses, and the roads on bridges; returns how far they reach
    const { w, levels: { blocks, d } } = this, N = (w.x1 - w.x0) / BLOCK, L = []; for (let z = z0; z < z0 + size; z += BLOCK) for (let x = x0; x < x0 + size; x += BLOCK) { const b = blocks.get((z - w.z0) / BLOCK * N + (x - w.x0) / BLOCK); if (b) L.push(b); } if (!L.length) return 0;      // near an underpass there is no skirt: it would hang from the ceiling
    const pos = [g.attributes.position.array], nor = [g.attributes.normal.array], ix = [...g.index.array], on = []; let o = pos[0].length / 3, far = 0; const add = (v, nv, i, ni) => { if (!nv) return; const P = d.gv.slice(v * 3, (v + nv) * 3); for (let k = 0; k < nv * 3; k += 3) { P[k + 1] -= sink; far = Math.max(far, Math.hypot(P[k] - x0 - size / 2, P[k + 2] - z0 - size / 2) + 8); } pos.push(P); nor.push(d.gn.slice(v * 4, (v + nv) * 4)); for (let k = i; k < i + ni; k++) ix.push(o + d.gi[k]); o += nv; };
    for (const b of L) { if (size === BLOCK && b.holes.size) { let k = 0; for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++, k += 6) if (b.holes.has((i * step >> 1) + (j * step >> 1) * 32)) ix.fill(0, k, k + 6); this.grid(n).rim.forEach((v, r, a) => { const w = a[(r + 1) % a.length], P = pos[0], x = (P[v * 3] + P[w * 3]) / 2, z = (P[v * 3 + 2] + P[w * 3 + 2]) / 2; if (this.pass.places.some(q => x > q.box[0] - 3 && x < q.box[3] + 3 && z > q.box[2] - 3 && z < q.box[5] + 3)) ix.fill(0, k + r * 6, k + r * 6 + 6); }); add(b.v, b.nv, b.i, b.ni); let i = b.i + b.ni; for (const [k, l] of b.lids) { if (lid >> k & 1) for (let q = i; q < i + l; q++) ix.push(o - b.nv + d.gi[q]); i += l; } } if (b.dnv) on.push([o, o + b.dnv]); add(b.dv, b.dnv, b.di, b.dni); }
    const join = (a, T) => { const r = new T(a.reduce((s, q) => s + q.length, 0)); let k = 0; for (const q of a) { r.set(q, k); k += q.length; } return r; }; g.setAttribute('position', new THREE.BufferAttribute(join(pos, Float32Array), 3)); g.setAttribute('normal', new THREE.BufferAttribute(join(nor, Int8Array), 4, true)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(ix), 1)); if (on.length) { const D = new Float32Array(o), W = g.attributes.normal.array; for (const [s, e] of on) for (let k = s; k < e; k++) D[k] = W[k * 4 + 3] ? 2 + (W[k * 4 + 3] - 1) / 126 : 1; g.setAttribute('aD', new THREE.BufferAttribute(D, 1)); } return far;      // aD: 1 on bridges, 2 to 3 on jetties: the direction of their boards; everywhere else it is missing and counts as 0
  }
  under(p, h, view) {                                       // which underpasses are drawn: the near ones, as long as the ground there is drawn in blocks. Returns one bit for each
    const { pass, q } = this, on = new Set(); pass.places.forEach(({ box: [x0, , z0, x1, , z1] }, i) => { if (Math.hypot(Math.max(x0 - p.x, 0, p.x - x1), Math.max(z0 - p.z, 0, p.z - z1), h) < Math.min(view, q.blocks, q.under)) on.add(i); }); pass.show(on); return [...on].reduce((s, i) => s | 1 << i, 0);
  }
  update(p, force, h = 0, view = this.q.view) {           // h: height of the camera above the ground, view: how far the map is drawn
    if (!force && this.last && Math.hypot(p.x - this.last.x, p.z - this.last.z) < 10 && Math.abs(h - this.last.h) < 5 + h * .05 && Math.abs(view - this.last.view) < view * .2) return; this.last = { x: p.x, z: p.z, h, view }; for (const m of this.hill) m.visible = this.q.view > 5000 || h > 30;
    const S = this.w.chunk, dist = (x, z, s) => Math.hypot(Math.max(x - p.x, 0, p.x - x - s), Math.max(z - p.z, 0, p.z - z - s), h); for (const b of this.blocks.values()) b.m.visible = false; const open = this.under(p, h, view), N = (this.w.x1 - this.w.x0) / BLOCK;
    for (const c of this.coarse) {
      const d = dist(c.x, c.z, S), lod = d < this.q.blocks ? -1 : d < this.q.coarse ? 0 : 1; for (const m of c.m) if (m) m.visible = false; if (d > view) continue;
      if (lod >= 0) { (c.m[lod] ||= this.patch(c.x, c.z, S, lod ? 8 : 4, lod ? .5 : .22)).visible = true; continue; }
      for (let Z = c.z; Z < c.z + S; Z += 2 * BLOCK) for (let X = c.x; X < c.x + S; X += 2 * BLOCK) {      // four coarse blocks become one
        let four = [[X, Z], [X + BLOCK, Z], [X, Z + BLOCK], [X + BLOCK, Z + BLOCK]].map(([x, z]) => {
          const n = (z - this.w.z0) / BLOCK * N + (x - this.w.x0) / BLOCK, D = dist(x, z, BLOCK), L = this.levels.blocks.get(n); return [x, z, BLOCK, D < this.q.sharp ? 1 : D < this.q.blocks || L ? 2 : 4, L ? L.lids.reduce((s, [i]) => s | 1 << i & ~open, 0) : 0];
        }); if (four.every(b => b[3] === 4)) four = [[X, Z, 2 * BLOCK, 4, 0]];
        for (const a of four) { const k = a.join('|'); let b = this.blocks.get(k); if (!b) this.blocks.set(k, b = { m: this.patch(a[0], a[1], a[2], a[3], [0, 0, .05, 0, .22][a[3]], a[4]) }); b.m.visible = true; b.t = performance.now(); }
      }
    }
    const most = this.q.coarse > 1000 ? 120 : 64, off = m => { this.grp.remove(m); m.geometry.dispose(); }; if (this.blocks.size > most) for (const [k, b] of [...this.blocks].sort((a, b) => a[1].t - b[1].t).slice(0, this.blocks.size - most * .7)) if (!b.m.visible) { off(b.m); this.blocks.delete(k); }
    const old = this.coarse.filter(c => c.m[0] && !c.m[0].visible); if (old.length > 5) for (const c of old.sort((a, b) => dist(b.x, b.z, S) - dist(a.x, a.z, S)).slice(0, old.length - 3)) { off(c.m[0]); c.m[0] = null; }      // the finer mesh of far pieces is made again when you come back
  }
  farH(x, z) { const N = this.farN, S = 2 * this.farHalf / (N - 1), fx = THREE.MathUtils.clamp((x + this.farHalf) / S, 0, N - 1.001), fz = THREE.MathUtils.clamp((z + this.farHalf) / S, 0, N - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, d = this.far, a = d[j * N + i], b = d[j * N + i + 1], e = d[(j + 1) * N + i], f = d[(j + 1) * N + i + 1]; return u + v <= 1 ? a + (b - a) * u + (e - a) * v : f + (e - f) * (1 - u) + (b - f) * (1 - v); }
  hills() {                                               // 100 m grid (Fallback: 200 m) around the map, joined to its edge by a strip that blends the heights
    const { w } = this, k = this.q.view > 5000 ? 1 : 2, N = (this.farN - 1) / k + 1, H = this.farHalf, S = 2 * H / (N - 1), rx0 = Math.floor((w.x0 - 60) / S) * S, rx1 = Math.ceil((w.x1 + 60) / S) * S, rz0 = Math.floor((w.z0 - 60) / S) * S, rz1 = Math.ceil((w.z1 + 60) / S) * S, pos = [], ix = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) pos.push(i * S - H, this.far[j * k * this.farN + i * k], j * S - H);
    for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const x = i * S - H, z = j * S - H; if (x >= rx0 && x < rx1 && z >= rz0 && z < rz1) continue; const a = j * N + i; ix.push(a, a + N, a + 1, a + 1, a + N, a + N + 1); }
    const strip = (a, b, A, B) => {                       // inner edge a-b on the map, outer edge A-B on the hill grid
      const K = 160, R = 8, o = pos.length / 3; for (let r = 0; r <= R; r++) for (let k = 0; k <= K; k++) { const t = k / K, s = r / R, ix_ = a[0] + (b[0] - a[0]) * t, iz = a[1] + (b[1] - a[1]) * t, x = ix_ + (A[0] + (B[0] - A[0]) * t - ix_) * s, z = iz + (A[1] + (B[1] - A[1]) * t - iz) * s, q = s * s * (3 - 2 * s); pos.push(x, (this.h(ix_, iz) - .22) * (1 - q) + this.farH(x, z) * q, z); }
      for (let r = 0; r < R; r++) for (let k = 0; k < K; k++) { const q = o + r * (K + 1) + k; ix.push(q, q + 1, q + K + 1, q + 1, q + K + 2, q + K + 1); }
    };
    const m = [[w.x0, w.z0], [w.x1, w.z0], [w.x1, w.z1], [w.x0, w.z1]], M = [[rx0, rz0], [rx1, rz0], [rx1, rz1], [rx0, rz1]]; for (let k = 0; k < 4; k++) strip(m[k], m[(k + 1) % 4], M[k], M[(k + 1) % 4]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals(); tight(g);
    const part = new Map(); for (let i = 0; i < ix.length; i += 3) { const k = Math.floor((pos[ix[i] * 3] + H) / 4001) * 4 + Math.floor((pos[ix[i] * 3 + 2] + H) / 4001); if (!part.has(k)) part.set(k, []); part.get(k).push(ix[i], ix[i + 1], ix[i + 2]); }
    return [...part.values()].map(q => { const o = new THREE.BufferGeometry(), b = new THREE.Box3(), v = new THREE.Vector3(); o.setAttribute('position', g.attributes.position); o.setAttribute('normal', g.attributes.normal); o.setIndex(q); for (const i of q) b.expandByPoint(v.fromBufferAttribute(g.attributes.position, i)); o.boundingSphere = b.getBoundingSphere(new THREE.Sphere()); return new THREE.Mesh(o, this.mat); });
  }
}
export function inPoly(p, x, y) { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > y !== p[j + 1] > y && x < (p[j] - p[i]) * (y - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; }

const keep = new URLSearchParams(location.search).has('keep');      // tools/check.cjs looks at the shapes
export const slim = g => { if (keep) return g; g.boundingSphere || g.computeBoundingSphere(); for (const a of Object.values(g.attributes)) a.onUpload(function () { this.bytes = this.array.byteLength; this.array = null; }); return g; };
export const tight = g => {                                  // directions and colours in fewer bytes, for shapes that are finished
  const n = g.attributes.normal, c = g.attributes.color, N = g.attributes.position.count, four = (a, A, k) => { for (let i = 0; i < N; i++) for (let j = 0; j < 3; j++) A[i * 4 + j] = Math.round(a.array[i * a.itemSize + j] * k); return new THREE.BufferAttribute(A, 4, true); };
  if (n?.array instanceof Float32Array) g.setAttribute('normal', four(n, new Int8Array(N * 4), 127)); if (c?.array instanceof Float32Array && c.itemSize === 3 && c.array.every(v => v <= 1)) { const C = four(c, new Uint16Array(N * 4), 65535); for (let i = 3; i < N * 4; i += 4) C.array[i] = 65535; g.setAttribute('color', C); } return g;
};
// Walls, roofs and garden walls of all map pieces: one drawing for each of the three. In it, every piece has 16 parts of 128 m, which can be switched on and off and are left out when they are not in view.
// The sharp shadow map only covers some 70 m around the player, whole pieces of 512 m would be mostly wasted there.
// The worker built the vertex arrays, coordinates are 1/80 m around the middle of the piece.
class Batch extends THREE.BatchedMesh {
  constructor(name, mat, parts, room, cast, close) { super(parts, Math.max(room, 3), 0, mat); this.name = name; this.close = close; this.left = room; this.castShadow = cast; this.receiveShadow = true; this.frustumCulled = false; }
  onBeforeShadow(r, o, cam, shadowCam, g, m) { if (this.close && shadowCam.userData.wide) this._multiDrawCount = 0; else super.onBeforeShadow(r, o, cam, shadowCam, g, m); }      // close: only in the near shadow map, see nearOnly in pool.js
}
export class Town {
  constructor(w, fence) {                                    // w.count.town: how many corners the three have in all, counted by tools/build_levels.py; fence: shadows of garden walls, see quality.js
    this.n = w.ni * w.nj * 16; this.grp = new THREE.Group(); this.wait = 0; this.make = { walls: [facadeMaterial(), true, false], roofs: [roofMaterial(), true, false], garden: [fenceMaterial(), fence > 0, fence === 1] }; this.all = {}; Object.keys(this.make).forEach((k, i) => { this.all[k] = [this.batch(k, w.count.town[i])]; });
  }
  batch(k, room) { const [mat, cast, close] = this.make[k], b = new Batch(k, mat, this.n, room, cast, close); this.grp.add(b); return b; }
  add(d, cx, cz) {                                           // returns the parts: name, shape, middle (X, Z), show(yes or no)
    const M = new THREE.Matrix4().makeScale(1 / 80, 1 / 80, 1 / 80).setPosition(cx, 0, cz), L = []; this.wait = 0; for (const k in this.make) {
      const a = d[k], n = a.pos.length / 4; if (!n) continue; let b = this.all[k].at(-1); if (b.left < n) this.all[k].push(b = this.batch(k, n)); b.left -= n;
      for (let q = 0; q < 16; q++) {
        const from = a.cuts[q], to = a.cuts[q + 1]; if (from === to) continue; const g = new THREE.BufferGeometry(), set = (name, A, one) => A && g.setAttribute(name, new THREE.BufferAttribute(A.subarray(from * 4, to * 4), 4, one)); set('position', a.pos); if (b.geometry.attributes.aP) g.setAttribute('aP', g.attributes.position); set('aF', a.f); set('aS', a.s); set('color', a.col, true); g.computeBoundingSphere();
        const i = b.addInstance(b.addGeometry(g)); b.setMatrixAt(i, M); b.geometry.setAttribute('aP', b.geometry.attributes.position);      // aP: the same numbers once more, but all four of them; see NORMAL in materials.js
        L.push({ name: k, geometry: keep ? g : null, x: cx, z: cz, X: cx + (q % 4 - 1.5) * 128, Z: cz + ((q >> 2) - 1.5) * 128, show: v => { if (b.getVisibleAt(i) !== v) b.setVisibleAt(i, v); } });
      }
    } return L;
  }
  free() { if (keep || ++this.wait !== 4) return; for (const b of this.grp.children) for (const a of new Set(Object.values(b.geometry.attributes))) { a.bytes = a.array.byteLength; a.array = null; } }      // everything is on the graphics chip: called every frame once all pieces are there
}

export function tint(g, c) { const k = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) k.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
export function chunks(gs, mat, size = 256) {
  const t = new Map(); for (const g of gs) { const p = g.attributes.position, k = Math.floor(p.getX(0) / size) + '|' + Math.floor(p.getZ(0) / size); (t.get(k) || t.set(k, []).get(k)).push(g); }
  return [...t.values()].map(a => { const m = new THREE.Mesh(tight(mergeGeometries(a)), mat); m.castShadow = m.receiveShadow = true; return m; });
}

// ---------------------------------------------------------------- flat things that hug the ground
function ribbon(out, pts, off, w, y, ter, u0 = 0, um = 1) {      // pts in metres [[x,z],...]
  let s = u0; for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az); if (L < .01) continue; const nx = -(bz - az) / L, nz = (bx - ax) / L, st = Math.ceil(L / 4);
    for (let k = 0; k < st; k++) {
      const P = [k / st, (k + 1) / st].map(t => { const x = ax + (bx - ax) * t + nx * off, z = az + (bz - az) * t + nz * off; return [x, z, s + L * t, pts[i][2] === undefined ? undefined : pts[i][2] + (pts[i + 1][2] - pts[i][2]) * t]; });
      const V = [[P[0], -1], [P[0], 1], [P[1], 1], [P[1], -1]].map(([p, e]) => { const x = p[0] + nx * w / 2 * e, z = p[1] + nz * w / 2 * e; return [x, (p[3] ?? ter.at(x, z)) + y, z, e * .5 + .5, p[2] * um]; });
      for (const q of [0, 2, 1, 0, 3, 2]) { out.p.push(V[q][0], V[q][1], V[q][2]); out.u.push(V[q][3], V[q][4]); }
    } s += L;
  } return s;
}
function flat(o, mat) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(o.u, 2)); const n = new Float32Array(o.p.length); for (let i = 1; i < n.length; i += 3) n[i] = 1; g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); const m = new THREE.Mesh(tight(g), mat); m.receiveShadow = true; return m; }
export const triples = a => { const r = []; for (let i = 0; i < a.length; i += 3) r.push([a[i] / 100, a[i + 1] / 100, a[i + 2] / 100]); return r; };
export const pairs = (a, k = 10) => { const r = []; for (let i = 0; i < a.length; i += 2) r.push([a[i] / k, a[i + 1] / k]); return r; };
export function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

export const paint = c => new THREE.MeshStandardMaterial({ color: c, roughness: .75, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
export function markings(w, ter) {
  const white = { p: [], u: [] };
  for (const [c, , wd, pts] of w.roads) if ((c === 'secondary' || c === 'tertiary') && wd > 5.4) {
    const P = pairs(pts); let run = 0;                             // 3 m dashes, 3 m gaps
    for (let i = 0; i + 1 < P.length; i++) { const [a, b] = [P[i], P[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let t = -(run % 6); t < L; t += 6) { const s = Math.max(t, 0), e = Math.min(t + 3, L), m = (s + e) / 2 / L; if (e > s && w.inside(a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m, 2)) ribbon(white, [s, e].map(q => [a[0] + (b[0] - a[0]) * q / L, a[1] + (b[1] - a[1]) * q / L]), 0, .13, .025, ter); } run += L; }
  }
  return flat(white, paint(0xd8d8d2));
}
export class Crossings {                                    // yellow bars, as everywhere in Switzerland; one mesh for the whole map
  constructor(ter) { this.ter = ter; this.o = { p: [], u: [] }; this.mesh = flat(this.o, paint(0xe0a91a)); this.mesh.frustumCulled = false; }
  add(list) {
    for (const [x, z, a, W] of list) {
      const X = x / 100, Z = z / 100, A = a / 1000, n = Math.floor(W / 100), c = Math.cos(A), s = Math.sin(A);
      for (let i = 0; i < n; i++) { const o = (i + .5) * 1 - n / 2, px = X - s * o, pz = Z + c * o; ribbon(this.o, [[px - c * 1.9, pz - s * 1.9], [px + c * 1.9, pz + s * 1.9]], 0, .5, .03, this.ter); }
    } const old = this.mesh.geometry; this.mesh.geometry = flat(this.o, null).geometry; old.dispose();
  }
}

function slab({ open, y, h }, ter) {                         // a platform with openings for stairs: its sides reach into the ground, but not into passages
  const v = [], quad = (a, b, lo) => v.push(a[0], y + h, a[1], a[0], lo, a[1], b[0], y + h, b[1], b[0], y + h, b[1], a[0], lo, a[1], b[0], lo, b[1]);
  for (const rings of open) {
    const R = rings.map(r => { const q = []; for (let i = 0; i < r.length; i += 2) q.push(new THREE.Vector2(r[i], r[i + 1])); return q; }); if (THREE.ShapeUtils.area(R[0]) > 0) R[0].reverse(); for (const q of R.slice(1)) if (THREE.ShapeUtils.area(q) < 0) q.reverse();
    const T = THREE.ShapeUtils.triangulateShape(R[0], R.slice(1)), all = R.flat(); for (const t of T) { const [a, b, c] = t.map(i => all[i]), up = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) < 0; for (const p of up ? [a, b, c] : [a, c, b]) v.push(p.x, y + h, p.y); }
    for (const q of R) q.forEach((a, i) => { const b = q[(i + 1) % q.length], n = Math.max(1, Math.ceil(a.distanceTo(b) / 1.5)), at = k => [a.x + (b.x - a.x) * k / n, a.y + (b.y - a.y) * k / n]; for (let k = 0; k < n; k++) { const s = at(k), e = at(k + 1), low = [0, .25, .5, .75, 1].some(t => { const x = s[0] + (e[0] - s[0]) * t, z = s[1] + (e[1] - s[1]) * t; return ter.walk(x, z, -99) < y - 1.3; }); quad(s, e, low ? y - .08 : y - 1.5); } });
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(v.length / 3 * 2), 2)); return g;
}
export function railway(w, ter) {
  const grp = new THREE.Group(), solid = grp.userData.solid = [], sl = { p: [], u: [] }, ST = [], rnd = i => { const v = Math.sin(i * 12.9898) * 43758.5453; return v - Math.floor(v); };
  const deck = [], G = [], rail = (P, off) => { for (let i = 0; i + 1 < P.length; i++) { const [a, b] = [P[i], P[i + 1]]; if (!w.inside(a[0], a[1]) || !w.inside(b[0], b[1])) continue; const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(L / 8), nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L; for (let k = 0; k < n; k++) { const f = t => { const x = a[0] + (b[0] - a[0]) * t + nx * off, z = a[1] + (b[1] - a[1]) * t + nz * off; return new THREE.Vector3(x, a[2] + (b[2] - a[2]) * t + .16, z); }, p = f(k / n), q = f((k + 1) / n), g = new THREE.BoxGeometry(.07, .15, p.distanceTo(q) + .02); g.setIndex([...g.index.array.slice(0, 18)]); for (const v of Object.values(g.attributes)) { v.array = v.array.slice(0, 12 * v.itemSize); v.count = 12; } g.applyMatrix4(new THREE.Matrix4().lookAt(q, p, new THREE.Vector3(0, 1, 0)).setPosition(p.add(q).multiplyScalar(.5))); G.push(g); } } };
  w.rails.forEach((r, ri) => {
    const P = triples(r); { let part = []; for (const p of [...P, [1e9, 1e9]]) if (w.inside(p[0], p[1])) part.push(p); else { if (part.length > 1) ribbon(sl, part, 0, 2.6, .06, ter, 0, 1 / 2.4); part = []; } } for (let i = 0; i + 1 < P.length; i++) { const [a, b] = [P[i], P[i + 1]], x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2, y = (a[2] + b[2]) / 2, gap = y - ter.h(x, z); if (gap > .5 && w.inside(x, z, 6)) deck.push(new THREE.BoxGeometry(Math.hypot(b[0] - a[0], b[1] - a[1]) + .1, .7, 3.9).rotateY(-Math.atan2(b[1] - a[1], b[0] - a[0])).translate(x, y - .32, z)); } rail(P, -.7175); rail(P, .7175);
    let s = 0; const tot = P.reduce((a, p, i) => i ? a + Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]) : 0, 0); if (tot < 400) return;
    for (let i = 0, next = 20 + ri * 7; i + 1 < P.length; i++) { const [a, b] = [P[i], P[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]); while (next < s + L) { const t = (next - s) / L, nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; ST.push([x, z, nx, nz, a[2] + (b[2] - a[2]) * t]); next += 52; } s += L; }
  });
  const tex = canvasTex(256, 512, (c, W, H) => { c.clearRect(0, 0, W, H); for (let i = 0; i < 4; i++) { c.fillStyle = `rgb(${128 + i * 5},${122 + i * 4},${112 + i * 4})`; c.fillRect(4, i * 128 + 30, W - 8, 56); c.fillStyle = 'rgba(40,30,24,.5)'; for (const x of [66, 178]) c.fillRect(x, i * 128 + 30, 18, 56); c.fillStyle = 'rgba(0,0,0,.3)'; c.fillRect(4, i * 128 + 82, W - 8, 6); } }); tex.wrapT = THREE.RepeatWrapping;
  grp.add(flat(sl, new THREE.MeshStandardMaterial({ map: tex, alphaTest: .5, roughness: .95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 })));
  const iron = chunks(G, new THREE.MeshStandardMaterial({ color: 0x8a7f78, metalness: .75, roughness: .38 }), 512); for (const m of iron) m.castShadow = false; grp.add(...iron);      // too low for a visible shadow
  solid.push(...deck); if (deck.length) grp.add(...chunks(deck, new THREE.MeshStandardMaterial({ color: 0x8e8a83, roughness: .9 }), 512));
  // catenary masts and contact wire
  const mast = [], wire = [];
  for (const [x, z, nx, nz, y] of ST) { if (!w.inside(x, z, 8)) continue; const X = x + nx * 2.7, Z = z + nz * 2.7, ry = -Math.atan2(nz, nx); mast.push(new THREE.BoxGeometry(.2, 7.8, .2).translate(X, y + 3.7, Z), new THREE.BoxGeometry(2.9, .07, .07).rotateY(ry).translate(x + nx * 1.3, y + 6.3, z + nz * 1.3), new THREE.BoxGeometry(2.6, .05, .05).rotateZ(.32).rotateY(ry).translate(x + nx * 1.45, y + 6.75, z + nz * 1.45)); }
  w.rails.forEach(r => { const P = triples(r); let L = 0; for (let i = 1; i < P.length; i++) L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (L < 60) return; for (let i = 0; i + 1 < P.length; i++) if (w.inside(P[i][0], P[i][1]) && w.inside(P[i + 1][0], P[i + 1][1])) for (const h of [5.6, 6.7]) wire.push(P[i][0], P[i][2] + h, P[i][1], P[i + 1][0], P[i + 1][2] + h, P[i + 1][1]); });
  solid.push(...mast); if (mast.length) grp.add(...chunks(mast, new THREE.MeshStandardMaterial({ color: 0x6d7a72, roughness: .7 }), 512));
  const thin = new THREE.LineBasicMaterial({ color: 0x25211d, transparent: true, depthWrite: false }); thin.onBeforeCompile = s => { s.vertexShader = 'varying float vD;\n' + s.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\nvD=-mvPosition.z;'); s.fragmentShader = 'varying float vD;\n' + s.fragmentShader.replace('vec4( diffuse, opacity )', 'vec4( diffuse, min(1.,22./vD) )'); };      // lines are always one pixel wide, real wires get thinner with distance
  grp.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(wire, 3)), thin));
  // platforms with canopies
  const con = [], can = [], glass = [], boards = []; ter.plats.forEach(pl => {
    const P = pairs(pl.p).slice(0, -1); { const q = P.map(p => ter.h(...p)).sort((a, b) => a - b); pl.y = q[q.length >> 1]; } if (THREE.ShapeUtils.area(P.map(p => new THREE.Vector2(...p))) < 0) P.reverse();
    if (pl.open) con.push(tint(slab(pl, ter), 0x9d9a93)); else { const sh = new THREE.Shape(P.map(p => new THREE.Vector2(p[0], -p[1]))), g = new THREE.ExtrudeGeometry(sh, { depth: pl.h + 1.5, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, pl.y - 1.5, 0); con.push(tint(g, 0x9d9a93)); }
    const cen = P.reduce((a, p) => [a[0] + p[0] / P.length, a[1] + p[1] / P.length], [0, 0]); let far = P[0], fd = 0; for (const p of P) for (const q of P) { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d > fd) { fd = d; far = [p, q]; } }
    if (fd < 60) return; const own = !pl.roof, [a, b] = far, L = Math.min(fd * .72, 150), dx = (b[0] - a[0]) / fd, dz = (b[1] - a[1]) / fd, ry = -Math.atan2(dz, dx), y = pl.y + pl.h;
    // find the mid-line of the platform at each station point, so the roof follows it
    const mid = s => { const x = cen[0] + dx * s, z = cen[1] + dz * s, hits = []; for (let k = -12; k < 12; k += .25) if (inPoly(pl.p, (x - dz * k) * 10, (z + dx * k) * 10)) hits.push(k); return hits.length ? { x: x - dz * (hits[0] + hits.at(-1)) / 2, z: z + dx * (hits[0] + hits.at(-1)) / 2, w: hits.at(-1) - hits[0] } : null; };
    for (let s = -L / 2; s < L / 2; s += 8) { const m = mid(s); if (!m || m.w < 2) continue; const W = Math.min(m.w + .4, 7.5);
      if (own) can.push(tint(new THREE.BoxGeometry(8.05, .22, W).rotateY(ry).translate(m.x, y + 3.75, m.z), 0x4b5357), tint(new THREE.BoxGeometry(8.05, .04, W - .7).rotateY(ry).translate(m.x, y + 3.61, m.z), 0xb99b6d), tint(new THREE.BoxGeometry(.24, 3.7, .24).rotateY(ry).translate(m.x, y + 1.85, m.z), 0x4b5357));
      if (Math.round((s + L / 2) / 8) % 3 === 1) boards.push([m.x, y + 2.95, m.z, ry]); }
    for (const s of [-20, 12]) { const m = mid(s + 4); if (m && m.w > 3) { glass.push(new THREE.BoxGeometry(5, 2.3, .05).rotateY(ry).translate(m.x, y + 1.25, m.z)); can.push(tint(new THREE.BoxGeometry(4.6, .08, .5).rotateY(ry).translate(m.x, y + .48, m.z), 0x8a5a34)); } }
  });
  solid.push(...con, ...can, ...glass); grp.add(...chunks(con.concat(can).map(g => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; }), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85 }), 512));
  if (glass.length) grp.add(new THREE.Mesh(mergeGeometries(glass), new THREE.MeshStandardMaterial({ color: 0xa9c4c4, transparent: true, opacity: .28, roughness: .05, depthWrite: false })));
  const bt = canvasTex(512, 128, (c, W, H) => { c.fillStyle = '#1f3f94'; c.fillRect(0, 0, W, H); c.fillStyle = '#fff'; c.font = '600 86px "Helvetica Neue",Arial,sans-serif'; c.textBaseline = 'middle'; c.textAlign = 'center'; c.fillText('Uster', W / 2, H / 2 + 6); });
  const bg = boards.flatMap(([x, y, z, r]) => [0, Math.PI].map(k => new THREE.PlaneGeometry(2.4, .6).translate(0, 0, .04).rotateY(k + r).translate(x, y, z))); if (bg.length) grp.add(new THREE.Mesh(mergeGeometries(bg), new THREE.MeshStandardMaterial({ map: bt, emissiveMap: bt, emissive: 0xffffff, emissiveIntensity: .25, roughness: .5 })));
  return grp;
}
