// The town drawn as a map: used by the round mini map and by the full-screen map with places to jump to.
import { RACES, CAST } from './story.js';
import { MathUtils } from 'three';
import { pairs, triples } from './town.js';
import { panel } from './settings.js';

const $ = s => document.querySelector(s), MINOR = /foot|path|steps/;
// name, where to stand, what to look at; heli: number of the helicopter that comes back there, y: height of the roof or of the floor below ground
export const SPOTS = [
  ['Station square', 42, 54, -10, 5], ['Platforms', 47, 23, -60, -62], ['Old station', 102, 54, 81, 18], ['Illuster', -62, 72, -120, 92], ['Stadthaus', 96, 318, 95, 250],
  ['Stadtpark', -190, 330, -150, 362], ['Reformed church', -130, 585, -74, 555], ['Uster castle', 48, 632, 7, 593], ['St. Andreas', 350, 170, 399, 128], ['Hospital', 400, -335, 470, -290],
  ['Hegetsbergstrasse', 1150, 46, 1000, -110], ['Oberuster', 985, 604, 1040, 650], ['Hallenbad Buchholz', 560, -985, 611, -1023], ['Winikon', 200, -1290, 150, -1200],
  ['Hospital helipad', 474, -307, 467, -311, { heli: 0, y: 28.9 }], ['Stadthaus helicopter', 111, 272, 105, 265, { heli: 1 }], ['Kiosk', 28.8, 40.8, 35.4, 32.6], ['Station underpass', 15.3, -12.5, 17, 12, { y: -3.88 }],
  ['Niederuster', -1345, 766, -1300, 795], ['Nossikon', 733, 1147, 680, 1120], ['Herracher', 1361, 1242, 1397, 1311], ['Seeweg', -1819, 731, -1900, 780], ['Harbour', -2059, 863, -2090, 880], ['Seerestaurant', -2041, 851, -2034, 868], ['Strandbad', -1990, 1057, -2027, 1074]];

