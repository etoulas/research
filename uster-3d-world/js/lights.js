// Street lamps near the player, the headlight of the player's car and the search light of the helicopter. These lights exist only at night, so by day no pixel pays for them.
import * as THREE from 'three';
import { U } from './materials.js';
const V = new THREE.Vector3();

export class Lights {
  constructor(game, n) {
    this.game = game; this.t = 0; this.grp = new THREE.Group(); this.grp.visible = false; this.lamps = Array.from({ length: n }, () => new THREE.PointLight(0xffc98a, 0, 24, 1.6));
    this.beam = new THREE.SpotLight(0xfff0d0, 0, 60, .55, .6, 1.2); this.grp.add(...this.lamps, this.beam, this.beam.target);
  }
  async prepare() {                                          // builds the shaders for the other half of the day in the background, so that dusk does not stutter
    const { r, scene, cam } = this.game, on = this.grp.visible; this.grp.visible = !on; const done = r.extensions.has('KHR_parallel_shader_compile') ? r.compileAsync(scene, cam) : r.compile(scene, cam); this.grp.visible = on; await done;
  }
  update(dt) {
    const { p, props } = this.game, n = U.night.value; this.grp.visible = n > .04; if (!this.grp.visible) return;
    if ((this.t -= dt) < 0) { this.t = .5; const near = props.lamps.map(l => [l.distanceToSquared(p.pos), l]).sort((a, b) => a[0] - b[0]); this.lamps.forEach((l, i) => near[i] && l.position.copy(near[i][1])); }
    for (const l of this.lamps) l.intensity = n * 26; const { car, heli } = p, { beam } = this; beam.intensity = car ? n * 120 : 0; car?.o.updateMatrixWorld();
    if (heli) {                                              // shines where you look, but never above the horizon; about as bright on the ground from any height
      const y = Math.sin(Math.min(p.pitch, -.3)), c = Math.sqrt(1 - y * y), d = Math.min(260, Math.max(12, (heli.y - this.game.ter.h(heli.x, heli.z)) / -y)); beam.position.set(1.6, .7, 0).applyQuaternion(heli.o.quaternion).add(heli.o.position); beam.target.position.copy(beam.position).add(V.set(-Math.sin(p.yaw) * c, y, -Math.cos(p.yaw) * c)); beam.intensity = n * heli.spin * 7 * d ** 1.2;
    } beam.distance = heli ? 420 : 60; beam.angle = heli ? .3 : .55;
    if (car) { this.beam.position.set(1.9, .75, 0).applyMatrix4(car.o.matrixWorld); this.beam.target.position.set(14, -.4, 0).applyMatrix4(car.o.matrixWorld); }
  }
}
