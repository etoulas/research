// Shared textures and the two big procedural materials: ground and facades.
import * as THREE from 'three';

export const U = { night: { value: 0 }, time: { value: 0 }, noise: { value: null } };

// Where a point of the map finds its photo and ground masks. The nearest map pieces are sharp layers of array textures,
// tIdx says which layer holds which piece (photo, mask; 255 = not loaded); tOver covers the whole map, tFar the hills around it.
export const G = { tIdx: { value: null }, tOver: { value: null }, tFar: { value: null }, tPhoto: { value: null }, tMa: { value: null }, tMb: { value: null }, uMap: { value: new THREE.Vector4() }, uChunk: { value: 512 }, uSoft: { value: 3.4 }, uDetail: { value: 190 } };
export const LOOKUP = `uniform sampler2D tIdx,tOver,tFar;uniform highp sampler2DArray tPhoto,tMa,tMb;uniform vec4 uMap;uniform float uChunk,uSoft,uDetail;
float inMap(vec2 p){vec2 q=(p-uMap.xy)/uMap.zw;return step(0.,q.x)*step(q.x,1.)*step(0.,q.y)*step(q.y,1.);}
vec2 layersAt(vec2 p){return inMap(p)<.5?vec2(255.):floor(texelFetch(tIdx,ivec2(clamp((p-uMap.xy)/uChunk,vec2(0.),uMap.zw/uChunk-.01)),0).rg*255.+.5);}
vec2 chunkUv(vec2 p){return fract((p-uMap.xy)/uChunk);}
vec2 maskUv(vec2 p){return (chunkUv(p)*1016.+4.)/1024.;}
vec3 lin(vec3 c){return pow(c,vec3(2.2));}
vec3 softAt(vec2 p){return lin(textureLod(tOver,clamp((p-uMap.xy)/uMap.zw,.002,.998),uSoft).rgb);}
`;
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

const patch = (m, key, uniforms, vHead, vMain, fHead, blocks) => {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uNight: U.night, uTime: U.time, tNoise: U.noise }, uniforms);
    s.vertexShader = vHead + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vMain);
    let f = 'uniform float uNight,uTime;uniform sampler2D tNoise;\n' + fHead + '\n' + s.fragmentShader;
    for (const [k, v] of Object.entries(blocks)) f = f.replace(`#include <${k}>`, `#include <${k}>\n${v}`);
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => key; return m;
};
const HASH = `float h1(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
float box1(float x,float a,float b,float w){return smoothstep(a-w,a+w,x)*(1.-smoothstep(b-w,b+w,x));}
`;

