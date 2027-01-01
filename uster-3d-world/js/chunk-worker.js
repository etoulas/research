// Turns packed map files into vertex arrays, away from the main thread. No imports: import maps do not reach workers.
const SCALE = 80;                                            // building coordinates are whole 1/80 m around the chunk centre
const lin = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
const rgb = c => [c >> 16, c >> 8 & 255, c & 255].map(v => Math.round(lin(v) * 255));

async function unpack(url) {
  const r = await fetch(url); if (!r.ok) throw Error(url + ' ' + r.status);
  let b = await r.arrayBuffer(); const m = new Uint8Array(b, 0, 2);
  if (m[0] === 31 && m[1] === 139) b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();      // some servers unpack it on their own
  const n = new DataView(b).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), T = { i1: Int8Array, u1: Uint8Array, i2: Int16Array, u2: Uint16Array, i4: Int32Array, f4: Float32Array };
  for (const [k, [t, o, len]] of Object.entries(head.sec)) head[k] = new T[t](b, 4 + n + o, len); head.sec = null;
  return head;
}

class Out {                                                  // garden walls as triangles, everything box-shaped as one matrix and one colour each
  constructor(cx, cz) { this.cx = cx; this.cz = cz; this.p = []; this.n = []; this.c = []; this.m = []; this.k = []; this.hard = []; }
  tri(a, b, c, col) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1; x = x / l * 127; y = y / l * 127; z = z / l * 127;
    for (const q of [a, b, c]) { this.p.push((q[0] - this.cx) * SCALE, q[1] * SCALE, (q[2] - this.cz) * SCALE, 0); this.n.push(x, y, z, 0); this.c.push(col[0], col[1], col[2], 255); }
  }
  quad(a, b, c, d, col) { this.tri(a, b, c, col); this.tri(a, c, d, col); }
  // box standing on a wall: u along the wall (t), v up, w outwards (n); from (u0,v0,w0) to (u1,v1,w1); hard: stops people and cars
  box(o, t, n, u0, u1, v0, v1, w0, w1, col, hard) {
    const u = (u0 + u1) / 2, w = (w0 + w1) / 2, L = (t[0] * n[1] - t[1] * n[0] > 0 ? 1 : -1) * (u1 - u0), D = w1 - w0;                      // the sign keeps the matrix from mirroring
    this.m.push(t[0] * L, 0, t[1] * L, 0, 0, v1 - v0, 0, 0, n[0] * D, 0, n[1] * D, 0, o[0] + t[0] * u + n[0] * w, o[1] + (v0 + v1) / 2, o[2] + t[1] * u + n[1] * w, 1); this.k.push(col[0] / 255, col[1] / 255, col[2] / 255);
    if (hard) this.hard.push(o[0] + t[0] * u + n[0] * w, o[1] + (v0 + v1) / 2, o[2] + t[1] * u + n[1] * w, -Math.atan2(t[1], t[0]), (u1 - u0) / 2, (v1 - v0) / 2, D / 2);
  }
  bar(a, b, r, h, col, n) {                                    // a rail from a to b, r: half its width, h: height; its ends stay upright on slopes
    const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2]; this.m.push(x, y, z, 0, 0, h, 0, 0, -z * 2 * r * n, 0, x * 2 * r * n, 0, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, 1); this.k.push(col[0] / 255, col[1] / 255, col[2] / 255);
  }
  done() { return { pos: Int16Array.from(this.p, Math.round), nor: Int8Array.from(this.n, Math.round), col: Uint8Array.from(this.c) }; }
}

