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
    const { r, scene, cam } = this.game, on = this.grp.visible; this.grp.visible = !on; this.game.post?.bind(); const done = r.extensions.has('KHR_parallel_shader_compile') ? r.compileAsync(scene, cam) : r.compile(scene, cam); this.grp.visible = on; r.setRenderTarget(null); await done;
  }
  // Some phones finish a shader only when something is drawn with it for the first time. So everything is drawn once beforehand, one triangle per material:
  // while loading for this half of the day, later a few per picture for the other half.
  first() {                                                  // one object per material and kind of shape
    const seen = new Map(); this.game.scene.traverse(o => {
      if (!o.material || !o.geometry) return; const { attributes: A } = o.geometry, k = [o.material.uuid, o.type, !!o.isInstancedMesh, !!o.instanceColor, o.castShadow, o.customDepthMaterial?.uuid, ...Object.keys(A).sort().map(n => n + A[n].itemSize + (A[n].normalized ? 'n' : ''))].join();
      if (!seen.has(k) || (o.visible && !seen.get(k).visible)) seen.set(k, o);
    }); return [...seen.values()];
  }
  draw(list, on) {                                           // on: with the lights of the night; shadows only together with the lights of now
    const { r, scene, cam, sky } = this.game, now = this.grp.visible, old = [], set = (o, k, v) => { old.push([o, k, o[k]]); o[k] = v; }, bit = 1 << 30;
    scene.traverse(o => { if (o.visible === false && o !== this.grp) set(o, 'visible', true); if (o.isLight) set(o.layers, 'mask', o.layers.mask | bit); });
    for (const o of list) { set(o.layers, 'mask', bit); set(o, 'frustumCulled', false); if (o.isInstancedMesh) set(o, 'count', 1); if (o.geometry.drawRange.count !== 3) set(o.geometry, 'drawRange', { start: 0, count: 3 }); }
    set(cam.layers, 'mask', bit); this.game.post?.bind(); this.grp.visible = on; for (const m of sky.maps) m.l.shadow.needsUpdate = on === now; r.render(scene, cam);
    for (const [o, k, v] of old.reverse()) o[k] = v; this.grp.visible = now; if (on === now) { for (const m of sky.maps) m.l.shadow.needsUpdate = true; sky.steps = -1; }
  }
  warm() {
    const now = this.grp.visible, all = this.first(), cast = new Map(); this.draw(all, now);
    // All plain shadows share one material. three.js looks for its shader whenever single and repeated objects take turns, and what it finds depends on the side and on
    // the number of lights in the picture before. So each kind is drawn right after another kind, after a picture by day and one by night.
    for (const o of all) { const m = [].concat(o.material)[0]; if (o.castShadow && !o.customDepthMaterial && !m.alphaTest && !m.map && !m.alphaMap) cast.set([!!o.isInstancedMesh, !!o.instanceColor, m.side].join(), o); }
    for (const [k, o] of cast) { const other = [...cast].find(([q]) => q.split(',')[0] !== k.split(',')[0])?.[1]; if (other) for (const lit of [now, !now]) { this.draw([other], now); if (lit !== now) this.draw([], lit); this.draw([o], now); } }
  }
  later() { this.todo = this.first(); this.half = !this.grp.visible; }
  update(dt) {
    if (this.todo?.length) { if (this.half === this.grp.visible) this.todo = null; else this.draw(this.todo.splice(0, 4), this.half); }
    const { p, props, ter } = this.game, n = U.night.value; this.grp.visible = n > .04; if (!this.grp.visible) return;
    if ((this.t -= dt) < 0) { this.t = .5; const near = (ter.levels.hall(p.pos.x, p.pos.y, p.pos.z) ? ter.pass.lamps : props.lamps).map(l => [l.distanceToSquared(p.pos), l]).sort((a, b) => a[0] - b[0]); this.lamps.forEach((l, i) => near[i] && l.position.copy(near[i][1]) && (l.k = near[i][1].k || 1)); }
    for (const l of this.lamps) l.intensity = n * 26 * (l.k || 1); const { car, heli } = p, { beam } = this; beam.intensity = car ? n * 120 : 0; car?.o.updateMatrixWorld();
    if (heli) {                                              // shines where you look, but never above the horizon; about as bright on the ground from any height
      const y = Math.sin(Math.min(p.pitch, -.3)), c = Math.sqrt(1 - y * y), d = Math.min(260, Math.max(12, (heli.y - this.game.ter.top(heli.x, heli.z)) / -y)); beam.position.set(1.6, .7, 0).applyQuaternion(heli.o.quaternion).add(heli.o.position); beam.target.position.copy(beam.position).add(V.set(-Math.sin(p.yaw) * c, y, -Math.cos(p.yaw) * c)); beam.intensity = n * heli.spin * 7 * d ** 1.2;
    } beam.distance = heli ? 420 : 60; beam.angle = heli ? .3 : .55;
    if (car) { this.beam.position.set(1.9, .75, 0).applyMatrix4(car.o.matrixWorld); this.beam.target.position.set(14, -.4, 0).applyMatrix4(car.o.matrixWorld); }
  }
}
