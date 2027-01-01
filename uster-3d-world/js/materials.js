// Shared textures and the two big procedural materials: ground and facades.
import * as THREE from 'three';
import { CLOUD, AIR } from './air.js';
import { DET, DETAIL } from './detail.js';

export const U = { night: { value: 0 }, time: { value: 0 }, noise: { value: null }, wind: { value: .8 } };

// Where a point of the map finds its photo and ground masks. The nearest map pieces are sharp layers of array textures,
// tIdx says which layer holds which piece (photo, mask; 255 = not loaded); tOver covers the whole map, tFar the hills around it.
export const G = { tIdx: { value: null }, tOver: { value: null }, tFar: { value: null }, tPhoto: { value: null }, tMa: { value: null }, tMb: { value: null }, uMap: { value: new THREE.Vector4() }, uChunk: { value: 512 }, uSoft: { value: 3.4 }, uDetail: { value: 190 }, uGrain: { value: 150 }, uLake: { value: -1e9 } };      // uLake: height of the lake's surface; uGrain: how far the fine structure of surfaces is drawn
export const LOOKUP = `uniform sampler2D tIdx,tOver,tFar;uniform highp sampler2DArray tPhoto,tMa,tMb;uniform vec4 uMap;uniform float uChunk,uSoft,uDetail,uGrain,uLake;
float inMap(vec2 p){vec2 q=(p-uMap.xy)/uMap.zw;return step(0.,q.x)*step(q.x,1.)*step(0.,q.y)*step(q.y,1.);}
vec2 layersAt(vec2 p){return inMap(p)<.5?vec2(255.):floor(texelFetch(tIdx,ivec2(clamp((p-uMap.xy)/uChunk,vec2(0.),uMap.zw/uChunk-.01)),0).rg*255.+.5);}
vec2 chunkUv(vec2 p){return fract((p-uMap.xy)/uChunk);}
vec2 maskUv(vec2 p){return (chunkUv(p)*1016.+4.)/1024.;}
vec3 lin(vec3 c){return pow(c,vec3(2.2));}
vec3 softAt(vec2 p){return lin(textureLod(tOver,clamp((p-uMap.xy)/uMap.zw,.002,.998),uSoft).rgb);}
`;
// colour of a meadow from the photo there and two noise pictures (one repeats every 77 m, the other every 9 m); the tufts of grass in nature.js use it too
export const MEADOW = `vec3 meadow(vec3 c,vec4 nl,vec4 nm){vec3 g=mix(c*vec3(.85,1.16,.62),vec3(.052,.098,.020),.55)*(.74+.52*nm.g);return mix(g,g*vec3(1.45,1.18,.72),smoothstep(.55,.85,nl.b)*.45);}\n`;
// gradients are always explicit: the lookup jumps from chunk to chunk, automatic ones would draw a line there
const PHOTO = `vec3 photoAt(vec2 p,float l){vec2 a=dFdx(p),b=dFdy(p);
  if(inMap(p)<.5)return lin(textureGrad(tFar,p/16000.+.5,a/16000.,b/16000.).rgb);
  return l>250.?lin(textureGrad(tOver,(p-uMap.xy)/uMap.zw,a/uMap.zw,b/uMap.zw).rgb):lin(textureGrad(tPhoto,vec3(chunkUv(p),l),a/uChunk,b/uChunk).rgb);}
`;

export function makeNoise(aniso = 8) {
  const n = 256, d = new Uint8Array(n * n * 4);
  const grid = (f, seed) => {
    const r = new Float32Array(f * f); let s = seed;
    for (let i = 0; i < r.length; i++) { s = (s * 16807) % 2147483647; r[i] = s / 2147483647; }
    return (x, y) => {
      const X = x * f / n, Y = y * f / n, i = X | 0, j = Y | 0; let u = X - i, v = Y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
      const a = r[j % f * f + i % f], b = r[j % f * f + (i + 1) % f], c = r[(j + 1) % f * f + i % f], e = r[(j + 1) % f * f + (i + 1) % f];
      return a + (b - a) * u + (c - a) * v + (a - b - c + e) * u * v;
    };
  };
  const fbm = s => { const g = [4, 8, 16, 32, 64, 128].map((f, i) => grid(f, s + i * 77)); return (x, y) => g.reduce((a, k, i) => a + k(x, y) / 2 ** (i + 1), 0) / .984; };
  const a = fbm(11), b = fbm(977), c = grid(256, 4242), e = grid(64, 31337);
  for (let y = 0, o = 0; y < n; y++) for (let x = 0; x < n; x++) {
    d[o++] = c(x, y) * 255; d[o++] = THREE.MathUtils.clamp((a(x, y) - .5) * 1.9 + .5, 0, 1) * 255;
    d[o++] = THREE.MathUtils.clamp((b(x, y) - .5) * 1.9 + .5, 0, 1) * 255; d[o++] = e(x, y) * 255;
  }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return U.noise.value = t;
}

// direction of a face out of the fourth number of the corners of the town, put there by chunk-worker.js
const NORMAL = 'float w_=aP.w+32768.;vec2 o_=vec2(floor(w_/256.),mod(w_,256.))/127.-1.;vec3 objectNormal=vec3(o_.x,1.-abs(o_.x)-abs(o_.y),o_.y);if(objectNormal.y<0.)objectNormal.xz=(1.-abs(objectNormal.zx))*vec2(o_.x<0.?-1.:1.,o_.y<0.?-1.:1.);objectNormal=normalize(objectNormal);';
const patch = (m, key, uniforms, vHead, vMain, fHead, blocks) => {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uNight: U.night, uTime: U.time, tNoise: U.noise }, uniforms);
    s.vertexShader = vHead + (vHead.includes(' aP') ? s.vertexShader.replace('#include <beginnormal_vertex>', NORMAL) : s.vertexShader).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vMain);
    let f = 'uniform float uNight,uTime;uniform sampler2D tNoise;\n' + fHead + '\n' + s.fragmentShader;
    for (const [k, v] of Object.entries(blocks)) f = f.replace(`#include <${k}>`, `#include <${k}>\n${v}`);
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => key; return m;
};
const HASH = `float h1(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float box1(float x,float a,float b,float w){return smoothstep(a-w,a+w,x)*(1.-smoothstep(b-w,b+w,x));}
`;