// Triangulate the top of a garden wall: ear clipping is enough for these small rings.
function ears(R) {
  const n = R.length, ix = [...Array(n).keys()], out = [], cr = (a, b, c) => (R[b][0] - R[a][0]) * (R[c][2] - R[a][2]) - (R[b][2] - R[a][2]) * (R[c][0] - R[a][0]);
  let area = 0; for (let i = 0, j = n - 1; i < n; j = i++) area += R[j][0] * R[i][2] - R[i][0] * R[j][2]; const s = Math.sign(area) || 1; let guard = 0;
  while (ix.length > 2 && guard++ < 2000) {
    let cut = -1; for (let k = 0; k < ix.length; k++) {
      const a = ix[(k + ix.length - 1) % ix.length], b = ix[k], c = ix[(k + 1) % ix.length]; if (cr(a, b, c) * s <= 0) continue;
      if (ix.some(q => q !== a && q !== b && q !== c && cr(a, b, q) * s > 0 && cr(b, c, q) * s > 0 && cr(c, a, q) * s > 0)) continue; cut = k; break;
    }
    if (cut < 0) { ix.splice(0, 1); continue; }
    out.push([ix[(cut + ix.length - 1) % ix.length], ix[cut], ix[(cut + 1) % ix.length]]); ix.splice(cut, 1);
  }
  return out;
}

function weld(list) {                                        // all triangles as one shape for the physics, in metres around the chunk centre; corners at the same place are shared
  const n = list.reduce((a, p) => a + p.length / 4, 0), i = new Uint32Array(n), v = [], at = new Map(); let o = 0;
  for (const p of list) for (let k = 0; k < p.length; k += 4) { const q = p[k] + 32768 + (p[k + 1] + 32768) * 65536 + (p[k + 2] + 32768) * 4294967296; let m = at.get(q); if (m === undefined) { at.set(q, m = v.length / 3); v.push(p[k] / SCALE, p[k + 1] / SCALE, p[k + 2] / SCALE); } i[o++] = m; }
  return { v: Float32Array.from(v), i };
}

