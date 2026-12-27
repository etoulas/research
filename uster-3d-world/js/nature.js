// Trees (full model near, impostor far) and grass around the player. Everything is drawn here, no external assets.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTex, tint } from './town.js';
import { U } from './materials.js';

const rng = s => () => (s = s * 16807 % 2147483647) / 2147483647;
function leafTex(kind) {
  return canvasTex(256, 256, (c, W) => {
    const r = rng(77 + kind); c.clearRect(0, 0, W, W);
    for (let i = 0; i < (kind === 1 ? 420 : 230); i++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * 104, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, l = 28 + r() * 30 - d * .06;
      c.save(); c.translate(x, y); c.rotate(r() * 6.283);
      c.fillStyle = kind === 1 ? `hsl(${128 + r() * 24},${30 + r() * 14}%,${l * .55}%)` : `hsl(${74 + r() * 26},${30 + r() * 16}%,${l * .8}%)`;
      c.beginPath(); kind === 1 ? c.rect(-1.6, -15, 3.2, 30) : c.ellipse(0, 0, 5.2, 11 + r() * 4, 0, 0, 7); c.fill(); c.restore();
    }
  });
}
function treeGeo(kind) {                               // 0 broadleaf 10 m, 1 conifer 14 m, 2 garden shrub-tree 5 m
  const r = rng(5 + kind * 31), L = [], cards = kind === 0 ? 150 : kind === 1 ? 130 : 70;
  for (let i = 0; i < cards; i++) {
    let x, y, z, s, n; const a = r() * 6.283;
    if (kind === 1) { const t = r(), R = (1 - t) * 2.5 + .15, q = Math.sqrt(r()) * R; x = Math.cos(a) * q; z = Math.sin(a) * q; y = 1.6 + t * 12; s = 1.1 + (1 - t) * 1.7; n = new THREE.Vector3(x, .5, z); }
    else { const u = Math.acos(2 * r() - 1), q = Math.pow(r(), .28), k = kind ? 1.75 : 3.5, b = 1 + .22 * Math.sin(a * 3 + 1) * Math.sin(u * 2); x = Math.sin(u) * Math.cos(a) * k * q * b; z = Math.sin(u) * Math.sin(a) * k * q * b; y = (kind ? 2.7 : 6.6) + Math.cos(u) * k * (kind ? 1 : .98) * q; s = (kind ? 1.5 : 2.5) * (.75 + r() * .5); n = new THREE.Vector3(x, y - (kind ? 2.1 : 5.4), z); }
    n.normalize(); const g = new THREE.PlaneGeometry(s, s); g.rotateZ(r() * 6.28).rotateX(kind === 1 ? -1.1 + r() * .7 : (r() - .5) * 2.6).rotateY(r() * 6.28).translate(x, y, z);
    const N = g.attributes.normal, P = g.attributes.position, cc = new Float32Array(12), H = kind === 1 ? 14 : kind ? 4.5 : 10, dd = THREE.MathUtils.clamp(.42 + .62 * (n.y * .5 + .5) * Math.hypot(x, z, y - H * .62) / (kind === 1 ? 5 : kind ? 1.7 : 3.4), .3, 1.12);
    for (let k = 0; k < 4; k++) { const v = new THREE.Vector3(P.getX(k) - x, P.getY(k) - y, P.getZ(k) - z).multiplyScalar(.35).add(n).normalize(); N.setXYZ(k, v.x, v.y, v.z); cc.set([dd, dd, dd], k * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(cc, 3)); L.push(g);
  }
  const T = [], hT = kind === 1 ? 12 : kind ? 2.6 : 6; T.push(new THREE.CylinderGeometry(kind ? .06 : .1, kind === 2 ? .08 : .19, hT, 8, 3).translate(0, hT / 2 - .2, 0));
  if (kind !== 1) for (let i = 0; i < 5; i++) { const a = i * 1.26 + r(), l = kind ? 1.4 : 3.4; T.push(new THREE.CylinderGeometry(.025, kind ? .05 : .09, l, 5).translate(0, l / 2, 0).rotateZ(.55 + r() * .35).rotateY(a).translate(0, hT * .5 + i * .16, 0)); }
  return { leaf: mergeGeometries(L), trunk: mergeGeometries(T) };
}
const sway = (m, amp) => { m.onBeforeCompile = s => { s.uniforms.uTime = U.time; s.vertexShader = 'uniform float uTime;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  float ph=instanceMatrix[3].x*.7+instanceMatrix[3].z*.3;transformed.x+=sin(uTime*1.1+ph+position.y*.4)*${amp}*position.y;transformed.z+=cos(uTime*.8+ph+position.x)*${amp}*.6*position.y;`);
  s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);'); }; return m; };

export class Trees {
  constructor(list, ter, renderer, q) {
    this.near = q ? 95 : 60; this.grp = new THREE.Group(); this.kinds = [0, 1, 2].map(k => {
      const g = treeGeo(k), map = leafTex(k), all = list.filter(t => t[3] === k), N = Math.min(q ? 900 : 350, all.length || 1);
      const lm = sway(new THREE.MeshStandardMaterial({ map, alphaTest: .42, side: THREE.DoubleSide, vertexColors: true, roughness: .85, envMapIntensity: .8 }), .004), tm = new THREE.MeshStandardMaterial({ color: k === 1 ? 0x4a382c : 0x5d5043, roughness: 1 });
      const A = new THREE.InstancedMesh(g.leaf, lm, N), B = new THREE.InstancedMesh(g.trunk, tm, N); for (const m of [A, B]) { m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.grp.add(m); }
      const H = k === 1 ? 15 : k ? 5 : 11, W = k === 1 ? 6.4 : k ? 4.6 : 9.4, imp = impostor(renderer, g, map, tm.color, W, H);
      const cg = mergeGeometries([0, 1.571].map(a => { const p = new THREE.PlaneGeometry(W, H).translate(0, H / 2, 0).rotateY(a), n = p.attributes.normal; for (let i = 0; i < 4; i++) { const v = new THREE.Vector3(p.attributes.position.getX(i), 2.5, p.attributes.position.getZ(i)).normalize(); n.setXYZ(i, v.x, v.y, v.z); } return p; }));
      const im = new THREE.MeshStandardMaterial({ map: imp, alphaTest: .35, side: THREE.DoubleSide, roughness: 1 }); im.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);'); };
      const tiles = new Map(); for (const t of all) { const x = t[0] / 100, z = t[1] / 100, s = t[2] / 100, o = { x, z, s, y: ter.h(x, z) - .1, r: x * 7.3 + z * 3.1, c: new THREE.Color().setHSL(.22 + ((x * 13.7 + z * 7.7) % 1) * .06, .12, .78 + ((x * 3.3) % 1) * .16) }; const key = Math.floor(x / 200) + '|' + Math.floor(z / 200); (tiles.get(key) || tiles.set(key, []).get(key)).push(o); }
      const T = [...tiles.values()].map(a => { const m = new THREE.InstancedMesh(cg, im, a.length); m.receiveShadow = false; a.forEach((o, i) => m.setColorAt(i, o.c)); this.grp.add(m); a.cx = a.reduce((s, o) => s + o.x, 0) / a.length; a.cz = a.reduce((s, o) => s + o.z, 0) / a.length; return { a, m, dirty: true }; });
      return { A, B, T, N };
    }); this.last = new THREE.Vector3(1e9, 0, 0);
  }
  update(p, force) {
    if (!force && Math.hypot(p.x - this.last.x, p.z - this.last.z) < 8) return; this.last.copy(p);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), V = new THREE.Vector3(), S = new THREE.Vector3(), R = this.near;
    const mat = o => M.compose(V.set(o.x, o.y, o.z), Q.setFromAxisAngle(Y, o.r), S.setScalar(o.s));
    for (const k of this.kinds) {
      const near = []; for (const t of k.T) if (Math.hypot(t.a.cx - p.x, t.a.cz - p.z) < R + 150) for (const o of t.a) { const d = Math.hypot(o.x - p.x, o.z - p.z); if (d < R) near.push([d, o]); }
      near.sort((a, b) => a[0] - b[0]); near.length = Math.min(near.length, k.N); const set = new Set(near.map(n => n[1])); k.A.count = k.B.count = near.length;
      near.forEach(([, o], i) => { mat(o); k.A.setMatrixAt(i, M); k.B.setMatrixAt(i, M); k.A.setColorAt(i, o.c); }); k.A.instanceMatrix.needsUpdate = k.B.instanceMatrix.needsUpdate = true; if (k.A.instanceColor) k.A.instanceColor.needsUpdate = true;
      for (const t of k.T) { const close = Math.hypot(t.a.cx - p.x, t.a.cz - p.z) < R + 160; if (!close && !t.dirty) continue; t.dirty = close; t.a.forEach((o, i) => { if (set.has(o)) M.makeScale(0, 0, 0); else mat(o); t.m.setMatrixAt(i, M); }); t.m.instanceMatrix.needsUpdate = true; t.m.boundingSphere || t.m.computeBoundingSphere(); }
    }
  }
}
function impostor(r, g, map, trunk, W, H) {
  const s = new THREE.Scene(), cam = new THREE.OrthographicCamera(-W / 2, W / 2, H, 0, -30, 30), rt = new THREE.WebGLRenderTarget(256, 256, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, colorSpace: THREE.SRGBColorSpace });
  s.add(new THREE.Mesh(g.leaf, new THREE.MeshBasicMaterial({ map, alphaTest: .3, side: THREE.DoubleSide, vertexColors: true })), new THREE.Mesh(g.trunk, new THREE.MeshBasicMaterial({ color: trunk })));
  const tm = r.toneMapping; r.toneMapping = THREE.NoToneMapping; r.setRenderTarget(rt); r.setClearColor(0x3a4a20, 0); r.clear(); r.render(s, cam); r.setRenderTarget(null); r.toneMapping = tm; return rt.texture;
}

