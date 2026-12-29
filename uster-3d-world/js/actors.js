// Things that move on their own: traffic, pedestrians and trains. All of them have step (60 times a second) and draw or show (every picture).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pairs, triples, tint } from './town.js';
import { PAINT } from './props.js';
import { U } from './materials.js';
import { nearOnly } from './pool.js';
import { IS, Mover, BUILT } from './physics.js';
import { SIZE, ground, heading, upright, touching } from './cars.js';
const Y = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), Q = new THREE.Quaternion(), P = new THREE.Quaternion(), E = new THREE.Euler(), rnd = Math.random;

class Net {                                             // street graph with arc-length lookup. A sixth number says that an edge goes through an underpass
  constructor(edges) { this.e = edges.map(([a, b, wd, ni, p, lo]) => { const P = pairs(p), s = [0]; for (let i = 1; i < P.length; i++) s.push(s[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); return { a, b, wd, P, s, L: s.at(-1), y: lo ? -99 : undefined }; }); this.at = new Map(); this.e.forEach(e => { for (const n of [e.a, e.b]) (this.at.get(n) || this.at.set(n, []).get(n)).push(e); }); }
  pos(e, dir, t, off, out) { const s = dir > 0 ? t : e.L - t; let i = 1; while (i < e.s.length - 1 && e.s[i] < s) i++; const a = e.P[i - 1], b = e.P[i], l = e.s[i] - e.s[i - 1] || 1, k = (s - e.s[i - 1]) / l, dx = (b[0] - a[0]) / l * dir, dz = (b[1] - a[1]) / l * dir; out.x = a[0] + (b[0] - a[0]) * k - dz * off; out.z = a[1] + (b[1] - a[1]) * k + dx * off; out.dx = dx; out.dz = dz; return out; }
  near(p, r0, r1) { for (let i = 0; i < 40; i++) { const e = this.e[rnd() * this.e.length | 0], q = e.P[e.P.length >> 1], d = Math.hypot(q[0] - p.x, q[1] - p.z); if (d > r0 && d < r1) return e; } return null; }
  next(o) { const n = o.dir > 0 ? o.e.b : o.e.a, c = this.at.get(n).filter(e => e !== o.e), e = c.length ? c[rnd() * c.length | 0] : o.e; o.t -= o.e.L; o.dir = e === o.e ? -o.dir : e.a === n ? 1 : -1; o.e = e; }
}

const wide = (a, b) => 1.7 + 1.2 * Math.abs(a.dx * b.dz - a.dz * b.dx);      // room a car needs beside the way of another one
const lane = e => THREE.MathUtils.clamp(e.wd / 4, 1.08, 1.9);      // distance from the middle of the road; two cars can always pass, and those on a divided road stay on their half
export class Traffic {
  constructor(w, ter, n) {                                 // the cars are drawn together with the parked ones, see draw
    this.net = new Net(w.graph.e); this.ter = ter; this.join(); this.time = 0; this.gates = new Map(); this.line = new Map(); this.grp = new THREE.Group(); this.c = Array.from({ length: n }, (_, i) => ({ o: new THREE.Object3D(), m: new Mover(), n: i, body: null, hit: null, x: 0, z: 0, k: i % 3, col: new THREE.Color(PAINT[(i * 5) % PAINT.length]).toArray(), v: 0, e: null, t: 0, dir: 1, q: {}, a: null }));
    const l = this.lights = new THREE.InstancedMesh(new THREE.SphereGeometry(.085, 6, 4), new THREE.MeshBasicMaterial(), n * 4 + 4); l.frustumCulled = false; l.visible = false; for (let i = 0; i < n * 4 + 4; i++) l.setColorAt(i, new THREE.Color(i % 4 < 2 ? 0xfff1d0 : 0xff2010)); this.grp.add(l);
  }
  draw(cars, view, night, used) {                          // cars: one pool per body shape; used: cars the player has moved
    const { lights } = this, M = new THREE.Matrix4(), L = new THREE.Matrix4(); lights.visible = night > .3; for (const p of cars) p.begin(); let n = 0;
    for (const { o, k, col, gone } of [...this.c, ...used]) {
      if (!o.visible) continue; const { x, z } = o.position, d = view.far(x, z); if (d > cars[k].keep && !view.sees(x, z, 4)) continue; o.updateMatrix(); cars[k].move(o.matrix, col, d);
      if (lights.visible && d < 300 && gone !== false) for (let i = 0; i < 4; i++) { lights.setMatrixAt(n, M.multiplyMatrices(o.matrix, L.makeTranslation(i < 2 ? 2.02 : -2.04, .62, i % 2 ? .55 : -.55))); n++; }
    }
    for (const p of cars) p.flush(); if (lights.visible) { lights.count = n; lights.instanceMatrix.needsUpdate = true; }
  }
  // ---- on the route: a body that is told how fast to move; when it ends up slower or elsewhere, something has hit it
  step(h, game) {
    const { p, cars, people, helis } = this.game = game, you = p.pos, inWay = [...cars.used.filter(c => c !== p.car && Math.hypot(c.x - you.x, c.z - you.z) < 400), ...helis.low]; if (!p.heli && you.y - this.ter.at(you.x, you.z, you.y) < 3) inWay.push(you); this.time += h;
    for (const c of this.c) {
      const far = c.e ? Math.hypot(c.x - you.x, c.z - you.z) : 1e9; if (far > 360 && !this.start(c, you)) continue; if (c.body) { if (far > 95) this.drop(c); } else if (far < 70) this.solid(c); if (!c.e) continue; if (c.hit != null) { this.rest(c, h, inWay, cars); continue; }
      const q = this.net.pos(c.e, c.dir, c.t, lane(c.e) + c.shift, c.q), left = c.e.L - c.t; let want = c.e.wd > 7 ? 12.5 : 8.3; if (left < 10) want = Math.min(want, 5.5);
      const ahead = (o, side, gap) => { const dx = o.x - q.x, dz = o.z - q.z, f = dx * q.dx + dz * q.dz; if (f > .5 && f < 13 && Math.abs(-dx * q.dz + dz * q.dx) < side) want = Math.min(want, Math.max(0, (f - gap) * 1.2)); };
      let by = 0; for (const o of inWay) { if (Math.abs(o.y - c.y) > 3) continue; const dx = o.x - q.x, dz = o.z - q.z, f = dx * q.dx + dz * q.dz, w = -dx * q.dz + dz * q.dx + c.shift; let k = 0;
        if (f > -5 && f < 18 && Math.abs(w) < 2) { k = w > 0 ? w - 2 : w + 2; if (Math.abs(k) > 1.4) k = (c.stuck > 3 || c.shift < -1.5) && lane(c.e) + w - 2.1 > .7 - c.e.wd / 2 && (c.shift < -1 || !this.oncoming(c)) ? w - 2.1 : 0; if (o === you && k > -1.5) k = 0; if (Math.abs(k) > Math.abs(by)) by = k; }
        const before = want; ahead(o, 1.7, o === you ? 6 : 8); if (k && want < before) want = Math.max(want, 1.8); }      // drives around what stands in its lane, through the other lane if that is free
      const sway = THREE.MathUtils.clamp(by - c.shift, -1, 1) * Math.min(1.4, c.v * .6); c.shift += sway * h; for (const o of this.c) if (o !== c && o.e) { if (this.yields(c, o)) ahead(o, wide(c.q, o.q), 6); if (o.e === c.e && o.dir === c.dir && o.t > c.t && o.t - c.t < 14) want = Math.min(want, Math.max(0, (o.t - c.t - 6.2) * 1.2)); }      // in a curve the car in front is not straight ahead
      for (const o of people.p) if (o.e && !o.hide && Math.abs(o.y - c.y) < 3) ahead(o, 1.1, 4.5); want = Math.min(want, this.turn(c, left, h));
      c.stuck = want < .3 ? c.stuck + h : Math.max(0, c.stuck - h); if (c.stuck > 14 && (far > 45 || (c.stuck > 40 && !game.view.sees(c.x, c.z, 4)))) { this.end(c); continue; }
      c.v = c.back ? 0 : c.v + THREE.MathUtils.clamp(want - c.v, -9 * h, 3 * h); c.t += c.v * h; let g = 0; while (c.t > c.e.L && g++ < 5) this.net.next(c); this.net.pos(c.e, c.dir, Math.min(c.t, c.e.L), lane(c.e) + c.shift, q);
      const A = Math.atan2(q.dz, q.dx) + Math.atan2(sway, c.v + 1), gap = Math.hypot(q.x - c.x, q.z - c.z); if (c.a === null) { c.a = A; c.x = q.x; c.z = q.z; c.m.set(V.set(q.x, ground(this.ter, q.x, q.z, A, Q, c.e.y), q.z), Q); } let d = A - c.a; d -= Math.round(d / 6.2832) * 6.2832;
      if (c.back) { const s = Math.min(1, 1.6 * h / (gap || 1)); c.a += d * Math.min(1, h * 1.5); c.x += (q.x - c.x) * s; c.z += (q.z - c.z) * s; if (gap < .3) c.back = false; }                    // rolls back into its lane after a crash
      else { const k = Math.min(1, h * 7 + (gap > 12 ? 1 : 0)); c.a += d * Math.min(1, h * 5); c.x += (q.x - c.x) * k; c.z += (q.z - c.z) * k; }
      V.set(c.x, ground(this.ter, c.x, c.z, c.a, Q, c.e.y), c.z); c.y = V.y; if (!c.body) { c.m.next(V, Q); continue; }
      const B = c.body, t = B.translation(); c.cmd.set(V.x - t.x, V.y - t.y, V.z - t.z).divideScalar(h); if (c.cmd.length() > 40) { B.setTranslation(V, true); B.setRotation(Q, true); c.cmd.set(0, 0, 0); }
      P.copy(B.rotation()).invert().premultiply(Q); if (P.w < 0) P.set(-P.x, -P.y, -P.z, -P.w); B.setLinvel(c.cmd, true); B.setAngvel({ x: 2 * P.x / h, y: 2 * P.y / h, z: 2 * P.z / h }, true);
    }
  }
  oncoming(c) {
    const { q } = c; return this.c.some(o => { if (o === c || !o.e || o.q.dx * q.dx + o.q.dz * q.dz > -.5) return false; const dx = o.x - q.x, dz = o.z - q.z, f = dx * q.dx + dz * q.dz; return f > 0 && f < 40 && Math.abs(-dx * q.dz + dz * q.dx) < 6; });
  }
  yields(c, o) {                                             // does c have to keep behind o? Not if o comes the other way; if they cross and see each other, one of them goes
    if (o.hit != null || o.back) return true; const a = c.q, b = o.q, d = a.dx * b.dx + a.dz * b.dz; if (d > .6) return true; if (d < -.6) return o.shift < -1.2 && (c.shift > -1.2 || o.n < c.n); const x = c.x - o.x, z = c.z - o.z, f = x * b.dx + z * b.dz, sees = f > .5 && f < 13 && Math.abs(-x * b.dz + z * b.dx) < wide(a, b);
    return !sees || (o.gate && !c.gate) || (!!o.gate === !!c.gate && o.n < c.n);
  }
  after(cars) {
    for (const c of this.c) {
      const B = c.body; if (!B || !c.e) continue; const t = B.translation(); c.m.next(t, B.rotation()); c.x = t.x; c.y = t.y; c.z = t.z; if (c.hit != null) { c.a = heading(c.m.q1); continue; }
      const v = B.linvel(); if (Math.hypot(v.x - c.cmd.x, v.y - c.cmd.y, v.z - c.cmd.z) > 1.2) { c.hit = 0; c.v = 0; cars.is(B, 'active'); B.setGravityScale(1, true); B.enableCcd(true); }
    }
  }
  show(a) { for (const c of this.c) if (c.e) c.m.show(c.o, a); }
  start(c, you) {                                            // a new place out of sight; false if there is none right now
    const e = this.net.near(you, c.e ? 170 : 40, 330); if (c.e) this.end(c); if (!e) return false; const t = rnd() * e.L, dir = rnd() < .5 ? 1 : -1; this.net.pos(e, dir, t, lane(e), c.q); if (this.c.some(k => k !== c && k.e && Math.hypot(k.x - c.q.x, k.z - c.q.z) < 14)) return false;
    Object.assign(c, { e, t, dir, a: null, v: 5, hit: null, back: false, stuck: 0, shift: 0, x: c.q.x, y: this.ter.at(c.q.x, c.q.z, e.y), z: c.q.z }); c.o.visible = true; return true;
  }
  end(c) { if (c.body) this.free(c); this.let(c); c.e = null; c.o.visible = false; }
  solid(c) { if (c.a === null) return; c.body = this.game.cars.body(c.k, c.m.p1, c.m.q1, 'traffic'); c.body.setGravityScale(0, true); c.cmd = new THREE.Vector3(); }
  free(c) { this.game.phys.world.removeRigidBody(c.body); c.body = c.hit = null; }
  drop(c) { if (c.hit != null) this.end(c); else this.free(c); }
  rest(c, h, inWay, cars) {                                  // hit: rolls out, waits, gets back on its wheels and into its lane if that is clear
    const B = c.body, l = B.linvel(); c.hit = Math.hypot(l.x, l.y, l.z) < .5 ? c.hit + h : Math.max(0, c.hit - h); if (c.hit < 3) return; if (upright(c.m.q1) < .8) { cars.right(c); c.hit = 1.5; return; }
    let t = c.t, D = 1e9; for (let k = Math.max(0, c.t - 20); k < Math.min(c.e.L, c.t + 25); k++) { const o = this.net.pos(c.e, c.dir, k, lane(c.e), c.q), d = Math.hypot(o.x - c.x, o.z - c.z); if (d < D) { D = d; t = k; } } c.t = Math.min(c.e.L, t + 1.5);      // the nearest place in its lane
    const away = Math.hypot(c.x - this.game.p.pos.x, c.z - this.game.p.pos.z), busy = o => o !== c && Math.min(Math.hypot(o.x - c.q.x, o.z - c.q.z), Math.hypot(o.x - (c.q.x + c.x) / 2, o.z - (c.q.z + c.z) / 2)) < 3.2;
    const side = [0, .7, -.7, -1.3].find(k => { const q = this.net.pos(c.e, c.dir, c.t, lane(c.e) + k, c.q); return Math.hypot(q.x - c.x, q.z - c.z) < 14 && !inWay.some(busy) && !this.c.some(o => o.e && busy(o)); });
    if (side === undefined) { if (c.hit > 12 && (away > 45 || c.hit > 40 || !this.game.view.sees(c.x, c.z, 4))) this.end(c); return; }
    c.shift = side; c.hit = null; c.back = true; c.v = c.stuck = 0; c.cmd.set(0, 0, 0); B.setLinvel(c.cmd, true); cars.is(B, 'traffic'); B.setGravityScale(0, true); B.enableCcd(false);
  }
  // ---- junctions: one direction at a time, the car from the right first
  join() {                                                   // crossings only a few metres apart count as one
    const { at } = this.net, up = this.up = new Map(), top = n => { while (up.has(n)) n = up.get(n); return n; }; this.top = top;
    for (const [n, E] of at) if (E.length > 2) for (const e of E) { const m = e.a === n ? e.b : e.a, a = top(n), b = top(m); if (e.L < 15 && a !== b && at.get(m)?.length > 2) up.set(a, b); }
  }
  let(c) { for (const k of ['gate', 'prev']) this.leave(c, k); this.line.delete(c); }
  leave(c, k) { const g = c[k]; c[k] = null; if (g && g !== c.gate && g !== c.prev) { g.in.delete(c); if (!g.in.size) g.e = null; } }
  turn(c, left, h) {                                         // returns the speed allowed at this point
    const to = c.dir > 0 ? c.e.b : c.e.a, at = this.net.at.get(to), n = this.top(to); for (const k of ['prev', 'gate']) if (c[k] && c[k].e !== c.e && c.t > c[k].r + 4 && !(c.e.L < 15 && c[k].n === n)) this.leave(c, k); if (left > 20 || at.length < 3 || c.gate?.n === n) return 99;
    let g = this.gates.get(n); if (!g) this.gates.set(n, g = { n, e: null, in: new Set(), r: Math.min(8, Math.max(...at.map(e => e.wd)) / 2 + 2.6) });      // r: from the middle to where cars wait
    if (left > g.r + 9) return 99; let w = this.line.get(c); if (!w || w.n !== n) this.line.set(c, w = { n, t: 0, dx: c.q.dx, dz: c.q.dz }); if (left < g.r + 4) w.t += h;
    const right = [...this.line].some(([o, u]) => o !== c && u.n === n && o.e !== c.e && u.dx * w.dz - u.dz * w.dx > .4 && o.e.L - o.t < g.r + 6); if ((!g.e || g.e === c.e) && (!right || w.t > 2.5) || (w.t > 7 && ![...g.in].some(o => o.v > .3)) || w.t > 25) { this.leave(c, 'prev'); c.prev = c.gate; this.line.delete(c); g.e = c.e; g.in.add(c); c.gate = g; return 99; }
    return Math.max(0, (left - g.r) * 1.2);
  }
}

const WALK = 'attribute vec3 aJ;attribute float aW;\nvec3 swing(vec3 p,float y){float a=(aW-step(5.,aW)*10.)*aJ.y,c=cos(a),s=sin(a);p.y-=y;return vec3(p.x,p.y*c-p.z*s+y,p.y*s+p.z*c);}\n';
export class People {                                     // each person is one copy of a single shape; the vertex shader moves arms and legs
  constructor(net, ter, n, faces) {                       // faces: metres up to which the finer figure is used; feet: ways through underpasses, walked to and fro
    this.net = net; this.feet = new Net(ter.levels.d.feet.map((p, i) => [-2 * i - 1, -2 * i - 2, -.4, -1, p.map(v => v / 10), 1])); this.ter = ter; this.n = n; this.faces = faces; this.grp = new THREE.Group(); const mat = new THREE.MeshStandardMaterial({ roughness: .8 }), depth = new THREE.MeshDepthMaterial();
    mat.onBeforeCompile = s => {                              // aW + 10: under the lamps of an underpass
      s.uniforms.uNight = U.night; s.vertexShader = WALK + 'attribute vec4 aC;varying vec3 vC;varying float vG;\n' + s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal=swing(normal,0.);').replace('#include <begin_vertex>', `vec3 transformed=swing(position,aJ.x);vG=step(5.,aW)*(.62+.38*normal.y);
    float v=aJ.z<.5?aC.x:aJ.z<1.5?aC.y:aJ.z<2.5?aC.z:aJ.z<3.5?aC.w:2236962.;vC=pow(vec3(floor(v/65536.),mod(floor(v/256.),256.),mod(v,256.))/255.,vec3(2.2));`); s.fragmentShader = 'uniform float uNight;varying vec3 vC;varying float vG;\n' + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb=vC;').replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse+=material.diffuseColor*vG*uNight*vec3(.42,.39,.33);');
    }; depth.onBeforeCompile = s => { s.vertexShader = WALK + s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed=swing(position,aJ.x);'); };
    this.lod = [this.figure(1), this.figure(0)].map(g => { for (const [k, w] of [['aW', 1], ['aC', 4]]) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(n * w), w).setUsage(THREE.DynamicDrawUsage)); const m = nearOnly(new THREE.InstancedMesh(g, mat, n)); m.customDepthMaterial = depth; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.grp.add(m); return m; });
    const pick = a => a[rnd() * a.length | 0]; this.p = Array.from({ length: n }, () => ({
      e: null, t: 0, dir: 1, side: 1, v: 1.05 + rnd() * .5, s: .92 + rnd() * .14, ph: rnd() * 6, q: {}, col: [pick([0x2b3a55, 0x7a2e2e, 0x44503a, 0xc9c2b4, 0x26282c, 0x8a6d3b, 0x4f6f8a, 0xb8b8b8, 0x6b4a6b]), pick([0x24304a, 0x1d1f23, 0x55504a, 0x8b7f6a, 0x39424e]), pick([0xe0b394, 0xd29d7a, 0xa8754f, 0x7a5236, 0xecc4a8]), pick([0x1c1511, 0x4a2f1c, 0x8a6236, 0xb9b2a6, 0x2b1d14, 0xc79a55])]
    }));
  }
  figure(fine) {                                          // aJ: height of the joint, how far it swings, colour (0 top, 1 trousers, 2 skin, 3 hair, 4 shoes)
    const G = [], add = (g, col, x, y, z, swing = 0, rx = 0) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); if (rx) g.rotateX(rx); g.translate(x, y, z); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([y, swing, col], i * 3); g.setAttribute('aJ', new THREE.BufferAttribute(a, 3)); G.push(g); };
    const cap = (r, l, y) => (fine ? new THREE.CapsuleGeometry(r, l, 3, 9) : new THREE.CylinderGeometry(r * .95, r * .95, l + r * 1.3, 5)).translate(0, y, 0), ball = (r, a, b, ...c) => new THREE.SphereGeometry(r, ...(fine ? [a, b] : [6, 4]), ...c);
    add(cap(.15, .34, .2).scale(1.18, 1, .78), 0, 0, 1.02, 0, 0, .04); add(ball(.17, 10, 7).scale(1.05, .8, .8).translate(0, -.08, 0), 0, 0, 1.02, 0, 0, .04); add(ball(.105, 12, 10).scale(.92, 1.14, 1), 2, 0, 1.64, .02); add(new THREE.CylinderGeometry(.05, .055, .12, fine ? 8 : 4).translate(0, -.13, 0), 2, 0, 1.64, .02);
    add(ball(.114, 12, 8, 0, 6.3, 0, 1.75).scale(.96, 1.12, 1.04).rotateX(-.35), 3, 0, 1.655, .012);
    for (const s of [1, -1]) {
      for (const g of fine ? [cap(.072, .34, -.22), cap(.058, .34, -.62)] : [cap(.066, .74, -.42)]) add(g, 1, .09 * s, .92, 0, .5 * s); add(new THREE.BoxGeometry(.1, .08, .26).translate(0, -.87, .05), 4, .09 * s, .92, 0, .5 * s);
      for (const g of fine ? [cap(.05, .24, -.16), cap(.043, .22, -.42)] : [cap(.047, .5, -.29)]) add(g, 0, .225 * s, 1.42, 0, -.42 * s); if (fine) add(ball(.045, 7, 5).translate(0, -.6, 0), 2, .225 * s, 1.42, 0, -.42 * s);
    } return mergeGeometries(G);
  }
  group(n, fine = true) {                                    // more figures that stand where they are told; aW: how far arms and legs swing, aC: colours of top, trousers, skin and hair
    const { geometry: g, material, customDepthMaterial } = this.lod[fine ? 0 : 1], k = new THREE.BufferGeometry(); for (const a in g.attributes) k.setAttribute(a, g.attributes[a]); k.setAttribute('aW', new THREE.InstancedBufferAttribute(new Float32Array(n), 1)); k.setAttribute('aC', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)); const m = new THREE.InstancedMesh(k, material, n); m.customDepthMaterial = customDepthMaterial; m.receiveShadow = true; m.frustumCulled = false; return m;
  }
  single() {                                                 // one more figure, for the player seen from outside
    const m = nearOnly(this.group(1)), { aW, aC } = m.geometry.attributes; aW.array[0] = .35; aC.array.set([0xd8232a, 0x24282b, 0xe0b394, 0x2b1d14]); m.setMatrixAt(0, new THREE.Matrix4()); m.castShadow = true; return m;
  }
  step(h, game) {
    const { p: you, cars, traffic, solid, phys, sound } = this.game = game, foot = (p, x = p.x, z = p.z) => this.ter.walk(x, z, p.e?.y), pl = you.pos, danger = []; this.n1 = (this.n1 || 0) + 1; if (you.car) danger.push(you.car); for (const o of game.helis.low) if (!o.still) danger.push(o); for (const c of [...cars.used, ...traffic.c]) if (c !== you.car && c.body && (c.hit != null || c.gone === false) && !c.still) danger.push(c);
    this.p.forEach((p, i) => {
      if (!p.e || Math.hypot(p.x - pl.x, p.z - pl.z) > 130) { const e = (i < Math.min(5, this.n / 4) && this.feet.near(pl, 0, 120)) || this.net.near(pl, p.e ? 60 : 6, 120); if (e) { p.e = e; p.t = rnd() * e.L; p.dir = rnd() < .5 ? 1 : -1; p.side = rnd() < .5 ? 1 : -1; p.a = p.lit = null; p.off = p.up = 0; p.jump = null; p.net = e.y && e.wd < 0 ? this.feet : this.net; } else if (!p.e) return; }
      p.x0 = p.x; p.z0 = p.z; for (const c of danger) this.dodge(p, c, h, phys, sound); if (p.jump) return this.leap(p, h, phys);
      if ((this.n1 + i) % 6 === 0) p.halt = this.crossing(p, traffic.c); const close = p.halt || Math.hypot(p.x - pl.x, p.z - pl.z) < 1.1 && !you.car && !you.heli && Math.abs(pl.y - foot(p)) < 2, v = close || p.wait > 0 ? 0 : p.v; p.wait -= h; p.t += v * h; p.ph += v * h * 4.1; let g = 0; while (p.t > p.e.L && g++ < 5) p.net.next(p); const o = p.net.pos(p.e, p.dir, p.t, p.side * (p.e.wd / 2 + 1.05 - p.off), p.q), A = Math.atan2(o.dx, o.dz);
      if (p.a == null) { p.a = A; p.x = p.x0 = o.x; p.z = p.z0 = o.z; } let d = A - p.a; d -= Math.round(d / 6.2832) * 6.2832; p.a += d * Math.min(1, h * 5); const gap = Math.hypot(o.x - p.x, o.z - p.z), k = Math.min(1, h * 2.5, 2.4 * h / (gap || 1)); let x = p.x + (o.x - p.x) * k, z = p.z + (o.z - p.z) * k; if (gap > 8 && (p.hide || Math.hypot(p.x - pl.x, p.z - pl.z) > 50)) { x = p.x0 = o.x; z = p.z0 = o.z; }
      if ((this.n1 + i) % 4 === 0) {                           // garden walls and houses beside the path: walk nearer to the road
        const y = foot(p) + .5, at = (s, f) => { const X = o.x + o.dx * f + o.dz * p.side * s, Z = o.z + o.dz * f - o.dx * p.side * s, D = Math.hypot(X - p.x, Z - p.z) || 1; return D < 6 && phys.ray(p.x, y, p.z, (X - p.x) / D, 0, (Z - p.z) / D, D, BUILT); };
        p.tight = !!(at(0, .9) || at(-.35, .5)); p.room = !p.tight && p.off > 0 && !at(-.8, 1.5);
      }
      if (p.tight) p.off = Math.min(p.e.wd / 2 + .6, p.off + 1.6 * h); else if (p.room) p.off = Math.max(0, p.off - .25 * h);
      if ((x !== p.x || z !== p.z) && p.tight) { const D = Math.hypot(x - p.x, z - p.z) || 1; if (phys.ray(p.x, foot(p) + .5, p.z, (x - p.x) / D, 0, (z - p.z) / D, D + .2, BUILT)) { x = p.x; z = p.z; if ((p.stop = (p.stop || 0) + h) > 5) { p.e = null; p.stop = 0; } } else p.stop = 0; if (!p.e) return; }
      p.x = x; p.z = z; p.y = foot(p); this.aside(p, traffic.c, h); p.w = v ? Math.sin(p.ph) : 0; p.hide = !p.e.y && solid.inside(p.x, p.z); if (p.lit == null || (this.n1 + i) % 8 === 0) p.lit = p.e.y && this.ter.levels.hall(p.x, p.y + .5, p.z) ? 10 : 0;
    });
  }
  aside(p, cars, h) {                                        // never inside a car
    for (const c of cars) { const dx = p.x - c.x, dz = p.z - c.z; if (dx > 7 || dx < -7 || dz > 7 || dz < -7 || !c.e || c.a == null || Math.abs(c.y - p.y) > 3) continue; const C = Math.cos(c.a), S = Math.sin(c.a), u = dx * C + dz * S, w = -dx * S + dz * C; if (u < -2.6 || u > 2.6 + c.v * .3 || Math.abs(w) > 1.2) continue; if (c.v > .5 && Math.abs(w) < 1 && !p.jump) { const k = w < 0 ? 1 : -1; return this.jump(p, S * k, -C * k, this.game.phys); } const k = (w < 0 ? -1 : 1) * Math.min(1.25 - Math.abs(w), 4 * h); if (u < 2.6) { p.x -= S * k; p.z += C * k; } }
  }
  crossing(p, cars) {                                        // would the next steps lead in front of a moving car?
    const gx = p.q.x - p.x, gz = p.q.z - p.z, G = Math.hypot(gx, gz), X = p.x + (G > .4 ? gx / G : p.q.dx), Z = p.z + (G > .4 ? gz / G : p.q.dz); for (const c of cars) { if (!c.e || c.v < .3 || Math.abs(c.x - p.x) > 22 || Math.abs(c.z - p.z) > 22 || Math.abs(c.y - p.y) > 3) continue; const dx = X - c.x, dz = Z - c.z, f = dx * c.q.dx + dz * c.q.dz, w = -dx * c.q.dz + dz * c.q.dx, ux = p.x - c.x, uz = p.z - c.z, now = Math.abs(-ux * c.q.dz + uz * c.q.dx); if (f > -3 && f < 4 + c.v * 1.3 && Math.abs(w) < 1.7 && now > 1.15 && Math.abs(w) < now) return true; } return false;
  }
  dodge(p, c, h, phys, sound) {                              // is this car about to hit me? Then leap to the side that is free
    if (Math.abs(c.x - p.x) > 45 || Math.abs(c.z - p.z) > 45 || !c.body || Math.abs(c.body.translation().y - p.y) > 3) return; const v = c.body.linvel(), s = Math.hypot(v.x, v.z), dx = p.x - c.x, dz = p.z - c.z, [L, W] = c.size || SIZE[c.k]; if (s < 1) { if (!p.jump && touching(c, p, L + .3, W + .3, .1, .1)) this.jump(p, dx, dz, phys); return; }
    const fx = v.x / s, fz = v.z / s, f = dx * fx + dz * fz, w = -dx * fz + dz * fx, side = w >= 0 ? 1 : -1, C = Math.abs(Math.cos(c.a) * fx + Math.sin(c.a) * fz), S = Math.sqrt(Math.max(0, 1 - C * C)), half = (S * L + C * W) / 2, front = (C * L + S * W) / 2;      // a car that slides sideways is as wide as it is long
    if (p.jump) { if (f < front + .9 && f > -front - .3 && Math.abs(w) < half + .45) { p.x += -fz * side * 9 * h; p.z += fx * side * 9 * h; } return; } if (f < -front - .3 || f > front + .7 + s * .95 || Math.abs(w) > half + .8) return;
    if (!(p.loud > 0) && s > 5 && !p.hide) { p.loud = 1; sound.shout(1 / (1 + Math.hypot(dx, dz) / 12), p.s); } this.jump(p, -fz * side, fx * side, phys, half + .6 - Math.abs(w));
  }
  jump(p, x, z, phys, need = 1) {                            // need: metres of room; the other side only if there is a wall in the way
    const l = Math.hypot(x, z) || 1, y = this.ter.walk(p.x, p.z, p.e.y) + .6; x /= l; z /= l; if (phys.ray(p.x, y, p.z, x, 0, z, need, BUILT)) { const o = phys.ray(p.x, y, p.z, -x, 0, -z, 3.5, BUILT); if (!o) { x = -x; z = -z; } else p.door = true; }      // no room on either side: into the nearest doorway
    p.jump = { x, z, t: 0 };
  }
  leap(p, h, phys) {                                         // 0,45 s in the air, 2,3 m to the side, then a few seconds of standing and staring
    const j = p.jump, s = j.t < .45 ? 5.2 * h : 0, y = this.ter.walk(p.x, p.z, p.e.y) + .6; if (s && (p.door || !phys.ray(p.x, y, p.z, j.x, 0, j.z, s + .25, BUILT))) { p.x += j.x * s; p.z += j.z * s; } j.t += h; p.up = Math.max(0, Math.sin(Math.min(1, j.t / .45) * Math.PI)) * .35; p.w = j.t < .45 ? 1 : 0;
    if (p.door) p.hide = !p.e.y && this.game.solid.inside(p.x, p.z); if (j.t > .45) { p.door = false; p.jump = null; p.up = 0; p.wait = 1.5 + rnd() * 1.5; p.loud = 0; }
  }
  draw(view, a) {
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), n = [0, 0];
    for (const p of this.p) {
      if (!p.e || p.hide) continue; const d = view.far(p.x, p.z); if (d > 50 && !view.sees(p.x, p.z, 1)) continue; const l = d < this.faces ? 0 : 1, m = this.lod[l], i = n[l]++, { aW, aC } = m.geometry.attributes;
      const x = p.x0 + (p.x - p.x0) * a, z = p.z0 + (p.z - p.z0) * a; m.setMatrixAt(i, M.compose(P.set(x, this.ter.walk(x, z, p.e.y) + p.up + Math.abs(Math.cos(p.ph)) * .025, z), q.setFromAxisAngle(Y, p.a), S.setScalar(p.s))); aW.array[i] = p.w + (p.lit || 0); aC.array.set(p.col, i * 4);
    }
    this.lod.forEach((m, l) => { m.count = n[l]; m.visible = n[l] > 0; const { aW, aC } = m.geometry.attributes; for (const a of [m.instanceMatrix, aW, aC]) a.needsUpdate = true; });
  }
}

export class Trains {                                   // red, white and grey commuter trains of no particular operator
  constructor(w, ter) {
    this.ter = ter; this.w = w; this.grp = new THREE.Group();
    const L = this.all = w.rails.map(r => { const P = triples(r), s = [0]; for (let i = 1; i < P.length; i++) s.push(s[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); return { P, s, L: s.at(-1), P0: P }; }), key = p => Math.round(p[0]) + '|' + Math.round(p[1]);
    // join tracks into long runs, always continuing as straight as possible
    const rev = l => { const P = [...l.P].reverse(); return P; }, used = new Set(), runs = []; const seeds = L.filter(l => l.L > 60).sort((a, b) => Math.min(...a.P.map(p => Math.hypot(...p))) - Math.min(...b.P.map(p => Math.hypot(...p))));
    for (const l of seeds) { if (runs.length > 2 || used.has(l)) continue; let P = [...l.P]; used.add(l); for (let side = 0; side < 2; side++) { for (let g = 0; g < 30; g++) { const e = P.at(-1), b = P.at(-2), d = Math.atan2(e[1] - b[1], e[0] - b[0]); let best = null; for (const m of L) { if (used.has(m)) continue; for (const Q of [m.P, rev(m)]) for (let i = 0; i < Q.length - 1; i++) if (Math.hypot(Q[i][0] - e[0], Q[i][1] - e[1]) < .6) { let a = Math.atan2(Q[i + 1][1] - Q[i][1], Q[i + 1][0] - Q[i][0]) - d; a = Math.abs(a - Math.round(a / 6.2832) * 6.2832); if (a < .35 && (!best || a < best.a)) best = { a, Q: Q.slice(i + 1), m }; } } if (!best) break; used.add(best.m); P.push(...best.Q); } P.reverse(); } const s = [0]; for (let i = 1; i < P.length; i++) s.push(s[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); if (s.at(-1) > 700) runs.push({ P, s, L: s.at(-1) }); }
    const car = end => { const G = [], W = 2.82, b = (x, y, z, w, h, d, c) => G.push(tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c)); b(0, 2.35, 0, 24.4, 2.9, W, 0xe9e9e6); b(0, 1.06, 0, 24.45, .55, W + .02, 0xb5191c); b(0, 3.95, 0, 24, .4, W * .86, 0x55595c); b(0, .62, 0, 20, .4, 2.3, 0x2b2d30); for (const s of [-1, 1]) { b(0, 2.75, s * W / 2, 22, .95, .03, 0x10161a); for (const x of [-6.6, 6.6]) { b(x, 2.18, s * (W / 2 + .012), 1.5, 2.35, .03, 0xb5191c); b(x, 2.7, s * (W / 2 + .03), 1.05, 1.0, .03, 0x10161a); } } for (const x of [-9, -6.4, 6.4, 9]) for (const s of [-.72, .72]) G.push(tint(new THREE.CylinderGeometry(.44, .44, .12, 16).rotateX(Math.PI / 2).translate(x, .5, s), 0x3b3632)); if (end) { b(end * 12.2, 2.2, 0, .5, 2.4, W * .94, 0xb5191c); b(end * 12.42, 2.8, 0, .12, 1.15, W * .84, 0x0c1013); for (const s of [-.95, .95]) b(end * 12.46, 1.6, s, .06, .16, .34, 0xffffff); } else b(0, 4.4, 0, 2.2, .1, 1.5, 0x303336); return mergeGeometries(G); };
    const g = [car(-1), car(0), car(0), car(1)], m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .35, metalness: .1 });
    this.m = Array.from({ length: 8 }, () => new Mover()); this.t = runs.slice(0, 2).map((r, i) => { let st = 0, bd = 1e9; r.P.forEach((p, k) => { const d = Math.hypot(p[0] - 0, p[1] - 15); if (d < bd) { bd = d; st = r.s[k]; } }); const cars = g.map(q => { const o = nearOnly(new THREE.Mesh(q, m)); o.castShadow = o.receiveShadow = true; this.grp.add(o); return o; }); return { r, cars, stop: st, s: i ? r.L - 90 : Math.max(60, st - 260), dir: i ? -1 : 1, v: 14, wait: 0, done: false }; });
  }
  at(r, s, o) { let i = 1; s = THREE.MathUtils.clamp(s, 0, r.L); while (i < r.s.length - 1 && r.s[i] < s) i++; const k = (s - r.s[i - 1]) / (r.s[i] - r.s[i - 1] || 1), a = r.P[i - 1], b = r.P[i]; o.x = a[0] + (b[0] - a[0]) * k; o.z = a[1] + (b[1] - a[1]) * k; o.y = a[2] + (b[2] - a[2]) * k; return o; }
  near(x, z, r, of = this.all) { return of.some(({ P }) => { for (let i = 0; i + 1 < P.length; i++) { const [ax, az] = P[i], dx = P[i + 1][0] - ax, dz = P[i + 1][1] - az, t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1); if (Math.hypot(ax + dx * t - x, az + dz * t - z) < r) return true; } return false; }); }      // is there a track within r metres?
  solid({ R, world }) {                                    // one body per carriage; it pushes everything out of its way
    this.b = this.m.map(() => { const b = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -500, 0)); world.createCollider(R.ColliderDesc.cuboid(12.52, 1.84, 1.41).setTranslation(0, 2.3, 0).setFriction(.8).setCollisionGroups(IS.train), b); return b; });
  }
  step(dt) {
    this.t.forEach((t, n) => {
      const d = (t.stop - t.s) * t.dir; let want = 22; if (!t.done && d > -2) want = Math.min(22, Math.sqrt(Math.max(d, 0) * 1.6)); if (!t.done && d < .5 && d > -8) { t.v = 0; t.wait += dt; if (t.wait > 22) { t.done = true; t.wait = 0; } } else { t.v += THREE.MathUtils.clamp(want - t.v, -3 * dt, .8 * dt); t.v = Math.max(t.v, d > 0 ? .4 : 0); t.s += t.v * dt * t.dir; }
      if (t.s < 52 || t.s > t.r.L - 52) { t.v = 0; t.wait += dt; t.s = THREE.MathUtils.clamp(t.s, 52, t.r.L - 52); if (t.wait > 25) { t.wait = 0; t.dir *= -1; t.done = false; t.v = 2; t.s += t.dir * 2; } }
      t.cars.forEach((c, i) => {
        const s = t.s + (i - 1.5) * 25, a = this.at(t.r, s - 8, {}), b = this.at(t.r, s + 8, {}), m = this.m[n * 4 + i], B = this.b[n * 4 + i], first = !m.p1.y; V.set((a.x + b.x) / 2, (a.y + b.y) / 2 + .26, (a.z + b.z) / 2); Q.setFromEuler(E.set(0, -Math.atan2(b.z - a.z, b.x - a.x), Math.atan2(b.y - a.y, 16), 'YXZ'));
        if (first) { m.set(V, Q); B.setTranslation(V, true); B.setRotation(Q, true); } m.next(V, Q); B.setNextKinematicTranslation(V); B.setNextKinematicRotation(Q); c.visible = this.w.inside(V.x, V.z, 13); if (c.visible !== B.isEnabled()) B.setEnabled(c.visible);
      });
    });
  }
  movers(M, h) { this.t.forEach((t, n) => { if (t.v) t.cars.forEach((c, i) => { const { p1: { x, y, z }, q1 } = this.m[n * 4 + i]; const a = heading(q1); if (c.visible) M.push({ train: true, x, y, z, a, vx: Math.cos(a) * t.v * t.dir, vz: Math.sin(a) * t.v * t.dir, L: 24.4, W: 2.82, r: .12 + t.v * h * 2 }); }); }); }
  show(a) { this.t.forEach((t, n) => t.cars.forEach((c, i) => this.m[n * 4 + i].show(c, a))); }
}
