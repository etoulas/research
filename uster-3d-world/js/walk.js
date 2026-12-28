// On foot. A mode has enter, update and leave; game.mode is the active one.
import { Vector3 } from 'three';

const HALF = [2.5, 1.22];                                                      // half length and width of a car plus the player's shoulders

export class Walk {
  constructor(game) { this.game = game; this.vel = new Vector3(); this.want = new Vector3(); }
  enter(x, z) { const { p, ter } = this.game; p.pos.set(x, ter.walk(x, z), z); p.v = 0; }
  leave() { }
  jump() { const { p } = this.game; if (p.ground) { p.vy = 4.6; p.ground = false; } }

  update(dt) {
    const { p, solid, input } = this.game, { vel } = this, a = input.axes, fwd = a.fwd - input.stick.y, side = a.side + input.stick.x;
    const run = input.run, sp = (run ? 6.8 : 2.6) / Math.max(1, Math.hypot(fwd, side)), s = Math.sin(p.yaw), c = Math.cos(p.yaw);
    vel.lerp(this.want.set((c * side - s * fwd) * sp, 0, (-c * fwd - s * side) * sp), Math.min(1, dt * (p.ground ? 11 : 2.5)));
    const n = Math.ceil(Math.hypot(vel.x, vel.z) * dt / .25) || 1; for (let i = 0; i < n; i++) { p.pos.x += vel.x * dt / n; p.pos.z += vel.z * dt / n; solid.push(p.pos, .34, p.pos.y + .45); }
    this.vehicles(); this.fall(dt); this.camera(dt, run);
  }
  vehicles() {                                                                 // step aside from cars and trains
    const { p: { pos }, props, traffic, trains } = this.game;
    const box = (x, z, a) => {
      const dx = pos.x - x, dz = pos.z - z; if (dx * dx + dz * dz > 12) return; const C = Math.cos(a), S = Math.sin(a); let u = dx * C + dz * S, v = -dx * S + dz * C;
      const du = HALF[0] - Math.abs(u), dv = HALF[1] - Math.abs(v); if (du <= 0 || dv <= 0) return;
      if (du < dv) u = Math.sign(u) * HALF[0]; else v = Math.sign(v || 1) * HALF[1]; pos.x = x + u * C - v * S; pos.z = z + u * S + v * C;
    };
    for (const c of props.parked) if (!c.gone && Math.abs(c.x - pos.x) < 5 && Math.abs(c.z - pos.z) < 5) box(c.x, c.z, c.a);
    for (const { o } of traffic.c) box(o.position.x, o.position.z, -o.rotation.y);
    const t = trains.hit(pos.x, pos.z); if (t) { const v = (t.v < 0 ? -1.85 : 1.85) - t.v; pos.x -= Math.sin(t.a) * v; pos.z += Math.cos(t.a) * v; }
  }
  fall(dt) {
    const { p, ter } = this.game; p.vy -= 12.5 * dt; p.pos.y += p.vy * dt; const g = ter.walk(p.pos.x, p.pos.z), up = g - p.pos.y;
    if (up < 0 && !(p.ground && p.vy <= 0 && up > -.35)) { p.ground = false; return; }
    p.pos.y += up * (up > 0 ? Math.min(1, dt * 16) : 1); if (g - p.pos.y > .6) p.pos.y = g; p.vy = 0; p.ground = true;
  }
  camera(dt, run) {                                                            // slight bobbing, one footstep per half wave
    const { p, cam, sound } = this.game, v = Math.hypot(this.vel.x, this.vel.z), old = p.bob; if (p.ground) p.bob += v * dt * (run ? .37 : .62);
    if (Math.floor(old) !== Math.floor(p.bob) && v > .8) sound.step();
    const a = Math.min(1, v / 3) * (run ? .055 : .03), w = Math.sin(p.bob * Math.PI) * a * .5;
    cam.position.set(p.pos.x + Math.cos(p.yaw) * w, p.pos.y + p.eye - Math.abs(Math.cos(p.bob * Math.PI)) * a, p.pos.z - Math.sin(p.yaw) * w); cam.rotation.set(p.pitch, p.yaw, 0);
    const fov = 68 + (run && v > 4 ? 5 : 0); if (Math.abs(cam.fov - fov) > .1) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 6); cam.updateProjectionMatrix(); }
  }
}