export function grass(ter, tex, count) {               // tufts wrap around the camera; the vertex shader reads the ground masks
  const n = ter.n, ht = new THREE.DataTexture(ter.d, n, n, THREE.RedFormat, THREE.FloatType); ht.minFilter = ht.magFilter = THREE.NearestFilter; ht.needsUpdate = true;
  const blade = []; for (let i = 0; i < 9; i++) { const a = i * 2.4, h = .09 + (i % 3) * .045, g = new THREE.BufferGeometry(), dx = Math.cos(a), dz = Math.sin(a), ox = dx * .09 * (i % 4), oz = dz * .09 * (i % 4); g.setAttribute('position', new THREE.Float32BufferAttribute([ox - dz * .012, 0, oz + dx * .012, ox + dz * .012, 0, oz - dx * .012, ox + dx * .07, h, oz + dz * .07], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); blade.push(g); }
  const g = new THREE.InstancedBufferGeometry().copy(mergeGeometries(blade)), o = new Float32Array(count * 3), r = rng(99); for (let i = 0; i < count; i++) o.set([r(), r(), r()], i * 3); g.setAttribute('aO', new THREE.InstancedBufferAttribute(o, 3)); g.instanceCount = count;
  const u = { uP: { value: new THREE.Vector3() }, tH: { value: ht }, g1: { value: tex.g1 }, g2: { value: tex.g2 }, tBase: { value: tex.base } }, m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .9 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u, { uTime: U.time }); s.vertexShader = `attribute vec3 aO;uniform vec3 uP;uniform float uTime;uniform sampler2D tH,g1,g2,tBase;varying vec3 vC;\n` + s.vertexShader.replace('#include <begin_vertex>', `
    const float R=20.;vec2 w=mod(aO.xy*2.*R-uP.xz,2.*R)-R+uP.xz;vec2 uv=(w+1024.)/2048.;
    vec3 A=(texture2D(g1,uv).rgb*255.-128.)/32.,B=(texture2D(g2,uv).rgb*255.-128.)/32.;float k=step(A.r,-.15)*step(A.g,-.1)*step(A.b,-.2)*step(B.r,-.4)*step(B.g,-.1)*step(B.b,-.1);
    vec2 f=(w+1024.)/${ter.c.toFixed(4)};vec2 ij=floor(f),q=f-ij;float a_=texelFetch(tH,ivec2(ij),0).r,b_=texelFetch(tH,ivec2(ij)+ivec2(1,0),0).r,c_=texelFetch(tH,ivec2(ij)+ivec2(0,1),0).r,d_=texelFetch(tH,ivec2(ij)+ivec2(1,1),0).r;
    float y=q.x+q.y<=1.?a_+(b_-a_)*q.x+(c_-a_)*q.y:d_+(c_-d_)*(1.-q.x)+(b_-d_)*(1.-q.y);
    float s_=k*(.55+.8*aO.z)*(1.-smoothstep(11.,R,distance(w,uP.xz)));float an=aO.z*40.;mat2 ro=mat2(cos(an),-sin(an),sin(an),cos(an));
    vec3 transformed=vec3(position.x,position.y,position.z)*s_;transformed.xz=ro*transformed.xz;transformed.x+=sin(uTime*2.+w.x*.8+w.y*.5)*.12*transformed.y;transformed+=vec3(w.x,y,w.y);
    vC=mix(pow(textureLod(tBase,uv,5.).rgb,vec3(2.2)),vec3(.055,.092,.022),.6)*vec3(.92,1.12,.8)*(.6+position.y*7.)*(.75+.5*aO.z);`);
    s.fragmentShader = 'varying vec3 vC;\n' + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb=vC;').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);');
  };
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.userData.u = u; return mesh;
}
