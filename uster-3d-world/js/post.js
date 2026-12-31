// The picture pipeline: the world is drawn with its full range of brightness, then come contact shadows, reflections on wet ground, light in the air, glare,
// the eye's adaptation and the colours of film. Which steps run is set per mode in quality.js (post). The Fallback mode skips all of it and only uses the film curve.
import * as THREE from 'three';
import { Pass, target } from './pass.js';
import { AIR, SKYUV, CLOUD } from './air.js';
import { U } from './materials.js';

// Film: contrast curve with a soft shoulder and toe, then a little colour separation. Also installed as three.js' own tone mapping, for the mode without this pipeline
const FILM = `vec3 film_(vec3 x){const float P=1.,a=1.02,m=.21,l=.42,c=1.19,b=.0;float l0=((P-m)*l)/a,S0=m+l0,S1=m+a*l0,C2=(a*P)/(P-S1),CP=-C2/P;vec3 w0=1.-smoothstep(0.,m,x),w2=step(m+l0,x),w1=1.-w0-w2;vec3 T=m*pow(x/m,vec3(c))+b,S=P-(P-S1)*exp(CP*(x-S0)),L=m+a*(x-m);return T*w0+L*w1+S*w2;}
vec3 grade_(vec3 c){c=max(c,0.);float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,1.07);c=max(c,0.);float hot=max(c.r,max(c.g,c.b));c=mix(c,vec3(hot),smoothstep(1.2,9.,hot)*.72);c=film_(c);
  float y=dot(c,vec3(.2126,.7152,.0722));c*=mix(vec3(.965,.995,1.05),vec3(1.012,1.,.98),smoothstep(.05,.7,y));return clamp(c,0.,1.);}
`;
// A number that is none (0/0) spreads through the glare as a flashing patch. Tested bit by bit, because some graphics chips optimize an ordinary test away
const BAD = '((floatBitsToUint(X)&0x7f800000u)==0x7f800000u)', bad = x => BAD.replace('X', x);
const OK = `vec3 ok_(vec3 c){return ${bad('c.r')}||${bad('c.g')}||${bad('c.b')}?vec3(0.):c;}`;      // for everything that reads the picture before the last step
THREE.ShaderChunk.opaque_fragment = `if(${bad('outgoingLight.r')}||${bad('outgoingLight.g')}||${bad('outgoingLight.b')})outgoingLight=vec3(.05);if(${bad('diffuseColor.a')})diffuseColor.a=1.;\n` + 'outgoingLight=clamp(outgoingLight,vec3(0.),vec3(180.));\n' + THREE.ShaderChunk.opaque_fragment;      // a glint can be brighter than the picture can hold, which would leave black dots
{ const C = THREE.ShaderChunk, k = 'vec3 CustomToneMapping( vec3 color ) { return color; }'; if (!C.tonemapping_pars_fragment.includes(k)) throw Error('three.js has changed: tone mapping'); C.tonemapping_pars_fragment = C.tonemapping_pars_fragment.replace(k, FILM + 'vec3 CustomToneMapping(vec3 color){return grade_(color*toneMappingExposure);}'); }

const DEPTH = `uniform highp sampler2D tD;uniform vec2 uNF;uniform vec4 uP;uniform mat4 uView;
float lin(float d){return uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x));}
float zAt(vec2 u){return lin(texture(tD,u).r);}
vec2 mid(vec2 u){vec2 s=vec2(textureSize(tD,0));return (floor(u*s+.25)+.5)/s;}
vec3 eye(vec2 u,float z){return vec3((u*2.-1.)*uP.xy*z,-z);}
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
`;                                                              // uP: tangents of half the picture; eye: point in front of the camera, uView: turns it into the world. mid: middle of the nearest pixel of the full picture. The pixels of half a picture lie exactly between two of them, and rounding took this one in one row and that one in the next, which made dark stripes

