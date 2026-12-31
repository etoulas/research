// On foot: walking, jumping, standing on anything solid, climbing, and swimming in the lake. A mode has enter, step (60 times a second), update (every picture) and leave.
import * as THREE from 'three';
import { IS, Mover, SOLID, seek } from './physics.js';
import { FEEL as DEEP } from './chute.js';
import { POSE } from './folk.js';

// How it feels: speeds in m/s, sizes in m
const FEEL = { walk: 2.6, run: 6.8, jump: 4, climb: 2.4, side: 1.7, pull: 3.2, reach: .6, step: .35, slope: 54, swim: 1.5, crawl: 3, deep: 1.35 };      // deep: how far the feet of a swimmer are below the surface
const HALF = .55, RADIUS = .3, MID = HALF + RADIUS + .02, HOLD = seek('fixed', 'parked', 'active', 'traffic'), MOVING = seek('parked', 'active', 'traffic', 'train'), { clamp } = THREE.MathUtils, NONE = { x: 0, y: 0, z: 0, w: 1 }, UP = new THREE.Vector3(0, 1, 0), SIDE = new THREE.Vector3(1, 0, 0), LIE = new THREE.Quaternion();

export class Walk {
  constructor(game) {
    const { R, world } = game.phys; this.game = game; this.phys = game.phys; this.vel = new THREE.Vector3(); this.want = new THREE.Vector3(); this.c = new THREE.Vector3(); this.m = new Mover(); this.drift = new THREE.Vector3(); this.speed = this.lift = this.dip = this.t = this.lost = this.stuck = this.tilt = 0; this.swim = false; this.grip = this.path = null; this.face = this.off = 0; this.D = .4;
    this.col = world.createCollider(R.ColliderDesc.capsule(HALF, RADIUS).setCollisionGroups(IS.you)); this.shape = new R.Capsule(HALF, RADIUS); this.slim = new R.Capsule(HALF - .05, .24); this.foot = new R.Ball(RADIUS - .04);
    const k = this.k = world.createCharacterController(.02); k.enableAutostep(FEEL.step, .15, false); k.setMaxSlopeClimbAngle(FEEL.slope * Math.PI / 180); k.setMinSlopeSlideAngle((FEEL.slope + 3) * Math.PI / 180); k.setApplyImpulsesToDynamicBodies(true); k.setCharacterMass(60);
  }
  enter(x, z, y = this.game.solid.level(x, z)) { const { p } = this.game; p.pos.set(x, y, z); p.v = p.vy = 0; p.ground = true; this.c.set(x, y + MID, z); this.m.set(this.c); this.vel.set(0, 0, 0); this.drift.set(0, 0, 0); this.grip = this.path = null; this.lift = this.dip = this.tilt = 0; this.swim = false; this.face = p.yaw + Math.PI; }
  leave() { this.grip = this.path = null; if (this.game.hero) this.game.hero.mesh.visible = false; }
  jump() {                                                     // in a deep fall it opens the parachute, unless there is a wall to hold on to
    const { game } = this, { p } = game; if (this.path) return; if (this.swim) { if (!this.out()) { p.vy = 2.4; this.splash(.25); } } else if (p.ground) { p.vy = FEEL.jump; p.ground = false; this.since = 0; } else if (this.falling && !this.wall(-Math.sin(p.yaw), -Math.cos(p.yaw)).some(Boolean)) this.dive(true);
  }
  get falling() { const { p } = this.game, { c } = this; return !p.ground && !this.grip && !this.path && !this.swim && p.vy < -1 && this.deep(c) > DEEP.deep; }      // deep enough for the parachute
  deep(c) { const r = this.phys.ray(c.x, c.y, c.z, 0, -1, 0, 900, SOLID); return Math.min(r ? r.t - MID : 0, -this.wet(c)); }
  dive(open) { const { game, c, vel, drift: r } = this; game.use(game.chute, c.x, c.y - MID, c.z, this.want.set(vel.x + r.x, game.p.vy, vel.z + r.z), open); }

