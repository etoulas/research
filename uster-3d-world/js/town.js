// Terrain, building meshes, road markings, railway, platforms and signs.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { groundMaterial, facadeMaterial, roofMaterial } from './materials.js';

// Heights for the whole map in memory; the drawn surface gets coarser with distance.
// Near the player the ground is drawn in 128 m blocks of 2 or 4 m cells, everywhere else one 8 m mesh per chunk.
const BLOCK = 128, FINE = 190, SHARP = 110;
export class Terrain {
  constructor(w, data) {
    this.w = w; this.nx = data.nx; this.nz = data.nz; this.c = data.cell; this.d = data.h; this.far = data.far; this.farN = Math.round(Math.sqrt(data.far.length)); this.farHalf = 8000;
    this.plats = w.platforms.map(([p, h, roof]) => ({ p, h: h / 100, roof }));
    this.grp = new THREE.Group(); this.mat = groundMaterial(); this.index = new Map(); this.blocks = new Map(); this.coarse = []; this.last = null;
    for (let j = 0; j < w.nj; j++) for (let i = 0; i < w.ni; i++) { const m = this.patch(w.x0 + i * w.chunk, w.z0 + j * w.chunk, w.chunk, 4, .22); this.coarse.push({ m, x: w.x0 + i * w.chunk, z: w.z0 + j * w.chunk }); }
    this.grp.add(this.hills());
  }
  h(x, z) {
    const { nx, nz, d, c, w } = this, fx = THREE.MathUtils.clamp((x - w.x0) / c, 0, nx - 1.001), fz = THREE.MathUtils.clamp((z - w.z0) / c, 0, nz - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j;
    const a = d[j * nx + i], b = d[j * nx + i + 1], e = d[(j + 1) * nx + i], f = d[(j + 1) * nx + i + 1];
    return u + v <= 1 ? a + (b - a) * u + (e - a) * v : f + (e - f) * (1 - u) + (b - f) * (1 - v);
  }
  walk(x, z) {                                            // ground plus station platforms
    const g = this.h(x, z);
    for (const p of this.plats) if (inPoly(p.p, x * 10, z * 10)) return p.y + p.h;
    return g;
  }
  grid(n) {                                               // n x n vertices plus a skirt that hides the steps between detail levels
    if (this.index.has(n)) return this.index.get(n); const ix = [];
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; ix.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
    const rim = []; for (let i = 0; i < n - 1; i++) rim.push(i); for (let j = 0; j < n - 1; j++) rim.push(j * n + n - 1); for (let i = n - 1; i > 0; i--) rim.push((n - 1) * n + i); for (let j = n - 1; j > 0; j--) rim.push(j * n);
    rim.forEach((v, k) => { const q = (k + 1) % rim.length; ix.push(v, rim[q], n * n + k, rim[q], n * n + q, n * n + k); });
    const r = { ix: new THREE.BufferAttribute(new Uint16Array(ix), 1), rim }; this.index.set(n, r); return r;
  }
  patch(x0, z0, size, step, sink) {                       // step = how many 2 m cells one drawn cell covers
    const { nx, nz, c, d, w } = this, n = size / (c * step) + 1, { ix, rim } = this.grid(n), N = n * n + rim.length, pos = new Float32Array(N * 3), nor = new Int8Array(N * 4), I = Math.round((x0 - w.x0) / c), J = Math.round((z0 - w.z0) / c);
    let lo = 1e9, hi = -1e9; const at = (i, j) => d[THREE.MathUtils.clamp(j, 0, nz - 1) * nx + THREE.MathUtils.clamp(i, 0, nx - 1)];
    for (let j = 0, o = 0; j < n; j++) for (let i = 0; i < n; i++, o++) {
      const a = I + i * step, b = J + j * step, y = at(a, b), gx = at(a - 1, b) - at(a + 1, b), gz = at(a, b - 1) - at(a, b + 1), l = Math.hypot(gx, 2 * c, gz); lo = Math.min(lo, y); hi = Math.max(hi, y);
      pos[o * 3] = x0 + i * c * step; pos[o * 3 + 1] = y - sink; pos[o * 3 + 2] = z0 + j * c * step; nor[o * 4] = gx / l * 127; nor[o * 4 + 1] = 2 * c / l * 127; nor[o * 4 + 2] = gz / l * 127;
    }
    rim.forEach((v, k) => { const o = n * n + k; pos[o * 3] = pos[v * 3]; pos[o * 3 + 1] = pos[v * 3 + 1] - 1.5 * step; pos[o * 3 + 2] = pos[v * 3 + 2]; nor.copyWithin(o * 4, v * 4, v * 4 + 4); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setIndex(ix);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(x0 + size / 2, (lo + hi) / 2, z0 + size / 2), Math.hypot(size * .7072, (hi - lo) / 2 + 3)); const m = new THREE.Mesh(g, this.mat); m.receiveShadow = true; this.grp.add(m); return m;
  }
  update(p, force) {
    if (!force && this.last && Math.hypot(p.x - this.last.x, p.z - this.last.z) < 10) return; this.last = { x: p.x, z: p.z };
    const S = this.w.chunk, dist = (x, z, s) => Math.hypot(Math.max(x - p.x, 0, p.x - x - s), Math.max(z - p.z, 0, p.z - z - s)); for (const b of this.blocks.values()) b.m.visible = false;
    for (const c of this.coarse) {
      const near = dist(c.x, c.z, S) < FINE; c.m.visible = !near; if (!near) continue;
      for (let z = c.z; z < c.z + S; z += BLOCK) for (let x = c.x; x < c.x + S; x += BLOCK) {
        const step = dist(x, z, BLOCK) < SHARP ? 1 : 2, k = x + '|' + z + '|' + step; let b = this.blocks.get(k); if (!b) this.blocks.set(k, b = { m: this.patch(x, z, BLOCK, step, step === 1 ? 0 : .05) }); b.m.visible = true; b.t = performance.now();
      }
    }
    if (this.blocks.size > 160) for (const [k, b] of [...this.blocks].sort((a, b) => a[1].t - b[1].t).slice(0, this.blocks.size - 110)) if (!b.m.visible) { this.grp.remove(b.m); b.m.geometry.dispose(); this.blocks.delete(k); }
  }
  farH(x, z) { const N = this.farN, S = 2 * this.farHalf / (N - 1), fx = THREE.MathUtils.clamp((x + this.farHalf) / S, 0, N - 1.001), fz = THREE.MathUtils.clamp((z + this.farHalf) / S, 0, N - 1.001), i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, d = this.far, a = d[j * N + i], b = d[j * N + i + 1], e = d[(j + 1) * N + i], f = d[(j + 1) * N + i + 1]; return u + v <= 1 ? a + (b - a) * u + (e - a) * v : f + (e - f) * (1 - u) + (b - f) * (1 - v); }
  hills() {                                               // 100 m grid around the map, joined to its edge by a strip that blends the heights
    const { w } = this, N = this.farN, H = this.farHalf, S = 2 * H / (N - 1), rx0 = Math.floor((w.x0 - 60) / S) * S, rx1 = Math.ceil((w.x1 + 60) / S) * S, rz0 = Math.floor((w.z0 - 60) / S) * S, rz1 = Math.ceil((w.z1 + 60) / S) * S, pos = [], ix = [];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) pos.push(i * S - H, this.far[j * N + i], j * S - H);
    for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const x = i * S - H, z = j * S - H; if (x >= rx0 && x < rx1 && z >= rz0 && z < rz1) continue; const a = j * N + i; ix.push(a, a + N, a + 1, a + 1, a + N, a + N + 1); }
    const strip = (a, b, A, B) => {                       // inner edge a-b on the map, outer edge A-B on the hill grid
      const K = 160, R = 8, o = pos.length / 3; for (let r = 0; r <= R; r++) for (let k = 0; k <= K; k++) { const t = k / K, s = r / R, ix_ = a[0] + (b[0] - a[0]) * t, iz = a[1] + (b[1] - a[1]) * t, x = ix_ + (A[0] + (B[0] - A[0]) * t - ix_) * s, z = iz + (A[1] + (B[1] - A[1]) * t - iz) * s, q = s * s * (3 - 2 * s); pos.push(x, (this.h(ix_, iz) - .22) * (1 - q) + this.farH(x, z) * q, z); }
      for (let r = 0; r < R; r++) for (let k = 0; k < K; k++) { const q = o + r * (K + 1) + k; ix.push(q, q + 1, q + K + 1, q + 1, q + K + 2, q + K + 1); }
    };
    const m = [[w.x0, w.z0], [w.x1, w.z0], [w.x1, w.z1], [w.x0, w.z1]], M = [[rx0, rz0], [rx1, rz0], [rx1, rz1], [rx0, rz1]]; for (let k = 0; k < 4; k++) strip(m[k], m[(k + 1) % 4], M[k], M[(k + 1) % 4]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix); g.computeVertexNormals(); return new THREE.Mesh(g, this.mat);
  }
}
export function inPoly(p, x, y) { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > y !== p[j + 1] > y && x < (p[j] - p[i]) * (y - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; }

// Meshes from the vertex arrays the worker built. Coordinates are 1/80 m around the chunk centre.
let mats; export function townMeshes(d, cx, cz) {
  mats ||= { walls: facadeMaterial(), roofs: roofMaterial(), detail: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .75 }) };
  return ['walls', 'roofs', 'detail'].filter(k => d[k].pos.length).map(k => {
    const a = d[k], g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a.pos, 4)); g.setAttribute('normal', new THREE.BufferAttribute(a.nor, 4, true));
    if (a.f) { g.setAttribute('aF', new THREE.BufferAttribute(a.f, 4)); g.setAttribute('aS', new THREE.BufferAttribute(a.s, 4)); } if (a.col) g.setAttribute('color', new THREE.BufferAttribute(a.col, 4, true));
    const m = new THREE.Mesh(g, mats[k]); m.name = k; m.position.set(cx, 0, cz); m.scale.setScalar(1 / 80); m.castShadow = m.receiveShadow = true; return m;
  });
}

