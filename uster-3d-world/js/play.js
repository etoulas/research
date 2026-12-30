// The game in the town: runs the tasks of story.js step by step, races, taxi rides, hidden bells and speed cameras; keeps money and progress.
import * as THREE from 'three';
import { TASKS, RACES, BELLS, CAST, CHAT, RIDERS, THANKS } from './story.js';
import { Marks, COLORS } from './marks.js';
import { Gps } from './gps.js';
import { Actor, POSE, look } from './folk.js';
import { store } from './quality.js';
import { Fx } from './fx.js';
import { francs } from './shop.js';
import { SOLID, seek } from './physics.js';

const $ = s => document.querySelector(s), { clamp, lerp } = THREE.MathUtils, pick = a => a[Math.random() * a.length | 0], turn = d => d - Math.round(d / 6.2832) * 6.2832, clock = t => `${Math.floor(Math.max(0, t) / 60)}:${String(Math.ceil(Math.max(0, t)) % 60).padStart(2, '0')}`, secs = t => t.toFixed(1).replace('.', ',') + ' s';
const V = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), FEEL = { reach: 2.6, bell: 5, bells: 250, fast: 50, grace: 6, taxi: 9, fare: [6, 3.8], fine: [40, 120] };      // metres to talk, francs per bell and for all of them, speed limit in km/h, taxi: seconds are metres of the way by this, fare: basic and per 100 m
const BOXES = [[96, 160], [-60, 180], [330, -300], [520, 160], [820, 300], [220, -760], [-260, 330]];                          // speed cameras stand by the road nearest to these places

function rich(el, text) { el.replaceChildren(...text.split('**').map((t, i) => { if (!(i % 2)) return document.createTextNode(t); const b = document.createElement('b'); b.textContent = t; return b; })); }
export class Play {
  constructor(game, on) {
    this.game = game; this.on = on; this.gps = new Gps(game.traffic.net); this.marks = new Marks(game, BELLS); this.marks.mask = SOLID; this.grp = this.marks.grp; this.act_ = null; this.wait = 0; this.scene = null; this.dark = 0; this.t = 0;
    this.cast = [0, 1].map(() => { const a = new Actor(game.people.folk); a.mesh.visible = false; this.grp.add(a.mesh); a.id = null; return a; }); const s = this.save = Object.assign({ done: [], bells: [], medals: {}, km: { foot: 0, car: 0, air: 0 }, rides: 0, fines: 0, cash: null }, on ? store.get('save') : null); for (const i of s.bells) if (this.marks.bells[i]) this.marks.bells[i].got = true;
    if (s.cash !== null) { game.shop.cash = s.cash; game.shop.draw(); } this.shown = game.shop.cash; this.buttons(); if (on) $('#cash').textContent = francs(this.shown);
    // speed cameras
    this.boxes = BOXES.map(([x, z]) => { const q = this.gps.near(x, z), e = q.e, p = game.traffic.net.pos(e, 1, q.t, e.wd / 2 + 1.1, {}); return { x: p.x, z: p.z, a: Math.atan2(p.dx, p.dz), rx: q.x, rz: q.z, wait: 0 }; }); const box = new THREE.InstancedMesh(new THREE.BoxGeometry(.52, 1.5, .42).translate(0, .75, 0), new THREE.MeshStandardMaterial({ color: 0x8c9296, roughness: .5, metalness: .3 }), this.boxes.length); box.castShadow = box.receiveShadow = true; box.frustumCulled = false; box.visible = false; this.cams = box; this.boxes.forEach((b, i) => box.setMatrixAt(i, new THREE.Matrix4().makeRotationY(b.a).setPosition(b.x, game.ter.h(b.x, b.z) - .05, b.z))); this.grp.add(box);
  }
  buttons() { $('#ay').onclick = () => this.again(true); $('#ax').onclick = () => this.again(false); $('#c').addEventListener('click', () => { if (this.scene) this.skip(); }); }      // for fingers and the mouse
  get next() { return TASKS.find(t => !this.save.done.includes(t.id)) || null; }                                               // the story goes on here
  get busy() { return !!this.act_; }
  store() { const { p, sky } = this.game; if (this.on) { this.save.cash = this.game.shop.cash; if (!p.heli && !p.chute && (p.car || p.ground)) this.save.at = [p.pos.x, p.pos.y, p.pos.z, p.yaw, sky.hour].map(v => Math.round(v * 100) / 100); store.set('save', this.save); } }
  earn(fr, why) { const { shop, sound, hud } = this.game; shop.cash = Math.max(0, shop.cash + Math.round(fr * 100)); shop.draw(); if (why) hud.say(`${fr < 0 ? '−' : '+'} ${francs(Math.abs(Math.round(fr * 100)))}  ${why}`); if (fr > 0) sound.till(); this.store(); }