export function groundMaterial(mirror = true) {            // mirror: the picture pipeline reads reflections from the alpha channel; without a pipeline the page would shine through
  const m = new THREE.MeshStandardMaterial({ roughness: 1 });
  return patch(m, 'ground', { ...G, ...DET }, 'attribute float aD;varying float vD;varying vec3 vW;\n', 'vD=aD;vW=(modelMatrix*vec4(transformed,1.)).xyz;', HASH + LOOKUP + PHOTO + DETAIL + MEADOW + `
varying vec3 vW;varying float vD;float gR,gA,gDeep=1.;vec3 gN;
#define SHADE_K gDeep
#define N_(k) textureGrad(tNoise,p*k,px_*k,py_*k)
#define D_(l,k) det(l,p,px_,py_,k)
float rings(vec2 p,float t){float s=0.;for(int i=0;i<2;i++){p=p*1.31+vec2(3.7,1.9);vec2 c=floor(p);float r=h1(c+float(i)*7.),a=fract(t*1.4+r);vec2 f=fract(p)-.5-(vec2(r,fract(r*17.))-.5)*.5;float d=length(f);s+=sin((d-a*.45)*60.)*smoothstep(.09,0.,abs(d-a*.45))*(1.-a);}return s;}`, {
    color_fragment: `
    vec2 p=vW.xz,lay=layersAt(p),px_=dFdx(p),py_=dFdy(p);float dc=distance(vW,cameraPosition),det_=step(lay.y,250.)*(1.-smoothstep(uDetail*.7,uDetail,dc)),wet=uCl[1].w;
    vec3 base=photoAt(p,lay.x);gR=1.;gA=0.;gN=vec3(0.);diffuseColor.rgb=base*.82*(1.-.3*wet);
    if(det_>0.){
    vec4 A=vec4(-4.);vec3 B=vec3(-4.);                                    // distances in metres: A road, pavement, water; B rail bed, building, other paved ground
    vec2 ga=px_*(.9922/uChunk),gb=py_*(.9922/uChunk);vec3 m=vec3(maskUv(p),lay.y);A=(textureGrad(tMa,m,ga,gb)*255.-128.)/32.;B=vec3(A.a,(textureGrad(tMb,m,ga,gb).rg*255.-128.)/32.);
    if(vD>.5){A.b=B.x=-4.;A.g=max(A.g,-A.r);}                              // on a bridge the stream or the railway is below; what is not road is pavement
    vec2 fw=abs(px_)+abs(py_);float px=max(fw.x,fw.y)*.7+.012;
    float near=1.-smoothstep(30.,150.,dc),nd=1.-smoothstep(uGrain*.2,uGrain,dc);vec4 nm=N_(.11),nl=N_(.013),nf=vec4(.5);if(near>0.&&B.r>-1.)nf=N_(.9);
    vec3 photo=base*.82;
    // what is here: each surface picture is only read where its surface can be seen (none has the value of its mean)
    const vec4 none=vec4(0.,0.,.5,.5);float hard=smoothstep(-px,px,B.b),wk=smoothstep(-px,px,A.g),rd=smoothstep(-px,px,A.r),open0=(1.-hard)*(1.-wk)*(1.-rd);
    if(near>0.&&open0>0.)base=mix(base,softAt(p),near*.7);
    // meadow and soil
    vec4 tu=none,t2=none;if(nd>0.&&open0>0.){tu=D_(3.,.83);t2=D_(3.,.27);}float bare=smoothstep(.68,.86,nl.g*.6+nm.b*.45);
    vec3 green=meadow(base,nl,nm)*mix(1.,.34+1.45*tu.a*(.55+.9*t2.a),nd);green=mix(green,vec3(.115,.088,.058)*(.6+.8*tu.b),bare*.55*near);
    vec3 col=green;gN=vec3(tu.x+t2.x*.6,0.,tu.y+t2.y*.6)*.30*nd;gR=.97;
    // paved: asphalt in its own grain, two sizes so that it does not repeat
    vec4 as=none,a2=none,co=none;const mat2 ro_=mat2(.788,.616,-.616,.788);if(open0<1.&&nd>0.||wet>.01)as=D_(0.,1.15);if(open0<1.&&nd>0.){a2=det(0.,ro_*p,ro_*px_,ro_*py_,.43);a2.xy=a2.xy*ro_;}if(wk>0.&&rd<1.&&nd>0.)co=mix(none,D_(1.,.4),nd);
    float grain=mix(1.,(.25+1.5*as.a)*(.55+.9*a2.a),nd*.9);vec2 an=(as.xy*.34+a2.xy*.20)*nd*(1.-smoothstep(6.,40.,dc)*.6);
    // car parks, forecourts
    vec3 pave=vec3(.150,.147,.142)*grain*(.78+.44*nm.g)*(.88+.24*nl.g);col=mix(col,pave,hard);gN=mix(gN,vec3(an.x,0.,an.y)*.5,hard);gR=mix(gR,.88,hard);
    // pavements, asphalted like most in Switzerland, slightly lighter than the road
    vec3 walk=vec3(.168,.166,.162)*mix(grain,.5+co.a,.35)*(.82+.36*nm.b);
    float seam=smoothstep(.49,.5,abs(fract(nl.b*9.+nm.g*.2)-.5))*near;
    walk*=1.-.32*seam;col=mix(col,walk,wk);gN=mix(gN,vec3(an.x,0.,an.y)*.42,wk);gR=mix(gR,.9,wk);
    // railway ballast
    float bl=smoothstep(-px-.3,px+.3,B.r+(nf.r-.5)*.5);vec4 ba=none;if(bl>0.&&nd>0.&&rd<1.)ba=D_(4.,.55);
    vec3 stone=mix(vec3(.17,.135,.105),vec3(.33,.30,.27),ba.a)*(.25+1.5*ba.a)*(.75+.5*nm.g);
    col=mix(col,mix(vec3(.20,.17,.145),stone,nd),bl);gN=mix(gN,vec3(ba.x,0.,ba.y)*1.25*nd,bl);gR=mix(gR,.95,bl);
    // carriageway: patches with sealed edges, worn wheel tracks, oil in the middle of the lane, cracks and manhole covers
    float pe=nl.g-.62,pf=nm.b-.7,patchy=smoothstep(0.,.006,pe)*.20+smoothstep(0.,.008,pf)*.12,tar=(smoothstep(.012,0.,abs(pe))+smoothstep(.014,0.,abs(pf)))*near;
    float track=box1(A.r,.75,1.35,.22)+box1(A.r,2.1,2.7,.25);
    vec3 road=vec3(.082,.083,.087)*grain*(.80+.40*nm.g)*(1.-patchy)*(1.+.16*track-.20*box1(A.r,1.45,1.95,.3)*nm.b);road*=1.-.45*tar;
    float crack=(1.-smoothstep(.0,.0045,abs(nm.g-.5)))*smoothstep(.45,.7,nl.b)*near;road*=1.-.45*crack;
    vec2 mc=floor(p/19.),mo=(vec2(h1(mc),h1(mc+7.7))*.7+.15)*19.-(p-mc*19.);float ml=length(mo),man=step(.55,h1(mc+3.1))*step(1.1,A.r)*step(dc,60.);
    vec3 rn=vec3(an.x,0.,an.y)*(.62-.3*track);float rr=.84-.10*track-.1*tar;
    if(man>.5&&ml<.42){float ri=smoothstep(.40,.385,ml),lid=smoothstep(.325,.315,ml);vec2 g=abs(fract(mo*11.)-.5);float kn=smoothstep(.36,.30,max(g.x,g.y));road=mix(road,vec3(.05,.049,.048),ri);road=mix(road,vec3(.085,.080,.074)*(.5+.6*kn),lid);road*=1.-.7*smoothstep(.012,.0,abs(ml-.325));rr=mix(rr,.5,ri);rn=mix(rn,vec3((fract(mo.x*11.)-.5),0.,(fract(mo.y*11.)-.5))*(1.-kn)*.7,lid);}
    col=mix(col,road,rd);gR=mix(gR,rr,rd);gN=mix(gN,rn,rd);
    float kerb=box1(A.r,-.2,-.02,px)*wk,kj=smoothstep(.02,.0,abs(fract((p.x+p.y)*.71)-.5)*1.4-.004)*step(px,.05);col=mix(col,vec3(.27,.265,.255)*(.55+.9*co.a)*(1.-.5*kj),kerb*.92);gN=mix(gN,vec3(co.x,0.,co.y)*.4,kerb);
    float gut=box1(A.r,-.02,.3,px)*wk;col*=1.-.34*gut;col*=1.-.4*box1(A.r,-.045,.02,px)*wk;
    // wet ground: darker and smoother, water collects in the gutter and in hollows, drops make rings on it
    float open_=1.-smoothstep(-.3,.6,B.g),flat_=smoothstep(.95,.99,dot(normalize(vNormal),(viewMatrix*vec4(0.,1.,0.,0.)).xyz)),paved=max(max(rd,wk),hard);
    if(wet>.01){float w=wet*open_,soak=mix(.45,1.,paved)*(1.-bl*.4);col*=1.-.52*w*soak;gR=mix(gR,mix(gR*.8,.33,paved),w);
      float hollow=nl.g*.35+nm.b*.38+nm.g*.27+.16*box1(A.r,-.02,.7,.25)*wk+.10*bare*(1.-paved),pud=smoothstep(.70-.20*w,.735-.17*w,hollow+(as.b-.5)*.05)*w*flat_*mix(.35,1.,paved)*(1.-bl)*(1.-kerb);
      gN*=1.-.55*w*paved;col=mix(col,col*.52,pud);gR=mix(gR,.035,pud);vec2 rp=vec2(0.);if(uCl[1].w>.55&&dc<26.){float e=.03,r0=rings(p*2.6,uTime);rp=vec2(rings((p+vec2(e,0.))*2.6,uTime)-r0,rings((p+vec2(0.,e))*2.6,uTime)-r0)*.22*(1.-dc/26.)*smoothstep(.55,.95,wet);}
      gN=mix(gN,vec3(rp.x,0.,rp.y),pud);gA=max(pud,w*paved*.42);}
    // water
    float wa=smoothstep(-.1,.1,A.b)*(1.-rd);
    if(wa>0.){vec2 wv=textureGrad(tNoise,p*.05+vec2(uTime*.012,uTime*.008),px_*.05,py_*.05).gb-textureGrad(tNoise,p*.07-vec2(uTime*.01,0.),px_*.07,py_*.07).bg+(textureGrad(tNoise,p*.31+vec2(uTime*.05,-uTime*.03),px_*.31,py_*.31).gb-.5)*.4;
    float depth=smoothstep(0.,1.6,A.b);col=mix(col,mix(vec3(.060,.062,.040),vec3(.010,.024,.022),depth),wa);gR=mix(gR,.05,wa);gN=mix(gN,vec3(wv.x,0.,wv.y)*.30,wa);gA=max(gA,wa);}
    // jetties: boards of 14 cm across the way
    if(vD>1.5){float an_=(vD-2.)*3.14159265;vec2 al=vec2(cos(an_),sin(an_)),ac_=vec2(-al.y,al.x);float s=dot(p,ac_)/.14,bo=floor(s),fr=fract(s),fw_=clamp(px*7.,.04,.5);vec2 q=vec2(dot(p,al),s*.14),qx=vec2(dot(px_,al),dot(px_,ac_)),qy=vec2(dot(py_,al),dot(py_,ac_));vec4 gr=det(6.,q,qx,qy,.7);
      col=mix(vec3(.25,.22,.18),vec3(.32,.265,.195),h1(vec2(bo,7.)))*(.72+.45*h1(vec2(bo,3.)))*mix(1.,.45+1.1*gr.a,near)*(.85+.3*nm.g)*mix(.25,1.,smoothstep(0.,fw_,min(fr,1.-fr)));col*=1.-.4*wet;gR=.85-.35*wet;gN=vec3(gr.x*al.x,0.,gr.x*al.y)*.4*near;gA=wet*.2;}
    // contact shade next to buildings
    float ao=mix(.62,1.,smoothstep(0.,2.2,-B.g));ao=mix(ao,.82,smoothstep(.2,2.,B.g));                                  // open ground under a roof
    float far=1.-smoothstep(8.,70.,dc);diffuseColor.rgb=mix(diffuseColor.rgb,mix(col,col*.16+photo*.84*(1.-.4*wet),(1.-wa)*(1.-far*.8))*ao,det_);gR=mix(1.,gR,det_);gN*=det_;gA*=det_;}
    // the bed of the lake, seen through water that takes away more light with every metre; a wet strip and small waves where it meets the land. gDeep: shadows on the bed are lost in deep water
    float dl=uLake-vW.y;if(dl>-.35&&vD<.5&&(dl>2.||inMap(p)>.5)){
      vec4 b1=N_(.06),b2=N_(.37);vec3 bed=mix(vec3(.30,.265,.19),vec3(.17,.16,.115),b1.g)*(.7+.6*b2.b);bed=mix(bed,vec3(.050,.068,.022)*(.5+b2.g),smoothstep(.50,.70,b1.b)*smoothstep(.5,1.5,dl)*.85);
      float cn=1.-smoothstep(14.,50.,dc);if(cn>0.&&dl<2.5){float c1=textureGrad(tNoise,p*.31+vec2(uTime*.021,uTime*.013),px_*.31,py_*.31).g-textureGrad(tNoise,p*.29-vec2(uTime*.017,uTime*.024)+.4,px_*.29,py_*.29).g;bed*=1.+cn*.42*(pow(1.-min(abs(c1)*2.2,1.),3.)-.25)*smoothstep(.05,.5,dl);}
      vec3 dv=normalize(vW-cameraPosition);vec3 ex=exp(-vec3(.85,.52,.80)*max(dl,0.)*(1.+1./sqrt(1.-(1.-dv.y*dv.y)*.5653)));vec3 lk=mix(vec3(.017,.036,.024),bed,ex);
      gDeep=exp(-max(dl-.4,0.)*.7);float un=smoothstep(-.015,.03,dl),foam=smoothstep(.03,0.,abs(dl-.03-.025*sin(uTime*.8+b1.g*17.)))*(.35+.65*b2.g)*(1.-smoothstep(20.,90.,dc));
      diffuseColor.rgb=mix(diffuseColor.rgb*(1.-.42*smoothstep(-.3,-.03,dl)),lk,un)+foam*vec3(.16,.17,.16);gR=mix(gR,.95,un);gN*=1.-un;gA*=1.-un;}`,
    roughnessmap_fragment: 'roughnessFactor=gR;',
    normal_fragment_maps: 'normal=normalize(normal+(viewMatrix*vec4(gN,0.)).xyz);',
    opaque_fragment: mirror ? 'float fr_=pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),5.);gl_FragColor.a=1.-gA*clamp(.035+.95*fr_,0.,.92);' : ''      // how much of a mirror it is, read by post.js
  });
}

