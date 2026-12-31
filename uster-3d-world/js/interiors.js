// Buildings you can enter. Roof and place on the map stay as surveyed; their walls are left out of the map pieces (chunk-worker.js) and built here,
// with windows, a sliding door and a room behind. What is inside comes from a plan, see interiors/kiosk.js.
// All sizes in metres in the building's own frame: u along its first wall, v from there into the room, y up from the floor.
import * as THREE from 'three';
import { tight } from './town.js';
import { U, roomMaterial } from './materials.js';
import { KIOSK } from './interiors/kiosk.js';

export const PLANS = [KIOSK], OPEN = PLANS.map(p => p.at);      // OPEN: one point inside each of them, for the worker
// door: starts to open at this distance, seconds to open, seconds it waits before closing; near and far: distance up to which goods and people, and glass and the walls' own shadow are drawn
// LOW: whatever hangs above stops your head this much earlier, so that your eyes stay away from it
const FEEL = { sense: 4.6, slide: .34, wait: 1.2, near: 60, far: 130 }, WALL = .24, LOW = .16, WHITE = [.5 / 1024, 1 - .5 / 1024], { clamp } = THREE.MathUtils;
const rgb = new Map(), lin = c => { let a = rgb.get(c); if (!a) rgb.set(c, a = new THREE.Color(c).toArray()); return a; }, P = new THREE.Vector3(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), S = new THREE.Vector3();

export class Shape {                                         // collects triangles; t: place in the picture, k: how much of the room's light arrives there
  constructor() { this.p = []; this.n = []; this.c = []; this.t = []; this.k = []; }
  get count() { return this.k.length; }
  quad(a, b, c, d, col, pic, dim = 1) {                      // corners counter-clockwise seen from the front, starting at the bottom left of the picture
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1, k = lin(col), [s0, t0, s1, t1] = pic || [...WHITE, ...WHITE], T = [[s0, t0], [s1, t0], [s1, t1], [s0, t1]], V = [a, b, c, d];
    for (const i of [0, 1, 2, 0, 2, 3]) { this.p.push(...V[i]); this.n.push(x / l, y / l, z / l); this.c.push(...k); this.t.push(...T[i]); this.k.push(dim); }
  }
  sheet(a, b, d, nx, ny, col, dim) {                         // a large surface in parts, so that the light can change across it; col: colour or function
    const at = (i, j) => a.map((v, k) => v + (b[k] - v) * i / nx + (d[k] - v) * j / ny); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) this.quad(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), typeof col === 'function' ? col(i, j) : col, null, dim);
  }
  box(u0, u1, y0, y1, v0, v1, col, { skip = '', pic, dim } = {}) {      // sides: l and r along u, b bottom, t top, k and s along v; pic: { side: place in the picture }
    const F = { l: [[u0, y0, v0], [u0, y0, v1], [u0, y1, v1], [u0, y1, v0]], r: [[u1, y0, v1], [u1, y0, v0], [u1, y1, v0], [u1, y1, v1]], k: [[u1, y0, v0], [u0, y0, v0], [u0, y1, v0], [u1, y1, v0]], s: [[u0, y0, v1], [u1, y0, v1], [u1, y1, v1], [u0, y1, v1]], t: [[u0, y1, v1], [u1, y1, v1], [u1, y1, v0], [u0, y1, v0]], b: [[u0, y0, v0], [u1, y0, v0], [u1, y0, v1], [u0, y0, v1]] };
    for (const f in F) if (!skip.includes(f)) this.quad(...F[f], pic?.[f] ? 0xffffff : col, pic?.[f], dim);
  }
  tube(u, v, y0, y1, r0, r1, n, col, { cap = true, pic, dim } = {}) {      // r0 at the bottom, r1 at the top
    const at = (i, r, y) => [u + Math.cos(i / n * 6.2832) * r, y, v + Math.sin(i / n * 6.2832) * r]; for (let i = 0; i < n; i++) { const p = pic && [pic[0] + (pic[2] - pic[0]) * i / n, pic[1], pic[0] + (pic[2] - pic[0]) * (i + 1) / n, pic[3]]; this.quad(at(i + 1, r0, y0), at(i, r0, y0), at(i, r1, y1), at(i + 1, r1, y1), pic ? 0xffffff : col, p, dim); if (cap && r1) this.quad(at(i, r1, y1), [u, y1, v], [u, y1, v], at(i + 1, r1, y1), col, null, dim); }
  }
  rod(a, b, r0, r1, n, col, dim) {                           // a round bar between two points, closed at both ends
    const w = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), u = new THREE.Vector3(Math.abs(w.y) > .9 ? 1 : 0, Math.abs(w.y) > .9 ? 0 : 1, 0).cross(w).normalize(), v = u.clone().cross(w), at = (o, i, r) => { const c = Math.cos(i / n * 6.2832) * r, s = Math.sin(i / n * 6.2832) * r; return [o[0] + u.x * c + v.x * s, o[1] + u.y * c + v.y * s, o[2] + u.z * c + v.z * s]; };
    for (let i = 0; i < n; i++) { this.quad(at(a, i + 1, r0), at(a, i, r0), at(b, i, r1), at(b, i + 1, r1), col, null, dim); this.quad(at(b, i + 1, r1), at(b, i, r1), b, b, col, null, dim); this.quad(at(a, i, r0), at(a, i + 1, r0), a, a, col, null, dim); }
  }
  geometry(light) {
    const g = new THREE.BufferGeometry(), set = (k, a, n) => g.setAttribute(k, new THREE.BufferAttribute(Float32Array.from(a), n)); set('position', this.p, 3); set('normal', this.n, 3); set('color', this.c, 3); if (light) { set('uv', this.t, 2); set('aL', light(this), 2); } return tight(g);
  }
}

