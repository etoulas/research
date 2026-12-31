// Sky, clouds, sun and moon. The clear sky is calculated from the scattering of light in air and haze and kept in a small picture; the clouds are a second picture of the
// whole sky, drawn strip by strip so that no frame pays for all of it. Both also light the town. The sun has two shadow maps: a sharp one around the player that
// is redrawn every frame (or every other one, see half), and a wide one for everything that stands still, redrawn only when the player or the sun has moved.
// From the air both cover more ground.
import * as THREE from 'three';
import { U } from './materials.js';
import { AIR, CLOUD, SKYUV, COVER, SHADE, BASE, TOP } from './air.js';
import { Pass, target } from './pass.js';
const LAT = 47.35 * Math.PI / 180, DECL = 17 * Math.PI / 180, { smoothstep, clamp, lerp } = THREE.MathUtils;      // early August sun path
const SUN = 9.4;                                             // light of the sun above the air

// Only the first directional light shines. The second one exists for its shadow map, used where the first one's ends. Clouds and, on facades, the depth of the windows (SUN_K) take light away too.
{ const C = THREE.ShaderChunk, a = C.lights_fragment_begin.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )'), end = '#pragma unroll_loop_end\n#endif', b = C.lights_fragment_begin.indexOf(end, a) + end.length; if (a < 0 || b < a) throw Error('three.js has changed: sun shadows');
  const one = i => `getShadow(directionalShadowMap[${i}],directionalLightShadows[${i}].shadowMapSize,directionalLightShadows[${i}].shadowIntensity,directionalLightShadows[${i}].shadowBias,directionalLightShadows[${i}].shadowRadius,vDirectionalShadowCoord[${i}] LEAF_K(${i}))`, edge = (i, a, b) => `smoothstep(${a},${b},max(abs(vDirectionalShadowCoord[${i}].x-.5),abs(vDirectionalShadowCoord[${i}].y-.5)))`;
  C.lights_fragment_begin = C.lights_fragment_begin.slice(0, a) + `#if NUM_DIR_LIGHTS > 0 && defined( RE_Direct )
  DirectionalLight directionalLight=directionalLights[0];getDirectionalLightInfo(directionalLight,directLight);
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  #ifdef CROWN
  #define LEAF_K(i) +vec4(crownGo[i],0.)
  #else
  #define LEAF_K(i)
  #endif
  if(receiveShadow){float sh=1.;
    #if NUM_DIR_LIGHT_SHADOWS > 1
    float ed=${edge(0, '.42', '.49')};if(ed<1.)sh=${one(0)};if(ed>0.)sh=mix(sh,mix(${one(1)},1.,${edge(1, '.42', '.5')}),ed);
    #else
    sh=mix(${one(0)},1.,${edge(0, '.42', '.5')});
    #endif
    #ifdef SHADE_K
    sh=mix(1.,sh,SHADE_K);
    #endif
    directLight.color*=sh;}
  #endif
  directLight.color*=cloudShade(cameraPosition-(vec4(vViewPosition,0.)*viewMatrix).xyz);
  #ifdef CROWN
  directLight.color*=crownLit;
  #endif
  #ifdef SUN_K
  directLight.color*=SUN_K;
  #endif
  RE_Direct(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
#endif` + C.lights_fragment_begin.slice(b);
  C.lights_pars_begin = SHADE + C.lights_pars_begin; for (const k of ['standard', 'physical', 'lambert', 'phong', 'toon']) if (THREE.ShaderLib[k]) THREE.ShaderLib[k].uniforms.uCl = { value: CLOUD };
}

