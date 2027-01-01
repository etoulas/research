// The four device modes. Distances in metres, texture sizes in pixels. aniso, fine: samples per lookup for photos and for the ground's fine grain.
// autos, fineCars: kinds of cars and how finely they are built. fx: how many clouds of dust and smoke at once.
// extras: how far the small real things of details.js are seen, 1 is all the way. 0: they are not even loaded
// facades: width of the picture with the photos of facades, loaded together with the extras
// kinds, leaves, pics: kinds of trees, leaves on them, pictures for the distance (n x n directions, pixels of each).
// grass, meadow: tufts of grass close by and farther away, how many and how far they reach.
// rain: drops at once, birds: how many.
// env: size of the surroundings in reflections. text: sharpness of signs, 1 is 512 pixels per metre.
// fence: shadows of garden walls, 2 everywhere, 1 nearby only, 0 none. reeds: share of the tufts at the lake. sky: size of the picture of the clouds. detail: size of the pictures of surfaces.
// grain: how far the fine structure of the ground is drawn, and samples per lookup for all surfaces.
// post: steps of the picture pipeline (post.js): ao contact shadows (directions, steps), rays light in the air, ssr reflections on wet ground, bloom sizes of the glare, blur when driving fast, sharp.
export const MODES = {
  high: {
    name: 'High', note: 'For a computer with a graphics card', pixels: 5e6, msaa: true, aniso: 8, fine: 4, photos: 9, photoSize: 2048, masks: 9, maskSize: 1024, near: [60, 4096], wide: [240, 4096],
    grass: [42000, 20], meadow: [24000, 62], trees: 95, boxes: 330, cars: [70, 300], things: 1, extras: 1, facades: 2048, view: 9000, sharp: 110, under: 190, blocks: 190, coarse: 1500, people: 46, faces: 25, traffic: 26, lamps: 5, fence: 2, autos: 7, fineCars: 1, fx: 260, kinds: 4, leaves: 1.5, pics: [7, 160], env: 256, text: 1, rain: 7000, birds: 46, sky: [2048, 768], reeds: 1, detail: 512, grain: [150, 8], post: { ao: [3, 5], rays: 14, ssr: 26, bloom: 6, blur: 7, sharp: .16 }
  },
  laptop: {
    name: 'Laptop', note: 'For computers without a graphics card', pixels: 2.1e6, msaa: true, aniso: 4, fine: 2, photos: 9, photoSize: 2048, masks: 4, maskSize: 1024, near: [45, 2048], wide: [170, 2048],
    grass: [14000, 15], meadow: [9000, 46], trees: 72, boxes: 220, cars: [44, 250], things: .85, extras: .75, facades: 2048, view: 9000, sharp: 110, under: 190, blocks: 190, coarse: 420, people: 30, faces: 20, traffic: 20, lamps: 4, fence: 2, autos: 7, fineCars: 1, fx: 180, kinds: 4, leaves: 1.2, pics: [6, 128], env: 256, text: .75, rain: 4200, birds: 34, sky: [2048, 576], reeds: .8, detail: 512, grain: [150, 4], post: { ao: [2, 4], rays: 9, ssr: 16, bloom: 6, blur: 5, sharp: .18 }
  },
  phone: {
    name: 'Phone Pro', note: 'For recent phones and tablets with plenty of memory', pixels: 1.4e6, msaa: true, aniso: 4, fine: 1, photos: 4, photoSize: 2048, masks: 4, maskSize: 1024, near: [36, 1536], wide: [130, 1024],
    grass: [5400, 12], meadow: [3800, 32], trees: 46, boxes: 140, cars: [30, 170], things: .6, extras: 0, facades: 1024, view: 9000, sharp: 80, under: 110, blocks: 150, coarse: 270, people: 18, faces: 14, traffic: 12, lamps: 2, fence: 1, autos: 4, fineCars: .5, fx: 90, kinds: 3, leaves: 1, pics: [5, 96], env: 128, text: .5, rain: 2200, birds: 22, sky: [1024, 384], reeds: .5, detail: 256, grain: [70, 1], post: { bloom: 5 }
  },
  fallback: {
    name: 'Fallback', note: 'Runs almost everywhere, with a shorter view', pixels: .8e6, msaa: false, aniso: 2, fine: 1, photos: 4, photoSize: 1024, masks: 4, maskSize: 512, near: null, wide: [85, 1024],
    grass: null, meadow: null, trees: 22, boxes: 64, cars: [15, 100], things: .36, extras: 0, facades: 1024, view: 900, sharp: 40, under: 50, blocks: 90, coarse: 180, people: 8, faces: 8, traffic: 6, lamps: 1, fence: 0, autos: 3, fineCars: .5, fx: 40, kinds: 3, leaves: .8, pics: [5, 80], env: 128, text: .5, rain: 900, birds: 12, sky: [1024, 320], reeds: .3, detail: 256, grain: [60, 1], post: null
  }
};

