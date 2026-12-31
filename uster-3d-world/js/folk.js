// People: one shape with joints for everybody. The vertex shader bends spine, shoulders, elbows, hips, knees and ankles; clothes, hair and bags are parts of the shape that each person has or has not.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { U } from './materials.js';
import { nearOnly, withShade, shade, pack } from './pool.js';

// what a figure can do; a pose from this list goes into aW.z and aV.x
export const POSE = { walk: 0, climb: 1, air: 2, sit: 3, hang: 4, glide: 5, talk: 6, phone: 7, wave: 8, land: 9, carry: 10, lean: 11, swim: 12 };
// parts of the shape: 1 to 6 one kind of hair, from 8 on things that can be combined
export const HAIR = { short: 1, long: 2, bun: 3, cap: 4, beanie: 5, bald: 6 }, WEAR = { backpack: 1, bag: 2, skirt: 4, coat: 8, scarf: 16, hood: 32, parcel: 64 };
const HIP = .92, KNEE = .50, ANKLE = .085, SHOULDER = 1.405, ELBOW = 1.15, ARM = .180, LEG = .088;

// aJ: limb (0 trunk, 1 head, 2 arm, 3 leg, 4 foot, 5 cloth over the legs, 6 carried in front), colour, part. Per person: aW phase of the step, length of the step (radians), pose, light of an underpass; aV second pose and its share, number of the person, head up or down; aC colours of top, trousers, skin and hair; aD hair + 8 × things
const RIG = `attribute vec3 aJ;attribute vec4 aW,aV;attribute float aD;uniform float uTime;
vec3 rx(vec3 p,vec3 o,float a){float c=cos(a),s=sin(a);p-=o;return vec3(p.x,p.y*c-p.z*s,p.y*s+p.z*c)+o;}
vec3 ry(vec3 p,float a){float c=cos(a),s=sin(a);return vec3(p.x*c+p.z*s,p.y,p.z*c-p.x*s);}
vec3 rz(vec3 p,vec3 o,float a){float c=cos(a),s=sin(a);p-=o;return vec3(p.x*c-p.y*s,p.x*s+p.y*c,p.z)+o;}
vec4 Lg,Ar,Bd;                                               // hips and knees left, right; shoulders and elbows; spread of the arms, lean, height; forwards is minus for hips and shoulders
void poseOf(float m){float ph=aW.x,a=aW.y,s=sin(ph),c=cos(ph),t=uTime+aV.z*7.3,run=smoothstep(.5,.85,a),still=1.-smoothstep(.0,.15,a);
  Lg=vec4(-s*a-run*.22,s*a-run*.22,.05+a*(.5+.9*run)*max(0.,cos(ph+.35))*1.7+run*.18,.05+a*(.5+.9*run)*max(0.,-cos(ph+.35))*1.7+run*.18);
  float sw=still*.035*sin(t*.9);Ar=vec4(s*a*(.85-.1*run)+.03+sw,-s*a*(.85-.1*run)+.03-sw,.16+a*.5+run*1.05,.16+a*.5+run*1.05);
  Bd=vec4(.09+still*.02*sin(t*1.3),.09+still*.02*sin(t*1.3),.02+a*.05+run*.15,-.80*(1.-cos(a*s))*(1.-.7*run)+run*.045*abs(c)-still*.004*(1.+sin(t*1.3)));
  if(m<.5)return;
  if(m<1.5){Lg=vec4(-1.15-.5*s,-1.15+.5*s,1.75+.45*s,1.75-.45*s);Ar=vec4(-2.45+.42*s,-2.45-.42*s,.75+.5*s,.75-.5*s);Bd=vec4(.18,.18,-.04,.04*abs(c));}
  else if(m<2.5){Lg=vec4(-.75,-.08,1.05,.5);Ar=vec4(-.45,-.25,.7,.6);Bd=vec4(.85,.85,.10,0.);}
  else if(m<3.5){Lg=vec4(-1.5,-1.5,1.45,1.45);Ar=vec4(-.8,-.8,.6,.6);Bd=vec4(.1,.1,.02,-.45);}
  else if(m<4.5){float w=.08*sin(t*1.7);Lg=vec4(-.32+w,-.14-w,.42,.26);Ar=vec4(-2.75,-2.75,.40,.40);Bd=vec4(.16,.16,.02,0.);}
  else if(m<5.5){float w=.06*sin(t*9.);Lg=vec4(.12+w,.12-w,.85,.85);Ar=vec4(-.25,-.25,1.05,1.05);Bd=vec4(1.45+w,1.45-w,-.12,0.);}
  else if(m<6.5){float g=.5+.5*sin(t*1.9)*sin(t*.7+1.);Ar.xy+=vec2(-.35-.5*g,-.25-.55*(1.-g));Ar.zw+=vec2(1.0+.5*g,1.1+.4*sin(t*2.3));Bd.xy+=.10;}
  else if(m<7.5){Ar.y=-.95;Ar.w=1.85;Bd.y=.12;Bd.z+=.03;}
  else if(m<8.5){Ar.y=-2.7;Ar.w=.35+.25*sin(t*6.5);Bd.y=.25+.22*sin(t*6.5);}
  else if(m<9.5){Lg=vec4(-1.15,-.95,1.75,1.65);Ar=vec4(-.5,-.2,.9,.9);Bd=vec4(.55,.45,.45,-.36);}
  else if(m<10.5){Ar=vec4(-.42,-.42,1.12,1.12);Bd.xy=vec2(.02);}
  else if(m<11.5){Ar=vec4(.1,-.35,.3,1.5);Bd.z-=.05;Lg=vec4(.05,-.28,.0,.5);}
  else{                                                      // treads water; breast stroke; from half the greatest speed on crawl
    float go=smoothstep(.0,.25,a),cr=smoothstep(.55,.8,a),q=mod(ph,6.2832),k=.5-.5*cos(ph),e=mod(ph+3.1416,6.2832)-3.1416,g=q-3.1416,w=.28*sin(t*2.6);
    vec4 l=mix(vec4(-.45+w,-.45-w,.85-w,.85+w),vec4(-.75*k,-.75*k,1.35*k,1.35*k),go),r=mix(vec4(-.75,-.75,.45,.45),vec4(-2.95+1.75*k,-2.95+1.75*k,.15+1.1*k,.15+1.1*k),go);vec4 b=mix(vec4(.75+.3*sin(t*2.6),.75+.3*sin(t*2.6),0.,0.),vec4(.12+.75*k,.12+.75*k,-.06,0.),go);
    Lg=mix(l,vec4(.24*sin(ph*3.),-.24*sin(ph*3.),.18,.18),cr);Ar=mix(r,vec4(g,e,.2+1.2*max(0.,sin(g)),.2+1.2*max(0.,sin(e))),cr);Bd=mix(b,vec4(.12,.12,-.04,0.),cr);}}
vec3 bend(vec3 p){float L=step(0.,p.x),sd=L*2.-1.,j=aJ.x,f=floor(aJ.z+.5);vec3 hip=vec3(sd*${LEG},${HIP},0.);
  if(f>.5){float bit=f>7.5?step(1.,mod(floor(floor(aD/8.+.01)/exp2(f-8.)+.01),2.)):step(abs(mod(aD,8.)-f),.5);if(bit<.5)return vec3(0.,1.2,0.);}
  float ho=mix(Lg.y,Lg.x,L),kn=mix(Lg.w,Lg.z,L);
  if(j>2.5&&j<4.5){if(j>3.5)p=rx(p,vec3(p.x,${ANKLE},-.01),clamp(-(ho+kn)*.62,-.5,.75)+.12*kn);p=rx(p,vec3(p.x,${KNEE},.0),kn*smoothstep(${KNEE + .07},${KNEE - .07},p.y));p=rx(p,hip,ho*smoothstep(1.01,.84,p.y));p.y+=Bd.w;return p;}
  if(j>4.5&&j<5.5){float k=smoothstep(.95,.55,p.y),b=clamp(p.x/.1*.5+.5,0.,1.);p=rx(p,vec3(p.x,${HIP},0.),mix(Lg.y,Lg.x,b)*k*.8);p.y+=Bd.w;return p;}
  float up=smoothstep(.93,1.12,p.y);if(j>1.5&&j<2.5){up=1.;vec3 el=vec3(p.x,${ELBOW},0.),sh=vec3(sd*${ARM},${SHOULDER},0.);p=rx(p,el,-mix(Ar.w,Ar.z,L)*smoothstep(${ELBOW + .05},${ELBOW - .05},p.y));float q=smoothstep(${SHOULDER + .06},${SHOULDER - .06},p.y);p=rx(p,sh,mix(Ar.y,Ar.x,L)*mix(.75,1.,q));p=rz(p,sh,sd*mix(Bd.y,Bd.x,L)*mix(.6,1.,q));}
  else if(j>.5&&j<1.5){up=1.;p=rx(p,vec3(0.,1.50,0.),aV.w-Bd.z*.7);}
  else if(j<.5)p.xz*=1.+.012*sin((uTime+aV.z*7.3)*1.5)*smoothstep(1.05,1.3,p.y);
  p=ry(p,sin(aW.x)*aW.y*-.16*up);p=rx(p,vec3(p.x,.97,0.),Bd.z*up);p.y+=Bd.w;return p;}
vec3 bone(vec3 p){poseOf(aW.z);if(aV.y>.001){vec4 a=Lg,b=Ar,c=Bd;poseOf(aV.x);Lg=mix(a,Lg,aV.y);Ar=mix(b,Ar,aV.y);Bd=mix(c,Bd,aV.y);}return bend(p);}
`;

