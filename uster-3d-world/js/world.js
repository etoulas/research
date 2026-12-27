// The map in pieces of 512 m. Shapes of all pieces stay in memory; sharp photos and ground masks only for the nearest ones.
import * as THREE from 'three';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { G } from './materials.js';
import { Terrain, townMeshes } from './town.js';

const CDN = import.meta.resolve('three/addons/libs/basis/'), url = f => new URL('data/' + f, document.baseURI).href, wait = ms => new Promise(r => setTimeout(r, ms));

class Pool {                                              // background threads that unpack map files
  constructor(n) { this.id = 0; this.open = new Map(); this.w = Array.from({ length: n }, () => { const k = new Worker(new URL('./chunk-worker.js', import.meta.url)); k.onmessage = ({ data: { id, r, error } }) => { const p = this.open.get(id); this.open.delete(id); error ? p[1](Error(error)) : p[0](r); }; k.onerror = e => { for (const p of this.open.values()) p[1](Error(e.message || 'worker failed')); this.open.clear(); }; return k; }); }
  run(kind, a) { return new Promise((ok, no) => { const id = this.id++; this.open.set(id, [ok, no]); this.w[id % this.w.length].postMessage({ id, kind, ...a }); }); }
}
async function again(fn, n = 4) { for (let i = 1; ; i++) try { return await fn(); } catch (e) { if (i >= n) throw e; await wait(400 * 2 ** i); } }