export function groundMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 1 });
  return patch(m, 'ground', G, 'attribute float aD;varying float vD;varying vec3 vW;\n', 'vD=aD;vW=(modelMatrix*vec4(transformed,1.)).xyz;', HASH + LOOKUP + PHOTO + `
varying vec3 vW;varying float vD;float gR;vec3 gN;
#define N_(k) textureGrad(tNoise,p*k,px_*k,py_*k)`, {
    color_fragment: `
    vec2 p=vW.xz,lay=layersAt(p),px_=dFdx(p),py_=dFdy(p);float dc=distance(vW,cameraPosition),det=step(lay.y,250.)*(1.-smoothstep(uDetail*.7,uDetail,dc));
    vec3 base=photoAt(p,lay.x);gR=1.;gN=vec3(0.);diffuseColor.rgb=base*.82;
    if(det>0.){
    vec4 A=vec4(-4.);vec3 B=vec3(-4.);                                    // distances in metres: A road, pavement, water; B rail bed, building, other paved ground
    vec2 ga=px_*(.9922/uChunk),gb=py_*(.9922/uChunk);vec3 m=vec3(maskUv(p),lay.y);A=(textureGrad(tMa,m,ga,gb)*255.-128.)/32.;B=vec3(A.a,(textureGrad(tMb,m,ga,gb).rg*255.-128.)/32.);
    if(vD>.5){A.b=B.x=-4.;A.g=max(A.g,-A.r);}                              // on a bridge the stream or the railway is below; what is not road is pavement
    vec2 fw=abs(px_)+abs(py_);float px=max(fw.x,fw.y)*.7+.012;
    float near=1.-smoothstep(25.,140.,dc);vec4 nm=N_(.11),nl=N_(.013),nf=vec4(.5),ng=vec4(.5);if(near>0.){nf=N_(.9);ng=N_(3.7);}
    vec3 photo=base*.82;if(near>0.)base=mix(base,softAt(p),near*.75);base=mix(base,vec3(.055,.092,.022),.6);
    // grass and soil
    vec3 grass=base*vec3(.92,1.12,.8)*(.72+.6*nm.g)*mix(1.,.6+.8*ng.r*nf.g*1.6,near*.7);
    grass=mix(grass,grass*vec3(1.35,1.2,.75),smoothstep(.6,.85,nl.b)*.35);
    vec3 col=grass;gN=vec3((nf.g-.5)*.5+(ng.r-.5)*.3,0.,(nf.b-.5)*.5+(ng.a-.5)*.3)*near;
    float grain=mix(1.,.72+.56*ng.r,near);
    // car parks, forecourts
    float hard=smoothstep(-px,px,B.b);
    vec3 pave=vec3(.16,.156,.148)*grain*(.75+.5*nm.g)*(.9+.2*nl.g);
    col=mix(col,pave,hard);gN*=1.-hard*.85;gR=mix(gR,.9,hard);
    // pavements, asphalted like most in Switzerland, slightly lighter than the road
    float wk=smoothstep(-px,px,A.g);
    vec3 walk=vec3(.175,.172,.166)*grain*(.8+.4*nm.b);
    float seam=smoothstep(.49,.5,abs(fract(nl.b*9.+nm.g*.2)-.5))*near;
    walk*=1.-.35*seam;col=mix(col,walk,wk);gN*=1.-wk*.8;gR=mix(gR,.92,wk);
    // railway ballast
    float bl=smoothstep(-px-.3,px+.3,B.r+(nf.r-.5)*.5);
    vec3 stone=mix(vec3(.20,.165,.135),vec3(.33,.30,.27),ng.a)*(.45+1.1*ng.r);
    col=mix(col,mix(vec3(.21,.18,.155),stone,near),bl);gN=mix(gN,vec3(ng.r-.5,0.,ng.a-.5)*1.3*near,bl);
    // carriageway with patches, cracks, worn wheel tracks and a granite kerb
    float rd=smoothstep(-px,px,A.r);
    float patchy=smoothstep(.62,.63,nl.g)*.18+smoothstep(.7,.705,nm.b)*.1;
    vec3 road=vec3(.088,.088,.091)*grain*(.82+.36*nm.g)*(1.-patchy)*(1.+.12*box1(A.r,1.,2.,.4));
    float crack=(1.-smoothstep(.0,.005,abs(nm.g-.5)))*smoothstep(.45,.7,nl.b)*near;road*=1.-.3*crack;
    col=mix(col,road,rd);gR=mix(gR,.86,rd);gN*=1.-rd*.8;
    float kerb=box1(A.r,-.2,-.02,px)*wk;col=mix(col,vec3(.30,.295,.28)*(.8+.4*nf.r),kerb*.9);
    float gut=box1(A.r,-.02,.3,px)*wk;col*=1.-.28*gut;
    // water
    float wa=smoothstep(-.1,.1,A.b)*(1.-rd);
    if(wa>0.){vec2 wv=textureGrad(tNoise,p*.05+vec2(uTime*.012,uTime*.008),px_*.05,py_*.05).gb-textureGrad(tNoise,p*.07-vec2(uTime*.01,0.),px_*.07,py_*.07).bg;
    col=mix(col,vec3(.018,.035,.03),wa);gR=mix(gR,.06,wa);gN=mix(gN,vec3(wv.x,0.,wv.y)*.35,wa);}
    // contact shade next to buildings
    float ao=mix(.5,1.,smoothstep(0.,2.6,-B.g))*mix(.8,1.,smoothstep(0.,4.,-B.g));
    ao=mix(ao,.82,smoothstep(.2,2.,B.g));                                  // open ground under a roof
    float far=1.-smoothstep(8.,70.,dc);diffuseColor.rgb=mix(diffuseColor.rgb,mix(col,col*.12+photo*.88,(1.-wa)*(1.-far*.8))*ao,det);gR=mix(1.,gR,det);gN*=det;}`,
    roughnessmap_fragment: 'roughnessFactor=gR;',
    normal_fragment_maps: 'normal=normalize(normal+(viewMatrix*vec4(gN,0.)).xyz);'
  });
}