class Room {
  constructor(game, plan) {
    const { ter, phys, scene, q } = game, C = plan.corners, [ax, az] = C[0], a = this.a = Math.atan2(C[1][1] - az, C[1][0] - ax); this.game = game; this.plan = plan; this.cos = Math.cos(a); this.sin = Math.sin(a); this.x = ax; this.z = az; this.q = { x: 0, y: Math.sin(-a / 2), z: 0, w: Math.cos(a / 2) }; this.blocks = []; this.hard = { v: [], i: [] }; this.simple = !q.near; const picture = plan.picture?.(q) || null;
    const R = this.r = C.map(c => this.in(...c)); this.L = Math.max(...R.map(r => r[0])); this.D = Math.max(...R.map(r => r[1])); let top = -1e9; for (let u = -1; u <= this.L + 1; u += .5) for (let v = 0; v <= this.D + 1.5; v += .5) top = Math.max(top, ter.h(...this.out(u, v))); this.floor = top + .02;      // the ground must not come through
    this.shell = new Shape(); this.glass = new Shape(); this.body = new Shape(); this.panes = []; this.door = { f: 0, t: 0, on: false, parts: [] }; this.walls(); this.base(); const near = this.body.count; plan.furnish(this); this.solid(); this.lit = near;
    this.grp = new THREE.Group(); this.grp.position.set(ax, this.floor, az); this.grp.rotation.y = -a; const add = (s, mat, k) => { const m = this[k] = new THREE.Mesh(s.geometry(k === 'inner' && (t => this.light(t))), mat); m.name = 'room ' + k; m.receiveShadow = true; this.grp.add(m); return m; };
    add(this.shell, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .75 }), 'outer').castShadow = true; add(this.body, roomMaterial(picture), 'inner'); add(this.glass, new THREE.MeshStandardMaterial({ color: 0xa9c4c4, transparent: true, opacity: .17, roughness: .05, depthWrite: false }), 'front').receiveShadow = false; for (const k of ['outer', 'front']) for (const d of this.door.parts) if (d.of === k) d.old = this[k].geometry.attributes.position.array.slice(d.from * 3, d.to * 3);
    plan.arrive?.(this); scene.add(this.grp); this.shell = this.glass = this.body = null;
  }
  in(x, z) { const X = x - this.x, Z = z - this.z; return [X * this.cos + Z * this.sin, -X * this.sin + Z * this.cos]; }      // map to room and back
  out(u, v) { return [this.x + u * this.cos - v * this.sin, this.z + u * this.sin + v * this.cos]; }
  has(x, z, m = WALL) { const [u, v] = this.in(x, z); return u > m && u < this.L - m && v > m && v < this.D - m - .1; }      // on the floor of the room?
  block(u0, u1, y0, y1, v0, v1, dark = true, turn = 0) {     // something solid; dark: its shadow lies on the floor around it
    const { v, i } = this.hard, o = v.length / 3, U = (u0 + u1) / 2, V = (v0 + v1) / 2, C = Math.cos(turn), S = Math.sin(turn); if (dark) this.blocks.push([u0, u1, v0, v1]);
    for (const y of [y0, y1]) for (const [a, b] of [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]) { const [x, z] = this.out(U + (a - U) * C - (b - V) * S, V + (a - U) * S + (b - V) * C); v.push(x, this.floor + y, z); }
    for (const [a, b, c, d] of [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]]) i.push(o + a, o + b, o + c, o + a, o + c, o + d);
  }
  solid() { const { R } = this.game.phys, { v, i } = this.hard; this.hard = { v: [], i: [] }; return this.game.phys.fix(R.ColliderDesc.trimesh(Float32Array.from(v), Uint32Array.from(i))); }      // one shape of triangles for all of it: on single blocks the engine lets walkers stop now and then
  walls() {
    const { r: R, plan, shell, body, glass, floor } = this;
    R.forEach((A, i) => {
      const B = R[(i + 1) % R.length], L = Math.hypot(B[0] - A[0], B[1] - A[1]), t = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], n = [-t[1], t[0]], { open = [], top, col = 0xd8d5cd } = plan.walls[i], T = top - floor, at = (s, y, w) => [A[0] + t[0] * s + n[0] * w, y, A[1] + t[1] * s + n[1] * w];      // s along the wall, w into the room
      const bar = (o, s0, s1, y0, y1, w0, w1, c) => { const p = (s, y, w) => at(s, y, w), q = (...k) => o.quad(...k.map(([s, y, w]) => p(s, y, w)), c); q([s1, y0, w0], [s0, y0, w0], [s0, y1, w0], [s1, y1, w0]); q([s0, y0, w1], [s1, y0, w1], [s1, y1, w1], [s0, y1, w1]); q([s0, y0, w0], [s0, y0, w1], [s0, y1, w1], [s0, y1, w0]); q([s1, y0, w1], [s1, y0, w0], [s1, y1, w0], [s1, y1, w1]); q([s0, y1, w1], [s1, y1, w1], [s1, y1, w0], [s0, y1, w0]); q([s0, y0, w0], [s1, y0, w0], [s1, y0, w1], [s0, y0, w1]); };
      const plate = (s0, s1, y0, y1) => { if (s1 - s0 < .01) return; bar(shell, s0, s1, y0, y1, 0, WALL, y0 > 2 ? plan.band : s1 - s0 < .1 || y1 < .3 ? plan.frame : col); const a0 = Math.max(0, y0), a1 = Math.min(plan.ceil, y1); if (a1 > a0) s0 = Math.max(s0, WALL / 2), s1 = Math.min(s1, L - WALL / 2), body.sheet(at(s0, a0, WALL + .004), at(s1, a0, WALL + .004), at(s0, a1, WALL + .004), Math.ceil((s1 - s0) / (this.simple ? 2.4 : .8)), a1 - a0 > 1 ? this.simple ? 2 : 4 : 1, plan.inside); };
      let s = 0; for (const [s0, s1, y0, y1, k, door] of open) {
        plate(s, s0, -1, T); plate(s0, s1, -1, door ? -.02 : y0); plate(s0, s1, y1, T); s = s1; const F = plan.frame, W = (s1 - s0) / k; for (let j = 0; j <= k; j++) if (!door || j % k === 0) bar(shell, s0 + j * W - (j ? .05 : 0) + (j === k ? 0 : j ? .025 : 0), s0 + j * W + (j === k ? 0 : .05) - (j && j < k ? .025 : 0), y0, y1, .04, WALL - .04, F); bar(shell, s0, s1, y1 - .06, y1, .04, WALL - .04, F);
        const pane = (a, b, c, d, w = .12) => { glass.quad(at(b, c, w), at(a, c, w), at(a, d, w), at(b, d, w), 0xffffff); glass.quad(at(a, c, w + .01), at(b, c, w + .01), at(b, d, w + .01), at(a, d, w + .01), 0xffffff); };
        if (door) { const m = (s0 + s1) / 2, h = plan.head; bar(shell, s0, s1, h, h + .08, .02, WALL - .02, F); pane(s0, s1, h + .08, y1);
          for (const k of [-1, 1]) { const a = k < 0 ? s0 + .02 : m + .005, b = k < 0 ? m - .005 : s1 - .02, f0 = shell.count, g0 = glass.count; for (const [p, q, c, d] of [[a, a + .05, .02, h], [b - .05, b, .02, h], [a, b, .02, .12], [a, b, h - .07, h]]) bar(shell, p, q, c, d, .15, .2, F); pane(a, b, .1, h, .17); const D = [t[0] * k * (s1 - s0) / 2, t[1] * k * (s1 - s0) / 2]; this.door.parts.push({ of: 'outer', from: f0, to: shell.count, D }, { of: 'front', from: g0, to: glass.count, D }); }
          const [du, , dv] = at(m, 0, WALL / 2), wide = (s1 - s0) / 2, turn = Math.atan2(t[1], t[0]); this.door.at = [du, dv]; this.door.x = this.out(du, dv); const all = this.hard; this.hard = { v: [], i: [] }; this.block(du - wide, du + wide, -.2, h + .1, dv - .06, dv + .06, false, turn); this.door.col = this.solid(); this.hard = all; this.door.n = n; this.panes.push([[du, h / 2, dv], n, (s1 - s0) * h]);
        } else for (let j = 0; j < k; j++) { pane(s0 + j * W, s0 + (j + 1) * W, y0, y1); this.panes.push([at(s0 + (j + .5) * W, (y0 + y1) / 2, WALL), n, W * (y1 - y0)]); }
      } plate(s, L, -1, T);
      const turn = Math.atan2(t[1], t[0]), hard = (s0, s1, y0) => { const [u, , v] = at((s0 + s1) / 2, 0, WALL / 2); this.block(u - (s1 - s0) / 2, u + (s1 - s0) / 2, y0, T, v - WALL / 2, v + WALL / 2, false, turn); }, d = open.find(o => o[5]); if (d) { hard(0, d[0], -1); hard(d[1], L, -1); hard(d[0], d[1], plan.head - LOW); } else hard(0, L, -1);
    });
  }
  base() {                                                   // floor and ceiling
    const { L, D, body, plan, simple } = this, H = plan.ceil, k = simple ? 1.2 : .45, nu = Math.round(L / k), nv = Math.round(D / k), [A, B, C_, D_] = this.r, d = Math.min(C_[1], D_[1]), mix = (p, q, t) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], e = WALL / 2 / L, f = WALL / 2 / d, spot = (s, t) => mix(mix(A, B, s = e + (1 - 2 * e) * s), mix(D_, C_, s), f + (1 - 2 * f) * t); this.block(0, L, -.6, 0, 0, d, false); this.block(0, L, H - LOW, H + .3, 0, d, false);      // the walls need not be at right angles: the floor ends inside each of them, or its edge would show through from outside
    const lay = (y, nu, nv, col) => { for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const q = [[i, j + 1], [i + 1, j + 1], [i + 1, j], [i, j]].map(([i, j]) => { const [u, v] = spot(i / nu, j / nv); return [u, y, v]; }); body.quad(...(y ? q.reverse() : q), col(i, j)); } }; const tone = i => { const v = Math.sin(i * 91.7) * 43758.5; return v - Math.floor(v); };
    lay(0, nu, nv, (i, j) => plan.tiles[tone(i + j * 57) * plan.tiles.length | 0]); lay(H, nu >> 1, nv >> 1, () => 0xe9e7e1); for (const [u, v] of plan.lamps) body.box(u - .75, u + .75, H - .05, H - .005, v - .15, v + .15, 0xffffff, { skip: 't', dim: 9 });
  }
  light({ p, n, k }) {                                       // for every corner: light from the ceiling lamps, light from the sky through the windows
    const { plan, panes, blocks } = this, o = new Float32Array(k.length * 2), H = plan.ceil, seen = new Map(); for (let i = 0; i < k.length; i++) {
      const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], a = n[i * 3], b = n[i * 3 + 1], c = n[i * 3 + 2], id = x.toFixed(2) + y.toFixed(2) + z.toFixed(2) + a.toFixed(1) + b.toFixed(1) + c.toFixed(1); let e = seen.get(id); if (!e) {
        let l = .3, s = .1; for (const [u, v] of plan.lamps) { const dx = u - x, dy = H - y, dz = v - z, d2 = dx * dx + dy * dy + dz * dz + .25, d = Math.sqrt(d2), f = (dx * a + dy * b + dz * c) / d; if (f > 0) l += 1.05 * f * Math.max(0, dy / d) / d2; }
        for (const [q, m, A] of panes) { const dx = q[0] - x, dy = q[1] - y, dz = q[2] - z, d2 = dx * dx + dy * dy + dz * dz, d = Math.sqrt(d2) || 1, f = (dx * a + dy * b + dz * c) / d, g = -(dx * m[0] + dz * m[1]) / d; if (f > 0 && g > 0) s += f * g * A / (3.14 * d2 + A); }
        if (b > .9 && y < .05) { let w = 1; for (const [u0, u1, v0, v1] of blocks) w = Math.min(w, .45 + 1.1 * Math.hypot(Math.max(u0 - x, 0, x - u1), Math.max(v0 - z, 0, z - v1))); l *= w; s *= w; } seen.set(id, e = [l, s]);
      } o[i * 2] = e[0] * k[i]; o[i * 2 + 1] = e[1] * Math.min(k[i], 1);
    } return o;
  }
  // ---- while playing
  step(h) {                                                  // the door: opens for whoever comes on foot, and waits until they are gone
    const { p, sound } = this.game, { door: d } = this, on = !p.car && !p.heli && !p.chute && Math.abs(p.pos.y - this.floor) < 2.2 && Math.hypot(p.pos.x - d.x[0], p.pos.z - d.x[1]) < FEEL.sense; if (on) d.t = FEEL.wait; else d.t -= h; const go = d.t > 0; if (go !== d.on) { d.on = go; sound.slide(go ? 1 : .4); if (go && !this.has(p.pos.x, p.pos.z)) sound.chime(); }
    const f = clamp(d.f + (go ? h : -h) / FEEL.slide, 0, 1); if (f === d.f) return; d.f = f; d.new = true; const free = f > .5; if (free === d.col.isEnabled()) d.col.setEnabled(!free);
  }
  update(dt) {
    const { cam, q } = this.game, { door: d, grp } = this, [u, v] = this.in(cam.position.x, cam.position.z), away = Math.hypot(Math.max(0, -u, u - this.L), Math.max(0, -v, v - this.D), Math.max(0, Math.abs(cam.position.y - this.floor) - 4)); grp.visible = away < q.view * 1.3; if (!grp.visible) return;
    this.close = away < FEEL.near; this.front.visible = this.outer.castShadow = away < FEEL.far; this.inner.visible = away < 320; this.inner.geometry.setDrawRange(0, this.close ? Infinity : this.lit); if (d.new) { d.new = false; const s = d.f * d.f * (3 - 2 * d.f) * .96; for (const { of, from, to, D, old } of d.parts) { const b = this[of].geometry.attributes.position; for (let i = 0; i < old.length; i += 3) { b.array[from * 3 + i] = old[i] + D[0] * s; b.array[from * 3 + i + 2] = old[i + 2] + D[1] * s; } b.addUpdateRange(from * 3, (to - from) * 3); b.needsUpdate = true; } }
    this.plan.live?.(this, dt);
  }
}

export function moveSigns(w) { for (const { sign } of PLANS) { const s = sign && w.signs.find(s => s[5] === sign[0]); if (s) Object.assign(s, sign[1]); } }      // before labels.js reads them

export class Interiors {
  constructor(game) {
    this.game = game; this.list = PLANS.map(p => new Room(game, p)); for (const r of this.list) game.solid.open(r, r.r.map(([u, v]) => r.out(u, v)));
  }
  step(h) { for (const r of this.list) r.step(h); }
  update(dt) { for (const r of this.list) r.update(dt); const { cam: { position: c }, solid, sound, ter } = this.game, inside = solid.room(c.x, c.z) && c.y < this.list[0].floor + 3 ? 1 : ter.levels.hall(c.x, c.y, c.z) ? 2 : 0; if (inside !== this.inside) { this.inside = inside; sound.hush(inside); } }
}
