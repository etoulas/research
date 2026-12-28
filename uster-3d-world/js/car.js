// Driving a parked car.
import * as THREE from 'three';
import { U } from './materials.js';
import { paintMat, detailMat } from './props.js';

const { clamp } = THREE.MathUtils, turn = d => d - Math.round(d / 6.2832) * 6.2832;

export class Drive {
  constructor(game) { this.game = game; this.used = []; this.v3 = new THREE.Vector3(); }        // used: cars the player has moved
  pick() {                                                                     // parked car within reach
    const { p, props } = this.game; let best = null, d0 = 3.4; if (p.car) return null;
    for (const c of props.parked) if (!c.gone) { const d = Math.hypot(c.x - p.pos.x, c.z - p.pos.z); if (d < d0) { d0 = d; best = c; } } return best;
  }
  build(c) {                                                                   // from now on this car is an object of its own
    const { props, scene } = this.game, g = props.carGeos[c.k], paint = paintMat(); c.hide(); c.gone = false; paint.color.set(c.c);
    const body = new THREE.Mesh(g.paint, paint); body.castShadow = true; c.o = new THREE.Group(); c.o.add(body, new THREE.Mesh(g.detail, detailMat()));
    c.beam = new THREE.SpotLight(0xfff0d0, 0, 60, .55, .6, 1.2); c.beam.position.set(1.9, .75, 0); c.beam.target.position.set(14, -.4, 0); c.o.add(c.beam, c.beam.target); scene.add(c.o); this.used.push(c);
  }
  enter(c) { const { p } = this.game; if (!c.o) this.build(c); p.car = c; c.gone = true; p.v = 0; p.st = 0; p.pitch = -.12; p.yaw = -c.a - Math.PI / 2; }
  leave() { const { p, sound } = this.game, c = p.car; p.car = null; p.v = 0; c.gone = false; c.beam.intensity = 0; c.o.children[0].visible = c.o.children[1].visible = true; sound.engine(null); }
  beside() { const c = this.game.p.car; return this.game.solid.free(c.x + Math.sin(c.a) * 1.8, c.z - Math.cos(c.a) * 1.8); }       // where the driver gets out

  update(dt) {
    const { p, input, sound } = this.game, c = p.car, a = input.axes, sy = input.stick.y, gas = a.fwd - (Math.abs(sy) > .2 ? sy : 0), steer = a.side + input.stick.x;
    const acc = gas > 0 ? (p.v < -.3 ? 13 : 5.2 * (1 - p.v / 34)) : gas < 0 ? (p.v > .3 ? -13 : -3.5 * (1 + p.v / 9)) : 0;
    p.v += acc * Math.abs(gas) * dt; p.v -= p.v * (.11 + (input.down('Space') ? 1.9 : 0)) * dt; if (!gas && Math.abs(p.v) < .25) p.v = 0;
    p.st += (steer * .56 / (1 + Math.abs(p.v) * .075) - p.st) * Math.min(1, dt * 5); const da = p.v * Math.tan(p.st) / 2.6 * dt; c.a += da; p.yaw -= da;
    const hit = Math.max(this.walls(c, dt), this.vehicles(c)); if (hit) p.v *= 1 - Math.min(1, hit * dt * 14);
    this.stand(c); this.camera(c, dt); sound.engine(p.v);
  }
  walls(c, dt) {                                                               // two circles, front and rear; returns how squarely they hit
    const { p, solid } = this.game, n = Math.ceil(Math.abs(p.v) * dt / .4) || 1, C = Math.cos(c.a), S = Math.sin(c.a); let hit = 0;
    for (let i = 0; i < n; i++) {
      c.x += C * p.v * dt / n; c.z += S * p.v * dt / n;
      for (const e of [1.25, -1.25]) {
        const q = { x: c.x + C * e, z: c.z + S * e }, ox = q.x, oz = q.z; if (!solid.push(q, .95, (c.y ?? -1e4) + .25)) continue;
        const nx = q.x - ox, nz = q.z - oz; c.x += nx; c.z += nz; hit = Math.max(hit, Math.abs(C * nx + S * nz) / (Math.hypot(nx, nz) || 1));
      }
    } return hit;
  }
  vehicles(c) {
    const { p, props, traffic, trains } = this.game; let hit = 0;
    const apart = q => { const dx = c.x - q.x, dz = c.z - q.z, d = Math.hypot(dx, dz); if (d < 2.5 && d > .01) { c.x += dx / d * (2.5 - d); c.z += dz / d * (2.5 - d); hit = .7; } };
    for (const k of props.parked) if (!k.gone && k !== c) apart(k); for (const k of traffic.c) apart(k.o.position);
    if (trains.hit(c.x, c.z)) { p.v *= -.4; c.x -= Math.cos(c.a) * 2; c.z -= Math.sin(c.a) * 2; } return hit;
  }
  stand(c) {                                                                   // on the ground, tilted with it
    const { p, ter } = this.game, C = Math.cos(c.a), S = Math.sin(c.a), front = ter.h(c.x + C * 1.3, c.z + S * 1.3), rear = ter.h(c.x - C * 1.3, c.z - S * 1.3), left = ter.h(c.x + S, c.z - C), right = ter.h(c.x - S, c.z + C);
    c.y = (front + rear) / 2; c.o.position.set(c.x, c.y, c.z); c.o.rotation.set(Math.atan2(left - right, 2) + p.st * p.v * .006, -c.a, Math.atan2(front - rear, 2.6), 'YXZ'); c.beam.intensity = U.night.value * 120; p.pos.set(c.x, c.y, c.z);
  }
  camera(c, dt) {
    const { p, cam, solid, ter } = this.game; p.free = Math.max(0, (p.free || 0) - dt);
    if (!p.free && Math.abs(p.v) > 1) { p.yaw += turn(-c.a - Math.PI / 2 - p.yaw) * Math.min(1, dt * 2.5); p.pitch += (-.12 - p.pitch) * Math.min(1, dt * 2); }      // swing back behind the car
    c.o.children[1].visible = c.o.children[0].visible = !p.fp;
    if (p.fp) cam.position.set(c.x + Math.cos(c.a) * .25, c.y + 1.24, c.z + Math.sin(c.a) * .25);
    else {
      let D = 6.4; const dx = Math.sin(p.yaw) * Math.cos(p.pitch), dz = Math.cos(p.yaw) * Math.cos(p.pitch); for (let t = 1.5; t < D; t += .4) if (solid.inside(c.x + dx * t, c.z + dz * t)) { D = Math.max(1.6, t - .5); break; }
      const q = this.v3.set(c.x + dx * D, c.y + 1.5 - Math.sin(p.pitch) * D, c.z + dz * D); q.y = Math.max(q.y, ter.h(q.x, q.z) + .5); cam.position.copy(q);
    }
    cam.rotation.set(p.pitch, p.yaw, 0); cam.fov = 68 + Math.abs(p.v) * .5; cam.updateProjectionMatrix();
  }
}