export function tint(g, c) { const k = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) k.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }
export function chunks(gs, mat, size = 256) {
  const t = new Map(); for (const g of gs) { const p = g.attributes.position, k = Math.floor(p.getX(0) / size) + '|' + Math.floor(p.getZ(0) / size); (t.get(k) || t.set(k, []).get(k)).push(g); }
  return [...t.values()].map(a => { const m = new THREE.Mesh(mergeGeometries(a), mat); m.castShadow = m.receiveShadow = true; return m; });
}

// ---------------------------------------------------------------- flat things that hug the ground
function ribbon(out, pts, off, w, y, ter, u0 = 0, um = 1) {      // pts in metres [[x,z],...]
  let s = u0; for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az); if (L < .01) continue; const nx = -(bz - az) / L, nz = (bx - ax) / L, st = Math.ceil(L / 4);
    for (let k = 0; k < st; k++) {
      const P = [k / st, (k + 1) / st].map(t => { const x = ax + (bx - ax) * t + nx * off, z = az + (bz - az) * t + nz * off; return [x, z, s + L * t, pts[i][2] === undefined ? undefined : pts[i][2] + (pts[i + 1][2] - pts[i][2]) * t]; });
      const V = [[P[0], -1], [P[0], 1], [P[1], 1], [P[1], -1]].map(([p, e]) => { const x = p[0] + nx * w / 2 * e, z = p[1] + nz * w / 2 * e; return [x, (p[3] ?? ter.h(x, z)) + y, z, e * .5 + .5, p[2] * um]; });
      for (const q of [0, 2, 1, 0, 3, 2]) { out.p.push(V[q][0], V[q][1], V[q][2]); out.u.push(V[q][3], V[q][4]); }
    } s += L;
  } return s;
}
function flat(o, mat) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(o.u, 2)); const n = new Float32Array(o.p.length); for (let i = 1; i < n.length; i += 3) n[i] = 1; g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; return m; }
export const triples = a => { const r = []; for (let i = 0; i < a.length; i += 3) r.push([a[i] / 100, a[i + 1] / 100, a[i + 2] / 100]); return r; };
export const pairs = (a, k = 10) => { const r = []; for (let i = 0; i < a.length; i += 2) r.push([a[i] / k, a[i + 1] / k]); return r; };
export function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }

