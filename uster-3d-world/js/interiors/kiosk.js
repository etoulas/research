// The kiosk in the pavilion between the station square and the platforms. The outer walls are surveyed; everything inside, all products and all titles are invented.
import * as THREE from 'three';
import { HAIR, WEAR, POSE } from '../folk.js';

const WOOD = 0xb48c5c, DARK = 0x262c2f, TEAL = 0x1c6a66, METAL = 0xa3a9ac, PANEL = 0xf2eee5, STEEL = 0x4b5357, SANS = '"Helvetica Neue",Arial,sans-serif';
const rnd = i => { const v = Math.sin(i * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };

// ---- all pictures side by side in one square; the first corner stays white for everything that has just a colour
class Atlas {
  constructor(n) { const c = this.canvas = document.createElement('canvas'); c.width = c.height = n; const g = this.g = c.getContext('2d'); g.scale(n / 1024, n / 1024); g.fillStyle = '#fff'; g.fillRect(0, 0, 1024, 1024); this.x = 24; this.y = this.h = 0; }
  add(w, h, draw) {                                          // returns the place as [left, bottom, right, top]
    if (this.x + w > 1024) { this.x = 0; this.y += this.h; this.h = 0; } if (this.y + h > 1024) throw Error('kiosk pictures do not fit'); const { g, x, y } = this; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); draw(g, w, h); g.restore(); this.x += w; this.h = Math.max(this.h, h); return [(x + 1) / 1024, 1 - (y + h - 1) / 1024, (x + w - 1) / 1024, 1 - (y + 1) / 1024];
  }
}
const text = (g, t, x, y, px, col, w, font = '800', align = 'center') => { g.fillStyle = col; g.textAlign = align; g.textBaseline = 'middle'; g.font = `${font} ${px}px ${SANS}`; g.fillText(t, x, y, w); };
export const GOODS = [                                       // what you can buy: name, price in francs, how it looks in the hand
  { name: 'Coffee', price: 4.2, kind: 'cup' }, { name: 'Gipfeli', price: 1.6, kind: 'gipfel' }, { name: 'Sandwich', price: 7.5, kind: 'sandwich' }, { name: 'Mineral water', price: 3.5, kind: 'bottle' }, { name: 'Chocolate', price: 2.8, kind: 'bar' }, { name: 'Magazine', price: 6.9, kind: 'paper' }
];

const PACKS = [['Znüni', '#e8b53a', '#7a2d12'], ['Chnusper', '#c8372d', '#fff3da'], ['Paprika', '#e06a1f', '#fff'], ['Salzstängel', '#2f5f8f', '#f6e6b8'], ['Nussmix', '#6d4a2a', '#f4d58a'], ['Guetsli', '#f0dfb8', '#8c3b1e'], ['Müesli', '#4f8a4c', '#fff'], ['Zwieback', '#f4f0e4', '#20558a'], ['Bärentatzen', '#7b2f52', '#fbe3c0'], ['Tee', '#2e6b58', '#ecdca0'], ['Reiswaffel', '#dfe7ea', '#39717d'], ['Dörrobst', '#b04a2c', '#ffe9b0']];
const BARS = [['Schoggi', '#5a2c1b', '#f2cf8b'], ['Milch', '#7c4fa0', '#fff'], ['Haselnuss', '#2f6b3f', '#f3dfa8'], ['Orange', '#e07b1e', '#fff'], ['Minze', '#2c8c84', '#fff'], ['Nougat', '#b9893f', '#3b1d10'], ['Kaugummi', '#3a7fc4', '#fff'], ['Pastillen', '#cfd8dc', '#8a1f2b']];
const TITLES = [['BERGE', '#3f6e9c', '#dfe9f0'], ['Velo', '#d8452e', '#ffe9c9'], ['GARTEN', '#4e8a3f', '#f6f1c8'], ['Rätsel', '#f0c93a', '#26313a'], ['TECHNIK', '#20303c', '#7fd0e0'], ['Reisen', '#1f8c9a', '#fff4d8'], ['KÜCHE', '#b5413a', '#fff'], ['Sterne', '#1b1f4a', '#f7dd7a'], ['Wandern', '#6f8f3e', '#fff'], ['MUSIK', '#7a2f6e', '#ffd9ef'], ['Bahn', '#a32020', '#f2f2f2'], ['Tiere', '#c98a3a', '#33200f'], ['Kinder', '#e85f8a', '#fff'], ['Auto', '#474d52', '#ff7a45'], ['HOLZ', '#8a6238', '#f6e6c8'], ['Mode', '#d9c7d6', '#5a2140']];