  // ---- texts on the screen
  card(big, small, kind = '') { const e = $('#card'); e.className = 'hud ' + kind; e.children[0].textContent = big; e.children[1].textContent = small || ''; void e.offsetWidth; e.classList.add('open'); clearTimeout(this.cardT); this.cardT = setTimeout(() => e.classList.remove('open'), kind === 'fail' ? 60000 : 4200); }
  task(text, hint) { const e = $('#task'); if (!text) { e.classList.remove('open'); return; } e.classList.add('open'); e.children[0].textContent = this.act_?.name || ''; rich(e.children[1], text); e.children[2].textContent = hint && !this.game.touch ? hint : ''; }
  timer(text, hot) { const e = $('#timer'); e.textContent = text || ''; e.classList.toggle('hot', !!hot); }
  fade(f) { if (!this.on) { f(); return Promise.resolve(); } const e = $('#fade'); e.classList.add('open'); return new Promise(r => setTimeout(() => { f(); this.game.post?.jump(); setTimeout(() => { e.classList.remove('open'); r(); }, 350); }, 420)); }

  // ---- conversations: lines [who, text]; with somebody there the camera shows both by turns
  talk(lines, npc, then) { const { p, walk } = this.game, shot = !!npc && !p.car && !p.heli && !p.chute; this.scene = { lines, i: -1, npc, then, shot, k: 0 }; if (shot) { this.game.hold = true; document.body.classList.add('film'); walk.face = Math.atan2(npc.x - p.pos.x, npc.z - p.pos.z); } this.line(); }
  line() {
    const s = this.scene, e = $('#talk'); if (!s) return; s.i++; s.k = 0; if (s.i >= s.lines.length) { this.scene = null; if (!this.show) { this.game.hold = false; document.body.classList.remove('film'); } e.classList.remove('open'); if (this.game.post) this.game.post.dof = null; if (s.npc?.a) s.npc.a.pose(POSE.walk); this.game.hero.talk = 0; if (s.shot && this.game.p.tp !== undefined) this.game.walk.D = 1; s.then?.(); return; }
    const [who, text] = s.lines[s.i], c = CAST[who] || { name: s.name || 'Passer-by', tint: '#dfe6ea', voice: s.voice || 1 }; e.classList.add('open'); e.children[0].textContent = c.name; e.children[0].style.color = c.tint; e.children[1].textContent = text; s.t = 1.3 + text.length * .052; this.game.sound.speak?.(text, c.voice); if (s.npc?.a) s.npc.a.pose(who === 'you' ? POSE.walk : POSE.talk); this.game.hero.talk = who === 'you' ? 1 : 0;
  }
  skip() { if (this.scene && this.scene.k > .25) { this.line(); return true; } return !!this.scene; }
  film(dt) {                                                   // camera and depth of field during a conversation
    const s = this.scene, { cam, p, phys, post } = this.game; if (!s?.shot) return; const n = s.npc, you = s.lines[s.i][0] === 'you', side = s.i % 4 < 2 ? 1 : -1, A = you ? p.pos : n, B = you ? n : p.pos, dx = B.x - A.x, dz = B.z - A.z, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l, k = 1 - s.k * .012, D = (you ? 1.55 : 1.75) * k; V.set(A.x, A.y + 1.56, A.z); const ang = .42 * side, C = Math.cos(ang), S = Math.sin(ang), vx = ux * C - uz * S, vz = ux * S + uz * C, r = phys.ray(V.x, V.y, V.z, vx, .03, vz, D + .2, seek('ground', 'fixed', 'parked')); const d = r ? Math.max(.7, r.t - .15) : D;
    cam.position.set(V.x + vx * d, V.y + .04, V.z + vz * d); cam.lookAt(V.x + uz * .16 * side, V.y - .04, V.z - ux * .16 * side); const fov = 36; if (Math.abs(cam.fov - fov) > .1) { cam.fov = fov; cam.updateProjectionMatrix(); } cam.updateMatrixWorld(); if (post) { (post.dof ||= new THREE.Vector3()).set(d, 1.1, .011); }
  }
  seat(i, id, at) {                                            // puts somebody of the cast somewhere; at: [x, z]
    const a = this.cast[i], { solid, ter, world } = this.game; if (!id) { a.mesh.visible = false; a.id = null; return null; } if (a.id === id && a.at === at) return a.spot; if (world.find(...at)?.geo !== 2) return null; const [x, z, y] = solid.free(...at), c = typeof id === 'string' ? CAST[id] : id; a.dress(c.col, c.part); a.id = id; a.at = at; a.face = 0; a.spot = { a, x, y: y ?? ter.walk(x, z), z }; a.pose(POSE.walk); a.mesh.visible = true; return a.spot;
  }
  stand(dt) {                                                  // those people turn to you and breathe
    const { p, ter } = this.game; for (const a of this.cast) { if (!a.id) continue; const { x, y, z } = a.spot, d = Math.hypot(p.pos.x - x, p.pos.z - z); a.mesh.visible = d < 120; if (!a.mesh.visible) continue; if (d < 14) { const g = turn(Math.atan2(p.pos.x - x, p.pos.z - z) - a.face); a.face += g * Math.min(1, dt * 4); } a.lit = ter.levels.hall(x, y + .5, z) ? 1 : 0; a.mesh.position.set(x, y, z); a.mesh.quaternion.setFromAxisAngle(UP, a.face); a.mesh.scale.setScalar(a.id === 'vreni' ? .93 : a.id === 'emil' ? .96 : 1); a.update(dt); }
  }

