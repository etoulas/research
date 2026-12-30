// Many copies of few shapes. Each shape is one instanced mesh that gets refilled with the copies that are near and in view.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const CELL = 64, key = (i, j) => i * 4096 + j;

export class View {                                          // what the camera can see, looked at from above
  constructor(ter) { this.ter = ter; this.x = this.z = 1e9; this.h = 0; this.a = 0; this.dirty = true; this.n = [0, 0, 0, 0]; this.steps = 0; }
  update(cam) {                                              // true when the pools need a refill; the wedge is wider than the picture, so small turns need none
    const e = cam.matrixWorld.elements, { x, y, z } = cam.position; cam.updateMatrixWorld(); const pitch = Math.asin(THREE.MathUtils.clamp(-e[9], -1, 1)), a = Math.atan2(-e[8], -e[10]);
    const half = Math.atan(Math.tan(cam.fov * Math.PI / 360) * cam.aspect) + .3, full = Math.abs(pitch) > .5 || half > 1.35, turn = Math.abs(Math.atan2(Math.sin(a - this.a), Math.cos(a - this.a)));
    const h = Math.max(0, y - this.ter.h(x, z) - 4), moved = Math.hypot(x - this.x, z - this.z) > 5 + h * .02 || Math.abs(h - this.h) > 4 + h * .04; if (!this.dirty && !moved && full === this.full && (full || turn < .18) && Math.abs(half - this.half) < .06) return false;
    if (this.dirty) this.steps++; if (moved || this.dirty) { this.x = x; this.z = z; this.h = h; } this.a = a; this.full = full; this.half = half; this.dirty = false;
    const fx = Math.sin(a), fz = Math.cos(a), c = Math.cos(half), s = Math.sin(half); this.ax = this.x - fx * 9; this.az = this.z - fz * 9;      // apex a little behind the camera
    this.n = [fx * s + fz * c, fz * s - fx * c, fx * s - fz * c, fz * s + fx * c]; return true;
  }
  far(x, z) { return Math.hypot(x - this.x, z - this.z, this.h); }      // distance from the camera, height included
  sees(x, z, r) { if (this.full) return true; const dx = x - this.ax, dz = z - this.az, n = this.n; return n[0] * dx + n[1] * dz > -r && n[2] * dx + n[3] * dz > -r; }
}