function pictures(q) {                                       // 1024 pixels wide, half of that in the Fallback mode
  const a = new Atlas(q.near ? 1024 : 512), P = {};
  P.packs = PACKS.map(([t, bg, fg], i) => a.add(72, 96, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.globalAlpha = .22; g.beginPath(); g.arc(w * (.3 + rnd(i) * .4), h * .68, 25, 0, 7); g.fill(); g.globalAlpha = .9; for (let k = 0; k < 5; k++) { g.beginPath(); g.ellipse(w * (.25 + rnd(i * 9 + k) * .5), h * (.55 + rnd(i * 7 + k) * .3), 9, 6, rnd(k + i) * 3, 0, 7); g.globalAlpha = .35 + rnd(k) * .4; g.fill(); } g.globalAlpha = 1; text(g, t, w / 2, 24, 19, fg, w - 8); g.fillRect(8, 36, w - 16, 2); g.fillStyle = '#0002'; g.fillRect(0, 0, 3, h); g.fillRect(0, h - 4, w, 4); }));
  P.bars = BARS.map(([t, bg, fg]) => a.add(72, 30, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = '#fff3'; g.fillRect(0, 0, w, 6); text(g, t, w / 2, h / 2 + 2, 16, fg, w - 8); }));
  P.titles = TITLES.map(([t, bg, fg], i) => a.add(80, 106, (g, w, h) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h); const s = g.createLinearGradient(0, 30, 0, h); s.addColorStop(0, '#fff4'); s.addColorStop(1, '#0005'); g.fillStyle = s; g.fillRect(0, 28, w, h - 28); g.fillStyle = fg; g.globalAlpha = .55; if (i % 3 === 0) { g.beginPath(); g.moveTo(0, h); g.lineTo(26, 52); g.lineTo(44, 74); g.lineTo(60, 46); g.lineTo(w, h); g.fill(); } else if (i % 3 === 1) { g.beginPath(); g.arc(w / 2, 68, 21, 0, 7); g.fill(); } else for (let k = 0; k < 4; k++) g.fillRect(12 + k * 15, 88 - rnd(i + k) * 42, 10, 60); g.globalAlpha = 1; text(g, t, w / 2, 16, 23, fg, w - 8); g.fillStyle = '#fff'; g.fillRect(w - 20, h - 13, 16, 9); for (let k = 0; k < 3; k++) { g.fillStyle = fg; g.fillRect(6, 82 + k * 6, 22 + rnd(i * 3 + k) * 18, 2.5); }
  }));
  P.news = a.add(80, 106, (g, w, h) => { g.fillStyle = '#e9e6dc'; g.fillRect(0, 0, w, h); text(g, 'Perronpost', w / 2, 13, 17, '#1b1b1b', w - 8, '700'); g.fillStyle = '#777'; g.fillRect(6, 24, w - 12, 1.5); g.fillStyle = '#8d8f8c'; g.fillRect(6, 30, 42, 30); g.fillStyle = '#9b9a93'; for (let k = 0; k < 14; k++) { if (k < 6) g.fillRect(52, 31 + k * 5, 22, 2); g.fillRect(6 + (k % 2) * 35, 66 + (k >> 1) * 5, 31, 2); } });
  P.labels = [['Quelle', '#2f7fc0'], ['Zitro', '#c23a2e'], ['Eistee', '#d99a1f'], ['Apfel', '#5d9a35'], ['Cola', '#3a1512'], ['Holunder', '#8a5aa8']].map(([t, c]) => a.add(64, 30, (g, w, h) => { g.fillStyle = c; g.fillRect(0, 0, w, h); text(g, t, w / 2, h / 2 + 1, 15, '#fff', w - 6); }));
  P.till = a.add(96, 64, (g, w, h) => { g.fillStyle = '#12303a'; g.fillRect(0, 0, w, h); g.fillStyle = '#39c0a8'; g.fillRect(0, 0, w, 10); for (let k = 0; k < 9; k++) { g.fillStyle = ['#e8b53a', '#4c86b8', '#d85a4a'][k % 3]; g.fillRect(6 + k % 3 * 20, 16 + (k / 3 | 0) * 15, 17, 12); } g.fillStyle = '#dfe9ea'; for (let k = 0; k < 6; k++) g.fillRect(68, 17 + k * 7, 14 + rnd(k) * 9, 3); });
  P.poster = [['Kafi', 'frisch gemahlen', '#4a2a1b', '#f3d9a8'], ['Gipfeli', 'ofenwarm', '#e0a43a', '#4a230c'], ['Znüni', 'zum Mitnehmen', TEAL, '#fff']].map(([t, s, bg, fg]) => a.add(150, 106, (g, w, h) => { g.fillStyle = typeof bg === 'number' ? '#1c6a66' : bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.globalAlpha = .18; g.beginPath(); g.arc(w * .78, h * .62, 44, 0, 7); g.fill(); g.globalAlpha = 1; text(g, t, 12, 44, 38, fg, w - 24, '800', 'left'); text(g, s, 12, 76, 16, fg, w - 24, '500', 'left'); }));
  P.cold = a.add(420, 36, (g, w, h) => { g.fillStyle = '#0f5a8a'; g.fillRect(0, 0, w, h); text(g, 'Kalte Getränke', w / 2, h / 2 + 2, 25, '#fff', w); });
  P.menu = a.add(900, 104, (g, w, h) => { g.fillStyle = '#1d2427'; g.fillRect(0, 0, w, h); GOODS.forEach((o, i) => { const x = 24 + (i / 2 | 0) * 295, y = 32 + i % 2 * 42; text(g, ['Kaffee', 'Gipfeli', 'Sandwich', 'Mineralwasser', 'Schokolade', 'Zeitschrift'][i], x, y, 25, '#f4ecd8', 170, '600', 'left'); text(g, o.price.toFixed(2), x + 252, y, 25, '#f0b94a', 80, '700', 'right'); }); });
  P.tags = a.add(420, 12, (g, w, h) => { g.fillStyle = '#d9d6cd'; g.fillRect(0, 0, w, h); for (let x = 4; x < w; x += 35) { g.fillStyle = '#f5cf3c'; g.fillRect(x, 1, 24, 10); g.fillStyle = '#222'; g.fillRect(x + 3, 4, 14, 3); } });
  const row = (list, n, w, h) => a.add(w, h, (g, W, H) => { g.fillStyle = '#1a1c1d'; g.fillRect(0, 0, W, H); for (let i = 0; i < n; i++) { const [s0, t0, s1, t1] = list[(i / 2 | 0) * 5 % list.length], k = a.canvas.width; g.drawImage(a.canvas, s0 * k, (1 - t1) * k, (s1 - s0) * k, (t1 - t0) * k, i * W / n + 1, H * .12, W / n - 2, H * .88); } });
  P.rows = q.near ? null : [row(P.packs, 12, 480, 64), row(P.titles, 12, 480, 64), row([...P.packs].reverse(), 12, 480, 64)];
  P.texture = new THREE.CanvasTexture(a.canvas); P.texture.colorSpace = THREE.SRGBColorSpace; P.texture.anisotropy = q.aniso; return P;
}