  // ---- tasks
  begin(t, at = 0, intro = true) {
    const go = () => { this.act_ = { t, name: t.title, i: at - 1, care: 0 }; if (!at) { this.card(t.title, 'Task ' + (TASKS.indexOf(t) + 1) + ' of ' + TASKS.length, 'title'); this.game.sound.sting('start'); } this.step(); }; this.way = null; if (intro && t.intro) this.talk(t.intro, this.cast[0].id === t.who ? this.cast[0].spot : null, go); else go();
  }
  step() {                                                     // the next step of the running task
    const a = this.act_, { p, weather, sky } = this.game, s = a.s = a.t.steps[++a.i]; if (!s) return this.win(); a.t0 = s.time || 0; a.care = 0; a.g = 0; a.far = a.close = a.run = 0; a.drop = null; this.timer(''); if (!s.home) this.seat(1, null); a.from = { x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.yaw, car: p.car && { k: p.car.k, c: p.car.c, a: p.car.a }, heli: !!p.heli }; this.game.walk.carry = !!s.carry; this.game.hero.dress([0xb7272c, 0x262b33, 0xe0b394, 0x2b1d14], HAIR0 + (s.carry ? 8 * 64 : 0));
    if (s.text) { this.task(s.text, s.hint); if (a.i) this.game.sound.sting('step'); } else this.task('');
    if (s.kind === 'set') this.fade(() => { weather.hold = true; this.game.hour(s.hour); weather.set(s.weather, true); sky.finish(); }).then(() => this.act_ === a && this.step());
    if (s.kind === 'talk') { const at = s.who && (s.at || a.t.at); this.task(''); if (s.home) this.home = true; if (at) this.seat(1, s.who, at); else this.talk(s.lines, null, () => this.step()); }
    if (s.kind === 'race') this.gates(a, s.via, s.pace); if (s.kind === 'rings') { a.gates = s.rings.map(([x, z, h], i) => { const n = s.rings[i + 1] || s.rings[i - 1], sg = s.rings[i + 1] ? 1 : -1; return { x, z, y: this.game.ter.h(x, z) + h, r: 12, gate: Math.atan2((n[0] - x) * sg, (n[1] - z) * sg) }; }); }
    if (s.kind === 'tail') this.van(a); if (s.kind === 'finale') this.finale(a);
  }
  gates(a, via, pace) {                                        // gates stand on the road at the places given, turned along the way
    const { p, ter } = this.game; let x = p.pos.x, z = p.pos.z, L = 0; a.gates = via.map(([X, Z]) => { const q = this.gps.near(X, Z, 5.4), w = this.gps.find(x, z, q.x, q.z), P = w.P, b = P.findLast(k => Math.hypot(k[0] - q.x, k[1] - q.z) > 5) || [x, z]; L += w.L; x = q.x; z = q.z; return { x, z, y: ter.at(x, z, q.e.y) + .6, r: Math.max(5.5, q.e.wd * .62 + 1.5), gate: Math.atan2(q.x - b[0], q.z - b[1]) }; }); a.L = L; if (pace) a.t0 = Math.round(L / pace) + 6;
  }
  van(a) {                                                     // one of the cars in traffic becomes the white van
    const { traffic, p, q } = this.game, D = c => Math.hypot(c.x - p.pos.x, c.z - p.pos.z), L = traffic.c.filter(c => c.e && c.hit == null && !c.back && D(c) > 35 && D(c) < 340).sort((x, y) => D(x) - D(y)), c = L.find(c => D(c) > 50) || L[0]; if (!c) { a.van = null; return; } if (c.body) traffic.drop(c); c.star = true; c.k = Math.min(5, q.autos - 1); c.col = [.86, .87, .86]; a.van = c;
  }
  end() { const a = this.act_; if (a?.van) a.van.star = false; if (a?.rider) this.seat(0, null); this.act_ = null; this.task(''); this.timer(''); this.game.walk.carry = false; this.game.hero.dress([0xb7272c, 0x262b33, 0xe0b394, 0x2b1d14], HAIR0); this.game.weather.hold = false; this.home = false; this.gps.to(null); this.pause = 1.5; }
  win() {
    const a = this.act_; if (a.t.steps) { this.save.done.push(a.t.id); this.card('Task done', `${a.t.title}  ·  + ${francs(a.t.pay * 100)}`, 'win'); this.game.sound.sting('done'); this.end(); this.earn(a.t.pay); if (!this.next) setTimeout(() => this.card('The Silent Bell', 'The story is over, the town is yours. Bells, races and taxi rides are still waiting.', 'title'), 5500); }
  }
  fail(why) { const a = this.act_; this.game.sound.sting('fail'); a.failed = true; this.task(''); this.timer(''); this.card('Not this time', why, 'fail'); $('#again').classList.add('open'); if (a.van) a.van.star = false; }
  again(yes) {                                                 // after a failure: once more from the last step, or leave it
    const a = this.act_; if (!a?.failed || a.soon) return false; $('#again').classList.remove('open'); $('#card').classList.remove('open'); if (!yes) { this.end(); return true; } if (a.race || a.taxi) { const r = a.race; this.end(); if (r) this.fade(() => this.bring({ x: r.at[0], z: r.at[1], car: a.from?.car || { k: 0, c: 0xb7272c, a: 0 } })).then(() => this.race(r)); return true; }
    const s = a.s, back = s.kind === 'race' || s.kind === 'tail' || s.by === 'car'; a.soon = true; this.fade(() => { if (this.act_ !== a) return; a.failed = a.soon = false; this.bring(a.from, back); a.i--; this.step(); }); return true;      // it stays failed until the clock is set again
  }
  bring(f, car = true) {                                       // back to a place, in the same kind of car if there was one
    const { p, place, use, drive, helis, fly, solid, ter } = this.game; if (f.heli) { const o = helis.list.find(o => o.name.startsWith('Stadthaus')); helis.home(o); place(o.x + 6, o.z + 6); use(fly, o); return; } place(f.x, f.z, f.yaw ?? p.yaw, f.y); if (!car || !f.car) return; const q = new THREE.Quaternion().setFromAxisAngle(UP, -f.car.a), [x, z] = solid.free(f.x, f.z); use(drive, { x, z, y: ter.walk(x, z) + .1, a: f.car.a, k: f.car.k, c: f.car.c, q, hide() { } });
  }
  reached(x, z, r) { const { p } = this.game; return Math.hypot(p.pos.x - x, p.pos.z - z) < r; }
  run(dt) {                                                    // looks once per picture whether the step is done; returns the place to show
    const a = this.act_, s = a.s, { p, fly, ter, walk, hud } = this.game; if (a.failed || !s) return null; const low = p.pos.y - ter.at(p.pos.x, p.pos.z, p.pos.y);
    if (s.time && !this.scene) { a.t0 -= dt; this.timer(clock(a.t0), a.t0 < 20); if (a.t0 < 11 && Math.ceil(a.t0) !== Math.ceil(a.t0 + dt)) this.game.sound.sting('tick'); if (a.t0 <= 0) { this.fail('Out of time.'); return null; } }
    if (s.care) { const k = Math.max(0, 1 - a.care / s.care); this.timer(`${clock(a.t0)}   ❄ ${Math.round(k * 100)} %`, k < .35 || a.t0 < 20); if (a.care > s.care) { this.fail('The box broke.'); return null; } }
    if (s.kind === 'car') { if (p.car) this.step(); return null; } if (s.kind === 'heli') { if (p.heli) { this.step(); return null; } const o = this.game.helis.pick?.() || this.game.helis.list.filter(o => o.ready).sort((A, B) => Math.hypot(A.x - p.pos.x, A.z - p.pos.z) - Math.hypot(B.x - p.pos.x, B.z - p.pos.z))[0]; return o ? { x: o.x, y: o.y, z: o.z, r: 3.4 } : { x: 105, z: 265, r: 3.4 }; }
    if (s.kind === 'go') { const by = s.by === 'car' ? !!p.car : s.by === 'foot' ? !p.car && !p.heli && !p.chute : true; if (this.reached(...s.at, s.r) && low < 6) { if (by && (!s.stop || Math.abs(p.v) < 1.2)) this.step(); else if (by) hud.hint = 'Stop here'; else hud.hint = s.by === 'car' ? 'You need the car here' : 'Go there on foot'; } return { x: s.at[0], z: s.at[1], r: s.r }; }
    if (s.kind === 'roof') { if (this.reached(...s.at, s.r) && p.ground && !p.car && !p.heli && !p.chute && p.pos.y - ter.h(p.pos.x, p.pos.z) > s.up) this.step(); return { x: s.at[0], z: s.at[1], r: 3, y: this.roof(s.at) }; }
    if (s.kind === 'race' || s.kind === 'rings') { const g = a.gates[a.g]; if (!g) return null; if (s.kind === 'race' || s.time) this.timer(`${clock(a.t0)}   ${a.g} / ${a.gates.length}`, a.t0 < 15); if (s.kind === 'race') { a.t0 -= dt; if (a.t0 <= 0) { this.fail('Out of time.'); return null; } } const ok = s.kind === 'race' ? !!p.car : !!p.heli; if (ok && Math.hypot(p.pos.x - g.x, p.pos.y + (s.kind === 'race' ? 0 : 1) - g.y, p.pos.z - g.z) < g.r + (s.kind === 'race' ? 1 : 2)) { this.game.sound.sting('step'); if (++a.g >= a.gates.length) { this.step(); return null; } } this.after = a.gates[a.g + 1] || null; return a.gates[a.g]; }
    if (s.kind === 'tail') {
      const c = a.van; if (!c || !c.e) { if (!c) this.van(a); else this.fail('The van is gone.'); return null; } if (c.hit != null) { this.fail('You hit the van. Now they know you.'); return null; } const d = Math.hypot(c.x - p.pos.x, c.z - p.pos.z); if (d < 125) a.run += dt; a.far = d > 170 ? a.far + dt : 0; a.close = d < 8.5 && p.car ? a.close + dt : Math.max(0, a.close - dt); this.timer(`${Math.round(Math.min(1, a.run / s.secs) * 100)} %   ${Math.round(d)} m`, d > 125 || d < 11); if (d < 11) hud.hint = 'Too close!'; else if (d > 125) hud.hint = 'It is getting away!';
      if (a.far > 14) { this.fail('The van got away.'); return null; } if (a.close > 3.5) { this.fail('The driver has seen you.'); return null; } if (a.run > s.secs) { c.star = false; this.step(); return null; } return { x: c.x, y: c.y + .4, z: c.z, r: 1.6 };
    }
    if (s.kind === 'land') { if (p.heli && fly.landed && low < 1.5) { if (this.reached(...s.at, s.r)) this.step(); else hud.hint = 'Land on the mark'; } return { x: s.at[0], z: s.at[1], r: 9 }; }
    if (s.kind === 'drop') {
      if (p.chute) { a.drop ||= { h: low }; } else if (a.drop && p.ground && !p.heli) { const h = a.drop.h, d = Math.hypot(p.pos.x - s.at[0], p.pos.z - s.at[1]); a.drop = null; if (h < s.up) hud.say(`That was only ${Math.round(h)} m. Higher, please.`, 5); else if (d > s.r) hud.say(`${Math.round(d)} m beside the mark. Once more!`, 5); else { this.step(); return null; } } if (p.heli) hud.hint = low < s.up + 15 ? `Higher: ${Math.round(low)} of ${s.up + 15} m` : this.reached(...s.at, 170) ? this.game.touch ? 'Tap Jump to leave' : 'E to jump out' : 'Fly over the park'; else if (!p.chute) { const o = this.game.helis.list.filter(o => o.ready).sort((A, B) => Math.hypot(A.x - p.pos.x, A.z - p.pos.z) - Math.hypot(B.x - p.pos.x, B.z - p.pos.z))[0]; if (o) return { x: o.x, y: o.y, z: o.z, r: 3.4 }; } return { x: s.at[0], z: s.at[1], r: 8 };
    }
    if (s.kind === 'talk' && s.who && !this.scene) { const n = this.seat(1, s.who, s.at || a.t.at); if (!n) return { x: (s.at || a.t.at)[0], z: (s.at || a.t.at)[1], r: 2 }; if (!this.reached(n.x, n.z, p.car ? 0 : 3.2)) { hud.hint = p.car && this.reached(n.x, n.z, 14) ? `Get out and talk to ${CAST[s.who].name}` : ''; return { x: n.x, y: n.y, z: n.z, r: 1.2 }; } this.talk(s.lines, n, () => this.step()); }
    return null;
  }
  roof([x, z]) { const k = x + ',' + z; if (this.rk !== k || this.ry == null) { const r = this.game.phys.ray(x, 190, z, 0, -1, 0, 300, SOLID); this.rk = k; this.ry = r ? 190 - r.t : null; } return this.ry ?? this.game.ter.h(x, z) + 10; }
  finale(a) { const k = this.game.q.fx, shells = new Fx(k * 6); this.game.scene.add(shells.grp); this.show = { t: 0, next: 0, a, fx: shells }; const { weather, sound } = this.game; this.game.hold = true; document.body.classList.add('film'); setTimeout(() => sound.bells?.(4, 12, 3.2), 900); weather.hold = false; weather.set('fair'); this.talk([['emil', '... four. And now the big one.'], ['emil', 'Sing, old girl.']], null, null); }
  fireworks(dt) {                                              // the end of the story, seen from around the tower
    const s = this.show, { cam, post } = this.game, { fx } = s; s.t += dt; fx.update(dt); const [X, Z] = [-74, 555], y = this.roof([X, Z]), a = s.t * .09 + .6, R = 62 - Math.min(18, s.t); cam.position.set(X + Math.cos(a) * R, y + 6 + s.t * .7, Z + Math.sin(a) * R); cam.lookAt(X, y + 13 + s.t * .5, Z); if (Math.abs(cam.fov - 55) > .1) { cam.fov = 55; cam.updateProjectionMatrix(); } cam.updateMatrixWorld(); if (post) post.dof = null;
    if (s.t > 2.5 && s.t > s.next && s.t < 24) {
      s.next = s.t + .35 + Math.random() * .5; const x = X - Math.cos(a) * 26 + (Math.random() - .5) * 64, z = Z - Math.sin(a) * 26 + (Math.random() - .5) * 64, h = y + 14 + Math.random() * 22, n = Math.min(70, fx.n / 15 | 0), c = pick([[1, .07, .03], [1, .5, .08], [.08, .32, 1], [.12, 1, .16], [1, .10, .55]]).map(v => v * .8), white = [.8, .7, .5];
      fx.puff('burst', x, h, z, 0, 4, 0, { r: 8, grow: 12, life: .25, a: .16, c, glow: 1 }); for (let i = 0; i < n; i++) { const u = Math.random() * 6.283, w = Math.random() * 2 - 1, q = Math.sqrt(1 - w * w), v = i % 4 ? 25 + Math.random() * 3 : 12, V = [Math.cos(u) * q * v, w * v + 4, Math.sin(u) * q * v], life = 1.7 + Math.random(); for (const [k, r] of [[0, .46], [.055, .30], [.10, .18]]) fx.puff('burst', x - V[0] * k, h - V[1] * k, z - V[2] * k, ...V, { r, grow: -.1, life, a: 1, c: i % 4 ? c : white, glow: 1 }); }      // two smaller ones behind each spark make a tail
      this.game.sound.burst('lowpass', 240, .5, .7, .6); this.game.sound.burst('highpass', 3000, .05, .8);
    }
    if (s.t > 26) { this.show = null; this.game.scene.remove(fx.grp); fx.grp.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); this.game.hold = false; document.body.classList.remove('film'); this.step(); }
  }

  // ---- races, taxi
  race(r) { const { p } = this.game; if (!p.car) return; const a = this.act_ = { race: r, name: r.name, i: 0, count: 3.6, clock: 0, g: 0, from: { car: { k: p.car.k, c: p.car.c, a: p.car.a } } }; this.gates(a, r.via); a.from.x = r.at[0]; a.from.z = r.at[1]; this.way = null; this.task('Reach every **gate**', `Gold ${r.medals[0]} s, silver ${r.medals[1]} s, bronze ${r.medals[2]} s`); }
  racing(dt) {
    const a = this.act_, { p, sound, hud } = this.game; if (a.failed) return null; if (a.count > 0) { const n = Math.ceil(a.count); a.count -= dt; if (Math.ceil(a.count) !== n) { sound.tone(a.count > 0 ? 660 : 1320, 0, .08, a.count > 0 ? .2 : .5, 'square'); } $('#count').textContent = a.count > 0 && a.count < 3 ? Math.ceil(a.count) : ''; p.locked = a.count > 0; if (a.count <= 0) { hud.say('Go!', 1); $('#count').textContent = ''; } return a.gates[0]; } p.locked = false; if (!p.car) { this.fail('You left the car.'); return null; }
    a.clock += dt; const g = a.gates[a.g], last = a.r?.medals[2]; this.timer(`${secs(a.clock)}   ${a.g} / ${a.gates.length}`, a.clock > a.race.medals[2]); if (Math.hypot(p.pos.x - g.x, p.pos.z - g.z) < g.r + 1 && Math.abs(p.pos.y - g.y) < 6) { sound.sting('step'); if (++a.g >= a.gates.length) { this.finish(a); return null; } } if (a.clock > a.race.medals[2] * 2) { this.fail('That took too long.'); return null; } this.after = a.gates[a.g + 1] || null; return a.gates[a.g];
  }
  finish(a) { const { race: r, clock: t } = a, m = r.medals.findIndex(v => t <= v), old = this.save.medals[r.id], best = !old || t < old.t; if (best) this.save.medals[r.id] = { t: Math.round(t * 10) / 10, m: m < 0 ? 3 : m }; this.end(); this.card(m < 0 ? secs(t) : ['Gold', 'Silver', 'Bronze'][m], `${r.name}  ·  ${secs(t)}${best ? '  ·  Your best' : ''}`, m < 0 ? '' : 'win'); this.game.sound.sting(m < 0 ? 'step' : 'done'); const pay = best && m >= 0 && (!old || old.m > m) ? [80, 45, 25][m] : 0; if (pay) this.earn(pay); else this.store(); }
  taxi() {
    const { p, hud, traffic } = this.game; if (this.act_?.taxi) { hud.say('Taxi: off duty'); this.end(); return; } if (this.act_ || !p.car) { if (!this.act_) hud.say('You need a car for that'); return; } this.act_ = { taxi: true, name: 'Taxi', state: 'find', rides: 0 }; this.way = null; this.call();
  }
  call() {                                                     // somebody waits by a road not too far away
    const { p, traffic } = this.game, a = this.act_, net = traffic.net; let e = null; for (let r = 420; !e && r < 1500; r += 300) e = net.near(p.pos, 90, r); if (!e) return this.end(); const q = net.pos(e, 1, e.L / 2, e.wd / 2 + 1.2, {}), who = look(Math.random); a.state = 'find'; a.at = [q.x, q.z]; a.road = [e.P[e.P.length >> 1][0], e.P[e.P.length >> 1][1]]; a.who = { col: who.col, part: who.part }; a.voice = .85 + Math.random() * .45; this.task('Pick up the **passenger**', this.game.touch ? 'The menu ends the shift.' : 'J ends the shift.'); this.timer('');
  }
  driving(dt) {
    const a = this.act_, { p, hud, sound } = this.game; if (a.failed) return null; if (!p.car) { if ((a.out = (a.out || 0) + dt) > 12) { hud.say('Taxi: off duty'); this.end(); } hud.hint = 'Back into the car'; return null; } a.out = 0;
    if (a.state === 'find') { const n = this.seat(0, a.who, a.at); if (n) { n.a.pose(this.reached(n.x, n.z, 60) ? POSE.wave : POSE.phone); if (this.reached(n.x, n.z, 7.5)) { if (Math.abs(p.v) < 1.2) { this.seat(0, null); sound.door(true); const net = this.game.traffic.net; let e = null; for (let i = 0; i < 9 && !e; i++) e = net.near(p.pos, 380, 1400); e ||= net.near(p.pos, 150, 2200); if (!e) { this.end(); return null; } const m = e.P[e.P.length >> 1], w = this.gps.find(p.pos.x, p.pos.z, ...m); a.state = 'ride'; a.to = m; a.L = w.L; a.t0 = w.L / FEEL.taxi + 16; a.all = a.t0; a.bump = 0; this.task(`Drive to **${hud.name(...m)}**`, this.game.touch ? 'The menu ends the shift.' : 'J ends the shift.'); const L = pick(RIDERS); this.talk(L.map(t => ['rider', t]), null, null); if (this.scene) { this.scene.name = 'Passenger'; this.scene.voice = a.voice; $('#talk').children[0].textContent = 'Passenger'; } } else hud.hint = 'Stop here'; } } return { x: a.at[0], z: a.at[1], r: 3, color: COLORS.side }; }
    a.t0 -= dt; this.timer(clock(a.t0), a.t0 < 15); if (a.t0 < -45) { this.fail('The passenger has got out.'); return null; } if (this.reached(...a.to, 9)) { if (Math.abs(p.v) < 1.2) { const fare = FEEL.fare[0] + a.L / 100 * FEEL.fare[1] / 3, tip = Math.max(0, a.t0 / a.all) * fare * .8 * Math.max(0, 1 - a.bump / 20), sum = Math.round((fare + tip) * 2) / 2; a.rides++; this.save.rides++; sound.door(true); this.earn(sum, tip > fare * .3 ? 'Fare and a good tip' : 'Fare'); this.talk([['rider', a.bump > 16 ? 'I think I will walk next time.' : pick(THANKS)]], null, null); if (this.scene) { this.scene.name = 'Passenger'; $('#talk').children[0].textContent = 'Passenger'; } this.call(); } else hud.hint = 'Stop here'; } return { x: a.to[0], z: a.to[1], r: 5, color: COLORS.side };
  }

  // ---- E: what can be done here? hint: only the text for it
  act(hint) {
    const { p, people, sound, hud } = this.game; if (!this.on) return hint ? '' : false; if (this.act_?.failed) return hint ? '' : this.again(true); if (this.scene) return hint ? '' : this.skip(); if (this.act_) return hint ? '' : false; const foot = !p.car && !p.heli && !p.chute, t = this.next;
    if (foot && t && this.cast[0].id === t.who && this.reached(this.cast[0].spot.x, this.cast[0].spot.z, FEEL.reach)) { if (hint) return `talk to ${CAST[t.who].name}`; this.begin(t); return true; }
    if (p.car && Math.abs(p.v) < 4) { const r = RACES.find(r => this.reached(...r.at, 9)); if (r) { if (hint) return `race: ${r.name}`; this.race(r); return true; } }
    if (foot && p.ground) { let best = null, d0 = 2.1; for (const o of people.p) { if (!o.e || o.hide || o.jump) continue; const d = Math.hypot(o.x - p.pos.x, o.z - p.pos.z); if (d < d0 && Math.abs(o.y - p.pos.y) < 1.5) { d0 = d; best = o; } } if (best && !(best.told > 0)) { if (hint) return 'say hello'; best.wait = 5; best.told = 25; best.a = Math.atan2(p.pos.x - best.x, p.pos.z - best.z); this.with = best; this.game.walk.face = best.a + Math.PI; this.talk(pick(CHAT).map(t => ['someone', t]), null, null); if (this.scene) this.scene.voice = 1.9 - best.s; return true; } } return hint ? '' : false;
  }
  crash(hit) { const a = this.act_; if (a?.s?.care) a.care += Math.max(0, hit - 1.2); if (a?.taxi) a.bump = (a.bump || 0) + hit; }

  // ---- once per picture
  update(dt) {
    const { game } = this, { p, hud, music, sound, ter, sky } = game; if (!this.on) return; hud.hint = ''; this.after = null; this.stand(dt); const s = this.scene; if (s) { s.k += dt; if ((s.t -= dt) < 0) this.line(); } if (this.with) { const o = this.with; o.told -= dt; if (o.wait > 0) o.a += turn(Math.atan2(p.pos.x - o.x, p.pos.z - o.z) - o.a) * Math.min(1, dt * 6); if (o.told < 0) this.with = null; }
    const v = Math.abs(p.v) * dt / 1000, km = this.save.km; if (p.heli || p.chute) km.air += v; else if (p.car) km.car += v; else km.foot += (game.walk.speed || 0) * dt / 1000; if ((this.t += dt) > 20) { this.t = 0; if (game.shop.cash !== this.save.cash || !this.act_) this.store(); }
    if (this.show) { this.fireworks(dt); this.marks.show(null); return; } let at = null; const a = this.act_; if (a) at = a.race ? this.racing(dt) : a.taxi ? this.driving(dt) : this.run(dt);
    else if ((this.pause = (this.pause || 0) - dt) < 0) {      // free: whoever has the next task stands there
      const t = this.next; if (t) { const n = this.seat(0, t.who, t.at); at = { x: n?.x ?? t.at[0], z: n?.z ?? t.at[1], y: n?.y, r: 1.3 }; if (this.asked !== t.id && p.ground) { this.asked = t.id; this.task(`${TASKS.indexOf(t) ? 'See' : 'Go and see'} **${CAST[t.who].name}**`, CAST[t.who].role); setTimeout(() => { if (!this.act_) this.task(''); }, 9000); } } else this.seat(0, null);
      const r = p.car && RACES.find(r => this.reached(...r.at, 45)); if (r) at = { x: r.at[0], z: r.at[1], r: 6, color: COLORS.side }; if (this.way) { if (this.reached(...this.way, 14)) { this.way = null; sound.sting('map'); } else at = { x: this.way[0], z: this.way[1], r: 4, color: COLORS.way }; }
    }
    if (at && at.y == null) at.y = ter.walk(at.x, at.z); if (at && !Number.isFinite(at.y)) at.y = 0; this.at = at; this.gps.to(at && at.gate === undefined || a?.race || a?.s?.kind === 'race' ? at && [at.x, at.z] : null); this.gps.update(dt, p); this.marks.show(at, this.after); this.film(dt); hud.hint ||= this.scene ? '' : (() => { const h = this.act(true); return h ? (game.touch ? `Tap Go to ${h}` : `E to ${h}`) : ''; })();
    const b = this.marks.ring(dt); if (b) { b.got = true; this.save.bells.push(b.i); const n = this.save.bells.length; sound.sting('find'); sound.strike?.(880, .1, .05); for (let i = 0; i < 14; i++) game.fx.puff('spark', b.x, b.y, b.z, (Math.random() - .5) * 5, 1 + Math.random() * 3, (Math.random() - .5) * 5, { r: .05, grow: 0, life: .7, a: 1, c: [4, 2.6, .8], glow: 1 }); this.earn(FEEL.bell, `Little bell ${n} of ${BELLS.length}`); if (n === BELLS.length) { this.earn(FEEL.bells); this.card('All the bells', `+ ${francs(FEEL.bells * 100)}`, 'win'); } }
    this.cams.visible = this.boxes.some(c => Math.hypot(p.pos.x - c.x, p.pos.z - c.z) < 170); for (const c of this.boxes) { c.wait -= dt; if (c.wait > 0 || !p.car) continue; const kmh = Math.abs(p.v) * 3.6; if (kmh > FEEL.fast + FEEL.grace && Math.hypot(p.pos.x - c.rx, p.pos.z - c.rz) < 9) { c.wait = 30; const f = Math.round(clamp(lerp(...FEEL.fine, (kmh - FEEL.fast) / 60), ...FEEL.fine) / 10) * 10; $('#flash').classList.remove('on'); void $('#flash').offsetWidth; $('#flash').classList.add('on'); sound.burst('highpass', 5000, .2, .05); this.save.fines++; this.earn(-f, `Speed camera: ${Math.round(kmh)} km/h`); } }
    music.mood = a && !a.failed ? (a.race || a.s?.kind === 'race' ? 'race' : a.taxi ? null : 'task') : 'calm';
    if (this.shown !== game.shop.cash) { this.shown += Math.sign(game.shop.cash - this.shown) * Math.min(Math.abs(game.shop.cash - this.shown), Math.max(10, Math.abs(game.shop.cash - this.shown) * dt * 6 | 0)); $('#cash').textContent = francs(this.shown); }
  }
  reset() { store.set('save', null); this.on = false; }
  // ---- numbers for the menu
  get list() { const d = this.save.done, k = this.save.km, f = (v, n = 1) => v.toFixed(n).replace('.', ','); return { tasks: TASKS.map(t => ({ title: t.title, who: CAST[t.who].name, state: d.includes(t.id) ? 'done' : t === this.next ? 'next' : 'later' })), races: RACES.map(r => ({ name: r.name, m: this.save.medals[r.id] })), bells: [this.save.bells.length, BELLS.length], numbers: [['On foot', f(k.foot) + ' km'], ['By car', f(k.car) + ' km'], ['In the air', f(k.air) + ' km'], ['Taxi rides', this.save.rides], ['Speeding tickets', this.save.fines]], part: Math.round((d.length / TASKS.length * .6 + Object.values(this.save.medals).filter(m => m.m < 3).length / RACES.length * .15 + this.save.bells.length / BELLS.length * .25) * 100) }; }
}
const HAIR0 = 1 + 8 * (1 + 32);