// Facades measured from street images, see tools/build_facades.py. tFac: 64 numbers per wall, two in a texel, 16 walls in a row; below them which panes of a photo are nearest, every 10 cm; tPic: the photos. uPics: 1 when they are loaded, first row of these numbers, height of the photos in pixels (the texture itself can be smaller)
export const FAC = { tFac: { value: null }, tPic: { value: null }, uPics: { value: new THREE.Vector3() }, uPost: { value: Array.from({ length: 15 }, () => new THREE.Vector4()) } };      // uPost: where the posters lie on that picture
const TABLE = `uniform highp usampler2D tFac;uniform sampler2D tPic;uniform vec3 uPics;
ivec4 fac(int r,int k){ivec2 p=ivec2((r&15)*32+k*2,r>>4);return ivec4(texelFetch(tFac,p,0).rg,texelFetch(tFac,p+ivec2(1,0),0).rg);}
float two(int a,int b){return float(a+b*256)*.01;}
float edge(int first,int n,vec2 p,out vec4 r,out int w){int i=first+n-1;ivec4 a=fac(i>>3,(i&7)*2),b=fac(i>>3,(i&7)*2+1);int l=a.x+a.y*256,h=b.x+b.y*256;w=l/4000+h/4000*16;r=vec4(float(l%4000)*.01,two(a.z,a.w),float(h%4000)*.01,two(b.z,b.w));return n>0?min(min(p.x-r.x,r.z-p.x),min(p.y-r.y,r.w-p.y)):-9.;}
// the pane of a photo nearest to p (metres from the left and from the level of the house): distance to its edge, positive inside, its number, its corners and the number of the window it belongs to, 255 for a shop. The picture names the two nearest every 10 cm, where they are exactly follows from the list
float pane_(int first,ivec4 m,vec2 q,vec2 p,out int id,out vec4 r,out int w){int w2;ivec2 t=ivec2(texelFetch(tFac,m.xy+clamp(ivec2(floor(q*10.)),ivec2(0),m.zw-1),0).rg);vec4 r2;float a=edge(first,t.x,p,r,w),b=edge(first,t.y,p,r2,w2);id=t.x;if(b>a){r=r2;w=w2;id=t.y;a=b;}return a;}
`;

