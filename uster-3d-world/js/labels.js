// Shop signs and street name plates: one mesh, one single-channel text picture, colours per board.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pairs, tight } from './town.js';

const PAL = [['#f3f0e8', '#1d1d1b'], ['#1d2a33', '#f4f1ea'], ['#8c1f1f', '#fff5e6'], ['#234a34', '#f3efdf'], ['#e9d9b0', '#3b2410'], ['#28465f', '#fff'], ['#2b2b2b', '#f0c869'], ['#ffffff', '#23456b']], BLUE = ['#17479e', '#ffffff'], PLATE = 307;      // PLATE: pixels across a street name plate, which is only 1,3 m wide
const FAMILY = ['"Helvetica Neue",Arial,sans-serif', 'Georgia,serif', '"Trebuchet MS",sans-serif'], STYLE = ['600', 'italic 700', '500'];

class Atlas {                                                // texts of any length, packed in rows
  constructor(width, row) { this.w = width; this.x = this.y = 0; this.rows(row); this.list = []; this.m = document.createElement('canvas').getContext('2d'); }
  rows(h) { this.y = this.x ? this.y + this.row : this.y || 0; this.x = 0; this.row = h; }      // from here on rows of another height
  add(text, font, px, max) {                                 // font: size => css; returns the text's box in pixels
    do this.m.font = font(px); while (this.m.measureText(text).width > max && px-- > 8); const w = Math.ceil(this.m.measureText(text).width) + 6; if (this.x + w > this.w) { this.x = 0; this.y += this.row; }
    const b = { x: this.x, y: this.y, w, h: this.row, text, font: this.m.font }; this.x += w; this.list.push(b); return b;
  }
  texture(aniso, k) {
    const c = document.createElement('canvas'), x = c.getContext('2d'); this.h = Math.ceil((this.y + this.row) / 4) * 4; c.width = this.w * k; c.height = this.h * k; x.scale(k, k); x.fillStyle = '#000'; x.fillRect(0, 0, this.w, this.h); x.fillStyle = '#fff'; x.textBaseline = 'middle';
    for (const b of this.list) { x.font = b.font; x.fillText(b.text, b.x + 3, b.y + b.h * .55); }
    const t = new THREE.CanvasTexture(c); t.format = THREE.RedFormat; t.anisotropy = aniso; t.userData.size = [c.width, c.height]; t.onUpdate = () => { c.width = c.height = 1; t.onUpdate = null; }; return t;      // the canvas is not needed once the picture is on the graphics chip
  }
}

