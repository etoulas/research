// Driving: a body on four sprung wheels, pushed by engine, brakes and whatever it hits.
import * as THREE from 'three';
import { SOLID, seek } from './physics.js';
import { SIZE, heading, upright } from './cars.js';
import { AUTOS, seatOf } from './autos.js';
import { U } from './materials.js';
import { CLOUD } from './air.js';

// How it feels: accelerations in m/s², speeds in m/s, steering in radians
const FEEL = { back: 3.5, reverse: 9, brake: 9.5, roll: .35, steer: .56, calm: .075, quick: 5, slide: .62, wet: .82, spring: 38, travel: .3 };      // top speed, pull and grip of each kind are in autos.js
const GEARS = [0, .17, .32, .50, .72, 1.02];                 // where the gears end, as shares of the top speed
const MASS = 1300, NOTHING = { x: 0, y: 0, z: 0 }, turn = d => d - Math.round(d / 6.2832) * 6.2832;

export class Drive {
  constructor(game) { this.game = game; this.v = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(0, 0, 0, 'YXZ'); this.D = 6.4; this.lean = this.skid = this.rpm = this.load = this.push = 0; this.gear = 1; }
  pick() {                                                                     // parked car within reach
    const { p, props } = this.game; let best = null, d0 = 3.4; if (p.car) return null;
    for (const c of props.parked) if (!c.gone) { const d = Math.hypot(c.x - p.pos.x, c.z - p.pos.z); if (d < d0 && Math.abs(c.y - p.pos.y) < 2.5) { d0 = d; best = c; } } return best;
  }
  enter(c) {
    const { p, cars, phys: { world } } = this.game; cars.spawn(c); cars.move(c); cars.loosen(c); if (upright(c.q) < .5) cars.right(c); const B = c.body, [L, W] = SIZE[c.k]; p.car = c; c.gone = true; p.v = p.st = 0; p.pitch = -.12; p.yaw = -c.a - Math.PI / 2; this.down = this.sunk = 0; this.old = null; this.D = 3; this.kind = AUTOS[c.k]; this.gear = 1; this.skid = 0; this.game.sound.door(false);
    B.enableCcd(true); B.wakeUp(); for (const w of B.wheels) w.setEnabled(false); const V = this.V = world.createVehicleController(B); V.indexUpAxis = 1; V.setIndexForwardAxis = 0;
    for (const x of [1, -1]) for (const z of [1, -1]) V.addWheel({ x: x * L * .31, y: .32 + FEEL.travel - 9.81 / 4 / FEEL.spring, z: z * (W / 2 - .12) }, { x: 0, y: -1, z: 0 }, { x: 0, y: 0, z: 1 }, FEEL.travel, .32);
    for (let i = 0; i < 4; i++) { V.setWheelSuspensionStiffness(i, FEEL.spring); V.setWheelSuspensionCompression(i, 2.8); V.setWheelSuspensionRelaxation(i, 3.4); V.setWheelMaxSuspensionTravel(i, .25); V.setWheelMaxSuspensionForce(i, 3e4); V.setWheelSideFrictionStiffness(i, 1); }
  }
  leave() {
    const { p, sound, phys: { world } } = this.game, c = p.car; if (!c) return; world.removeVehicleController(this.V); this.V = null; for (const w of c.body.wheels) w.setEnabled(true); c.body.enableCcd(false); p.car = null; p.v = 0; c.gone = false; c.o.visible = true; c.X[1] = c.X[2] = c.X[3] = 0; sound.engine(null); sound.door(true); if (this.game.post) this.game.post.speed = 0;
  }
  beside() {                                                                   // where the driver gets out: left, right, behind or on the roof
    const { p: { car: c }, phys, solid } = this.game, C = Math.cos(c.a), S = Math.sin(c.a); for (const [u, w] of [[.2, -1.5], [.2, 1.5], [-3, 0], [3, 0]]) {
      const x = c.x + C * u - S * w, z = c.z + S * u + C * w, r = phys.ray(x, c.y + 1.6, z, 0, -1, 0, 4, SOLID, c.body); if (!r) continue; const y = c.y + 1.6 - r.t; if (phys.fits(solid.body, { x, y: y + 1, z }) && !solid.shut(x, y, z)) return [x, z, y];
    } return [c.x, c.z, c.y + SIZE[c.k][2] + .1];
  }

