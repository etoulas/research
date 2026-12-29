// Mini map, street name, hints and speed.
import { MathUtils } from 'three';
import { pairs } from './town.js';
import { mark } from './map.js';
import { francs } from './shop.js';

const $ = s => document.querySelector(s), CELL = 40, WIND = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'], key = (x, z) => x * 4096 + z, turn = d => d - Math.round(d / 6.2832) * 6.2832;

class Streets {                                                                // which street is this? segments in 40 m cells
  constructor(w) {
    this.cells = new Map(); for (const [cls, name, , p] of w.roads) {
      if (name < 0) continue; const P = pairs(p); for (let i = 0; i + 1 < P.length; i++) {
        const s = [...P[i], ...P[i + 1], name], lo = k => Math.floor(Math.min(s[k], s[k + 2]) / CELL) - 1, hi = k => Math.floor(Math.max(s[k], s[k + 2]) / CELL) + 1;
        for (let x = lo(0); x <= hi(0); x++) for (let z = lo(1); z <= hi(1); z++) { const k = key(x, z), a = this.cells.get(k); if (a) a.push(s); else this.cells.set(k, [s]); }
      }
    }
  }
  near(x, z, max) {                                                            // index of the nearest named street, or -1
    let best = max, n = -1; for (const s of this.cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || []) {
      const dx = s[2] - s[0], dz = s[3] - s[1], t = MathUtils.clamp(((x - s[0]) * dx + (z - s[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1), d = Math.hypot(x - s[0] - dx * t, z - s[1] - dz * t);
      if (d < best) { best = d; n = s[4]; }
    } return n;
  }
}

export class Hud {
  constructor(game) { this.game = game; this.streets = new Streets(game.w); this.c = $('#mini canvas').getContext('2d'); this.street = $('#where b'); this.quarter = $('#where span'); this.tip = $('#tip'); this.speed = $('#speed'); this.up = $('#bj'); this.down = $('#bd'); this.go = $('#be'); this.t = 0; }
  update(dt) { this.mini(); if ((this.t -= dt) < 0) { this.t = .25; this.text(); } }
  mini() {
    const { c, game: { p, w, map, ter, helis } } = this, s = 1.7 / (1 + Math.min(2.2, Math.max(0, p.pos.y - ter.at(p.pos.x, p.pos.z, p.pos.y) - 5) / 90)), H = 184, a = p.yaw, C = Math.cos(a), S = Math.sin(a);      // wider from higher up
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#3f5a3a'; c.fillRect(0, 0, 368, 368);
    c.translate(H, H); c.rotate(a); c.scale(s / map.k, s / map.k); c.translate((w.x0 - p.pos.x) * map.k, (w.z0 - p.pos.z) * map.k); c.drawImage(map.canvas, 0, 0); c.setTransform(1, 0, 0, 1, H, H);
    for (const [X, Z] of helis.places) { const x = (X - p.pos.x) * s, z = (Z - p.pos.z) * s, k = Math.min(1, 156 / Math.hypot(x, z)); mark(c, (x * C - z * S) * k, (x * S + z * C) * k, k < 1 ? 15 : 20); }      // at the rim when farther away
    c.fillStyle = '#d8232a'; c.strokeStyle = '#fff'; c.lineWidth = 4; c.beginPath(); c.moveTo(0, -18); c.lineTo(13, 14); c.lineTo(0, 7); c.lineTo(-13, 14); c.closePath(); c.stroke(); c.fill();
    const x = S * 160, y = -C * 160; c.font = '800 26px Archivo,Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff'; c.strokeStyle = '#000'; c.strokeText('N', x, y); c.fillText('N', x, y);
  }
  text() {
    const { p, w, touch, drive, walk, fly, helis, back, shop } = this.game, buy = shop.at, o = p.heli, fall = p.chute, near = !p.car && !o && !fall && helis.pick(), { x, z, y } = p.pos, n = this.streets.near(x, z, 45); this.street.textContent = n < 0 ? 'Uster' : w.names[n];
    let sign = '', d0 = 46; for (const s of w.signs) { const d = Math.hypot(s[0] / 100 - x, s[1] / 100 - z); if (d < d0) { d0 = d; sign = s[5]; } }
    this.quarter.textContent = sign || `${Math.round(w.origin.h + y)} m above sea level`;
    this.tip.textContent = fall || walk.falling ? (fall?.used ? '' : touch ? 'Tap Open for the parachute' : 'Space opens the parachute') : o ? (!fly.landed ? '' : touch ? 'Hold Up to take off' : 'Space to take off, E to get out') : shop.open ? '' : buy ? (touch ? 'Tap Buy to see the list' : 'E to buy something') : near ? (touch ? 'Tap Fly to get in' : 'E to fly') : p.car ? (p.v === 0 && !touch ? 'E to get out' : '') : drive.pick() ? (touch ? 'Tap Car to get in' : 'E to get in') : back && !touch ? 'Click to look around' : p.pos.y - this.game.ter.walk(x, z) < 1 && walk.facing ? (touch ? 'Hold Jump to climb' : 'Hold Space to climb') : '';
    this.speed.innerHTML = p.car || o || fall ? `${Math.round(Math.abs(p.v) * 3.6)} <small>km/h</small>${o || fall ? `<div>${Math.max(0, Math.round(y - this.game.ter.at(x, z, y)))} m above ground, ${Math.round(w.origin.h + y)} m a.s.l., ${WIND[Math.round(turn((o || fall).a) / Math.PI * 4 + 10) % 8]}</div>` : ''}` : `${shop.here && !shop.open ? francs(shop.cash) : ''}${shop.coffee > 0 ? `<div>Coffee, ${Math.ceil(shop.coffee)} s left</div>` : ''}`;
    this.up.textContent = o ? 'Up' : fall || walk.falling ? 'Open' : 'Jump'; this.up.hidden = !!fall?.used; this.down.hidden = !o; this.go.hidden = !!fall; this.go.textContent = o ? (fly.landed ? 'Out' : 'Jump') : shop.open ? 'Close' : buy ? 'Buy' : near ? 'Fly' : 'Car';
  }
}