export class Pool {
  // levels: [{ to, parts: [{ geo, mat, cast, tint }] }], nearest first; keep: drawn in all directions up to here, so that shadows from behind stay; wide: never moves, may cast into the wide shadow map
  // ends(x, z): share of the range at which this copy ends, measured from the camera itself; v.slack: how far the camera may move until the next refill
  // extra: four more numbers per copy (aX) for shapes that move in themselves; copies that stand still have zeros
  constructor(levels, { keep = 50, size = 2, wide = false, extra = false, ends = null } = {}) {
    this.extra = extra; this.ends = ends;
    this.grp = new THREE.Group(); this.n = 0; this.m = new Float32Array(0); this.c = new Float32Array(0); this.cells = new Map(); this.gone = new Set(); this.keep = keep; this.size = size;
    this.levels = levels.map(({ to, parts }) => ({ to, n: 0, still: 0, cap: 0, mesh: parts.map(p => { const m = new THREE.InstancedMesh(p.geo, p.mat, 0); m.castShadow = !!p.cast; m.receiveShadow = p.receive !== false; m.frustumCulled = false; m.visible = false; m.userData.tint = !!p.tint; if (p.cast && !wide) nearOnly(m); if (p.geo.userData.n) shade(m); this.grp.add(m); return m; }) }));
    for (const l of this.levels) this.room(l, 1);            // with all buffers in place from the start no shader has to be built again later
  }
  get far() { return this.levels.at(-1).to; }
  add(m, c) {                                                // m: 16 numbers per copy, c: 3 per copy or nothing; returns the number of the first one
    const k = m.length / 16, first = this.n, need = first + k; if (!k) return first;
    if (need * 16 > this.m.length) { const cap = Math.max(need, Math.ceil(first * 1.6)), M = new Float32Array(cap * 16), C = new Float32Array(cap * 3); M.set(this.m); C.set(this.c); this.m = M; this.c = C; }
    this.m.set(m, first * 16); if (c) this.c.set(c, first * 3); else this.c.fill(1, first * 3, need * 3); this.n = need;
    for (let i = first; i < need; i++) { const q = key(Math.floor(this.m[i * 16 + 12] / CELL), Math.floor(this.m[i * 16 + 14] / CELL)), a = this.cells.get(q); if (a) a.push(i); else this.cells.set(q, [i]); } return first;
  }
  hide(i) { this.gone.add(i); }
  room(l, n) {                                               // bigger buffers when needed
    if (n <= l.cap) return; l.cap = Math.ceil(n * 1.3) + 16; const old = l.mesh[0].instanceMatrix.array, oc = l.mesh.find(m => m.userData.tint)?.instanceColor?.array;
    const M = new THREE.InstancedBufferAttribute(new Float32Array(l.cap * 16), 16).setUsage(THREE.DynamicDrawUsage), C = new THREE.InstancedBufferAttribute(new Float32Array(l.cap * 3), 3).setUsage(THREE.DynamicDrawUsage); M.array.set(old); if (oc) C.array.set(oc);
    for (const m of l.mesh) { m.dispose(); m.instanceMatrix = M; if (m.userData.tint) m.instanceColor = C; } l.M = M; l.C = C; l.all = true;
    if (this.extra) { const X = new THREE.InstancedBufferAttribute(new Float32Array(l.cap * 4), 4).setUsage(THREE.DynamicDrawUsage); if (l.X) X.array.set(l.X.array); l.X = X; for (const m of l.mesh) m.geometry.setAttribute('aX', X); }
  }
  put(l, m, i, c, j, x) {
    this.room(l, l.n + 1); const M = l.M.array, C = l.C.array, o = l.n * 16, q = l.n * 3; for (let k = 0; k < 16; k++) M[o + k] = m[i + k]; C[q] = c[j]; C[q + 1] = c[j + 1]; C[q + 2] = c[j + 2]; if (l.X) { const X = l.X.array, e = l.n * 4; X[e] = x ? x[0] : 0; X[e + 1] = x ? x[1] : 0; X[e + 2] = x ? x[2] : 0; X[e + 3] = x ? x[3] : 0; } l.n++;
  }
  fill(v) {
    const { keep, size, m, c } = this, r = CELL * .71, slack = v.slack || 0, far = this.ends ? v.h > this.far * 2 ? 0 : this.far + slack : Math.sqrt(Math.max(0, this.far ** 2 - v.h ** 2)); for (const l of this.levels) { l.n = 0; l.all = true; }      // far: seen on the map; nothing is left when the camera is higher than that
    if (far) for (let i = Math.floor((v.x - far) / CELL); i <= Math.floor((v.x + far) / CELL); i++) for (let j = Math.floor((v.z - far) / CELL); j <= Math.floor((v.z + far) / CELL); j++) {
      const a = this.cells.get(key(i, j)); if (!a) continue; const X = (i + .5) * CELL, Z = (j + .5) * CELL, D = Math.hypot(X - v.x, Z - v.z); if (D > far + r || (D > keep + r && !v.sees(X, Z, r))) continue;
      for (const n of a) { const x = m[n * 16 + 12], z = m[n * 16 + 14], d = Math.hypot(x - v.x, z - v.z); if (d >= far || (d > keep && !v.sees(x, z, size)) || this.gone.has(n)) continue; if (this.ends && Math.hypot(d, m[n * 16 + 13] - v.y) > this.far * this.ends(x, z) + slack) continue; this.put(this.level(Math.hypot(d, v.h)) || this.levels.at(-1), m, n * 16, c, n * 3); }
    }
    for (const l of this.levels) l.still = l.n; this.flush();
  }
  level(d) { for (const l of this.levels) if (d < l.to) return l; return null; }
  // things that move are added behind the still ones every frame: begin, move for each, flush
  begin() { for (const l of this.levels) l.n = l.still; }
  move(matrix, color, d, x) { const l = this.level(d); if (l) this.put(l, matrix.elements, 0, color, 0, x); }
  flush() {
    for (const l of this.levels) {
      for (const m of l.mesh) { m.count = l.n; m.visible = l.n > 0; } const a = l.all ? 0 : l.still, k = l.n - a; l.all = false; if (k <= 0) continue;
      for (const [q, w] of l.X ? [[l.M, 16], [l.C, 3], [l.X, 4]] : [[l.M, 16], [l.C, 3]]) { q.addUpdateRange(a * w, k * w); q.needsUpdate = true; }
    }
  }
}

