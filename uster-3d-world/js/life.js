// Birds: crows and swifts above the town, pigeons on squares that fly up when you come too close. One draw call.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { U } from './materials.js';

const Y = new THREE.Vector3(0, 1, 0), rnd = Math.random, SQUARES = [[36, 58], [-62, 84], [90, 300], [-170, 340], [-118, 575], [340, 160]], FIELD = 180;
function bird() {                                              // 1 m wing span, nose towards +z; aS: how far a point follows the beat of the wings, colour
  const G = [], add = (g, c) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const n = g.attributes.position.count, a = new Float32Array(n).fill(c); g.setAttribute('aS', new THREE.BufferAttribute(a, 1)); G.push(g); };
  add(new THREE.SphereGeometry(1, 7, 5).scale(.07, .07, .19), .8); add(new THREE.SphereGeometry(.052, 6, 4).translate(0, .035, .18), .6); add(new THREE.ConeGeometry(.018, .07, 4).rotateX(Math.PI / 2).translate(0, .03, .255), 1.6); add(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-.03, .01, -.14, .03, .01, -.14, .07, .01, -.34, -.03, .01, -.14, .07, .01, -.34, -.07, .01, -.34], 3)).setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)), .7);
  for (const s of [1, -1]) { const p = [0, .03, .08, 0, .03, -.09, .24 * s, .03, .10, .24 * s, .03, .10, 0, .03, -.09, .22 * s, .03, -.08, .24 * s, .03, .10, .22 * s, .03, -.08, .52 * s, .03, -.05]; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(Array(9).fill([0, 1, 0]).flat(), 3)); add(g, 1); }
  return mergeGeometries(G);
}
export class Birds {
  constructor(ter, n) {
    this.ter = ter; this.b = []; const g = bird(), m = new THREE.MeshStandardMaterial({ roughness: .8, side: THREE.DoubleSide }); this.fly = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aF', this.fly);      // aF: beat of the wings, folded (0) or spread (1)
    m.onBeforeCompile = s => { s.vertexShader = 'attribute float aS;attribute vec2 aF;varying float vS;\n' + s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed=position;vS=aS;float w=abs(position.x);if(w>.075){float a=sin(aF.x)*.85*aF.y+(aF.y<.5?0.:.12);float k=min(w,.24),o=max(0.,w-.24);transformed.y+=k*sin(a)+o*sin(a*1.6);transformed.x*=mix(.28,cos(a*.8),aF.y);transformed.z-=(1.-aF.y)*w*.55;}`); s.fragmentShader = 'varying float vS;\n' + s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=vS;if(vS>1.5)diffuseColor.rgb=vec3(.35,.25,.10);'); };
    const M = this.mesh = new THREE.InstancedMesh(g, m, n); M.frustumCulled = false; M.castShadow = false; M.count = n; const c = new THREE.Color(); for (let i = 0; i < n; i++) { const pigeon = i < n * .45, swift = !pigeon && i % 3 === 0; M.setColorAt(i, c.set(pigeon ? [0x4c525d, 0x62666c, 0x3b404a, 0x7a7168][i % 4] : 0x2b2e33)); this.b.push({ pigeon, swift, s: pigeon ? .62 : swift ? .6 : 1.1, x: 0, y: 0, z: 0, a: rnd() * 6, f: rnd() * 6, sp: 1, home: null, up: 0, t: rnd() * 9, r: 14 + rnd() * 40, h: 16 + rnd() * 26, w: (rnd() < .5 ? -1 : 1) * (.5 + rnd() * .5), peck: 0 }); }
  }
  update(dt, game) {
    const { p, sound } = game, { b, mesh, fly, ter } = this, day = 1 - U.night.value, M = new THREE.Matrix4(), q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Euler(0, 0, 0, 'YXZ'); let n = 0; mesh.visible = day > .25 && !ter.levels.hall(p.pos.x, p.pos.y, p.pos.z); if (!mesh.visible) return;
    const far = s => Math.hypot(s[0] - p.pos.x, s[1] - p.pos.z), c = game.cam.position, near = SQUARES.reduce((a, s) => far(s) < far(a) ? s : a), to = far(near) < 220 ? near : null;
    // a pigeon moves to the next square only when it is well away from you itself, it may have flown far from the last one; it grows in from nothing instead of being there all at once
    for (const o of b) if (o.pigeon && o.home !== to && !(o.home && Math.min(far(o.home), far([o.x, o.z])) < 140)) { o.home = to; o.up = o.in = 0; if (to) { const a = rnd() * 6.28, r = 2 + rnd() * 8; o.x = to[0] + Math.cos(a) * r; o.z = to[1] + Math.sin(a) * r; o.y = ter.walk(o.x, o.z); } }
    b.forEach((o, i) => {
      o.t += dt; let pitch = 0, spread = 1; if (o.pigeon) {
        if (!o.home) return; const dx = o.x - p.pos.x, dz = o.z - p.pos.z, d = Math.hypot(dx, dz), v = p.car || p.heli ? 14 : 3.4;
        if (o.up <= 0) { spread = 0; if (d < v && Math.abs(o.y - p.pos.y) < 6) { o.up = 7 + rnd() * 5; o.a = Math.atan2(dx, dz) + (rnd() - .5) * 1.2; if (i % 3 === 0) sound.flutter?.(1 / (1 + d * .15)); } else { o.peck = Math.max(0, Math.sin(o.t * 5 + i)) * (Math.sin(o.t * .6 + i * 2) > .2 ? 1 : 0); pitch = o.peck * .75; if (Math.sin(o.t * .5 + i) > .7) { o.x += Math.sin(o.a) * dt * .35; o.z += Math.cos(o.a) * dt * .35; o.y = ter.walk(o.x, o.z); } else o.a += Math.sin(o.t * .9 + i * 5) * dt * .7; } }
        else { o.up -= dt; const g = ter.walk(o.x, o.z), back = o.up < 4, hx = o.home[0] + Math.sin(i * 2.4) * 7 - o.x, hz = o.home[1] + Math.cos(i * 2.4) * 7 - o.z, hd = Math.hypot(hx, hz); if (back) { let k = Math.atan2(hx, hz) - o.a; k -= Math.round(k / 6.2832) * 6.2832; o.a += k * Math.min(1, dt * 2.5); } else o.a += Math.sin(i) * dt * .8; const sp = back ? Math.min(7, 1 + hd) : 7.5, aim = back ? Math.min(9, hd * .5) : 7 + i % 5; o.x += Math.sin(o.a) * sp * dt; o.z += Math.cos(o.a) * sp * dt; o.y += THREE.MathUtils.clamp(g + aim - o.y, -3, 5) * dt * 1.6; o.f += dt * 24; if (back && hd < 1.2 && o.y - g < .5) { o.up = 0; o.y = g; } else if (o.up < .1) o.up = .1; }
        P.set(o.x, o.y + (spread ? 0 : .13), o.z);
      } else {                                                 // circles, now and then gliding. The sky repeats every 180 m, so there are always some near you; at the edge of that field each one shrinks to nothing before it changes sides
        o.a += dt * o.w * (o.swift ? .75 : .28) * 20 / o.r; const w = (v, c) => { const d = v - c; return d - Math.round(d / FIELD) * FIELD; }, wx = w(i * 67.3, p.pos.x), wz = w(i * 113.9, p.pos.z), edge = Math.min(1, (FIELD / 2 - Math.max(Math.abs(wx), Math.abs(wz))) / 14), cx = p.pos.x + wx, cz = p.pos.z + wz, x = cx + Math.cos(o.a) * o.r, z = cz + Math.sin(o.a) * o.r * .7, y = Math.max(ter.h(cx, cz), ter.lake) + o.h + Math.sin(o.t * .4 + i) * 4; const glide = Math.sin(o.t * .7 + i * 3) > .3; o.f += dt * (glide ? 0 : o.swift ? 22 : 11); if (glide) o.f *= Math.exp(-3 * dt); const A = o.a + (o.w < 0 ? 3.1416 : 0); o.x = x; o.y = y; o.z = z; P.set(x, y, z); E.set(0, -A, -Math.sign(o.w) * .35); q.setFromEuler(E); mesh.setMatrixAt(n, M.compose(P, q, S.setScalar(o.s * edge * edge * Math.max(1, P.distanceTo(c) / (o.swift ? 38 : 62)))));      // never so small that only a flickering dot is left
        fly.setXY(n++, o.f, 1); return;
      }
      o.in = Math.min(1, o.in + dt); mesh.setMatrixAt(n, M.compose(P, q.setFromEuler(E.set(pitch, o.a, 0)), S.setScalar(o.s * o.in * THREE.MathUtils.clamp((P.distanceTo(c) - .5) / .8, 0, 1))));      // never right in front of your eyes
      fly.setXY(n++, o.f, spread);
    }); mesh.count = n; mesh.instanceMatrix.needsUpdate = fly.needsUpdate = true;
  }
}
