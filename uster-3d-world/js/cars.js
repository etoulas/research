// Cars and bins that can be pushed: bodies near the player, crash sparks. Traffic on its route is in actors.js, driving in car.js.
import * as THREE from 'three';
import { IS, Mover } from './physics.js';
import { AUTOS } from './autos.js';

export const SIZE = AUTOS.map(a => [a.L, a.W, a.H, a.b]);      // length, width, height, height of the bonnet
const NEAR = 40, FAR = 64,
   MASS = 1300, MIDDLE = .42, UP = new THREE.Vector3(0, 1, 0), ZERO = new THREE.Vector3(), v = new THREE.Vector3(), e = new THREE.Euler();

export function ground(ter, x, z, a, q, y) {                 // a car's height and tilt on the ground, heading a; y: about how high it is now, see Terrain.at
  const C = Math.cos(a), S = Math.sin(a), f = ter.at(x + C * 1.3, z + S * 1.3, y), r = ter.at(x - C * 1.3, z - S * 1.3, y), l = ter.at(x + S, z - C, y), k = ter.at(x - S, z + C, y), m = Math.max(f, r, l, k) - .7; if (f < m || r < m || l < m || k < m) { q.setFromEuler(e.set(0, -a, 0, 'YXZ')); return ter.at(x, z, y); }      // one wheel over the edge of a bridge
  q.setFromEuler(e.set(Math.atan2(l - k, 2), -a, Math.atan2(f - r, 2.6), 'YXZ')); return (f + r) / 2;
}
export const heading = q => { v.set(1, 0, 0).applyQuaternion(q); return Math.atan2(v.z, v.x); }, upright = q => v.copy(UP).applyQuaternion(q).y;

export function touching(a, b, L, W, l, w) {                 // do two rectangles on the map overlap? a and b: x, z and heading a, then length and width of each
    const dx = b.x - a.x, dz = b.z - a.z; if (Math.hypot(dx, dz) > (L + W + l + w) / 2) return false; const D = Math.abs(Math.cos((b.a || 0) - (a.a || 0))), E = Math.abs(Math.sin((b.a || 0) - (a.a || 0))), C = Math.cos(a.a || 0), S = Math.sin(a.a || 0), c = Math.cos(b.a || 0), s = Math.sin(b.a || 0);
    return Math.abs(dx * C + dz * S) < (L + l * D + w * E) / 2 && Math.abs(-dx * S + dz * C) < (W + l * E + w * D) / 2 && Math.abs(dx * c + dz * s) < (l + L * D + W * E) / 2 && Math.abs(-dx * s + dz * c) < (w + L * E + W * D) / 2;
}