export function facadeMaterial() {                         // this one and the roofs are for the Town in town.js only: many pieces in one drawing, each with its own batchingMatrix
  const m = new THREE.MeshStandardMaterial({ roughness: .9 });
  return patch(m, 'facade', { ...DET, ...FAC }, `attribute vec4 aP,aF,aS;varying vec4 vF;varying vec4 vS;varying float vK;varying vec3 vW,vWN;\n`,
    'vF=aF*.01;vS=aS;vK=aS.z*.04;vW=(modelMatrix*batchingMatrix*vec4(transformed,1.)).xyz;vWN=objectNormal;', HASH + DETAIL + TABLE + `
varying vec4 vF,vS;varying float vK;varying vec3 vW,vWN;float fR,gSun=1.,gGl=0.;vec3 fE;vec2 fN;
#define SUN_K gSun
vec3 plaster(float t){
  if(t<.22)return vec3(.80,.78,.73);if(t<.38)return vec3(.76,.70,.58);if(t<.5)return vec3(.74,.64,.44);if(t<.6)return vec3(.62,.61,.58);
  if(t<.69)return vec3(.72,.58,.46);if(t<.77)return vec3(.58,.62,.60);if(t<.85)return vec3(.66,.46,.36);if(t<.93)return vec3(.70,.70,.68);return vec3(.45,.48,.52);}
vec3 accent(float t){return t<.3?vec3(.09,.17,.11):t<.5?vec3(.22,.12,.07):t<.68?vec3(.25,.27,.28):t<.84?vec3(.34,.08,.06):vec3(.12,.19,.28);}`, {
    color_fragment: `
    // length and height of the wall and of a storey are the same at every pixel, but arrive with tiny errors. Back to whole centimetres, or the pixels do not agree on the number of windows and the facade flickers
    float U_=vF.x,V_=vF.y,W_=floor(vF.z*100.+.5)/100.,H_=floor(vF.w*100.+.5)/100.;int kind=int(vS.x+.5),st=kind&7,row=int(vS.y+.5)+int(vS.w+.5)*256;float seed=floor(vS.y+.5)/255.,shop=(kind&8)!=0?1.:0.,tone=floor(vS.w+.5)/255.;
    bool me=(kind&16)!=0,low=false;ivec4 f0,f1,f2,f3,f6,f7,f9;float gh=3.32,nc=0.,gu=0.,gw=2.9;vec3 trim=vec3(-1.);      // me: measured. f0 wall and flags, f1 ground floor and its height, f2 shutters and their width, f3 frames and panes, 16 more with thin bars across; gh: height of a shop front
    if(me){f0=fac(row,0);f1=fac(row,1);f2=fac(row,2);f3=fac(row,3);f6=fac(row,6);f7=fac(row,7);f9=fac(row,9);st=f9.y;seed=fract(float(row)*.61803);tone=fract(float(row)*.7549);shop=f7.w==2?1.:0.;gh=f1.w>0&&shop>.5?float(f1.w)*.05:3.32;}
    vec2 aa=vec2(fwidth(U_),fwidth(V_))*.75+.004;
    vec2 tp=vec2(U_,V_);vec2 dx_=dFdx(tp),dy_=dFdy(tp);float dc_=distance(vW,cameraPosition),near_=1.-smoothstep(18.,75.,dc_),wet=uCl[1].w;vec3 tn_=normalize(cross(vec3(0.,1.,0.),vWN)),vd_=normalize(vW-cameraPosition),rd=vec3(dot(vd_,tn_),vd_.y,max(-dot(vd_,vWN),.06)),sd=vec3(dot(uCl[0].xyz,tn_),uCl[0].y,max(dot(uCl[0].xyz,vWN),.02));vec4 n1=texture2D(tNoise,tp*.6+seed),n2=texture2D(tNoise,vec2(U_*.09,V_*.035)+seed*3.);
    vec3 wall=plaster(tone);fR=.93;fE=vec3(0.);fN=vec2(0.);
    float fh=max(floor(vK*25.+.5)/25.,2.2),bay=st==0?2.75:st==1?3.3:st==2?2.1:st==3?4.2:st==4?4.6:st==6?4.5:3.;
    float pw=0.,ph=0.,sill=0.;
    if(st==0){pw=1.05;ph=1.38;sill=.95;}else if(st==1){pw=1.95+.7*step(.5,seed);ph=1.75;sill=.62;}
    else if(st==2){pw=bay-.16;ph=1.95;sill=.85;wall=mix(vec3(.62,.62,.6),wall,.45);}
    else if(st==3){pw=2.6;ph=1.;sill=1.75;wall=mix(vec3(.52,.55,.57),wall*.8,step(.6,tone));}
    else if(st==4){pw=1.05;ph=4.4;sill=2.2;wall=vec3(.74,.70,.62);}
    else if(st==5){wall=mix(vec3(.30,.20,.12),vec3(.62,.60,.56),step(.45,tone));}
    else if(st==6){pw=.75;ph=1.2;sill=1.5;wall=vec3(.52,.47,.39);}
    else if(st==7)wall=vec3(.42,.29,.18);      // the restaurant at the lake: timber and glass from floor to ceiling
    if(me){wall=vec3(f0.rgb)/255.;if(f1.w>0)wall=mix(wall,vec3(f1.rgb)/255.,1.-smoothstep(-aa.y,aa.y,V_-float(f1.w)*.05));}
    else if(st<3){float q=clamp((fh-.35)/2.6,.8,1.35);ph*=q;sill*=q;}
    vec4 dt=vec4(0.,0.,.5,.5);if(near_>0.)dt=st==5||st==7?det(6.,tp,dx_,dy_,.5):st==6?det(5.,tp,dx_,dy_,.45):det(st==2||st==3?1.:2.,tp,dx_,dy_,st<2?1.1:.5);fN=dt.xy*near_*(st==6?1.1:st==5?.8:st<2?.34:.2);
    if(st==5||st==7)wall*=mix(1.,.35+1.3*dt.a,near_);else if(st==6)wall*=mix(1.,.30+1.4*dt.a,near_);else if(st==3){wall*=mix(1.,.90+.20*dt.a,near_);fN*=.4;}else wall*=mix(1.,.72+.56*dt.a,near_);
    if(st==3){wall*=.86+.14*smoothstep(-.4,.4,sin(U_*31.4))*step(aa.x,.08)+.07*step(.08,aa.x);if(aa.x<.08)fN.x+=cos(U_*31.4)*.5*(1.-aa.x*12.);}
    float rest=st==7?1.:0.,isShop=max(shop,rest)*step(V_,gh+.03)*step(st==4?1.:0.,.5);
    float nb=max(1.,floor((W_-.5)/bay)),bw=W_/nb;
    float bi=floor(U_/bw),fi=floor(V_/fh);float x=U_-(bi+.5)*bw,y=V_-fi*fh;
    float floors=floor((H_+.25)/fh);
    float has=step(1.7,W_)*step(fi+.5,floors)*step(.05,pw)*step(0.,V_);
    if(st==4)has=step(V_,H_-1.5)*step(3.5,W_)*step(fi,.5);
    float r1=h1(vec2(bi+seed*91.,fi+tone*57.));
    if(me){ivec4 f4=fac(row,4),f5=fac(row,5);float y0=two(f5.x,f5.y),dy=two(f5.z,f5.w);pw=float(f6.x)*.02;ph=float(f6.y)*.02;sill=min(max(dy-ph-.35,.1),.95);bw=max(two(f4.z,f4.w),.5);float u0=two(f4.x,f4.y),n=float(f6.w);
      fh=max(dy,2.);fi=floor((V_-y0+sill)/fh);if(fi>=0.&&f6.z>0){if(((f9.w>>int(min(fi,7.)))&1)!=0)u0+=bw*.5;bi=floor((U_-u0)/bw+.5);x=U_-u0-bi*bw;y=V_-y0+sill-fi*fh;int b=int(mod(bi,16.)),q=int(min(fi,7.));ivec4 mk=fac(row,10+q/2);int w_=(q&1)==0?mk.x+mk.y*256:mk.z+mk.w*256;has=bi>=0.&&bi<n&&fi<float(f6.z)&&((w_>>b)&1)!=0?1.:0.;}
      else{low=true;ivec4 f8=fac(row,8);gu=two(f8.x,f8.y);gw=max(two(f8.z,f8.w),.5);nc=float(f9.x);bw=gw;pw=float(f7.x)*.02;ph=float(f7.y)*.02;sill=float(f7.z)*.02;fh=max(y0-min(max(dy-float(f6.y)*.02-.35,.1),.95),sill+ph+.3);fi=0.;bi=floor((U_-gu)/gw+.5);x=U_-gu-bi*gw;y=V_;has=f7.w==1&&bi>=0.&&bi<nc&&V_>0.?1.:0.;}
      r1=h1(vec2(bi+seed*91.,fi+tone*57.));trim=vec3(f3.rgb)/255.;}
    else if(st==0||st==6)has*=step(.06+.2*step(W_,7.),r1);
    // plaster: streaks, stains, base course
    wall*=(.95+.07*n1.g+.03*n1.r)*(.93+.11*n2.g);wall*=mix(.70,1.,smoothstep(0.,1.1,V_+.5*n2.b));{vec4 n3=texture2D(tNoise,vec2(U_*.55,V_*.022)+seed*7.);wall*=1.-(me?.09:.26)*smoothstep(.52,.85,n3.g)*smoothstep(H_-6.,H_,V_)*step(seed,.7);wall*=1.-(me?.12:.30)*wet*smoothstep(.35,.75,n3.b+.4*smoothstep(2.5,0.,V_));}wall*=mix(me?.94:.86,1.,smoothstep(H_,H_-.7,V_));
    if(st<3&&!me)wall=mix(wall,vec3(.36,.35,.33)*(.8+.4*n1.g),1.-smoothstep(.42,.42+aa.y,V_));
    vec3 col=wall;
    // zinc downpipe near one corner
    if(me?(f0.w&4)!=0:(st<2||st==6)&&W_>6.&&H_>4.&&seed<.75){float px_=(U_-W_+.42)/.055;if(abs(px_)<1.){col=vec3(.40,.42,.43)*(.8+.3*n1.g)*(1.-.35*step(.96,fract(V_*.37)));fN=vec2(px_*1.1,0.);fR=.45;}else if(px_>-3.2&&px_<-1.)col*=.8;}
    ivec2 wh=ivec2(0);vec2 q=vec2(0.);if(me&&uPics.x>.5){ivec4 pz=fac(row,15);wh=ivec2(pz.x+pz.y*256,pz.z+pz.w*256);q=vec2(W_-U_,float(wh.y)*.025-V_+float(f9.z)*.05);}
    float pb=float(wh.y)*.025-q.y,foot=step(float(f9.z),40.);if(wh.x>0&&q.y>0.&&pb>-9.*foot){ivec4 po=fac(row,14);ivec2 o=ivec2(po.x+po.y*256,po.z+po.w*256);vec2 sz=vec2(2048.,uPics.z);      // a photo of 40 pixels per metre; gaps in it were filled when it was made. pb: height above its lower edge; where it begins close to the ground (foot), its lowest row goes on down to the street
      vec3 pic=pow(textureGrad(tPic,(vec2(o)+clamp(q*40.,vec2(1.),vec2(wh)-1.))/sz,vec2(-dx_.x,-dx_.y)*40./sz,vec2(-dy_.x,-dy_.y)*40./sz).rgb,vec3(2.2));int id,win_;vec4 pr;ivec4 pf=fac(row,13);float gl=pane_(pf.x+pf.y*256,ivec4(o/4+ivec2(0,int(uPics.y)),wh/4),q,vec2(q.x,V_),id,pr,win_),shopw=win_==255?1.:0.;gl=smoothstep(-aa.x-.008,aa.x+.008,gl);vec2 wn=vec2(float(win_),floor(seed*97.));float lit=step(.52,h1(wn*vec2(3.1,7.7)+seed*13.));
      pic*=mix(1.,.80+.40*dt.a,near_)*(1.-.28*wet);float in_=smoothstep(0.,.35,q.y)*max(foot,smoothstep(0.,.3,pb));col=mix(wall,sqrt(pic/1.1),in_);fR=mix(fR,.9,in_);
      float ty=((rd.y>0.?fh-.15:0.)-y)/(abs(rd.y)<1e-4?1e-4:rd.y),tz=3.4/rd.z,tm=min(tz,max(ty,0.));vec3 room=mix(vec3(.55,.5,.43),vec3(.42,.46,.5),h1(wn+2.))*(tm==tz?.8:rd.y>0.?1.1:.42)*mix(1.,.35,clamp(tm*rd.z/3.4,0.,1.));
      float rim=smoothstep(0.,.16,pr.w-V_)*smoothstep(0.,.1,q.x-pr.x);vec3 glass=mix(room*.34*(.35+.65*rim),col*.85,shopw)+vec3(.075,.098,.125)*(1.-uNight)*(.6+.8*n2.g)*(1.-.6*shopw);fE=gl*uNight*mix(lit*mix(vec3(1.,.66,.34),vec3(.95,.85,.7),h1(wn+5.))*room*2.,col*vec3(.95,.84,.68)*.8,shopw);
      col=mix(col,glass,gl);fR=mix(fR,.045,gl);gGl=gl*(1.-.4*shopw);gSun=mix(1.,.55,gl);fN*=mix(1.,.6,in_)*(1.-gl);if(gl>.5)fN=(vec2(h1(vec2(float(id),seed)),h1(vec2(seed,float(id))))-.5)*.035;
    }else if(isShop>.5&&W_>2.2&&(!me||(U_>gu&&U_<gu+nc*gw))){
      float sn=max(1.,floor(W_/2.9)),sw=me?gw:W_/sn,sx=fract((U_-(me?gu:0.))/sw)*sw,lo=me?float(f7.z)*.02:.28;
      float gl=box1(sx,.09,sw-.09,aa.x)*box1(V_,lo,gh-.6,aa.y);
      vec3 fr=rest>.5?vec3(.055,.05,.045):mix(vec3(.05),vec3(.35),step(.5,seed));if(me)fr=V_<lo-.06?wall:trim;col=mix(fr,wall,step(gh,V_));
      // display plinth close to the glass, lit back wall with shelves, floor and ceiling
      float tb=5./rd.z,tc=rd.y>0.?(2.95-V_)/rd.y:V_/max(-rd.y,1e-4);float ts=min(tb,tc);vec3 hp=vec3(U_,V_,0.)+rd*ts;
      vec3 back=rest>.5?vec3(.50,.36,.23):mix(vec3(.42,.36,.29),vec3(.38,.41,.43),step(.5,fract(seed*5.)));float shelf=step(.12,fract(hp.y*1.9))*step(.05,fract(hp.x*.55));
      float hv=rest>.5?.4:h1(vec2(floor(U_/sw)+3.,seed*31.)),it=h1(vec2(floor(hp.x*3.),floor(hp.y*1.9)+seed*40.));vec3 goods=mix(back*.45,mix(vec3(.44,.36,.30),vec3(.34,.40,.42),h1(vec2(it,3.))),step(.35,it));      // what is in this window: shelves, a plain room with pictures on the wall, a frosted band, or the blind is down
      float pic=box1(fract(hp.x*.42),.25,.75,.004)*box1(hp.y,1.25,2.05,.01)*step(.4,h1(vec2(floor(hp.x*.42),seed*9.)));
      vec3 inside_=tb<tc?(hv<.26?mix(back*.6,mix(back,goods,.6*step(fract(hp.y*1.9),.25+.6*it)),shelf):mix(back,back*vec3(.55,.62,.66),pic)):rd.y>0.?vec3(.5)*(.7+1.6*step(.86,fract(hp.z*.8))):vec3(.25,.24,.225);
      inside_*=mix(.8,.38,clamp(hp.z/5.,0.,1.));float t0=.55/rd.z;vec2 d0=vec2(U_,V_)+rd.xy*t0;float dm=h1(vec2(floor(d0.x*.8),seed*7.));
      if(rest<.5&&d0.y<.35+.75*dm*step(.3,dm)&&fract(d0.x*.8)>.12&&fract(d0.x*.8)<.88)inside_=mix(vec3(.45,.42,.38),vec3(.32,.27,.24),h1(vec2(floor(d0.x*.8),5.)))*.6;
      if(rest>.5){vec2 q=vec2(U_,V_)+rd.xy/rd.z*1.3;float c=(fract(q.x*.4)-.5)*2.5,night_=uNight;      // tables with chairs behind the glass, lamps above them
        inside_=mix(inside_*(1.45-.3*night_),vec3(.13,.085,.05),max(box1(abs(c),-.1,.72,.01)*box1(q.y,.70,.77,.008),max(box1(abs(c),-.1,.04,.006)*box1(q.y,.03,.72,.01),box1(abs(c),.86,.91,.006)*box1(q.y,.03,.95,.01)+box1(abs(c),.62,.9,.01)*box1(q.y,.42,.47,.008))));
        float la=length(vec2(c,(q.y-1.95)*1.5));inside_=mix(inside_,vec3(1.,.82,.55)*(.9+1.2*night_),smoothstep(.17,.14,la));inside_+=vec3(.20,.13,.06)*exp(-la*2.2)*(.5+night_);inside_=mix(inside_,vec3(.05),box1(c,-.006,.006,.004)*step(2.05,q.y));}
      float film=hv>.88?step(.5,V_):hv>.62?box1(V_,.28,1.55,aa.y)*.86:0.;inside_=mix(inside_,hv>.88?vec3(.50,.50,.48)*(.80+.20*step(.18,fract(V_*11.))*step(aa.y,.04)+.1*step(.04,aa.y)):vec3(.52,.55,.56),film);
      col=mix(col,inside_+vec3(.075,.098,.12)*(1.-uNight)*(1.-film),gl);fR=mix(.6,mix(.08,.4,film),gl);inside_=inside_*.9;fE=inside_*gl*mix(vec3(.42),vec3(.90,.80,.66),uNight)*(1.-.55*film);gGl=gl;fN*=1.-gl;gSun=mix(1.,.55,gl);
    }else if(has>.5){
      float hw=min(pw*.5,bw*.5-.12);float yy=y-sill;
      float win=box1(x,-hw,hw,aa.x)*box1(yy,0.,ph,aa.y),X0=x,Y0=yy;
      // the window sits deep in the wall: follow the view into the opening; where it meets the side first, that is what you see
      float deep=(st==2||st==3?.09:st==6?.42:st==4?.34:.17)*(1.-smoothstep(.022,.07,max(aa.x,aa.y))),side=0.;vec2 in_=vec2(x,yy);
      if(win>.01&&deep>.001){vec2 q=vec2(x,yy)+rd.xy/rd.z*deep;vec2 o=max(vec2(abs(q.x)-hw,max(-q.y,q.y-ph)),0.);if(max(o.x,o.y)>0.){side=1.;float ta=q.x!=x?((q.x>x?hw:-hw)-x)/(q.x-x):9.,tb=q.y!=yy?((q.y>yy?ph:0.)-yy)/(q.y-yy):9.,t=min(ta,tb);in_=vec2(x,yy)+(q-vec2(x,yy))*t;fN=ta<tb?vec2(q.x>x?-3.:3.,0.):vec2(0.,q.y>yy?-3.:3.);side=mix(.72,.50,t);if(ta>=tb&&q.y<yy)side=1.12;}
        else in_=q;vec2 sh=in_+sd.xy/sd.z*deep*(side>0.?.5:1.);gSun=mix(1.,smoothstep(-.02,.03,min(hw-abs(sh.x),min(ph-sh.y,sh.y+.25))),win);x=mix(x,in_.x,step(side,0.));yy=mix(yy,in_.y,step(side,0.));}
      else if(win<.5){float ov=.10,hx=abs(x+sd.x/sd.z*ov)-hw-.10,hy=yy+sd.y/sd.z*ov;float sl=step(hx,0.)*smoothstep(-.10,-.13,yy)*smoothstep(.06,.0,abs(hy+.10)-.07*sd.y/sd.z);gSun=1.-.8*sl*step(st>=2&&st!=4?1.:0.,.5);}      // shadow of the window sill
      if(st==4)win*=1.-step(ph-hw,yy)*step(hw*hw,x*x+(yy-ph+hw)*(yy-ph+hw));
      float surround=box1(x,-hw-.11,hw+.11,aa.x)*box1(yy,-.13,ph+.11,aa.y)*(1.-win);
      col=mix(col,st==1?wall*.8:vec3(.62,.60,.55)*(.9+.2*n1.g),surround*(me?((f0.w&2)!=0?1.:0.):st==2||st==3?0.:1.));
      float sb=me?float(f2.w)*.01:st==0&&bw>pw*2.05&&seed<.8?hw*.98:0.;if(sb>0.&&(!low||(f0.w&1)!=0)){
        float ax=abs(x)-hw-.13;float sh=box1(ax,0.,sb,aa.x)*box1(yy,-.02,ph+.02,aa.y);
        float slat=mix(.72,.5+.5*smoothstep(.15,.5,fract(yy*13.)),step(aa.y,.03));if(sh>.5&&aa.y<.03)fN=vec2(0.,(fract(yy*13.)-.4)*1.1);float rim=1.-box1(ax,.05,sb-.05,aa.x)*box1(yy,.05,ph-.05,aa.y);
        col=mix(col,(me?vec3(f2.rgb)/255./1.25:accent(fract(seed*7.3)))*mix(slat,1.1,rim)*1.25,sh);col*=1.-.4*box1(ax,sb,sb+.05,aa.x)*box1(yy,-.05,ph,aa.y);
      }
      float fw=st==2?.05:.075;
      float pane=box1(x,-hw+fw,hw-fw,aa.x)*box1(yy,fw,ph-fw,aa.y);
      if(me){int np_=f3.w&15;if(np_>1){float pc=pw/float(np_);pane*=1.-box1(abs(fract(x/pc+(np_%2==0?0.:.5)+.5)-.5)*pc,-.045,.045,aa.x);}if(f3.w>15){float rh=ph/max(2.,floor(ph/.46+.5));pane*=1.-.9*box1(abs(fract(yy/rh+.5)-.5)*rh,-.014,.014,aa.y);}}else if(st==0||(st==1&&pw>2.3))pane*=1.-box1(x,-.045,.045,aa.x);
      if(st==4)pane=win*(1.-.8*step(.88,max(fract(x*3.),fract(yy*2.))));
      vec3 frame=st==0?vec3(.72,.71,.68):st==1?(seed>.6?vec3(.13,.13,.14):vec3(.6)):vec3(.16,.17,.18);if(me)frame=trim;
      // room behind the glass: parallax box, curtains, some lights on
      float depth=3.4;float tz=depth/rd.z;float tx=((rd.x>0.?bw*.5:-bw*.5)-x)/(abs(rd.x)<1e-4?1e-4:rd.x);float ty=((rd.y>0.?fh-.15:0.)-y)/(abs(rd.y)<1e-4?1e-4:rd.y);
      float tm=min(tz,min(tx,ty));vec3 hit=vec3(x,y,0.)+rd*tm;
      vec3 room=mix(vec3(.55,.5,.43),vec3(.42,.46,.5),h1(vec2(r1,2.)));room*=tm==ty?(rd.y>0.?1.1:.42):tm==tz?.8:.62;
      if(tm==tz&&abs(hit.x+.3)<.5&&hit.y>1.1&&hit.y<1.8)room*=vec3(.5,.35,.3);
      room*=mix(1.,.35,clamp(hit.z/depth,0.,1.));
      float day=.34;float lit=step(.52,h1(vec2(bi*3.1+seed*13.,fi*7.7+tone*3.)));
      float cur=st<2?step(hw*(.45+.4*r1),abs(x))*step(.35,r1):0.;float blind=(st==1||st==2)?step(ph*(1.-.75*step(.68,r1)*fract(r1*17.)),yy):0.;
      vec3 glass=room*day+vec3(.075,.098,.125)*(1.-uNight)*(.6+.8*n2.g);glass=mix(glass,vec3(.42,.40,.37),cur*.75);
      glass=mix(glass,vec3(.5,.5,.48)*mix(.925,.75+.25*step(.3,fract(yy*14.)),step(aa.y,.025)),blind);
      if(st==4)glass=vec3(.05,.05,.07);
      float shade=smoothstep(0.,.16,ph-fw-yy)*smoothstep(0.,.1,x+hw-fw);
      vec3 rev=(st==0||st==4?vec3(.62,.60,.55):wall*.92)*side;col=mix(col,side>0.?rev:mix(frame*(.55+.45*shade),glass*(.35+.65*shade),pane),win);
      if(side>0.)pane=0.;else fN*=1.-win;fR=mix(fR,mix(side>0.?.9:.42,mix(.045,.6,max(blind*.8,0.)),pane),win);gGl=max(gGl,pane*win*(1.-blind));if(pane>.5&&side<=0.)fN=(vec2(h1(vec2(bi+step(0.,x)*.5,fi+seed)),h1(vec2(fi,bi+seed+step(0.,x))))-.5)*.035;
      fE+=pane*win*uNight*lit*(st==4?vec3(.6,.35,.15):mix(vec3(1.,.66,.34),vec3(.95,.85,.7),fract(r1*5.)))*(room*1.5+cur*.35)*(1.-.6*blind)*1.5;
      col*=1.-.30*box1(Y0,-.40,-.13,.07)*box1(X0,-hw-.1,hw+.1,aa.x);{float dr=texture2D(tNoise,vec2(X0*.42+bi*.37,.3+Y0*.01)).g;col*=1.-.20*smoothstep(.5,.9,dr)*box1(Y0,-1.3,-.13,.3)*box1(X0,-hw-.1,hw+.1,.05)*step(st>=2?1.:0.,.5);}
      if(st==1&&!me){float ln=box1(y,0.,.09,aa.y);col=mix(col,wall*.78,ln*(1.-win));}
    }
    if(st==5&&W_>2.2&&W_<7.5&&V_<2.25){float d=box1(U_,.25,W_-.25,aa.x)*box1(V_,-1.,2.12,aa.y);col=mix(col,vec3(.5,.5,.49)*(.85+.15*step(.08,fract(V_*3.2))),d);}
    diffuseColor.rgb=col*col*mix(1.25,1.,col.r);`,
    roughnessmap_fragment: 'roughnessFactor=mix(fR,fR*.75,uCl[1].w*.5);',
    normal_fragment_maps: 'normal=normalize(normal+(viewMatrix*vec4(tn_*fN.x+vec3(0.,fN.y,0.),0.)).xyz);',
    emissivemap_fragment: 'totalEmissiveRadiance+=fE*fE*2.2;',
    // glass mirrors the sky above and, below a soft uneven line of roofs, the shade of the houses across the street
    aomap_fragment: `if(gGl>.01){vec3 rw=reflect(vd_,normalize(vWN+tn_*fN.x));float az=atan(rw.z,rw.x)*6.+vW.x*.035+vW.z*.041,e=rw.y/max(length(rw.xz),.05)+min(vW.y*0.,0.),sk=.10+.16*texture2D(tNoise,vec2(az*.05,.31)).g+.05*texture2D(tNoise,vec2(az*.11,.7)).b;float ho=smoothstep(sk+.05,sk-.05,e)*(1.-smoothstep(14.,34.,vF.y));
      vec3 hc=mix(vec3(.40,.41,.42),vec3(.60,.58,.54),texture2D(tNoise,vec2(az*.06,.9)).b)*mix(.7,1.,smoothstep(-.35,.1,e));reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular*mix(1.,1.7,gGl),reflectedLight.indirectSpecular*hc,ho*gGl);}`
  });
}