const within = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; };
function cut(T, C) {                                         // a wall triangle [[u, y] * 3] without the rectangles C [[u0, u1, y]], which reach down without end
  let L = [T]; for (const [u0, u1, y] of C) { const side = (P, k, v, s) => { const r = []; P.forEach((a, i) => { const b = P[(i + 1) % P.length], p = (a[k] - v) * s, q = (b[k] - v) * s; if (p >= 0) r.push(a); if (p * q < 0) { const t = p / (p - q); r.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } }); return r; };
    L = L.flatMap(P => { const mid = side(side(P, 0, u0, 1), 0, u1, -1); return [side(P, 0, u0, -1), side(P, 0, u1, 1), side(mid, 1, y, 1)]; }).filter(P => P.length > 2); } return L.flatMap(P => P.slice(2).map((q, i) => [P[0], P[i + 1], q]));
}
const STONE = rgb(0x9b968b), slim = p => { let A = 0, P = 0; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { A += p[j] * p[i + 1] - p[i] * p[j + 1]; P += Math.hypot(p[i] - p[j], p[i + 1] - p[j + 1]); } A = Math.abs(A); return A < 130 * P && P * P / 2 > 14 * A; };      // narrower than 1,3 m and much longer than wide: a retaining wall that the survey lists as a building. A is twice the area
// The direction of a face goes into the unused fourth number of each corner: on an octahedron, two numbers from 0 to 254. NORMAL in materials.js reads it
function bend(o) {
  const { pos: p, nor: n } = o; for (let i = 0; i < p.length; i += 4) { const l = Math.abs(n[i]) + Math.abs(n[i + 1]) + Math.abs(n[i + 2]) || 1; let x = n[i] / l, z = n[i + 2] / l; if (n[i + 1] < 0) [x, z] = [(1 - Math.abs(z)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (z < 0 ? -1 : 1)]; p[i + 3] = Math.round((x + 1) * 127) * 256 + Math.round((z + 1) * 127) - 32768; } delete o.nor;
}
// Sorts the triangles of a piece by 16 parts of 128 m, so that town.js can leave out each part that is not in view. o.cuts: first corner of every part, and the end
const PARTS = 4, SIDE = 128 * SCALE;
function sort(o) {
  const p = o.pos, n = p.length / 12, k = new Uint8Array(n), to = new Uint32Array(PARTS * PARTS + 1), at = v => Math.max(0, Math.min(PARTS - 1, Math.floor(v / 3 / SIDE + PARTS / 2)));
  for (let i = 0, q = 0; i < n; i++, q += 12) to[(k[i] = at(p[q + 2] + p[q + 6] + p[q + 10]) * PARTS + at(p[q] + p[q + 4] + p[q + 8])) + 1]++;
  for (let i = 0; i < PARTS * PARTS; i++) to[i + 1] += to[i]; const next = to.slice(), order = new Uint32Array(n); for (let i = 0; i < n; i++) order[next[k[i]]++] = i;
  for (const a of ['pos', 'f', 's', 'col']) if (o[a]) { const A = o[a], w = A.length / n, B = new A.constructor(A.length); for (let i = 0; i < n; i++) B.set(A.subarray(order[i] * w, (order[i] + 1) * w), i * w); o[a] = B; }
  o.cuts = Array.from(to, v => v * 3);
}
async function geometry({ url, cx, cz, open, more, face }) { // open: points in buildings whose walls are built by interiors.js; more: what levels.bin adds or changes here; face: walls measured in street images { rows: [wall, row in the table, ...], bal: [wall, from, to, height, depth, colour, ...] in cm, shown: walls with a photo down to the ground }
  const D = await unpack(url), B = D.b; for (const [k, a] of Object.entries(more?.props || {})) D.props[k] = D.props[k].filter((v, i) => !a.includes(i)); if (more?.stops) (D.props.bus ||= []).push(...more.stops); for (const b of B) { b.o = b.p.length > 0 && open.some(([x, z]) => within(b.p[0], x * 100, z * 100)); b.thin = b.p.length > 0 && slim(b.p[0]); } const wl = D.walls, NW = wl.length / 8, NT = D.wt.length / 6, segs = new Float32Array(NW * 5), out = new Out(cx, cz); let ns = 0; const rows = new Map(), known = new Set(), seen = new Map();
  if (face) { for (let i = 0; i < face.rows.length; i += 2) { rows.set(face.rows[i], face.rows[i + 1]); known.add(wl[face.rows[i] * 8]); } for (let i = 0; i < face.bal.length; i += 6) { const k = face.bal[i]; (seen.get(k) || seen.set(k, []).get(k)).push(face.bal.slice(i + 1, i + 6)); } }
  const w = { pos: new Int16Array(NT * 12), nor: new Int8Array(NT * 12), f: new Int16Array(NT * 12), s: new Uint8Array(NT * 12) }; let v = 0;
  const ends = new Map(), dir = i => Math.atan2(wl[i * 8 + 4] - wl[i * 8 + 2], wl[i * 8 + 3] - wl[i * 8 + 1]); for (let i = 0; i < NW; i++) for (const k of [1, 3]) { const id = wl[i * 8 + k] + ',' + wl[i * 8 + k + 1]; (ends.get(id) || ends.set(id, []).get(id)).push(i); }
  // At a corner two walls of different height meet, and hairline gaps would open and close along the edge as you walk. So a wall reaches 13 mm past its end, unless the next one carries on in the same direction
  const past = (i, k) => ends.get(wl[i * 8 + k] + ',' + wl[i * 8 + k + 1]).every(j => j === i || Math.abs(Math.sin(dir(i) - dir(j))) > .2) ? 1.3 : 0;
  for (let i = 0, o = 0; i < NW; i++) {
    const [bi, ax, az, ex, ez, H, bot, nt_] = wl.subarray(i * 8, i * 8 + 8), b = B[bi], shop = nt_ >= 10000, nt = nt_ % 10000, a = [ax / 100, az / 100], e = [ex / 100, ez / 100];
    const W = Math.hypot(e[0] - a[0], e[1] - a[1]) || .01, tx = (e[0] - a[0]) / W, tz = (e[1] - a[1]) / W, nx = tz, nz = -tx, g = b.g / 100, h = H / 100, seed = (bi * .61803 + cx * .001 + cz * .0017) % 1, S = seed < 0 ? seed + 1 : seed, fh = b.k / 100; if (b.o && bot < 200) { o += nt * 6; continue; }
    const row = rows.get(i) ?? -1, p0 = past(i, 1), p1 = past(i, 3), W1 = W * 100 - .6;
    const C = more?.cut[i]?.map(([u0, u1, y]) => [u0, u1, y - b.g]);                                               // an underpass goes through its foundation
    for (let k = 0; k < nt; k++, o += 6) {
      const q = D.wt, cr = (q[o + 2] - q[o]) * (q[o + 5] - q[o + 1]) - (q[o + 3] - q[o + 1]) * (q[o + 4] - q[o]); let T = [(cr < 0 ? [0, 2, 4] : [0, 4, 2]).map(m => { const y = q[o + m + 1]; return [q[o + m], y <= bot + 3 && bot < 200 ? y - 300 : y]; })];      // walls reach 3 m into the ground, so slopes leave no gap
      if (C) { T = cut(T[0], C); if (T.length > 1) { const n = (v + (NT - k) * 3 + T.length * 3 + 60) * 4; for (const m of ['pos', 'nor', 'f', 's']) if (w[m].length < n) { const g = new w[m].constructor(n + 400); g.set(w[m]); w[m] = g; } } }
      if (b.thin) { for (const t of T) { const p = t.map(([u, y]) => [a[0] + tx * u / 100, g + y / 100, a[1] + tz * u / 100]), s = (p[1][1] - p[0][1]) * (t[2][0] - t[0][0]) - (p[2][1] - p[0][1]) * (t[1][0] - t[0][0]); out.tri(...(s < 0 ? p : [p[0], p[2], p[1]]), STONE); } continue; }
      for (const [u, y] of T.flat()) {
        const c = v * 4, r = u < .6 ? u - p0 : u > W1 ? u + p1 : u; w.pos[c] = Math.round((a[0] + tx * r / 100 - cx) * SCALE); w.pos[c + 1] = Math.round((g + y / 100) * SCALE); w.pos[c + 2] = Math.round((a[1] + tz * r / 100 - cz) * SCALE);
        w.nor[c] = Math.round(nx * 127); w.nor[c + 2] = Math.round(nz * 127); w.f[c] = u; w.f[c + 1] = y; w.f[c + 2] = Math.min(W * 100, 32767); w.f[c + 3] = H;
        w.s[c] = (b.s === 7 ? 3 : b.s === 8 ? 7 : b.s) + (shop ? 8 : 0); w.s[c + 1] = S * 255; w.s[c + 2] = Math.min(255, Math.round(fh * 25)); w.s[c + 3] = b.c; if (row >= 0) { w.s[c] |= 16; w.s[c + 1] = row & 255; w.s[c + 3] = row >> 8; } v++;
      }
    }
    for (const [u0, u1, y, deep, c] of seen.get(i) || []) { const O = [a[0], g, a[1]], t = [tx, tz], n = [nx, nz]; out.box(O, t, n, u0 / 100, u1 / 100, y / 100 - .18, y / 100, 0, deep / 100, rgb(0xb4b1aa), true); out.box(O, t, n, u0 / 100, u1 / 100, y / 100, y / 100 + 1, deep / 100 - .05, deep / 100 - .01, rgb(c), true); }      // balconies seen in a street image
    if (!known.has(bi) && b.s === 1 && bot < 150 && W > 7 && h > 5.6 && (nz > .35 || S > .72)) {                                    // balconies: not in the survey, plausible for these blocks
      const nb = Math.max(1, Math.floor((W - .5) / 3.3)), bw = W / nb, col = rgb([0x8d9296, 0xb9b6ae, 0x4c5054][bi % 3]), slab = rgb(0xb4b1aa), O = [a[0], g, a[1]], t = [tx, tz], n = [nx, nz];
      for (let f = 1; f < Math.floor((h + .25) / fh); f++) for (let k = 0; k < nb; k++) if ((k + bi % 2) % 3 !== 2) {
        const y = f * fh; if (more?.doors?.some(([x, z, d]) => Math.hypot(a[0] + tx * (k + .5) * bw - x / 100, a[1] + tz * (k + .5) * bw - z / 100) < 3 && Math.abs(g + y - 1 - d / 100) < 2.6)) continue;      // a footbridge leads to the door here
        out.box(O, t, n, k * bw - .01, (k + 1) * bw + .01, y - .11, y + .07, 0, 1.4, slab, true); out.box(O, t, n, k * bw, (k + 1) * bw, y + .07, y + 1.02, 1.35, 1.39, col, true);
      }
    }
    if (bot < 160 && h > .8) { segs.set([a[0], a[1], e[0], e[1], g + h], ns * 5); ns++; }
  }
  for (const k of ['pos', 'nor', 'f', 's']) w[k] = w[k].slice(0, v * 4);
  // roofs: upward facing triangles; everything else follows from position and normal in the shader
  const NR = D.rt.length / 9, r = { pos: new Int16Array(NR * 12), nor: new Int8Array(NR * 12) };
  const thin = B.filter(b => b.thin); let nr = 0;
  for (let i = 0; i < NR; i++) {
    const q = D.rt.subarray(i * 9, i * 9 + 9), ux = q[3] - q[0], uy = q[4] - q[1], uz = q[5] - q[2], vx = q[6] - q[0], vy = q[7] - q[1], vz = q[8] - q[2];
    let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1, f = y < 0; if (f) { x = -x; y = -y; z = -z; }
    if (thin.length) { const X = cx * 100 + (q[0] + q[3] + q[6]) / 3 / SCALE * 100, Z = cz * 100 + (q[2] + q[5] + q[8]) / 3 / SCALE * 100; if (thin.some(b => within(b.p[0], X, Z))) { const p = [0, 3, 6].map(k => [q[k] / SCALE + cx, q[k + 1] / SCALE, q[k + 2] / SCALE + cz]); out.tri(...(f ? [p[0], p[2], p[1]] : p), STONE); continue; } }
    (f ? [0, 2, 1] : [0, 1, 2]).forEach((k, m) => { const c = (nr * 3 + m) * 4; r.pos.set([q[k * 3], q[k * 3 + 1], q[k * 3 + 2]], c); r.nor.set([x / l * 127, y / l * 127, z / l * 127].map(Math.round), c); }); nr++;
  }
  if (nr < NR) for (const k of ['pos', 'nor']) r[k] = r[k].slice(0, nr * 12);
  const post = rgb(0x5d6468); for (const [x, z, y0, y1] of D.posts) if (y1 - y0 > 150 && y1 - y0 < 1500) out.box([x / 100, 0, z / 100], [1, 0], [0, 1], -.08, .08, y0 / 100 - .4, y1 / 100, -.08, .08, post, true);
  // surveyed entrances: position is real, the door itself is not
  const LEAF = [0x4a3526, 0x2f3b34, 0x6b2f28, 0x3c4650, 0x7a6a55, 0x22262a].map(rgb), glass = rgb(0x1a2226), stone = rgb(0x9a968e), white = rgb(0xd6d4cd), metal = rgb(0x6c7377);
  const shown = (face?.shown || []).map(k => wl.subarray(k * 8 + 1, k * 8 + 5)), onPhoto = (x, z) => shown.some(([ax, az, ex, ez]) => { const l = Math.hypot(ex - ax, ez - az), u = ((x - ax) * (ex - ax) + (z - az) * (ez - az)) / l; return u > 0 && u < l && Math.abs((x - ax) * (ez - az) - (z - az) * (ex - ax)) / l < 80; });
  for (const [x, z, nx, nz, y, bi] of D.doors) {
    if (onPhoto(x, z)) continue;                                                                                                    // the photo shows the real one
    const n = [nx / 1000, nz / 1000], t = [-n[1], n[0]], O = [x / 100, y / 100, z / 100], s = B[bi].s, big = s === 1 || s === 2, L = LEAF[(bi * 7 + (x & 7)) % 6], W = big ? .95 : .52;
    out.box(O, t, n, -W - .1, W + .1, -.6, 2.24, -.05, .06, big ? metal : white); out.box(O, t, n, -W, W, 0, 2.14, 0, .1, big ? glass : L);
    if (big) { for (const u of [-W, -.03, W - .06]) out.box(O, t, n, u, u + .06, 0, 2.14, 0, .14, metal); out.box(O, t, n, -1.3, 1.3, 2.42, 2.52, 0, 1.3, metal, true); }
    else { out.box(O, t, n, -.28, .28, 1.2, 1.9, 0, .115, glass); out.box(O, t, n, .36, .42, .95, 1.1, 0, .17, metal); if (bi % 3) out.box(O, t, n, -.85, .85, 2.4, 2.47, 0, .85, metal, true); }
    out.box(O, t, n, -W - .25, W + .25, -.6, .015, 0, .55, stone);
  }
  // surveyed garden and retaining walls
  const WALLC = [0x9b968b, 0x8a857a, 0xa8a399, 0x7d7a72].map(rgb);
  D.gw.flatMap((q, i) => more?.gw[i] ? more.gw[i].map(r => [i, r]) : [[i, q]]).forEach(([i, q]) => {
    const col = WALLC[i % 4], bot = q[0] / 100, R = []; for (let k = 1; k < q.length; k += 3) R.push([q[k] / 100, q[k + 2] / 100, q[k + 1] / 100]);
    let area = 0; for (let k = 0, j = R.length - 1; k < R.length; j = k++) area += R[j][0] * R[k][2] - R[k][0] * R[j][2]; if (area < 0) R.reverse();
    for (let k = 0, j = R.length - 1; k < R.length; j = k++) { const a = R[j], b = R[k]; out.quad([a[0], bot, a[2]], [a[0], a[1], a[2]], [b[0], b[1], b[2]], [b[0], bot, b[2]], col); }
    for (const [a, b, c] of ears(R)) out.tri(R[a], R[c], R[b], col);
  });
  // bridges: concrete edges and underside; railings on them and around the openings of underpasses. People and cars are stopped by a sheet, the bars are only for the eyes
  const concrete = rgb(0x9f9b92), steel = rgb(0x5f6a70), fence = [], posts = new Set(); for (const q of more?.quads || []) { const p = [0, 3, 6, 9].map(k => [q[k] / 100, q[k + 1] / 100, q[k + 2] / 100]); out.quad(...p, concrete); }
  const timber = rgb(0x7d6c58); for (const q of more?.wood || []) out.quad(...[0, 3, 6, 9].map(k => [q[k] / 100, q[k + 1] / 100, q[k + 2] / 100]), timber); for (const [x, z, y0, y1] of more?.piers || []) out.box([x / 100, 0, z / 100], [1, 0], [0, 1], -.1, .1, y0 / 100, y1 / 100, -.1, .1, timber, true);      // jetties
  for (const [ax, ay, az, bx, by, bz, kind] of more?.rails || []) {
    const a = [ax / 100, ay / 100, az / 100], b = [bx / 100, by / 100, bz / 100], up = (q, y) => [q[0], q[1] + y, q[2]], L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, foot = kind === 1 ? .13 : 0, k = 1 / L;
    if (foot) out.bar(up(a, -.02), up(b, -.02), .12, .3, concrete, k); for (const y of [foot + .28, foot + .62, foot + .98]) out.bar(up(a, y), up(b, y), y > foot + .9 ? .03 : .014, y > foot + .9 ? .05 : .03, steel, k); for (const q of [a, b]) if (!posts.has(q.join())) posts.add(q.join()) && out.box(q, [(b[0] - a[0]) * k, (b[2] - a[2]) * k], [-(b[2] - a[2]) * k, (b[0] - a[0]) * k], -.025, .025, -.1, foot + .98, -.025, .025, steel);
    for (const t of [[a, b, up(b, 1.05 + foot)], [a, up(b, 1.05 + foot), up(a, 1.05 + foot)]]) for (const q of t) fence.push(Math.round((q[0] - cx) * SCALE), Math.round(q[1] * SCALE), Math.round((q[2] - cz) * SCALE), 0);
  }
  const d = out.done(); for (const o of [w, r, d]) bend(o); const bm = Float32Array.from(out.m), bc = Float32Array.from(out.k), t = more?.trees ? D.trees.filter((v, i) => !more.trees.includes(i >> 2)) : D.trees.slice(), s = segs.slice(0, ns * 5), solid = weld([w.pos, r.pos, d.pos, fence]), hard = Float32Array.from(out.hard); for (const o of [w, r, d]) if (o.pos.length) sort(o);
  return [{ walls: w, roofs: r, garden: d, boxes: { m: bm, c: bc }, trees: t, reeds: D.reeds.slice(), segs: s, solid, hard, b: B.map(b => ({ p: b.p, s: b.s, f: b.f, g: b.g, h: b.h, o: b.o })), props: D.props }, [w.pos.buffer, w.f.buffer, w.s.buffer, r.pos.buffer, d.pos.buffer, d.col.buffer, bm.buffer, bc.buffer, t.buffer, s.buffer, solid.v.buffer, solid.i.buffer, hard.buffer]];
}

async function levels({ url }) { const d = await unpack(url); return [d, Object.values(d).filter(v => ArrayBuffer.isView(v)).map(v => v.buffer).filter((b, i, a) => a.indexOf(b) === i)]; }
async function terrain({ urls }) {
  const P = await Promise.all(urls.map(unpack)), D = P[0], { nx, nz } = D, s = new Int32Array(nx * nz), h = new Float32Array(nx * nz), d = new Int16Array(nx * nz); P.reduce((o, p) => (d.set(p.h, o), o + p.h.length), 0);
  for (let j = 0, o = 0; j < nz; j++) for (let i = 0; i < nx; i++, o++) { s[o] = d[o] + (i ? s[o - 1] : 0) + (j ? s[o - nx] : 0) - (i && j ? s[o - nx - 1] : 0); h[o] = s[o] / 100; }
  const far = Float32Array.from(D.far.length ? D.far : [], v => v / 10); return [{ nx, nz, cell: D.cell, h, far }, [h.buffer, far.buffer]];
}

// Two pictures with three distances each become one four-channel and one two-channel texture, with all smaller sizes.
function mips(a, n, k) {
  const out = [a]; while (n > 1) { const m = n >> 1, s = out.at(-1), d = new Uint8Array(m * m * k), w = n * k; for (let j = 0, o = 0; j < m; j++) for (let i = 0; i < m; i++) for (let c = 0; c < k; c++, o++) { const q = (j * w + i * k) * 2 + c; d[o] = s[q] + s[q + k] + s[q + w] + s[q + w + k] + 2 >> 2; } out.push(d); n = m; }
  return out;
}
async function masks({ urls, size }) {
  const [a, b] = await Promise.all(urls.map(async u => {
    const r = await fetch(u); if (!r.ok) throw Error(u + ' ' + r.status); const b = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), c = new OffscreenCanvas(b.width, b.height), x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(b, 0, 0); b.close(); return x.getImageData(0, 0, c.width, c.height).data;
  })), N = a.length / 4, n = Math.sqrt(N), A = new Uint8Array(N * 4), B = new Uint8Array(N * 2);
  for (let i = 0; i < N; i++) { A[i * 4] = a[i * 4]; A[i * 4 + 1] = a[i * 4 + 1]; A[i * 4 + 2] = a[i * 4 + 2]; A[i * 4 + 3] = b[i * 4]; B[i * 2] = b[i * 4 + 1]; B[i * 2 + 1] = b[i * 4 + 2]; }
  const fit = m => m.filter(d => d.length <= m[0].length * (size / n) ** 2), r = [fit(mips(A, n, 4)), fit(mips(B, n, 2))]; return [r, r.flat().map(m => m.buffer)];
}