  // ---- in the lake
  wet(c = this.c) { return this.game.world.lake.deep(c.x, c.z, c.y - MID); }      // how far the feet are below the surface
  splash(k) { const { fx, sound, world } = this.game, { c } = this, r = () => Math.random() - .5; sound.splash(k); for (let i = 0; i < 3 + k * 22; i++) { const a = Math.random() * 6.28, s = .4 + k * 1.6; fx.puff('spray', c.x + Math.cos(a) * .3, world.lake.y + .05, c.z + Math.sin(a) * .3, Math.cos(a) * s + r(), .8 + k * 4 * Math.random(), Math.sin(a) * s + r(), { r: .03 + k * .13, grow: .1 + k * .9, life: .3 + k * .7, a: .3, c: [.85, .9, .93] }); } }
  float(h, wet) {                                              // at the surface, and back up to it after a jump
    const { p, input, shop } = this.game, { c, vel, drift: r } = this, a = input.axes, fwd = a.fwd - input.stick.y, side = a.side + input.stick.x, sp = (input.run ? FEEL.crawl * shop.faster : FEEL.swim) / Math.max(1, Math.hypot(fwd, side)), S = Math.sin(p.yaw), C = Math.cos(p.yaw);
    if (!this.swim) { this.swim = true; this.grip = null; this.stuck = 0; if (p.vy < -2) this.splash(clamp(-p.vy / 11, .2, 1)); } p.ground = false; r.multiplyScalar(Math.exp(-3 * h)); r.y = 0; vel.lerp(this.want.set((C * side - S * fwd) * sp, 0, (-C * fwd - S * side) * sp), Math.min(1, h * 2.6));
    p.vy += (clamp((wet - FEEL.deep) * 3, -1.2, 2.2) - p.vy) * Math.min(1, h * (4 + Math.abs(p.vy))); this.k.disableSnapToGround(); const X = (vel.x + r.x) * h, Z = (vel.z + r.z) * h, m = this.move(X, p.vy * h, Z), want = Math.hypot(X, Z), went = Math.hypot(m.x, m.z); this.speed = went / h;
    this.stuck = want > .4 * h && went < want * .4 ? this.stuck + h : 0; if (this.stuck > .4) { this.stuck = -.6; this.out(Math.atan2(-vel.x, -vel.z)); } this.shove();      // who keeps swimming against a jetty climbs onto it
  }
  out(yaw = this.game.p.yaw, dry) { this.grip = { x: -Math.sin(yaw), z: -Math.cos(yaw), up: 0, blocked: 0 }; const ok = this.over(0, dry) || this.over(1.2, dry); this.grip = null; if (ok && !dry) this.splash(.2); return ok; }      // out of the water onto what is in front; dry: only asks whether that is possible

