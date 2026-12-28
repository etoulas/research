// Driving: a body on four sprung wheels, pushed by engine, brakes and whatever it hits.
import * as THREE from 'three';
import { SOLID, seek } from './physics.js';
import { SIZE, heading, upright } from './cars.js';

// How it feels: accelerations in m/s², speeds in m/s, steering in radians
const FEEL = { gas: 5.2, back: 3.5, top: 34, reverse: 9, brake: 9, roll: .35, steer: .56, calm: .075, quick: 5, grip: 1.9, slide: .55, spring: 38, travel: .3 };
const MASS = 1300, NOTHING = { x: 0, y: 0, z: 0 }, turn = d => d - Math.round(d / 6.2832) * 6.2832;

export class Drive {
  constructor(game) { this.game = game; this.v = new THREE.Vector3(); this.D = 6.4; this.lean = 0; }
  pick() {                                                                     // parked car within reach
    const { p, props } = this.game; let best = null, d0 = 3.4; if (p.car) return null;
    for (const c of props.parked) if (!c.gone) { const d = Math.hypot(c.x - p.pos.x, c.z - p.pos.z); if (d < d0 && Math.abs(c.y - p.pos.y) < 2.5) { d0 = d; best = c; } } return best;
  }
  enter(c) {
    const { p, cars, phys: { world } } = this.game; cars.spawn(c); cars.move(c); cars.loosen(c); if (upright(c.q) < .5) cars.right(c); const B = c.body, [L, W] = SIZE[c.k]; p.car = c; c.gone = true; p.v = p.st = 0; p.pitch = -.12; p.yaw = -c.a - Math.PI / 2; this.down = 0; this.old = null; this.D = 3;
    B.enableCcd(true); B.wakeUp(); for (const w of B.wheels) w.setEnabled(false); const V = this.V = world.createVehicleController(B); V.indexUpAxis = 1; V.setIndexForwardAxis = 0;
    for (const x of [1, -1]) for (const z of [1, -1]) V.addWheel({ x: x * L * .31, y: .32 + FEEL.travel - 9.81 / 4 / FEEL.spring, z: z * (W / 2 - .12) }, { x: 0, y: -1, z: 0 }, { x: 0, y: 0, z: 1 }, FEEL.travel, .32);
    for (let i = 0; i < 4; i++) { V.setWheelSuspensionStiffness(i, FEEL.spring); V.setWheelSuspensionCompression(i, 2.8); V.setWheelSuspensionRelaxation(i, 3.4); V.setWheelMaxSuspensionTravel(i, .25); V.setWheelMaxSuspensionForce(i, 3e4); V.setWheelSideFrictionStiffness(i, 1); }
  }
  leave() {
    const { p, sound, phys: { world } } = this.game, c = p.car; if (!c) return; world.removeVehicleController(this.V); this.V = null; for (const w of c.body.wheels) w.setEnabled(true); c.body.enableCcd(false); p.car = null; p.v = 0; c.gone = false; c.o.visible = true; sound.engine(null);
  }
  beside() {                                                                   // where the driver gets out: left, right, behind or on the roof
    const { p: { car: c }, phys, solid } = this.game, C = Math.cos(c.a), S = Math.sin(c.a); for (const [u, w] of [[.2, -1.5], [.2, 1.5], [-3, 0], [3, 0]]) {
      const x = c.x + C * u - S * w, z = c.z + S * u + C * w, r = phys.ray(x, c.y + 1.6, z, 0, -1, 0, 4, SOLID, c.body); if (!r) continue; const y = c.y + 1.6 - r.t; if (phys.fits(solid.body, { x, y: y + 1, z }) && !solid.shut(x, y, z)) return [x, z, y];
    } return [c.x, c.z, c.y + SIZE[c.k][2] + .1];
  }