export class Cars {
  constructor(game) {
    this.game = game; this.phys = game.phys; this.live = new Set(); this.used = []; this.bins = []; this.movers = [];      // live: with a body now, used and bins: moved from their first place, drawn one by one
    const n = 48, g = new THREE.BufferGeometry(); this.sp = { p: new Float32Array(n * 3).fill(-999), v: Array.from({ length: n }, () => new THREE.Vector3()), t: 0, i: 0 };
    g.setAttribute('position', new THREE.BufferAttribute(this.sp.p, 3).setUsage(THREE.DynamicDrawUsage)); this.sparks = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffc46b, size: .06, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); this.sparks.frustumCulled = false; this.sparks.visible = false;
  }
  body(k, p, q, is) {                                        // body of a car, its origin on the ground in the middle; the four balls stand in for the wheels while nobody drives
    const { R, world } = this.phys, C = R.ColliderDesc, [L, W, h, b] = SIZE[k], f = L / 2, w = W / 2, D = R.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation(q).setAdditionalMassProperties(MASS, { x: 0, y: MIDDLE, z: 0 }, { x: 560, y: 2200, z: 2060 }, { x: 0, y: 0, z: 0, w: 1 }).setAngularDamping(.25).setLinearDamping(.05), B = world.createRigidBody(D);
    const cab = []; for (const [x, y, z] of AUTOS[k].cab.map((c, i) => [c * f, i % 3 ? h : b, i % 3 ? .7 : .88])) cab.push(x, y - .02, z * w, x, y - .02, -z * w);
    for (const d of [C.cuboid(f - .06, (b - .28) / 2, w - .04).setTranslation(0, (b + .28) / 2, 0), C.convexHull(Float32Array.from(cab))]) world.createCollider(d.setDensity(0).setFriction(.35).setRestitution(.12).setCollisionGroups(IS[is]), B);
    B.wheels = [-1, 1].flatMap(x => [-1, 1].map(z => world.createCollider(C.ball(.32).setTranslation(x * f * .62, .32, z * (w - .12)).setDensity(0).setFriction(.75).setCollisionGroups(IS[is]), B))); B.recomputeMassPropertiesFromColliders(); return B;                  // without this it has no mass before its first step
  }
  is(B, kind) { for (let i = 0; i < B.numColliders(); i++) B.collider(i).setCollisionGroups(IS[kind]); }
  spawn(c) {
    const { R, world } = this.phys; if (c.body) return; c.m ||= new Mover(); c.m.set(c, c.q);
    if (c.bin) { c.body = world.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(c.x, c.y, c.z).setRotation(c.q).setAngularDamping(.6)); world.createCollider(R.ColliderDesc.cylinder(.53, .22).setTranslation(0, .53, 0).setMass(22).setFriction(.6).setCollisionGroups(IS.loose), c.body); }
    else { c.body = this.body(c.k, c, c.q, c.o ? 'active' : 'parked'); }
    this.live.add(c); this.hold(c);
  }
  // What stands still is fixed, because the engine wakes new bodies and their neighbours, and many cars stand partly in a tree or hedge in the source data. It becomes movable when something is about to touch it.
  hold(c) { c.still = true; c.body.setBodyType(this.phys.R.RigidBodyType.Fixed, false); this.is(c.body, 'parked'); }
  loosen(c) { if (!c.still) return; c.still = false; c.body.setBodyType(this.phys.R.RigidBodyType.Dynamic, true); this.is(c.body, c.bin ? 'loose' : 'active'); }
  stir(h) {                                                   // once per step, before it
    const { p, traffic, trains, helis } = this.game, M = this.movers; M.length = 0; const add = (o, B, L, W) => { const v = B.linvel(); if (v.x || v.y || v.z) M.push({ x: o.x, z: o.z, y: o.y, a: o.a, L, W, vx: v.x, vz: v.z, r: .12 + Math.hypot(v.x, v.z) * h * 2 }); };
    for (const c of this.live) if (!c.still) add(c, c.body, c.bin ? .5 : SIZE[c.k][0], c.bin ? .5 : SIZE[c.k][1]); for (const c of traffic.c) if (c.body && c.e && c.hit != null) add({ x: c.x, z: c.z, y: c.body.translation().y, a: c.a }, c.body, ...SIZE[c.k]); trains.movers(M, h); for (const o of helis.low) if (!o.still) { add(o, o.body, ...o.size); if (M.at(-1)?.a === o.a) M.at(-1).o = o; }
    for (const c of this.live) if (c.still) { const L = c.bin ? .5 : SIZE[c.k][0], W = c.bin ? .5 : SIZE[c.k][1]; if (M.some(m => Math.abs(m.y - c.y) < 3 && touching(m, c, m.L + 2 * m.r, m.W + 2 * m.r, L, W)) || (c.bin && !p.car && Math.hypot(c.x - p.pos.x, c.z - p.pos.z) < .75 && p.pos.y < c.y + .8)) { this.loosen(c); if (c.bin) this.kick(c, M); } }
  }
  kick(c, M) {                                                // a bin hit at speed flies off, tumbling
    for (const m of M) { const v = Math.hypot(m.vx || 0, m.vz || 0); if (v < 4 || !touching(m, c, m.L + 2 * m.r, m.W + .1, .44, .44)) continue; const x = m.vx / v, z = m.vz / v, o = (c.x - m.x) * -z + (c.z - m.z) * x, side = o + (o < 0 ? -1.2 : 1.2); c.body.setLinvel({ x: m.vx * 1.2 - z * side * 2, y: 1.2 + v * .1, z: m.vz * 1.2 + x * side * 2 }, true); c.body.setAngvel({ x: z * v * .7, y: side * 3, z: -x * v * .7 }, true); this.game.sound.thud(Math.min(.8, v / 20)); return; }
  }
  drop(c) { this.phys.world.removeRigidBody(c.body); c.body = null; this.live.delete(c); }
  near({ x, z }) {                                            // bodies for what stands around the player
    const { p, props } = this.game; for (const c of this.live) if (c !== p.car && Math.hypot(c.x - x, c.z - z) > FAR) this.drop(c);
    for (const l of [props.parked, props.bins]) for (const c of l) if (!c.body && Math.abs(c.x - x) < NEAR && Math.hypot(c.x - x, c.z - z) < NEAR) this.spawn(c);
  }
  move(c) {                                                   // from now on drawn on its own
    if (c.o) return; c.hide(); c.o = new THREE.Object3D(); if (c.bin) { this.bins.push(c); return; } c.gone = false; c.X = [0, 0, 0, 0]; c.col = new THREE.Color(c.c).toArray(); this.used.push(c);
  }
  room(x, z, y) {                                             // a flat dry place, wide enough for a car
    const { ter, solid } = this.game; for (let i = 0; i < 8; i++) for (const r of [1.4, 2.8]) { const u = x + Math.cos(i * .785) * r, v = z + Math.sin(i * .785) * r, h = ter.h(u, v); if (h < y + .25 || Math.abs(h - ter.h(x, z)) > r * .16 || solid.inside(u, v)) return false; } return true;
  }
  ashore(c) {                                                 // out of the lake: back to where it was last driven on dry ground
    const { ter, world, p } = this.game, L = world.lake, [x, z, a = c.a] = c.dry || L.land(c.x, c.z, (x, z) => this.room(x, z, L.y)); if (Math.hypot(x - p.pos.x, z - p.pos.z) < 5) return; if (!c.body) this.spawn(c); this.loosen(c); const y = ground(ter, x, z, a, c.q); c.sunk = 0; Object.assign(c, { x, y: y + .1, z, a }); c.body.setTranslation(c, true); c.body.setRotation(c.q, true); c.body.setLinvel(ZERO, true); c.body.setAngvel(ZERO, true); c.m.set(c, c.q); this.move(c); c.m.show(c.o, 1);
  }
  after() {                                                   // once per step: where is everything now
    for (const c of this.used) if (c !== this.game.p.car && c.y < this.game.ter.lake - .5 && this.game.world.lake.over(c.x, c.z)) { if ((c.sunk = (c.sunk || 0) + 1 / 60) > 5) this.ashore(c); } else c.sunk = 0;
    const you = this.game.p.car; for (const c of this.used) if (c !== you && !c.still && c.body) { const v = c.body.linvel(); c.X[0] += (v.x * Math.cos(c.a) + v.z * Math.sin(c.a)) / 60 / .32; }
    for (const c of this.live) {
      if (c.still) continue; const B = c.body, t = B.translation(), q = B.rotation(); c.m.next(t, q); if (B.isSleeping() && c !== this.game.p.car) { c.m.next(t, q); this.hold(c); continue; }
      if (!c.o) { if (Math.hypot(t.x - c.x, t.y - c.y, t.z - c.z) < .04 && c.q.angleTo(c.m.q1) < .03) continue; this.move(c); }
      c.x = t.x; c.y = t.y; c.z = t.z; c.q.copy(q); if (!c.bin) c.a = heading(c.q); if (t.y < this.game.ter.at(t.x, t.z, t.y) - 2) this.right(c);
    }
  }
  right(c, B = c.body) {                                      // put back on its wheels where it is
    const q = new THREE.Quaternion(), { x, z } = B.translation(), a = heading(q.copy(B.rotation())), Y = B.translation().y, y = Math.max(ground(this.game.ter, x, z, a, q, Y), Y - .9); B.setTranslation({ x, y: y + .25, z }, true); B.setRotation(q, true); B.setLinvel(ZERO, true); B.setAngvel(ZERO, true);
  }
  show(a, view, bins) {                                       // bins: their pool
    for (const c of this.used) if (c.body) c.m.show(c.o, a); if (this.bins.length) { bins.begin(); for (const c of this.bins) { if (c.body) c.m.show(c.o, a); const { x, z } = c.o.position, d = view.far(x, z); if (d < bins.keep || view.sees(x, z, 2)) { c.o.updateMatrix(); bins.move(c.o.matrix, [1, 1, 1], d); } } bins.flush(); }
  }
  spark(x, y, z, n, vx, vz) {                                 // n sparks that fly on in the direction of travel
    const s = this.sp; for (let k = 0; k < n; k++) { const i = s.i++ % s.v.length; s.p.set([x, y, z], i * 3); s.v[i].set(vx * .4 + (Math.random() - .5) * 6, 1 + Math.random() * 3.5, vz * .4 + (Math.random() - .5) * 6); } s.t = .7; this.sparks.visible = true;
  }
  fly(dt) {
    const s = this.sp; if (s.t <= 0) return; s.t -= dt; this.sparks.material.opacity = Math.max(0, s.t / .7); this.sparks.visible = s.t > 0; s.v.forEach((u, i) => { u.y -= 9.81 * dt; s.p[i * 3] += u.x * dt; s.p[i * 3 + 1] += u.y * dt; s.p[i * 3 + 2] += u.z * dt; }); this.sparks.geometry.attributes.position.needsUpdate = true;
  }
}
