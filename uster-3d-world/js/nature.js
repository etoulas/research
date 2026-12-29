// Trees (full model near, impostor far) and grass around the player. Everything is drawn here, no external assets.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTex, tint } from './town.js';
import { U, G, LOOKUP } from './materials.js';
import { Pool, stand } from './pool.js';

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

const SIZE = [[9.4, 11], [6.4, 15], [4.6, 5]], flat = '#include <normal_fragment_begin>\nnormal=normalize(vNormal);';      // width and height of the pictures
export class Trees {                                      // near ones as models, all others as crossed pictures in a single draw call
  constructor(ter, renderer, R, total) {
    this.ter = ter; this.R = R; this.grp = new THREE.Group(); this.count = 0; const shapes = [0, 1, 2].map(k => ({ geo: treeGeo(k), map: leafTex(k), bark: k === 1 ? 0x4a382c : 0x5d5043 }));
    this.near = shapes.map(({ geo, map, bark }) => new Pool([{ to: R, parts: [
      { geo: geo.leaf, mat: sway(new THREE.MeshStandardMaterial({ map, alphaTest: .42, side: THREE.DoubleSide, vertexColors: true, roughness: .85, envMapIntensity: .8 }), .004), cast: true, tint: true }, { geo: geo.trunk, mat: new THREE.MeshStandardMaterial({ color: bark, roughness: 1 }), cast: true }] }], { keep: 1e9, wide: true }));
    const g = new THREE.InstancedBufferGeometry().copy(mergeGeometries([0, Math.PI / 2].map(a => new THREE.PlaneGeometry(1, 1).translate(0, .5, 0).rotateY(a)))); g.instanceCount = 0;
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(total * 4), 4); this.kind = new THREE.InstancedBufferAttribute(new Uint8Array(total * 4), 4, true); g.setAttribute('aT', this.at); g.setAttribute('aC', this.kind);
    this.u = { uAt: { value: new THREE.Vector3(1e9, 0, R) } }; const m = new THREE.MeshStandardMaterial({ map: pictures(renderer, shapes), alphaTest: .35, side: THREE.DoubleSide, roughness: 1 });
    m.onBeforeCompile = s => {                            // aT: place and scale, aC: tint and kind; trees nearer than uAt.z are left out, they are drawn as models
      Object.assign(s.uniforms, this.u); s.vertexShader = 'attribute vec4 aT,aC;uniform vec3 uAt;varying vec3 vT;varying float vH;\n' + s.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
    float k=floor(aC.a*255.+.5);vT=aC.rgb;vec2 sz=k<.5?vec2(${SIZE[0]}.):k<1.5?vec2(${SIZE[1]}.):vec2(${SIZE[2]}.);
    float r=mod(aT.x*7.3+aT.z*3.1,6.2832),cr=cos(r),sr=sin(r);vec3 q=position*sz.xyx,e=cameraPosition-aT.xyz;
    float up=smoothstep(.3,.75,e.y/length(e)),top=0.;vH=uv.y;      // up: 0 seen from the side, 1 from above
    if(up>0.){if(abs(position.x)<.01){float a=up*1.5708,f=(uv.y-.5)*mix(sz.y,sz.x,up);q=vec3(f*sin(a),mix(.5,.62,up)*sz.y+f*cos(a),q.z);if(up>.35){top=1.;vH=.85;}}      // one card lies down and shows the crown,
    else{vec2 g=normalize(vec2(-e.z,e.x)+1e-4),w=vec2(cr*g.x-sr*g.y,cr*g.y+sr*g.x);w=normalize(mix(vec2(1.,0.),w*sign(w.x+1e-5),up));q=vec3(w.x*q.x,q.y,w.y*q.x);}}      // the other one turns to the camera
    vMapUv=vec2((uv.x+k)*.25,(uv.y+top)*.5);q=vec3(cr*q.x+sr*q.z,q.y,cr*q.z-sr*q.x);`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal=normalize(vec3(q.x,2.5,q.z));').replace('#include <begin_vertex>', 'vec3 transformed=q*aT.w*step(uAt.z,distance(aT.xz,uAt.xy))+aT.xyz;');
      s.fragmentShader = 'varying vec3 vT;varying float vH;\n' + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb*=vT;').replace('#include <normal_fragment_begin>', flat)
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nfloat own=mix(.12,.55,vH);reflectedLight.directDiffuse*=own;reflectedLight.directSpecular*=own;reflectedLight.indirectDiffuse*=.75+.3*vH;reflectedLight.indirectSpecular*=.7;');      // the models shade themselves, below more than above
    };
    this.far = new THREE.Mesh(g, m); this.far.frustumCulled = false; this.grp.add(this.far, ...this.near.map(p => p.grp));
  }
  add(q) {                                               // q: x, z, scale in cm and % plus kind, from the map file
    const n = q.length / 4, f = v => v - Math.floor(v), c = new THREE.Color(), M = [[], [], []], C = [[], [], []];
    for (let i = 0, o = this.count * 4; i < q.length; i += 4, o += 4) {
      const x = q[i] / 100, z = q[i + 1] / 100, s = q[i + 2] / 100, k = q[i + 3], y = this.ter.h(x, z) - .1; c.setHSL(.22 + f(x * 13.7 + z * 7.7) * .06, .12, .78 + f(x * 3.3) * .16);
      this.at.array.set([x, y, z, s], o); this.kind.array.set([c.r * 255, c.g * 255, c.b * 255, k], o); stand({ set: v => M[k].push(...v) }, 0, x, y, z, x * 7.3 + z * 3.1, s, s, s); C[k].push(c.r, c.g, c.b);
    }
    for (const a of [this.at, this.kind]) { a.addUpdateRange(this.count * 4, q.length); a.needsUpdate = true; } this.count += n; this.far.geometry.instanceCount = this.count; this.near.forEach((p, k) => p.add(Float32Array.from(M[k]), Float32Array.from(C[k])));
  }
  update(view, refill) { if (!refill) return; for (const p of this.near) { p.levels[0].to = this.R; p.fill(view); } this.u.uAt.value.set(view.x, view.z, Math.sqrt(Math.max(0, this.R ** 2 - view.h ** 2))); }
}
function pictures(r, shapes) {                            // two pictures per kind: from the side below, from above on top of it
  const rt = new THREE.WebGLRenderTarget(1024, 512, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, colorSpace: THREE.SRGBColorSpace }), tm = r.toneMapping; r.toneMapping = THREE.NoToneMapping; r.setClearColor(0x3a4a20, 0); rt.scissorTest = true;
  shapes.forEach(({ geo, map, bark }, k) => {
    const [W, H] = SIZE[k], s = new THREE.Scene(), cam = new THREE.OrthographicCamera(-W / 2, W / 2, H, 0, -30, 30); rt.viewport.set(k * 256, 0, 256, 256); rt.scissor.set(k * 256, 0, 256, 256);
    s.add(new THREE.Mesh(geo.leaf, new THREE.MeshBasicMaterial({ map, alphaTest: .3, side: THREE.DoubleSide, vertexColors: true })), new THREE.Mesh(geo.trunk, new THREE.MeshBasicMaterial({ color: bark }))); r.setRenderTarget(rt); r.clear(); r.render(s, cam);
    const top = new THREE.OrthographicCamera(-W / 2, W / 2, W / 2, -W / 2, -30, 30); top.rotation.x = -Math.PI / 2; rt.viewport.y = rt.scissor.y = 256; r.setRenderTarget(rt); r.clear(); r.render(s, top);
  });
  r.setRenderTarget(null); r.toneMapping = tm; return rt.texture;
}

export function grass(ter, count, R) {            // tufts wrap around the player; the vertex shader reads the ground masks
  const ht = new THREE.DataTexture(ter.d, ter.nx, ter.nz, THREE.RedFormat, THREE.FloatType); ht.minFilter = ht.magFilter = THREE.NearestFilter; ht.needsUpdate = true;
  const blade = []; for (let i = 0; i < 9; i++) { const a = i * 2.4, h = .09 + (i % 3) * .045, g = new THREE.BufferGeometry(), dx = Math.cos(a), dz = Math.sin(a), ox = dx * .09 * (i % 4), oz = dz * .09 * (i % 4); g.setAttribute('position', new THREE.Float32BufferAttribute([ox - dz * .012, 0, oz + dx * .012, ox + dz * .012, 0, oz - dx * .012, ox + dx * .07, h, oz + dz * .07], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); blade.push(g); }
  const g = new THREE.InstancedBufferGeometry().copy(mergeGeometries(blade)), o = new Float32Array(count * 3), r = rng(99); for (let i = 0; i < count; i++) o.set([r(), r(), r()], i * 3); g.setAttribute('aO', new THREE.InstancedBufferAttribute(o, 3)); g.instanceCount = count;
  const u = { uP: { value: new THREE.Vector3() }, tH: { value: ht }, ...G }, m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .9 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u, { uTime: U.time }); s.vertexShader = `attribute vec3 aO;uniform vec3 uP;uniform float uTime;uniform highp sampler2D tH;varying vec3 vC;\n` + LOOKUP + s.vertexShader.replace('#include <begin_vertex>', `
    const float R=${R.toFixed(1)};vec2 w=mod(aO.xy*2.*R-uP.xz,2.*R)-R+uP.xz;float lay=layersAt(w).y,k=0.;
    if(lay<250.){vec3 m=vec3(maskUv(w),lay);vec4 A=(textureLod(tMa,m,0.)*255.-128.)/32.;vec2 B=(textureLod(tMb,m,0.).rg*255.-128.)/32.;k=step(A.r,-.15)*step(A.g,-.1)*step(A.b,-.2)*step(A.a,-.4)*step(B.r,-.1)*step(B.g,-.1);}
    vec2 f=clamp((w-uMap.xy)/${ter.c.toFixed(1)},vec2(0.),vec2(${ter.nx - 1}.01,${ter.nz - 1}.01)-.02);vec2 ij=floor(f),q=f-ij;float a_=texelFetch(tH,ivec2(ij),0).r,b_=texelFetch(tH,ivec2(ij)+ivec2(1,0),0).r,c_=texelFetch(tH,ivec2(ij)+ivec2(0,1),0).r,d_=texelFetch(tH,ivec2(ij)+ivec2(1,1),0).r;
    float y=q.x+q.y<=1.?a_+(b_-a_)*q.x+(c_-a_)*q.y:d_+(c_-d_)*(1.-q.x)+(b_-d_)*(1.-q.y);
    float s_=k*step(abs(fract(a_*100.+.5)-.5),.15)*(.55+.8*aO.z)*(1.-smoothstep(R*.55,R,distance(w,uP.xz)));float an=aO.z*40.;mat2 ro=mat2(cos(an),-sin(an),sin(an),cos(an));
    vec3 transformed=vec3(position.x,position.y,position.z)*s_;transformed.xz=ro*transformed.xz;transformed.x+=sin(uTime*2.+w.x*.8+w.y*.5)*.12*transformed.y;transformed+=vec3(w.x,y,w.y);
    vC=mix(softAt(w),vec3(.055,.092,.022),.6)*vec3(.92,1.12,.8)*(.6+position.y*7.)*(.75+.5*aO.z);`);
    s.fragmentShader = 'varying vec3 vC;\n' + s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb=vC;').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);');
  };
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.userData.u = u; return mesh;
}