const paint = c => new THREE.MeshStandardMaterial({ color: c, roughness: .75, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
export function markings(w, ter) {
  const white = { p: [], u: [] };
  for (const [c, , wd, pts] of w.roads) if ((c === 'secondary' || c === 'tertiary') && wd > 5.4) {
    const P = pairs(pts); let run = 0;                             // 3 m dashes, 3 m gaps
    for (let i = 0; i + 1 < P.length; i++) { const [a, b] = [P[i], P[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let t = -(run % 6); t < L; t += 6) { const s = Math.max(t, 0), e = Math.min(t + 3, L), m = (s + e) / 2 / L; if (e > s && w.inside(a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m, 2)) ribbon(white, [s, e].map(q => [a[0] + (b[0] - a[0]) * q / L, a[1] + (b[1] - a[1]) * q / L]), 0, .13, .025, ter); } run += L; }
  }
  return flat(white, paint(0xd8d8d2));
}
let yellow; export function crossings(list, ter) {               // yellow bars, as everywhere in Switzerland
  const yel = { p: [], u: [] }; for (const [x, z, a, W] of list) {
    const X = x / 100, Z = z / 100, A = a / 1000, n = Math.floor(W / 100), c = Math.cos(A), s = Math.sin(A);
    for (let i = 0; i < n; i++) { const o = (i + .5) * 1 - n / 2, px = X - s * o, pz = Z + c * o; ribbon(yel, [[px - c * 1.9, pz - s * 1.9], [px + c * 1.9, pz + s * 1.9]], 0, .5, .03, ter); }
  }
  return flat(yel, yellow ||= paint(0xe0a91a));
}

export function railway(w, ter) {
  const grp = new THREE.Group(), sl = { p: [], u: [] }, ST = [], rnd = i => { const v = Math.sin(i * 12.9898) * 43758.5453; return v - Math.floor(v); };
  const deck = [], G = [], rail = (P, off) => { for (let i = 0; i + 1 < P.length; i++) { const [a, b] = [P[i], P[i + 1]]; if (!w.inside(a[0], a[1]) || !w.inside(b[0], b[1])) continue; const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(L / 8), nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L; for (let k = 0; k < n; k++) { const f = t => { const x = a[0] + (b[0] - a[0]) * t + nx * off, z = a[1] + (b[1] - a[1]) * t + nz * off; return new THREE.Vector3(x, a[2] + (b[2] - a[2]) * t + .16, z); }, p = f(k / n), q = f((k + 1) / n), g = new THREE.BoxGeometry(.07, .15, p.distanceTo(q) + .02); g.applyMatrix4(new THREE.Matrix4().lookAt(q, p, new THREE.Vector3(0, 1, 0)).setPosition(p.add(q).multiplyScalar(.5))); G.push(g); } } };
  w.rails.forEach((r, ri) => {
    const P = triples(r); { let part = []; for (const p of [...P, [1e9, 1e9]]) if (w.inside(p[0], p[1])) part.push(p); else { if (part.length > 1) ribbon(sl, part, 0, 2.6, .06, ter, 0, 1 / 2.4); part = []; } } for (let i = 0; i + 1 < P.length; i++) { const [a, b] = [P[i], P[i + 1]], x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2, y = (a[2] + b[2]) / 2, gap = y - ter.h(x, z); if (gap > .5 && w.inside(x, z, 6)) deck.push(new THREE.BoxGeometry(Math.hypot(b[0] - a[0], b[1] - a[1]) + .1, .7, 3.9).rotateY(-Math.atan2(b[1] - a[1], b[0] - a[0])).translate(x, y - .32, z)); } rail(P, -.7175); rail(P, .7175);
    let s = 0; const tot = P.reduce((a, p, i) => i ? a + Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]) : 0, 0); if (tot < 400) return;
    for (let i = 0, next = 20 + ri * 7; i + 1 < P.length; i++) { const [a, b] = [P[i], P[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]); while (next < s + L) { const t = (next - s) / L, nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; ST.push([x, z, nx, nz, a[2] + (b[2] - a[2]) * t]); next += 52; } s += L; }
  });
  const tex = canvasTex(256, 512, (c, W, H) => { c.clearRect(0, 0, W, H); for (let i = 0; i < 4; i++) { c.fillStyle = `rgb(${128 + i * 5},${122 + i * 4},${112 + i * 4})`; c.fillRect(4, i * 128 + 30, W - 8, 56); c.fillStyle = 'rgba(40,30,24,.5)'; for (const x of [66, 178]) c.fillRect(x, i * 128 + 30, 18, 56); c.fillStyle = 'rgba(0,0,0,.3)'; c.fillRect(4, i * 128 + 82, W - 8, 6); } }); tex.wrapT = THREE.RepeatWrapping;
  grp.add(flat(sl, new THREE.MeshStandardMaterial({ map: tex, alphaTest: .5, roughness: .95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 })));
  grp.add(...chunks(G, new THREE.MeshStandardMaterial({ color: 0x8a7f78, metalness: .75, roughness: .38 }), 512));
  if (deck.length) grp.add(...chunks(deck, new THREE.MeshStandardMaterial({ color: 0x8e8a83, roughness: .9 }), 512));
  // catenary masts and contact wire
  const mast = [], wire = [];
  for (const [x, z, nx, nz, y] of ST) { if (!w.inside(x, z, 8)) continue; const X = x + nx * 2.7, Z = z + nz * 2.7, ry = -Math.atan2(nz, nx); mast.push(new THREE.BoxGeometry(.2, 7.8, .2).translate(X, y + 3.7, Z), new THREE.BoxGeometry(2.9, .07, .07).rotateY(ry).translate(x + nx * 1.3, y + 6.3, z + nz * 1.3), new THREE.BoxGeometry(2.6, .05, .05).rotateZ(.32).rotateY(ry).translate(x + nx * 1.45, y + 6.75, z + nz * 1.45)); }
  w.rails.forEach(r => { const P = triples(r); let L = 0; for (let i = 1; i < P.length; i++) L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (L < 60) return; for (let i = 0; i + 1 < P.length; i++) if (w.inside(P[i][0], P[i][1]) && w.inside(P[i + 1][0], P[i + 1][1])) for (const h of [5.6, 6.7]) wire.push(P[i][0], P[i][2] + h, P[i][1], P[i + 1][0], P[i + 1][2] + h, P[i + 1][1]); });
  if (mast.length) grp.add(...chunks(mast, new THREE.MeshStandardMaterial({ color: 0x6d7a72, roughness: .7 }), 512));
  grp.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(wire, 3)), new THREE.LineBasicMaterial({ color: 0x25211d })));
  // platforms with canopies
  const con = [], can = [], glass = [], boards = []; ter.plats.forEach(pl => {
    const P = pairs(pl.p).slice(0, -1); { const q = P.map(p => ter.h(...p)).sort((a, b) => a - b); pl.y = q[q.length >> 1]; } if (THREE.ShapeUtils.area(P.map(p => new THREE.Vector2(...p))) < 0) P.reverse();
    const sh = new THREE.Shape(P.map(p => new THREE.Vector2(p[0], -p[1]))), g = new THREE.ExtrudeGeometry(sh, { depth: pl.h + 1.5, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, pl.y - 1.5, 0); con.push(tint(g, 0x9d9a93));
    const cen = P.reduce((a, p) => [a[0] + p[0] / P.length, a[1] + p[1] / P.length], [0, 0]); let far = P[0], fd = 0; for (const p of P) for (const q of P) { const d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d > fd) { fd = d; far = [p, q]; } }
    if (fd < 60) return; const own = !pl.roof, [a, b] = far, L = Math.min(fd * .72, 150), dx = (b[0] - a[0]) / fd, dz = (b[1] - a[1]) / fd, ry = -Math.atan2(dz, dx), y = pl.y + pl.h;
    // find the mid-line of the platform at each station point, so the roof follows it
    const mid = s => { const x = cen[0] + dx * s, z = cen[1] + dz * s, hits = []; for (let k = -12; k < 12; k += .25) if (inPoly(pl.p, (x - dz * k) * 10, (z + dx * k) * 10)) hits.push(k); return hits.length ? { x: x - dz * (hits[0] + hits.at(-1)) / 2, z: z + dx * (hits[0] + hits.at(-1)) / 2, w: hits.at(-1) - hits[0] } : null; };
    for (let s = -L / 2; s < L / 2; s += 8) { const m = mid(s); if (!m || m.w < 2) continue; const W = Math.min(m.w + .4, 7.5);
      if (own) can.push(tint(new THREE.BoxGeometry(8.05, .22, W).rotateY(ry).translate(m.x, y + 3.75, m.z), 0x4b5357), tint(new THREE.BoxGeometry(8.05, .04, W - .7).rotateY(ry).translate(m.x, y + 3.61, m.z), 0xb99b6d), tint(new THREE.BoxGeometry(.24, 3.7, .24).rotateY(ry).translate(m.x, y + 1.85, m.z), 0x4b5357));
      if (Math.round((s + L / 2) / 8) % 3 === 1) boards.push([m.x, y + 2.95, m.z, ry]); }
    for (const s of [-20, 12]) { const m = mid(s + 4); if (m && m.w > 3) { glass.push(new THREE.BoxGeometry(5, 2.3, .05).rotateY(ry).translate(m.x, y + 1.25, m.z)); can.push(tint(new THREE.BoxGeometry(4.6, .08, .5).rotateY(ry).translate(m.x, y + .48, m.z), 0x8a5a34)); } }
  });
  grp.add(...chunks(con.concat(can).map(g => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; }), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85 }), 512));
  if (glass.length) grp.add(new THREE.Mesh(mergeGeometries(glass), new THREE.MeshStandardMaterial({ color: 0xa9c4c4, transparent: true, opacity: .28, roughness: .05, depthWrite: false })));
  const bt = canvasTex(512, 128, (c, W, H) => { c.fillStyle = '#1f3f94'; c.fillRect(0, 0, W, H); c.fillStyle = '#fff'; c.font = '600 86px "Helvetica Neue",Arial,sans-serif'; c.textBaseline = 'middle'; c.textAlign = 'center'; c.fillText('Uster', W / 2, H / 2 + 6); });
  const bg = boards.flatMap(([x, y, z, r]) => [0, Math.PI].map(k => new THREE.PlaneGeometry(2.4, .6).translate(0, 0, .04).rotateY(k + r).translate(x, y, z))); if (bg.length) grp.add(new THREE.Mesh(mergeGeometries(bg), new THREE.MeshStandardMaterial({ map: bt, emissiveMap: bt, emissive: 0xffffff, emissiveIntensity: .25, roughness: .5 })));
  return grp;
}

