// Weather and passing time: how clouds, haze, rain and wind change into each other, falling rain that stops at roofs, lightning.
import * as THREE from 'three';
import { U } from './materials.js';
import { AIR, CLOUD } from './air.js';
import { OVER, GLOW } from './fx.js';
import { SOLID } from './physics.js';

// cover: clouds (0 to 1), thick: how dense, over: closed grey layer, haze, fog, dark, rain, wind; often: weight when the weather chooses itself
export const WEATHER = {
  clear: { name: 'Clear', cover: .24, thick: .4, over: 0, haze: .42, fog: 0, dark: 0, rain: 0, wind: .6, often: 3 },
  fair: { name: 'Fair', cover: .42, thick: .5, over: 0, haze: .55, fog: 0, dark: 0, rain: 0, wind: .8, often: 3.4 },
  cloudy: { name: 'Cloudy', cover: .74, thick: .8, over: .2, haze: .8, fog: 0, dark: .1, rain: 0, wind: 1.1, often: 3 },
  overcast: { name: 'Overcast', cover: 1, thick: 1, over: .9, haze: 1.1, fog: .01, dark: .1, rain: 0, wind: 1.1, often: 2 },
  rain: { name: 'Rain', cover: 1, thick: 1, over: 1, haze: 1.5, fog: .05, dark: .35, rain: .65, wind: 1.3, often: 2.4 },
  storm: { name: 'Thunderstorm', cover: 1, thick: 1, over: 1, haze: 1.7, fog: .07, dark: .8, rain: 1, wind: 2.5, often: 1 },
  fog: { name: 'Fog', cover: 1, thick: .8, over: .85, haze: 1.6, fog: 1, dark: 0, rain: 0, wind: .25, often: .9 }
};
const NEXT = { clear: ['fair', 'fair', 'cloudy'], fair: ['clear', 'cloudy', 'cloudy'], cloudy: ['fair', 'overcast', 'rain'], overcast: ['rain', 'cloudy', 'storm'], rain: ['overcast', 'storm', 'cloudy'], storm: ['rain', 'cloudy'], fog: ['fair', 'cloudy'] };
const KEYS = ['cover', 'thick', 'over', 'haze', 'fog', 'dark', 'rain', 'wind'], CHANGE = 26, HOUR = 170, N = 48, CELL = .8;      // seconds a change takes, seconds per hour of the day, cells and size of the map of roofs above the player

