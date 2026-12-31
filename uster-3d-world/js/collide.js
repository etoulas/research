// Building outlines: what is indoors, and where a person can stand outside.
import { BUILT, SOLID } from './physics.js';

const SIZE = 32, key = (x, z) => x * 8192 + z;

export class Outlines {
  constructor(ter, phys) { this.ter = ter; this.phys = phys; this.cells = new Map(); this.rooms = []; this.body = new phys.R.Capsule(.55, .32); }
  add(d) {                                                                     // all buildings of one map piece
    for (const b of d.b) if (b.s !== 7 && b.p.length && !b.o) {
      const q = [1e9, 1e9, -1e9, -1e9]; b.p[0].forEach((v, i) => { const k = i % 2; q[k] = Math.min(q[k], v / 100); q[k + 2] = Math.max(q[k + 2], v / 100); });
      for (let x = Math.floor(q[0] / SIZE); x <= Math.floor(q[2] / SIZE); x++) for (let z = Math.floor(q[1] / SIZE); z <= Math.floor(q[3] / SIZE); z++) { const k = key(x, z), a = this.cells.get(k); if (a) a.push(b.p); else this.cells.set(k, [b.p]); }
    }
  }
  open(room, corners) { this.rooms.push(room); this.add({ b: [{ s: 0, p: [corners.flat().map(v => v * 100)] }] }); }      // a building you can enter: its walls are its outline
  room(x, z) { return this.rooms.find(r => r.has(x, z)); }                     // the room you can walk around in
  level(x, z, y) { return this.room(x, z)?.floor ?? this.ter.walk(x, z, y); }  // height of the feet of someone standing there; y: about how high, see Terrain.at
  inside(x, z) {                                                               // in a building? courtyards count as outside
    const X = x * 100, Z = z * 100;
    for (const rings of this.cells.get(key(Math.floor(x / SIZE), Math.floor(z / SIZE))) || []) {
      let c = false;
      for (const p of rings) for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2)
        if (p[i + 1] > Z !== p[j + 1] > Z && X < (p[j] - p[i]) * (Z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c;
      if (c) return true;
    }
    return false;
  }
  shut(x, y, z) {                                                              // in there: outline, a roof above, and walls all around that show their back
    if (!this.inside(x, z) || this.room(x, z)) return false; const up = this.phys.ray(x, y + 1, z, 0, 1, 0, 90, BUILT); if (!up?.back) return false; let n = 0;
    for (let a = .1; a < 6.3; a += .785) if (this.phys.ray(x, y + 1, z, Math.cos(a), 0, Math.sin(a), 60, BUILT)?.back) n++; return n > 5;
  }
  free(x, z, y) {                                                              // nearest place where a person can stand, and its height
    if (this.level(x, z, y) < this.ter.lake) { [x, z] = this.ter.water.land(x, z); y = undefined; } const { phys } = this, room = this.room(x, z);      // in the lake: at its shore phys.near(x, z, true); phys.sync();
    if (room) for (let R = 0; R < 8; R += .3) for (let a = 0; a < 6.28; a += .5) { const X = x + Math.cos(a) * R, Z = z + Math.sin(a) * R; if (this.room(X, Z) === room && phys.fits(this.body, { x: X, y: room.floor + 1.05, z: Z }, SOLID)) return [X, Z, room.floor]; }      // meant to be in there: stays in there
    for (let R = 0; R < 60; R += 1.5) for (let a = 0; a < 6.28; a += .5) {
      const X = x + Math.cos(a) * R, Z = z + Math.sin(a) * R;
      const Y = this.level(X, Z, y), low = Y < this.ter.walk(X, Z) - 1; if (Y < this.ter.lake + .1) continue; if (y !== undefined && this.level(x, z, y) < this.ter.walk(x, z) - 1 && !low) continue;      // from an underpass only to another place in it
      if (!low && [[0, 0], [.6, 0], [-.6, 0], [0, .6], [0, -.6]].some(([u, v]) => this.inside(X + u, Z + v))) continue;
      if (phys.fits(this.body, { x: X, y: Y + 1.05, z: Z }, SOLID)) return [X, Z, Y];
    }
    return [x, z, this.level(x, z, y)];
  }
}