// ---- light in the air: Rayleigh, haze and ozone, single scattering plus a share for the light that is scattered again
const AIRMODEL = `const float Rg=6360.,Rt=6440.;const vec3 bR=vec3(5.802,13.558,33.1)*1e-3,bO=vec3(.650,1.881,.085)*1e-3;uniform float uTurb;
vec2 hit(vec3 o,vec3 d,float R){float b=dot(o,d),c=dot(o,o)-R*R,h=b*b-c;if(h<0.)return vec2(-1.);h=sqrt(h);return vec2(-b-h,-b+h);}
vec3 dens(float h){return vec3(exp(-h/8.),exp(-h/1.2),max(0.,1.-abs(h-25.)/15.));}
vec3 ext(vec3 d){return bR*d.x+vec3(4.44e-3*uTurb)*d.y+bO*d.z;}
vec3 toSun(vec3 p,vec3 s){float t=hit(p,s,Rt).y,l=length(p),e=dot(p,s)/l,g=-sqrt(max(0.,1.-Rg*Rg/(l*l)));vec3 a=vec3(0.);for(int i=0;i<7;i++){float k=(float(i)+.5)/7.;vec3 q=p+s*t*k*k;a+=ext(dens(max(0.,length(q)-Rg)))*t*2.*k/7.;}return exp(-a)*smoothstep(-.03,.03,e-g);}
`;
const sunlight = (y, turb, h0 = .5) => {                      // the same in JavaScript for the colour of the sunlight; y: sine of its height
  const Rg = 6360, Rt = 6440, bR = [5.802e-3, 13.558e-3, 33.1e-3], bO = [.65e-3, 1.881e-3, .085e-3], py = Rg + h0, c = Math.sqrt(Math.max(0, 1 - y * y)), t = -py * y + Math.sqrt(py * py * y * y + Rt * Rt - py * py), a = [0, 0, 0], N = 24;
  for (let i = 0; i < N; i++) { const k = (i + .5) / N, s = t * k * k, h = Math.max(0, Math.hypot(c * s, py + y * s) - Rg), w = t * 2 * k / N, r = Math.exp(-h / 8), m = 4.44e-3 * turb * Math.exp(-h / 1.2), o = Math.max(0, 1 - Math.abs(h - 25) / 15); for (let j = 0; j < 3; j++) a[j] += (bR[j] * r + m + bO[j] * o) * w; }
  return a.map(v => Math.exp(-v));
};