// ---- small storage: 'uster.*' stays on the device, a session ends with the tab
const box = kind => ({
  get(k) { try { return JSON.parse(kind().getItem('uster.' + k)); } catch { return null; } },
  set(k, v) { try { if (v == null) kind().removeItem('uster.' + k); else kind().setItem('uster.' + k, JSON.stringify(v)); } catch { } }      // private windows may refuse
});
export const store = box(() => localStorage), session = box(() => sessionStorage);

// ---- which mode to start in
export async function choose(url = new URLSearchParams(location.search).get('q')) {      // returns { key, why, before }; why: url, test, crash, own, auto
  const died = await crashed(), test = session.get('test'); if (test) return { key: test.modes[test.i], why: 'test', died };       // stats.js runs through all modes
  if (MODES[url]) return { key: url, why: 'url' };
  if (died && died !== 'fallback') store.set('safe', died); const before = store.get('safe'); if (MODES[before]) return { key: 'fallback', why: 'crash', before };
  const own = store.get('mode'); if (MODES[own]) return { key: own, why: 'own' };
  return { key: automatic().key, why: 'auto' };
}
export function pick(key) { store.set('safe', null); store.set('auto', null); store.set('mode', key); }      // key null: automatic
// results of stats.js: from now on the automatic choice is the best mode that held 57 fps. The benchmark always draws the full resolution. While playing, the Governor below
// lowers it when needed, down to a third of the pixels, so 40 fps in the test are enough for Phone Pro: smooth and a little softer is better than Fallback, where the view ends after 900 m
const HOLD = { high: 57, laptop: 57, phone: 40 };
export function learn(list) {
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length, good = list.filter(m => !m.failed && mean(m.rows.map(r => r.fps)) >= (HOLD[m.key] || 0)).map(m => m.key);
  store.set('best', probe(c => c && { v: 2, key: Object.keys(MODES).find(k => good.includes(k)) || 'fallback', gpu: chip(c) })); store.set('auto', null);
}
export function probe(f) { const c = document.createElement('canvas').getContext('webgl2'); try { return f(c); } finally { c?.getExtension('WEBGL_lose_context')?.loseContext(); } }      // asks a small drawing area something and gives it back at once

export function automatic() {                                // { key, gpu, rate }, remembered for a month so that the choice does not flip
  const c = document.createElement('canvas'), gl = c.getContext('webgl2', { powerPreference: 'high-performance' }); if (!gl) return { key: 'fallback' };
  const gpu = chip(gl), old = store.get('auto'); let out = old && old.v === 3 && old.gpu === gpu && Date.now() - old.t < 30 * 864e5 && MODES[old.key] ? old : null;
  if (!out) {
    const { maxTouchPoints: mt, deviceMemory: mem = 8, userAgent: ua } = navigator, mobile = matchMedia('(pointer:coarse)').matches || /Android|iPhone|iPad/.test(ua) || /Macintosh/.test(ua) && mt > 1;
    const weak = /swiftshader|llvmpipe|software|basic render/i.test(gpu) || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 8192 || mem < (mobile ? 6 : 4), rate = weak || !mobile ? null : speed(gl), b = store.get('best'), best = b && (b.v === 2 || b.key !== 'fallback') ? b : null;      // Fallback from before version 2 was too strict
    out = { v: 3, key: best?.gpu === gpu && MODES[best.key] ? best.key : weak || rate !== null && rate < 400 ? 'fallback' : mobile ? 'phone' : 'laptop', gpu, rate, t: Date.now() }; store.set('auto', out);
  }
  gl.getExtension('WEBGL_lose_context')?.loseContext(); return out;
}
export function chip(gl) { const e = gl.getExtension('WEBGL_debug_renderer_info'); return String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); }
export function speed(gl) {                                  // rough speed of the graphics chip in billions of calculations per second, takes about 0,1 s
  const N = 256, c = gl.canvas; c.width = c.height = N; gl.viewport(0, 0, N, N); const p = gl.createProgram(); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);      // blended, because Apple chips skip pictures that the next one covers
  for (const [t, s] of [[gl.VERTEX_SHADER, 'void main(){gl_Position=vec4(vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.,0.,1.);}'], [gl.FRAGMENT_SHADER, 'precision highp float;uniform vec4 k;out vec4 o;void main(){vec4 v=gl_FragCoord*.001,w=v.yxwz;for(int i=0;i<64;i++){v=v*w+k;w=w*v+k;v=v*w+k;w=w*v+k;}o=v+w;}']]) { const h = gl.createShader(t); gl.shaderSource(h, '#version 300 es\n' + s); gl.compileShader(h); gl.attachShader(p, h); }
  gl.linkProgram(p); gl.useProgram(p); gl.uniform4f(gl.getUniformLocation(p, 'k'), -.31, .17, -.23, .29); const px = new Uint8Array(4), end = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); gl.drawArrays(gl.TRIANGLES, 0, 3); end();
  let best = 0; const t0 = performance.now(); for (let n = 1; performance.now() - t0 < 150;) { const t = performance.now(); for (let i = 0; i < n; i++) gl.drawArrays(gl.TRIANGLES, 0, 3); end(); const ms = Math.max(performance.now() - t, .5); best = Math.max(best, n * N * N * 256 * 8 / ms / 1e6); if (ms < 20) n *= 2; }
  return Math.round(best);
}