// Noise for the clouds: 64 x 64 x 64 points that repeat without a seam. First value: big round shapes, second: fine cauliflower edges.
function noise3() {
  const N = 64, out = new Uint8Array(N ** 3 * 2), rnd = seed => () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const cells = (f, seed) => {                                 // 1 minus the distance to the nearest of f x f x f scattered points
    const r = rnd(seed), P = Float32Array.from({ length: f ** 3 * 3 }, r), S = N / f, a = new Float32Array(N ** 3);
    for (let z = 0, o = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, o++) {
      const X = x / S, Y = y / S, Z = z / S, i = X | 0, j = Y | 0, k = Z | 0; let m = 9;
      for (let c = k - 1; c <= k + 1; c++) for (let b = j - 1; b <= j + 1; b++) for (let d = i - 1; d <= i + 1; d++) { const q = (((c + f) % f * f + (b + f) % f) * f + (d + f) % f) * 3, u = d + P[q] - X, v = b + P[q + 1] - Y, w = c + P[q + 2] - Z, l = u * u + v * v + w * w; if (l < m) m = l; }
      a[o] = 1 - Math.min(1, Math.sqrt(m));
    } return a;
  }, soft = (f, seed) => {                                     // smooth random values
    const r = rnd(seed), P = Float32Array.from({ length: f ** 3 }, r), S = N / f, a = new Float32Array(N ** 3), e = t => t * t * (3 - 2 * t);
    for (let z = 0, o = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, o++) {
      const X = x / S, Y = y / S, Z = z / S, i = X | 0, j = Y | 0, k = Z | 0, u = e(X - i), v = e(Y - j), w = e(Z - k), g = (a, b, c) => P[((c % f) * f + b % f) * f + a % f];
      const l = (c) => { const p = g(i, j, c), q = g(i, j + 1, c); return (p + (g(i + 1, j, c) - p) * u) * (1 - v) + (q + (g(i + 1, j + 1, c) - q) * u) * v; }; a[o] = l(k) * (1 - w) + l(k + 1) * w;
    } return a;
  };
  const a = cells(4, 11), b = cells(8, 23), c = cells(16, 37), p = soft(4, 5), q = soft(8, 71), s = soft(16, 91);
  for (let i = 0; i < N ** 3; i++) { const w = a[i] * .6 + b[i] * .28 + c[i] * .12, n = p[i] * .55 + q[i] * .3 + s[i] * .15; out[i * 2] = Math.max(0, Math.min(1, (w * .72 + n * .5 - .32) * 1.55)) * 255; out[i * 2 + 1] = Math.max(0, Math.min(1, (b[i] * .55 + c[i] * .45 - .18) * 1.55)) * 255; }
  return [out, [out.buffer]];
}
onmessage = async e => { const { id, kind, ...a } = e.data; try { const [r, t] = await { geometry, terrain, levels, masks, noise3 }[kind](a); postMessage({ id, r }, t); } catch (x) { postMessage({ id, error: String(x.message || x) }); } };