  step(h) {
    const wet = this.water(h); if (!this.game.p.car) return; const { p, input } = this.game, { V, kind } = this, B = p.car.body, grip = kind.grip * (1 - (1 - FEEL.wet) * CLOUD[7]), a = input.axes, sy = input.stick.y, gas = wet > .6 ? 0 : a.fwd - (Math.abs(sy) > .2 ? sy : 0), side = a.side + input.stick.x, hand = input.down('Space'), { v } = p;
    p.st += (THREE.MathUtils.clamp(side, -1, 1) * FEEL.steer / (1 + Math.abs(v) * FEEL.calm) - p.st) * Math.min(1, h * FEEL.quick);
    let push = 0, stop = FEEL.roll; if (gas > 0) { if (v < -.5) stop = FEEL.brake; else push = kind.pull * (1 - (Math.max(0, v) / kind.top) ** 1.5) * gas; } else if (gas < 0) { if (v > .5) stop = FEEL.brake * -gas; else push = FEEL.back * (1 + v / FEEL.reverse) * gas; } else if (Math.abs(v) < .4) stop = 4; if (push || Math.abs(side) > .1) B.wakeUp();
    for (let i = 0; i < 4; i++) { const rear = i > 1; V.setWheelSteering(i, rear ? 0 : -p.st); V.setWheelEngineForce(i, push * MASS / 4); V.setWheelBrake(i, push ? 0 : (hand && rear ? 12 : stop) * MASS / 4 * h); V.setWheelFrictionSlip(i, hand && rear ? FEEL.slide : rear && push > 4 && Math.abs(p.st) > .2 ? grip * .86 : grip); }
    this.load += ((push > 0 ? gas : 0) - this.load) * Math.min(1, h * 8); this.push = push; this.hand = hand; const X = p.car.X; X[0] = (X[0] + v * h / .32) % 6.2832; X[1] = -p.st; X[2] = (U.night.value > .25 || CLOUD[7] > .35 ? 1 : 0) + (gas < 0 && v > .5 || hand ? 2 : 0) + (gas < 0 && v <= .5 ? 16 : 0);
    V.updateVehicle(h, undefined, SOLID, s => s.parent()?.handle !== B.handle); this.tyres(h);
  }
  water(h) {                                                                   // in the lake: it gets slower, then the engine stops and the driver swims away
    const { game } = this, { p, fx, ter, sound } = game, c = p.car, B = c.body, wet = game.world.lake.deep(c.x, c.z, c.y); if (wet < -.05) { if (B.linvel().y > -1 && upright(c.q) > .9 && !((this.k || 0) % 20) && ter.h(c.x, c.z) > ter.lake + .35) c.dry = [c.x, c.z, c.a]; return 0; }
    const l = B.linvel(), v = Math.hypot(l.x, l.z), k = Math.exp(-h * Math.min(2.2, Math.max(0, wet) * 2.4) * (1 + v * .12)); B.setLinvel({ x: l.x * k, y: l.y, z: l.z * k }, true); if (v > 2 && Math.random() < h * 40) for (const w of [-.8, .8]) fx.puff('spray', c.x - Math.sin(c.a) * w + Math.cos(c.a) * 1.6, ter.lake + .1, c.z + Math.cos(c.a) * w + Math.sin(c.a) * 1.6, l.x * .4 - Math.sin(c.a) * w * 3, 1 + v * .22, l.z * .4 + Math.cos(c.a) * w * 3, { r: .15, grow: 1.6, life: .7, a: .3, c: [.85, .9, .93] });
    if (v > 6 && wet > .1 && !this.sunk) { sound.splash(Math.min(1, v / 16)); this.sunk = .001; } if (wet > .6) { if (this.sunk < .01) { sound.splash(.5); this.sunk = .01; } if ((this.sunk += h) > 1.1) { game.hud.say('The car is under water. It will be back on the shore'); game.use(game.walk, ...this.beside()); p.ground = false; } } return wet;
  }
  tyres(h) {                                                                   // sliding wheels leave marks and smoke, on meadows dust, on wet roads spray
    const { p, fx, ter } = this.game, c = p.car, B = c.body, l = B.linvel(), C = Math.cos(c.a), S = Math.sin(c.a), across = -l.x * S + l.z * C, fast = Math.hypot(l.x, l.z), lock = this.hand && fast > 3 ? .5 : 0, spin = this.push > 5 && Math.abs(p.v) < 5 && this.kind.pull > 6 ? .5 : 0, want = Math.max(0, Math.min(1, (Math.abs(across) - 1.6) / 5 + lock + spin)); this.skid += (want - this.skid) * Math.min(1, h * 10); this.k = (this.k || 0) + 1;
    if (!fx) return; const wet = CLOUD[7], soft = this.soft || 0, [L, W] = SIZE[c.k]; if (this.k % 12 === 0) this.soft = this.game.world.soft?.(c.x, c.z) ? 1 : 0;
    for (let i = 0; i < 4; i++) { if (!this.V.wheelIsInContact(i)) continue; const u = (i > 1 ? -1 : 1) * L * .31, w = (i & 1 ? -1 : 1) * (W / 2 - .12), x = c.x + C * u - S * w, z = c.z + S * u + C * w, y = this.V.wheelContactPoint(i)?.y ?? c.y; if (i > 1 && this.skid > .22 || this.skid > .6) fx.mark(i, x, y + .025, z, l.x || 1, l.z, .095, Math.min(.62, this.skid * .7) * (1 - wet * .8) * (soft ? .5 : 1));
      if (i > 1 && (this.k + i) % 3 === 0) { const r = Math.random; if (soft && fast > 3) fx.puff('dust', x, y + .1, z, l.x * .3 + r() - .5, .5 + r() * .6, l.z * .3 + r() - .5, { r: .18, grow: 1.1, life: .9, a: .22 + this.skid * .3, c: [.42, .35, .24] }); else if (wet > .4 && fast > 6) fx.puff('spray', x, y + .1, z, l.x * .55 + r() - .5, .8 + fast * .05, l.z * .55 + r() - .5, { r: .15, grow: 1.8, life: .5, a: .11 + fast * .003, c: [.8, .85, .9] }); else if (this.skid > .4 && wet < .5) fx.puff('smoke', x, y + .12, z, l.x * .25 + r() - .5, .4 + r() * .5, l.z * .25 + r() - .5, { r: .16, grow: 1.3, life: 1.1, a: this.skid * .34, c: [.86, .87, .9] }); } }
  }
  after(h) {                                                                   // how hard was the last hit
    const { p, cars, sound, phys } = this.game, c = p.car, B = c.body, l = B.linvel(), old = this.old; this.v.set(1, 0, 0).applyQuaternion(c.q); p.v = l.x * this.v.x + l.y * this.v.y + l.z * this.v.z; this.old = { x: l.x, y: l.y, z: l.z }; if (!old) return;
    const hit = Math.hypot(l.x - old.x, l.z - old.z), drop = l.y - old.y; if (hit > 1.4) {
      let at = null; for (let i = 0; i < 2 && !at; i++) phys.world.contactPairsWith(B.collider(i), o => { if (!at) phys.world.contactPair(B.collider(i), o, m => { if (!at && m.numSolverContacts()) at = m.solverContactPoint(0); }); });
      sound.crash(Math.min(1, hit / 12)); this.game.shake = Math.min(1, (this.game.shake || 0) + hit / 14); this.game.on?.('crash', hit); if (at && hit > 2.5) cars.spark(at.x, at.y, at.z, Math.min(24, Math.round(hit * 3)), old.x, old.z);
    } else if (drop > 2.2) { sound.thud(drop / 8); this.game.shake = Math.min(1, (this.game.shake || 0) + drop / 16); }
    this.down = upright(c.q) < .45 && Math.hypot(l.x, l.y, l.z) < 1.5 ? this.down + h : 0; if (this.down > 3) { this.down = 0; this.old = null; cars.right(c); }
  }