export function facadeMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: .9 });
  return patch(m, 'facade', {}, `attribute vec4 aF,aS;varying vec4 vF;varying vec4 vS;varying float vK;varying vec3 vW,vWN;\n`,
    'vF=aF*.01;vS=vec4(mod(aS.x,8.),aS.y/255.,step(7.5,aS.x),aS.w/255.);vK=aS.z*.04;vW=(modelMatrix*vec4(transformed,1.)).xyz;vWN=normalize(normal);', HASH + `
varying vec4 vF,vS;varying float vK;varying vec3 vW,vWN;float fR;vec3 fE;vec2 fN;
vec3 plaster(float t){
  if(t<.22)return vec3(.80,.78,.73);if(t<.38)return vec3(.76,.70,.58);if(t<.5)return vec3(.74,.64,.44);if(t<.6)return vec3(.62,.61,.58);
  if(t<.69)return vec3(.72,.58,.46);if(t<.77)return vec3(.58,.62,.60);if(t<.85)return vec3(.66,.46,.36);if(t<.93)return vec3(.70,.70,.68);return vec3(.45,.48,.52);}
vec3 accent(float t){return t<.3?vec3(.09,.17,.11):t<.5?vec3(.22,.12,.07):t<.68?vec3(.25,.27,.28):t<.84?vec3(.34,.08,.06):vec3(.12,.19,.28);}`, {
    color_fragment: `
    float U_=vF.x,V_=vF.y,W_=vF.z,H_=vF.w;int st=int(vS.x+.5);float seed=floor(vS.y*255.+.5)/255.,shop=vS.z,tone=floor(vS.w*255.+.5)/255.;
    vec2 aa=vec2(fwidth(U_),fwidth(V_))*.75+.004;
    vec2 tp=vec2(U_,V_);vec4 n1=texture2D(tNoise,tp*.6+seed),n2=texture2D(tNoise,vec2(U_*.09,V_*.035)+seed*3.);
    vec3 wall=plaster(tone);fR=.93;fE=vec3(0.);fN=vec2(0.);
    float fh=max(vK,2.2),bay=st==0?2.75:st==1?3.3:st==2?2.1:st==3?4.2:st==4?4.6:st==6?4.5:3.;
    float pw=0.,ph=0.,sill=0.;
    if(st==0){pw=1.05;ph=1.38;sill=.95;}else if(st==1){pw=1.95+.7*step(.5,seed);ph=1.75;sill=.62;}
    else if(st==2){pw=bay-.16;ph=1.95;sill=.85;wall=mix(vec3(.62,.62,.6),wall,.45);}
    else if(st==3){pw=2.6;ph=1.;sill=1.75;wall=mix(vec3(.52,.55,.57),wall*.8,step(.6,tone));wall*=.86+.14*smoothstep(-.4,.4,sin(U_*31.4))*step(aa.x,.08)+.07*step(.08,aa.x);}
    else if(st==4){pw=1.05;ph=4.4;sill=2.2;wall=vec3(.74,.70,.62);}
    else if(st==5){wall=mix(vec3(.30,.20,.12),vec3(.62,.60,.56),step(.45,tone));wall*=.8+.2*step(.06,fract(U_*5.5))+.1*step(.07,aa.x);}
    else if(st==6){pw=.75;ph=1.2;sill=1.5;wall=vec3(.52,.47,.39)*(.6+.8*n1.a);}
    if(st<3){float q=clamp((fh-.35)/2.6,.8,1.35);ph*=q;sill*=q;}
    float isShop=shop*step(V_,3.35)*step(st==4?1.:0.,.5);
    float nb=max(1.,floor((W_-.5)/bay)),bw=W_/nb;
    float bi=floor(U_/bw),fi=floor(V_/fh);float x=U_-(bi+.5)*bw,y=V_-fi*fh;
    float floors=floor((H_+.25)/fh);
    float has=step(1.7,W_)*step(fi+.5,floors)*step(.05,pw)*step(0.,V_);
    if(st==4)has=step(V_,H_-1.5)*step(3.5,W_)*step(fi,.5);
    float r1=h1(vec2(bi+seed*91.,fi+tone*57.));
    if(st==0||st==6)has*=step(.06+.2*step(W_,7.),r1);
    // plaster: streaks, stains, base course
    wall*=(.95+.07*n1.g+.03*n1.r)*(.93+.11*n2.g);wall*=mix(.72,1.,smoothstep(0.,1.1,V_+.5*n2.b));wall*=mix(.86,1.,smoothstep(H_,H_-.7,V_));
    if(st<3)wall=mix(wall,vec3(.36,.35,.33)*(.8+.4*n1.g),1.-smoothstep(.42,.42+aa.y,V_));
    vec3 col=wall;
    if(isShop>.5&&W_>2.2){
      float sn=max(1.,floor(W_/2.9)),sw=W_/sn,sx=fract(U_/sw)*sw;
      float gl=box1(sx,.09,sw-.09,aa.x)*box1(V_,.28,2.72,aa.y);
      vec3 fr=mix(vec3(.05),vec3(.35),step(.5,seed));col=mix(fr,wall,step(3.32,V_));
      vec3 vd=normalize(vW-cameraPosition),tn=normalize(cross(vec3(0.,1.,0.),vWN));vec3 rd=vec3(dot(vd,tn),vd.y,max(-dot(vd,vWN),.08));
      // display plinth close to the glass, lit back wall with shelves, floor and ceiling
      float tb=5./rd.z,tc=rd.y>0.?(2.95-V_)/rd.y:V_/max(-rd.y,1e-4);float ts=min(tb,tc);vec3 hp=vec3(U_,V_,0.)+rd*ts;
      vec3 back=mix(vec3(.42,.36,.29),vec3(.38,.41,.43),step(.5,fract(seed*5.)));float shelf=step(.12,fract(hp.y*1.9))*step(.05,fract(hp.x*.55));
      float it=h1(vec2(floor(hp.x*5.),floor(hp.y*1.9)+seed*40.));vec3 goods=mix(vec3(.16,.12,.10),mix(vec3(.5,.22,.16),vec3(.25,.4,.42),h1(vec2(it,3.))),step(.35,it));
      vec3 inside_=tb<tc?mix(back*.6,mix(back,goods,.6*step(fract(hp.y*1.9),.25+.6*it)),shelf):rd.y>0.?vec3(.5)*(.7+1.6*step(.86,fract(hp.z*.8))):vec3(.24,.19,.15);
      inside_*=mix(.8,.38,clamp(hp.z/5.,0.,1.));float t0=.55/rd.z;vec2 d0=vec2(U_,V_)+rd.xy*t0;float dm=h1(vec2(floor(d0.x*.8),seed*7.));
      if(d0.y<.35+.75*dm*step(.3,dm)&&fract(d0.x*.8)>.12&&fract(d0.x*.8)<.88)inside_=mix(vec3(.45,.42,.38),vec3(.3,.2,.16),h1(vec2(floor(d0.x*.8),5.)))*.6;
      col=mix(col,inside_,gl);fR=mix(.6,.08,gl);inside_=inside_*.9;fE=inside_*gl*(.42+uNight*.85);col+=gl*(1.-uNight)*vec3(.10,.13,.16);
    }else if(has>.5){
      float hw=min(pw*.5,bw*.5-.12);float yy=y-sill;
      float win=box1(x,-hw,hw,aa.x)*box1(yy,0.,ph,aa.y);
      if(st==4)win*=1.-step(ph-hw,yy)*step(hw*hw,x*x+(yy-ph+hw)*(yy-ph+hw));
      float surround=box1(x,-hw-.11,hw+.11,aa.x)*box1(yy,-.13,ph+.11,aa.y)*(1.-win);
      col=mix(col,st==1?wall*.8:vec3(.62,.60,.55)*(.9+.2*n1.g),surround*(st==2||st==3?0.:1.));
      if(st==0&&bw>pw*2.05&&seed<.8){
        float ax=abs(x)-hw-.13;float sh=box1(ax,0.,hw*.98,aa.x)*box1(yy,-.02,ph+.02,aa.y);
        float slat=mix(.72,.5+.5*smoothstep(.15,.5,fract(yy*13.)),step(aa.y,.03));float rim=1.-box1(ax,.05,hw*.98-.05,aa.x)*box1(yy,.05,ph-.05,aa.y);
        col=mix(col,accent(fract(seed*7.3))*mix(slat,1.1,rim)*1.25,sh);col*=1.-.4*box1(ax,hw*.98,hw*.98+.05,aa.x)*box1(yy,-.05,ph,aa.y);
      }
      float fw=st==2?.05:.075;
      float pane=box1(x,-hw+fw,hw-fw,aa.x)*box1(yy,fw,ph-fw,aa.y);
      if(st==0||(st==1&&pw>2.3))pane*=1.-box1(x,-.045,.045,aa.x);
      if(st==4)pane=win*(1.-.8*step(.88,max(fract(x*3.),fract(yy*2.))));
      vec3 frame=st==0?vec3(.72,.71,.68):st==1?(seed>.6?vec3(.13,.13,.14):vec3(.6)):vec3(.16,.17,.18);
      // room behind the glass: parallax box, curtains, some lights on
      vec3 vd=normalize(vW-cameraPosition);vec3 tan_=normalize(cross(vec3(0.,1.,0.),vWN));
      vec3 rd=vec3(dot(vd,tan_),vd.y,max(-dot(vd,vWN),.08));
      float depth=3.4;float tz=depth/rd.z;float tx=((rd.x>0.?bw*.5:-bw*.5)-x)/(abs(rd.x)<1e-4?1e-4:rd.x);float ty=((rd.y>0.?fh-.15:0.)-y)/(abs(rd.y)<1e-4?1e-4:rd.y);
      float tm=min(tz,min(tx,ty));vec3 hit=vec3(x,y,0.)+rd*tm;
      vec3 room=mix(vec3(.55,.5,.43),vec3(.42,.46,.5),h1(vec2(r1,2.)));room*=tm==ty?(rd.y>0.?1.1:.42):tm==tz?.8:.62;
      if(tm==tz&&abs(hit.x+.3)<.5&&hit.y>1.1&&hit.y<1.8)room*=vec3(.5,.35,.3);
      room*=mix(1.,.35,clamp(hit.z/depth,0.,1.));
      float day=.34;float lit=step(.52,h1(vec2(bi*3.1+seed*13.,fi*7.7+tone*3.)));
      float cur=st<2?step(hw*(.45+.4*r1),abs(x))*step(.35,r1):0.;float blind=(st==1||st==2)?step(ph*(1.-.75*step(.68,r1)*fract(r1*17.)),yy):0.;
      vec3 glass=room*day+vec3(.10,.13,.17)*(1.-uNight)*(.6+.8*n2.g);glass=mix(glass,vec3(.42,.40,.37),cur*.75);
      glass=mix(glass,vec3(.5,.5,.48)*(.75+.25*step(.3,fract(yy*14.))),blind);
      if(st==4)glass=vec3(.05,.05,.07);
      float shade=smoothstep(0.,.16,ph-fw-yy)*smoothstep(0.,.1,x+hw-fw);
      col=mix(col,mix(frame,glass*(.35+.65*shade),pane),win);
      fR=mix(fR,mix(.5,mix(.05,.6,max(blind*.8,0.)),pane),win);
      fE+=pane*win*uNight*lit*(st==4?vec3(.6,.35,.15):mix(vec3(1.,.66,.34),vec3(.95,.85,.7),fract(r1*5.)))*(room*1.5+cur*.35)*(1.-.6*blind)*1.5;
      fN.y-=(1.-pane)*win*.0;col*=1.-.38*box1(yy,-.32,-.13,.05)*box1(x,-hw-.1,hw+.1,aa.x);
      if(st==1){float ln=box1(y,0.,.09,aa.y);col=mix(col,wall*.78,ln*(1.-win));}
    }
    if(st==5&&W_>2.2&&W_<7.5&&V_<2.25){float d=box1(U_,.25,W_-.25,aa.x)*box1(V_,-1.,2.12,aa.y);col=mix(col,vec3(.5,.5,.49)*(.85+.15*step(.08,fract(V_*3.2))),d);}
    diffuseColor.rgb=col*col*mix(1.25,1.,col.r);`,
    roughnessmap_fragment: 'roughnessFactor=fR;',
    emissivemap_fragment: 'totalEmissiveRadiance+=fE*fE*2.2;'
  });
}