export function roomMaterial(map) {     // rooms you can enter: the light of lamps and windows is calculated beforehand and comes with the shape (interiors.js), only the sun shines in
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, map, roughness: .6 });
  return patch(m, 'room', {}, 'attribute vec2 aL;varying vec2 vL;\n', 'vL=aL;', 'varying vec2 vL;', {
    aomap_fragment: `float day_=1.-uNight;reflectedLight.indirectDiffuse=material.diffuseColor*(vL.x*vec3(1.,.9,.76)*mix(.62,.8,uNight)+vL.y*day_*vec3(.9,.97,1.05)*1.5);
    reflectedLight.indirectSpecular*=.25;reflectedLight.directDiffuse*=day_;reflectedLight.directSpecular*=day_;`
  });
}

export const fenceMaterial = () => patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .75 }), 'fence', {}, 'attribute vec4 aP;\n', '', '', {});
export function roofMaterial() {        // colour from the aerial photo, fine structure (tile courses, gravel) added up close
  const m = new THREE.MeshStandardMaterial({ roughness: .88, side: THREE.DoubleSide });
  return patch(m, 'roof', { ...G, ...DET }, `attribute vec4 aP;varying vec3 vW,vWN;\n`, 'vW=(modelMatrix*batchingMatrix*vec4(transformed,1.)).xyz;vWN=objectNormal;', HASH + LOOKUP + PHOTO + DETAIL + `
varying vec3 vW,vWN;vec3 rN;float rR;`, {
    color_fragment: `
    vec3 fn=normalize(vWN);float l=length(fn.xz);vec2 s=l>.02?fn.xz/l:vec2(0.,1.);vec2 q=vec2(dot(vW.xz,vec2(-s.y,s.x)),-dot(vW.xz,s)/max(fn.y,.2));
    float aa=fwidth(q.y)+fwidth(q.x);rN=vec3(0.);rR=.88;vec2 px_=dFdx(vW.xz),py_=dFdy(vW.xz);
    vec3 c=photoAt(vW.xz,layersAt(vW.xz).x);float close=1.-smoothstep(10.,45.,distance(vW,cameraPosition));if(close>0.)c=mix(c,softAt(vW.xz),close*.65);c=mix(vec3(dot(c,vec3(.33))),c,1.12)*1.05+.006;
    float near=1.-smoothstep(12.,70.,distance(vW,cameraPosition));
    if(fn.y<.985){float row=q.y/.34,ri=floor(row),cx=q.x/.24+.5*mod(ri,2.),det=(1.-smoothstep(.03,.13,aa))*near;
      c*=mix(1.,(.78+.44*h1(vec2(floor(cx),ri)))*(.45+.6*smoothstep(0.,.22,fract(row)))*(.8+.25*smoothstep(.5,.2,abs(fract(cx)-.5))),det*.85);vec3 ac=vec3(-s.y,0.,s.x),dn=normalize(vec3(-s.x*fn.y,l,-s.y*fn.y));rN=(ac*(fract(cx)-.5)*-1.3+dn*(.35-.5*fract(row)))*det;rR=.74;}
    else{vec4 g=vec4(0.,0.,.5,.5);if(near>0.)g=det(4.,vW.xz,px_,py_,.8);c*=mix(1.,.45+1.15*g.a,near);rN=vec3(g.x,0.,g.y)*.6*near;rR=.95;}c*=1.-.35*uCl[1].w;rR=mix(rR,.38,uCl[1].w*.8);
    if(!gl_FrontFacing)c=vec3(.16,.13,.10);
    diffuseColor.rgb=c;`,
    roughnessmap_fragment: 'roughnessFactor=rR;',
    normal_fragment_maps: 'if(gl_FrontFacing)normal=normalize(normal+(viewMatrix*vec4(rN,0.)).xyz);'
  });
}
