// What blocks the way: walls as line segments in 8 m cells, tree trunks, and building outlines.
import { MathUtils } from 'three';

const { clamp } = MathUtils, key = (x, z) => x * 8192 + z;
const put = (map, k, v) => { const a = map.get(k); if (a) a.push(v); else map.set(k, [v]); };
const cells = (s, size, R, fn) => {                        // every cell the box around segment s touches
  const x1 = Math.floor((Math.max(s[0], s[2]) + R) / size), z1 = Math.floor((Math.max(s[1], s[3]) + R) / size);
  for (let x = Math.floor((Math.min(s[0], s[2]) - R) / size); x <= x1; x++)
    for (let z = Math.floor((Math.min(s[1], s[3]) - R) / size); z <= z1; z++) fn(key(x, z));
};

export class Obstacles {
  constructor(ter, limits) { this.ter = ter; this.limits = limits; this.walls = new Map(); this.trunks = new Map(); this.outlines = new Map(); this.segs = []; }

  wall(s) { cells(s, 8, 1.2, k => put(this.walls, k, s)); }                    // s: x, z, x, z, height of the top
  add(d) {                                                                    // everything solid in one map piece
    for (const a of [d.segs, d.low]) for (let i = 0; i < a.length; i += 5) { const s = a.subarray(i, i + 5); this.wall(s); if (a === d.segs) this.segs.push(s); }
    for (let i = 0; i < d.trees.length; i += 4) if (d.trees[i + 3] !== 2) {
      const x = d.trees[i] / 100, z = d.trees[i + 1] / 100; put(this.trunks, key(Math.floor(x / 8), Math.floor(z / 8)), [x, z, .28 * d.trees[i + 2] / 100]);
    }
    for (const b of d.b) if (b.s !== 7 && b.p.length) {
      const box = [1e9, 1e9, -1e9, -1e9]; b.p[0].forEach((v, i) => { const k = i % 2; box[k] = Math.min(box[k], v / 100); box[k + 2] = Math.max(box[k + 2], v / 100); });
      cells(box, 32, 0, k => put(this.outlines, k, b.p));
    }
  }

  push(p, rad, y = -1e4) {                                                     // moves p out of everything higher than y; true if something was in the way
    const { x0, x1, z0, z1 } = this.limits; let hit = false;
    const out = (ox, oz, need) => { const d = Math.hypot(ox, oz); if (d < need && d > 1e-5) { p.x += ox / d * (need - d); p.z += oz / d * (need - d); hit = true; } };
    for (let round = 0; round < 3; round++) {
      const k = key(Math.floor(p.x / 8), Math.floor(p.z / 8));
      for (const s of this.walls.get(k) || []) {
        if (s[4] < y) continue; const dx = s[2] - s[0], dz = s[3] - s[1], t = clamp(((p.x - s[0]) * dx + (p.z - s[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
        out(p.x - s[0] - dx * t, p.z - s[1] - dz * t, rad);
      }
      for (const [x, z, r] of this.trunks.get(k) || []) out(p.x - x, p.z - z, r + rad);
    }
    p.x = clamp(p.x, x0, x1); p.z = clamp(p.z, z0, z1); return hit;
  }

  inside(x, z) {                                                               // in a building? courtyards count as outside
    const X = x * 100, Z = z * 100;
    for (const rings of this.outlines.get(key(Math.floor(x / 32), Math.floor(z / 32))) || []) {
      let c = false;
      for (const p of rings) for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2)
        if (p[i + 1] > Z !== p[j + 1] > Z && X < (p[j] - p[i]) * (Z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c;
      if (c) return true;
    }
    return false;
  }

  free(x, z) {                                                                 // nearest place where a person can stand
    for (let R = 0; R < 60; R += 1.5) for (let a = 0; a < 6.28; a += .5) {
      const X = x + Math.cos(a) * R, Z = z + Math.sin(a) * R;
      if ([[0, 0], [.6, 0], [-.6, 0], [0, .6], [0, -.6]].some(([u, v]) => this.inside(X + u, Z + v))) continue;
      if (!this.push({ x: X, z: Z }, .5, this.ter.walk(X, Z) + .45)) return [X, Z];
    }
    return [x, z];
  }
}