export class Post {
  constructor(r, scene, cam, q, sky) {
    this.r = r; this.scene = scene; this.cam = cam; this.q = q; this.o = q.post; this.sky = sky; this.w = this.h = 0; this.snap = 2; this.exposure = 1; this.old = new THREE.Matrix4(); this.dof = null; this.speed = 0; this.keep = 0;
    const { o } = this, L = THREE.LinearFilter; this.c = { tD: { value: null }, uNF: { value: new THREE.Vector2() }, uP: { value: new THREE.Vector4() }, uView: { value: new THREE.Matrix4() }, uFrame: { value: 0 } }; const c = this.c, tex = () => ({ value: null });
    // contact shadows: how much of the sky a point sees between its neighbours
    if (o.ao) {
      this.ao = new Pass(DEPTH + `uniform vec2 uPx;uniform float uFrame;
        void main(){vec2 c=mid(v);float z=zAt(c);if(z>240.){o=vec4(1.,z,0.,1.);return;}vec3 p=eye(c,z);
          float zl=zAt(c-vec2(uPx.x,0.)),zr=zAt(c+vec2(uPx.x,0.)),zd=zAt(c-vec2(0.,uPx.y)),zu=zAt(c+vec2(0.,uPx.y));
          vec3 dx=abs(zl-z)<abs(zr-z)?p-eye(c-vec2(uPx.x,0.),zl):eye(c+vec2(uPx.x,0.),zr)-p,dy=abs(zd-z)<abs(zu-z)?p-eye(c-vec2(0.,uPx.y),zd):eye(c+vec2(0.,uPx.y),zu)-p;
          vec3 n=normalize(cross(dx,dy)),V=normalize(-p);float R=mix(1.5,5.,smoothstep(8.,90.,z)),px=min(R/z/uP.y*.5,.16),nz=ign(gl_FragCoord.xy),n2=ign(gl_FragCoord.yx+7.3),sum=0.;
          for(int s=0;s<SLICES;s++){float a=(float(s)+nz)*3.14159265/float(SLICES);vec2 dir=vec2(cos(a),sin(a));vec3 D=vec3(dir,0.),ax=normalize(cross(D,V)),pn=n-ax*dot(n,ax);float pl=length(pn),sg=sign(dot(D-V*dot(D,V),pn)),gm=sg*acos(clamp(dot(pn,V)/max(pl,1e-4),-1.,1.));vec2 h=vec2(-1.);
            for(int k=0;k<STEPS;k++){float t=(float(k)+n2)/float(STEPS);t=t*t+.004;vec2 q=dir*t*px*vec2(uP.y/uP.x,1.);
              vec2 ca=mid(c+q),cb=mid(c-q);vec3 A=eye(ca,zAt(ca))-p,B=eye(cb,zAt(cb))-p;float la=length(A)+1e-5,lb=length(B)+1e-5;
              h=max(h,vec2(mix(-1.,dot(A,V)/la,clamp(1.6-1.6*la/R,0.,1.)*smoothstep(.02,.08,dot(A,n)/la)),mix(-1.,dot(B,V)/lb,clamp(1.6-1.6*lb/R,0.,1.)*smoothstep(.02,.08,dot(B,n)/lb))));}      // what lies in the plane of the surface itself does not shade it
            vec2 g=acos(clamp(vec2(h.y,h.x),-1.,1.));float h1=-g.x,h2=g.y;h1=gm+max(h1-gm,-1.5707963);h2=gm+min(h2-gm,1.5707963);sum+=pl*.25*(-cos(2.*h1-gm)+cos(gm)+2.*h1*sin(gm)-cos(2.*h2-gm)+cos(gm)+2.*h2*sin(gm));}
          float ao=clamp(sum/float(SLICES),0.,1.);o=vec4(mix(ao,1.,smoothstep(150.,240.,z)),z,0.,1.);}`, { ...c, uPx: { value: new THREE.Vector2() } }, { defines: { SLICES: o.ao[0], STEPS: o.ao[1] } });
    }
    if (o.ao || o.rays) {                                    // takes the grain out of both, along surfaces but not across edges
      this.calm = new Pass(`uniform sampler2D tA;uniform vec2 uPx;float g(vec2 q){return 1./texture(tA,v+q*uPx).g;}float m(float a,float b){return abs(a)<abs(b)?a:b;}
        void main(){vec2 c=texture(tA,v).rg;float z=1./c.g,gx=m(g(vec2(1.,0.))-z,z-g(vec2(-1.,0.))),gy=m(g(vec2(0.,1.))-z,z-g(vec2(0.,-1.))),s=0.,w=0.;
          for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){vec2 q=texture(tA,v+vec2(i,j)*uPx).rg;float k=exp(-abs(1./q.g-z-gx*float(i)-gy*float(j))*c.g*40.)*(1.-.07*float(i*i+j*j));s+=q.r*k;w+=k;}o=vec4(s/max(w,1e-3),c.g,0.,1.);}`, { tA: tex(), uPx: { value: new THREE.Vector2() } });
    }
    // light in the air: how much of the way from the eye is lit by the sun, read from its shadow maps
    if (o.rays) this.rays = new Pass(DEPTH + `uniform sampler2DShadow s0;uniform sampler2DShadow s1;uniform mat4 m0,m1;uniform float uFar,uFrame;uniform vec3 uCam;
      float lit(vec3 w){vec3 a=(m0*vec4(w,1.)).xyz;vec3 e=abs(a-.5);if(max(e.x,max(e.y,e.z))<.48)return texture(s0,vec3(a.xy,a.z-.001));a=(m1*vec4(w,1.)).xyz;e=abs(a-.5);return max(e.x,max(e.y,e.z))<.49?texture(s1,vec3(a.xy,a.z-.002)):1.;}
      void main(){float z=zAt(v);vec3 d=(uView*vec4(eye(v,1.),0.)).xyz;float t=min(z,uFar),s=0.,w=0.,j=ign(gl_FragCoord.xy);for(int i=0;i<RAYS;i++){float k=(float(i)+j)/float(RAYS);k*=k;float e=2.*sqrt(k)+.05;s+=lit(uCam+d*t*k)*e;w+=e;}o=vec4(s/w,z,0.,1.);}`, { ...c, s0: tex(), s1: tex(), m0: { value: new THREE.Matrix4() }, m1: { value: new THREE.Matrix4() }, uFar: { value: 220 }, uCam: { value: new THREE.Vector3() } }, { defines: { RAYS: o.rays } });
    // glare: the picture in ever smaller sizes and back again
    this.down = new Pass(OK + `uniform sampler2D tA;uniform vec2 uPx;uniform float uFirst;vec3 g(vec2 q){vec3 c=min(ok_(texture(tA,v+q*uPx).rgb),vec3(60.));return uFirst>.5?c/(1.+max(c.r,max(c.g,c.b))*.35):c;}
      void main(){vec3 e=g(vec2(0.)),a=g(vec2(-1.,1.))+g(vec2(1.,1.))+g(vec2(-1.,-1.))+g(vec2(1.,-1.)),b=g(vec2(-2.,0.))+g(vec2(2.,0.))+g(vec2(0.,2.))+g(vec2(0.,-2.)),c=g(vec2(-2.,2.))+g(vec2(2.,2.))+g(vec2(-2.,-2.))+g(vec2(2.,-2.));vec3 s=e*.125+a*.125+b*.0625+c*.03125;if(uFirst>.5)s=s/max(1.-max(s.r,max(s.g,s.b))*.35,.05);o=vec4(s,1.);}`, { tA: tex(), uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
    this.up = new Pass(`uniform sampler2D tA;uniform vec2 uPx;uniform float uK;vec3 g(float x,float y){return texture(tA,v+vec2(x,y)*uPx).rgb;}void main(){o=vec4((g(0.,0.)*4.+(g(-1.,0.)+g(1.,0.)+g(0.,-1.)+g(0.,1.))*2.+g(-1.,-1.)+g(1.,-1.)+g(-1.,1.)+g(1.,1.))/16.*uK,1.);}`, { tA: tex(), uPx: { value: new THREE.Vector2() }, uK: { value: 1 } }, { blend: THREE.AdditiveBlending });
    // the eye: one pixel that follows the brightness of the picture
    this.eyes = [0, 1].map(() => target(1, 1, { filter: THREE.NearestFilter })); this.adapt = new Pass(`uniform sampler2D tA,tOld;uniform float uK,uDay;void main(){float s=0.,w=0.;for(int j=0;j<5;j++)for(int i=0;i<7;i++){vec2 q=(vec2(i,j)+.5)/vec2(7.,5.);float k=exp(-dot(q-vec2(.5,.45),q-vec2(.5,.45))*4.);s+=log(max(dot(texture(tA,q).rgb,vec3(.25,.6,.15)),1e-4))*k;w+=k;}
      float l=exp(s/w),key=mix(.115,.37,smoothstep(.02,.5,l)),e=clamp(key/l,.62,mix(3.4,2.1,uDay));e=mix(1.,e,.82);float a=texture(tOld,vec2(.5)).r;if(${bad('e')})e=1.;if(${bad('a')})a=e;o=vec4(mix(a,e,uK),l,0.,1.);}`, { tA: tex(), tOld: tex(), uK: { value: 1 }, uDay: AIR.uDay });
    // reflections: rays that follow the picture itself, where the ground says it is wet
    if (o.ssr) this.ssr = new Pass(OK + DEPTH + SKYUV + `uniform sampler2D tC,tB,tNoise,tSky;uniform mat4 uViewI,uProj;uniform vec2 uPx;uniform float uTime;uniform vec3 uCam,uGrey;uniform float uOver;
      void main(){float k=1.-texture(tC,v).a;if(k<.02||k>1.){o=vec4(0.);return;}vec2 v0=mid(v);float z=zAt(v0);vec3 p=eye(v0,z),w=uCam+(uView*vec4(p,0.)).xyz;
        vec2 rip=(texture(tNoise,w.xz*.35+uTime*.03).gb-.5+(texture(tNoise,w.xz*1.7-uTime*.05).gb-.5)*.5)*.022;vec3 n=normalize((uViewI*vec4(normalize(vec3(rip.x,1.,rip.y)),0.)).xyz),d=reflect(normalize(p),n);
        float L=min(90.,z*1.5+22.),j=ign(gl_FragCoord.xy),t0=.05+z*.004,t=t0,hit=0.;vec2 q=v;float pr=t0;
        for(int i=0;i<SSR;i++){float f=(float(i)+j)/float(SSR);t=t0+L*f*f;vec3 s=p+d*t;if(s.z>-.1)break;vec4 c=uProj*vec4(s,1.);q=c.xy/c.w*.5+.5;if(q.x<0.||q.x>1.||q.y<0.||q.y>1.)break;float g=-s.z-zAt(q);
          if(g>0.){if(g<(t-pr)*1.6+.25+z*.01){float a=pr,b=t;for(int m=0;m<5;m++){float e=(a+b)*.5;s=p+d*e;c=uProj*vec4(s,1.);q=c.xy/c.w*.5+.5;if(-s.z-zAt(q)>0.)b=e;else a=e;}hit=1.;break;}}pr=t;}
        vec2 e=smoothstep(vec2(0.),vec2(.09),q)*smoothstep(vec2(0.),vec2(.09),1.-q);hit*=e.x*e.y;vec3 wd=(uView*vec4(d,0.)).xyz;vec3 col=min(ok_(textureLod(tC,q,0.).rgb),vec3(24.));col=mix(col,texture(tB,q).rgb,.35);o=vec4(col,hit);}`, { ...c, tC: tex(), tB: tex(), tSky: AIR.tSky, tNoise: U.noise, uTime: U.time, uViewI: { value: new THREE.Matrix4() }, uProj: { value: new THREE.Matrix4() }, uPx: { value: new THREE.Vector2() }, uCam: { value: new THREE.Vector3() }, uGrey: AIR.uGrey, uOver: AIR.uOver }, { defines: { SSR: o.ssr } });
    // everything together
    const near = `vec2 near(sampler2D t,vec2 px,float z){vec2 b=v/px-.5,f=fract(b),i=(floor(b)+.5)*px;vec2 s=vec2(0.);float w=0.;for(int k=0;k<4;k++){vec2 a=vec2(k&1,k>>1),q=texture(t,i+a*px).rg;vec2 g=mix(1.-f,f,a);float e=g.x*g.y/(.03+abs(q.g-z)/z);s+=q*e;w+=e;}return s/max(w,1e-6);}`;      // half-size pictures without bright rims around things
    this.mix = new Pass(OK + DEPTH + SKYUV + FILM + near + `uniform sampler2D tC,tB,tE,tAO,tRay,tSSR,tSky;uniform vec2 uPx,uSize;uniform mat4 uOld;uniform float uBlur,uFade,uExp,uGlare,uSum,uMin,uTime,uSat;uniform vec3 uCam,uSun,uSunCol,uGrey,uAmb;uniform vec4 uFog,uCl[2];uniform float uOver,uDay;
      float hg(float m,float g){return (1.-g*g)/(12.5664*pow(1.+g*g-2.*g*m,1.5));}
      void main(){float dep=texture(tD,v).r,z=lin(dep);vec3 e=eye(v,z),wd=(uView*vec4(e,0.)).xyz;float dist=length(wd);vec3 d=wd/dist;vec4 src=texture(tC,v);vec3 c=ok_(src.rgb);bool sky=dep>=1.;
        #ifdef BLUR
        if(uBlur>0.){vec4 a=uOld*vec4(uCam+wd,1.);vec2 m=(v-(a.xy/a.w*.5+.5))*uBlur*smoothstep(uMin,uMin*3.,z);float l=length(m);if(l>.0003){m*=min(1.,.045/l);float j=ign(gl_FragCoord.xy)-.5,w=1.;for(int i=1;i<=BLUR;i++){vec2 q=v+m*((float(i)+j)/float(BLUR)-.5);if(zAt(q)<uMin)continue;c+=min(ok_(texture(tC,q).rgb),vec3(40.));w+=1.;}c/=w;}}
        #endif
        #ifdef SSR
        float k=clamp(1.-src.a,0.,1.);if(k>.02&&!sky){vec4 s=texture(tSSR,v);c=mix(c,s.rgb,k*s.a);}
        #endif
        #ifdef AO
        if(!sky){float a=near(tAO,uPx*2.,z).x;float l=dot(c,vec3(.25,.6,.15));a=mix(a,1.,smoothstep(.7,3.5,l)*.6);c*=mix(vec3(1.),mix(vec3(a),pow(vec3(a),vec3(.86,1.,1.08)),.8),.92);}
        #endif
        float mu=dot(d,uSun),shaft=1.;
        #ifdef RAYS
        shaft=near(tRay,uPx*4.,min(z,1e4)).x;
        #endif
        // haze: thinner higher up, blue in the distance, bright towards the sun where its light gets through
        if(!sky){vec3 far=texture(tSky,skyUv(normalize(vec3(d.x,max(d.y,.0)*.3+.012,d.z)))).rgb;far=mix(far,uGrey,uOver*.92);float h=uFog.w*1.6,y0=max(uCam.y-uFog.x,-30.),dy=wd.y,s=abs(dy)>.01?(1.-exp(-clamp(dy/h,-20.,20.)))/(dy/h):1.;float od=uFog.z*exp(-clamp(y0,-30.,2000.)/h)*s*dist;vec3 ex=exp(-(vec3(od)+vec3(5.8,13.5,33.1)*1.15e-6*dist));
          c=c*ex+far*(1.-ex);}
        float path=min(dist,900.),amt=1.-exp(-path*(uFog.z*1.9+.00010));c+=uSunCol*(1.-uOver)*hg(mu,.66)*amt*shaft*.62*exp(-max(uCam.y,0.)*.0012);
        if(${bad('c.r')}||${bad('c.g')}||${bad('c.b')})c=vec3(0.);vec3 b=texture(tB,v).rgb;c=mix(c,b*uSum,uGlare);
        float ex=mix(1.,texture(tE,vec2(.5)).r,1.)*uExp;vec2 q=(v-.5)*vec2(1.05,.92);c*=ex*(1.-dot(q,q)*.62);c=grade_(c);float y=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(y),c,uSat);
        c=mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c));c+=(ign(gl_FragCoord.xy+fract(uTime)*61.)-.5)*(.012*(1.-y)+.004);
        #ifdef LUMA
        o=vec4(c*uFade,y);
        #else
        o=vec4(c*uFade,1.);      // straight to the screen: anything but 1 lets the page shine through
        #endif
        }`,
      { ...c, tC: tex(), tB: tex(), tE: tex(), tAO: tex(), tRay: tex(), tSSR: tex(), tSky: AIR.tSky, uPx: { value: new THREE.Vector2() }, uSize: { value: new THREE.Vector2() }, uOld: { value: new THREE.Matrix4() }, uBlur: { value: 0 }, uMin: { value: 0 }, uFade: { value: 1 }, uExp: { value: 1 }, uGlare: { value: .055 }, uSum: { value: 1 }, uSat: { value: 1 }, uTime: U.time, uCam: { value: new THREE.Vector3() }, uSun: AIR.uSun, uSunCol: AIR.uSunCol, uGrey: AIR.uGrey, uAmb: AIR.uAmb, uFog: AIR.uFog, uCl: AIR.uCl, uOver: AIR.uOver, uDay: AIR.uDay }, { defines: { ...(o.ao && { AO: 1 }), ...(o.rays && { RAYS: 1 }), ...(o.ssr && { SSR: 1 }), ...(o.blur && { BLUR: o.blur }), ...(o.sharp && { LUMA: 1 }) } });
    // out of focus, for the photo mode and the title: rings of samples, wider the farther a point is from what is in focus
    // photo mode, soft background: like a lens, the blur follows the difference between 1/distance and 1/focus, so far things stay sharp together
    this.lens = new Pass(OK + DEPTH + `uniform sampler2D tC;uniform vec3 uFocus;uniform vec2 uSize;float coc(float z){return clamp(abs(1./uFocus.x-1./z)*uFocus.y-.35,0.,1.)*uFocus.z;}void main(){float z=zAt(v),r=abs(coc(z)),j=ign(gl_FragCoord.xy)*6.2832,j2=ign(gl_FragCoord.yx+37.);vec3 s=ok_(texture(tC,v).rgb);float w=1.,R=max(r,uFocus.z*.6);for(int i=1;i<96;i++){float a=float(i)*2.39996+j,k=sqrt((float(i)-.9+j2*.8)/96.)*R;vec2 q=v+vec2(cos(a),sin(a))*k*vec2(uSize.y/uSize.x,1.);float zq=zAt(q),cq=abs(coc(zq));if(zq>z)cq=min(cq,r*1.6);float m=smoothstep(k-.0015,k+.0015,cq);vec3 c=min(ok_(texture(tC,q).rgb),vec3(30.));s+=c*m;w+=m;}o=vec4(s/w,texture(tC,v).a);}`, { ...c, tC: tex(), uFocus: { value: new THREE.Vector3(10, 1, .012) }, uSize: { value: new THREE.Vector2() } });
    // smooth edges and a little sharpness
    if (o.sharp) this.edge = new Pass(`uniform sampler2D tA;uniform vec2 uPx;uniform float uK;vec4 g(float x,float y){return texture(tA,v+vec2(x,y)*uPx);}
      void main(){vec4 m=g(0.,0.);float n=g(0.,-1.).a,s=g(0.,1.).a,w=g(-1.,0.).a,e=g(1.,0.).a,a=g(-1.,-1.).a,b=g(1.,-1.).a,c=g(-1.,1.).a,f=g(1.,1.).a;float lo=min(m.a,min(min(a,b),min(c,f))),hi=max(m.a,max(max(a,b),max(c,f)));vec3 col=m.rgb;
        if(hi-lo>max(.035,hi*.12)){vec2 d=vec2(-((a+b)-(c+f)),(a+c)-(b+f));float r=max((a+b+c+f)*.03125,.0078),k=1./(min(abs(d.x),abs(d.y))+r);d=clamp(d*k,-8.,8.)*uPx;vec3 A=.5*(texture(tA,v+d*(-1./6.)).rgb+texture(tA,v+d*(1./6.)).rgb);vec4 p=texture(tA,v-d*.5),q=texture(tA,v+d*.5);vec3 B=A*.5+.25*(p.rgb+q.rgb);float y=dot(B*B,vec3(.2126,.7152,.0722));col=y<lo||y>hi?A:B;}
        else{vec3 l=g(0.,-1.).rgb+g(0.,1.).rgb+g(-1.,0.).rgb+g(1.,0.).rgb;col=clamp(col+(col*4.-l)*uK*(1.-smoothstep(.0,.3,max(abs(n-s),abs(w-e)))),0.,1.);}o=vec4(col,1.);}`, { tA: tex(), uPx: { value: new THREE.Vector2() }, uK: { value: o.sharp } });
  }
  resize() {
    const s = this.r.getDrawingBufferSize(new THREE.Vector2()); if (s.x === this.w && s.y === this.h) return; const { o } = this, w = this.w = Math.max(16, s.x), h = this.h = Math.max(16, s.y); this.free(); const { MathUtils: M } = THREE;
    const dt = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); dt.minFilter = dt.magFilter = THREE.NearestFilter; const small = t => { if (!o.ssr) t.texture.type = THREE.UnsignedInt101111Type; return t; }, slim = o.ssr ? {} : { format: THREE.RGBFormat }, T = this.T = { main: small(target(w, h, { depthBuffer: true, depthTexture: dt, samples: this.q.msaa ? 4 : 0, ...slim })) };      // without reflections 4 instead of 8 bytes per pixel are enough
    if (o.ao) { T.ao = target(w / 2, h / 2, { format: THREE.RGFormat, filter: THREE.NearestFilter }); T.ao2 = target(w / 2, h / 2, { format: THREE.RGFormat, filter: THREE.NearestFilter }); } if (o.rays) for (const k of ['rays', 'rays2']) T[k] = target(w / 4, h / 4, { format: THREE.RGFormat, filter: THREE.NearestFilter }); if (o.ssr) T.ssr = target(w / 2, h / 2); if (o.sharp) T.last = target(w, h, { f16: false });
    this.glow = []; for (let i = 0, a = w >> 1, b = h >> 1; i < o.bloom && Math.min(a, b) > 3; i++, a >>= 1, b >>= 1) this.glow.push(small(target(a, b, slim)));
    this.c.tD.value = dt; this.snap = Math.max(this.snap, 2);
  }
  free() { for (const t of [...Object.values(this.T || {}), ...(this.glow || [])]) { t.depthTexture?.dispose(); t.dispose(); } this.T = null; }
  bind() { this.resize(); this.r.setRenderTarget(this.T.main); }      // from here on three.js draws into the pipeline
  jump() { this.snap = 2; }                                  // after a jump the eye is adapted at once and nothing is blurred
  render(dt) {
    const { r, cam, o, c } = this; this.bind(); const { T } = this, { w, h } = this; r.render(this.scene, cam); const E = cam.matrixWorld.elements, at = new THREE.Vector3(E[12], E[13], E[14]);
    c.uNF.value.set(cam.near, cam.far); c.uP.value.set(cam.aspect * Math.tan(cam.fov * Math.PI / 360) / cam.zoom, Math.tan(cam.fov * Math.PI / 360) / cam.zoom, 0, 0); c.uView.value.extractRotation(cam.matrixWorld); c.uFrame.value++;
    let src = T.main; const run = (pass, to, u = {}) => { for (const k in u) { const q = pass.u[k]; if (q.value?.isVector2 && Array.isArray(u[k])) q.value.set(...u[k]); else q.value = u[k]; } pass.draw(r, to); };
    if (this.dof) { T.lens ||= target(w, h); this.lens.u.uFocus.value.copy(this.dof); run(this.lens, T.lens, { tC: src.texture, uSize: [w, h] }); src = T.lens; }
    let from = src; this.glow.forEach((t, i) => { run(this.down, t, { tA: from.texture, uPx: [1 / from.width, 1 / from.height], uFirst: i ? 0 : 1 }); from = t; });
    const [a, b] = this.eyes, slow = 1 - Math.exp(-dt * 1.7); run(this.adapt, b, { tA: from.texture, tOld: a.texture, uK: this.snap > 0 ? 1 : slow }); this.eyes = [b, a];
    if (this.ao) { const px = [2 / w, 2 / h]; run(this.ao, T.ao, { uPx: px }); run(this.calm, T.ao2, { tA: T.ao.texture, uPx: px }); }
    if (this.rays) { const [A, B] = this.sky.maps, m = [A, B || A].map(q => q.l.shadow); run(this.rays, T.rays, { s0: m[0].map.depthTexture, s1: m[1].map.depthTexture, m0: m[0].matrix, m1: m[1].matrix, uCam: at }); run(this.calm, T.rays2, { tA: T.rays.texture, uPx: [4 / w, 4 / h] }); }
    if (this.ssr) { this.ssr.on = CLOUD[7] > .02 || this.keep > 0; run(this.ssr, T.ssr, { tC: src.texture, tB: (this.glow[1] || this.glow[0]).texture, uViewI: cam.matrixWorldInverse, uProj: cam.projectionMatrix, uCam: at, uPx: [2 / w, 2 / h] }); }
    for (let i = this.glow.length - 1; i > 0; i--) { const t = this.glow[i], to = this.glow[i - 1]; run(this.up, to, { tA: t.texture, uPx: [1 / t.width, 1 / t.height], uK: .85 }); }
    const n = this.glow.length, night = U.night.value, sum = (1 - .85 ** n) / .15; run(this.mix, T.last || null, { tC: src.texture, tB: this.glow[0].texture, tE: b.texture, tAO: T.ao2?.texture || null, tRay: T.rays2?.texture || null, tSSR: T.ssr?.texture || null, uPx: [1 / w, 1 / h], uSize: [w, h], uCam: at, uOld: this.old, uBlur: this.snap > 0 || !o.blur ? 0 : Math.min(1, .011 / Math.max(dt, .004)) * this.speed, uGlare: .05 + .045 * night, uSum: 1 / sum, uExp: this.exposure });
    if (T.last) run(this.edge, null, { tA: T.last.texture, uPx: [1 / w, 1 / h] }); r.setRenderTarget(null); this.old.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.snap--;
  }
}
