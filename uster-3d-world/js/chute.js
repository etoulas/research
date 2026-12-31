// Falling and the parachute. The mode begins with a jump out of the helicopter, or when Space is pressed during a deep fall, and ends on the feet, on the ground or on a roof.
import { POSE } from './folk.js';
import * as THREE from 'three';
import { SOLID, Mover, seek } from './physics.js';
import { nearOnly } from './pool.js';

// How it feels: speeds in m/s, heights in m, times in s
export const FEEL = {
  fall: 54, drift: 14,                                       // fastest fall, and sideways while falling
  glide: 9, sink: 4.6, fast: [13, 7.2], slow: [4, 2.8],      // under the canopy: forward and down; with W; with S
  turn: 1.15, bank: .45,                                     // with A and D
  open: 40, unfold: .9, brake: 34,                           // opens by itself this high above whatever is below, time to unfold, hardest braking in m/s²
  deep: 12                                                   // from this height on Space opens it on foot
};
const FEET = .87, SPAN = 8.6, CHORD = 3, HIGH = 6.2, { clamp } = THREE.MathUtils, Y = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler();

function canopy() {                                          // nine cells across an arc, x forward, origin at the shoulders
  const N = 9, p = [], c = [], line = [], red = new THREE.Color(0xd8232a), white = new THREE.Color(0xf2f1ec), at = (i, u, up) => { const a = (i / N - .5) * 1.5, r = SPAN / 1.5; return [CHORD * (.5 - u), HIGH - r * (1 - Math.cos(a)) + up * Math.cos(a), Math.sin(a) * r + up * Math.sin(a)]; }, thick = u => .42 * Math.sqrt(Math.max(0, u)) * (1 - u) * 2.2 + .03;
  const quad = (a, b, d, e, col) => { p.push(...a, ...b, ...d, ...a, ...d, ...e); for (let k = 0; k < 6; k++) c.push(col.r, col.g, col.b); }, S = [0, .12, .35, .65, 1];
  for (let i = 0; i < N; i++) { const col = i % 2 ? white : red; for (let k = 0; k < 4; k++) { const [u, v] = [S[k], S[k + 1]]; quad(at(i, u, thick(u)), at(i + 1, u, thick(u)), at(i + 1, v, thick(v)), at(i, v, thick(v)), col); quad(at(i, u, 0), at(i, v, 0), at(i + 1, v, 0), at(i + 1, u, 0), col); } quad(at(i, 0, 0), at(i + 1, 0, 0), at(i + 1, 0, thick(0)), at(i, 0, thick(0)), col); }
  for (let i = 0; i <= N; i += 1.5) for (const u of [.08, .55, .98]) line.push(...at(i, u, 0), u > .5 ? -.08 : .08, .1, Math.sign(i - N / 2) * .2);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals(); const l = new THREE.BufferGeometry(); l.setAttribute('position', new THREE.Float32BufferAttribute(line, 3));
  const grp = new THREE.Group(), cloth = nearOnly(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, side: THREE.DoubleSide }))); cloth.castShadow = true; grp.add(cloth, new THREE.LineSegments(l, new THREE.LineBasicMaterial({ color: 0xd9d9d4, transparent: true, opacity: .55 }))); return grp;
}

