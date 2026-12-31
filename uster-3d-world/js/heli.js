// Two helicopters. Helis looks after both of them, flown or empty: bodies, hits, landing on their own, how they look and sound. Fly is the mode in which the player flies one.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { IS, Mover, SOLID, seek } from './physics.js';
import { heading, upright, touching } from './cars.js';
import { canvasTex } from './town.js';
import { nearOnly } from './pool.js';
import { U } from './materials.js';

// How it feels: speeds in m/s, accelerations in m/s², angles in radians, times in seconds
export const FEEL = {
  top: 61, back: 18, side: 24, climb: 12, sink: 9,           // fastest in each direction
  push: 9, quick: 1.1, lift: 8,                              // how hard it speeds up and brakes, how soon it eases off, how hard it climbs
  turn: 2.4, lean: .045, right: 6,                           // turning towards the camera, tilt per m/s², getting upright
  start: 1.8, stop: 5,                                       // rotor from still to full and back
  ceiling: 600, edge: 4,                                     // metres above the station; braking before the end of the map
  hit: 2.5, stun: .35, away: 7                               // from this jolt on it counts as a hit: no control for a moment, then away from the wall
};
// name, middle, heading, colours
export const PADS = [
  { name: 'Hospital helipad', x: 467, z: -311, a: Math.PI, col: [0xb5191c, 0xf0f0ec] },
  { name: 'Stadthaus helicopter', x: 105, z: 265, a: Math.PI / 2, col: [0x1b2c4a, 0x223a63] }];

const MASS = 1800, FOOT = [7, 2.6], ROTOR = 4.8, TAIL = 6.4, TOP = 2.9, { clamp } = THREE.MathUtils, Y = new THREE.Vector3(0, 1, 0), UP = new THREE.Vector3(), T = new THREE.Vector3(), W = new THREE.Vector3(), V = new THREE.Vector3(), Q = new THREE.Quaternion(), turn = d => d - Math.round(d / 6.2832) * 6.2832;

// ---------------------------------------------------------------- shape: x forward, y up, origin between the skids
function model([low, high]) {
  const G = [], add = (g, col, x = 0, y = 0, z = 0) => {     // col: a colour, or a function of the middle of a triangle
    if (g.index) g = g.toNonIndexed(); g.deleteAttribute('uv'); g.translate(x, y, z); const p = g.attributes.position, a = new Float32Array(p.count * 3), c = new THREE.Color();
    for (let i = 0; i < p.count; i += 3) { const m = [0, 1, 2].map(k => (p.array[i * 3 + k] + p.array[i * 3 + 3 + k] + p.array[i * 3 + 6 + k]) / 3); c.set(typeof col === 'function' ? col(...m) : col); for (let k = 0; k < 3; k++) c.toArray(a, (i + k) * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); G.push(g);
  }, bar = (a, b, r, col) => { const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), g = new THREE.CylinderGeometry(r, r, d.length(), 8); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d.clone().normalize())); add(g, col, ...A.addScaledVector(d, .5)); }, GLASS = 0x0d1418, DARK = 0x24282b;
  const cabin = (k, n, m, ...cut) => new THREE.SphereGeometry(k, n, m, ...cut).scale(1.95, 1.02, .95); add(cabin(1, 36, 24), (x, y) => y < 1.18 ? low : high, .5, 1.42);
  for (const s of [-1, 1]) for (const [a, b, top, low_] of [[.03, .92, .62, 1.95], [1, 1.38, .92, 1.52], [1.46, 1.95, .92, 1.52]]) add(cabin(1.006, 8, 8, Math.PI + (s > 0 ? a : -b), b - a, top, low_ - top), GLASS, .5, 1.42);      // windscreen and side windows
  add(new THREE.SphereGeometry(1, 16, 10).scale(1.35, .4, .5), low, -.35, 2.3); add(new THREE.CylinderGeometry(.14, .42, 4.9, 14).rotateZ(Math.PI / 2 - .06), (x) => x < -4.7 ? low : high, -3.5, 1.72);
  add(new THREE.BoxGeometry(.75, 1.35, .08).applyMatrix4(new THREE.Matrix4().makeShear(0, 0, -.35, 0, 0, 0)), low, -5.95, 2.35); add(new THREE.BoxGeometry(.5, .05, 1.8), low, -4.7, 1.82); add(new THREE.CylinderGeometry(.08, .11, .6, 10), DARK, 0, 2.68); add(new THREE.CylinderGeometry(.2, .2, .12, 12), DARK, 0, TOP); add(new THREE.CylinderGeometry(.13, .1, .5, 10).rotateZ(1.2), DARK, -1.35, 2.42);
  for (const s of [-1, 1]) { bar([-1.35, .06, s * 1.05], [1.75, .06, s * 1.05], .05, DARK); bar([1.75, .06, s * 1.05], [2.1, .28, s * 1.05], .05, DARK); for (const x of [-.75, 1.1]) bar([x, .06, s * 1.05], [x, .75, s * .5], .045, DARK); }
  const blades = [], tail = []; for (let i = 0; i < 4; i++) blades.push(new THREE.BoxGeometry(ROTOR, .035, .24).translate(ROTOR / 2, 0, 0).rotateY(i * Math.PI / 2)); for (let i = 0; i < 2; i++) tail.push(new THREE.BoxGeometry(1.5, .13, .03).rotateZ(i * Math.PI / 2));
  const shell = mergeGeometries(G); G.length = 0; add(new THREE.BoxGeometry(.24, .2, .74).rotateZ(.3), DARK, 2.12, .98); add(new THREE.BoxGeometry(.2, .8, .26), DARK, 2.2, .52); for (const [z, a] of [[-.24, .9], [0, -.5], [.24, 2.2]]) add(new THREE.BoxGeometry(.01, .055, .008).translate(0, .024, 0).rotateX(a).rotateZ(.3), 0xf2f4f4, 1.982, .96, z); for (const z of [-.24, 0, .24]) for (const [r, d, col] of [[.075, .125, 0xc9cdcf], [.066, .13, 0x0b0d0e]]) add(new THREE.CylinderGeometry(r, r, d * 2, 16).rotateZ(Math.PI / 2 + .3), col, 2.12, 1, z); for (const s of [-1, 1]) bar([2.3, .2, s * .72], [1.4, 2.35, s * .55], .02, DARK);      // what the pilot sees
  return { body: shell, blades: mergeGeometries(blades), tail: mergeGeometries(tail), dash: mergeGeometries(G) };
}