  step(h) {
    const { p, input } = this.game, { c } = this; this.since = (this.since || 0) + h; if ((this.t -= h) < 0) { this.t = .5; this.rescue(); }
    if (p.vy < -14 && !this.path && this.deep(c) > DEEP.open + 4) return this.dive(false);      // very deep: goes on as a jump from the air
    const wet = this.wet(); if (this.path) this.swing(h); else if (wet > (this.swim ? 1.12 : 1.3)) this.float(h, wet); else if (this.swim = false, !(input.down('Space') && !p.ground && this.climb(h))) { this.grip = null; this.go(h, wet); }
    this.m.next(c);
  }
  go(h, wet = 0) {
    const { p, input, sound } = this.game, { c, vel, k } = this, a = input.axes, fwd = a.fwd - input.stick.y, side = a.side + input.stick.x, sp = (input.run ? FEEL.run * this.game.shop.faster : FEEL.walk) * (1 - .55 * clamp(wet / 1.1, 0, 1)) / Math.max(1, Math.hypot(fwd, side)), S = Math.sin(p.yaw), C = Math.cos(p.yaw);
    vel.lerp(this.want.set((C * side - S * fwd) * sp, 0, (-C * fwd - S * side) * sp), Math.min(1, h * (p.ground ? 11 : 2.5)));
    const was = p.ground, b = was && p.vy <= 0 ? this.below() : null, r = this.drift; if (was) { if (b) { const v = b.velocityAtPoint({ x: c.x, y: c.y - MID, z: c.z }); r.set(v.x, v.y, v.z); p.yaw += b.angvel().y * h; } else if (p.vy <= 0) r.set(0, 0, 0); } else r.y = 0;      // what you stand on takes you along, also during a jump
    if (b?.isKinematic()) return this.aboard(h, r);
    p.vy -= 9.81 * h; const y0 = c.y; if (was && p.vy <= 0) k.enableSnapToGround(FEEL.step); else k.disableSnapToGround();
    const X = (vel.x + r.x) * h, Z = (vel.z + r.z) * h, m = this.move(X, p.vy * h + r.y * h, Z), want = Math.hypot(X, Z); if (want > .02 && Math.hypot(m.x, m.z) < want * .1) { const up = this.move(0, .02, 0, SOLID).y, n = this.move(X, p.vy * h + r.y * h - up, Z); m.x += n.x; m.y += n.y + up; m.z += n.z; }      // on level floors the engine sometimes stops for a step without a reason
    this.speed = Math.hypot(m.x / h - r.x, m.z / h - r.z);
    if (k.computedGrounded() && p.vy <= 0 && (m.y > p.vy * h * .5 || this.floor())) { if (p.vy < -5) { this.dip = Math.min(.45, -p.vy * .03); this.vel.multiplyScalar(.4); if (wet > .2) this.splash(.3); else sound.thud(-p.vy / 12); } p.vy = 0; p.ground = true; } else { if (p.vy > 0 && m.y < p.vy * h * .4) p.vy = 0; p.ground = false; }
    if (was && p.ground && Math.abs(c.y - y0 - r.y * h) > .05) this.lift -= c.y - y0;      // steps are smoothed for the eyes
    this.shove();
  }
  move(x, y, z, what = SOLID) { const { c, k, col } = this; col.setTranslation(c); k.computeColliderMovement(col, { x, y, z }, undefined, what); const m = k.computedMovement(); c.x += m.x; c.y += m.y; c.z += m.z; return m; }
  floor() {                                                    // is there something to stand on below? The engine also takes a wall you slide down for ground
    const { c } = this, r = this.phys.world.castShape({ x: c.x, y: c.y - HALF, z: c.z }, NONE, { x: 0, y: -1, z: 0 }, this.foot, 0, FEEL.step, true, undefined, SOLID); return !!r && Math.abs(r.normal1.y) > .35;
  }
  below() {                                                    // the vehicle under your feet
    const { c } = this, r = this.phys.world.castShape({ x: c.x, y: c.y - HALF, z: c.z }, NONE, { x: 0, y: -1, z: 0 }, this.foot, 0, .3, true, undefined, MOVING), b = r?.collider.parent(); return b && !b.isFixed() && !b.isSleeping() ? b : null;
  }
  aboard(h, r) {                                               // on a train: the engine's controller would carry you too, but only in every other step
    const { p } = this.game, { c, vel, phys } = this; const to = { x: c.x + r.x * h, y: c.y + r.y * h, z: c.z + r.z * h }, way = phys.free(this.slim, c, to, seek('ground', 'fixed')); c.lerp(to, way < 1 ? Math.max(0, way - .1) : 1); this.k.disableSnapToGround();      // a platform roof holds you back while the train goes on
     const m = this.move(vel.x * h, 0, vel.z * h, seek('ground', 'fixed', 'parked', 'active', 'traffic', 'loose', 'edge')); this.speed = Math.hypot(m.x, m.z) / h;
    const f = phys.world.castShape({ x: c.x, y: c.y - HALF + .2, z: c.z }, NONE, { x: 0, y: -1, z: 0 }, this.foot, 0, .2 + FEEL.step, true, undefined, seek('train')); if (f) { c.y += .2 - f.time_of_impact + MID - HALF - RADIUS + .04; p.vy = 0; } else p.ground = false;
  }
  shove() {                                                    // cars and trains push you out of their way
    const { c, col, phys } = this, L = []; phys.world.intersectionsWithShape(c, NONE, this.shape, s => { L.push(s); return true; }, undefined, MOVING); if (!L.length) return; col.setTranslation(c);
    for (const s of L) { const t = col.contactCollider(s, 0); if (!t || t.distance > 0) continue; const d = .02 - t.distance, n = t.normal2, x = n.x * d, y = Math.max(0, n.y * d), z = n.z * d, m = this.move(x, y, z, seek('ground', 'fixed', 'edge')); if (Math.hypot(m.x, m.y, m.z) < d * .3) this.move(0, .1, 0, seek('fixed')); }
  }
  rescue() {                                                   // under the ground or locked in a house
    const { game: { p, ter, solid }, c } = this; const y = c.y - MID, g = ter.at(c.x, c.z, y); if (y < g - .6) { this.saved = (this.saved || 0) + 1; c.y = (g < ter.at(c.x, c.z) - 1.5 ? g : ter.walk(c.x, c.z)) + MID + .05; p.vy = 0; }
    this.lost = !this.path && solid.shut(c.x, c.y - MID, c.z) ? this.lost + 1 : 0; if (this.lost > 1) { this.lost = 0; this.enter(...solid.free(c.x, c.z, c.y - MID)); }
  }

