// Things by the road that give way: lamp posts, signs, letter boxes and hydrants break off at the foot when a car hits them fast enough, and fall over.
import * as THREE from 'three';
import { SIZE } from './cars.js';

const CELL = 16, key = (x, z) => Math.floor(x / CELL) * 4096 + Math.floor(z / CELL), UP = new THREE.Vector3(0, 1, 0), M = new THREE.Matrix4(), A = new THREE.Vector3(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), WHITE = [1, 1, 1];
// speed: metres per second needed, keep: speed left afterwards, r: radius, lie: how high it lies, fall: how quickly it falls, l: height
const KINDS = { lamp: { speed: 7.5, keep: .72, r: .1, lie: .08, fall: 2.2, l: 6.2 }, plate: { speed: 3, keep: .95, r: .05, lie: .05, fall: 5, l: 2.7 }, post: { speed: 5, keep: .86, r: .22, lie: .18, fall: 5, l: 1.5 }, hydrant: { speed: 5, keep: .85, r: .16, lie: .14, fall: 8, l: .8 }, sign: { speed: 3, keep: .95, r: .05, lie: .05, fall: 5, l: 2.7 }, dogbag: { speed: 3, keep: .93, r: .18, lie: .15, fall: 6, l: 1.2 }, way: { speed: 3, keep: .94, r: .05, lie: .06, fall: 4.5, l: 3.1 }, mast: { speed: 4, keep: .9, r: .07, lie: .08, fall: 3.5, l: 4.1 }, board: { speed: 4, keep: .88, r: .4, lie: .08, fall: 5, l: 2.3 }, wide: { speed: 5, keep: .8, r: .9, lie: .08, fall: 4.5, l: 2.3 }, bus: null };
export class Breaks {
  constructor(game) {                                        // game.props.loose: [kind, number in its pool, x, y, z, turn, move, colour], move: for what hangs on it
    this.game = game; this.cells = new Map(); this.down = []; this.jets = []; this.n = 0; this.seen = 0; this.take();
  }
  take() {                                                   // more of them come with every piece of the map
    const L = this.game.props.loose; for (; this.seen < L.length; this.seen++) { const [k, n, x, y, z, a, move, c] = L[this.seen], q = key(x, z), o = { k, n, x, y, z, a, move, c }; if (this.cells.has(q)) this.cells.get(q).push(o); else this.cells.set(q, [o]); }
  }
  *near(x, z) { for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) yield* this.cells.get(key(x + i * CELL, z + j * CELL)) || []; }
  step(h) {                                                  // before every physics step: does the car reach something this time?
    const { p } = this.game, c = p.car; if (this.seen < this.game.props.loose.length) this.take(); if (!c?.body) return; const l = c.body.linvel(), v = Math.hypot(l.x, l.z); if (v < 3) return; const [L, W] = SIZE[c.k], C = Math.cos(c.a), S = Math.sin(c.a), dx = l.x / v, dz = l.z / v, b = c.body.translation();
    for (const o of this.near(b.x, b.z)) { const K = KINDS[o.k]; if (o.gone || v < K.speed || Math.abs(o.y - b.y) > 2.5) continue; const X = o.x - b.x - l.x * h * 1.5, Z = o.z - b.z - l.z * h * 1.5, u = X * C + Z * S, w = -X * S + Z * C; if (Math.abs(u) > L / 2 + K.r + .12 || Math.abs(w) > W / 2 + K.r + .06 || (o.x - b.x) * dx + (o.z - b.z) * dz < 0) continue; this.break(o, dx, dz, v); c.body.setLinvel({ x: l.x * K.keep, y: l.y, z: l.z * K.keep }, true); this.game.drive.old = null; break; }
  }
  break(o, dx, dz, v) {
    const { phys, props, sound, fx, cars } = this.game, K = KINDS[o.k]; o.gone = true; this.n++; phys.lose(o.x, o.z); props.things.get(o.k).hide(o.n); props.stale = true; if (o.k === 'lamp') { props.glow.hide(o.n); props.night = null; const i = props.lamps.findIndex(q => Math.hypot(q.x - o.x, q.z - o.z) < 1.3 && Math.abs(q.y - o.y - 5.9) < 1); if (i >= 0) props.lamps.splice(i, 1); }
    Object.assign(o, { dx, dz, X: o.x, Y: o.y, Z: o.z, t: .1, v, w: Math.min(6.5, 1.5 + v * .26), s: v * 1.05, spin: (Math.random() - .5) * 2, turn: 0 }); this.down.push(o); const k = Math.min(1, v / 25);
    sound.crash(.25 + k * .5); sound.clank?.(o.k === 'lamp' ? 190 : 420, .2 + k * .3); this.game.shake = Math.min(1, (this.game.shake || 0) + (1 - K.keep) * (1 + k)); this.game.on?.('crash', (1 - K.keep) * v); cars.spark(o.x, o.y + .35, o.z, o.k === 'lamp' ? 16 : 7, dx * v, dz * v);
    if (o.k === 'hydrant') this.jets.push({ x: o.x, y: o.y, z: o.z, t: 25 }); if (fx) for (let i = 0; i < 5; i++) fx.puff('dust', o.x, o.y + .1, o.z, (Math.random() - .5) * 2 + dx * 2, .6, (Math.random() - .5) * 2 + dz * 2, { r: .2, grow: 1.2, life: .8, a: .3, c: [.5, .48, .44] });
  }
  update(dt, view, again) {                                  // again: the pools were filled anew, so everything lying about has to be added once more
    const { props, ter, fx, sound, p } = this.game; let busy = false; for (const o of this.down) { if (o.still) continue; busy = true; const K = KINDS[o.k], end = 1.5708;
      o.w += Math.sin(Math.min(o.t, end)) * K.fall * dt; o.t += o.w * dt; o.turn += o.spin * dt; o.X += o.dx * o.s * dt; o.Z += o.dz * o.s * dt; o.s *= Math.exp(-dt * 2.2); const g = ter.at(o.X, o.Z, o.Y + 1), tip = ter.at(o.X + o.dx * K.l * .8, o.Z + o.dz * K.l * .8, o.Y + 1), flat = end - Math.max(-.5, Math.min(.5, Math.atan2(tip - g, K.l * .8)));
      o.Y = g + K.lie * Math.min(1, o.t); if (o.t > flat) { o.t = flat; if (Math.abs(o.w) > .7) { sound.clank?.(o.k === 'lamp' ? 150 : 380, Math.min(.4, o.w * .08) / (1 + Math.hypot(o.X - p.pos.x, o.Z - p.pos.z) / 12)); } o.w *= -.26; o.spin *= .4; if (Math.abs(o.w) < .25 && o.s < .15) o.still = true; }
      Q.setFromAxisAngle(A.set(o.dz, 0, -o.dx), o.t); o.m ||= new THREE.Matrix4(); o.m.compose(P.set(o.X, o.Y, o.Z), Q.multiply(new THREE.Quaternion().setFromAxisAngle(UP, -o.a + o.turn)), ONE); o.move?.(o.m); }
    if (busy || again) for (const k in KINDS) { if (!KINDS[k]) continue; const pool = props.things.get(k); if (!this.down.some(o => o.k === k)) continue; pool.begin(); for (const o of this.down) if (o.k === k && o.m) { const d = view.far(o.X, o.Z); if (d < pool.keep || view.sees(o.X, o.Z, 6)) pool.move(o.m, o.c || WHITE, d); } pool.flush(); }
    for (const j of this.jets) { if ((j.t -= dt) < 0 || Math.hypot(j.x - p.pos.x, j.z - p.pos.z) > 90 || !fx) continue; for (let i = 0; i < 3; i++) fx.puff('spray', j.x, j.y + .2, j.z, (Math.random() - .5) * 1.6, 8.5 + Math.random() * 2.5, (Math.random() - .5) * 1.6, { r: .12, grow: .8, life: 1.7, a: .3 * Math.min(1, j.t / 4), c: [.82, .9, .96] }); } this.jets = this.jets.filter(j => j.t > 0);
  }
}