function figure(fine) {
  const G = [], N = fine ? 12 : 6, put = (g, limb, col, part = 0) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([limb, col, part], i * 3); g.setAttribute('aJ', new THREE.BufferAttribute(a, 3)); G.push(g); };
  // tube of oval rings [y, half width, half depth, forward]; every second ring is left out for the plain figure
  const tube = (R, x, seg = N, skip = 1) => { if (!fine && R.length > 4) R = R.filter((_, i) => i % 2 === 0 || i === R.length - 1); const p = [], ix = [], n = seg; for (const [y, a, b, f = 0] of R) for (let i = 0; i <= n; i++) { const t = i / n * 6.28318; p.push(x + Math.sin(t) * a, y, f + Math.cos(t) * b); } const w = n + 1, up = R.at(-1)[0] > R[0][0]; for (let r = 0; r + 1 < R.length; r++) for (let i = 0; i < n; i++) { const a = r * w + i, b = a + 1, c = a + w, d = c + 1; ix.push(...(up ? [a, b, c, b, d, c] : [a, c, b, b, c, d])); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); const nn = g.attributes.normal; for (let r = 0; r < R.length; r++) { const i = r * w, j = i + n, v = [0, 1, 2].map(k => nn.array[i * 3 + k] + nn.array[j * 3 + k]), l = Math.hypot(...v) || 1; for (const q of [i, j]) nn.setXYZ(q, v[0] / l, v[1] / l, v[2] / l); } return g; };
  const ball = (x, y, z, a, b, c, s = 10, h = 7, ...more) => new THREE.SphereGeometry(1, ...(fine ? [s, h] : [Math.max(4, s * .6 | 0), Math.max(3, h * .6 | 0)]), ...more).scale(a, b, c).translate(x, y, z), box = (x, y, z, a, b, c) => new THREE.BoxGeometry(a, b, c).translate(x, y, z);
  // trunk: trousers, top with hem and collar, neck
  put(tube([[.82, .06, .06], [.845, .125, .100], [.90, .165, .118], [.97, .166, .116], [1.02, .150, .104]], 0), 0, 1);
  put(tube([[.905, .182, .134], [.915, .190, .142], [1.00, .176, .128], [1.08, .158, .110], [1.18, .165, .116, .004], [1.29, .184, .126, .008], [1.36, .196, .116, .002], [1.41, .190, .096, -.004], [1.442, .140, .078, -.006], [1.478, .074, .066, -.004], [1.492, .066, .062, 0], [1.475, .054, .052, 0]], 0), 0, 0);
  put(tube([[1.43, .055, .055], [1.50, .050, .052, .002], [1.575, .051, .054, .010]], 0, fine ? 9 : 5), 1, 2);
  // head: skull, jaw, nose, ears, eyes, brows, mouth
  { const g = ball(0, 0, 0, 1, 1, 1, 16, 12), P = g.attributes.position; for (let i = 0; i < P.count; i++) { let x = P.getX(i), y = P.getY(i), z = P.getZ(i); const d = Math.max(0, -y); x *= .079 * (1 - .30 * d * d); z = z * .098 * (1 - .16 * d) + (z > 0 ? .012 * d : -.018 * d); y = y * (y > 0 ? .112 : .122); P.setXYZ(i, x, y + 1.655, z + .012); } g.computeVertexNormals(); put(g, 1, 2); }
  if (fine) {
    put(new THREE.ConeGeometry(.013, .042, 5).rotateX(-.35).translate(0, 1.645, .111), 1, 2); for (const s of [1, -1]) { put(ball(s * .080, 1.648, .004, .010, .026, .017, 6, 5), 1, 2); put(ball(s * .030, 1.667, .0915, .0150, .0092, .0075, 10, 6), 1, 6); put(ball(s * .0295, 1.667, .0972, .0066, .0070, .0036, 8, 5), 1, 7); put(ball(s * .030, 1.6745, .0920, .0165, .0055, .0088, 8, 4), 1, 2); put(box(s * .031, 1.690, .100, .030, .0055, .006), 1, 3); } put(ball(0, 1.604, .0935, .0195, .0050, .0085, 8, 5), 1, 8); put(ball(0, 1.596, .0915, .0145, .0050, .0085, 8, 5), 1, 8); put(ball(0, 1.628, .104, .0125, .0085, .010, 8, 5), 1, 2);
  }
  // hair and hats
  const cap = (y0, a, b, c, cut, tilt = -.34, z = .004, wild = 0) => {      // wild: strands, a parting and an uneven edge instead of the smooth shape of a hat
    const g = new THREE.SphereGeometry(1, fine ? (wild ? 40 : 14) : 8, fine ? (wild ? 9 : 8) : 4, 0, 6.2832, 0, cut), P = g.attributes.position; for (let i = 0; wild && i < P.count; i++) { const x = P.getX(i), y = P.getY(i), q = P.getZ(i), w = Math.atan2(q, x), low = Math.min(1, Math.acos(Math.min(1, Math.max(-1, y))) / cut), k = 1 + wild * low * (.028 * Math.sin(w * 10 + low * 3) + .018 * Math.sin(w * 17 + 1) + .03) + wild * .02; P.setXYZ(i, x * k, y * k - wild * .05 * Math.pow(low, 6) * (.5 + .5 * Math.sin(w * 13 + 2)), q * k); }
    g.computeVertexNormals(); return g.scale(a, b, c).rotateX(tilt).translate(0, y0, z);
  };
  put(cap(1.662, .0855, .114, .105, 1.80, -.72, .004, 1), 1, 3, 1); put(ball(.012, 1.746, .046, .058, .030, .050, 10, 6), 1, 3, 1); put(cap(1.662, .0875, .116, .106, 1.92, -.74, .004, 1.5), 1, 3, 2); put(tube([[1.70, .083, .070, -.028], [1.58, .086, .050, -.050], [1.47, .092, .036, -.075], [1.39, .078, .022, -.090]], 0, fine ? 10 : 5), 1, 3, 2);
  put(cap(1.662, .0855, .113, .105, 1.82, -.72, .004, .8), 1, 3, 3); put(ball(0, 1.735, -.085, .042, .040, .038), 1, 3, 3); put(cap(1.668, .088, .108, .106, 1.60, -.12), 1, 5, 4); put(box(0, 1.690, .135, .120, .010, .085), 1, 5, 4); put(cap(1.655, .0835, .104, .102, 1.85, -.72), 1, 3, 4); put(cap(1.676, .092, .116, .110, 1.62, -.30), 1, 5, 5); put(cap(1.655, .0835, .106, .103, 1.88, -.74), 1, 3, 5); put(ball(0, 1.555, .055, .040, .032, .045, 8, 5), 1, 3, 6);
  for (const s of [1, -1]) {
    const seg = fine ? 9 : 5, x = s * ARM; put(tube([[1.452, .010, .014], [1.446, .030, .040], [1.41, .048, .054], [1.36, .052, .056], [1.26, .049, .052], [1.17, .043, .047], [1.10, .044, .046], [1.00, .039, .042], [.905, .035, .038], [.900, .028, .030]], x, seg), 2, 0); put(tube([[.93, .025, .029], [.895, .024, .034], [.86, .023, .043, .002], [.82, .018, .040, .004], [.775, .008, .026, .008], [.768, .001, .004, .008]], x, seg), 2, 2); if (fine) put(ball(x - s * .012, .852, .046, .011, .030, .013, 6, 5).rotateX(0), 2, 2);
    const u = s * LEG; put(tube([[.98, .050, .060], [.94, .074, .084], [.87, .087, .094], [.76, .078, .086], [.62, .065, .072], [.50, .057, .063, .004], [.38, .055, .063, -.008], [.24, .048, .054, -.006], [.11, .049, .057, 0], [.075, .052, .064, .004], [.080, .040, .050, .004]], u, fine ? 10 : 6), 3, 1);
    { const g = ball(0, 0, 0, 1, 1, 1, 10, 7), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const z = P.getZ(i), y = P.getY(i); P.setXYZ(i, P.getX(i) * (.046 + .008 * Math.max(0, z)) + u, Math.max(-.62, y) * (.058 - .020 * Math.max(0, z)) + .050, z * (z > 0 ? .175 : .085) + .010); } g.computeVertexNormals(); put(g, 4, 4); put(tube([[.0, .046, .118, .058], [.022, .047, .121, .058], [.024, .040, .110, .058]], u, seg), 4, 9); }
  }
  // clothes and things
  const W = k => 8 + Math.log2(k); put(tube([[1.33, .100, .05, -.135], [1.31, .135, .085, -.150], [1.16, .145, .100, -.160], [1.03, .140, .095, -.155], [1.00, .100, .06, -.145]], 0), 0, 5, W(WEAR.backpack)); if (fine) for (const s of [1, -1]) put(tube([[1.10, .016, .010, .118], [1.25, .017, .010, .133], [1.36, .017, .010, .118], [1.43, .017, .014, .085], [1.462, .017, .05, -.01], [1.40, .017, .012, -.105]].map(([y, a, b, f]) => [y, a, b, f]), s * .100, 6), 0, 5, W(WEAR.backpack));
  put(box(-.245, .93, -.01, .075, .20, .26), 0, 5, W(WEAR.bag)); if (fine) put(new THREE.TorusGeometry(.33, .008, 4, 20).scale(.62, .98, 1).rotateY(.25).rotateZ(-.42).translate(-.03, 1.19, 0), 0, 5, W(WEAR.bag));
  put(tube([[1.02, .160, .114], [.94, .178, .132], [.80, .195, .155], [.62, .215, .175], [.56, .222, .182]], 0), 5, 1, W(WEAR.skirt)); put(tube([[1.10, .168, .122], [.98, .186, .138], [.82, .200, .160], [.62, .212, .178], [.50, .218, .186]], 0), 5, 0, W(WEAR.coat));
  put(tube([[1.44, .098, .092, .004], [1.47, .104, .098, .006], [1.505, .092, .088, .010], [1.525, .074, .072, .010]], 0), 0, 5, W(WEAR.scarf)); put(ball(0, 1.475, -.075, .105, .055, .065), 0, 0, W(WEAR.hood)); put(box(0, 1.13, .285, .36, .24, .27), 0, 10, W(WEAR.parcel)); put(box(0, 1.13, .285, .05, .245, .275), 0, 11, W(WEAR.parcel));
  return mergeGeometries(G);
}