// Two shadow maps: the near one is redrawn every frame, the wide one only now and then. Whatever moves or depends on the
// viewing direction must stay out of the wide one, or its shadow would freeze there.
export function nearOnly(m) {
  let n = 0, at = 0; const g = m.geometry; m.onBeforeShadow = (r, o, cam, shadowCam) => { if (!shadowCam.userData.wide) return; if (m.isInstancedMesh) { n = m.count; m.count = 0; } else { at = g.drawRange.start; n = g.drawRange.count; g.setDrawRange(0, -1); } m.userData.off = true; };
  m.onAfterShadow = () => { if (!m.userData.off) return; m.userData.off = false; if (m.isInstancedMesh) m.count = n; else g.setDrawRange(at, n); }; return m;
}

// matrix for a copy standing at x, y, z, turned by a around the vertical, with a size per axis
export function stand(out, i, x, y, z, a, sx = 1, sy = 1, sz = 1) {
  const c = Math.cos(a), s = Math.sin(a); out.set([c * sx, 0, -s * sx, 0, 0, sy, 0, 0, s * sz, 0, c * sz, 0, x, y, z, 1], i * 16);
}

// a fine shape and the plain one that casts its shadow, one behind the other: every shape is drawn up to three times per picture, and nobody sees the difference in a shadow
export function withShade(fine, plain) { const g = mergeGeometries([fine, plain]); g.userData.n = (fine.index || fine.attributes.position).count; g.setDrawRange(0, g.userData.n); return pack(g); }
export function shade(m) {
  const g = m.geometry, n = g.userData.n, all = (g.index || g.attributes.position).count, before = m.onBeforeShadow, after = m.onAfterShadow; m.onBeforeShadow = (...a) => { g.setDrawRange(n, all - n); before(...a); }; m.onAfterShadow = (...a) => { after(...a); g.setDrawRange(0, n); }; return m;
}
export function pack(g) {                                    // half the memory: directions and colours need one byte per number, everything but the position two
  for (const [k, a] of Object.entries(g.attributes)) { if (k === 'position' || k === 'uv' || a.isInstancedBufferAttribute || !(a.array instanceof Float32Array)) continue; if (k === 'normal') { const o = new Int8Array(a.array.length); for (let i = 0; i < o.length; i++) o[i] = Math.round(a.array[i] * 127); g.setAttribute(k, new THREE.BufferAttribute(o, 3, true)); } else if (k === 'color') { const o = new Uint16Array(a.array.length); for (let i = 0; i < o.length; i++) o[i] = Math.round(Math.min(1, Math.max(0, a.array[i])) * 65535); g.setAttribute(k, new THREE.BufferAttribute(o, a.itemSize, true)); } else { const o = new Uint16Array(a.array.length); for (let i = 0; i < o.length; i++) o[i] = THREE.DataUtils.toHalfFloat(a.array[i]); g.setAttribute(k, new THREE.Float16BufferAttribute(o, a.itemSize)); } }
  return g;
}
