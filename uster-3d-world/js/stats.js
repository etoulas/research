// ?stats: frame rate and load on screen, a benchmark on a fixed route, and a run through all four modes.
import { MODES, probe, speed, automatic, learn, session, chip } from './quality.js';
import { panel, restart } from './settings.js';
import { SPOTS } from './map.js';

const $ = s => document.querySelector(s), num = (v, d = 0) => v == null ? '-' : v.toFixed(d).replace(/\B(?=(\d{3})+(?!\d))/g, ' ').replace('.', ','), mid = a => [...a].sort((x, y) => x - y)[a.length >> 1] ?? null;
const LEG = +new URLSearchParams(location.search).get('leg') || 5;      // seconds per place
// name, start, direction in degrees (0 east, 90 south), hour; then the height for the view from above, and the speed in m/s if it flies straight on
export const ROUTE = [['Station', ...SPOTS[0].slice(1, 3), 225, 11], ['Centre', ...SPOTS[4].slice(1, 3), 205, 11], ['Castle', ...SPOTS[7].slice(1, 3), 175, 11], ['Hegetsbergstr.', ...SPOTS[10].slice(1, 3), 230, 11], ['From above', 0, 0, 0, 11, 120], ['Station, night', ...SPOTS[0].slice(1, 3), 225, 22], ['Flight, 150 m', -420, 330, 322, 11, 150, 61]];

class Tour {                                                 // a mode like walking or driving: the camera runs along a line, by the clock and not by frames
  constructor(game) { this.game = game; } enter(leg) { this.leg = leg; this.t = 0; this.last = performance.now(); } leave() { }
  update() {
    const now = performance.now(), { p, cam, ter } = this.game, [, x, z, deg, , up, v] = this.leg; this.t += Math.min(.25, (now - this.last) / 1000); this.last = now; const { t } = this, a = deg * Math.PI / 180;
    if (v) { const d = v * t; p.pos.set(x + Math.cos(a) * d, up, z + Math.sin(a) * d); p.yaw = Math.atan2(-Math.cos(a), -Math.sin(a)); p.pitch = -.25; p.v = v; cam.position.copy(p.pos); cam.rotation.set(p.pitch, p.yaw, 0); return; }
    if (up) { const b = t * .12; p.pos.set(x, ter.walk(x, z), z); cam.position.set(x + Math.sin(b) * 170, p.pos.y + up, z + Math.cos(b) * 170); cam.lookAt(x, p.pos.y, z); return; }
    const d = 6.8 * t; p.pos.set(x + Math.cos(a) * d, 0, z + Math.sin(a) * d); p.pos.y = ter.walk(p.pos.x, p.pos.z); p.yaw = Math.atan2(-Math.cos(a), -Math.sin(a)) + Math.sin(t * 1.1) * .5; p.pitch = .03;
    cam.position.set(p.pos.x, p.pos.y + p.eye, p.pos.z); cam.rotation.set(p.pitch, p.yaw, 0);
  }
  ahead() { const [, , , deg, , , v = 0] = this.leg, a = deg * Math.PI / 180, { x, z } = this.game.p.pos; return { x: x + Math.cos(a) * v * 2.2, z: z + Math.sin(a) * v * 2.2 }; }      // loads ahead as in the helicopter
}

class Clock {                                                // time the graphics chip needs per frame; only some browsers tell
  constructor(gl) { this.gl = gl; this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.open = []; this.ms = []; }
  begin() { if (!this.ext || this.on || this.open.length > 6) return; const q = this.gl.createQuery(); this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q); this.on = q; }
  end() {
    const { gl, ext } = this; if (this.on) { gl.endQuery(ext.TIME_ELAPSED_EXT); this.open.push(this.on); this.on = null; }
    while (this.open.length && gl.getQueryParameter(this.open[0], gl.QUERY_RESULT_AVAILABLE)) { const q = this.open.shift(); if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) this.ms.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); } if (this.ms.length > 600) this.ms.splice(0, 300);
  }
}

