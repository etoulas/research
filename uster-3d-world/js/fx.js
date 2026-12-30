// Short-lived things: smoke, dust, spray, sparks and splashes as soft discs, and tyre marks on the road. Two draw calls in all.
import * as THREE from 'three';
import { U } from './materials.js';
import { AIR } from './air.js';

// drawn over the picture without touching its alpha, which says how much of a mirror the ground is (post.js)
export const OVER = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };
export const GLOW = { ...OVER, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor };
const RISE = { smoke: [1.4, 0, .9], dust: [.5, -.4, 1.6], spray: [.2, -5, 1.2], spark: [0, -9.8, .1], burst: [0, -4.2, 1.4], leaf: [0, -.7, 1.2] };      // lift, weight, air drag

export class Fx {
  constructor(n) {
    this.n = n; this.i = 0; this.live = 0; this.grp = new THREE.Group(); this.s = Array.from({ length: n }, () => ({ t: 0, life: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: .1, grow: 0, a: 0, c: [1, 1, 1], glow: 0, k: RISE.smoke, spin: 0 }));
    const g = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(2, 2)); this.P = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage); this.C = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage); this.K = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aP', this.P); g.setAttribute('aC', this.C); g.setAttribute('aK', this.K); g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({ ...OVER, blendSrc: THREE.OneFactor, uniforms: { tNoise: U.noise, uAmb: AIR.uAmb, uSunCol: AIR.uSunCol, uGrey: AIR.uGrey, uOver: AIR.uOver },
      vertexShader: 'attribute vec4 aP,aC;attribute vec2 aK;varying vec4 c;varying vec2 u,k;void main(){u=position.xy;c=aC;k=aK;float s=sin(aK.y),o=cos(aK.y);vec4 p=viewMatrix*vec4(aP.xyz,1.);p.xy+=vec2(o*u.x-s*u.y,s*u.x+o*u.y)*aP.w;gl_Position=projectionMatrix*p;}',
      fragmentShader: 'uniform sampler2D tNoise;uniform vec3 uAmb,uSunCol,uGrey;uniform float uOver;varying vec4 c;varying vec2 u,k;void main(){float d=length(u),n=texture2D(tNoise,u*.13+k.y*.37).g*.6+texture2D(tNoise,u*.31+k.y).b*.4;float a=smoothstep(1.,.25,d+(n-.5)*(1.-k.x)*1.1)*c.a;if(a<.004)discard;vec3 l=mix(uAmb+uSunCol*.16*(.6+.4*u.y),uGrey,uOver*.8);gl_FragColor=vec4(c.rgb*mix(l,vec3(1.),k.x)*a,a*(1.-k.x));}' });
    this.dots = new THREE.Mesh(g, m); this.dots.frustumCulled = false; this.dots.visible = false; this.dots.renderOrder = 5; this.grp.add(this.dots);
    // tyre marks: strips of the last seconds in one ring
    const N = this.N = n > 100 ? 900 : 300, t = new THREE.BufferGeometry(); this.mp = new THREE.BufferAttribute(new Float32Array(N * 12), 3).setUsage(THREE.DynamicDrawUsage); this.ma = new THREE.BufferAttribute(new Float32Array(N * 4), 1).setUsage(THREE.DynamicDrawUsage); t.setAttribute('position', this.mp); t.setAttribute('a', this.ma); const ix = []; for (let i = 0; i < N; i++) ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2); t.setIndex(ix);
    this.marks = new THREE.Mesh(t, new THREE.ShaderMaterial({ ...OVER, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, vertexShader: 'attribute float a;varying float v;void main(){v=a;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}', fragmentShader: 'varying float v;void main(){gl_FragColor=vec4(vec3(.012),v);}' })); this.marks.frustumCulled = false; this.marks.visible = false; this.m = 0; this.last = new Map(); this.grp.add(this.marks);
  }
  // kind: see RISE; r: radius, grow: metres per second, a: how dense, glow 1: shines on its own
  puff(kind, x, y, z, vx, vy, vz, { r = .2, grow = .8, life = 1, a = .4, c = [.8, .8, .8], glow = 0 } = {}) { const s = this.s[this.i++ % this.n]; Object.assign(s, { t: life, life, x, y, z, vx, vy, vz, r, grow, a, c, glow, k: RISE[kind], spin: Math.random() * 6 }); this.live = Math.max(this.live, 1); this.dots.visible = true; }
  // key: which wheel; a mark goes on where it ended if that was a moment ago
  mark(key, x, y, z, dx, dz, w, a) {
    const o = this.last.get(key), l = Math.hypot(dx, dz) || 1, nx = -dz / l * w, nz = dx / l * w, now = { x, y, z, nx, nz, a, t: .12 }; if (o && Math.hypot(x - o.x, z - o.z) < .12) return void (o.t = .12); this.last.set(key, now); if (!o || Math.hypot(x - o.x, z - o.z) > 2.5) return;
    const i = this.m++ % this.N; this.mp.array.set([o.x - o.nx, o.y, o.z - o.nz, o.x + o.nx, o.y, o.z + o.nz, x - nx, y, z - nz, x + nx, y, z + nz], i * 12); this.ma.array.set([o.a, o.a, a, a], i * 4); this.mp.addUpdateRange(i * 12, 12); this.ma.addUpdateRange(i * 4, 4); this.mp.needsUpdate = this.ma.needsUpdate = true; this.marks.visible = true;
  }
  update(dt) {
    for (const [k, o] of this.last) if ((o.t -= dt) < 0) this.last.delete(k); if (!this.live) return; let n = 0; const { P, C, K } = this;
    for (const s of this.s) { if (s.t <= 0) continue; s.t -= dt; if (s.t <= 0) continue; const [lift, weight, drag] = s.k, d = Math.exp(-drag * dt); s.vx *= d; s.vz *= d; s.vy = s.vy * d + (weight + lift * .5) * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.r += s.grow * dt; const u = s.t / s.life; P.array.set([s.x, s.y, s.z, s.r], n * 4); C.array.set([...s.c, s.a * Math.min(1, u * 1.6) * Math.min(1, (1 - u) * 8 + .3)], n * 4); K.array.set([s.glow, s.spin + (1 - u) * .8], n * 2); n++; }
    this.live = n; this.dots.geometry.instanceCount = n; this.dots.visible = n > 0; P.needsUpdate = C.needsUpdate = K.needsUpdate = true;
  }
}