  update(dt) {
    const { p, cam, phys, sound } = this.game, c = p.car, o = c.o; c.m.show(o, phys.a); p.pos.copy(o.position); const a = heading(o.quaternion); this.lean += (THREE.MathUtils.clamp(p.st * p.v * .012, -.07, .07) - this.lean) * Math.min(1, dt * 6); o.rotateX(this.lean);      // leans outwards in curves, for the eyes only
    const v = Math.abs(p.v), { post, touch } = this.game, k = this.kind, t = v / k.top; p.free = Math.max(0, (p.free || 0) - dt);
    if (this.gear < 5 && t > GEARS[this.gear] * (.80 + .18 * this.load)) this.gear++; else if (this.gear > 1 && t < GEARS[this.gear - 1] * (.62 + .18 * this.load)) this.gear--; const lo = GEARS[this.gear - 1] * .55, r1 = .16 + .84 * Math.min(1.02, Math.max(0, (t - lo) / (GEARS[this.gear] - lo))); this.rpm += (Math.max(r1, this.push && v < 1 ? .35 : 0) - this.rpm) * Math.min(1, dt * 9); sound.engine(p.v, 850 + this.rpm * 5650, this.load, this.skid, k, p.fp, CLOUD[7]); sound.horn(this.game.input.down('KeyH'));
    if (!p.free && v > 1) { const s = p.v < -1.5 ? Math.PI : 0; p.yaw += turn(-a - Math.PI / 2 + (p.fp ? 0 : s - p.st * .22) - p.yaw) * Math.min(1, dt * (p.fp ? 7 : 1.6 + v * .09)); p.pitch += ((p.fp ? -.05 : -.13) - p.pitch) * Math.min(1, dt * 2); }      // swing back behind the car, looking a little into the curve
    c.X[3] = p.fp ? 0 : 1; if (post) { post.speed = Math.min(1, v / 38); post.mix.u.uMin.value = p.fp ? 1.6 : this.D + 3.2; } const { x, y, z } = p.pos, q = cam.position;
    if (p.fp) { const [sx, sy, sz] = seatOf(c.k); q.set(sx, sy, sz).applyQuaternion(o.quaternion).add(o.position); cam.quaternion.copy(o.quaternion).multiply(this.q.setFromEuler(this.e.set(p.pitch, p.yaw + a, 0))); }
    else {
      const h = SIZE[c.k][2] + .12, far = 4.6 + SIZE[c.k][0] * .42 + Math.min(1.5, v * .035), d = this.v.set(Math.sin(p.yaw) * Math.cos(p.pitch), -Math.sin(p.pitch), Math.cos(p.yaw) * Math.cos(p.pitch)), r = phys.ray(x, y + h, z, d.x, d.y, d.z, far + .4, seek('ground', 'fixed')), D = r ? Math.max(.6, r.t - .4) : far; this.D = D < this.D ? Math.max(D, this.D - (r ? 1e9 : dt * 3)) : this.D + (D - this.D) * Math.min(1, dt * 3);
      q.set(x + d.x * this.D, y + h + d.y * this.D, z + d.z * this.D); cam.rotation.set(p.pitch, p.yaw, 0);
    }
    const fov = (p.fp ? 70 : 62) + Math.min(24, v * .52); if (Math.abs(cam.fov - fov) > .02) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 5); cam.updateProjectionMatrix(); } if (v > 24) this.game.shake = Math.max(this.game.shake || 0, Math.min(.12, (v - 24) * .006));
  }
}