export function roomMaterial(map) {     // rooms you can enter: the light of lamps and windows is calculated beforehand and comes with the shape (interiors.js), only the sun shines in
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, map, roughness: .6 });
  return patch(m, 'room', {}, 'attribute vec2 aL;varying vec2 vL;\n', 'vL=aL;', 'varying vec2 vL;', {
    aomap_fragment: `float day_=1.-uNight;reflectedLight.indirectDiffuse=material.diffuseColor*(vL.x*vec3(1.,.9,.76)*mix(.62,.8,uNight)+vL.y*day_*vec3(.9,.97,1.05)*1.5);
    reflectedLight.indirectSpecular*=.25;reflectedLight.directDiffuse*=day_;reflectedLight.directSpecular*=day_;`
  });
}

export function roofMaterial() {        // colour from the aerial photo, fine structure (tile courses, gravel) added up close
  const m = new THREE.MeshStandardMaterial({ roughness: .88, side: THREE.DoubleSide });
  return patch(m, 'roof', G, `varying vec3 vW,vWN;\n`, 'vW=(modelMatrix*vec4(transformed,1.)).xyz;vWN=normal;', HASH + LOOKUP + PHOTO + `
varying vec3 vW,vWN;`, {
    color_fragment: `
    vec3 fn=normalize(vWN);float l=length(fn.xz);vec2 s=l>.02?fn.xz/l:vec2(0.,1.);vec2 q=vec2(dot(vW.xz,vec2(-s.y,s.x)),-dot(vW.xz,s)/max(fn.y,.2));
    float aa=fwidth(q.y)+fwidth(q.x);vec4 nn=texture2D(tNoise,vW.xz*1.7);
    vec3 c=photoAt(vW.xz,layersAt(vW.xz).x);c=mix(vec3(dot(c,vec3(.33))),c,1.12)*1.05+.006;
    float near=1.-smoothstep(12.,70.,distance(vW,cameraPosition));
    if(fn.y<.985){float row=q.y/.34,ri=floor(row),cx=q.x/.24+.5*mod(ri,2.),det=(1.-smoothstep(.03,.13,aa))*near;
      c*=mix(1.,(.8+.4*h1(vec2(floor(cx),ri)))*(.55+.5*smoothstep(0.,.28,fract(row)))*(.8+.25*smoothstep(.5,.2,abs(fract(cx)-.5))),det*.8);}
    else c*=mix(1.,.65+.7*nn.r,near);
    if(!gl_FrontFacing)c=vec3(.16,.13,.10);
    diffuseColor.rgb=c;`
  });
}