export class Weather {
  constructor(game, n) {                                     // n: how many drops at once
    this.game = game; this.now = { ...WEATHER.fair }; this.kind = 'fair'; this.rain = this.wet = 0; this.auto = true; this.run = true; this.left = 200; this.bolt = 0; this.t = CHANGE; this.tick = 0; this.i = 0; this.grp = new THREE.Group(); this.grp.visible = false; if (!n) return;
    const roof = this.roof = new THREE.DataTexture(new Float32Array(N * N).fill(-1e3), N, N, THREE.RedFormat, THREE.FloatType); roof.wrapS = roof.wrapT = THREE.RepeatWrapping; roof.minFilter = roof.magFilter = THREE.NearestFilter; roof.needsUpdate = true;
    const u = this.u = { uTime: U.time, tRoof: { value: roof }, uAt: { value: new THREE.Vector3() }, uFall: { value: new THREE.Vector3(1, -9, 0) }, uK: { value: 0 }, uGrey: AIR.uGrey, uAmb: AIR.uAmb, uNight: U.night, uFlash: AIR.uFlash }, HASH = 'float h1(float n){return fract(sin(n*12.9898)*43758.5453);}', head = 'uniform float uTime,uK,uNight,uFlash;uniform vec3 uAt,uFall;uniform sampler2D tRoof;attribute float aI;varying float a;varying vec2 v;' + HASH + `float roof(vec2 p){return texture2D(tRoof,(floor(p/${CELL})+.5)/${N}.).r;}`;
    const inst = (geo, n, mat) => { const g = new THREE.InstancedBufferGeometry().copy(geo), I = new Float32Array(n); for (let i = 0; i < n; i++) I[i] = i + 1; g.setAttribute('aI', new THREE.InstancedBufferAttribute(I, 1)); g.instanceCount = n; const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 6; this.grp.add(m); return m; };
    // drops: thin quads along their fall, in a box that moves with the camera
    this.drops = inst(new THREE.PlaneGeometry(1, 1), n, new THREE.ShaderMaterial({ ...OVER, side: THREE.DoubleSide, uniforms: u, vertexShader: head + `void main(){v=uv;const float R=15.,H=16.;float s=.8+.5*h1(aI*3.1);vec3 f=uFall*s,p=vec3(h1(aI)*2.*R,h1(aI+.37)*H,h1(aI+.71)*2.*R)+f*uTime;p.xz=mod(p.xz-uAt.xz,2.*R)-R+uAt.xz;p.y=mod(p.y-uAt.y,H)-H*.45+uAt.y;
      a=step(h1(aI*1.7),uK)*step(roof(p.xz),p.y);vec3 d=normalize(f),e=p-cameraPosition,w=normalize(cross(d,e));float l=length(e);a*=smoothstep(1.,3.5,l)*smoothstep(R,R*.6,l);gl_Position=a<.01?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(p+d*position.y*.44*s+w*position.x*max(.006,l*.0011),1.);}`,
      fragmentShader: 'uniform vec3 uGrey,uAmb;uniform float uNight,uFlash;varying float a;varying vec2 v;void main(){float k=smoothstep(0.,.5,v.x)*smoothstep(1.,.5,v.x)*smoothstep(0.,.35,v.y);gl_FragColor=vec4(uGrey*1.5+uAmb*.4+vec3(.05,.04,.03)*uNight+uFlash*2.,a*k*.42);}' }));
    // splashes where drops land: ground, roofs, car tops
    this.splash = inst(new THREE.PlaneGeometry(1, 1).translate(0, .5, 0), Math.round(n * .3), new THREE.ShaderMaterial({ ...OVER, uniforms: u, vertexShader: head + `varying float k;void main(){v=uv;const float R=11.;float t=uTime*(2.4+h1(aI)*1.4)+h1(aI+.5),c=floor(t);k=fract(t);vec2 q=vec2(h1(aI*1.3+c*.77),h1(aI*2.1+c*.53))*2.*R;q=mod(q-uAt.xz,2.*R)-R+uAt.xz;float y=roof(q);a=step(h1(aI*1.9),uK)*step(-900.,y);vec3 p=vec3(q.x,y+.01,q.y),e=p-cameraPosition;float l=length(e);a*=smoothstep(R,R*.5,l)*(1.-k);vec3 w=normalize(vec3(-e.z,0.,e.x));gl_Position=a<.01?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(p+w*position.x*(.03+.075*k)+vec3(0.,position.y*(.012+.045*sin(k*3.1)),0.),1.);}`,
      fragmentShader: 'uniform vec3 uGrey;uniform float uNight,uFlash;varying float a,k;varying vec2 v;void main(){vec2 q=vec2(v.x*2.-1.,v.y);float r=abs(length(q*vec2(1.,.9))-.75);float s=smoothstep(.22,.04,r)*(.55+.45*sin(atan(q.y,q.x)*9.));gl_FragColor=vec4(uGrey*1.25+vec3(.03,.025,.02)*uNight+uFlash*.3,a*s*.42);}' }));
    this.streak = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(240 * 3), 3)), new THREE.ShaderMaterial({ ...GLOW, uniforms: { k: { value: 0 } }, vertexShader: 'void main(){gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);gl_Position.z=min(gl_Position.z,gl_Position.w*.99999);}', fragmentShader: 'uniform float k;void main(){gl_FragColor=vec4(vec3(.75,.82,1.)*k*26.,1.);}' })); this.streak.frustumCulled = false; this.streak.visible = false; this.sky = new THREE.Group(); this.sky.add(this.streak);
  }
  get name() { return WEATHER[this.kind].name; }
  set(kind, at = false) {                                      // at: at once, for example while loading or after a night's sleep
    this.kind = kind; this.from = { ...this.now }; this.t = 0; this.left = 150 + Math.random() * 200; if (!at) return; Object.assign(this.now, WEATHER[kind]); this.t = CHANGE; this.rain = this.now.rain; this.wet = this.rain ? 1 : 0; this.apply(); this.game.sky.finish(); this.game.post?.jump(); for (let i = 0; i < N * N / 240; i++) this.roofs(240);
  }
  next() { const L = NEXT[this.kind].flatMap(k => Array(Math.round(WEATHER[k].often * 2)).fill(k)), h = this.game.sky.hour; this.set(h > 5 && h < 8 && Math.random() < .25 ? 'fog' : L[Math.random() * L.length | 0]); }
  apply() { const { sky } = this.game, w = sky.weather, n = this.now; for (const k of ['cover', 'thick', 'over', 'haze', 'fog', 'dark']) w[k] = n[k]; w.wet = this.wet; sky.relight(); }
  roofs(n) {                                                   // looks up from a few places per picture: how high is the first thing above the ground there?
    const { phys, cam } = this.game, d = this.roof.image.data, X = Math.floor(cam.position.x / CELL) - N / 2, Z = Math.floor(cam.position.z / CELL) - N / 2, top = cam.position.y + 34; for (let k = 0; k < n; k++) { const i = X + this.i % N, j = Z + (this.i / N | 0) % N; this.i = (this.i + 1) % (N * N); const r = phys.ray((i + .5) * CELL, top, (j + .5) * CELL, 0, -1, 0, 90, SOLID); d[((j % N + N) % N) * N + (i % N + N) % N] = r ? top - r.t : -1e3; } this.roof.needsUpdate = true;
  }
  strike() {                                                   // a flash with a branching bolt, thunder follows as fast as sound travels
    const { sky, cam, sound } = this.game, a = Math.random() * 6.28, D = 700 + Math.random() * 2600, x = cam.position.x + Math.cos(a) * D, z = cam.position.z + Math.sin(a) * D; sky.flash = 1; this.bolt = .28; sound.thunder?.(D);
    const p = this.streak.geometry.attributes.position, V = []; const arm = (x, y, z, n, s) => { for (let i = 0; i < n && V.length < 236 * 3; i++) { const X = x + (Math.random() - .5) * s, Y = y - s * (.35 + Math.random() * .3), Z = z + (Math.random() - .5) * s; V.push(x, y, z, X, Y, Z); if (Math.random() < .16 && n > 8) arm(X, Y, Z, n * .4 | 0, s * .7); x = X; y = Y; z = Z; if (y < cam.position.y - 60) return; } }; arm(x, 1150, z, 46, 70); p.array.fill(0); p.array.set(V); p.needsUpdate = true; this.streak.geometry.setDrawRange(0, V.length / 3); this.streak.visible = D < 5000;
  }
  update(dt) {
    const { game, now } = this, { sky, cam, ter, p } = game;
    if (this.t < CHANGE) { this.t += dt; const k = THREE.MathUtils.smoothstep(this.t, 0, CHANGE), to = WEATHER[this.kind]; for (const q of KEYS) now[q] = this.from[q] + (to[q] - this.from[q]) * k; this.dirty = true; }
    else if (this.auto && game.playing && (this.left -= dt) < 0) this.next();
    this.rain = now.rain; const wet = Math.min(1, Math.max(0, this.wet + (now.rain > .1 ? dt / 22 : now.fog > .3 && this.wet < .3 ? dt / 60 : -dt / 110))); if (Math.abs(wet - CLOUD[7]) > .004) { this.wet = wet; sky.weather.wet = wet; CLOUD[7] = wet; } this.wet = wet; U.wind.value = now.wind * (1 + .12 * Math.sin(U.time.value * .31));
    if (this.dirty && (this.tick -= dt) < 0) { this.tick = .4; this.dirty = this.t < CHANGE; this.apply(); }
    if (this.run && game.playing) { this.min = (this.min || 0) + dt; if (this.min > 2) { const h = (sky.hour + this.min / HOUR * (sky.hour > 22.5 || sky.hour < 4.5 ? 3 : 1)) % 24; this.min = 0; game.hour(h, true); } }
    if (this.kind === 'storm' && this.t > CHANGE * .5 && game.playing && Math.random() < dt / 9) this.strike(); if (this.bolt > 0) { this.bolt -= dt; this.streak.material.uniforms.k.value = Math.max(0, this.bolt / .28) * (Math.random() > .25 ? 1 : .2); if (this.bolt <= 0) this.streak.visible = false; }
    if (!this.u) return; const under = ter.levels.hall(cam.position.x, cam.position.y, cam.position.z); this.grp.visible = now.rain > .02 && !under; if (!this.grp.visible) return; this.roofs(p.car || p.heli ? 240 : 110); this.u.uAt.value.copy(cam.position); this.u.uK.value = now.rain; this.u.uFall.value.set(now.wind * 1.6, -9.5, now.wind * .7);
  }
}