export class Stats {
  constructor(game, usage) {
    this.game = game; this.usage = usage; this.gl = game.r.getContext(); this.gpu = new Clock(this.gl); this.tour = new Tour(game); this.show = new URLSearchParams(location.search).has('stats') || !!session.get('stats'); this.clear(); this.t = 0; this.busy = false;
    this.toggle = panel(game, $('#result'), [$('#resx')], () => { }); $('#sb').onclick = () => this.single(); $('#sa').onclick = () => this.all(); $('#sx').onclick = () => this.busy ? this.stop() : this.open(false);
    $('#perf').onclick = () => { game.settings.toggle(); this.open(!this.show); }; $('#copy').onclick = () => this.copy(); this.open(this.show); const old = session.get('result'); if (old) { session.set('result', null); this.result(old); }
  }
  open(on) { this.show = on; session.set('stats', on || null); $('#stats').hidden = !on; $('#perf').textContent = on ? 'Hide performance' : 'Show performance'; }
  clear() { this.dt = []; this.cpu = []; this.phy = []; this.calls = []; this.tris = []; this.gpu.ms = []; }
  // called by the frame loop: begin before and end after drawing, t0 is when the frame began
  begin() { if (this.show || this.busy) this.gpu.begin(); }
  end(raw, t0) {
    if (!this.show && !this.busy) return; this.gpu.end(); const { render: i } = this.game.r.info; if (raw < 1000) this.dt.push(raw); this.cpu.push(performance.now() - t0); this.phy.push(this.game.phys.ms); this.calls.push(i.calls); this.tris.push(i.triangles);
    if (!this.busy) for (const k of ['dt', 'cpu', 'phy', 'calls', 'tris']) if (this[k].length > 900) this[k].splice(0, 300); if ((this.t -= raw) < 0) { this.t = 500; this.draw(); }
  }
  sum() {                                                   // what the collected frames say
    const { dt } = this, all = dt.reduce((a, b) => a + b, 0), worst = [...dt].sort((a, b) => b - a).slice(0, Math.max(1, Math.round(dt.length / 100)));
    return { fps: dt.length / all * 1000 || 0, low: 1000 * worst.length / worst.reduce((a, b) => a + b, 0) || 0, cpu: mid(this.cpu), phy: mid(this.phy), phy99: [...this.phy].sort((a, b) => a - b)[this.phy.length * .99 | 0] ?? null, gpu: mid(this.gpu.ms), calls: Math.max(0, ...this.calls), tris: Math.max(0, ...this.tris) };
  }
  get size() { const { canvas } = this.gl; return `${canvas.width} × ${canvas.height}`; }
  draw() {
    const { game } = this, s = this.sum(), now = this.dt.slice(-60), fps = 1000 * now.length / now.reduce((a, b) => a + b, 0); if (!this.mem || this.n++ > 6) { this.mem = this.usage(game); this.n = 0; }
    $('#stats pre').textContent = [this.busy || `${MODES[game.choice.key].name}, ${this.size}${game.pace.level ? `, reduced by ${game.pace.level} of 5` : ''}`, `${num(fps)} fps, slowest 1 %: ${num(s.low)}`, `CPU ${num(s.cpu, 1)} ms, of that physics ${num(s.phy, 1)} ms${s.gpu == null ? '' : `, graphics ${num(s.gpu, 1)} ms`}`, `${num(this.calls.at(-1))} draw calls, ${num(this.tris.at(-1) / 1000)} 000 triangles`, `${num(this.mem.total)} MB textures and shapes`, chip(this.gl).slice(0, 60)].join('\n');
  }

