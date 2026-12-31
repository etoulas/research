// Everything solid. The Rapier engine moves it in 60 fixed steps per second, pictures in between are blended. Metres, kilograms, seconds.
import * as THREE from 'three';

export const STEP = 1 / 60;
const BIT = { ground: 1, fixed: 2, parked: 4, active: 8, traffic: 16, you: 32, train: 64, loose: 128, edge: 256 }, bits = a => a.reduce((s, k) => s | BIT[k], 0), group = (is, touches) => (is << 16 | touches) >>> 0;
const but = (...k) => 0xffff & ~bits(k);
// What a shape is, and what it touches. Traffic on its route only meets cars that were moved, and bins; it knows the height of the ground.
export const IS = {
  ground: group(1, but('traffic')), fixed: group(2, but('traffic')), parked: group(4, but('traffic')), active: group(8, but()), traffic: group(16, bits(['active', 'you', 'loose'])),
  you: group(32, 0), train: group(64, but()), loose: group(128, but()), edge: group(256, but('traffic', 'train'))
};
export const seek = (...k) => group(BIT.you, bits(k));       // for rays and tests: what they should find
export const SOLID = seek('ground', 'fixed', 'parked', 'active', 'traffic', 'train', 'loose', 'edge'), BUILT = seek('fixed');

export class Mover {                                         // where something was after the last two steps
  constructor() { this.p0 = new THREE.Vector3(); this.p1 = new THREE.Vector3(); this.q0 = new THREE.Quaternion(); this.q1 = new THREE.Quaternion(); }
  set(p, q) { this.p0.copy(p); this.p1.copy(p); if (q) { this.q0.copy(q); this.q1.copy(q); } }
  next(p, q) { this.p0.copy(this.p1); this.p1.copy(p); if (q) { this.q0.copy(this.q1); this.q1.copy(q); } }
  show(o, a) { o.position.lerpVectors(this.p0, this.p1, a); o.quaternion.slerpQuaternions(this.q0, this.q1, a); }
}

