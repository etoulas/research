// Trees in the distance. While loading, every kind is photographed from many sides and from above: colour, direction of the surface and shade of the leaves.
// A far tree is then a single card that shows a mix of the three nearest views and is lit by the same rules as the model, so one can fade into the other.
// The cards also cast the shadows: all of them in the wide shadow map, in the near one those that are not drawn as models.
import * as THREE from 'three';
import { AIR } from './air.js';

// width and height of the pictures in metres; BASE: height of the lowest leaves; ROUND: the crown as an egg: height of its middle, radius, half its height
export const SIZE = [[7.4, 11], [5.8, 15], [4.2, 5], [5, 12.6]], BASE = [2.9, .9, 1.1, 2.6], ROUND = [[6.6, 2.75, 3.4], [6.2, 2.1, 7.6], [2.85, 1.45, 1.6], [7.3, 1.85, 4.2]], ROUGH = [.7, .95, .7, .7];
// Measured against the models with tools/check.cjs (group trees): how much sun and sky light a flat picture gets, so that it is as bright as the model with its many layers, how much its thin twigs are thickened, and how much light shines through
const GAIN = [[.70, .94, 1, 1], [.42, 1.42, .86, 1.7], [.69, .95, 1, 1], [.66, .98, 1.02, 1]];
// uEye: the camera, also while the shadows are drawn; uLit: towards sun or moon; uFade: how far models reach, and between which distances the shadow of the own leaves
// turns from the shadow map into a formula; uPix: half the height of the picture in pixels; uCast: 0 for the wide shadow map, 1 for the near one
export const T = { uEye: { value: new THREE.Vector3() }, uLit: { value: new THREE.Vector3(0, 1, 0) }, uFade: { value: new THREE.Vector3(72, 16, 36) }, uPix: { value: 500 }, uCast: { value: 0 } };

const CELL = 64, f = v => v.toFixed(3), pick = a => a.map((v, i) => i === a.length - 1 ? v : `k<${i}.5?${v}:`).join('');
export const own = (x, z) => { const v = Math.fround(Math.fround(x) * Math.fround(.7313) + Math.fround(z) * Math.fround(.3971)); return .64 + .36 * (v - Math.floor(v)); };      // the same as in FADE: every tree has its own distance
// 0: only the model, 1: only the card, in between both, each in other pixels
export const FADE = `uniform vec3 uEye,uLit,uFade;float fadeAt(vec3 p){float e=uFade.x*(.64+.36*fract(p.x*.7313+p.z*.3971));return clamp((distance(uEye,p)-e*.84)/(e*.16),0.,1.);}\n`;
export const DITHER = 'float dith(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}\n';
// How the crown takes the sun from its own leaves. Close by the shadow map knows better. Farther away it is too coarse and the cards are flat, so the way through the
// crown towards the sun counts. The shadow maps are then asked at the point where the light enters the crown, crownOut metres away (see sky.js). In the wide map every tree
// is a card through its middle that faces the sun, so there the point also has to lie in front of that card: plane metres away
// via: a card is flat, but the shadows of its neighbours should fall on a round crown
const MAPS = '#if defined(USE_SHADOWMAP)&&NUM_DIR_LIGHT_SHADOWS>0\n';
export const CROWN = `uniform vec3 uLit;
${MAPS}uniform mat4 directionalShadowMatrix[NUM_DIR_LIGHT_SHADOWS];
#endif
vec3 crownGo[2]=vec3[2](vec3(0.),vec3(0.));float crownLit=1.;
void crown(vec2 way,float plane,float g,bool flat_,vec3 via){float far_=max(way.x,plane+.4),near_=flat_?far_:way.x*g;crownLit=mix(1.,.10+.90*exp(-way.y*.50),g);
${MAPS}#if NUM_DIR_LIGHT_SHADOWS>1
crownGo[0]=(directionalShadowMatrix[0]*vec4(via+uLit*near_,0.)).xyz;crownGo[1]=(directionalShadowMatrix[1]*vec4(via+uLit*far_,0.)).xyz;
#else
crownGo[0]=(directionalShadowMatrix[0]*vec4(via+uLit*far_,0.)).xyz;
#endif
#endif
}\n`;
// metres towards the sun until the crown ends, and how many of them lead through leaves. q: place in an egg of radius 1, l: one metre towards the sun, measured in that egg
export const WAY = 'vec2 wayOut(vec3 q,vec3 l){float a=dot(l,l),b=dot(q,l),d=b*b-a*(dot(q,q)-1.);if(d<=0.)return vec2(0.);d=sqrt(d);float o=(d-b)/a;return o<=0.?vec2(0.):vec2(o,o-max(0.,(-b-d)/a));}\n';
// the light of leaves, for models and cards; s: how much of the sky they see
export const LEAVES = s => `{float bk=pow(clamp(dot(normalize(vViewPosition),-directLight.direction),0.,1.),3.),nl=dot(normal,directLight.direction);reflectedLight.directDiffuse+=directLight.color*diffuseColor.rgb*vec3(1.15,1.25,.42)*(.10+.55*bk)*smoothstep(-.9,.5,nl)*${s};reflectedLight.indirectSpecular*=${s}*.45;reflectedLight.directSpecular*=.6;reflectedLight.indirectDiffuse*=.55+.5*${s};}`;