const DOME = env => `varying vec3 d;uniform vec4 uFogC;uniform sampler2D tSky,tCloudA,tCloudB,tNoise;uniform vec2 uSize;uniform float uMix,uDay,uTime,uFlash,uOver;uniform vec3 uSun,uSunCol,uHigh,uMoon,uAmb,uGrey;
${SKYUV}
float hg(float m,float g){return (1.-g*g)/(12.5664*pow(1.+g*g-2.*g*m,1.5));}
float stars(vec3 v){vec2 q=v.xz/(1.+v.y)*190.,i=floor(q),f=fract(q)-.5;vec3 r=fract(vec3(i.xyx)*vec3(.1031,.1030,.0973));r+=dot(r,r.yzx+33.33);r=fract((r.xxy+r.yzz)*r.zyx);float b=step(.93,r.x)*pow(r.y,5.)*3.5+step(.7,r.x)*.12*r.z;return b*smoothstep(.22,.02,length(f-(r.yz-.5)*.5))*(.75+.25*sin(uTime*3.+r.z*40.));}
void main(){vec3 v=normalize(d);vec3 c=texture2D(tSky,skyUv(v)).rgb;float up=smoothstep(-.01,.03,v.y);vec3 key=uSun.y>-.05?uSun:uMoon;float mu=dot(v,key);
  vec2 u=domeUv(v);vec4 cl=vec4(0.);for(int i=0;i<4;i++){vec2 q=u+(vec2(i&1,i>>1)*1.6-.8)*uSize;cl+=mix(texture2D(tCloudA,q),texture2D(tCloudB,q),uMix)*.25;}cl.xy*=cl.xy;
  ${env ? '' : `float night=1.-uDay;if(night>.01&&v.y>0.){c+=vec3(.75,.85,1.)*stars(v)*night*.55*smoothstep(0.,.25,v.y);
    float m=dot(v,uMoon);vec2 mq=vec2(dot(v,normalize(cross(uMoon,vec3(0.,1.,0.)))),dot(v,normalize(cross(uMoon,cross(uMoon,vec3(0.,1.,0.))))))*105.;float disc=1.-smoothstep(.93,1.,length(mq));c+=vec3(.95,.97,1.)*night*(disc*(.75+.5*texture2D(tNoise,mq*.09+.4).g)*smoothstep(-.3,.6,mq.x*.7+mq.y*.3+.55)*3.2+pow(max(m,0.),900.)*.35+pow(max(m,0.),60.)*.035);}
  c+=uSunCol*(smoothstep(.999955,.999978,dot(v,uSun))*90.)*smoothstep(-.012,.004,v.y);
  float cir=texture2D(tNoise,v.xz/(v.y+.2)*vec2(.045,.13)+uTime*.0002).g*texture2D(tNoise,v.xz/(v.y+.2)*vec2(.21,.33)+.3).b;c=mix(c,uAmb*1.3+uHigh*(.05+.12*hg(mu,.55)*3.),smoothstep(.22,.55,cir)*.34*up*(1.-uOver)*smoothstep(.02,.3,v.y));`}
  float ph=hg(mu,.72)*.55+hg(mu,-.18)*.35+.045;vec3 lit=uHigh*cl.x*ph*5.4+uAmb*(.42+.95*cl.y)+vec3(.8,.85,1.)*uFlash*(.4+cl.y);
  vec3 low=texture2D(tSky,skyUv(normalize(vec3(v.x,.035,v.z)))).rgb;low=mix(low,uGrey,uOver*.9);
  float haze=1.-exp(-1.1/max(v.y+.025,.012)*.065);vec3 cloud=mix(lit,low,haze);c=mix(cloud,c,mix(cl.z,1.,1.-up));
  c=mix(c,uGrey,uOver*mix(.82,.25,smoothstep(0.,.35,v.y))*(1.-up*smoothstep(.0,.5,v.y)*.5));
  ${env ? `c=mix(vec3(dot(c,vec3(.25,.6,.15))),c,.72);if(v.y<0.){vec3 g=(uSunCol*max(uSun.y,0.)*.32*(1.-uOver)+uAmb*2.6)*vec3(.19,.185,.16);c=mix(low*.7,g,smoothstep(0.,-.14,v.y));}` : ''}
  gl_FragColor=vec4(c,1.);${env ? '' : '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\ngl_FragColor.rgb=mix(uFogC.rgb,gl_FragColor.rgb,max(uFogC.w,smoothstep(-.02,.05,v.y)));'}}`;