const CELL = 32, OPEN = 46, CLOSE = 80, key = (i, j) => i * 4096 + j, NONE = { x: 0, y: 0, z: 0, w: 1 };
export class Physics {
  static async load() { const R = await import('rapier'); await R.init(); return R; }
  constructor(R, w, ter, limits) {
    this.R = R; this.ter = ter; const W = this.world = new R.World({ x: 0, y: -9.81, z: 0 }), C = R.ColliderDesc; W.timestep = STEP; this.left = 0; this.a = 1; this.ms = 0; this.cells = new Map(); this.at = null; this.r = new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    const { d, nx, nz } = ter, { blocks, d: D } = ter.levels, K = 4, NB = w.ni * K, grid = (I, J, S) => {      // one grid of heights per map piece, the same triangles as Terrain.h. Pieces with openings are split into K x K blocks, because a grid cannot have holes
      const N = S / ter.c, a = new Float32Array((N + 1) ** 2); for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) a[i * (N + 1) + j] = d[Math.min(J * N + j, nz - 1) * nx + Math.min(I * N + i, nx - 1)]; this.fix(C.heightfield(N, N, a, { x: S, y: 1, z: S }, R.HeightFieldFlags.FIX_INTERNAL_EDGES).setTranslation(w.x0 + (I + .5) * S, 0, w.z0 + (J + .5) * S), 'ground');
    }, trimesh = (v, i, is) => this.fix(C.trimesh(v, i, is === 'ground' ? R.TriMeshFlags.FIX_INTERNAL_EDGES : 0), is);
    for (let cj = 0; cj < w.nj; cj++) for (let ci = 0; ci < w.ni; ci++) {
      const own = Array.from({ length: K * K }, (_, k) => [ci * K + k % K, cj * K + (k / K | 0)]); if (!own.some(([i, j]) => blocks.get(j * NB + i)?.holes.size)) { grid(ci, cj, w.chunk); continue; }
      for (const [i, j] of own) { const b = blocks.get(j * NB + i); if (!b?.holes.size) { grid(i, j, w.chunk / K); continue; }
        const N = w.chunk / K / ter.c, x0 = w.x0 + i * w.chunk / K, z0 = w.z0 + j * w.chunk / K, v = [], ix = []; for (let r = 0; r <= N; r++) for (let q = 0; q <= N; q++) v.push(x0 + q * ter.c, d[Math.min(j * N + r, nz - 1) * nx + Math.min(i * N + q, nx - 1)], z0 + r * ter.c);
        for (let r = 0; r < N; r++) for (let q = 0; q < N; q++) if (!b.holes.has((q >> 1) + (r >> 1) * 32)) { const a = r * (N + 1) + q; ix.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2); } const o = v.length / 3; for (let k = b.v * 3; k < (b.v + b.nv) * 3; k++) v.push(D.gv[k]); for (let k = b.i; k < b.i + b.ni; k++) ix.push(o + D.gi[k]); trimesh(Float32Array.from(v), Uint32Array.from(ix), 'ground');
      }
    }
    trimesh(D.sfv, Uint32Array.from(D.sfi), 'ground'); trimesh(D.swv, Uint32Array.from(D.swi), 'fixed'); trimesh(D.sdv, Uint32Array.from(D.sdi), 'ground');      // floors and walls of underpasses, bridges
    const { x0, x1, z0, z1 } = limits, X = (x0 + x1) / 2, Z = (z0 + z1) / 2, L = Math.max(x1 - x0, z1 - z0); for (const [x, z, a, b] of [[x0 - 5, Z, 5, L], [x1 + 5, Z, 5, L], [X, z0 - 5, L, 5], [X, z1 + 5, L, 5]]) this.fix(C.cuboid(a, 900, b).setTranslation(x, 0, z), 'edge');      // end of the map
  }
  fix(desc, is = 'fixed') { return this.world.createCollider(desc.setCollisionGroups(IS[is]).setFriction(.8)); }
  add(c, d) {                                                // one map piece: houses and garden walls as one shape, everything small in a list by place
    if (d.solid.i.length) this.fix(this.R.ColliderDesc.trimesh(d.solid.v, d.solid.i).setTranslation(c.cx, 0, c.cz)); const { hard: h, trees: t } = d;
    for (let i = 0; i < h.length; i += 7) this.small(0, h[i], h[i + 1], h[i + 2], h[i + 3], h[i + 4], h[i + 5], h[i + 6]);
    for (let i = 0; i < t.length; i += 4) { const x = t[i] / 100, z = t[i + 1] / 100, s = t[i + 2] / 100, [r, l] = [[.22, 6], [.22, 12], [.1, 2.6]][t[i + 3]]; this.small(1, x, this.ter.h(x, z) + l * s / 2 - .2, z, 0, r * s, l * s / 2, 0); }
  }
  meshes(list) {                                             // shapes that are drawn anyway, for example platforms
    const v = [], i = []; for (const g of list) { const p = g.attributes.position, o = v.length / 3; for (let k = 0; k < p.count * 3; k++) v.push(p.array[k]); for (let k = 0, n = g.index?.count ?? p.count; k < n; k++) i.push(o + (g.index ? g.index.array[k] : k)); } this.fix(this.R.ColliderDesc.trimesh(Float32Array.from(v), Uint32Array.from(i)));
  }
  small(...v) {                                              // kind (0 box, 1 cylinder), centre x y z, turn, half sizes; solid only while you are near
    const k = key(Math.floor(v[1] / CELL), Math.floor(v[3] / CELL)); let c = this.cells.get(k); if (!c) this.cells.set(k, c = { x: Math.floor(v[1] / CELL) * CELL, z: Math.floor(v[3] / CELL) * CELL, v: [], on: null }); c.v.push(...v); if (c.on) c.on.push(this.make(c.v, c.v.length - 8));
  }
  lose(x, z) {                                               // something small has broken off
    const c = this.cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); if (!c) return; for (let k = c.v.length - 8; k >= 0; k -= 8) if (Math.abs(c.v[k + 1] - x) < .02 && Math.abs(c.v[k + 3] - z) < .02) { c.v.splice(k, 8); if (c.on) this.world.removeCollider(c.on.splice(k / 8, 1)[0], true); }
  }
  make(v, i) {
    const { ColliderDesc: C } = this.R, d = v[i] ? C.cylinder(v[i + 6], v[i + 5]) : C.cuboid(v[i + 5], v[i + 6], v[i + 7]), t = v[i + 4] / 2; return this.fix(d.setTranslation(v[i + 1], v[i + 2], v[i + 3]).setRotation({ x: 0, y: Math.sin(t), z: 0, w: Math.cos(t) }));
  }
  near(x, z, force) {                                        // opens and closes the lists around a place
    if (!force && this.at && Math.hypot(x - this.at.x, z - this.at.z) < 6) return false; this.at = { x, z }; const away = c => Math.hypot(Math.max(c.x - x, 0, x - c.x - CELL), Math.max(c.z - z, 0, z - c.z - CELL));
    for (const c of this.cells.values()) if (c.on) { if (away(c) > CLOSE) { for (const s of c.on) this.world.removeCollider(s, false); c.on = null; } }
    const n = Math.ceil(OPEN / CELL), I = Math.floor(x / CELL), J = Math.floor(z / CELL); for (let i = I - n; i <= I + n; i++) for (let j = J - n; j <= J + n; j++) { const c = this.cells.get(key(i, j)); if (c && !c.on && away(c) < OPEN) { c.on = []; for (let k = 0; k < c.v.length; k += 8) c.on.push(this.make(c.v, k)); } } return true;
  }
  tall(x, z, r, y) {                                         // does anything small within r metres reach above y? Also where nobody is near and nothing small is solid
    const n = 1 + Math.ceil(r / CELL), I = Math.floor(x / CELL), J = Math.floor(z / CELL); for (let i = I - n; i <= I + n; i++) for (let j = J - n; j <= J + n; j++) {
      const v = this.cells.get(key(i, j))?.v || []; for (let k = 0; k < v.length; k += 8) { if (v[k + 2] + v[k + 6] < y) continue; const X = x - v[k + 1], Z = z - v[k + 3], C = Math.cos(v[k + 4]), S = Math.sin(v[k + 4]); if (v[k] ? Math.hypot(X, Z) - v[k + 5] < r : Math.hypot(Math.max(0, Math.abs(X * C - Z * S) - v[k + 5]), Math.max(0, Math.abs(X * S + Z * C) - v[k + 7])) < r) return true; }
    } return false;
  }
  sync() { const { world: W } = this; W.timestep = .001; W.step(); W.timestep = STEP; }      // new shapes are found by rays only after a step; one of length 0 makes Rapier 0.21 fail when bodies are removed next

  // each: called before every step. Afterwards `a` says how far the picture is between the last two steps
  advance(dt, before, after) {
    const t = performance.now(); this.left = Math.min(this.left + dt, 6 * STEP); this.n = 0; while (this.left > STEP - 1e-6) { before(STEP); this.world.step(); after(STEP); this.left -= STEP; this.n++; }
    this.a = THREE.MathUtils.clamp(this.left / STEP, 0, 1); this.ms = performance.now() - t;
  }

  ray(x, y, z, dx, dy, dz, max, what = SOLID, not, solid = true) {      // { t, n, c }: distance, normal, shape, or null
    const { r } = this; r.origin.x = x; r.origin.y = y; r.origin.z = z; r.dir.x = dx; r.dir.y = dy; r.dir.z = dz; const h = this.world.castRayAndGetNormal(r, max, solid, undefined, what, undefined, not); return h && { t: h.timeOfImpact, n: h.normal, c: h.collider, back: h.featureId === 1 };      // back: a wall seen from inside the house
  }
  free(shape, a, b, what = SOLID, not) {                     // how much of the way from a to b a shape can go, 0 to 1
    const h = this.world.castShape(a, NONE, { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }, shape, 0, 1, true, undefined, what, undefined, not); return h ? h.time_of_impact : 1;
  }
  fits(shape, at, what = SOLID, not) { return !this.world.intersectionWithShape(at, NONE, shape, undefined, what, undefined, not); }
}