export function mark(c, x, y, r) {                            // where a helicopter stands
  c.fillStyle = '#1d5fa8'; c.strokeStyle = '#fff'; c.lineWidth = r / 4; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.stroke(); c.font = `800 ${r * 1.3}px Archivo,Arial`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff'; c.fillText('H', x, y + r * .08); c.textBaseline = 'alphabetic';
}
export class TownMap {
  constructor(game, onPick) {                                                  // onPick(x, z) or onPick(spot)
    const { w, limits: { x0, x1, z0, z1 } } = game; this.game = game; this.k = game.q.text < 1 ? .6 : .8;                      // pixels per metre, fewer where memory is short
    this.canvas = document.createElement('canvas'); this.canvas.width = w.W * this.k; this.canvas.height = w.H * this.k; this.c = this.canvas.getContext('2d'); this.streets();
    const big = $('#big'), W = big.width = 1600, H = big.height = Math.round(1600 * (z1 - z0 + 40) / (x1 - x0 + 40)); this.all = { x: x0 - 20, z: z0 - 20, s: x1 - x0 + 40, r: H / W }; this.view = { ...this.all }; this.hands(big);      // view: cut-out shown on the big map, s metres wide, r: height by width
    this.toggle = panel(game, $('#map'), [$('#mapb'), $('#mapx')], () => this.draw()); let late = 0; $('#big').onclick = e => { if (this.moved) return; const q = this.at(e); if (!q) return; if (game.quiet) { this.toggle(); onPick(...q); return; } clearTimeout(late); if (e.detail > 1) { this.toggle(); onPick(...q); return; } late = setTimeout(() => { const { play } = game, w = play.way; play.way = w && Math.hypot(w[0] - q[0], w[1] - q[1]) < 25 ? null : q; game.sound.sting('map'); this.draw(); }, 240); };
    $('#spots').replaceChildren(...SPOTS.map(s => { const b = document.createElement('button'); b.textContent = s[0]; b.onclick = () => { this.toggle(); onPick(s); }; return b; }));
  }
  streets() {
    const { c, k, canvas, game: { w } } = this; c.fillStyle = '#3f5a3a'; c.fillRect(0, 0, canvas.width, canvas.height); c.setTransform(k, 0, 0, k, -w.x0 * k, -w.z0 * k); c.lineCap = c.lineJoin = 'round';
    c.fillStyle = '#3d7899'; c.strokeStyle = '#cfd8bd'; c.lineWidth = 3; c.beginPath(); for (const p of w.lake.p) { pairs(p).forEach((q, i) => i ? c.lineTo(...q) : c.moveTo(...q)); c.closePath(); } c.fill('evenodd'); c.stroke(); c.fillStyle = '#c9b28c'; for (const d of this.game.ter.levels.d.decks || []) if (d.n === 'jetty') { c.beginPath(); pairs(d.p, 100).forEach((q, i) => i ? c.lineTo(...q) : c.moveTo(...q)); c.fill(); }
    const line = (P, W, col) => { c.strokeStyle = col; c.lineWidth = W; c.beginPath(); for (const q of P) c.lineTo(q[0], q[1]); c.stroke(); };
    for (const [cls, , wd, p] of w.roads) if (MINOR.test(cls)) line(pairs(p), 1.5, '#9aa58e'); else line(pairs(p), wd + 3, '#2a3234');
    for (const [cls, , wd, p] of w.roads) if (!MINOR.test(cls)) line(pairs(p), wd, /second|tert/.test(cls) ? '#f6e3a1' : '#e8e8e2');
    for (const q of w.rails) line(triples(q), 2.4, '#1b1f22');
  }
  buildings(list) {
    const { c } = this; for (const b of list) { c.fillStyle = b.f ? '#d98a5c' : '#b7b2a6'; c.beginPath(); for (const ring of b.p) { pairs(ring, 100).forEach((q, i) => i ? c.lineTo(...q) : c.moveTo(...q)); c.closePath(); } c.fill('evenodd'); }
  }
  at(e) {                                                                      // click position in map metres
    const q = this.on(e), { x0, x1, z0, z1 } = this.game.limits, { view } = this; if (q[0] < view.x || q[1] < view.z || q[0] > view.x + view.s || q[1] > view.z + view.s * view.r) return null; return [MathUtils.clamp(q[0], x0, x1), MathUtils.clamp(q[1], z0, z1)];
  }
  on(e) { const { view } = this, b = $('#big').getBoundingClientRect(), k = Math.min(b.width, b.height / view.r); return [view.x + (e.clientX - b.left - (b.width - k) / 2) / k * view.s, view.z + (e.clientY - b.top - (b.height - k * view.r) / 2) / k * view.s, k]; }      // also outside the picture; k: its width on the screen
  look(x, z, s) { const { all, view } = this, S = view.s = MathUtils.clamp(s, 420, all.s); view.x = MathUtils.clamp(x, all.x, all.x + all.s - S); view.z = MathUtils.clamp(z, all.z, all.z + (all.s - S) * all.r); if (!this.due) this.due = requestAnimationFrame(() => { this.due = 0; this.draw(); }); }
  zoom(k, e) { const { view } = this, [x, z] = e ? this.on(e) : [view.x + view.s / 2, view.z + view.s * view.r / 2], s = MathUtils.clamp(view.s * k, 420, this.all.s), q = s / view.s; this.look(x - (x - view.x) * q, z - (z - view.z) * q, s); }      // what is under the pointer stays there
  hands(big) {                                                                 // drag with the mouse or one finger, zoom with the wheel or two fingers
    const P = new Map(); let gap = 0; big.addEventListener('wheel', e => { e.preventDefault(); this.zoom(Math.exp(MathUtils.clamp(e.deltaY, -120, 120) * .0022), e); }, { passive: false });
    big.addEventListener('pointerdown', e => { if (!P.size) this.moved = false; P.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY, x: e.clientX, y: e.clientY }); try { big.setPointerCapture(e.pointerId); } catch { } gap = 0; });
    big.addEventListener('pointermove', e => {
      const o = P.get(e.pointerId); if (!o) return; const dx = e.clientX - o.clientX, dy = e.clientY - o.clientY; if (P.size === 1 && !this.moved && Math.hypot(e.clientX - o.x, e.clientY - o.y) < 7) return; this.moved = true; o.clientX = e.clientX; o.clientY = e.clientY; const { view } = this, k = this.on(e)[2]; this.look(view.x - dx / k * view.s / P.size, view.z - dy / k * view.s / P.size, view.s);
      if (P.size === 2) { const [a, b] = [...P.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); if (gap) this.zoom(gap / d, { clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2 }); gap = d; }
    }); for (const k of ['pointerup', 'pointercancel']) big.addEventListener(k, e => { P.delete(e.pointerId); gap = 0; }); $('#mapin').onclick = () => this.zoom(.6); $('#mapout').onclick = () => this.zoom(1 / .6);
  }
  draw() {
    const c = $('#big').getContext('2d'), { view, k, game: { w, p } } = this, K = 1600 / view.s, H = this.game.helis.places.map(([x, z]) => [(x - view.x) * K, (z - view.z) * K]), on = (x, z) => [(x - view.x) * K, (z - view.z) * K], done = [];
    c.fillStyle = '#10161b'; c.fillRect(0, 0, 1600, 1600); c.drawImage(this.canvas, (view.x - w.x0) * k, (view.z - w.z0) * k, view.s * k, view.s * view.r * k, 0, 0, 1600, 1600 * view.r); c.font = '700 24px Archivo,Arial'; c.textAlign = 'center';
    for (const s of SPOTS) {
      const [x, y] = on(s[1], s[2]); if (done.some(d => Math.abs(d[0] - x) < 170 && Math.abs(d[1] - y) < 34)) continue; done.push([x, y]);
      c.lineWidth = 6; c.strokeStyle = '#10161b'; c.strokeText(s[0], x, y - 12); c.fillStyle = '#fff'; c.fillText(s[0], x, y - 12); if (!H.some(h => Math.hypot(h[0] - x, h[1] - y) < 16)) { c.beginPath(); c.arc(x, y, 7, 0, 7); c.fill(); }
    } for (const h of H) mark(c, ...h, 15);
    const { play } = this.game, L = play.gps.path, dot = (x, z, col, text, r = 15) => { const [a, b] = on(x, z); c.fillStyle = col; c.strokeStyle = '#fff'; c.lineWidth = 4; c.beginPath(); c.arc(a, b, r, 0, 7); c.fill(); c.stroke(); c.fillStyle = '#10161b'; c.font = `800 ${r * 1.25}px Archivo,Arial`; c.textBaseline = 'middle'; c.fillText(text, a, b + 1); c.textBaseline = 'alphabetic'; };
    if (play.on) { if (play.way) { const w = play.gps.find(p.pos.x, p.pos.z, ...play.way); c.strokeStyle = '#ffc13d'; c.lineWidth = 8; c.beginPath(); for (const q of w.P) c.lineTo(...on(...q)); c.stroke(); dot(...play.way, '#ff5a5f', '×'); } else if (L) { c.strokeStyle = '#ffc13d'; c.lineWidth = 8; c.beginPath(); for (const q of L.P) c.lineTo(...on(...q)); c.stroke(); } for (const r of RACES) dot(...r.at, '#6fd0ff', 'R'); for (const b of play.marks.bells) if (b.got) dot(b.x, b.z, '#e0a83a', '', 7); if (play.next && !play.busy) dot(...play.next.at, '#ffb52e', CAST[play.next.who].name[0], 18); }
    const [x, y] = on(p.pos.x, p.pos.z); c.fillStyle = '#d8232a'; c.strokeStyle = '#fff'; c.lineWidth = 4; c.beginPath(); c.arc(x, y, 12, 0, 7); c.fill(); c.stroke();
  }
}