// ---- did the last visit end without being closed? A visible page leaves a mark; closing, reloading or hiding it takes the mark away
async function crashed() {
  const last = store.get('alive'); if (!last) return null; store.set('alive', null);
  try { if ((await navigator.locks.query()).held.some(l => l.name === last.id)) return null; } catch { }                          // still open in another window
  return last.key;
}
export function watch(key, onlost) {                         // onlost(hidden): the browser took the graphics memory away; returns what to call before leaving on purpose
  const id = 'uster-' + Math.random().toString(36).slice(2); let gone = false; navigator.locks?.request(id, () => new Promise(() => { })).catch(() => { });
  const off = () => { if (store.get('alive')?.id === id) store.set('alive', null); }, mark = () => document.hidden ? off() : store.set('alive', { id, key });
  document.addEventListener('visibilitychange', mark); addEventListener('pagehide', () => { gone = true; off(); }); addEventListener('pageshow', () => { gone = false; mark(); }); mark();
  document.querySelector('#c').addEventListener('webglcontextlost', e => { e.preventDefault(); if (!gone) onlost(document.hidden); }); return () => { gone = true; off(); };
}

// ---- adjusts the load to the frame rate while playing: the resolution first, then grass, near shadow and trees
export const STEPS = [{}, { scale: .85 }, { scale: .72 }, { scale: .6 }, { scale: .6, lawn: .5, half: true }, { scale: .55, lawn: 0, half: true, trees: .6 }];
export class Governor {
  constructor(apply, onslow) { this.apply = apply; this.onslow = onslow; this.level = 0; this.wait = 8; this.rest = 60; this.hold = 0; this.off = false; this.calm(); }
  set(l) { this.level = l; this.apply(STEPS[l]); this.skip(12); }
  skip(n = 40) { this.n = -n; this.ms = []; this.sum = 0; }                        // frames right after a change or a jump say nothing
  calm() { this.from = null; this.slow = this.good = 0; this.trial = false; this.skip(); }
  frame(ms) {
    if (this.off) return; if (ms > 250) return this.skip(); if (this.n++ < 0) return; this.ms.push(ms); this.sum += ms; if (this.sum < 1000) return;
    const a = this.ms.sort((x, y) => x - y).slice(0, Math.ceil(this.ms.length * .95)), m = a.reduce((x, y) => x + y, 0) / a.length, s = this.sum / 1000; this.ms = []; this.sum = 0; this.judge(m, s);      // without the slowest 5 %
  }
  judge(m, s) {
    if (this.hold > 0) { this.hold -= s; return; }
    if (m <= 18) {                                         // smooth, at 60 Hz fewer than one picture in eight is late: try the next better level now and then
      this.from = null; this.slow = 0; if ((this.good += s) > 4 && this.trial) this.trial = false;
      if (this.level && this.good > this.wait) { this.good = 0; this.trial = true; this.set(this.level - 1); } return;
    }
    this.good = 0; if (this.trial) { this.trial = false; this.wait = Math.min(this.wait * 2, 240); return this.set(this.level + 1); }      // that was too much
    if (!this.from) { if (++this.slow < 2) return; this.from = { level: this.level, m }; }
    if (this.level < STEPS.length - 1) return this.set(this.level + 1);
    if (m > .92 * this.from.m) this.set(this.from.level);                          // nothing helped, for example 30 fps in low power mode: keep the better picture
    this.from = null; this.slow = 0; this.hold = this.rest; this.rest *= 2; if (m > 40) this.onslow?.();
  }
}
