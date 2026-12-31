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
  ['Herracher', 1325, 1140, 1360, 1230], ['Nossikon', 720, 1140, 689, 1089], ['Niederuster', -1150, 712, -1050, 690], ['Seeweg', -1800, 735, -2030, 860], ['Harbour', -2045, 880, -2085, 940], ['Strandbad', -1978, 1052, -2030, 1100],
  ['Hospital helipad', 474, -307, 467, -311, { heli: 0, y: 28.9 }], ['Stadthaus helicopter', 111, 272, 105, 265, { heli: 1 }], ['Kiosk', 28.8, 40.8, 35.4, 32.6], ['Station underpass', 15.3, -12.5, 17, 12, { y: -3.88 }]];

export function mark(c, x, y, r) {                            // where a helicopter stands
  c.fillStyle = '#1d5fa8'; c.strokeStyle = '#fff'; c.lineWidth = r / 4; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.stroke(); c.font = `800 ${r * 1.3}px Archivo,Arial`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff'; c.fillText('H', x, y + r * .08); c.textBaseline = 'alphabetic';
}
export class TownMap {
  constructor(game, onPick) {                                                  // onPick(x, z) or onPick(spot)
    const { w, limits: { x0, x1, z0, z1 } } = game; this.game = game; this.k = .65;                                      // pixels per metre
    this.canvas = document.createElement('canvas'); this.canvas.width = w.W * this.k; this.canvas.height = w.H * this.k; this.c = this.canvas.getContext('2d'); this.streets();
    this.view = { x: x0 - 20, z: z0 - 20, s: Math.max(x1 - x0, z1 - z0) + 40 };                                          // square cut-out shown on the big map
    this.toggle = panel(game, $('#map'), [$('#mapb'), $('#mapx')], () => this.draw()); let late = 0; $('#big').onclick = e => { const q = this.at(e); if (!q) return; if (game.quiet) { this.toggle(); onPick(...q); return; } clearTimeout(late); if (e.detail > 1) { this.toggle(); onPick(...q); return; } late = setTimeout(() => { const { play } = game, w = play.way; play.way = w && Math.hypot(w[0] - q[0], w[1] - q[1]) < 25 ? null : q; game.sound.sting('map'); this.draw(); }, 240); };
    $('#spots').replaceChildren(...SPOTS.map(s => { const b = document.createElement('button'); b.textContent = s[0]; b.onclick = () => { this.toggle(); onPick(s); }; return b; }));
  }
  streets() {
    const { c, k, canvas, game: { w } } = this; c.fillStyle = '#3f5a3a'; c.fillRect(0, 0, canvas.width, canvas.height); c.setTransform(k, 0, 0, k, -w.x0 * k, -w.z0 * k); c.lineCap = c.lineJoin = 'round';
    { const v = w.lake.v; c.fillStyle = '#5f93b8'; c.beginPath(); for (let i = 0; i < w.lake.i.length; i += 3) { for (const m of [0, 1, 2]) { const k = w.lake.i[i + m] * 2; m ? c.lineTo(v[k] / 10, v[k + 1] / 10) : c.moveTo(v[k] / 10, v[k + 1] / 10); } c.closePath(); } c.fill(); c.strokeStyle = '#5f93b8'; c.lineWidth = 1.5; c.stroke(); }
    const line = (P, W, col) => { c.strokeStyle = col; c.lineWidth = W; c.beginPath(); for (const q of P) c.lineTo(q[0], q[1]); c.stroke(); };
    for (const [cls, , wd, p] of w.roads) if (MINOR.test(cls)) line(pairs(p), 1.5, '#9aa58e'); else line(pairs(p), wd + 3, '#2a3234');
    for (const [cls, , wd, p] of w.roads) if (!MINOR.test(cls)) line(pairs(p), wd, /second|tert/.test(cls) ? '#f6e3a1' : '#e8e8e2');
    for (const [p] of w.piers) line(pairs(p), 1.5, '#8b7a63');
    for (const q of w.rails) line(triples(q), 2.4, '#1b1f22');
  }
  buildings(list) {
    const { c } = this; for (const b of list) { c.fillStyle = b.f ? '#d98a5c' : '#b7b2a6'; c.beginPath(); for (const ring of b.p) { pairs(ring, 100).forEach((q, i) => i ? c.lineTo(...q) : c.moveTo(...q)); c.closePath(); } c.fill('evenodd'); }
  }
  at(e) {                                                                      // click position in map metres
    const b = e.target.getBoundingClientRect(), s = Math.min(b.width, b.height), u = (e.clientX - b.left - (b.width - s) / 2) / s, v = (e.clientY - b.top - (b.height - s) / 2) / s; if (u < 0 || v < 0 || u > 1 || v > 1) return null;
    const { x0, x1, z0, z1 } = this.game.limits, { view } = this; return [MathUtils.clamp(view.x + u * view.s, x0, x1), MathUtils.clamp(view.z + v * view.s, z0, z1)];
  }
  draw() {
    const c = $('#big').getContext('2d'), { view, k, game: { w, p } } = this, K = 1600 / view.s, H = this.game.helis.places.map(([x, z]) => [(x - view.x) * K, (z - view.z) * K]), on = (x, z) => [(x - view.x) * K, (z - view.z) * K], done = [];
    c.fillStyle = '#10161b'; c.fillRect(0, 0, 1600, 1600); c.drawImage(this.canvas, (view.x - w.x0) * k, (view.z - w.z0) * k, view.s * k, view.s * k, 0, 0, 1600, 1600); c.font = '700 24px Archivo,Arial'; c.textAlign = 'center';
    for (const s of SPOTS) {
      const [x, y] = on(s[1], s[2]); if (done.some(d => Math.abs(d[0] - x) < 170 && Math.abs(d[1] - y) < 34)) continue; done.push([x, y]);
      c.lineWidth = 6; c.strokeStyle = '#10161b'; c.strokeText(s[0], x, y - 12); c.fillStyle = '#fff'; c.fillText(s[0], x, y - 12); if (!H.some(h => Math.hypot(h[0] - x, h[1] - y) < 16)) { c.beginPath(); c.arc(x, y, 7, 0, 7); c.fill(); }
    } for (const h of H) mark(c, ...h, 15);
    const { play } = this.game, L = play.gps.path, dot = (x, z, col, text, r = 15) => { const [a, b] = on(x, z); c.fillStyle = col; c.strokeStyle = '#fff'; c.lineWidth = 4; c.beginPath(); c.arc(a, b, r, 0, 7); c.fill(); c.stroke(); c.fillStyle = '#10161b'; c.font = `800 ${r * 1.25}px Archivo,Arial`; c.textBaseline = 'middle'; c.fillText(text, a, b + 1); c.textBaseline = 'alphabetic'; };
    if (play.on) { if (play.way) { const w = play.gps.find(p.pos.x, p.pos.z, ...play.way); c.strokeStyle = '#ffc13d'; c.lineWidth = 8; c.beginPath(); for (const q of w.P) c.lineTo(...on(...q)); c.stroke(); dot(...play.way, '#ff5a5f', '×'); } else if (L) { c.strokeStyle = '#ffc13d'; c.lineWidth = 8; c.beginPath(); for (const q of L.P) c.lineTo(...on(...q)); c.stroke(); } for (const r of RACES) dot(...r.at, '#6fd0ff', 'R'); for (const b of play.marks.bells) if (b.got) dot(b.x, b.z, '#e0a83a', '', 7); if (play.next && !play.busy) dot(...play.next.at, '#ffb52e', CAST[play.next.who].name[0], 18); }
    const [x, y] = on(p.pos.x, p.pos.z); c.fillStyle = '#d8232a'; c.strokeStyle = '#fff'; c.lineWidth = 4; c.beginPath(); c.arc(x, y, 12, 0, 7); c.fill(); c.stroke();
  }
}