export class Chute {
  constructor(game) {
    this.game = game; this.grp = new THREE.Group(); this.wing = canopy(); this.hero = game.hero; this.man = this.hero.mesh; this.grp.add(this.wing); this.wing.visible = this.man.visible = false; this.v = new THREE.Vector3(); this.m = new Mover(); this.q = new THREE.Quaternion(); this.open = 0; this.used = false; this.lie = 0; this.D = 1; this.bank = 0; this.a = 0;
  }
  // v: speed at the start; now: open at once
  enter(x, y, z, v, now = false) {
    const { p, walk, sound } = this.game; walk.c.set(x, y + FEET, z); this.v.copy(v); this.a = Math.atan2(-Math.cos(p.yaw), -Math.sin(p.yaw)); this.q.setFromAxisAngle(Y, -this.a); this.m.set(walk.c, this.q); this.open = this.t = this.bank = 0; this.used = false; this.lie = 0; this.D = .5; this.deep = 99; p.chute = this; p.ground = false; p.pos.set(x, y, z); if (now) this.pull(); sound.wind(.05);
  }
  leave() { const { p, sound } = this.game; p.chute = null; p.v = 0; sound.wind(0); this.man.visible = false; if (this.used) this.lie = 1.6; }
  pull() { if (this.used) return; this.used = true; this.open = .02; this.game.sound.flap(); }
  jump() {                                                   // Space: open; beside a wall let go of it and climb
    const { game } = this, { p, walk } = game; if (!this.used) { this.pull(); return; } if (this.open === 1 && walk.wall(-Math.sin(p.yaw), -Math.cos(p.yaw)).some(Boolean)) { const { x, y, z } = walk.c; game.use(walk, x, z, y - FEET); p.ground = false; walk.since = 1; }
  }
  below() { const { c } = this.game.walk, r = this.game.phys.ray(c.x, c.y, c.z, 0, -1, 0, 900, SOLID); return Math.min(r ? r.t - FEET : c.y - FEET - this.game.ter.at(c.x, c.z, c.y - FEET), -this.game.walk.wet(c)); }
  get closing() {                                             // something in the way within the next 3 s, for example a hillside or a high-rise
    const { v } = this, { c } = this.game.walk, l = v.length(); return l > 8 && !!this.game.phys.ray(c.x, c.y, c.z, v.x / l, v.y / l, v.z / l, l * 3, SOLID);
  }
  step(h) {
    const { game, v } = this, { p, input, walk, sound, ter } = game, { c } = walk, a = input.axes, fwd = clamp(a.fwd - input.stick.y, -1, 1), side = clamp(a.side + input.stick.x, -1, 1); this.t += h; this.deep = this.below(); if (!this.used && this.t > .5 && (this.deep < FEEL.open + Math.max(0, -v.y - 8) * .85 || this.closing)) this.pull();
    if (this.used) this.open = Math.min(1, this.open + h / FEEL.unfold); const o = this.open;
    let x, y, z; if (o > .3) {                                // flies where the canopy points
      const [f, s] = fwd > 0 ? FEEL.fast : FEEL.slow, k = Math.abs(fwd), go = FEEL.glide + (f - FEEL.glide) * k, turn = side * FEEL.turn * h; this.bank += (side - this.bank) * Math.min(1, h * 2.5); this.a += turn; p.yaw -= turn; x = Math.cos(this.a) * go; z = Math.sin(this.a) * go; y = -(FEEL.sink + (s - FEEL.sink) * k) - Math.abs(this.bank) * 1.2;
    } else { const S = Math.sin(p.yaw), C = Math.cos(p.yaw); x = (-S * fwd + C * side) * FEEL.drift; z = (-C * fwd - S * side) * FEEL.drift; y = -FEEL.fall; }
    const pull = o > .3 ? 1.6 : .5; v.x += (x - v.x) * Math.min(1, h * pull); v.z += (z - v.z) * Math.min(1, h * pull); if (this.used) v.y += clamp((y - v.y) * 3, -9.81, FEEL.brake * o) * h; else v.y -= 9.81 * (1 - (v.y / FEEL.fall) ** 2 * Math.sign(-v.y)) * h;
    walk.k.disableSnapToGround(); const m = walk.move(v.x * h, v.y * h, v.z * h), fast = -v.y; if (Math.hypot(m.x, m.z) < Math.hypot(v.x, v.z) * h * .7) { v.x = m.x / h; v.z = m.z / h; }      // slides along walls
    const g = ter.at(c.x, c.z, c.y - FEET), low = c.y - FEET < g; if (low) c.y = g + FEET + .02; this.q.setFromEuler(E.set(-this.bank * FEEL.bank * o, -this.a, -(o > .3 ? clamp(fwd, -1, 1) * .12 : 1.25 * (1 - o)), 'YXZ')); this.m.next(c, this.q); p.v = Math.hypot(v.x, v.y, v.z);
    if (walk.wet(c) > .5) { const { x, y, z } = c, vy = v.y; game.use(walk, x, z, y - FEET); p.ground = false; p.vy = Math.max(vy, -11); walk.vel.set(v.x, 0, v.z).multiplyScalar(.4); return; }      // into the lake: goes on swimming
    if (v.y < 1 && (low || (m.y > v.y * h * .5 && walk.floor()))) { const { x, y, z } = c, k = clamp(fast / 14, .1, 1); game.use(walk, x, z, y - FEET); walk.dip = .12 + .33 * k; walk.vel.set(v.x, 0, v.z).multiplyScalar(.5); sound.thud(k); }
  }
  show(dt) {                                                 // a landed canopy sinks down behind you
    if (this.lie <= 0) return; this.lie -= dt; const k = Math.max(0, this.lie / 1.6), { wing } = this; wing.visible = k > 0; wing.scale.set(1, .08 + .92 * k * k, 1); if (k <= 0) wing.scale.set(1, 1, 1);
  }
  update(dt) {
    const { p, cam, phys, sound } = this.game, { wing, man, m, open: o } = this, d = this.v; p.pos.lerpVectors(m.p0, m.p1, phys.a); p.pos.y -= FEET; Q.slerpQuaternions(m.q0, m.q1, phys.a); const { x, y, z } = p.pos, q = cam.position;
    man.visible = !p.fp && this.D > 1.4; this.hero.pose(o > .3 ? POSE.hang : POSE.glide); this.hero.step = 0; this.hero.head = 0; man.quaternion.copy(Q).multiply(this.face ||= new THREE.Quaternion().setFromAxisAngle(Y, Math.PI / 2)); man.position.set(x, y + 1.35, z).sub(V.set(0, 1.35, 0).applyQuaternion(Q)); wing.visible = this.used; if (this.used) { wing.position.set(x, y + 1.35, z); wing.quaternion.copy(Q); const w = o * o * (3 - 2 * o); wing.scale.set(.15 + .85 * w, .4 + .6 * w, .08 + .92 * w); }
    cam.rotation.set(p.pitch, p.yaw, 0); if (p.fp) q.set(x, y + p.eye, z); else {
      const far = this.used ? 5 + 6 * o : 5, e = V.set(Math.sin(p.yaw) * Math.cos(p.pitch), -Math.sin(p.pitch), Math.cos(p.yaw) * Math.cos(p.pitch)), up = 1.6 + o * 1.6, r = phys.ray(x, y + up, z, e.x, e.y, e.z, far + .5, seek('ground', 'fixed')), D = r ? Math.max(.5, r.t - .4) : far; this.D = D < this.D ? D : this.D + (D - this.D) * Math.min(1, dt * 3); q.set(x + e.x * this.D, y + up + e.y * this.D, z + e.z * this.D);
    } const fall = this.used ? 0 : clamp(-d.y / FEEL.fall, 0, 1), fov = 68 + 14 * fall; cam.fov += (fov - cam.fov) * Math.min(1, dt * 3); cam.updateProjectionMatrix(); sound.wind(.05 + .4 * fall ** 1.5);
  }
}