  // ---- climbing: hold the jump key against anything steep
  wall(fx, fz) {                                               // looks for a wall in one direction at three heights
    const { c } = this, at = dy => { const r = this.phys.ray(c.x, c.y + dy, c.z, fx, 0, fz, RADIUS + FEEL.reach, HOLD); if (r && r.n.x * fx + r.n.z * fz > 0) { r.n.x *= -1; r.n.y *= -1; r.n.z *= -1; } return r && Math.abs(r.n.y) < .82 && r.n.x * fx + r.n.z * fz < -.3 ? r : null; }; return [at(-.62), at(.1), at(.62)];
  }
  climb(h) {
    const { p, input, sound } = this.game, { c } = this, first = !this.grip, g = this.grip || { x: -Math.sin(p.yaw), z: -Math.cos(p.yaw), up: 0, blocked: 0 }; if (first && this.since < .1) return false;      // g: direction to the wall
    const [low, mid, top] = this.wall(g.x, g.z), hit = mid || top || low; if (!hit) return false; const n = hit.n, l = Math.hypot(n.x, n.z); if (first) { this.vel.set(0, 0, 0); this.drift.set(0, 0, 0); } this.grip = g; g.x = -n.x / l; g.z = -n.z / l; p.vy = 0; p.ground = false;
    if (!mid && !top && this.over(0)) return true;
    const a = input.axes, fwd = a.fwd - input.stick.y, side = a.side + input.stick.x, up = fwd < -.3 ? -FEEL.climb : Math.abs(side) > .3 && fwd < .3 ? 0 : FEEL.climb, w = Math.abs(side) > .3 ? side * FEEL.side : 0, rx = -g.z, rz = g.x;
    const y = up * Math.sqrt(1 - n.y * n.y), into = clamp((hit.t - RADIUS - .05) * 6, -1.5, 1.5) + up * n.y, x0 = c.x, z0 = c.z, y0 = c.y; this.k.disableSnapToGround(); const m = this.move((g.x * into + rx * w) * h, y * h, (g.z * into + rz * w) * h);
    if (w && !this.wall(g.x, g.z).some(Boolean)) { c.x = x0; c.z = z0; }                            // end of the wall
    if (up < 0 && this.k.computedGrounded()) { p.ground = true; this.grip = null; return true; }
    if (up > 0 && m.y < y * h * .3) { if (++g.blocked > 2) { g.blocked = -20; this.over(0) || this.over(3); } } else if (g.blocked > 0) g.blocked = 0;
    const by = Math.abs(c.y - y0) + Math.hypot(c.x - x0, c.z - z0); this.climbing = by > .004; g.up += by; if (g.up > .55) { g.up = 0; sound.step(0, .5); } this.speed = 0; return true;
  }
  over(out, dry) {                                                  // a way onto the edge above: down a little if the roof slopes, out from the wall as far as needed, up, and in
    const { c, phys, grip: g, slim } = this, UP = 2.8;
    for (const low of out ? [0, .5, 1, 1.6] : [0]) {
      const S = { x: c.x, y: c.y - low, z: c.z }; if (low && phys.free(slim, c, S) < 1) return false;
      for (let d = out ? .2 : 0; d <= out; d += .2) {
        const A = { x: c.x - g.x * d, y: S.y, z: c.z - g.z * d }; if (d && phys.free(slim, S, A) < 1) break; const up = phys.free(slim, A, { ...A, y: A.y + UP }) * UP - .02, feet = A.y - MID; if (up < .2) continue;
        for (const i of [.5, .7, .95, 1.25]) {
          const x = A.x + g.x * i, z = A.z + g.z * i, r = phys.ray(x, feet + up + .5, z, 0, -1, 0, up + .6, SOLID); if (!r || Math.abs(r.n.y) < .2) continue; const Y = feet + up + .5 - r.t, slope = Math.min(.4, RADIUS * (1 / Math.abs(r.n.y) - 1)), y = Y + MID + .04 + slope; if (Y < c.y - MID + .1 || y > A.y + up) continue;
          const B = { x: A.x, y, z: A.z }, T = { x, y, z }; if (phys.free(slim, B, T) < 1 || !phys.fits(slim, T)) continue; if (dry) return true; this.path = [...(low ? [S] : []), ...(d ? [A] : []), B, T]; this.grip = null; this.game.sound.step(); return true;
        }
      }
    } return false;
  }
  swing(h) {
    const { p } = this.game, { c, path } = this, t = path[0], d = Math.hypot(t.x - c.x, t.y - c.y, t.z - c.z), s = FEEL.pull * h; p.vy = 0; p.ground = false; this.vel.set(0, 0, 0); this.speed = 0;
    if (d > s) c.addScaledVector(this.want.set(t.x - c.x, t.y - c.y, t.z - c.z), s / d); else { c.copy(t); path.shift(); if (!path.length) this.path = null; }
  }
  get facing() { const { p } = this.game; return p.ground && this.wall(-Math.sin(p.yaw), -Math.cos(p.yaw)).some(Boolean); }      // for the hint