export class Folk {
  constructor() {
    const mat = this.mat = new THREE.MeshStandardMaterial({ roughness: .82 }), depth = this.depth = new THREE.MeshDepthMaterial(), move = s => { s.uniforms.uTime = U.time; return RIG + s.vertexShader; };
    mat.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uNight: U.night, tNoise: U.noise }); s.vertexShader = 'attribute vec4 aC;varying vec3 vC,vR;varying float vG,vS;\n' + move(s).replace('#include <beginnormal_vertex>', 'vec3 at_=bone(position),objectNormal=normalize(bone(position+normal*.004)-at_+1e-6);').replace('#include <begin_vertex>', `vec3 transformed=at_;vG=aW.w*(.62+.38*normal.y);vR=position;
    float cn=floor(aJ.y+.5),v=cn<.5?aC.x:cn<1.5?aC.y:cn<2.5?aC.z:cn<3.5?aC.w:cn<4.5?mod(aC.x+aC.w*3.,4.)<2.?1842204.:cn>0.&&mod(aC.y,3.)<1.?14209230.:6045747.:cn<5.5?mod(aC.x*7.+aC.y*3.,16777216.):cn<6.5?15790320.:cn<7.5?1973790.:cn<8.5?aC.z:cn<9.5?10921114.:cn<10.5?12095322.:14204040.;vC=pow(vec3(floor(v/65536.),mod(floor(v/256.),256.),mod(v,256.))/255.,vec3(2.2));if(cn>4.5&&cn<5.5)vC=mix(vec3(dot(vC,vec3(.33))),vC,.45)*.7+.01;if(cn>7.5&&cn<8.5)vC*=vec3(.55,.32,.30);vS=cn>1.5&&cn<2.5||cn>5.5&&cn<8.5?1.:cn<3.5&&cn>2.5?.5:0.;`);
      s.fragmentShader = 'uniform float uNight;uniform sampler2D tNoise;varying vec3 vC,vR;varying float vG,vS;\n' + s.fragmentShader.replace('#include <color_fragment>', `{vec4 n=texture2D(tNoise,vR.xy*vec2(1.3,.9)+vR.z*.8),m=texture2D(tNoise,vR.xy*9.+vR.zz*7.);float fold=mix(.70+.62*n.b,1.,step(.3,vS))*mix(.90+.2*m.r,1.,step(.8,vS));diffuseColor.rgb=vC*(vS>.4&&vS<.6?.72+.5*texture2D(tNoise,vec2(atan(vR.x,vR.z-.01)*1.6,vR.y*.5)).r:fold);}`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.88,.52,vS);').replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse+=material.diffuseColor*vG*uNight*vec3(.42,.39,.33);');
    }; depth.onBeforeCompile = s => { s.vertexShader = move(s).replace('#include <begin_vertex>', 'vec3 transformed=bone(position);'); };
    const far = figure(false); this.geo = [withShade(figure(true), far), pack(far)];
  }
  // n figures that stand where they are told; wide 4: aW, aV, aC, one number: aD
  group(n, fine = true) {
    const g = this.geo[fine ? 0 : 1], k = new THREE.BufferGeometry(); k.userData.n = g.userData.n; k.setDrawRange(g.drawRange.start, g.drawRange.count); for (const a in g.attributes) k.setAttribute(a, g.attributes[a]); for (const [a, w] of [['aW', 4], ['aV', 4], ['aC', 4], ['aD', 1]]) k.setAttribute(a, new THREE.InstancedBufferAttribute(new Float32Array(n * w), w).setUsage(THREE.DynamicDrawUsage));
    const m = nearOnly(new THREE.InstancedMesh(k, this.mat, n)); if (fine) shade(m); m.customDepthMaterial = this.depth; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; return m;
  }
}
const pick = (a, r) => a[r() * a.length | 0];
export function look(r = Math.random) {                      // clothes, skin and hair of somebody: [colours], parts
  const skin = pick([0xe0b394, 0xd29d7a, 0xecc4a8, 0xe6bb9c, 0xa8754f, 0x7a5236, 0x5a3a28], r), hair = pick([0x1c1511, 0x4a2f1c, 0x8a6236, 0xb9b2a6, 0x2b1d14, 0xc79a55, 0x6e4a2c, 0x9a4a28], r), female = r() < .5, style = female ? pick([HAIR.long, HAIR.long, HAIR.bun, HAIR.short, HAIR.beanie], r) : pick([HAIR.short, HAIR.short, HAIR.short, HAIR.cap, HAIR.bald, HAIR.beanie], r);
  let wear = 0; const k = r(); if (k < .28) wear |= WEAR.backpack; else if (k < .5) wear |= WEAR.bag; if (female && r() < .32) wear |= WEAR.skirt; else if (r() < .24) wear |= WEAR.coat; if (r() < .2) wear |= WEAR.scarf; if (r() < .3) wear |= WEAR.hood;
  return { col: [pick([0x2b3a55, 0x7a2e2e, 0x44503a, 0xc9c2b4, 0x26282c, 0x9a7a3b, 0x4f6f8a, 0xb8b8b8, 0x6b4a6b, 0x1f4d4a, 0xb5653a, 0xd8d3c8, 0x5a5f66], r), pick([0x24304a, 0x1d1f23, 0x55504a, 0x8b7f6a, 0x39424e, 0x2f2a28, 0x5b6b7d], r), skin, hair], part: style + wear * 8, s: (female ? .90 : .96) + r() * .11 };
}