// ---- small things, also for the hand; x, y, z is the middle of the bottom
export function gipfel(s, x, y, z, a, size = .15) {          // a crescent of six pieces, thick in the middle
  const C = Math.cos(a), S = Math.sin(a), ring = i => { const t = (i / 6 - .5) * 2.5, r = .075 * Math.cos(t * .95) * .42 + .008, X = Math.sin(t) * .5, Z = Math.cos(t) * .5 - .4; return [[0, 1], [.95, .3], [.6, -.75], [-.6, -.75], [-.95, .3]].map(([w, h]) => { const R = .5 + w * r / .15, px = Math.sin(t) * R * size, pz = (Math.cos(t) * R - .4) * size; return [x + px * C - pz * S, y + (h * r / .15 + r / .15 * .75) * size, z + px * S + pz * C]; }); };
  for (let i = 0; i < 6; i++) { const A = ring(i), B = ring(i + 1); for (let k = 0; k < 5; k++) { const m = (k + 1) % 5; s.quad(A[k], B[k], B[m], A[m], i % 2 ? 0xc07a2c : 0xd29140); } }
}
export function cup(s, x, y, z, k = 1) { s.tube(x, z, y, y + .1 * k, .027 * k, .037 * k, 12, 0xf4f1ea, { cap: false }); s.tube(x, z, y + .035 * k, y + .072 * k, .0305 * k, .0355 * k, 12, TEAL, { cap: false }); s.tube(x, z, y + .1 * k, y + .108 * k, .039 * k, .036 * k, 12, 0x2b1a12); }
export function bottle(s, x, y, z, col, pic, n = 8, k = 1) { s.tube(x, z, y, y + .15 * k, .032 * k, .032 * k, n, col, { cap: false }); s.tube(x, z, y + .15 * k, y + .2 * k, .032 * k, .012 * k, n, col, { cap: false }); s.tube(x, z, y + .2 * k, y + .225 * k, .014 * k, .014 * k, n, 0xf4f4f4); s.tube(x, z, y + .05 * k, y + .12 * k, .0328 * k, .0328 * k, n, 0xffffff, { cap: false, pic }); }