export class Helis {
  constructor(game) {
    this.game = game; this.phys = game.phys; this.grp = new THREE.Group(); const { R } = this.phys; this.ball = new R.Ball(ROTOR); this.disc = new R.Cylinder(.4, ROTOR); this.t = 0;
    const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .3, metalness: .15 }), dark = new THREE.MeshStandardMaterial({ color: 0x1c1f22, roughness: .7 }), streaks = canvasTex(256, 256, (c, w) => { for (let i = 0; i < 128; i++) { const a = i / 128 * 6.2832; c.fillStyle = `rgba(255,255,255,${.3 + .7 * (i % 32 / 32) ** 2})`; c.beginPath(); c.moveTo(w / 2, w / 2); c.arc(w / 2, w / 2, w / 2, a, a + .055); c.fill(); } }), blur = this.blur = [0, 1].map(() => new THREE.MeshBasicMaterial({ color: 0x15181a, map: streaks, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })), lamp = new THREE.PointsMaterial({ size: 5, sizeAttenuation: false, vertexColors: true });
    this.list = PADS.map((pad, n) => {
      const s = model(pad.col), o = new THREE.Group(), mesh = (g, m) => { const k = new THREE.Mesh(g, m); o.add(k); return k; }, body = nearOnly(mesh(s.body, paint)), blades = nearOnly(mesh(s.blades, dark)), tail = mesh(s.tail, dark), dash = mesh(s.dash, paint), disc = mesh(new THREE.RingGeometry(.3, ROTOR, 48).rotateX(Math.PI / 2), blur[n]), small = mesh(new THREE.CircleGeometry(.75, 24), blur[n]);
      body.castShadow = body.receiveShadow = blades.castShadow = true; blades.position.y = disc.position.y = TOP; tail.position.set(-6.1, 2.3, .14); small.position.copy(tail.position); dash.visible = false; o.visible = false;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-4.7, 1.86, -.9, -4.7, 1.86, .9, -6.35, 3, 0, -.35, 2.76, 0], 3)); g.setAttribute('color', new THREE.Float32BufferAttribute([1, .05, .03, .05, 1, .2, 1, 1, 1, 1, .1, .05], 3)); const lamps = new THREE.Points(g, lamp); lamps.visible = false; o.add(lamps); this.grp.add(o);
      return { n, pad, name: pad.name, o, parts: { body, blades, tail, dash, disc, small, lamps }, size: FOOT, m: new Mover(), q: new THREE.Quaternion(), v: new THREE.Vector3(), old: null, wish: { x: 0, y: 0, z: 0, a: pad.a }, away: new THREE.Vector3(), at: null, body: null, ready: false, still: true, pilot: false, auto: false, on: true, spin: 0, stun: 0, flee: 0, rest: 0, down: 0, below: 0, x: pad.x, y: 0, z: pad.z, a: pad.a };
    });
    const n = 48, g = new THREE.BufferGeometry(); this.d = { p: new Float32Array(n * 3).fill(-999), v: Array.from({ length: n }, () => ({ x: 0, y: 0, z: 0, t: 0 })), i: 0, k: 0 }; g.setAttribute('position', new THREE.BufferAttribute(this.d.p, 3).setUsage(THREE.DynamicDrawUsage));
    this.dust = new THREE.Points(g, new THREE.PointsMaterial({ map: canvasTex(64, 64, (c, w, h) => { const q = c.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = q; c.fillRect(0, 0, w, h); }), color: 0xb9ad98, size: 2.6, transparent: true, opacity: .22, depthWrite: false })); this.dust.frustumCulled = false; this.dust.visible = false; this.grp.add(this.dust);
  }

  // ---- bodies
  arrive(c) {                                                // a map piece is there: put the helicopters on it that belong there; at: [x, y, z, heading] from before the page was loaded again
    const S = this.game.w.chunk; for (const o of this.list) { const [x, , z] = o.at || [o.pad.x, 0, o.pad.z]; if (!o.ready && x >= c.x && x < c.x + S && z >= c.z && z < c.z + S) { this.phys.sync(); o.ready = true; o.at ? this.put(o, ...o.at) : this.home(o); } }
  }
  floor(x, z, y = 200, not) { const r = this.phys.ray(x, y, z, 0, -1, 0, 900, seek('ground', 'fixed'), not); return Math.max(r ? y - r.t : this.game.ter.h(x, z), this.game.ter.lake); }
  home(o) { const { x, z, a } = o.pad; this.put(o, x, this.floor(x, z), z, a); }
  put(o, x, y, z, a) {                                        // anywhere, upright; in the air it lands by itself
    if (!o.body) o.body = this.body(); const B = o.body, low = this.floor(x, z, y + 1.5, B), air = y > low + .5; if (!air) y = low + .02; Q.setFromAxisAngle(Y, -a); B.setTranslation({ x, y, z }, true); B.setRotation(Q, true); B.setLinvel({ x: 0, y: 0, z: 0 }, true); B.setAngvel({ x: 0, y: 0, z: 0 }, true);
    Object.assign(o, { x, y, z, a, ready: true, old: null, auto: air, on: !air, spin: +air, stun: 0, flee: 0, loose: 0, caught: 0, tried: 0, since: 9, rest: 0, down: 0, goal: null, think: 0, tries: 0, no: [], below: y - low }); o.v.set(0, 0, 0); o.q.copy(Q); o.m.set(o, Q); o.o.visible = true; if (air) this.loosen(o); else this.hold(o); this.phys.sync();
  }
  body() {
    const { R, world } = this.phys, C = R.ColliderDesc, S = Math.SQRT1_2, along = { x: 0, y: 0, z: S, w: S }, B = world.createRigidBody(R.RigidBodyDesc.dynamic().setAdditionalMassProperties(MASS, { x: 0, y: 1.1, z: 0 }, { x: 1500, y: 4200, z: 4000 }, { x: 0, y: 0, z: 0, w: 1 }).setLinearDamping(0).setAngularDamping(.4).setCcdEnabled(true));
    const add = d => world.createCollider(d.setDensity(0).setFriction(.7).setRestitution(.15).setCollisionGroups(IS.active), B); B.skids = [-1.05, 1.05].map(z => add(C.capsule(1.4, .06).setRotation(along).setTranslation(.2, .06, z))); add(C.capsule(1.1, .85).setRotation(along).setTranslation(.4, 1.35, 0)); B.thin = [...B.skids, add(C.cuboid(2.4, .18, .18).setTranslation(-3.9, 1.6, 0)), add(C.cylinder(.06, ROTOR).setTranslation(0, TOP, 0))];
    B.recomputeMassPropertiesFromColliders(); return B;
  }
  is(o, kind) { for (let i = 0; i < o.body.numColliders(); i++) o.body.collider(i).setCollisionGroups(IS[kind]); }
  hold(o) { o.still = true; o.auto = false; o.loose = 0; this.whole(o, true); o.body.setBodyType(this.phys.R.RigidBodyType.Fixed, false); this.is(o, 'parked'); }      // what stands is fixed until something touches it
  loosen(o) { if (!o.still) return; o.still = false; o.rest = 0; o.old = null; o.body.setBodyType(this.phys.R.RigidBodyType.Dynamic, true); this.is(o, 'active'); }
  right(o) {                                                  // upright again where it lies
    const B = o.body, c = B.worldCom(), y = this.floor(c.x, c.z, c.y + .5, B); Q.setFromAxisAngle(Y, -o.a); B.setRotation(Q, true); B.setTranslation({ x: c.x, y: y + .3, z: c.z }, true); B.setLinvel({ x: 0, y: 0, z: 0 }, true); B.setAngvel({ x: 0, y: 0, z: 0 }, true); o.old = null; o.down = 0;
  }
  get places() { return this.list.filter(o => !o.pilot).map(o => o.ready ? [o.x, o.z] : o.at ? [o.at[0], o.at[2]] : [o.pad.x, o.pad.z]); }      // for the maps
  high(o) { return o.y - this.game.ter.top(o.x, o.z, o.y); }          // above the ground or the lake
  get low() { return this.list.filter(o => o.ready && this.high(o) < 4); }      // in the way of cars and people
  pick() { const { p } = this.game; return this.list.filter(o => o.ready && !o.auto && Math.abs(o.y - p.pos.y) < 2.5).map(o => [Math.hypot(o.x - p.pos.x, o.z - p.pos.z), o]).sort((a, b) => a[0] - b[0]).find(([d]) => d < 4)?.[1]; }

  // ---- 60 times a second, before the engine's step
  step(h) {
    for (const o of this.list) {
      if (!o.ready) continue; const run = o.pilot || o.auto; o.spin = clamp(o.spin + (run ? h / FEEL.start : -h / FEEL.stop), 0, 1);
      if (o.still) { if (!run && this.game.cars.movers.some(m => m.o !== o && Math.abs(m.y - o.y) < 3 && touching(m, o, m.L + 2 * m.r, m.W + 2 * m.r, ...FOOT))) this.loosen(o); else continue; }
      const r = this.phys.ray(o.x, o.y + .4, o.z, 0, -1, 0, 900, SOLID, o.body); o.below = Math.min(r ? r.t - .4 : 1e9, this.high(o)); o.on = o.below < .3 || (Math.abs(o.v.y) < 1 && o.body.skids.some(s => this.stands(s)));
      for (const m of this.game.cars.movers) if (m.train && Math.abs(m.y - o.y) < 4 && touching(m, o, m.L + .8, m.W + .4, ...FOOT)) this.shove(o, m);
      if (o.auto && !o.pilot) this.land(o, h); if (run && o.spin > .6) this.fly(o, h); else this.weigh(o, 1, h);
      const v = o.v.length(), up = upright(o.q); o.down = up < (run ? .82 : .5) && v < 4 ? o.down + h : 0; if (o.down > (up < .5 ? .9 : 2)) this.right(o);
      if (!run) { o.rest = v < .15 ? o.rest + h : 0; if (o.rest > 1) { if (up < .82 && (o.tip = (o.tip || 0) + 1) < 4) { const q = o.tip > 1 && this.spot(o); if (q) this.put(o, q.x, this.floor(q.x, q.z, o.y + 1, o.body), q.z, o.a); else this.right(o); } else { this.hold(o); o.tip = 0; } o.rest = 0; } }      // leans on something: upright, and if that does not last, on the nearest free place
    }
  }
  open(o) {                                                  // the way out from between walls; when that has failed twice, up above the roofs
    if (o.auto) this.shun(o); o.tried = o.since < 2.6 ? o.tried + 1 : 0; o.since = 0; if (o.tried > 1) { let top = this.floor(o.x, o.z); for (let a = 0; a < 6.2; a += .524) top = Math.max(top, this.floor(o.x + Math.cos(a) * ROTOR, o.z + Math.sin(a) * ROTOR)); o.body.setTranslation({ x: o.x, y: top + 1, z: o.z }, true); o.tried = 0; }
    const y = o.y + 1.5, see = (x, y_, z) => this.phys.ray(o.x, y, o.z, x, y_, z, 14, SOLID, o.body)?.t ?? 14, up = see(0, 1, 0), low = see(0, -1, 0); V.set(0, 0, 0); for (let a = 0; a < 6.2; a += .524) { const c = Math.cos(a), s = Math.sin(a), t = see(c, 0, s); V.x += c * t; V.z += s * t; } V.setLength(5); o.away.set(V.x, up < 4 ? (low > 3 ? -3 : 0) : 3, V.z);
  }
  whole(o, on) { if (o.body.thin[0].isEnabled() !== on) for (const c of o.body.thin) c.setEnabled(on); }
  stands(skid) {                                             // on something, not just against a wall
    const { world } = this.phys; let on = false; world.contactPairsWith(skid, c => on || world.contactPair(skid, c, m => { if (m.numContacts() && Math.abs(m.normal().y) > .6) on = true; })); return on;
  }
  fly(o, h) {                                                // speeds towards o.wish, tilts accordingly, keeps away from the end of the map
    const { limits: l } = this.game, B = o.body, w = o.wish, v = o.v, gap = d => d > 24 ? Math.sqrt(2 * FEEL.edge * (d - 24)) : (d - 24) / 2, idle = o.on && w.y <= 0 && upright(o.q) > .85; o.since += h; o.stun = Math.max(0, o.stun - h); o.flee = Math.max(0, o.flee - h);
    let x = clamp(w.x, -gap(o.x - l.x0), gap(l.x1 - o.x)), z = clamp(w.z, -gap(o.z - l.z0), gap(l.z1 - o.z)), y = Math.min(w.y, (FEEL.ceiling - o.y) * .8), ax = 0, ay = 0, az = 0;
    if (y < 0) y = Math.max(y, -1.5 - Math.max(0, o.below) * .7);       // softly down
    const L = this.game.world.lake; if (L.over(o.x, o.z)) y = Math.max(y, (2.2 - (o.y - L.y)) * 1.6);      // it hovers over the lake, but does not go down on it
    o.caught = !idle && !o.stun && o.spin === 1 && (o.down > .4 || Math.abs(y - v.y) > (Math.abs(v.y) < .6 ? 2 : 7)) ? o.caught + h : 0; if (o.caught > .8) { this.open(o); o.flee = 1; o.loose = 1.2; o.caught = 0; }      // leans on something or hangs below a roof: out to the open side, and until then only the cabin is solid
    if (o.loose > 0 && (o.loose -= h) <= 0 && !this.phys.fits(this.disc, { x: o.x, y: o.y + TOP - .3, z: o.z }, SOLID, o.body)) o.loose = .2; this.whole(o, o.loose <= 0); if (o.flee && !idle) { x = o.away.x; z = o.away.z; if (o.away.y) y = o.away.y < 0 ? o.away.y : Math.max(y, o.away.y); }
    if (!idle && !o.stun) {
      ax = (x - v.x) * FEEL.quick; az = (z - v.z) * FEEL.quick; const a = Math.hypot(ax, az), k = a > FEEL.push ? FEEL.push / a : 1; ax *= k; az *= k; ay = clamp((y - v.y) * 2, -FEEL.lift, FEEL.lift); B.applyImpulse({ x: ax * MASS * h, y: ay * MASS * h, z: az * MASS * h }, true);
      UP.copy(Y).applyQuaternion(o.q); T.set(ax * FEEL.lean, 1, az * FEEL.lean).normalize(); W.crossVectors(UP, T); const s = W.length(), angle = Math.atan2(s, UP.dot(T)); if (s > .01) W.multiplyScalar(Math.min(angle * FEEL.right, 5) / s); else if (UP.dot(T) < 0) W.set(1, 0, 0).applyQuaternion(o.q).multiplyScalar(5);
      W.y -= clamp(turn(w.a - o.a) * 3.2, -FEEL.turn, FEEL.turn); const q = B.angvel(); B.setAngvel(V.set(q.x, q.y, q.z).lerp(W, Math.min(1, h * 9)), true);
    } this.weigh(o, idle || o.stun ? 1 : 0, h);
  }
  shove(o, m) {                                              // a train throws it off the track, to the side on which most of it stands
    const C = Math.cos(m.a), S = Math.sin(m.a), mid = (x, z) => (z - m.z) * C - (x - m.x) * S, side = mid(o.x - Math.cos(o.a), o.z - Math.sin(o.a)) < 0 ? -1 : 1, v = o.v.z * C - o.v.x * S; if (v * side > 5) return;
    o.body.setLinvel({ x: m.vx * .5 - S * side * 7, y: Math.max(2.5, o.v.y), z: m.vz * .5 + C * side * 7 }, true); if (o.pilot || o.auto) { o.flee = .9; o.away.set(-S * side, 0, C * side).multiplyScalar(FEEL.away); }
  }
  weigh(o, k, h) { const B = o.body, v = B.linvel(); if (B.gravityScale() !== k) B.setGravityScale(k, true); (o.old ||= {}).x = v.x; o.old.y = v.y - 9.81 * k * h; o.old.z = v.z; }      // k 0: the rotor carries it. Also notes the speed it should have after this step
  shun(o) { if (o.goal) o.no.push(o.goal); o.goal = null; o.think = 2; }                                  // something is in the way there: look for another place
  land(o, h) {                                               // empty: to the nearest free flat place, down, engine off
    if (!o.tries) o.no = []; if (!o.goal && (o.think = (o.think || 0) - h) <= 0) { o.think = 3; o.tries++; o.goal = this.spot(o); } const L = this.game.world.lake; if (!o.goal && L.over(o.x, o.z)) { const [x, z, d] = L.land(o.x, o.z), k = 14 / Math.max(1, Math.hypot(x - o.x, z - o.z)); o.tries = 1; Object.assign(o.wish, { x: (x - o.x) * k, z: (z - o.z) * k, y: this.high(o) < 14 ? 4 : 0, a: o.a }); if (d < 40) o.think = Math.min(o.think, .5); return; }      // over water with no place in reach: to the shore
    const g = o.goal, dx = g ? g.x - o.x : 0, dz = g ? g.z - o.z : 0, d = Math.hypot(dx, dz), s = d > .3 ? Math.min(12, d * .6) / d : 0; Object.assign(o.wish, { x: dx * s, z: dz * s, y: !g && o.tries < 5 ? 5 : d > 2 ? 0 : -FEEL.sink, a: o.a });      // nothing found: climb a little and look again
    if (g && !o.on) { g.wait = Math.hypot(o.v.x, o.v.y, o.v.z) < .5 ? (g.wait || 0) + h : 0; if (g.wait > 2) this.shun(o); }
    o.rest = o.on ? o.rest + h : 0; if (o.rest > .6 && o.tries < 5 && upright(o.q) < .95) { o.rest = 0; this.shun(o); return; } if (o.rest > .6 && (g || o.tries > 4)) { o.auto = false; o.goal = null; o.rest = 0; }
  }
  spot(o) {
    const { phys, game: { ter, limits: l, props, trains } } = this, { x: X, y: H, z: Z } = o, free = (x, z, ground) => {
      if (x < l.x0 + 26 || x > l.x1 - 26 || z < l.z0 + 26 || z > l.z1 - 26 || o.no.some(q => Math.hypot(q.x - x, q.z - z) < 5)) return false; const y = this.floor(x, z, H + 1, o.body); if (y < ter.lake + .3 || y > H + .2 || (ground && y > ter.at(x, z, y) + .4)) return false;
      for (const [r, dy, up] of [[1.8, .3, .3], [ROTOR - .5, 1.2, .8], [TAIL + .4, 1.2, 1]]) for (let a = 0; a < 6.2; a += .785) { const e = this.floor(x + Math.cos(a) * r, z + Math.sin(a) * r, H + 1, o.body) - y; if (e > up || (e < -dy && r < 3)) return false; }
      if (phys.tall(x, z, TAIL + .4, y + .25) || props.parked.some(c => Math.abs(c.x - x) < 7 && Math.abs(c.z - z) < 7) || this.list.some(q => q !== o && Math.hypot(q.x - x, q.z - z) < 14) || trains.near(x, z, 6)) return false;
      return Math.hypot(x - X, z - Z) < 1 || phys.free(this.ball, { x: X, y: H + 1.6, z: Z }, { x, y: H + 1.6, z }, seek('ground', 'fixed'), o.body) === 1;
    }; for (const ground of [true, false]) for (let r = 0; r <= 96; r += 6) for (let a = 0, n = Math.max(1, Math.round(r / 1.6)); a < n; a++) { const x = X + Math.cos(a / n * 6.2832) * r, z = Z + Math.sin(a / n * 6.2832) * r; if (free(x, z, ground)) return { x, z }; } return null;
  }
  after() {                                                  // where is it now, and has something hit it
    const { cars, sound, ter } = this.game; for (const o of this.list) {
      if (!o.ready || o.still) continue; const B = o.body, t = B.translation(), l = B.linvel(), old = o.old; o.m.next(t, B.rotation()); o.x = t.x; o.y = t.y; o.z = t.z; o.q.copy(o.m.q1); o.a = heading(o.q); o.v.set(l.x, l.y, l.z); if (t.y < ter.at(t.x, t.z, t.y) - 2.2) { this.right(o); continue; } if (!o.pilot && !o.auto && t.y < ter.lake - 1) { this.home(o); continue; } if (!old) continue;
      const dx = l.x - old.x, dz = l.z - old.z, side = Math.hypot(dx, dz), hit = Math.hypot(side, l.y - old.y), k = this.loud(o); if (hit < FEEL.hit) continue; if (side < 2 && hit < 6) { sound.thud(hit / 6 * k); continue; }
      sound.crash(Math.min(1, hit / 14) * k); cars.spark(o.x, o.y + 1.8, o.z, Math.min(28, Math.round(hit * 3)), old.x, old.z); o.stun = FEEL.stun; if (side > 1) { o.flee = .9; o.away.set(dx / side, 0, dz / side).multiplyScalar(FEEL.away); }
    }
  }
  loud(o) { const c = this.game.cam.position; return 1 / (1 + Math.hypot(o.x - c.x, o.y - c.y, o.z - c.z) / 30); }

  // ---- every picture
  show(a, dt) {                                              // far: only a few pixels in the distance, not worth it in the Fallback mode
    const { sound, p, cam, q } = this.game, far = q.view / 2, night = U.night.value > .25; this.t += dt; let vol = 0, rate = 0;
    for (const o of this.list) {
      if (!o.ready) continue; o.m.show(o.o, a); const { parts: s, spin } = o; if (!(o.o.visible = Math.hypot(o.o.position.x - cam.position.x, o.o.position.z - cam.position.z) < far)) continue; const inside = o.pilot && p.fp; s.body.visible = !inside; s.dash.visible = inside; this.blur[o.n].opacity = spin * (inside ? .1 : .55); s.disc.visible = s.small.visible = spin > .05; s.disc.rotation.y = s.blades.rotation.y += dt * spin * 23; s.tail.rotation.z += dt * spin * 31; s.blades.visible = !inside || spin < .75;
      s.lamps.visible = !inside && (night || spin > 0); s.lamps.geometry.setDrawRange(0, spin > 0 && this.t % 1.1 < .12 ? 4 : 3); const k = this.loud(o) * spin; if (k > vol) { vol = k; rate = spin; }
      if (spin > .7 && o.below < 9 && (o.pilot || o.auto)) this.blow(o, dt);
    } sound.rotor(vol, rate); this.drift(dt);
  }
  blow(o, dt) {                                              // dust that is pushed outwards below the rotor, spray over the lake
    if (this.game.world.lake.over(o.x, o.z)) { if (Math.random() < dt * 40 * (1 - o.below / 9)) { const a = Math.random() * 6.283, r = 3 + Math.random() * 3; this.game.fx.puff('spray', o.x + Math.cos(a) * r, this.game.ter.lake + .1, o.z + Math.sin(a) * r, Math.cos(a) * 7, 1.6 + Math.random(), Math.sin(a) * 7, { r: .3, grow: 1.8, life: .8, a: .2, c: [.85, .9, .93] }); } return; }
    const { p, v, i } = this.d; if ((this.d.k += dt * 34 * (1 - o.below / 9)) < 1) return; this.d.k = 0; const n = this.d.i++ % v.length, a = Math.random() * 6.283, r = 2 + Math.random() * 2; p.set([o.x + Math.cos(a) * r, o.y - o.below + .3, o.z + Math.sin(a) * r], n * 3); const s = 6 + Math.random() * 5; Object.assign(v[n], { x: Math.cos(a) * s, y: .5 + Math.random(), z: Math.sin(a) * s, t: 1.3 }); this.dust.visible = true;
  }
  drift(dt) {
    if (!this.dust.visible) return; const { p, v } = this.d; let any = false; v.forEach((u, i) => { if (u.t <= 0) return; u.t -= dt; if (u.t <= 0) { p[i * 3 + 1] = -999; return; } any = true; const k = Math.exp(-1.6 * dt); u.x *= k; u.z *= k; p[i * 3] += u.x * dt; p[i * 3 + 1] += u.y * dt; p[i * 3 + 2] += u.z * dt; }); this.dust.visible = any; this.dust.geometry.attributes.position.needsUpdate = true;
  }
}