  async bench() {                                            // 35 seconds; returns one row per place
    const { game } = this, { world, pace } = game, rows = []; this.busy = 'Benchmark'; game.loop(false);      // how often the screen can show a new picture, measured without drawing
    const hz = await new Promise(done => { const a = []; let l = 0; const f = t => { if (l) a.push(t - l); l = t; a.length < 40 ? requestAnimationFrame(f) : done(Math.round(1000 / mid(a))); }; requestAnimationFrame(f); }); game.loop(true);
    const wake = await navigator.wakeLock?.request('screen').catch(() => null), hour = game.sky.hour, at = [game.p.pos.x, game.p.pos.z, game.p.yaw]; pace.off = true; pace.set(0); this.halt = false;
    try {
      for (const [i, leg] of ROUTE.entries()) {
        this.busy = `Benchmark ${MODES[game.choice.key].name}: ${leg[0]}, ${i + 1} of ${ROUTE.length}`; this.draw(); where('at ' + leg[0]); await world.near(leg[1], leg[2], 200, true); game.place(leg[1], leg[2]); game.hour(leg[4]); game.use(this.tour, leg);
        await this.until(() => this.tour.t > .8); this.clear(); const t = this.tour.t; await this.until(() => this.tour.t > t + LEG); rows.push({ place: leg[0], ...this.sum() });
      }
    } finally { wake?.release(); this.busy = false; pace.off = false; pace.calm(); game.place(...at); game.hour(hour); this.clear(); }
    return { key: game.choice.key, rows, size: this.size, hz, mem: this.usage(game).total };
  }
  until(f) { return new Promise((done, stop) => { const g = () => this.halt ? stop(Error('stopped')) : f() ? done() : setTimeout(g, 30); g(); }); }
  async single() { if (this.busy) return; try { this.result(text([await this.bench()])); } catch (e) { if (!this.halt) throw e; } }
  all() { const { game } = this; if (this.busy) return; session.set('test', { modes: ['fallback', 'phone', 'laptop', 'high'], i: 0, done: [] }); restart(game); }
  stop() { this.halt = true; if (session.get('test')) { session.set('test', null); restart(this.game); } }
  async run() {                                              // one mode of "all modes", after the page has loaded
    try { next(await this.bench()); } catch (e) { if (this.halt) return; next({ key: this.game.choice.key, failed: e.message }); } restart(this.game);
  }
  result(t) { $('#result textarea').value = t; $('#copy').textContent = 'Copy'; this.toggle(); }
  async copy() { const a = $('#result textarea'); try { await navigator.clipboard.writeText(a.value); } catch { a.select(); document.execCommand('copy'); } $('#copy').textContent = 'Copied'; }
}

// The run through all modes lives in the session, because each mode is a new page: { modes, i, done, at: where it is, first: why the first try of this mode ended }
export function where(at) { const t = session.get('test'); if (t) session.set('test', { ...t, at }); }
export function stopped(why) {                               // the browser ended this mode: it gets a second try
  const t = session.get('test'); if (!t) return; const text = `${why} ${t.at || 'while loading'}`; if (t.first) next({ key: t.modes[t.i], failed: `${t.first}, second try: ${text}` }); else session.set('test', { ...t, at: null, first: text });
}
export function next(row) {                                  // stores a result and moves on; without modes left the text is shown after the reload
  const t = session.get('test'); if (!t) return; t.done.push({ ...row, first: t.first }); t.at = t.first = null; if (++t.i < t.modes.length) return session.set('test', t); session.set('test', null); learn(t.done); session.set('result', text(t.done));
}
function text(list) {
  const d = new Date(), two = v => String(v).padStart(2, '0'), a = automatic(), L = [`Grand Tour: Uster City, benchmark, ${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()} ${two(d.getHours())}:${two(d.getMinutes())}`, a.gpu, `Screen ${screen.width} × ${screen.height} at ${num(devicePixelRatio, 2)}, automatic mode ${MODES[a.key].name}, speed test ${num(probe(speed))}`, navigator.userAgent];
  for (const m of list) {
    L.push('', MODES[m.key].name + (m.failed ? ': stopped, ' + m.failed : `, ${m.size}, screen ${m.hz} Hz, ${num(m.mem)} MB textures and shapes${m.first ? ', second try after: ' + m.first : ''}`)); if (m.failed) continue; const row = c => c.map((v, i) => i ? String(v).padStart(9) : v.padEnd(15)).join('');
    L.push(row(['', 'fps', 'low 1 %', 'CPU ms', 'physics', 'phys 1 %', 'GPU ms', 'calls', '1000 tri']), ...m.rows.map(r => row([r.place, num(r.fps, 1), num(r.low, 1), num(r.cpu, 1), num(r.phy, 1), num(r.phy99, 1), num(r.gpu, 1), num(r.calls), num(r.tris / 1000)])));
  } return L.join('\n');
}