  step(h) {
    const { p, input } = this.game, { V } = this, B = p.car.body, a = input.axes, sy = input.stick.y, gas = a.fwd - (Math.abs(sy) > .2 ? sy : 0), side = a.side + input.stick.x, hand = input.down('Space'), { v } = p;
    p.st += (THREE.MathUtils.clamp(side, -1, 1) * FEEL.steer / (1 + Math.abs(v) * FEEL.calm) - p.st) * Math.min(1, h * FEEL.quick);
    let push = 0, stop = FEEL.roll; if (gas > 0) { if (v < -.5) stop = FEEL.brake; else push = FEEL.gas * (1 - v / FEEL.top) * gas; } else if (gas < 0) { if (v > .5) stop = FEEL.brake * -gas; else push = FEEL.back * (1 + v / FEEL.reverse) * gas; } else if (Math.abs(v) < .4) stop = 4; if (push || Math.abs(side) > .1) B.wakeUp();
    for (let i = 0; i < 4; i++) { const rear = i > 1; V.setWheelSteering(i, rear ? 0 : -p.st); V.setWheelEngineForce(i, push * MASS / 4); V.setWheelBrake(i, push ? 0 : (hand && rear ? 12 : stop) * MASS / 4 * h); V.setWheelFrictionSlip(i, hand && rear ? FEEL.slide : FEEL.grip); }
    V.updateVehicle(h, undefined, SOLID, s => s.parent()?.handle !== B.handle);
  }
  after(h) {                                                                   // how hard was the last hit
    const { p, cars, sound, phys } = this.game, c = p.car, B = c.body, l = B.linvel(), old = this.old; this.v.set(1, 0, 0).applyQuaternion(c.q); p.v = l.x * this.v.x + l.y * this.v.y + l.z * this.v.z; this.old = { x: l.x, y: l.y, z: l.z }; if (!old) return;
    const hit = Math.hypot(l.x - old.x, l.z - old.z), drop = l.y - old.y; if (hit > 1.4) {
      let at = null; for (let i = 0; i < 2 && !at; i++) phys.world.contactPairsWith(B.collider(i), o => { if (!at) phys.world.contactPair(B.collider(i), o, m => { if (!at && m.numSolverContacts()) at = m.solverContactPoint(0); }); });
      sound.crash(Math.min(1, hit / 12)); if (at && hit > 2.5) cars.spark(at.x, at.y, at.z, Math.min(24, Math.round(hit * 3)), old.x, old.z);
    } else if (drop > 2.2) sound.thud(drop / 8);
    this.down = upright(c.q) < .45 && Math.hypot(l.x, l.y, l.z) < 1.5 ? this.down + h : 0; if (this.down > 3) { this.down = 0; this.old = null; cars.right(c); }
  }

  update(dt) {
    const { p, cam, phys, sound } = this.game, c = p.car, o = c.o; c.m.show(o, phys.a); p.pos.copy(o.position); const a = heading(o.quaternion); this.lean += (THREE.MathUtils.clamp(p.st * p.v * .012, -.07, .07) - this.lean) * Math.min(1, dt * 6); o.rotateX(this.lean);      // leans outwards in curves, for the eyes only
    p.free = Math.max(0, (p.free || 0) - dt); sound.engine(p.v);
    if (!p.free && Math.abs(p.v) > 1) { p.yaw += turn(-a - Math.PI / 2 - p.yaw) * Math.min(1, dt * 2.5); p.pitch += (-.12 - p.pitch) * Math.min(1, dt * 2); }      // swing back behind the car
    o.visible = !p.fp; const { x, y, z } = p.pos, q = cam.position;
    if (p.fp) q.set(.25, 1.24, 0).applyQuaternion(o.quaternion).add(o.position);
    else {
      const d = this.v.set(Math.sin(p.yaw) * Math.cos(p.pitch), -Math.sin(p.pitch), Math.cos(p.yaw) * Math.cos(p.pitch)), r = phys.ray(x, y + 1.7, z, d.x, d.y, d.z, 6.8, seek('ground', 'fixed')), D = r ? Math.max(.6, r.t - .4) : 6.4; this.D = D < this.D ? D : this.D + (D - this.D) * Math.min(1, dt * 3);
      q.set(x + d.x * this.D, y + 1.7 + d.y * this.D, z + d.z * this.D);
    }
    cam.rotation.set(p.pitch, p.yaw, 0); cam.fov = 68 + Math.min(20, Math.abs(p.v) * .5); cam.updateProjectionMatrix();
  }
}