export class Fly {
  constructor(game) { this.game = game; this.D = 11.5; this.v = new THREE.Vector3(); this.tilt = new THREE.Quaternion(); this.next = new THREE.Vector3(); }
  enter(o) { const { p, helis } = this.game; p.heli = o; o.pilot = true; o.auto = false; o.goal = null; helis.loosen(o); p.yaw = -o.a - Math.PI / 2; p.pitch = -.26; p.v = 0; this.D = 8; }
  leave() { const { p } = this.game, o = p.heli; if (!o) return; o.pilot = false; o.auto = !this.landed; o.think = 3; o.tries = 0; p.heli = null; }
  get landed() { const o = this.game.p.heli; return !!o && o.on && o.v.length() < 2.5; }
  beside() {                                                 // where the pilot gets out
    const { p: { heli: o }, phys, solid } = this.game, C = Math.cos(o.a), S = Math.sin(o.a); for (const [u, w] of [[.5, -2], [.5, 2], [3.4, 0], [-1.6, -2], [-1.6, 2]]) {
      const x = o.x + C * u - S * w, z = o.z + S * u + C * w, r = phys.ray(x, o.y + 1.9, z, 0, -1, 0, 4.4, SOLID, o.body); if (!r) continue; const y = o.y + 1.9 - r.t; if (phys.fits(solid.body, { x, y: y + 1, z }, SOLID, o.body) && !solid.shut(x, y, z)) return [x, z, y];
    } return [o.x, o.z, o.y + TOP + .1];
  }
  step() {
    const { p, input } = this.game, o = p.heli, a = input.axes, { stick } = input, fwd = clamp(a.fwd - stick.y, -1, 1), side = clamp(a.side + stick.x, -1, 1), S = Math.sin(p.yaw), C = Math.cos(p.yaw), f = fwd * (fwd > 0 ? FEEL.top : FEEL.back), s = side * FEEL.side;
    o.wish.x = -S * f + C * s; o.wish.z = -C * f - S * s; o.wish.y = input.down('Space') ? FEEL.climb : input.down('ShiftLeft', 'ShiftRight', 'KeyQ') ? -FEEL.sink : 0; o.wish.a = -p.yaw - Math.PI / 2; p.v = o.v.length();
  }
  out() {                                                    // jumps out to the left, or just steps out when it is low
    const { game, v } = this, { p, phys, solid } = game, o = p.heli, C = Math.cos(o.a), S = Math.sin(o.a), at = [[0, -2, -.3], [0, 2, -.3], [2.8, 0, -.4], [0, 0, -2.2]].map(([u, w, d]) => ({ x: o.x + C * u - S * w, y: o.y + d, z: o.z + S * u + C * w })).find(q => phys.fits(solid.body, { x: q.x, y: q.y + 1, z: q.z }, SOLID, o.body) && !solid.shut(q.x, q.y, q.z)); if (!at) return;
    v.copy(o.v); if (o.below > 6) { game.use(game.chute, at.x, at.y, at.z, v); return; } game.use(game.walk, at.x, at.z, at.y); p.ground = false; p.vy = Math.min(0, v.y); game.walk.vel.set(v.x, 0, v.z);
  }
  ahead() { const { p } = this.game, v = p.heli.v; return this.next.set(p.pos.x + v.x * 2.2, 0, p.pos.z + v.z * 2.2); }      // sharp photos are loaded for this place
  update(dt) {
    const { p, cam, phys } = this.game, o = p.heli, g = o.o; p.pos.copy(g.position); const { x, y, z } = p.pos, q = cam.position; cam.rotation.set(p.pitch, p.yaw, 0);
    if (p.fp) { q.set(1.15, 1.62, 0).applyQuaternion(g.quaternion).add(g.position); this.tilt.setFromAxisAngle(Y, -heading(g.quaternion)).invert().premultiply(g.quaternion); cam.quaternion.premultiply(this.tilt); }
    else {
      const d = this.v.set(Math.sin(p.yaw) * Math.cos(p.pitch), -Math.sin(p.pitch), Math.cos(p.yaw) * Math.cos(p.pitch)), r = phys.ray(x, y + 2.6, z, d.x, d.y, d.z, 12, seek('ground', 'fixed')), D = r ? Math.max(1, r.t - .5) : 11.5; this.D = D < this.D ? D : this.D + (D - this.D) * Math.min(1, dt * 2.5); q.set(x + d.x * this.D, y + 2.6 + d.y * this.D, z + d.z * this.D);
    } const fov = 68 + Math.min(12, p.v * .2); cam.fov += (fov - cam.fov) * Math.min(1, dt * 4); cam.updateProjectionMatrix();
  }
}
