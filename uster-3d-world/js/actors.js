// Things that move on their own: traffic, pedestrians and trains.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pairs, triples, tint } from './town.js';
import { PAINT } from './props.js';
import { nearOnly } from './pool.js';
const Y = new THREE.Vector3(0, 1, 0), rnd = Math.random;

class Net {                                             // street graph with arc-length lookup
  constructor(w) { this.e = w.graph.e.map(([a, b, wd, ni, p]) => { const P = pairs(p), s = [0]; for (let i = 1; i < P.length; i++) s.push(s[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); return { a, b, wd, P, s, L: s.at(-1) }; }); this.at = new Map(); this.e.forEach(e => { for (const n of [e.a, e.b]) (this.at.get(n) || this.at.set(n, []).get(n)).push(e); }); }
  pos(e, dir, t, off, out) { const s = dir > 0 ? t : e.L - t; let i = 1; while (i < e.s.length - 1 && e.s[i] < s) i++; const a = e.P[i - 1], b = e.P[i], l = e.s[i] - e.s[i - 1] || 1, k = (s - e.s[i - 1]) / l, dx = (b[0] - a[0]) / l * dir, dz = (b[1] - a[1]) / l * dir; out.x = a[0] + (b[0] - a[0]) * k - dz * off; out.z = a[1] + (b[1] - a[1]) * k + dx * off; out.dx = dx; out.dz = dz; return out; }
  near(p, r0, r1) { for (let i = 0; i < 40; i++) { const e = this.e[rnd() * this.e.length | 0], q = e.P[e.P.length >> 1], d = Math.hypot(q[0] - p.x, q[1] - p.z); if (d > r0 && d < r1) return e; } return null; }
  next(o) { const n = o.dir > 0 ? o.e.b : o.e.a, c = this.at.get(n).filter(e => e !== o.e), e = c.length ? c[rnd() * c.length | 0] : o.e; o.t -= o.e.L; o.dir = e === o.e ? -o.dir : e.a === n ? 1 : -1; o.e = e; }
}

const lane = e => Math.max(e.wd / 4, 1.05);               // distance from the middle of the road; two cars can always pass
export class Traffic {
  constructor(w, ter, n) {                                 // the cars are drawn together with the parked ones, see draw
    this.net = new Net(w); this.ter = ter; this.grp = new THREE.Group(); this.c = Array.from({ length: n }, (_, i) => ({ o: new THREE.Object3D(), k: i % 3, col: new THREE.Color(PAINT[(i * 5) % PAINT.length]).toArray(), v: 0, e: null, t: 0, dir: 1, q: {}, a: null }));
    const l = this.lights = new THREE.InstancedMesh(new THREE.SphereGeometry(.085, 6, 4), new THREE.MeshBasicMaterial(), n * 4 + 4); l.frustumCulled = false; l.visible = false; for (let i = 0; i < n * 4 + 4; i++) l.setColorAt(i, new THREE.Color(i % 4 < 2 ? 0xfff1d0 : 0xff2010)); this.grp.add(l);
  }
  draw(cars, view, night, used) {                          // cars: one pool per body shape; used: cars the player has moved
    const { lights } = this, M = new THREE.Matrix4(), L = new THREE.Matrix4(); lights.visible = night > .3; for (const p of cars) p.begin(); let n = 0;
    for (const { o, k, col, gone } of [...this.c, ...used]) {
      if (!o.visible) continue; const { x, z } = o.position, d = Math.hypot(x - view.x, z - view.z); if (d > cars[k].keep && !view.sees(x, z, 4)) continue; o.updateMatrix(); cars[k].move(o.matrix, col, d);
      if (lights.visible && d < 300 && gone !== false) for (let i = 0; i < 4; i++) { lights.setMatrixAt(n, M.multiplyMatrices(o.matrix, L.makeTranslation(i < 2 ? 2.02 : -2.04, .62, i % 2 ? .55 : -.55))); n++; }
    }
    for (const p of cars) p.flush(); if (lights.visible) { lights.count = n; lights.instanceMatrix.needsUpdate = true; }
  }
  update(dt, p, extra) {
    for (const c of this.c) {
      const far = c.e ? Math.hypot(c.o.position.x - p.x, c.o.position.z - p.z) : 1e9;
      if (far > 360) { const e = this.net.near(p, c.e ? 170 : 40, 330); if (!e) { c.o.visible = false; continue; } c.e = e; c.t = rnd() * e.L; c.dir = rnd() < .5 ? 1 : -1; c.a = null; c.v = 5; this.net.pos(e, c.dir, c.t, lane(e), c.q); if (this.c.some(k => k !== c && k.e && Math.hypot(k.o.position.x - c.q.x, k.o.position.z - c.q.z) < 14)) { c.e = null; c.o.visible = false; continue; } c.o.visible = true; }
      const q = this.net.pos(c.e, c.dir, c.t, lane(c.e), c.q); let want = c.e.wd > 7 ? 12.5 : 8.3; if (c.e.L - c.t < 10) want = Math.min(want, 5.5);
      for (const o of [p, ...extra, ...this.c.map(k => k.o.position)]) { if (o === c.o.position) continue; const dx = o.x - q.x, dz = o.z - q.z, f = dx * q.dx + dz * q.dz, s = Math.abs(-dx * q.dz + dz * q.dx); if (f > .5 && f < 13 && s < 1.7) want = Math.min(want, Math.max(0, (f - 6) * 1.2)); }
      c.stuck = want < .3 ? (c.stuck || 0) + dt : 0; if (c.stuck > 14 && far > 45) { c.e = null; continue; }
      c.v += THREE.MathUtils.clamp(want - c.v, -9 * dt, 3 * dt); c.t += c.v * dt; let g = 0; while (c.t > c.e.L && g++ < 5) this.net.next(c); this.net.pos(c.e, c.dir, Math.min(c.t, c.e.L), lane(c.e), q);
      const A = Math.atan2(q.dz, q.dx); if (c.a === null) { c.a = A; c.x = q.x; c.z = q.z; } let d = A - c.a; d -= Math.round(d / 6.2832) * 6.2832; c.a += d * Math.min(1, dt * 5); const k = Math.min(1, dt * 7 + (Math.hypot(q.x - c.x, q.z - c.z) > 12 ? 1 : 0)); c.x += (q.x - c.x) * k; c.z += (q.z - c.z) * k;
      const cs = Math.cos(c.a), sn = Math.sin(c.a), h = this.ter.h(c.x, c.z), hf = this.ter.h(c.x + cs * 1.4, c.z + sn * 1.4); c.o.position.set(c.x, h, c.z); c.o.rotation.set(0, -c.a, Math.atan2(hf - h, 1.4), 'YXZ');
    }
  }
}

const WALK = 'attribute vec3 aJ;attribute float aW;\nvec3 swing(vec3 p,float y){float a=aW*aJ.y,c=cos(a),s=sin(a);p.y-=y;return vec3(p.x,p.y*c-p.z*s+y,p.y*s+p.z*c);}\n';
export class People {                                     // each person is one copy of a single shape; the vertex shader moves arms and legs
  constructor(net, ter, n, faces) {                       // faces: metres up to which the finer figure is used
    this.net = net; this.ter = ter; this.n = n; this.faces = faces; this.grp = new THREE.Group(); const mat = new THREE.MeshStandardMaterial({ roughness: .8 }), depth = new THREE.MeshDepthMaterial();
    mat.onBeforeCompile = s => {
      s.vertexShader = WALK + 'attribute vec4 aC;varying vec3 vC;\n' + s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal=swing(normal,0.);').replace('#include <begin_vertex>', `vec3 transformed=swing(position,aJ.x);
    float v=aJ.z<.5?aC.x:aJ.z<1.5?aC.y:aJ.z<2.5?aC.z:aJ.z<3.5?aC.w:2236962.;vC=pow(vec3(floor(v/65536.),mod(floor(v/256.),256.),mod(v,256.))/255.,vec3(2.2));`); s.fragmentShader = 'varying vec3 vC;\n' + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb=vC;');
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
  update(dt, pl, blocked) {
    for (const p of this.p) {
      if (!p.e || Math.hypot(p.x - pl.x, p.z - pl.z) > 130) { const e = this.net.near(pl, p.e ? 60 : 6, 120); if (e) { p.e = e; p.t = rnd() * e.L; p.dir = rnd() < .5 ? 1 : -1; p.side = rnd() < .5 ? 1 : -1; p.a = null; } else if (!p.e) continue; }
      const close = Math.hypot(p.x - pl.x, p.z - pl.z) < 1.1, v = close ? 0 : p.v; p.t += v * dt; p.ph += v * dt * 4.1; let g = 0; while (p.t > p.e.L && g++ < 5) this.net.next(p); const o = this.net.pos(p.e, p.dir, p.t, p.side * (p.e.wd / 2 + 1.05), p.q), A = Math.atan2(o.dx, o.dz);
      if (p.a == null) { p.a = A; p.x = o.x; p.z = o.z; } let d = A - p.a; d -= Math.round(d / 6.2832) * 6.2832; p.a += d * Math.min(1, dt * 5); const k = Math.min(1, dt * 2.5); p.x += (o.x - p.x) * k; p.z += (o.z - p.z) * k; if (Math.hypot(o.x - p.x, o.z - p.z) > 8) { p.x = o.x; p.z = o.z; }
      p.w = close ? 0 : Math.sin(p.ph); p.hide = blocked(p.x, p.z);
    }
  }
  draw(view) {
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), n = [0, 0];
    for (const p of this.p) {
      if (!p.e || p.hide) continue; const d = Math.hypot(p.x - view.x, p.z - view.z); if (d > 50 && !view.sees(p.x, p.z, 1)) continue; const l = d < this.faces ? 0 : 1, m = this.lod[l], i = n[l]++, { aW, aC } = m.geometry.attributes;
      m.setMatrixAt(i, M.compose(P.set(p.x, this.ter.walk(p.x, p.z) + Math.abs(Math.cos(p.ph)) * .025, p.z), q.setFromAxisAngle(Y, p.a), S.setScalar(p.s))); aW.array[i] = p.w; aC.array.set(p.col, i * 4);
    }
    this.lod.forEach((m, l) => { m.count = n[l]; m.visible = n[l] > 0; const { aW, aC } = m.geometry.attributes; for (const a of [m.instanceMatrix, aW, aC]) a.needsUpdate = true; });
  }
}

export class Trains {                                   // red, white and grey commuter trains of no particular operator
  constructor(w, ter) {
    this.ter = ter; this.w = w; this.grp = new THREE.Group();
    const L = w.rails.map(r => { const P = triples(r), s = [0]; for (let i = 1; i < P.length; i++) s.push(s[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); return { P, s, L: s.at(-1), P0: P }; }), key = p => Math.round(p[0]) + '|' + Math.round(p[1]);
    // join tracks into long runs, always continuing as straight as possible
    const rev = l => { const P = [...l.P].reverse(); return P; }, used = new Set(), runs = []; const seeds = L.filter(l => l.L > 60).sort((a, b) => Math.min(...a.P.map(p => Math.hypot(...p))) - Math.min(...b.P.map(p => Math.hypot(...p))));
    for (const l of seeds) { if (runs.length > 2 || used.has(l)) continue; let P = [...l.P]; used.add(l); for (let side = 0; side < 2; side++) { for (let g = 0; g < 30; g++) { const e = P.at(-1), b = P.at(-2), d = Math.atan2(e[1] - b[1], e[0] - b[0]); let best = null; for (const m of L) { if (used.has(m)) continue; for (const Q of [m.P, rev(m)]) for (let i = 0; i < Q.length - 1; i++) if (Math.hypot(Q[i][0] - e[0], Q[i][1] - e[1]) < .6) { let a = Math.atan2(Q[i + 1][1] - Q[i][1], Q[i + 1][0] - Q[i][0]) - d; a = Math.abs(a - Math.round(a / 6.2832) * 6.2832); if (a < .35 && (!best || a < best.a)) best = { a, Q: Q.slice(i + 1), m }; } } if (!best) break; used.add(best.m); P.push(...best.Q); } P.reverse(); } const s = [0]; for (let i = 1; i < P.length; i++) s.push(s[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); if (s.at(-1) > 700) runs.push({ P, s, L: s.at(-1) }); }
    const car = end => { const G = [], W = 2.82, b = (x, y, z, w, h, d, c) => G.push(tint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c)); b(0, 2.35, 0, 24.4, 2.9, W, 0xe9e9e6); b(0, 1.06, 0, 24.45, .55, W + .02, 0xb5191c); b(0, 3.95, 0, 24, .4, W * .86, 0x55595c); b(0, .62, 0, 20, .4, 2.3, 0x2b2d30); for (const s of [-1, 1]) { b(0, 2.75, s * W / 2, 22, .95, .03, 0x10161a); for (const x of [-6.6, 6.6]) { b(x, 2.18, s * (W / 2 + .012), 1.5, 2.35, .03, 0xb5191c); b(x, 2.7, s * (W / 2 + .03), 1.05, 1.0, .03, 0x10161a); } } for (const x of [-9, -6.4, 6.4, 9]) for (const s of [-.72, .72]) G.push(tint(new THREE.CylinderGeometry(.44, .44, .12, 16).rotateX(Math.PI / 2).translate(x, .5, s), 0x3b3632)); if (end) { b(end * 12.2, 2.2, 0, .5, 2.4, W * .94, 0xb5191c); b(end * 12.42, 2.8, 0, .12, 1.15, W * .84, 0x0c1013); for (const s of [-.95, .95]) b(end * 12.46, 1.6, s, .06, .16, .34, 0xffffff); } else b(0, 4.4, 0, 2.2, .1, 1.5, 0x303336); return mergeGeometries(G); };
    const g = [car(-1), car(0), car(0), car(1)], m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .35, metalness: .1 });
    this.t = runs.slice(0, 2).map((r, i) => { let st = 0, bd = 1e9; r.P.forEach((p, k) => { const d = Math.hypot(p[0] - 0, p[1] - 15); if (d < bd) { bd = d; st = r.s[k]; } }); const cars = g.map(q => { const o = nearOnly(new THREE.Mesh(q, m)); o.castShadow = o.receiveShadow = true; this.grp.add(o); return o; }); return { r, cars, stop: st, s: i ? r.L - 90 : Math.max(60, st - 260), dir: i ? -1 : 1, v: 14, wait: 0, done: false }; });
  }
  at(r, s, o) { let i = 1; s = THREE.MathUtils.clamp(s, 0, r.L); while (i < r.s.length - 1 && r.s[i] < s) i++; const k = (s - r.s[i - 1]) / (r.s[i] - r.s[i - 1] || 1), a = r.P[i - 1], b = r.P[i]; o.x = a[0] + (b[0] - a[0]) * k; o.z = a[1] + (b[1] - a[1]) * k; o.y = a[2] + (b[2] - a[2]) * k; return o; }
  update(dt) {
    for (const t of this.t) {
      const d = (t.stop - t.s) * t.dir; let want = 22; if (!t.done && d > -2) want = Math.min(22, Math.sqrt(Math.max(d, 0) * 1.6)); if (!t.done && d < .5 && d > -8) { t.v = 0; t.wait += dt; if (t.wait > 22) { t.done = true; t.wait = 0; } } else { t.v += THREE.MathUtils.clamp(want - t.v, -3 * dt, .8 * dt); t.v = Math.max(t.v, d > 0 ? .4 : 0); t.s += t.v * dt * t.dir; }
      if (t.s < 52 || t.s > t.r.L - 52) { t.v = 0; t.wait += dt; t.s = THREE.MathUtils.clamp(t.s, 52, t.r.L - 52); if (t.wait > 25) { t.wait = 0; t.dir *= -1; t.done = false; t.v = 2; t.s += t.dir * 2; } }
      t.cars.forEach((c, i) => { const s = t.s + (i - 1.5) * 25, a = this.at(t.r, s - 8, {}), b = this.at(t.r, s + 8, {}), ya = a.y, yb = b.y; c.position.set((a.x + b.x) / 2, (ya + yb) / 2 + .26, (a.z + b.z) / 2); c.rotation.set(0, -Math.atan2(b.z - a.z, b.x - a.x), Math.atan2(yb - ya, 16), 'YXZ'); c.visible = this.w.inside(c.position.x, c.position.z, 13); });
    }
  }
  hit(x, z) { for (const t of this.t) for (const c of t.cars) { const dx = x - c.position.x, dz = z - c.position.z, a = -c.rotation.y, u = dx * Math.cos(a) + dz * Math.sin(a), v = -dx * Math.sin(a) + dz * Math.cos(a); if (Math.abs(u) < 12.6 && Math.abs(v) < 1.8) return { t, c, v, a }; } return null; }
}
