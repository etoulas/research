// Pause menu with progress, more settings (weather, time, sound), and the photo mode.
import * as THREE from 'three';
import { panel } from './settings.js';
import { WEATHER } from './weather.js';
import { store } from './quality.js';

const $ = s => document.querySelector(s), el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };
export class Menu {
  constructor(game) {
    this.game = game; this.opt = Object.assign({ loud: .9, music: .5, mouse: 1, run: true, weather: 'auto' }, store.get('opt')); this.toggle = panel(game, $('#pause'), [$('#menub'), $('#pausex')], () => this.draw());
    const go = (id, f) => { $(id).onclick = () => { this.toggle(); f(); }; }; go('#pm', () => game.map.toggle()); go('#ps', () => game.settings.toggle()); go('#pp', () => game.photo.toggle()); go('#pt', () => game.play.taxi()); $('#pr').onclick = () => { game.music.tune(game.music.at + 1); this.draw(); }; go('#pc', () => { }); let sure = 0; $('#pn').onclick = e => { if (!sure++) { e.target.textContent = 'Really? This deletes your progress'; return; } game.play.reset(); game.fresh = true; sessionStorage.removeItem('uster.at'); game.first = true; location.reload(); };
    this.rows(); this.apply();
  }
  apply() { const { game, opt } = this; game.sound.level = opt.loud; game.sound.ac && game.sound.loud(opt.loud); game.music.level = opt.music; game.mouse = opt.mouse; game.weather.run = opt.run && !game.quiet; if (!game.quiet) { game.weather.auto = opt.weather === 'auto'; if (!game.weather.hold && opt.weather !== 'auto' && game.weather.kind !== opt.weather) game.weather.set(opt.weather); } store.set('opt', opt); }
  rows() {
    const { opt } = this, slider = (name, k, max = 1) => { const i = el('input'); i.type = 'range'; i.min = 0; i.max = max; i.step = .05; i.value = opt[k]; i.oninput = () => { opt[k] = +i.value; this.apply(); }; return el('label', '', el('span', '', name), i); }, choice = (name, k, list) => { const s = el('select'); for (const [v, t] of list) { const o = el('option', '', t); o.value = v; s.append(o); } s.value = String(opt[k]); s.onchange = () => { opt[k] = s.value === 'true' ? true : s.value === 'false' ? false : s.value; this.apply(); }; return el('label', '', el('span', '', name), s); };
    $('#more').replaceChildren(choice('Weather', 'weather', [['auto', 'Changes by itself'], ...Object.entries(WEATHER).map(([k, w]) => [k, w.name])]), choice('Time of day', 'run', [['true', 'Passes, a day takes about an hour'], ['false', 'Stands still']]), slider('Sound', 'loud'), slider('Music and radio', 'music'), slider('Mouse and touch', 'mouse', 2.5));
  }
  draw() {
    const L = this.game.play.list, bar = el('i'); bar.style.width = L.part + '%'; $('#pn').textContent = 'Start over'; $('#pr').textContent = `Radio: ${this.game.music.name}`; $('#pt').textContent = this.game.play.act_?.taxi ? 'End taxi shift' : 'Taxi shift (in a car)'; $('#prog').replaceChildren(el('h3', '', `${L.part} % of Uster`), el('div', 'bar', bar), el('ol', '', ...L.tasks.map(t => el('li', t.state, el('b', '', t.state === 'later' ? '···' : t.title), el('span', '', t.state === 'done' ? 'Done' : t.state === 'next' ? `See ${t.who}` : '')))), el('div', 'cols', el('div', '', el('h4', '', 'Races'), ...L.races.map(r => el('p', r.m ? 'm' + r.m.m : '', el('b', '', r.name), el('span', '', r.m ? r.m.t.toFixed(1).replace('.', ',') + ' s' : 'open')))), el('div', '', el('h4', '', 'So far'), el('p', '', el('b', '', 'Little bells'), el('span', '', `${L.bells[0]} of ${L.bells[1]}`)), ...L.numbers.map(([a, b]) => el('p', '', el('b', '', a), el('span', '', String(b)))))));
  }
}

