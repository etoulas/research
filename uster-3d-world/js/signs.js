// Swiss traffic signs, drawn here. All of them share one picture, so that every sign on the map is the same shape. A field shows .96 m x .96 m.
import { canvasTex } from './town.js';

export const COLS = 5; const RED = '#c8102e', BLUE = '#0b4ea2', WHITE = '#f4f4f2', BLACK = '#151515', YELLOW = '#f5b400', TAU = Math.PI * 2;
const poly = (c, p, f) => { c.beginPath(); p.forEach(([x, y]) => c.lineTo(x, y)); c.closePath(); c.fillStyle = f; c.fill(); };
const disc = (c, r, f, x = 0, y = 0) => { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = f; c.fill(); };
const line = (c, p, w, f) => { c.beginPath(); p.forEach(([x, y]) => c.lineTo(x, y)); c.lineWidth = w; c.strokeStyle = f; c.stroke(); };
const text = (c, t, s, f, y = 0) => { c.fillStyle = f; c.font = `700 ${s}px "Helvetica Neue",Arial,sans-serif`; c.fillText(t, 0, y + s * .04); };
const square = (c, f, w = 30, h = w) => { c.fillStyle = WHITE; c.fillRect(-w, -h, w * 2, h * 2); c.fillStyle = f; c.fillRect(-w + 1.8, -h + 1.8, w * 2 - 3.6, h * 2 - 3.6); };
const warn = (c, draw) => { poly(c, [[0, -42], [47, 38], [-47, 38]], RED); poly(c, [[0, -26], [33, 30], [-33, 30]], WHITE); c.save(); c.translate(0, 12); draw(c); c.restore(); };
const ban = (c, draw) => { disc(c, 31, RED); disc(c, 24, WHITE); draw?.(c); }, order = (c, draw) => { disc(c, 31, WHITE); disc(c, 29.5, BLUE); draw(c); }, limit = v => c => ban(c, () => text(c, v, v > 99 ? 24 : 31, BLACK));
const man = (c, f, k = 1) => { c.save(); c.scale(k, k); disc(c, 3.6, f, 0, -15); line(c, [[0, -11], [0, 2]], 6, f); line(c, [[-7, -1], [-3, -9], [4, -8], [8, -1]], 2.6, f); line(c, [[-8, 16], [-3, 8], [0, 1], [4, 8], [8, 16]], 3.4, f); c.restore(); };
const bike = (c, f) => { for (const x of [-8, 8]) { c.beginPath(); c.arc(x, 5, 5.6, 0, TAU); c.lineWidth = 1.8; c.strokeStyle = f; c.stroke(); } line(c, [[-8, 5], [-3, -4], [5, -4], [8, 5]], 1.8, f); line(c, [[5, -4], [4, -8], [8, -8]], 1.8, f); line(c, [[-3, -4], [0, 5], [5, -4]], 1.8, f); };
const arrow = (c, f) => { line(c, [[0, 15], [0, -6]], 6, f); poly(c, [[0, -18], [10, -4], [-10, -4]], f); }, car = (c, f, x) => { c.fillStyle = f; c.fillRect(x - 6.5, -3, 13, 8); c.fillRect(x - 4.5, -8, 9, 6); c.fillRect(x - 6, 4, 3, 4); c.fillRect(x + 3, 4, 3, 4); };
const DRAW = [                                               // same order as TILES in tools/build_details.py
  c => { poly(c, [[0, 42], [47, -38], [-47, -38]], RED); poly(c, [[0, 24], [31, -29], [-31, -29]], WHITE); },
  c => { const o = r => Array.from({ length: 8 }, (_, i) => [Math.cos((i + .5) * TAU / 8) * r, Math.sin((i + .5) * TAU / 8) * r]); poly(c, o(34), WHITE); poly(c, o(32), RED); text(c, 'STOP', 20, WHITE); },
  c => { const o = r => [[0, -r], [r, 0], [0, r], [-r, 0]]; poly(c, o(38), BLACK); poly(c, o(36.5), WHITE); poly(c, o(26), YELLOW); },
  c => { square(c, BLUE); poly(c, [[0, -24], [25, 22], [-25, 22]], WHITE); c.save(); c.translate(0, 5); man(c, BLACK, .85); c.restore(); for (const x of [-14, -7, 0, 7, 14]) line(c, [[x, 21.5], [x * .8, 18]], 2.4, BLACK); },
  c => { disc(c, 31, RED); disc(c, 24.5, BLUE); c.save(); c.rotate(-Math.PI / 4); c.fillStyle = RED; c.fillRect(-3.4, -27, 6.8, 54); c.restore(); },
  c => order(c, () => { for (let i = 0; i < 3; i++) { c.save(); c.rotate(i * TAU / 3); c.beginPath(); c.arc(0, 0, 16, -2.4, -.95); c.lineWidth = 5; c.strokeStyle = WHITE; c.stroke(); c.rotate(-2.4); poly(c, [[16 - 7, 2], [16 + 7, 2], [16, -9]], WHITE); c.restore(); } }),
  c => order(c, () => { c.rotate(Math.PI * .75); arrow(c, WHITE); }),
  c => order(c, () => { c.save(); c.translate(0, -12); man(c, WHITE, .72); c.restore(); line(c, [[-25, 2], [25, 2]], 1.6, WHITE); c.save(); c.translate(0, 13); bike(c, WHITE); c.restore(); }),
  c => { square(c, BLUE); text(c, 'P', 46, WHITE); },
  c => { square(c, WHITE, 34, 45); c.lineWidth = 1.2; c.strokeStyle = BLACK; c.strokeRect(-32, -43, 64, 86); c.save(); c.translate(0, -12); c.scale(.86, .86); limit(30)(c); c.restore(); text(c, 'ZONE', 20, BLACK, 29); },
  limit(30), limit(50), limit(60), limit(80), limit(100),
  c => { disc(c, 31, WHITE); disc(c, 30, RED); c.fillStyle = WHITE; c.fillRect(-22, -5.5, 44, 11); },
  c => ban(c, () => { line(c, [[6, 15], [6, -4], [-6, -4]], 5, BLACK); poly(c, [[-15, -4], [-5, -12], [-5, 4]], BLACK); c.save(); c.rotate(-Math.PI / 4); c.fillStyle = RED; c.fillRect(-2.6, -27, 5.2, 54); c.restore(); }),
  c => ban(c, () => { car(c, RED, -9); car(c, BLACK, 9); }),
  c => { square(c, BLUE); line(c, [[0, 24], [0, -6]], 10, WHITE); c.fillStyle = RED; c.fillRect(-16, -16, 32, 10); },
  c => warn(c, () => { line(c, [[0, -20], [0, 4]], 6, BLACK); disc(c, 3.6, BLACK, 0, 11); }),
  c => ban(c), c => ban(c, () => { c.fillStyle = BLACK; c.fillRect(-15, -9, 19, 14); c.fillRect(5, -4, 9, 9); disc(c, 3.4, BLACK, -9, 7); disc(c, 3.4, BLACK, 8, 7); }),
  c => warn(c, () => { for (const x of [-11, -4, 3, 10]) line(c, [[x, -7], [x, 13]], 2.6, BLACK); line(c, [[-15, -3], [15, -3]], 2.6, BLACK); line(c, [[-15, 7], [15, 7]], 2.6, BLACK); }),
  c => warn(c, () => { disc(c, 4.6, RED, 0, -12); disc(c, 4.6, YELLOW, 0, 0); disc(c, 4.6, '#0a8f3c', 0, 12); }),
  c => warn(c, () => { c.save(); c.translate(-6, 1); man(c, BLACK, .72); c.restore(); c.save(); c.translate(8, 4); man(c, BLACK, .58); c.restore(); })
];
export function signPictures(size) {                         // size: pixels of one sign
  const n = Math.ceil(DRAW.length / COLS), t = canvasTex(COLS * size, n * size, (c, W, H) => {
    c.clearRect(0, 0, W, H); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; DRAW.forEach((f, i) => { c.save(); c.translate((i % COLS + .5) * size, (Math.floor(i / COLS) + .5) * size); c.scale(size / 96, size / 96); c.beginPath(); c.rect(-48, -48, 96, 96); c.clip(); f(c); c.restore(); });
  }); t.userData = { cols: COLS, rows: n, count: DRAW.length }; return t;
}