// The views lie on half a globe that is unfolded into a square of N x N directions, the horizon runs along its edge. lift: trees are mostly seen from the side, so the
// rings above the horizon are close together there: about 20 and 60 degrees up with 6 x 6 views. Directions are measured in a tree squeezed into a ball
const GLOBE = `vec3 sideOf(vec3 n){return n.y>.999?vec3(1.,0.,0.):normalize(vec3(n.z,0.,-n.x));}
vec3 viewAt(vec2 c,float lift){vec2 e=c/(N-1.)*2.-1.,p=vec2(e.x+e.y,e.x-e.y)*.5;return normalize(vec3(p.x,(1.-abs(p.x)-abs(p.y))/lift,p.y));}\n`, LIFT = SIZE.map(([w, h], k) => h / w * (k === 1 ? 3.6 : 2.2));      // the plates of a fir look different after a few degrees

// draws all views of a kind at once, twice as large, then smaller into the two pictures: colour with coverage, and direction with shade
export function photograph(r, shapes, [N, F]) {
  const K = shapes.length, cols = K === 4 ? 2 : K, rows = Math.ceil(K / cols), S = N * F, Q = [], opt = { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false };
  const col = new THREE.WebGLRenderTarget(cols * S, rows * S, { ...opt, colorSpace: THREE.SRGBColorSpace }), nor = new THREE.WebGLRenderTarget(cols * S / 2, rows * S / 2, opt);
  const big = new THREE.WebGLRenderTarget(S * 2, S * 2, { count: 2, minFilter: THREE.LinearFilter, generateMipmaps: false }); big.textures[0].colorSpace = THREE.SRGBColorSpace;
  const cam = new THREE.Camera(), raw = (vert, frag, uniforms) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'precision highp float;\n' + vert, fragmentShader: 'precision highp float;\n' + frag, uniforms, side: THREE.DoubleSide, blending: THREE.NoBlending });
  const shoot = (geo, frag, u) => { const g = new THREE.InstancedBufferGeometry().copy(geo); g.instanceCount = N * N; const m = new THREE.Mesh(g, raw(`#define N ${N}.\n${GLOBE}in vec3 position,normal;${geo.attributes.color ? 'in vec3 color;' : 'const vec3 color=vec3(1.);'}in vec2 uv;uniform vec3 uD;uniform float uQ,uL;out vec3 vP,vN,vC;out vec2 vU,vE;flat out vec3 vV;
    void main(){vec2 c=vec2(gl_InstanceID%${N},gl_InstanceID/${N});vec3 n=viewAt(c,uL),s=sideOf(n),u=cross(n,s),p=(position-vec3(0.,uD.y,0.))/uD;vP=position;vN=normal;vC=color;vU=uv;vV=normalize(n*uD);vE=vec2(dot(p,s),dot(p,u))/uQ;gl_Position=vec4((c+vE*.5+.5)/N*2.-1.,-dot(p,n)/uQ*.45,1.);}`,
    `in vec3 vP,vN,vC;in vec2 vU,vE;flat in vec3 vV;layout(location=0) out vec4 a;layout(location=1) out vec4 b;\n${frag}`, u)); m.frustumCulled = false; return m; };
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), raw('in vec3 position;out vec2 v;void main(){v=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}', 'in vec2 v;uniform sampler2D t;uniform float o;out vec4 c;void main(){c=(texture(t,v+vec2(o,o))+texture(t,v+vec2(-o,o))+texture(t,v+vec2(o,-o))+texture(t,v-vec2(o,o)))*.25;}', { t: { value: null }, o: { value: 0 } })), flat = new THREE.Scene(); quad.frustumCulled = false; quad.material.depthTest = quad.material.depthWrite = false; flat.add(quad);
  const tm = r.toneMapping, ac = r.autoClear, cc = new THREE.Color(), ca = r.getClearAlpha(); r.getClearColor(cc); r.toneMapping = THREE.NoToneMapping; r.autoClear = false; const gl = r.getContext();
  shapes.forEach(({ geo, map, bark }, k) => {
    const [W, H] = SIZE[k], D = new THREE.Vector3(W / 2, H / 2, W / 2), P = geo.leaf.attributes.position; let q = 1; for (let i = 0; i < P.count; i++) q = Math.max(q, Math.hypot(P.getX(i) / D.x, P.getY(i) / D.y - 1, P.getZ(i) / D.z)); q = Q[k] = Math.min(q * .97, 1.4);
    const s = new THREE.Scene(), u = { uD: { value: D }, uQ: { value: q }, uL: { value: LIFT[k] } }, b = new THREE.Color(bark).multiply(new THREE.Color(1.65, 1.53, 1.85)).multiplyScalar(k === 3 ? .5 : .66);      // the card tints trunk and leaves alike, the model only its leaves
    s.matrixWorldAutoUpdate = false;
    s.add(shoot(geo.leaf, `uniform sampler2D map;void main(){if(max(abs(vE.x),abs(vE.y))>.985)discard;vec2 e=fwidth(vU)*512.;vec4 t=texture(map,vU);vec3 fn=cross(dFdx(vP),dFdy(vP));if(t.a*(1.+.28*max(0.,log2(max(e.x,e.y))))*smoothstep(.08,.38,abs(dot(fn,vV))/max(length(fn),1e-12))<.4)discard;a=vec4(t.rgb*vC.r,1.);b=vec4(normalize(vN)*.5+.5,vC.r);}`, { ...u, map: { value: map } }));
    s.add(shoot(geo.trunk, `uniform vec3 uB;void main(){if(max(abs(vE.x),abs(vE.y))>.985)discard;a=vec4(uB*clamp(1.08-${k === 1 ? '.80' : '.45'}*smoothstep(${f(BASE[k] * .75)},${f(BASE[k] * 1.5)},vP.y),0.,1.),1.);b=vec4(normalize(vN)*.5+.5,.42);}`, { ...u, uB: { value: b } }));
    r.setRenderTarget(big); r.clear(false, true, false); gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]); gl.clearBufferfv(gl.COLOR, 1, [.5, .5, .5, 0]); r.render(s, cam);
    [col, nor].forEach((t, i) => { const w = t.width / cols, h = t.height / rows; t.viewport.set(k % cols * w, Math.floor(k / cols) * h, w, h); t.scissorTest = true; t.scissor.copy(t.viewport); quad.material.uniforms.t.value = big.textures[i]; quad.material.uniforms.o.value = i ? .5 / S : 0; r.setRenderTarget(t); r.render(flat, cam); }); s.children.forEach(m => { m.geometry.dispose(); m.material.dispose(); });
  });
  r.setRenderTarget(null); big.dispose(); quad.geometry.dispose(); quad.material.dispose(); r.toneMapping = tm; r.autoClear = ac; r.setClearColor(cc, ca); return { col: col.texture, nor: nor.texture, N, F, cols, rows, K, Q };
}