export class Sky {
  constructor(scene, renderer, q, noise3) {                 // noise3: 64 x 64 x 64 points of cloud noise, two values each
    this.scene = scene; this.r = renderer; this.envSize = q.env; this.pm = new THREE.PMREMGenerator(renderer); this.envScene = new THREE.Scene(); this.weather = { cover: .42, thick: .5, over: 0, haze: .55, fog: 0, wet: 0 }; this.t = 0; this.flash = 0;
    this.haze = { value: new THREE.Vector4(0, 0, 0, q.post ? 1 : 0) };      // without the picture pipeline the sky below the horizon has the colour of the haze, or a dark band would show there from the air
    const mk = env => new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: !env, toneMapped: !env, uniforms: { ...AIR, uFogC: this.haze, tNoise: U.noise, uTime: U.time, uSize: { value: new THREE.Vector2(1 / q.sky[0], 1 / q.sky[1]) } },
      vertexShader: `varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=${env ? 'p' : 'p.xyww'};}`, fragmentShader: DOME(env)
    }));
    this.dome = mk(0); this.dome.frustumCulled = false; this.dome.renderOrder = -1; scene.add(this.dome); this.envScene.add(mk(1));
    // the clear sky
    this.turb = { value: 1 }; const wrap = { wrapS: THREE.RepeatWrapping }; this.clear = target(256, 128, wrap); AIR.tSky.value = this.clear.texture;
    this.air = new Pass(`uniform vec3 uSun,uMoon;uniform float uDay;` + SKYUV + AIRMODEL + `
      void main(){vec3 d=skyDir(v),p0=vec3(0.,Rg+.5,0.);float g=hit(p0,d,Rg).x,t1=g>0.?g:hit(p0,d,Rt).y,mu=dot(d,uSun);vec3 T=vec3(1.),L=vec3(0.),M=vec3(0.);
        float pr=.0596831*(1.+mu*mu),k=.78,pm=.1193662*((1.-k*k)*(1.+mu*mu))/((2.+k*k)*pow(1.+k*k-2.*k*mu,1.5));float last=0.;
        for(int i=0;i<28;i++){float s=(float(i)+1.)/28.;s=s*s*t1;float dt=s-last;vec3 q=p0+d*(last+dt*.5);last=s;vec3 n=dens(max(0.,length(q)-Rg)),e=ext(n),st=exp(-e*dt),S=toSun(q,uSun);
          vec3 sr=bR*n.x,sm=vec3(3.996e-3*uTurb)*n.y;vec3 in_=S*(sr*pr+sm*pm)+(S*.9+.1*toSun(q,normalize(uSun+vec3(0.,.12,0.))))*(sr+sm)*.031;L+=T*(in_-in_*st)/max(e,1e-6);T*=st;}
        vec3 c=L*${SUN.toFixed(2)};float up=max(d.y,0.),n=1.-uDay;c+=n*(vec3(.0055,.009,.020)*(1.-.55*sqrt(up))+vec3(.020,.0125,.0065)*exp(-up*7.));o=vec4(c,1.);}`, { uSun: AIR.uSun, uMoon: AIR.uMoon, uDay: AIR.uDay, uTurb: this.turb });
    // the clouds
    const n3 = new THREE.Data3DTexture(noise3, 64, 64, 64); n3.format = THREE.RGFormat; n3.wrapS = n3.wrapT = n3.wrapR = THREE.RepeatWrapping; n3.minFilter = n3.magFilter = THREE.LinearFilter; n3.unpackAlignment = 1; n3.needsUpdate = true; this.noise3 = n3;
    const [W, H] = q.sky; this.maps3 = [0, 1, 2].map(() => target(W, H, { f16: false, ...wrap })); this.strips = Math.ceil(H / 16); this.strip = 0; this.cu = { t3: { value: n3 }, uKey: { value: new THREE.Vector3() }, uThick: { value: .5 }, uCl: AIR.uCl };
    this.cloud = new Pass(`uniform sampler3D t3;uniform vec3 uKey;uniform float uThick;uniform vec4 uCl[2];const float B=${BASE.toFixed(2)},H=${(TOP - BASE).toFixed(2)};` + COVER + `
      float den(vec3 p,bool fine){float h=(p.y-B)/H;if(h<0.||h>1.)return 0.;float c=cover(p.xz,uCl[1].z);if(c<.01)return 0.;float top=mix(.3,1.,c)*mix(.55,1.,uThick);float pr=smoothstep(0.,.09,h)*(1.-smoothstep(top*.45,top,h));
        float b=texture(t3,p*vec3(.31,.42,.31)).r,d=pr*(.35+.65*c)*1.28-(1.-b)*.92;if(d<=0.)return 0.;if(fine){vec2 e=texture(t3,p*1.55+vec3(0.,.2,0.)).rg;d-=(1.-e.g)*.30*(1.-min(d*1.6,1.))+(1.-texture(t3,p*4.7).g)*.10;}return clamp(d*2.4,0.,1.);}
      void main(){float a=(v.x-.5)*6.2831853,l=v.y*v.y*1.5707963;vec3 d=vec3(cos(l)*cos(a),sin(l),cos(l)*sin(a));float R=6360.,b=R*d.y,t0=-b+sqrt(b*b+2.*R*B+B*B),t1=-b+sqrt(b*b+2.*R*(B+H)+(B+H)*(B+H));t1=min(t1,t0+14.);
        const int N=80;float dt=(t1-t0)/float(N),T=1.,L=0.,A=0.,j=.35+.3*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        if(t0<70.)for(int i=0;i<N;i++){float t=t0+dt*(float(i)+j);vec3 p=d*t;p.y=length(vec3(p.x,p.y+R,p.z))-R;float h=(p.y-B)/H;p.xz+=uCl[1].xy;float n=den(p,true);if(n<.004)continue;
          float od=0.,s=.07;vec3 q=p;for(int k=0;k<5;k++){q+=uKey*s;od+=den(q,k<2)*s;s*=1.75;}float ex=n*(9.+15.*uThick),be=max(exp(-od*17.),exp(-od*4.2)*.42)*(1.-.55*exp(-n*7.)),st=exp(-ex*dt);
          L+=T*(1.-st)*be;A+=T*(1.-st)*(.28+.72*h);T*=st;if(T<.015)break;}
        T=clamp((T-.015)/.985,0.,1.);o=vec4(sqrt(clamp(vec2(L,A)*1.0,0.,1.)),T,1.);}`, this.cu);
    this.maps = [q.near, q.wide].filter(Boolean).map(([R, size]) => {
      const l = new THREE.DirectionalLight(0, 0), wide = R === q.wide[0], S = l.shadow; l.castShadow = true; S.mapSize.set(size, size); Object.assign(S.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 700 }); S.camera.updateProjectionMatrix(); S.camera.userData.wide = wide;
      S.bias = -.0002; S.normalBias = wide ? .11 : .05; S.radius = wide ? 1.3 : 2.4; S.autoUpdate = false; S.map = depthMap(size); scene.add(l, l.target); return { l, R, base: R, wide, at: new THREE.Vector3(1e9, 0, 0) };
    }); this.light = this.maps[0].l; this.steps = -1; this.half = false; this.n = 0; this.grow = 0; this.view = q.view; this.base = q.view > 5000 ? .00042 : 1.9 / q.view;
    scene.fog = new THREE.FogExp2(0xffffff, this.base); this.dir = AIR.uSun.value; this.fogged = !!q.post;      // with the picture pipeline the haze is added there
  }
  setHour(h) {
    this.hour = h; const H = (h - 13.4) / 12 * Math.PI, sl = Math.sin(LAT), cl = Math.cos(LAT), sd = Math.sin(DECL), cd = Math.cos(DECL);
    const y = sl * sd + cl * cd * Math.cos(H), x = -cd * Math.sin(H), n = cl * sd - sl * cd * Math.cos(H);
    this.dir.set(x, y, -n).normalize(); this.relight(); this.steps = -1;
  }
  relight() {                                                // everything that follows from the sun and the weather
    const y = this.dir.y, w = this.weather, c3 = new THREE.Color(), day = smoothstep(y, -.12, .12), open = 1 - w.over;
    U.night.value = 1 - smoothstep(y, -.06, .14); this.moon = y < -.05; this.turb.value = .7 + w.haze * 1.3 + w.fog * 4; AIR.uDay.value = smoothstep(y, -.2, .02);
    const k = SUN * smoothstep(y, -.045, .02), s = sunlight(Math.max(y, -.02), this.turb.value), hi = sunlight(Math.max(y, -.03) + .035, this.turb.value * .6, 2); AIR.uSunCol.value.setRGB(s[0] * k, s[1] * k, s[2] * k); AIR.uHigh.value.setRGB(hi[0], hi[1], hi[2]).multiplyScalar(SUN * smoothstep(y, -.075, -.01));
    if (this.moon) AIR.uHigh.value.setRGB(.03, .038, .055);
    this.r.info.autoReset = false; this.air.draw(this.r, this.clear); this.r.setRenderTarget(null);
    // mean light of the sky: measured once from the same formula at noon, at sunset and at night
    const low = 1 - smoothstep(y, .02, .5); c3.setRGB(.235, .375, .62).lerp(new THREE.Color(.30, .27, .30), low * .8).multiplyScalar(lerp(.16, 1, smoothstep(y, -.03, .45)) * day); AIR.uAmb.value.copy(c3).add(new THREE.Color(.0075, .009, .0145).multiplyScalar(1 - day));
    const l = c3.r * .3 + c3.g * .55 + c3.b * .15; AIR.uGrey.value.setRGB(l * 1.02, l * 1.07, l * 1.12).multiplyScalar(lerp(1.35, .8, w.dark || 0)).add(new THREE.Color(.012, .0095, .0075).multiplyScalar(1 - day)); AIR.uAmb.value.lerp(AIR.uGrey.value, w.over * .75); AIR.uOver.value = w.over;
    if (this.moon) { this.light.color.setRGB(.55, .70, 1); this.light.intensity = .17 * open; } else { const m = Math.max(s[0], s[1], s[2], 1e-4); this.light.color.setRGB(s[0] / m, s[1] / m, s[2] / m); this.light.intensity = m * k * (1 - w.over * .93); }
    const f = this.scene.fog.color; f.setRGB(.46, .60, .78).lerp(new THREE.Color(.80, .50, .32), low * .5).multiplyScalar(day * lerp(.25, 1, smoothstep(y, -.03, .3))).add(new THREE.Color(.012, .014, .024).multiplyScalar(1 - day)).lerp(AIR.uGrey.value, w.over * .9);
    CLOUD[0] = this.dir.x; CLOUD[1] = Math.max(this.dir.y, .06); CLOUD[2] = this.dir.z; CLOUD[3] = this.moon ? 0 : .86 * open * smoothstep(y, 0, .12); CLOUD[6] = w.cover; CLOUD[7] = w.wet; this.cu.uThick.value = w.thick; this.cu.uKey.value.copy(this.moon ? AIR.uMoon.value : this.dir).setY(Math.max(.03, this.moon ? 1 : this.dir.y)).normalize();
    AIR.uFog.value.set(0, w.fog, .000075 * w.haze + w.fog * .006, lerp(170, 60, w.fog)); this.stale = true;
  }
  ambient() { const old = this.env; this.env = this.pm.fromScene(this.envScene, 0, .1, 10, { size: this.envSize }); this.scene.environment = this.env.texture; this.scene.environmentIntensity = 1; old?.dispose(); this.stale = false; this.since = 0; }      // light from the whole sky
  finish() { for (let i = 0; i < 2; i++) { this.strip = 0; for (let k = 0; k < this.strips; k++) this.draw(); } this.fade = 1; AIR.uMix.value = 1; this.ambient(); }      // all strips at once: while loading and after a jump in time
  draw() {                                                   // one strip of the next picture of the clouds; the finished one is faded in
    const { r } = this, [a, b, c] = this.maps3, h = Math.ceil(c.height / this.strips), y = this.strip * h; c.scissorTest = true; c.scissor.set(0, y, c.width, Math.min(h, c.height - y)); this.cloud.draw(r, c); r.setRenderTarget(null); if (++this.strip < this.strips) return;
    this.strip = 0; this.maps3 = [b, c, a]; AIR.tCloudA.value = b.texture; AIR.tCloudB.value = c.texture; this.fade = 0;
  }
  update(dt) {                                               // once per picture
    if (!this.fogged) { const c = this.scene.fog.color.clone().convertLinearToSRGB(); this.haze.value.set(c.r, c.g, c.b, 0); }
    CLOUD[4] = (CLOUD[4] + dt * .011) % 900; CLOUD[5] = (CLOUD[5] + dt * .0045) % 900; this.draw(); this.fade = Math.min(1, (this.fade || 0) + 1 / this.strips); AIR.uMix.value = this.fade;
    this.flash = Math.max(0, this.flash - dt * 3.2); AIR.uFlash.value = this.flash * (.55 + .45 * Math.sin(this.flash * 40)); this.since = (this.since || 0) + dt; if (this.stale && this.since > .25 || this.since > 20) this.ambient();
  }
  reach(h) { return this.view > 5000 ? this.view : this.view + 1.7 * h; }      // how far the world is drawn from a height of h metres; the Fallback mode sees farther from above
  rise(h) {                                              // h: height of the camera above the ground
    const { fog } = this.scene, over = 1 + this.weather.fog * 8 + this.weather.over; fog.density = this.fogged ? 1e-7 : over * (this.view > 5000 ? .00042 / (1 + h / 1500) : 1.9 / this.reach(h));
    const g = Math.max(0, Math.log2(1 + Math.max(0, h - 25) / 90) * 2); if (Math.abs(g - this.grow) < .7) return; this.grow = Math.round(g); this.steps = -1;      // in steps, or shadow edges would crawl all the time
    for (const m of this.maps) { const k = 2 ** (this.grow / 2), R = m.R = Math.min(m.base * (m.wide ? 1 + (k - 1) * .6 : k), this.view > 5000 ? 1300 : 170), S = m.l.shadow; Object.assign(S.camera, { left: -R, right: R, top: R, bottom: -R, far: 700 + (R - m.base) * 2 }); S.camera.updateProjectionMatrix(); S.normalBias = (m.wide ? .11 : .05) * Math.sqrt(R / m.base); }
  }
  follow(p, yaw, steps, h = 0) {                         // steps: counts up when the set of static things around the player has changed; h: height of the player above the ground
    const d = this.moon ? AIR.uMoon.value.clone() : this.dir.clone().setY(Math.max(this.dir.y, .06)).normalize(), x = new THREE.Vector3(0, 1, 0).cross(d).normalize(), y = d.clone().cross(x), fresh = steps !== this.steps; this.steps = steps; this.n++;
    for (const { l, R, base, wide, at } of this.maps) {
      if (this.view < 5000 && !(l.shadow.intensity = 1 - smoothstep(h, 260, 420))) { at.x = 1e9; continue; }      // Fallback: from high up the shadows would only cover a patch in the middle
      const c = new THREE.Vector3().copy(p), ahead = wide ? (R - base) * .5 : R * .55; c.y -= h * smoothstep(h, 20, 80); c.x -= Math.sin(yaw) * ahead; c.z -= Math.cos(yaw) * ahead;      // the sharp map looks ahead, from high up both do
      if (wide ? !fresh && c.distanceTo(at) < Math.max(5, R * .05) : this.half && this.n & 1 && !fresh) continue; at.copy(c); l.shadow.needsUpdate = true; const t = 2 * R / l.shadow.mapSize.x;
      const a = Math.round(c.dot(x) / t) * t, b = Math.round(c.dot(y) / t) * t;                                                                          // snap to its pixels so edges do not crawl
      l.target.position.set(0, 0, 0).addScaledVector(x, a).addScaledVector(y, b).addScaledVector(d, c.dot(d)); l.position.copy(l.target.position).addScaledVector(d, l.shadow.camera.far / 2); l.target.updateMatrixWorld();
    }
  }
}
function depthMap(n) {                                   // three.js would add an unused colour picture and 32-bit depth: 8 instead of 3 bytes per pixel
  const t = new THREE.WebGLRenderTarget(n, n, { format: THREE.RedFormat, generateMipmaps: false }), d = t.depthTexture = new THREE.DepthTexture(n, n, THREE.UnsignedShortType); d.format = THREE.DepthFormat; d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; return t;
}