export function labels(w, ter, aniso, sharp = 1) {                      // returns the mesh and where the plates need a post
  const at = new Atlas(2048, 53), G = [], posts = [];
  // a board of W x H metres; text is centred, 1 texture pixel = W / 512 m, the front faces +z
  const board = (g, W, H, box, [bg, fg], glow, front, px = 512) => {
    const n = g.attributes.position.count, P = g.attributes.position, T = new Float32Array(n * 2), B = new Float32Array(n * 4), C = new Uint8Array(n * 4), F = new Uint8Array(n * 4), k = px / W, a = new THREE.Color(bg), b = new THREE.Color(fg), s = v => Math.round(Math.sqrt(v) * 255);
    for (let i = 0; i < n; i++) {
      const on = front(i); T.set([box.x + box.w / 2 + P.getX(i) * k, box.y + box.h / 2 - P.getY(i) * k], i * 2); B.set(on ? [box.x + 1, box.y + 1, box.x + box.w - 1, box.y + box.h - 1] : [0, 0, 0, 0], i * 4);
      C.set([s(a.r), s(a.g), s(a.b), glow * 255], i * 4); F.set([s(b.r), s(b.g), s(b.b), 255], i * 4);
    }
    g.deleteAttribute('uv'); g.setAttribute('aT', new THREE.BufferAttribute(T, 2)); g.setAttribute('aB', new THREE.BufferAttribute(B, 4)); g.setAttribute('aC', new THREE.BufferAttribute(C, 4, true)); g.setAttribute('aF', new THREE.BufferAttribute(F, 4, true)); G.push(g.index ? g.toNonIndexed() : g); return g;
  };
  w.signs.forEach((s, i) => {
    const W = Math.max(s[4] / 100, 2), H = W / 8, x = s[0] / 100, z = s[1] / 100, nx = s[2] / 1000, nz = s[3] / 1000, fam = FAMILY[s[8] ?? s[5].length % 3], style = s[8] === undefined ? STYLE[i % 3] : '700', box = at.add(s[5], px => `${style} ${px}px ${fam}`, 44, 482);
    const g = new THREE.BoxGeometry(W, H, .12); board(g, W, H, box, s[9]?.col || PAL[(s[5].length * 7 + i) % PAL.length], 1, k => k >= 16 && k < 20); G.at(-1).rotateY(Math.atan2(nx, nz)).translate(x + nx * .1, s[9]?.y ?? Math.max(ter.h(x + nx, z + nz), s[7] / 100) + 3.05, z + nz * .1);
  });
  // blue enamel street name plates where differently named streets meet
  at.rows(35); const nodes = new Map(); for (const [a, b, wd, ni, pts] of w.graph.e) { if (ni < 0) continue; const P = pairs(pts); for (const [id, p, q] of [[a, P[0], P[1]], [b, P.at(-1), P.at(-2)]]) { const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, e = { p, ni, wd, d: [(q[0] - p[0]) / L, (q[1] - p[1]) / L] }; if (nodes.has(id)) nodes.get(id).push(e); else nodes.set(id, [e]); } }
  const text = new Map(); for (const a of nodes.values()) {
    const u = [...new Set(a.map(e => e.ni))]; if (u.length < 2) continue;
    for (const ni of u.slice(0, 2)) {
      const e = a.find(q => q.ni === ni), o = Math.max(...a.map(q => q.wd)) / 2 + 1, x = e.p[0] + e.d[0] * (o + 3) - e.d[1] * (e.wd / 2 + .8), z = e.p[1] + e.d[1] * (o + 3) + e.d[0] * (e.wd / 2 + .8), turn = -Math.atan2(e.d[1], e.d[0]), y = ter.h(x, z);
      if (!text.has(ni)) text.set(ni, at.add(w.names[ni], px => `500 ${px}px ${FAMILY[0]}`, 25, 288)); const from = G.length; posts.push([x, y, z, 0, M => hang(from, x, y, z, M)]);
      for (const k of [0, Math.PI]) { board(new THREE.PlaneGeometry(1.3, .1625), 1.3, .1625, text.get(ni), BLUE, 0, () => true, PLATE); G.at(-1).translate(0, 0, .045).rotateY(k + turn).translate(x, y + 2.5, z); }
    }
  }
  const tex = at.texture(aniso, sharp), glow = { value: 0 }, m = new THREE.MeshStandardMaterial({ roughness: .5 }); m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { tText: { value: tex }, uGlow: glow, uSize: { value: new THREE.Vector2(at.w, at.h) } }); const v = 'varying vec2 vT;varying vec4 vB,vC;varying vec3 vF;\n';
    s.vertexShader = 'attribute vec2 aT;attribute vec4 aB,aC,aF;\n' + v + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvT=aT;vB=aB;vC=aC;vF=aF.rgb;');
    s.fragmentShader = 'uniform sampler2D tText;uniform vec2 uSize;uniform float uGlow;\n' + v + s.fragmentShader.replace('#include <color_fragment>', `vec2 in_=step(vB.xy,vT)*step(vT,vB.zw);float ink=textureGrad(tText,vec2(vT.x,uSize.y-vT.y)/uSize,dFdx(vT)/uSize,dFdy(vT)/uSize*vec2(1.,-1.)).r*in_.x*in_.y;
    vec3 face=mix(vC.rgb*vC.rgb,vF*vF,ink);diffuseColor.rgb=face;`).replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance=face*vC.a*uGlow;');
  };
  const starts = [0]; for (const g of G) starts.push(starts.at(-1) + g.attributes.position.count); const v3 = new THREE.Vector3(), first = new Map();
  function hang(i, x, y, z, M) {                             // the plate falls with its post
    const q = mesh.geometry.attributes.position, a = starts[i], b = starts[i + 2]; if (!first.has(i)) first.set(i, q.array.slice(a * 3, b * 3)); const o = first.get(i); for (let k = a; k < b; k++) { v3.set(o[(k - a) * 3] - x, o[(k - a) * 3 + 1] - y, o[(k - a) * 3 + 2] - z).applyMatrix4(M); q.setXYZ(k, v3.x, v3.y, v3.z); } q.addUpdateRange(a * 3, (b - a) * 3); q.needsUpdate = true;
  }
  const mesh = new THREE.Mesh(tight(mergeGeometries(G)), m); mesh.userData = { glow, tex }; return { mesh, posts };
}
