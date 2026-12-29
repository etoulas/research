// Bridges and underpasses: more than one height at a place. tools/build_levels.py writes data/levels.bin.
const CELL = 4, REACH = 1.2, SEAM = .012, KIND = { top: 0, deck: 1, open: 2, hall: 3 };      // REACH: how far above its own height something can still get, for example up a step; SEAM: metres by which neighbours overlap, so that no hairline stays open

export class Levels {
  constructor(d, w) {
    this.d = d; this.w = w; this.n = Math.round((w.x1 - w.x0) / CELL); this.at = new Map(); this.gone = new Set(); this.y = new Float32Array(16); this.k = new Uint8Array(16); this.t = []; this.e = []; this.kind = [];
    this.near = new Uint8Array((this.n / 2) ** 2);           // 8 m fields that have anything at all; everywhere else the answer is quick
    this.blocks = new Map(d.blocks.map(([b, holes, v, nv, i, ni, dv, dnv, di, dni, lids]) => [b, { holes: new Set(holes), v, nv, i, ni, dv, dnv, di, dni, lids }]));
    const N = w.x1 - w.x0 >> 7; for (const [b, q] of this.blocks) {
      for (const h of q.holes) this.gone.add(this.key(w.x0 + b % N * 128 + h % 32 * CELL + 1, w.z0 + (b / N | 0) * 128 + (h / 32 | 0) * CELL + 1));
      this.add(d.gv, q.v, d.gi, q.i, q.ni, () => KIND.top); this.add(d.gv, q.dv, d.gi, q.di, q.dni, () => KIND.deck);
    }
    this.add(d.sfv, 0, d.sfi, 0, d.sfi.length, k => d.sfk[k] ? KIND.hall : KIND.open);
    this.slabs = new Map(Object.entries(d.slabs).map(([k, s]) => [+k, s.map(rings => rings.map(r => r.map(v => v / 100)))]));      // platforms with openings: outlines and holes
  }
  key(x, z) { return ((z - this.w.z0) / CELL | 0) * this.n + ((x - this.w.x0) / CELL | 0); }
  add(v, v0, ix, i0, n, kind) {
    for (let k = 0; k < n; k += 3) {
      const t = this.t.length / 9, q = [0, 1, 2].map(m => (v0 + ix[i0 + k + m]) * 3), X = q.map(o => v[o]), Z = q.map(o => v[o + 2]); for (const o of q) this.t.push(v[o], v[o + 1], v[o + 2]); this.kind.push(kind(k / 3)); const D = Math.abs((X[1] - X[0]) * (Z[2] - Z[0]) - (Z[1] - Z[0]) * (X[2] - X[0])) / SEAM || 1e9; this.e.push(-Math.hypot(X[2] - X[0], Z[2] - Z[0]) / D, -Math.hypot(X[1] - X[0], Z[1] - Z[0]) / D, 1 + Math.hypot(X[2] - X[1], Z[2] - Z[1]) / D);
      for (let x = Math.floor((Math.min(...X) - this.w.x0 - .01) / CELL); x <= (Math.max(...X) - this.w.x0 + .01) / CELL; x++) for (let z = Math.floor((Math.min(...Z) - this.w.z0 - .01) / CELL); z <= (Math.max(...Z) - this.w.z0 + .01) / CELL; z++) { const c = z * this.n + x; (this.at.get(c) || this.at.set(c, []).get(c)).push(t); this.near[(z >> 1) * (this.n / 2) + (x >> 1)] = 1; }
    }
  }
  any(x, z) { const { w, n } = this, i = (x - w.x0) / 8 | 0, j = (z - w.z0) / 8 | 0; return x > w.x0 && z > w.z0 && i < n / 2 && j < n / 2 && this.near[j * n / 2 + i] === 1; }
  list(x, z) {                                               // all heights here except the terrain; true if the terrain is there too
    const c = this.key(x, z), a = this.at.get(c), { t, y, k, e } = this; this.c = 0; if (a) for (const i of a) {
      const o = i * 9, ax = t[o], az = t[o + 2], bx = t[o + 3] - ax, bz = t[o + 5] - az, cx = t[o + 6] - ax, cz = t[o + 8] - az, D = bx * cz - bz * cx, px = x - ax, pz = z - az, u = (px * cz - pz * cx) / D, v = (bx * pz - bz * px) / D;
      if (u > e[i * 3] && v > e[i * 3 + 1] && u + v < e[i * 3 + 2] && this.c < 16) { y[this.c] = t[o + 1] + (t[o + 4] - t[o + 1]) * u + (t[o + 7] - t[o + 1]) * v; k[this.c++] = this.kind[i]; }
    } return !this.gone.has(c) || !this.c;
  }
  pick(y, ground, more) {                                    // the highest place that something at height y can stand on; if it is below everything, the lowest
    let hi = -1e9, lo = 1e9; const see = v => { if (v <= y + REACH && v > hi) hi = v; if (v < lo) lo = v; }; for (let i = 0; i < this.c; i++) see(this.y[i]); if (ground !== null) see(ground); if (more !== undefined) see(more); return hi > -1e9 ? hi : lo;
  }
  pit(x, z, h, d) {                                          // is it open to the sky here, down to a passage or to ground more than d below the terrain grid (h)?
    if (!this.any(x, z)) return false; if (this.list(x, z)) return false; let top = -1; for (let i = 0; i < this.c; i++) if (top < 0 || this.y[i] > this.y[top]) top = i; return top >= 0 && (this.k[top] >= KIND.open || this.y[top] < h - d);
  }
  hall(x, y, z) {                                            // in a covered passage?
    if (!this.any(x, z)) return false; this.list(x, z); for (let i = 0; i < this.c; i++) if (this.k[i] === KIND.hall && y > this.y[i] - 1 && y < this.y[i] + 2.6) return true; return false;
  }
}