export const KIOSK = {
  name: 'Kiosk', at: [34.2, 34.1],                           // a point inside on the map
  corners: [[29.69, 24.15], [44.88, 36.44], [38.53, 44.1], [23.51, 31.62]],      // from the survey: first the wall along the platform, then clockwise
  ceil: 3, head: 2.3, band: 0x263238, frame: 0x1e2427, inside: 0xe6e1d6, tiles: [0x9c958a, 0xa29b90, 0x969085, 0x9f988c],
  // per wall: height of its top, and openings [from, to, bottom, top, parts, door]
  walls: [{ top: 3.99, open: [[4, 8.6, 1.62, 2.8, 3], [9.1, 13.7, 1.62, 2.8, 3]] }, { top: 3.52 }, { top: 3.52, open: [[.45, 8.96, .14, 2.72, 5], [9.0, 10.53, 0, 2.72, 1, true], [10.57, 19.08, .14, 2.72, 5]] }, { top: 3.99 }],
  lamps: [2.2, 5.9, 9.7, 13, 17.2].flatMap(u => [[u, 3], [u, 6.8]]), night: [[16, 2.6, 5], [7, 2.6, 11.2]],      // night: where street lamp lights shine after dark, one inside and one in front
  sign: ['Kkiosk Uster Bhf', { 0: 3102, 1: 3786, 2: -629, 3: 777, 4: 560, 7: -19, 8: 0 }],      // this shop sign moves here: place, direction, width and height as in world.json, plain font
  goods: GOODS, counter: [[12.9, 14.6, .4, 8.9], [14.6, 19.3, 7.4, 8.9]],      // where you can buy: areas, u and v from, to
  picture(q) { return (this.pics = pictures(q)).texture; },

  furnish(room) {
    const { shell, glass, body: s, simple, pics: P = this.pics } = room, thing = (u0, u1, y1, v0, v1) => room.block(u0, u1, 0, y1, v0, v1); let seed = 0;
    // slender columns under the open end of the roof, beside the footpath that crosses it; the survey shows the roof only
    for (const [u, v] of [[-4.9, .7], [-11.9, .7], [-6.6, 12.1], [-12.1, 12.1]]) { shell.tube(u, v, -1, 3.99, .075, .075, 8, STEEL, { cap: false }); room.block(u - .07, u + .07, -1, 4, v - .07, v + .07, false); }

    // a row of goods between a0 and a1 on a shelf at height y, seen from side f; w: position of the front edge, back: depth
    const at = (f, a0, a1, y0, y1, w0, w1, col, o) => f === 's' ? s.box(a0, a1, y0, y1, w1, w0, col, o) : f === 'k' ? s.box(a0, a1, y0, y1, w0, w1, col, o) : f === 'r' ? s.box(w1, w0, y0, y1, a0, a1, col, o) : s.box(w0, w1, y0, y1, a0, a1, col, o), inw = f => f === 's' || f === 'r' ? -1 : 1, behind = { s: 'k', k: 's', l: 'r', r: 'l' };
    const row = (f, a0, a1, y, w, dim, list = P.packs, W = .165, H = .235) => {
      if (simple) { for (let a = a0; a < a1 - .1; a += 1.7) { const b = Math.min(a1, a + 1.7); at(f, a, b, y, y + .3, w + inw(f) * .02, w + inw(f) * .25, 0x55504a, { skip: 'b' + behind[f], pic: { [f]: P.rows[seed++ % P.rows.length] }, dim }); } return; }
      let k = 0, left = 0; for (let a = a0 + .02; a + W < a1; a += W + .012) { if (left-- <= 0) { k = rnd(++seed) * list.length | 0; left = 1 + rnd(seed + .5) * 4 | 0; } if (rnd(++seed) < .06) continue; const h = H * (.85 + .3 * rnd(k + 40)), back = rnd(seed + .2) * .05; at(f, a, a + W, y, y + h, w + inw(f) * (.02 + back), w + inw(f) * (.12 + back), 0x8a7f70, { skip: 'b' + behind[f], pic: { [f]: list[k] }, dim }); }
    };
    const board = (f, a0, a1, y, w, depth, dim = 1) => at(f, a0, a1, y - .03, y, w, w + inw(f) * depth, PANEL, { skip: behind[f], dim, pic: undefined }), tag = (f, a0, a1, y, w) => { for (let a = a0; a < a1 - .05; a += 2) { const b = Math.min(a1, a + 2), [s0, t0, s1, t1] = P.tags; at(f, a, b, y - .034, y + .004, w - inw(f) * .004, w, PANEL, { skip: 'btlrks'.replace(f, ''), pic: { [f]: [s0, t0, s0 + (s1 - s0) * (b - a) / 2, t1] } }); } };

    // shelves below the windows to the platform
    thing(3.7, 13.6, 1.5, .24, .72); s.box(3.7, 13.6, 0, .1, .26, .68, DARK, { skip: 'bk' }); s.box(3.7, 13.6, .1, 1.47, .25, .29, 0xcfc8ba, { skip: 'btklr', dim: .55 }); s.box(3.66, 13.64, 1.47, 1.51, .25, .74, WOOD, { skip: 'k' }); for (let u = 3.7; u < 13.7; u += 1.98) s.box(u - .02, u + .02, .1, 1.47, .26, .71, PANEL, { skip: 'btk' });
    [.12, .57, 1.02].forEach((y, j) => { board('s', 3.7, 13.6, y, .7, .44, .75 + j * .1); tag('s', 3.7, 13.6, y, .7); row('s', 3.74, 13.58, y, .7, .62 + j * .16, j === 1 ? P.packs.slice(4) : P.packs); });

    // two islands
    for (const [v0, v1] of [[2.9, 3.7], [5.2, 6]]) {
      const m = (v0 + v1) / 2; thing(5.4, 11.6, 1.36, v0, v1); s.box(5.4, 11.6, 0, .1, v0 + .03, v1 - .03, DARK, { skip: 'bt' }); s.box(5.4, 11.6, .1, 1.33, m - .015, m + .015, 0xcfc8ba, { skip: 'btlr', dim: .6 }); s.box(5.36, 11.64, 1.32, 1.36, m - .13, m + .13, WOOD); for (const u of [5.41, 11.59]) s.box(u - .015, u + .015, .1, 1.33, v0 + .02, v1 - .02, PANEL, { skip: 'b' });
      for (const [f, w] of [['k', v0], ['s', v1]]) [.12, .52, .92].forEach((y, j) => { board(f, 5.42, 11.58, y, w, .38 - j * .03, .75 + j * .1); tag(f, 5.42, 11.58, y, w); if (j === 2) row(f, 5.45, 11.55, y, w, .95, P.bars, .15, .085); else row(f, 5.45, 11.55, y, w, .62 + j * .16); if (j === 2 && !simple) row(f, 5.45, 11.55, y + .1, w + inw(f) * .1, .95, P.bars, .15, .085); });
      for (const [f, u] of [['l', 5.39], ['r', 11.61]]) at(f, v0 + .1, v1 - .1, .45, 1.2, u + (f === 'l' ? -.004 : .004), u, 0xffffff, { skip: 'btlrks'.replace(f, ''), pic: { [f]: P.poster[v0 > 4 ? 2 : f === 'l' ? 0 : 1] } });
    }

    // fridge
    thing(.5, 3.3, 2.1, .24, .95); s.box(.5, 3.3, 0, .16, .25, .93, DARK, { skip: 'bk' }); s.box(.46, .52, 0, 2.1, .25, .95, DARK, { skip: 'k' }); s.box(3.28, 3.34, 0, 2.1, .25, .95, DARK, { skip: 'k' }); s.box(.46, 3.34, 2.1, 2.34, .25, .97, DARK, { skip: 'k', pic: { s: P.cold }, dim: 1.6 }); s.box(.52, 3.28, .16, 2.1, .25, .3, 0xeef4f6, { skip: 'btklr', dim: 2 }); s.box(.52, 3.28, 2.06, 2.1, .3, .93, 0xffffff, { skip: 'tkslr', dim: 4 });
    const DRINK = [0xb9d9e6, 0xc9a27a, 0xb8741f, 0xd7c25a, 0x2a1210, 0xc7a9d0]; for (let j = 0; j < 5; j++) { const y = .2 + j * .37; s.box(.52, 3.28, y - .02, y, .3, .86, 0xc9d2d5, { skip: 'k', dim: 1.6 }); if (simple) { for (let i = 0; i < 6; i++) s.box(.58 + i * .45, .98 + i * .45, y, y + .24, .5, .8, DRINK[(i + j) % 6], { skip: 'bk', dim: 1.4 }); continue; } for (let i = 0; i < 28; i++) { const k = ((i / 4 | 0) + j * 3) % 6; bottle(s, .6 + i * .0965, y, .78, DRINK[k], P.labels[k], 6, 1.3); } }
    for (let i = 0; i < 3; i++) { const a = .52 + i * .92, b = a + .92; glass.quad([a, .16, .95], [b, .16, .95], [b, 2.08, .95], [a, 2.08, .95], 0xffffff); for (const u of [a, b - .035]) s.box(u, u + .035, .16, 2.1, .93, .965, 0x3a4145, { skip: 'btk' }); s.box(b - .1, b - .075, .8, 1.4, .965, 1, METAL, { skip: 'k' }); }

    // magazines along the end wall, newspapers below
    thing(.24, .82, 1.9, 1.5, 6.7); s.box(.24, .82, 0, .3, 1.5, 6.7, DARK, { skip: 'bl' }); s.box(.24, .27, .3, 1.95, 1.5, 6.7, 0x4a3a2a, { skip: 'bl' }); for (const v of [1.5, 6.66]) s.box(.24, .8, .3, .5, v, v + .04, WOOD, { skip: 'bl' });
    for (let j = 0; j < 5; j++) { const u = .8 - j * .1, y = .32 + j * .32; s.box(u - .1, u, y - .05, y, 1.54, 6.66, WOOD, { skip: 'bl', dim: .8 }); if (simple) { for (let k = 0; k < 3; k++) s.quad([u - .02, y, 3.24 + k * 1.71], [u - .02, y, 1.53 + k * 1.71], [u - .11, y + .3, 1.53 + k * 1.71], [u - .11, y + .3, 3.24 + k * 1.71], 0xffffff, P.rows[1]); continue; } for (let i = 0; i < 21; i++) { const v = 1.6 + i * .24; if (rnd(i * 5 + j) < .05) continue; const b = u - .02 - rnd(i + j * 31) * .015; s.quad([b, y, v + .215], [b, y, v], [b - .09, y + .285, v], [b - .09, y + .285, v + .215], 0xffffff, P.titles[(i * 7 + j * 3) % 16]); } }
    for (const [i, u, y0, y1] of [[0, 1.05, 1.05, 1.75], [1, 2.75, 1.05, 1.75], [2, 4.45, 1.05, 1.75]]) s.box(.245, .25, y0 + 1.02, y1 + 1.02, u + .9, u + 1.95, 0xffffff, { skip: 'btlks', pic: { r: P.poster[i] } });
    for (let i = 0; i < 4; i++) { const u = 1.15 + i * .42; s.box(u, u + .3, 0, .05 + rnd(i + 3) * .1, 6.95, 7.35, 0xe5e1d5, { skip: 'b' }); s.quad([u, .06 + rnd(i + 3) * .1, 7.35], [u + .3, .06 + rnd(i + 3) * .1, 7.35], [u + .3, .06 + rnd(i + 3) * .1, 6.95], [u, .06 + rnd(i + 3) * .1, 6.95], 0xffffff, P.news); }

    // counter with till, Gipfeli and sweets; a low gate closes it off towards the window
    thing(14.6, 15.25, 1.04, .24, 7.4); thing(15.25, 19.28, 1.04, 7.1, 7.4); s.box(14.68, 15.22, 0, .1, .25, 7.36, DARK, { skip: 'bk' }); s.box(14.62, 15.24, .1, 1, .25, 7.38, TEAL, { skip: 'btk' }); for (let v = .7; v < 7.3; v += .55) s.box(14.605, 14.62, .16, .95, v, v + .03, 0x2f8a84, { skip: 'btr' }); s.box(14.54, 15.32, 1, 1.05, .25, 7.46, WOOD, { skip: 'k' }); s.box(15.24, 19.28, .1, 1, 7.14, 7.36, TEAL, { skip: 'btlr' }); s.box(15.32, 19.28, 1, 1.05, 7.06, 7.46, WOOD, { skip: 'lr' });
    s.box(14.86, 15.02, 1.05, 1.1, 4.3, 4.6, DARK, { skip: 'b' }); s.box(14.92, 14.95, 1.1, 1.2, 4.42, 4.48, DARK); s.box(14.9, 14.93, 1.17, 1.45, 4.23, 4.67, DARK, { pic: { r: P.till, l: P.till }, dim: 1.5 }); s.box(14.64, 14.76, 1.05, 1.09, 3.85, 4.03, 0x33393c, { skip: 'b' }); s.box(14.66, 14.72, 1.09, 1.093, 3.88, 4, 0x8fd0c0, { skip: 'b', dim: 1.5 });
    s.box(14.62, 15.2, 1.05, 1.08, 1.1, 3.1, METAL, { skip: 'b' }); s.box(14.62, 15.2, 1.47, 1.49, 1.1, 3.1, METAL); for (const v of [1.1, 3.08]) for (const u of [14.62, 15.18]) s.box(u, u + .02, 1.08, 1.47, v, v + .02, METAL, { skip: 'bt' }); glass.quad([14.62, 1.08, 1.1], [14.62, 1.08, 3.1], [14.62, 1.47, 3.1], [14.62, 1.47, 1.1], 0xffffff); for (const [v, a, b] of [[3.1, 14.62, 15.2], [1.1, 15.2, 14.62]]) glass.quad([a, 1.08, v], [b, 1.08, v], [b, 1.47, v], [a, 1.47, v], 0xffffff);
    for (let i = 0; i < (simple ? 5 : 16); i++) gipfel(s, 14.76 + (i % 2) * .2, 1.08, 1.24 + (i >> 1) * .15 * (simple ? 1.6 : 1), 1.2 + rnd(i) * .6, .17); for (let i = 0; i < (simple ? 2 : 7); i++) { const v = 2.5 + i * .085; s.box(14.7, 14.85, 1.08, 1.16, v, v + .055, 0xd8a45c, { skip: 'b' }); s.box(14.695, 14.855, 1.1, 1.115, v - .003, v + .058, 0x5f8f3a, { skip: 'bt' }); s.box(14.695, 14.855, 1.12, 1.135, v - .003, v + .058, 0xc9483a, { skip: 'bt' }); }
    for (let j = 0; j < 3; j++) { s.box(14.6 + j * .1, 14.7 + j * .1, 1.05, 1.09 + j * .07, 5.5, 6.7, DARK, { skip: 'b' }); if (!simple) for (let i = 0; i < 9; i++) s.box(14.61 + j * .1, 14.66 + j * .1, 1.09 + j * .07, 1.15 + j * .07, 5.53 + i * .13, 5.64 + i * .13, 0x8a7f70, { skip: 'b', pic: { l: P.bars[(i + j * 3) % 8] } }); }
    for (const v of [1.4, 6.1]) s.box(14.79, 14.81, 2.9, 3, v, v + .02, METAL, { skip: 'bt' }); room.block(14.62, 14.98, 2.18, 2.95, 1.12, 6.48, false); s.box(14.76, 14.84, 2.36, 2.92, 1.3, 6.3, DARK, { pic: { l: P.menu }, dim: 1.25 });

    // behind the counter: coffee machine, cups, shelf with goods
    thing(15.25, 19.28, .95, .24, .85); s.box(15.26, 19.28, 0, .9, .25, .82, 0xd9d2c4, { skip: 'btklr' }); s.box(15.26, 19.28, .9, .95, .25, .87, DARK, { skip: 'klr' }); s.box(16.6, 17.5, .95, 1.5, .3, .75, 0xc9ced1, { skip: 'bk' }); s.box(16.66, 17.44, 1.24, 1.44, .75, .756, 0x15191b, { skip: 'btklr' }); s.box(16.62, 17.48, .95, .99, .75, .86, 0x33393c, { skip: 'bk' }); for (const u of [16.85, 17.25]) { s.box(u - .05, u + .05, 1.16, 1.24, .75, .83, 0x2a2f31, { skip: 'k' }); for (let i = 0; i < 3; i++) s.box(u - .04 + i * .035, u - .02 + i * .035, 1.33, 1.35, .756, .76, [0x59d08a, 0xf0b94a, 0xe8e8e8][i], { skip: 'btklr', dim: 2.5 }); } cup(s, 17.25, .99, .8);
    for (let i = 0; i < 6; i++) { const u = 17.75 + i % 3 * .11, v = .5 + (i / 3 | 0) * .12; s.tube(u, v, .95, 1.2 + rnd(i) * .12, .036, .04, simple ? 5 : 9, 0xf4f1ea, { cap: !simple }); } s.box(15.6, 16.3, .95, 1.3, .3, .75, 0x33393c, { skip: 'bk' }); s.box(15.66, 16.1, 1.01, 1.24, .75, .755, 0x8a4a18, { skip: 'btklr', dim: 2.2 });
    s.box(18.86, 19.27, 0, .1, 1, 6.9, DARK, { skip: 'br' }); s.box(19.24, 19.27, .1, 2.3, 1, 6.9, 0xcfc8ba, { skip: 'btrks', dim: .8 }); thing(18.86, 19.28, 2.3, 1, 6.9); for (const v of [1, 3.94, 6.86]) s.box(18.87, 19.25, .1, 2.3, v, v + .04, PANEL, { skip: 'br' }); [.12, .56, 1, 1.44, 1.88].forEach((y, j) => { board('l', 1, 6.9, y, 18.88, .38, .7 + j * .1); row('l', 1.06, 6.84, y, 18.88, .65 + j * .1, j > 2 ? P.packs.slice(6) : P.packs); }); s.box(18.86, 19.27, 2.3, 2.33, 1, 6.9, WOOD, { skip: 'r' });

    // two high tables with stools by the window, a bin, a mat
    for (const u of [2.1, 4.8]) { s.tube(u, 8.35, 1.02, 1.05, .36, .36, simple ? 8 : 18, WOOD); s.tube(u, 8.35, .02, 1.02, .035, .035, 6, STEEL, { cap: false }); s.tube(u, 8.35, 0, .025, .24, .22, 12, STEEL); room.block(u - .25, u + .25, 0, 1.05, 8.1, 8.6); for (const k of [-.72, .72]) { s.tube(u + k, 8.35, .7, .75, .17, .17, simple ? 7 : 14, TEAL); s.tube(u + k, 8.35, .02, .7, .025, .025, 5, STEEL, { cap: false }); s.tube(u + k, 8.35, 0, .02, .19, .18, 10, STEEL); room.block(u + k - .14, u + k + .14, 0, .75, 8.21, 8.49); } }
    cup(s, 4.7, 1.05, 8.2); if (!simple) gipfel(s, 4.95, 1.05, 8.3, .4); s.tube(11.3, 9.05, 0, .72, .2, .22, 12, STEEL); s.tube(11.3, 9.05, .72, .725, .13, .13, 10, 0x0a0a0a); room.block(11.12, 11.48, 0, .72, 8.87, 9.23); s.box(8.95, 10.55, .001, .012, 7.9, 9.4, 0x3a3d3c, { skip: 'b' });
    for (const [u, , v] of this.people(simple)) room.block(u - .19, u + .19, 0, 1.75, v - .19, v + .19);
  },

  item(s, kind, P) {                                         // what you hold in your hand, about 10 cm, its middle at 0, 0, 0; what is eaten first comes last
    if (kind === 'cup') return cup(s, 0, -.055, 0, 1.05); if (kind === 'bottle') return bottle(s, 0, -.1, 0, 0xb9d9e6, P.labels[0], 12, 1);
    if (kind === 'gipfel') return gipfel(s, 0, -.02, .01, Math.PI, .19); if (kind === 'paper') { s.quad([-.09, -.06, .012], [.09, -.06, .012], [.09, .17, -.03], [-.09, .17, -.03], 0xffffff, P.titles[0], .9); s.quad([.09, -.06, .008], [-.09, -.06, .008], [-.09, .17, -.034], [.09, .17, -.034], 0xf0ece2); return; }
    const n = 6; for (let i = 0; i < n; i++) { const a = -.085 + i * .17 / n, b = a + .17 / n, half = i < 3; if (kind === 'bar') { const [s0, t0, s1, t1] = P.bars[0], f = i => s0 + (s1 - s0) * i / 3; s.box(a, half ? b : b - .003, -.012, half ? .012 : .008, -.03, .03, half ? 0x5a2c1b : 0x4a2415, half ? { pic: { s: [f(i), t0, f(i + 1), t1], t: [f(i), t0, f(i + 1), t1] } } : {}); } else { s.box(a, b, -.032, -.012, -.034, .034, 0xd8a45c); s.box(a, b, -.012, -.002, -.038, .038, 0x5f8f3a); s.box(a, b, -.002, .008, -.036, .036, 0xe8b9a0); s.box(a, b, .008, .032, -.034, .034, half && i < 2 ? 0xeeeae0 : 0xcf9750); } }
  },

  // ---- cashier and customers: place, direction (0 looks towards the square, 1,57 along the counter), colours of top, trousers, skin and hair
  people: simple => [[15.72, 0, 4.45, -1.57, .97, [TEAL, 0x24282b, 0xd9a582, 0x3a2416]], ...(simple ? [] : [[1.28, 0, 3.4, -1.57, 1, [0x8a6d3b, 0x2b3448, 0xe0b394, 0xb9b2a6]], [4.75, 0, 7.72, 0, .95, [0x7a2e2e, 0x39424e, 0xa8754f, 0x1c1511]]])],
  arrive(room) {
    const { people, props } = room.game, L = this.people(room.simple), m = room.crowd = people.folk.group(L.length, !room.simple); m.castShadow = false; L.forEach(([, , , , , col], i) => { const { aW, aV, aC, aD } = m.geometry.attributes; aC.array.set(col, i * 4); aD.array[i] = [HAIR.bun, HAIR.short + 8 * WEAR.coat, HAIR.long + 8 * WEAR.bag][i]; aW.array[i * 4 + 2] = i ? POSE.phone : POSE.walk; aV.array[i * 4 + 2] = i * 3; }); room.turn = L.map(p => p[3]); room.grp.add(m); this.pose(room, L);
    for (const [u, y, v] of this.night) { const [x, z] = room.out(u, v); props.lamps.push(new THREE.Vector3(x, room.floor + y, z)); }
  },
  pose(room, L = this.people(room.simple)) { const M = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0); L.forEach(([u, y, v, , s], i) => room.crowd.setMatrixAt(i, M.compose(new THREE.Vector3(u, y, v), q.setFromAxisAngle(Y, room.turn[i]), new THREE.Vector3(s, s, s)))); room.crowd.instanceMatrix.needsUpdate = true; },
  live(room, dt) {                                           // the cashier turns to you
    room.crowd.visible = room.close; if (!room.close) return; const { pos } = room.game.p, [u, v] = room.in(pos.x, pos.z), [cu, , cv, rest] = this.people(true)[0], d = Math.hypot(u - cu, v - cv), want = d < 6 && u > 0 && v > 0 && v < 9.8 ? Math.atan2(u - cu, v - cv) : rest, k = Math.atan2(Math.sin(want - room.turn[0]), Math.cos(want - room.turn[0])); if (Math.abs(k) < .01) return; room.turn[0] += k * Math.min(1, dt * 4); this.pose(room);
  }
};