export class World {
  constructor(r, layers) {
    this.r = r; this.layers = Array(layers).fill(null); this.pool = new Pool(2); this.at = { x: 0, z: 0 }; this.jobs = new Set(); this.onchunk = null; this.failed = 0;
    this.ktx = new KTX2Loader().setTranscoderPath(CDN).setWorkerLimit(2).detectSupport(r); if (this.ktx.workerConfig.dxtSupported) this.ktx.workerConfig.bptcSupported = false;   // same quality at half the memory
  }
  async open() {
    const pic = async f => { const t = await again(() => this.ktx.loadAsync(url(f))); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; t.needsUpdate = true; return t; };
    const [w, ter, over, far] = await Promise.all([again(async () => { const q = await fetch(url('world.json')); if (!q.ok) throw Error('world.json ' + q.status); return q.json(); }), again(() => this.pool.run('terrain', { url: url('terrain.bin') })), pic('over.ktx2'), pic('far.ktx2')]);
    this.w = w; w.inside = (x, z, m = 0) => x > w.x0 + m && x < w.x1 - m && z > w.z0 + m && z < w.z1 - m; w.W = w.x1 - w.x0; w.H = w.z1 - w.z0;
    this.c = []; for (let j = 0; j < w.nj; j++) for (let i = 0; i < w.ni; i++) this.c.push({ i, j, x: w.x0 + i * w.chunk, z: w.z0 + j * w.chunk, cx: w.x0 + (i + .5) * w.chunk, cz: w.z0 + (j + .5) * w.chunk, geo: 0, tex: 0, layer: -1 });
    G.tOver.value = over; G.tFar.value = far; G.uMap.value.set(w.x0, w.z0, w.W, w.H); G.uChunk.value = w.chunk; this.arrays(over.format); this.ter = new Terrain(w, ter); return w;
  }
  arrays(format) {                                        // empty array textures; layers are filled one by one
    const N = this.layers.length, sizes = n => { const m = []; for (; n >= 1; n >>= 1) m.push({ width: n, height: n, data: null }); return m; }, make = (t, n) => { t.source.dataReady = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.mipmaps = sizes(n); t.needsUpdate = true; this.r.initTexture(t); return t; };
    this.format = format; const data = (n, f) => Object.assign(new THREE.DataArrayTexture(null, n, n, N), { format: f });
    G.tPhoto.value = make(format === THREE.RGBAFormat ? data(2048, THREE.RGBAFormat) : new THREE.CompressedArrayTexture(sizes(2048), 2048, 2048, N, format), 2048);
    G.tMa.value = make(data(1024, THREE.RGBAFormat), 1024); G.tMb.value = make(data(1024, THREE.RGFormat), 1024);
    this.idx = G.tIdx.value = new THREE.DataTexture(new Uint8Array(this.w.ni * this.w.nj).fill(255), this.w.ni, this.w.nj, THREE.RedFormat); this.idx.needsUpdate = true;
  }
  upload(tex, layer, levels) {                            // levels: [{ data, width }]
    const gl = this.r.getContext(), s = this.r.state, T = gl.TEXTURE_2D_ARRAY; s.activeTexture(gl.TEXTURE0); s.bindTexture(T, this.r.properties.get(tex).__webglTexture);
    for (const [k, v] of [[gl.UNPACK_FLIP_Y_WEBGL, false], [gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false], [gl.UNPACK_ALIGNMENT, 1], [gl.UNPACK_ROW_LENGTH, 0], [gl.UNPACK_IMAGE_HEIGHT, 0], [gl.UNPACK_SKIP_PIXELS, 0], [gl.UNPACK_SKIP_ROWS, 0], [gl.UNPACK_SKIP_IMAGES, 0]]) s.pixelStorei(k, v);
    const cf = this.format === THREE.RGB_ETC1_Format ? THREE.RGB_ETC2_Format : this.format, f = tex.format === THREE.RGFormat ? gl.RG : gl.RGBA;
    levels.forEach((m, l) => tex.isCompressedArrayTexture ? gl.compressedTexSubImage3D(T, l, 0, 0, layer, m.width, m.width, 1, cf, m.data) : gl.texSubImage3D(T, l, 0, 0, layer, m.width, m.width, 1, f, gl.UNSIGNED_BYTE, m.data));
  }
  find(x, z) { const { w } = this, i = THREE.MathUtils.clamp(Math.floor((x - w.x0) / w.chunk), 0, w.ni - 1), j = THREE.MathUtils.clamp(Math.floor((z - w.z0) / w.chunk), 0, w.nj - 1); return this.c[j * w.ni + i]; }
  dist(c, p) { const S = this.w.chunk; return Math.hypot(Math.max(c.x - p.x, 0, p.x - c.x - S), Math.max(c.z - p.z, 0, p.z - c.z - S)) + Math.hypot(c.cx - p.x, c.cz - p.z) * .01; }
  wanted() { return [...this.c].sort((a, b) => this.dist(a, this.at) - (a.layer >= 0 ? 60 : 0) - this.dist(b, this.at) + (b.layer >= 0 ? 60 : 0)).slice(0, this.layers.length); }
  job(p) { this.jobs.add(p); p.finally(() => { this.jobs.delete(p); this.pump(); }); }
  pump() {
    let g = 0, t = 0; for (const c of this.c) { if (c.geo === 1) g++; if (c.tex === 1) t++; }
    for (const c of this.c.filter(c => c.geo === 0).sort((a, b) => this.dist(a, this.at) - this.dist(b, this.at)).slice(0, Math.max(0, 3 - g))) { c.geo = 1; this.job(this.geometry(c)); }
    for (const c of this.wanted().filter(c => c.tex === 0).slice(0, Math.max(0, 2 - t))) { c.tex = 1; this.job(this.texture(c)); }
  }
  async geometry(c) {
    try { const d = await again(() => this.pool.run('geometry', { url: url(`c_${c.i}_${c.j}.bin`), cx: c.cx, cz: c.cz })); c.meshes = townMeshes(d, c.cx, c.cz); this.onchunk(c, d); c.geo = 2; this.cull(); } catch (e) { console.error(e); c.geo = 3; this.failed++; }
  }
  async texture(c) {
    try {
      const n = `c_${c.i}_${c.j}`, [p, [A, B]] = await Promise.all([again(() => this.ktx.loadAsync(url(n + '.ktx2'))), again(() => this.pool.run('masks', { urls: [url(n + '_a.webp'), url(n + '_b.webp')] }))]);
      const want = this.wanted(); if (!want.includes(c)) { c.tex = 0; return; }                              // player has moved on meanwhile
      let l = this.layers.indexOf(null); if (l < 0) { const out = this.layers.filter(q => !want.includes(q)).sort((a, b) => this.dist(b, this.at) - this.dist(a, this.at))[0]; if (!out) { c.tex = 0; return; } l = out.layer; out.layer = -1; out.tex = 0; this.idx.image.data[out.j * this.w.ni + out.i] = 255; }
      const lv = a => a.map(d => ({ data: d, width: Math.sqrt(d.length / (a === A ? 4 : 2)) })); this.upload(G.tPhoto.value, l, p.mipmaps); this.upload(G.tMa.value, l, lv(A)); this.upload(G.tMb.value, l, lv(B)); p.dispose();
      this.layers[l] = c; c.layer = l; c.tex = 2; this.idx.image.data[c.j * this.w.ni + c.i] = l; this.idx.needsUpdate = true;
    } catch (e) { console.error(e); c.tex = 3; this.failed++; }
  }
  update(p) { if (Math.hypot(p.x - this.at.x, p.z - this.at.z) > 12) { this.at = { x: p.x, z: p.z }; this.pump(); this.cull(); } }
  cull() { for (const c of this.c) if (c.geo === 2) for (const m of c.meshes) if (m.name === 'detail') m.visible = this.dist(c, this.at) < 330; }      // balconies, doors, garden walls
  async near(x, z, R = 0, tex = false) {                 // resolves once everything within R metres is there
    this.at = { x, z }; this.pump(); this.cull(); const p = { x, z }; let n = 0;
    while (this.c.some(c => c.geo < 2 && this.dist(c, p) <= R + 4) || (tex && this.wanted().some(c => c.tex < 2 && this.dist(c, p) <= R + 4))) { if (!this.jobs.size) { this.pump(); await wait(20); if (n++ > 200) throw Error('map did not load'); } else await Promise.race(this.jobs); this.progress?.(); }
  }
  async settle() { while (this.c.some(c => c.geo < 2) || this.wanted().some(c => c.tex < 2)) { this.pump(); if (this.jobs.size) await Promise.race(this.jobs); else await wait(10); } }
}