// the vertex shader of a card. aT: place and scale, aC: tint, then kind and width in one number. For shadows it faces the sun, otherwise the camera
const CARD = ({ N, F, cols, rows, K, Q }) => {
  const some = (n, g) => pick(Array.from({ length: K }, (_, i) => g(i))); return `#define N ${N}.
${GLOBE}attribute vec4 aT,aC;varying vec4 vUa,vUb;flat out vec4 vC_;      // where on the first and second photograph; on the third, and the shares of the first two; cell of the first one, which neighbour is the second, how blurred

const vec2 CELL=vec2(${f(1 / (cols * N))},${f(1 / (rows * N))});
vec2 onto(vec3 n,vec3 p,vec3 v,float q){vec3 o=p-v*(dot(p,n)/max(dot(v,n),.25)),s=sideOf(n);return vec2(dot(o,s),dot(o,cross(n,s)))/q;}
float k_,q_,cr_,sr_;vec3 D_,v_,p_,C_;
void card(vec3 to){                                          // to: direction towards the viewer
  float a=floor(aC.a*255.+.5),w=floor(a*.25)/63.,k=a-floor(a*.25)*4.,r=mod(aT.x*7.3+aT.z*3.1,6.2831853);k_=k;cr_=cos(r);sr_=sin(r);
  D_=(${some(3, i => `vec3(${f(SIZE[i][0] / 2)},${f(SIZE[i][1] / 2)},${f(SIZE[i][0] / 2)})`)})*vec3(w,mix(.7,1.,w),w)*aT.w;q_=${some(1, i => f(Q[i]))};C_=aT.xyz+vec3(0.,D_.y,0.);
  vec3 v=vec3(cr_*to.x-sr_*to.z,to.y,sr_*to.x+cr_*to.z)/D_;v.y=max(v.y,.001*length(v.xz));v_=normalize(v);
  vec3 s=sideOf(v_),u=cross(v_,s);p_=(s*position.x+u*position.y)*q_;float lift=${some(1, i => f(LIFT[i]))};vec2 h=v_.xz/(abs(v_.x)+v_.y*lift+abs(v_.z)),G=(vec2(h.x+h.y,h.x-h.y)*.5+.5)*(N-1.),g=min(floor(G),N-2.),t=G-g;
  vec2 c1=g+(t.x>t.y?vec2(1.,0.):vec2(0.,1.)),c2=g+1.,at=vec2(mod(k,${cols}.),floor(k/${cols}.))*N;vec3 W=vec3(1.-max(t.x,t.y),abs(t.x-t.y),min(t.x,t.y));W*=W;W*=W;W/=W.x+W.y+W.z;      // mostly the nearest view: an even mix would be a blur
 
  vUa=vec4(onto(viewAt(g,lift),p_,v_,q_),onto(viewAt(c1,lift),p_,v_,q_));vUb=vec4(onto(viewAt(c2,lift),p_,v_,q_),W.xy);vC_=vec4(at+g,t.x>t.y?1.:0.,0.);
}
vec3 placed(){vec3 l=p_*D_;return C_+vec3(cr_*l.x+sr_*l.z,l.y,cr_*l.z-sr_*l.x);}
`;
};
const LOOK = ({ cols, rows, N, F }) => `varying vec4 vUa,vUb;flat in vec4 vC_;uniform sampler2D tCol,tNor;
vec4 look(sampler2D t,float l){const vec2 C=vec2(${(1 / (cols * N)).toFixed(6)},${(1 / (rows * N)).toFixed(6)});const float e=${(1.5 / F).toFixed(5)};
  vec3 w=vec3(vUb.zw,1.-vUb.z-vUb.w);w*=step(.03,w);w/=w.x+w.y+w.z;vec4 c=vec4(0.);      // mostly one or two views are enough
  if(w.x>0.)c+=textureLod(t,(vC_.xy+clamp(vUa.xy*.5+.5,e,1.-e))*C,l)*w.x;if(w.y>0.)c+=textureLod(t,(vC_.xy+vec2(vC_.z,1.-vC_.z)+clamp(vUa.zw*.5+.5,e,1.-e))*C,l)*w.y;if(w.z>0.)c+=textureLod(t,(vC_.xy+1.+clamp(vUb.xy*.5+.5,e,1.-e))*C,l)*w.z;return c;}\n`;