// Photo mode: the world stands still, the camera flies, the mouse is free.
const LOOKS = [['Natural', 1, 1, ''], ['Warm', 1.12, 1.05, 'sepia(.22) saturate(1.15)'], ['Cool', .92, 1, 'hue-rotate(-8deg) saturate(.9)'], ['Black and white', 1, 1, 'grayscale(1) contrast(1.12)'], ['Old postcard', .8, 1.05, 'sepia(.55) contrast(.95)']];
const FOCUS = ['Sharp everywhere', 'Soft background', 'Very soft'];
export class Photo {
  constructor(game) {
    this.game = game; this.on = false; this.v = new THREE.Vector3(); this.k = 0; this.f = 1; this.fov = 50; this.freed = -1e4; const set = (id, names, f) => $(id).replaceChildren(...names.map((n, i) => { const b = el('button', '', n); b.onclick = () => f(i); return b; })); set('#phl', LOOKS.map(l => l[0]), i => this.style(i)); set('#phf', FOCUS, i => this.focus(i)); if (!game.post) $('#phf').style.display = 'none'; $('#phx').onclick = () => this.toggle(); $('#phs').onclick = () => { this.take = true; };
    $('#phb').addEventListener('click', e => { if (e.detail) document.activeElement.blur(); });      // or the space bar, which flies up, would press the button again
    addEventListener('wheel', e => { if (this.on) this.fov = THREE.MathUtils.clamp(this.fov + Math.sign(e.deltaY) * 3, 12, 95); }, { passive: true });
  }
  style(k) { this.k = k % LOOKS.length; $('#c').style.filter = LOOKS[this.k][3]; this.text(); }
  focus(f) { this.f = f % FOCUS.length; this.text(); }
  text() { [['#phl', this.k], ['#phf', this.f]].forEach(([id, n]) => [...$(id).children].forEach((b, i) => b.setAttribute('aria-pressed', i === n))); }
  escape() { if (document.pointerLockElement || performance.now() - this.freed < 600) return; this.toggle(); }      // the key that frees the mouse must not close the photo mode as well
  toggle() {
    const { game } = this, { cam, p, post } = game; if (!this.on && (!game.playing || game.play.scene)) return; this.on = !this.on; document.body.classList.toggle('photo', this.on); if (this.on) { this.at = cam.position.clone(); this.yaw = p.yaw; this.pitch = p.pitch; this.fov = cam.fov; this.style(0); game.input.release(); if (document.pointerLockElement) document.exitPointerLock(); }      // the mouse is free for the buttons, pulling the picture turns the camera
    else { if (!game.quiet) game.input.lock(); $('#c').style.filter = ''; p.yaw = this.yaw; p.pitch = this.pitch; if (post) post.dof = null; }
  }
  update(dt) {
    const { game } = this, { cam, p, input, phys, post } = game, a = input.axes, s = (input.run ? 14 : 4) * dt, S = Math.sin(p.yaw), C = Math.cos(p.yaw), f = a.fwd - input.stick.y, r = a.side + input.stick.x, up = (input.down('Space') ? 1 : 0) - (input.down('KeyQ') ? 1 : 0); this.v.set(this.at.x, this.at.y, this.at.z); this.at.x += (-S * Math.cos(p.pitch) * f + C * r) * s; this.at.z += (-C * Math.cos(p.pitch) * f - S * r) * s; this.at.y += (Math.sin(p.pitch) * f + up) * s;
    const g = game.ter.top(this.at.x, this.at.z, this.at.y); this.at.y = Math.max(g + .25, Math.min(g + 250, this.at.y)); const w = this.at.distanceTo(p.pos); if (w > 160) this.at.copy(this.v); cam.position.copy(this.at); cam.rotation.set(p.pitch, p.yaw, 0); if (Math.abs(cam.fov - this.fov) > .01) { cam.fov = this.fov; cam.updateProjectionMatrix(); } cam.updateMatrixWorld();
    if (post) { if (!this.f) post.dof = null; else { const d = cam.getWorldDirection(this.v), h = phys.ray(cam.position.x, cam.position.y, cam.position.z, d.x, d.y, d.z, 300), on = (x, y, z) => { const X = x - cam.position.x, Y = y - cam.position.y, Z = z - cam.position.z, t = X * d.x + Y * d.y + Z * d.z; return t > .8 && X * X + Y * Y + Z * Z - t * t < .8 ? t : 1e3; }, z = Math.min(h ? h.t : 120, on(p.pos.x, p.pos.y + 1.2, p.pos.z), ...game.people.p.map(q => q.e && !q.hide ? on(q.x, q.y + 1.2, q.z) : 1e3));      // people have no shape that a ray could hit
      this.z = this.z ? this.z + (z - this.z) * Math.min(1, dt * 6) : z; (post.dof ||= new THREE.Vector3()).set(this.z, this.f === 1 ? 5 : 14, this.f === 1 ? .010 : .020); } }
  }
  after() {                                                    // directly after drawing: the picture is still there
    if (!this.take) return; this.take = false; const src = $('#c'), c = document.createElement('canvas'); c.width = src.width; c.height = src.height; const x = c.getContext('2d'); x.filter = LOOKS[this.k][3] || 'none'; x.drawImage(src, 0, 0); this.game.sound.burst('highpass', 3500, .12, .05); c.toBlob(b => { const a = document.createElement('a'), d = new Date(), n = v => String(v).padStart(2, '0'); a.href = URL.createObjectURL(b); a.download = `uster-${d.getFullYear()}-${n(d.getMonth() + 1)}-${n(d.getDate())}-${n(d.getHours())}${n(d.getMinutes())}${n(d.getSeconds())}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); this.last = b.size; }); $('#flash').classList.remove('on'); void $('#flash').offsetWidth; $('#flash').classList.add('on');
  }
}