export function signs(w, ter) {
  const grp = new THREE.Group(), CW = 512, CH = 64, cols = 8, n = w.signs.length, rows = Math.ceil(n / cols), pal = [['#f3f0e8', '#1d1d1b'], ['#1d2a33', '#f4f1ea'], ['#8c1f1f', '#fff5e6'], ['#234a34', '#f3efdf'], ['#e9d9b0', '#3b2410'], ['#28465f', '#fff'], ['#2b2b2b', '#f0c869'], ['#ffffff', '#23456b']];
  const tex = canvasTex(CW * cols, CH * rows, c => w.signs.forEach((s, i) => { const x = i % cols * CW, y = (i / cols | 0) * CH, [bg, fg] = pal[(s[5].length * 7 + i) % pal.length], f = ['600', '700 italic', '500'][i % 3], fam = ['"Helvetica Neue",Arial,sans-serif', 'Georgia,serif', '"Trebuchet MS",sans-serif'][s[5].length % 3]; c.fillStyle = bg; c.fillRect(x, y, CW, CH); c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle'; let z = 44; do c.font = `${f.split(' ').reverse().join(' ')} ${z--}px ${fam}`; while (c.measureText(s[5]).width > CW - 24); c.fillText(s[5], x + CW / 2, y + CH / 2 + 3); }));
  const G = w.signs.map((s, i) => { const W = Math.max(s[4] / 100, 2), H = W / 8, x = s[0] / 100, z = s[1] / 100, nx = s[2] / 1000, nz = s[3] / 1000, g = new THREE.BoxGeometry(W, H, .12), uv = g.attributes.uv; for (let k = 0; k < 24; k++) { const front = k >= 16 && k < 20; uv.setXY(k, (i % cols + (front ? uv.getX(k) * .99 + .005 : .003)) / cols, 1 - ((i / cols | 0) + (front ? 1 - uv.getY(k) : .5)) / rows); } return g.rotateY(Math.atan2(nx, nz)).translate(x + nx * .1, Math.max(ter.h(x + nx, z + nz), s[7] / 100) + 3.05, z + nz * .1); });
  const m = new THREE.Mesh(mergeGeometries(G), new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0, roughness: .55 })); m.castShadow = true; grp.add(m); grp.userData.mat = m.material;
  // blue enamel street name plates where differently named streets meet
  const nodes = new Map(); for (const [a, b, wd, ni, pts] of w.graph.e) { if (ni < 0) continue; const P = pairs(pts); for (const [id, p, q] of [[a, P[0], P[1]], [b, P.at(-1), P.at(-2)]]) { const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; (nodes.get(id) || nodes.set(id, []).get(id)).push({ p, ni, wd, d: [(q[0] - p[0]) / L, (q[1] - p[1]) / L] }); } }
  const pl = [], post = []; for (const a of nodes.values()) { const u = [...new Set(a.map(e => e.ni))]; if (u.length < 2) continue; for (const ni of u.slice(0, 2)) { const e = a.find(q => q.ni === ni), o = Math.max(...a.map(q => q.wd)) / 2 + 1, x = e.p[0] + e.d[0] * (o + 3) - e.d[1] * (e.wd / 2 + .8), z = e.p[1] + e.d[1] * (o + 3) + e.d[0] * (e.wd / 2 + .8); pl.push([x, z, -Math.atan2(e.d[1], e.d[0]), ni]); } }
  const used = [...new Set(pl.map(p => p[3]))], c2 = 4, r2 = Math.ceil(used.length / c2), t2 = canvasTex(512 * c2, 64 * r2, c => used.forEach((ni, i) => { const x = i % c2 * 512, y = (i / c2 | 0) * 64; c.fillStyle = '#17479e'; c.fillRect(x, y, 512, 64); c.strokeStyle = '#fff'; c.lineWidth = 3; c.strokeRect(x + 5, y + 5, 502, 54); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; let z = 42; do c.font = `500 ${z--}px "Helvetica Neue",Arial,sans-serif`; while (c.measureText(w.names[ni]).width > 480); c.fillText(w.names[ni], x + 256, y + 35); }));
  const G2 = pl.flatMap(([x, z, r, ni]) => { const i = used.indexOf(ni), y = ter.h(x, z); post.push(new THREE.CylinderGeometry(.035, .035, 2.7, 6).translate(x, y + 1.35, z)); return [0, Math.PI].map(k => { const g = new THREE.PlaneGeometry(1.3, .1625).translate(0, 0, .045), uv = g.attributes.uv; for (let q = 0; q < 4; q++) uv.setXY(q, (i % c2 + uv.getX(q)) / c2, 1 - ((i / c2 | 0) + 1 - uv.getY(q)) / r2); return g.rotateY(k + r).translate(x, y + 2.5, z); }); });
  if (G2.length) grp.add(new THREE.Mesh(mergeGeometries(G2), new THREE.MeshStandardMaterial({ map: t2, roughness: .35 })), ...chunks(post, new THREE.MeshStandardMaterial({ color: 0x8d9296, metalness: .6, roughness: .45 }), 512));
  return grp;
}
