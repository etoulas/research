// What the game puts into the world: a pillar of light over the next place, gates of races, little bells to find, speed cameras; and the label with the distance on the screen.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLOW } from './fx.js';
import { U } from './materials.js';

const V = new THREE.Vector3(), $ = s => document.querySelector(s), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
export const COLORS = { story: 0xffb52e, side: 0x4fc3ff, way: 0xd8232a, air: 0xffb52e };
export class Marks {
  constructor(game, bells) {
    this.game = game; this.grp = new THREE.Group(); this.aim = $('#aim'); const glow = (geo, frag, more = {}) => { const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ ...GLOW, side: THREE.DoubleSide, uniforms: { uTime: U.time, c: { value: new THREE.Color() }, k: { value: 1 }, uNight: U.night, ...more }, vertexShader: 'varying vec2 v;varying vec3 p;varying float d;void main(){v=uv;p=position;vec4 q=modelViewMatrix*vec4(position,1.);d=-q.z;gl_Position=projectionMatrix*q;}', fragmentShader: 'uniform float uTime,k,uNight;uniform vec3 c;varying vec2 v;varying vec3 p;varying float d;void main(){float a=0.;' + frag + 'gl_FragColor=vec4(c*a*k*mix(1.5,.55,uNight),1.);}' })); m.frustumCulled = false; m.visible = false; m.renderOrder = 5; this.grp.add(m); return m; };
    this.pillar = glow(new THREE.CylinderGeometry(1, 1, 1, 40, 1, true).translate(0, .5, 0), 'float h=p.y*k*28.;a=exp(-h*.42)*.85+exp(-h*.09)*.16;a*=.8+.2*sin(h*3.-uTime*3.);a*=smoothstep(1.,5.,d);'); this.floor = glow(new THREE.RingGeometry(.0, 1.12, 48).rotateX(-Math.PI / 2), 'float r=length(p.xz);a=smoothstep(.80,.98,r)*smoothstep(1.12,1.0,r)*1.4+.10*r;a*=.8+.2*sin(uTime*4.);');
    this.gate = glow(new THREE.TorusGeometry(1, .035, 10, 64), 'a=1.6+.6*sin(atan(p.y,p.x)*6.-uTime*5.);'); this.gate2 = glow(new THREE.TorusGeometry(1, .02, 8, 48), 'a=.5;');
    // little brass bells
    const P = [[.0, .30], [.035, .30], [.06, .285], [.075, .25], [.085, .18], [.10, .11], [.125, .055], [.15, .02], [.155, 0], [.135, 0], [.10, .06]].map(([x, y]) => new THREE.Vector2(x, y)), g = mergeGeometries([new THREE.LatheGeometry(P, 20), new THREE.TorusGeometry(.035, .010, 6, 14).translate(0, .325, 0), new THREE.SphereGeometry(.032, 10, 8).translate(0, -.005, 0)]);
    this.bells = bells.map(([x, z], i) => ({ x, z, i, y: null, got: false })); this.brass = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xe0a83a, metalness: 1, roughness: .22, emissive: 0x3a2404 }), bells.length); this.brass.count = 0; this.brass.visible = false; this.brass.frustumCulled = false; this.brass.castShadow = false; this.grp.add(this.brass);
  }
  // at: { x, y, z, r, color, gate: angle or undefined }, next: the gate after that
  show(at, next) {
    const set = (m, q, on = true) => { m.visible = !!q && on; if (q) m.material.uniforms.c.value.set(q.color ?? COLORS.story); }; const gate = at?.gate !== undefined; set(this.pillar, at, !gate); set(this.floor, at, !gate); set(this.gate, at, gate); set(this.gate2, next); this.at = at; if (!at) { this.aim.style.display = 'none'; return; }
    if (gate) { this.gate.position.set(at.x, at.y, at.z); this.gate.rotation.y = at.gate; this.gate.scale.setScalar(at.r); } else { const d = this.game.cam.position.distanceTo(V.set(at.x, at.y, at.z)), h = THREE.MathUtils.clamp(d * .22, 5, 90); this.pillar.position.set(at.x, at.y, at.z); this.pillar.scale.set(at.r * (1 + d * .002), h, at.r * (1 + d * .002)); this.pillar.material.uniforms.k.value = 1; this.floor.position.set(at.x, at.y + .07, at.z); this.floor.scale.setScalar(at.r); }
    if (next) { this.gate2.position.set(next.x, next.y, next.z); this.gate2.rotation.y = next.gate; this.gate2.scale.setScalar(next.r); }
  }
  label() {                                                    // small sign on the screen, at the edge when the place is not in view
    const { at, aim, game: { cam, p } } = this; if (!at) { aim.style.display = 'none'; return; } const w = innerWidth, h = innerHeight, d = Math.hypot(at.x - p.pos.x, at.y - p.pos.y, at.z - p.pos.z); V.set(at.x, at.y + (at.gate !== undefined ? 0 : 2.3), at.z).project(cam); let x = V.x, y = V.y; const behind = V.z > 1; if (behind) { x = -x; y = -Math.abs(y) - .4; } const e = Math.max(Math.abs(x) / .90, Math.abs(y) / .80), off = behind || e > 1; if (off) { x /= e; y = Math.max(y / e, -.42); }
    aim.style.display = d < 3 && !off ? 'none' : ''; aim.style.transform = `translate(${Math.round((x * .5 + .5) * w)}px,${Math.round((.5 - y * .5) * h)}px) translate(-50%,-50%)`; const text = d > 995 ? (d / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(d) + ' m'; if (text !== this.text) { this.text = text; aim.lastElementChild.textContent = text; } const c = '#' + new THREE.Color(at.color ?? COLORS.story).getHexString(); if (c !== this.col) { this.col = c; aim.firstElementChild.style.background = c; } aim.classList.toggle('off', off);
  }
  ring(dt) {                                                   // the bells near the player; returns one that has just been touched
    const { p, phys, cam } = this.game; let n = 0, got = null; const t = U.time.value; for (const b of this.bells) { if (b.got) continue; const d = Math.hypot(b.x - p.pos.x, b.z - p.pos.z); if (d > 170) { b.y = null; continue; } if (b.y === null) { const r = phys.ray(b.x, 170, b.z, 0, -1, 0, 260, this.mask); if (!r) continue; b.y = 170 - r.t + .75; } if (d < 1.5 && Math.abs(p.pos.y + 1 - b.y) < 1.9 || p.car && d < 2.4 && Math.abs(p.pos.y + .6 - b.y) < 2) got = b; const s = 1.5 + Math.max(0, cam.position.distanceTo(V.set(b.x, b.y, b.z)) - 25) * .02; Q.setFromAxisAngle(Y, t * 1.6 + b.i); this.brass.setMatrixAt(n++, M.compose(V.set(b.x, b.y + Math.sin(t * 2 + b.i) * .08, b.z), Q, new THREE.Vector3(s, s, s))); } this.brass.count = n; this.brass.visible = n > 0; this.brass.instanceMatrix.needsUpdate = true; return got;
  }
}