// one figure that is steered on its own: the player seen from outside, somebody with a task
export class Actor {
  constructor(folk, col = [0xb7272c, 0x262b33, 0xe0b394, 0x2b1d14], part = HAIR.short + 8 * (WEAR.backpack + WEAR.hood)) { this.mesh = folk.group(1); this.mesh.setMatrixAt(0, new THREE.Matrix4()); this.a = this.mesh.geometry.attributes; this.look = folk.mat; this.ghost = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); this.a.aD.array[0] = part; this.a.aC.array.set(col); this.now = this.old = 0; this.mix = 0; this.phase = this.step = this.head = 0; }
  dress(col, part) { this.a.aC.array.set(col); this.a.aD.array[0] = part; this.a.aC.needsUpdate = this.a.aD.needsUpdate = true; }
  pose(p) { if (p === this.now) return; this.old = this.now; this.now = p; this.mix = 1; }                                  // moves over within a quarter of a second
  update(dt) { this.mix = Math.max(0, this.mix - dt * 5); const { aW, aV } = this.a, k = this.mix * this.mix * (3 - 2 * this.mix); aW.array.set([this.phase, this.step, this.now, this.lit || 0]); aV.array.set([this.old, k, 0, this.head]); aW.needsUpdate = aV.needsUpdate = true; }
}