export class Cards {
  // P: the photographs, n: how many trees there are, maps: what is near or wide about the shadow maps, ao: the model also gets contact shadows between its leaves, a flat card does not
  constructor(P, n, maps, msaa, ao) {
    this.at = new Float32Array(n * 4); this.kind = new Uint8Array(n * 4); this.count = 0; this.cells = new Map(); this.grp = new THREE.Group();
    const [m, d] = this.materials(P, msaa, ao), mesh = () => {
      const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = 0;
      g.setAttribute('aT', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aC', new THREE.InstancedBufferAttribute(new Uint8Array(n * 4), 4, true).setUsage(THREE.DynamicDrawUsage));
      const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.userData.u = { a: { value: P.col }, b: { value: P.nor } }; this.grp.add(o); return o;
    };
    this.seen = mesh(); this.seen.receiveShadow = true;
    this.shade = maps.map(wide => {                          // one more mesh per shadow map, with the trees that can throw a shadow into it; it is empty in the picture itself
      const o = mesh(); o.castShadow = true; o.customDepthMaterial = d; o.userData.old = { c: new THREE.Vector3(1e9, 0, 0), d: new THREE.Vector3(), R: 0, count: 0 };
      o.onBeforeShadow = (r, q, cam, shadowCam) => { if (!!shadowCam.userData.wide !== wide) return; o.geometry.instanceCount = o.userData.n || 0; T.uCast.value = wide ? 0 : 1; const e = shadowCam.matrixWorld.elements; T.uLit.value.set(e[8], e[9], e[10]).normalize(); d.uniformsNeedUpdate = true; };
      o.onAfterShadow = () => { o.geometry.instanceCount = 0; }; return o;
    });
  }
  add(i, x, y, z, s, c) { this.at.set([x, y, z, s], i * 4); this.kind.set(c, i * 4); const k = Math.floor(x / CELL) * 4096 + Math.floor(z / CELL), a = this.cells.get(k); if (a) { a.push(i); a.lo = Math.min(a.lo, y); a.hi = Math.max(a.hi, y); } else this.cells.set(k, Object.assign([i], { x: (Math.floor(x / CELL) + .5) * CELL, z: (Math.floor(z / CELL) + .5) * CELL, lo: y, hi: y })); this.count++; }
  fill(mesh, cell, tree, cells = this.cells.values()) {      // copies the trees of those cells, and only those trees, for which the functions say yes; returns their number
    const { aT, aC } = mesh.geometry.attributes, { at, kind } = this, A = aT.array, C = aC.array; let n = 0;
    for (const c of cells) if (!cell || cell(c)) for (const i of c) { const o = i * 4; if (tree && !tree(at[o], at[o + 1], at[o + 2])) continue; for (let k = 0, q = n * 4; k < 4; k++) { A[q + k] = at[o + k]; C[q + k] = kind[o + k]; } n++; }
    for (const a of [aT, aC]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = n > 0; } return n;
  }
  look(view, far) {                                          // near trees first: what they hide costs nothing
    const near = [...this.cells.values()].filter(c => (c.d = Math.hypot(c.x - view.x, c.z - view.z)) < far + CELL * .71 && view.sees(c.x, c.z, CELL * .71)).sort((a, b) => a.d - b.d); this.seen.geometry.instanceCount = this.fill(this.seen, null, null, near);
  }
  cast(sky) {                                                // after the shadow maps have got their new places
    sky.maps.forEach(({ l, R, at }, i) => {
      if (!l.shadow.needsUpdate || !this.shade[i]) return; const o = this.shade[i], q = o.userData.old, d = l.position.clone().sub(l.target.position).normalize(), far = at.distanceTo(q.c); if (far < 4 + R * .04 && q.R === R && q.count === this.count && d.dot(q.d) > .9999) return; Object.assign(q, { R, count: this.count }); q.c.copy(at); q.d.copy(d);
      const x = new THREE.Vector3(0, 1, 0).cross(d).normalize(), y = d.clone().cross(x), r = R * 1.06 + 14, hit = (X, Y, Z, more) => { X -= at.x; Y -= at.y; Z -= at.z; return Math.abs(X * x.x + Y * x.y + Z * x.z) < r + more && Math.abs(X * y.x + Y * y.y + Z * y.z) < r + more; };
      o.userData.n = this.fill(o, c => hit(c.x, (c.lo + c.hi) / 2 + 6, c.z, CELL * .71 + (c.hi - c.lo) / 2), (X, Y, Z) => hit(X, Y + 6, Z, 0));
    });
  }
  materials(P, msaa, ao) {
    const u = { ...T, tCol: { value: P.col }, tNor: { value: P.nor } }, m = new THREE.MeshStandardMaterial({ shadowSide: THREE.DoubleSide, alphaTest: P.F < 100 ? .3 : .42, alphaToCoverage: msaa, envMapIntensity: .75, ...(msaa ? { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor } : {}) }), some = g => pick(Array.from({ length: P.K }, (_, i) => g(i)));
    m.defines = { ...m.defines, CROWN: '' }; m.onBeforeCompile = s => {
      Object.assign(s.uniforms, u); s.vertexShader = FADE + WAY + CARD(P) + 'uniform float uPix;varying vec4 vQ;flat out vec4 vI;flat out vec3 vT,vR_,vS_,vTo;\n' + s.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
        float fade=fadeAt(aT.xyz);card(uEye-(aT.xyz+vec3(0.,4.*aT.w,0.)));float k=k_;vec3 egg=${some(i => `vec3(${ROUND[i].map(f)})`)},half_=${some(i => `vec3(${f(SIZE[i][0] / 2)},${f(SIZE[i][1] / 2)},${f(SIZE[i][0] / 2)})`)};
        // place on the card, one step towards the viewer and one metre towards the sun, all measured in the egg of the crown
        vQ=vec4((p_*half_+vec3(0.,half_.y-egg.x,0.))/egg.yzy,dot(C_-placed(),uLit));vR_=v_*half_/egg.yzy;vS_=vec3(cr_*uLit.x-sr_*uLit.z,uLit.y,sr_*uLit.x+cr_*uLit.z)*half_/D_/egg.yzy;vI=vec4(cr_,sr_,fade,k);vT=aC.rgb;
        vec3 to=v_*D_;vTo=vec3(cr_*to.x+sr_*to.z,to.y,cr_*to.z-sr_*to.x);
        vC_.w=clamp(log2(${f(P.F * .5)}/(q_*sqrt(D_.x*D_.y))*distance(uEye,C_)/(projectionMatrix[1][1]*uPix))-.35,0.,4.);\n`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.,1.,0.);').replace('#include <begin_vertex>', 'vec3 transformed=fade>0.?placed():C_;');
      s.fragmentShader = LOOK(P) + DITHER + WAY + CROWN + 'varying vec4 vQ;flat in vec4 vI;flat in vec3 vT,vR_,vS_,vTo;\n' + s.fragmentShader
        .replace('#include <map_fragment>', `if(vI.z<1.&&dith(gl_FragCoord.xy)>=vI.z)discard;float k=vI.w;vec4 gain=${some(i => `vec4(${GAIN[i].map((v, j) => f(i === 1 && j === 2 && P.F < 100 ? .62 : v))})`)};vec4 c_=look(tCol,vC_.w),n_=vec4(.5);bool leaf_=c_.a*gain.z>.2;if(leaf_)n_=look(tNor,max(0.,vC_.w-1.));float deep_=clamp(n_.a/max(c_.a,.05),0.,1.1),sky_=deep_*vT.r;diffuseColor=vec4(c_.rgb/max(c_.a,.02)*vT,c_.a*gain.z);
        if(leaf_){float a=dot(vR_,vR_),b=dot(vQ.xyz,vR_),c=dot(vQ.xyz,vQ.xyz)-1.,d=b*b-a*c;float t=d>0.?(sqrt(d)-b)/a*.86:0.;vec3 q=vQ.xyz+vR_*(d>0.?t:-b/a),via=vTo*t*(.55+.6*deep_);crown(wayOut(q,vS_),vQ.w-dot(via,uLit),1.,true,via);}`)      // seen are the leaves just below the surface of the egg that faces the viewer
        .replace('#include <roughnessmap_fragment>', `float roughnessFactor=${some(i => f(ROUGH[i]))};`)
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n{vec3 n=n_.xyz*2.-1.;normal=normalize((viewMatrix*vec4(vI.x*n.x+vI.y*n.z,n.y+1e-4,vI.x*n.z-vI.y*n.x,0.)).xyz);}')
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse*=mix(.40,.82,smoothstep(.30,.85,deep_));vec3 own_=reflectedLight.directDiffuse;' + LEAVES('sky_') + `reflectedLight.directDiffuse=mix(own_,reflectedLight.directDiffuse,gain.w)*gain.x;reflectedLight.indirectDiffuse*=gain.y*${ao ? 'mix(.56,.82,smoothstep(.3,.95,deep_))' : '1.'};`);
    }; m.customProgramCacheKey = () => 'card';
    return [m, new THREE.ShaderMaterial({ uniforms: u, side: THREE.DoubleSide, vertexShader: FADE + CARD(P) + 'uniform float uCast;void main(){card(uLit);vC_.w=1.;gl_Position=uCast>.5&&fadeAt(aT.xyz)<.5?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(placed(),1.);}', fragmentShader: LOOK(P) + 'void main(){if(look(tCol,vC_.w).a<.4)discard;gl_FragColor=vec4(1.);}' })];
  }
}
export function lookFrom(cam, sky, R, own, height, shift = 0) {      // once per picture; own: whether a near shadow map knows the shadows of single leaves; shift: for tests, as if the camera were farther ahead
  T.uEye.value.copy(cam.position); T.uEye.value.z -= shift; T.uFade.value.set(R, own ? R * .20 : -2, own ? R * .52 : -1); T.uPix.value = height / 2; const d = T.uLit.value.copy(sky.moon ? AIR.uMoon.value : sky.dir); if (!sky.moon) d.y = Math.max(d.y, .06); d.normalize();
}
