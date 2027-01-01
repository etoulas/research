// The map in pieces of 512 m. Shapes of all pieces stay in memory; sharp photos and ground masks only for the nearest ones.
import * as THREE from 'three';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { G, FAC } from './materials.js';
import { Terrain, Town } from './town.js';
import { OPEN, PLANS } from './interiors.js';
import { Levels } from './levels.js';
import { Passages } from './passages.js';
import { Lake } from './lake.js';

const STEP = 1.2e6;                                          // bytes sent to the graphics chip per frame at most while playing

// The ground in front of a building you can enter becomes an even slope. The survey has a step of 45 cm there, and on a grid of 2 m a step turns into waves.
function apron(w, { h, nx, nz, cell: c }, [[ax, az], [bx, bz], , [dx, dz]], fixed) {      // corners: the first wall is at the back
  const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, D = (dx - ax) * -uz + (dz - az) * ux, S = Math.sign(D), at = [];
  for (let j = Math.floor((Math.min(az, bz, dz) - 12 - w.z0) / c); j < (Math.max(az, bz, dz) + 12 - w.z0) / c; j++) for (let i = Math.floor((Math.min(ax, bx, dx) - 12 - w.x0) / c); i < (Math.max(ax, bx, dx) + 12 - w.x0) / c; i++) {
    const x = w.x0 + i * c - ax, z = w.z0 + j * c - az, u = x * ux + z * uz, v = (z * ux - x * uz) * S - Math.abs(D), k = j * nx + i; if (u > -2 && u < L + 2 && v > 1.6 && v < 9 && i > 0 && j > 0 && i < nx - 1 && j < nz - 1 && !fixed.has(k)) at.push(k);
  }
  for (let n = 0; n < 60; n++) for (const k of at) h[k] = (h[k - 1] + h[k + 1] + h[k - nx] + h[k + nx]) / 4; for (const k of at) h[k] = Math.round(h[k] * 100) / 100;
}

const CDN = import.meta.resolve('three/addons/libs/basis/'), url = f => new URL('data/' + f, document.baseURI).href, wait = ms => new Promise(r => setTimeout(r, ms));

class Pool {                                              // background threads that unpack map files
  constructor(n) { this.id = 0; this.open = new Map(); this.w = Array.from({ length: n }, () => { const k = new Worker(new URL('./chunk-worker.js', import.meta.url)); k.onmessage = ({ data: { id, r, error } }) => { const p = this.open.get(id); this.open.delete(id); error ? p[1](Error(error)) : p[0](r); }; k.onerror = e => { for (const p of this.open.values()) p[1](Error(e.message || 'worker failed')); this.open.clear(); }; return k; }); }
  run(kind, a) { return new Promise((ok, no) => { const id = this.id++; this.open.set(id, [ok, no]); this.w[id % this.w.length].postMessage({ id, kind, ...a }); }); }
}
async function again(fn, n = 4) { for (let i = 1; ; i++) try { return await fn(); } catch (e) { if (i >= n) throw e; await wait(400 * 2 ** i); } }