  update(dt) {                                                 // eyes: slight bobbing, one footstep per half wave
    const { p, cam, sound, input, phys } = this.game, v = this.speed; p.pos.lerpVectors(this.m.p0, this.m.p1, phys.a); p.pos.y -= MID; const old = p.bob; if (p.ground) p.bob += v * dt * (v > 4 ? .74 : 1.46); if (this.swim) p.bob += (.3 + v * .36) * dt; const wet = this.swim ? 9 : this.wet(); if (Math.floor(old) !== Math.floor(p.bob) && v > .8) { if (wet > .04) this.splash(this.swim ? .06 + v * .02 : .05 + v * .02); else sound.step(this.game.world.soft?.(p.pos.x, p.pos.z) ? 1 : 0, v > 4 ? 1 : .6); }
    this.lift *= Math.exp(-14 * dt); this.dip *= Math.exp(-7 * dt); const a = Math.min(1, v / 3) * (v > 4 ? .05 : .024), w = Math.sin(p.bob * Math.PI) * a * .5;
    const { hero, shop } = this.game, out = (p.tp || !!this.game.play?.scene?.shot) && !shop?.here; this.body(dt, v, out);
    if (!out) { cam.position.set(p.pos.x + Math.cos(p.yaw) * w, p.pos.y + p.eye + this.lift - this.dip - Math.abs(Math.cos(p.bob * Math.PI)) * a, p.pos.z - Math.sin(p.yaw) * w); cam.rotation.set(p.pitch, p.yaw, 0); this.D = .4; }
    else {                                                     // over the shoulder; the arm of the camera gets shorter where something is in the way
      const S = Math.sin(p.yaw), C = Math.cos(p.yaw), run = v > 4, y = p.pos.y + (this.swim ? 2.05 : 1.56) + this.lift - this.dip * .6, side = .46, W = seek('ground', 'fixed', 'parked', 'traffic', 'train'), r0 = phys.ray(p.pos.x, y, p.pos.z, C, 0, -S, side + .25, W), s = r0 ? Math.max(0, r0.t - .25) : side; this.off += ((this.grip ? 0 : s) - this.off) * Math.min(1, dt * 8);
      const x = p.pos.x + C * this.off, z = p.pos.z - S * this.off, far = this.grip || this.path || this.swim ? 3.9 : run ? 3.3 : 2.75, d = this.want.set(S * Math.cos(p.pitch), -Math.sin(p.pitch), C * Math.cos(p.pitch)), r = phys.ray(x, y, z, d.x, d.y, d.z, far + .3, W), D = r ? Math.max(.25, r.t - .28) : far; this.D = D < this.D ? D : this.D + (D - this.D) * Math.min(1, dt * 4); cam.position.set(x + d.x * this.D, y + d.y * this.D, z + d.z * this.D); cam.rotation.set(p.pitch, p.yaw, 0);
    }
    const fov = (out ? 60 : 68) + (input.run && v > 4 ? 6 : 0); if (Math.abs(cam.fov - fov) > .1) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 6); cam.updateProjectionMatrix(); }
  }
  body(dt, v, out) {                                           // the player's own figure; seen through its eyes only its shadow is left
    const { hero, p } = this.game, { grip: g, path } = this; if (!hero) return; const go = g ? Math.atan2(g.x, g.z) : path ? this.face : v > .3 ? Math.atan2(this.vel.x, this.vel.z) : out ? this.face : p.yaw + Math.PI; let d = go - this.face; d -= Math.round(d / 6.2832) * 6.2832; this.face += d * Math.min(1, dt * (g ? 9 : 10));
    const { swim } = this; this.tilt += ((swim ? .2 + 1.12 * clamp(v / 1.3, 0, 1) : 0) - this.tilt) * Math.min(1, dt * 4); const run = v > 4, amp = swim ? clamp((v - .3) / 2.2, 0, 1) : p.ground ? Math.min(.86, v < .3 ? 0 : run ? .52 + v * .048 : .16 + v * .115) : 0; hero.step += (amp - hero.step) * Math.min(1, dt * 9); hero.phase = g || path ? hero.phase + dt * (this.climbing ? 7 : path ? 5 : 0) : p.bob * Math.PI; this.air = p.ground ? 0 : (this.air || 0) + dt;
    hero.pose(g || path ? POSE.climb : swim ? POSE.swim : this.air > .1 ? POSE.air : this.dip > .12 ? POSE.land : this.carry ? POSE.carry : hero.talk ? POSE.talk : POSE.walk); hero.head = out ? THREE.MathUtils.clamp(-p.pitch * .5, -.5, .5) - this.tilt * .75 : 0; hero.lit = this.game.ter.levels.hall(p.pos.x, p.pos.y + .5, p.pos.z) ? 1 : 0;
    const m = hero.mesh; m.visible = !out || this.D > .75; m.material = out ? hero.look : hero.ghost; m.position.set(p.pos.x, p.pos.y + this.lift, p.pos.z); m.quaternion.setFromAxisAngle(UP, this.face); if (this.tilt > .01) { const s = 1.4 * Math.sin(this.tilt); m.position.x -= Math.sin(this.face) * s; m.position.y += 1.4 * (1 - Math.cos(this.tilt)); m.position.z -= Math.cos(this.face) * s; m.quaternion.multiply(LIE.setFromAxisAngle(SIDE, this.tilt)); }      // lies in the water, turned around the shoulders
  }
}