export class World {
  constructor(r, q) {                                    // sharp photos for the q.photos nearest pieces, ground masks for the q.masks nearest
    this.r = r; this.q = q; this.sets = [{ key: 'photo', n: q.photos, slots: Array(q.photos).fill(null), ch: 0 }, { key: 'mask', n: q.masks, slots: Array(q.masks).fill(null), ch: 1 }];
    this.pool = new Pool(2); this.at = { x: 0, z: 0 }; this.jobs = new Set(); this.onchunk = null; this.failed = 0; this.live = false;
    this.ktx = new KTX2Loader().setTranscoderPath(CDN).setWorkerLimit(2).detectSupport(r); if (this.ktx.workerConfig.dxtSupported) this.ktx.workerConfig.bptcSupported = false;   // same quality at half the memory
  }
  async open() {
    const { q } = this, pic = async (f, max) => { const t = await again(() => this.ktx.loadAsync(url(f))); while (t.mipmaps[0].width > max) t.mipmaps.shift(); const { width, height } = t.mipmaps[0]; t.image = { width, height }; t.colorSpace = THREE.NoColorSpace; t.anisotropy = q.aniso; t.needsUpdate = true; return t; };
    const [w, ter, lev, lake, over, far, small, face, pics] = await Promise.all([again(async () => { const q = await fetch(url('world.json')); if (!q.ok) throw Error('world.json ' + q.status); return q.json(); }), again(() => this.pool.run('terrain', { urls: [url('terrain_0.bin'), url('terrain_1.bin')] })), again(() => this.pool.run('levels', { url: url('levels.bin') })), again(() => this.pool.run('levels', { url: url('lake.bin') })), pic('over.ktx2', q.photoSize * 2), pic('far.ktx2', q.photoSize), q.extras ? again(() => this.pool.run('levels', { url: url('details.bin') })) : null, again(() => this.pool.run('levels', { url: url('facades.bin') })), q.extras ? pic('facades.ktx2', q.facades) : null]); this.small = small; this.facades(face, pics);
    this.w = w; w.inside = (x, z, m = 0) => x > w.x0 + m && x < w.x1 - m && z > w.z0 + m && z < w.z1 - m; w.W = w.x1 - w.x0; w.H = w.z1 - w.z0;
    this.c = []; for (let j = 0; j < w.nj; j++) for (let i = 0; i < w.ni; i++) this.c.push({ i, j, x: w.x0 + i * w.chunk, z: w.z0 + j * w.chunk, cx: w.x0 + (i + .5) * w.chunk, cz: w.z0 + (j + .5) * w.chunk, geo: 0, photo: 0, mask: 0 });      // 0 missing, 1 on its way, 2 there, 3 failed
    G.tOver.value = over; G.tFar.value = far; G.uMap.value.set(w.x0, w.z0, w.W, w.H); G.uChunk.value = w.chunk; G.uSoft.value = Math.log2(over.image.width / w.W * 8.8); G.uDetail.value = q.masks > 4 ? 420 : 190; G.uGrain.value = q.grain[0]; this.arrays(over.format); this.more = lev.chunks; lev.fixi.forEach((i, k) => { ter.h[i] = lev.fixh[k] / 100; }); for (const p of PLANS) apron(w, ter, p.corners, new Set(lev.fixi)); this.ter = new Terrain(w, ter, q, new Levels(lev, w), new Passages(lev, q)); this.town = new Town(w, q.fence); this.lake = new Lake(lake, w, this.ter, q); return w;
  }
  facades(f, pics) {                                       // walls measured in street images: a table for the shader, and under it where the windows are in the photos
    const N = 512, top = Math.ceil(f.tab.length / 64 / 16), rows = top + (pics ? f.mask.length / 2 / N : 0), d = new Uint8Array(N * rows * 2); d.set(f.tab); if (pics) d.set(f.mask, top * N * 2);
    const t = new THREE.DataTexture(d, N, rows, THREE.RGIntegerFormat, THREE.UnsignedByteType); t.internalFormat = 'RG8UI'; t.unpackAlignment = 1; t.needsUpdate = true; FAC.tFac.value = t; FAC.tPic.value = pics; FAC.uPics.value.set(pics ? 1 : 0, top, (rows - top) * 4); (f.posters || []).forEach((p, i) => FAC.uPost.value[i].set(...p)); if (!pics) for (const c of Object.values(f.chunks)) c.shown = []; this.face = { chunks: f.chunks, credits: f.credits, own: new Set(pics ? f.own : []) };      // own: shops whose sign is in a photo
  }
  arrays(format) {                                        // empty array textures; layers are filled one by one
    const { q } = this, sizes = n => { const m = []; for (; n >= 1; n >>= 1) m.push({ width: n, height: n, data: null }); return m; };
    const make = (t, n, aniso = 1) => { t.source.dataReady = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso; t.mipmaps = sizes(n); t.needsUpdate = true; this.r.initTexture(t); return t; };
    this.format = format; const data = (n, d, f) => Object.assign(new THREE.DataArrayTexture(null, n, n, d), { format: f }), P = q.photoSize, M = q.maskSize;
    G.tPhoto.value = make(format === THREE.RGBAFormat ? data(P, q.photos, THREE.RGBAFormat) : new THREE.CompressedArrayTexture(sizes(P), P, P, q.photos, format), P, q.aniso);
    G.tMa.value = make(data(M, q.masks, THREE.RGBAFormat), M); G.tMb.value = make(data(M, q.masks, THREE.RGFormat), M);
    this.idx = G.tIdx.value = new THREE.DataTexture(new Uint8Array(this.w.ni * this.w.nj * 2).fill(255), this.w.ni, this.w.nj, THREE.RGFormat); this.idx.unpackAlignment = 1; this.idx.needsUpdate = true;
  }
  async upload(tex, layer, levels) {                      // levels: [{ data, width }], sent in strips spread over several frames
    const gl = this.r.getContext(), s = this.r.state, T = gl.TEXTURE_2D_ARRAY, z = tex.isCompressedArrayTexture, cf = this.format === THREE.RGB_ETC1_Format ? THREE.RGB_ETC2_Format : this.format, f = tex.format === THREE.RGFormat ? gl.RG : gl.RGBA;
    for (let l = 0; l < levels.length; l++) {
      const { data, width: W } = levels[l], unit = z ? 4 : 1, rows = Math.max(1, Math.ceil(W / unit)), size = data.byteLength / rows, n = Math.max(1, Math.min(rows, Math.floor(STEP / size)));
      for (let y = 0; y < rows; y += n) {
        const k = Math.min(n, rows - y), part = data.subarray(y * size, (y + k) * size); this.sent = (this.sent || 0) + part.byteLength; if (this.live && this.sent > STEP) { await new Promise(requestAnimationFrame); this.sent = part.byteLength; }
        s.activeTexture(gl.TEXTURE0); s.bindTexture(T, this.r.properties.get(tex).__webglTexture);
        for (const [q, v] of [[gl.UNPACK_FLIP_Y_WEBGL, false], [gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false], [gl.UNPACK_ALIGNMENT, 1], [gl.UNPACK_ROW_LENGTH, 0], [gl.UNPACK_IMAGE_HEIGHT, 0], [gl.UNPACK_SKIP_PIXELS, 0], [gl.UNPACK_SKIP_ROWS, 0], [gl.UNPACK_SKIP_IMAGES, 0]]) s.pixelStorei(q, v);
        const h = Math.min(k * unit, W - y * unit); if (z) gl.compressedTexSubImage3D(T, l, 0, y * unit, layer, W, h, 1, cf, part); else gl.texSubImage3D(T, l, 0, y, layer, W, h, 1, f, gl.UNSIGNED_BYTE, part);
      }
    }
  }
  close() { for (const k of this.pool.w) k.terminate(); this.ktx.dispose(); }
  find(x, z) { const { w } = this, i = THREE.MathUtils.clamp(Math.floor((x - w.x0) / w.chunk), 0, w.ni - 1), j = THREE.MathUtils.clamp(Math.floor((z - w.z0) / w.chunk), 0, w.nj - 1); return this.c[j * w.ni + i]; }
  dist(c, p) { const S = this.w.chunk; return Math.hypot(Math.max(c.x - p.x, 0, p.x - c.x - S), Math.max(c.z - p.z, 0, p.z - c.z - S)) + Math.hypot(c.cx - p.x, c.cz - p.z) * .01; }
  wanted(set) { const d = c => this.dist(c, this.at) - (c[set.key] === 2 ? 60 : 0); return [...this.c].sort((a, b) => d(a) - d(b)).slice(0, set.n); }      // 60 m head start for what is already there
  job(p) { this.jobs.add(p); p.finally(() => { this.jobs.delete(p); this.pump(); }); }
  pump() {
    const busy = k => this.c.filter(c => c[k] === 1).length;
    for (const c of this.c.filter(c => c.geo === 0).sort((a, b) => this.dist(a, this.at) - this.dist(b, this.at)).slice(0, Math.max(0, 3 - busy('geo')))) { c.geo = 1; this.job(this.geometry(c)); }
    for (const s of this.sets) for (const c of this.wanted(s).filter(c => c[s.key] === 0).slice(0, Math.max(0, 2 - busy(s.key)))) { c[s.key] = 1; this.job(this.texture(c, s)); }
  }
  async geometry(c) {
    try { const d = await again(() => this.pool.run('geometry', { url: url(`c_${c.i}_${c.j}.bin`), cx: c.cx, cz: c.cz, open: OPEN, more: this.more[c.i + '_' + c.j], face: this.face?.chunks[c.i + '_' + c.j] })); c.meshes = this.town.add(d, c.cx, c.cz); this.onchunk(c, d); c.geo = 2; this.cull(); } catch (e) { console.error(e); c.geo = 3; this.failed++; }
  }
  async texture(c, s) {
    try {
      const n = `c_${c.i}_${c.j}`, { q } = this, data = s.key === 'photo' ? await again(() => this.ktx.loadAsync(url(n + '.ktx2'))) : await again(() => this.pool.run('masks', { urls: [url(n + '_a.webp'), url(n + '_b.webp')], size: q.maskSize }));
      const want = this.wanted(s); if (!want.includes(c)) { c[s.key] = 0; return; }                              // player has moved on meanwhile
      let l = s.slots.indexOf(null); if (l < 0) { const out = s.slots.filter(q => q[s.key] === 2 && !want.includes(q)).sort((a, b) => this.dist(b, this.at) - this.dist(a, this.at))[0]; if (!out) { c[s.key] = 0; return; } l = s.slots.indexOf(out); out[s.key] = 0; this.point(out, s, 255); }
      s.slots[l] = c; if (s.key === 'photo') { await this.upload(G.tPhoto.value, l, data.mipmaps.filter(m => m.width <= q.photoSize)); data.dispose(); }
      else { const m = data[0].findIndex(d => d.length <= 256 * 256 * 4); c.low = [data[0][m], data[1][m], Math.sqrt(data[0][m].length / 4)]; } if (s.key !== 'photo') for (const [t, a, k] of [[G.tMa.value, data[0], 4], [G.tMb.value, data[1], 2]]) await this.upload(t, l, a.map(d => ({ data: d, width: Math.sqrt(d.length / k) })));
      c[s.key] = 2; this.point(c, s, l);
    } catch (e) { console.error(e); c[s.key] = 3; this.failed++; s.slots.forEach((q, i) => { if (q === c) s.slots[i] = null; }); }
  }
  // what covers the ground here: metres inside the road, pavement, water, rail bed, building and other paved ground (negative outside), or null when that piece is not loaded
  what(x, z) {
    const c = this.find(x, z), L = c?.low; if (!L) return null; const [a, b, n] = L, S = this.w.chunk, i = THREE.MathUtils.clamp(Math.floor((x - c.x) / S * n), 0, n - 1), j = THREE.MathUtils.clamp(Math.floor((z - c.z) / S * n), 0, n - 1), o = j * n + i, m = v => (v - 128) / 32;
    return { road: m(a[o * 4]), walk: m(a[o * 4 + 1]), water: m(a[o * 4 + 2]), rail: m(a[o * 4 + 3]), house: m(b[o * 2]), paved: m(b[o * 2 + 1]) };
  }
  soft(x, z) { const g = this.what(x, z); return !!g && g.road < -.3 && g.walk < -.3 && g.paved < -.3 && g.water < 0 && g.house < 0; }      // meadow, garden or gravel
  point(c, s, l) { this.idx.image.data[(c.j * this.w.ni + c.i) * 2 + s.ch] = l; this.idx.needsUpdate = true; }          // tells the shaders where to look
  update(p) { if (this.c.every(c => c.geo > 1)) this.town.free(); if (Math.hypot(p.x - this.at.x, p.z - this.at.z) > 12) { this.at = { x: p.x, z: p.z }; this.pump(); this.cull(); } }
  rise(h, view) { if (Math.abs(h - (this.h || 0)) < 8 + h * .05 && Math.abs(view - (this.view || view)) < view * .2) return; this.h = h; this.view = view; this.cull(); }      // seen from h metres up, up to view metres
  cull() { const { h = 0, view = this.q.view } = this; for (const c of this.c) if (c.geo === 2) for (const m of c.meshes) m.show(Math.hypot(Math.max(0, Math.abs(m.X - this.at.x) - 64), Math.max(0, Math.abs(m.Z - this.at.z) - 64), h) < (m.name === 'garden' ? this.q.boxes : view)); }
  async near(x, z, R = 0, tex = false) {                 // resolves once everything within R metres is there
    this.at = { x, z }; this.pump(); this.cull(); const p = { x, z }; let n = 0;
    while (this.c.some(c => c.geo < 2 && this.dist(c, p) <= R + 4) || (tex && this.sets.some(s => this.wanted(s).some(c => c[s.key] < 2 && this.dist(c, p) <= R + 4)))) { if (!this.jobs.size) { this.pump(); await wait(20); if (n++ > 200) throw Error('map did not load'); } else await Promise.race(this.jobs); this.progress?.(); }
  }
  async settle() { while (this.c.some(c => c.geo < 2) || this.sets.some(s => this.wanted(s).some(c => c[s.key] < 2))) { this.pump(); if (this.jobs.size) await Promise.race(this.jobs); else await wait(10); } }
}
