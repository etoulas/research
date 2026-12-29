// What the underpasses look like: one shape for all of them, with light that was calculated beforehand (tools/levels_light.py).
import * as THREE from 'three';
import { U } from './materials.js';
import { canvasTex, slim } from './town.js';
import { nearOnly } from './pool.js';

const FLICK = { value: 1 }, PUDDLE = { value: [[13.9, -21.4, 1.5], [-139.4, -106.6, 1.3], [-227.6, -209, 1.9], [-410.3, 92.6, 1.4], [132.2, 92.4, 1.1]].map(p => new THREE.Vector3(...p)) };

const FONT = '"Helvetica Neue",Arial,sans-serif';
function sheet(size) {                                       // posters, a door, signs and graffiti; all invented. The places are in CELLS in tools/build_levels.py
  return canvasTex(size, size, (c, W) => {
    const s = W / 1024, cell = (x, y, w, h, fn) => { c.save(); c.translate(x * s, y * s); c.scale(s, s); c.beginPath(); c.rect(0, 0, w, h); c.clip(); fn(w, h); c.restore(); }, text = (t, x, y, f, col, al = 'center', st = '700') => { c.font = `${st} ${f}px ${FONT}`; c.fillStyle = col; c.textAlign = al; c.fillText(t, x, y); }; c.fillStyle = '#8f8c86'; c.fillRect(0, 0, W, W);
    cell(6, 6, 244, 328, (w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#f7b24a'); g.addColorStop(.55, '#ef6f4c'); g.addColorStop(1, '#23527a'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.fillStyle = '#fff3cf'; c.beginPath(); c.arc(w * .66, h * .4, 34, 0, 7); c.fill(); c.fillStyle = '#183c5c'; for (let i = 0; i < 7; i++) c.fillRect(0, h * .62 + i * 14, w, 5); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(70, 196); c.lineTo(70, 122); c.lineTo(118, 196); c.fill(); c.fillRect(52, 200, 80, 9); text('SEEFEST', w / 2, 62, 44, '#fff'); text('Musik, Wurst und Feuerwerk', w / 2, 292, 15, '#fff', 'center', '500'); text('Samstag ab 16 Uhr', w / 2, 314, 15, '#fff', 'center', '500'); });
    cell(262, 6, 244, 328, (w, h) => { c.fillStyle = '#e9e3d2'; c.fillRect(0, 0, w, h); c.strokeStyle = '#c23b2e'; c.lineWidth = 9; for (const x of [78, 168]) { c.beginPath(); c.arc(x, 190, 36, 0, 7); c.stroke(); } c.strokeStyle = '#22333b'; c.lineWidth = 7; c.beginPath(); c.moveTo(78, 190); c.lineTo(108, 132); c.lineTo(152, 132); c.lineTo(168, 190); c.moveTo(108, 132); c.lineTo(126, 190); c.lineTo(152, 132); c.moveTo(98, 126); c.lineTo(118, 126); c.moveTo(150, 118); c.lineTo(168, 112); c.stroke(); text('VELOTAG', w / 2, 62, 42, '#22333b'); text('Flicken, putzen, losfahren', w / 2, 274, 16, '#22333b', 'center', '500'); text('Gratis-Check für alle', w / 2, 300, 16, '#c23b2e'); });
    cell(518, 6, 244, 328, (w, h) => { c.fillStyle = '#17213a'; c.fillRect(0, 0, w, h); const P = ['#e8b63a', '#d1495b', '#3aa6a0', '#ece7da']; for (let i = 0; i < 26; i++) { c.fillStyle = P[i % 4]; const x = (i * 71) % 220 + 12, y = 96 + (i * 53) % 130; i % 3 ? c.fillRect(x, y, 26, 12) : (c.beginPath(), c.arc(x, y, 11, 0, 7), c.fill()); } text('FLOHMARKT', w / 2, 58, 34, '#fff'); text('Trouvaillen und Kaffee', w / 2, 274, 17, '#fff', 'center', '500'); text('Jeden ersten Sonntag', w / 2, 300, 17, '#e8b63a'); });
    cell(774, 0, 250, 340, (w, h) => { c.fillStyle = '#5d676e'; c.fillRect(0, 0, w, h); c.fillStyle = '#4b545a'; c.fillRect(w / 2 - 3, 0, 5, h); for (const x of [18, w / 2 + 12]) { c.fillStyle = '#69747b'; c.fillRect(x, 16, w / 2 - 30, h - 32); } c.fillStyle = '#c9ccce'; c.fillRect(w / 2 - 22, 176, 12, 34); c.fillRect(w / 2 + 12, 176, 12, 34); c.fillStyle = '#f0efe9'; c.fillRect(36, 80, 74, 44); text('Kein', 73, 100, 17, '#333'); text('Durchgang', 73, 117, 13, '#333'); });
    ['↑  Gleise', '↑  Bahnhofplatz', '←  Zentrum', 'Ausgang  →'].forEach((t, i) => cell(i % 2 * 512, 338 + (i >> 1) * 85, 512, 88, (w, h) => { c.fillStyle = '#1f3f94'; c.fillRect(0, 0, w, h); c.textBaseline = 'middle'; text(t, i === 3 ? w - 28 : 28, h / 2 + 3, 52, '#fff', i === 3 ? 'right' : 'left', '600'); c.textBaseline = 'alphabetic'; }));
    const paint = [['ZACK', '#f2c230', '#1d2a6b'], ['moin', '#e0457b', '#f4f1ea'], ['KIWI', '#54b948', '#143d1c'], ['ufo!', '#39b7d8', '#10313d']]; c.clearRect(0, 512 * s, W, W - 512 * s);
    paint.forEach(([t, a, b], i) => cell(i % 2 * 512, 514 + (i >> 1) * 256, 512, 252, (w, h) => { c.translate(w / 2, h / 2 + 46); c.rotate((i % 2 ? 1 : -1) * .045); c.transform(1, 0, -.16, 1, 0, 0); c.lineJoin = 'round'; c.textAlign = 'center'; c.font = `900 ${i % 2 ? 158 : 166}px ${FONT}`; c.lineWidth = 30; c.strokeStyle = b; c.strokeText(t, 0, 0); c.lineWidth = 9; c.strokeStyle = '#f7f5ee'; c.strokeText(t, 0, 0); c.fillStyle = a; c.fillText(t, 0, 0); c.fillStyle = 'rgba(255,255,255,.4)'; for (let k = -3; k < 4; k++) { c.beginPath(); c.arc(k * 56 + 9, -88 + (k & 1) * 26, 7, 0, 7); c.fill(); } }));
  });
}

function material(map) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85 }); m.customProgramCacheKey = () => 'passage';
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uNight: U.night, tNoise: U.noise, tSheet: { value: map }, uFlick: FLICK, uPud: PUDDLE });
    s.vertexShader = 'attribute vec4 aL;attribute vec2 aU;attribute float aP;varying vec4 vL;varying vec2 vT;varying float vP;varying vec3 vW,vWN;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvL=aL*vec4(2.318,1.,2.318,1.);vT=aU*.01;vP=aP*255.;vW=position;vWN=normal;');
    const sun = '#if NUM_DIR_LIGHTS > 0 && defined( RE_Direct )', next = '#if ( NUM_RECT_AREA_LIGHTS > 0 ) && defined( RE_Direct_RectArea )', spot = '#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )', chunk = THREE.ShaderChunk.lights_fragment_begin; if (![sun, next, spot].every(m => chunk.includes(m))) throw Error('three.js has changed: light in underpasses');      // the first one is from sky.js
    const lights = chunk.replace(spot, 'reflectedLight.directDiffuse*=vL.w;reflectedLight.directSpecular*=vL.w;\n$&').replace(sun, 'vec3 dd_=reflectedLight.directDiffuse,ds_=reflectedLight.directSpecular;\n$&').replace(next, 'reflectedLight.directDiffuse=dd_+(reflectedLight.directDiffuse-dd_)*vL.w;reflectedLight.directSpecular=ds_+(reflectedLight.directSpecular-ds_)*vL.w;\n$&');      // sun, moon and street lamps only where the sky can be seen; headlights everywhere
    s.fragmentShader = `uniform float uNight,uFlick;uniform sampler2D tNoise,tSheet;uniform vec3 uPud[5];varying vec4 vL;varying vec2 vT;varying float vP;varying vec3 vW,vWN;float pR,pE;
    float line_(float x,float w,float a){return smoothstep(w+a,w-a,abs(fract(x+.5)-.5));}\n` + s.fragmentShader.replace('#include <color_fragment>', `
    vec3 col=vColor.rgb;int pat=int(vP+.5);vec3 an=abs(vWN);vec2 q=an.y>.6?vW.xz:vec2(dot(vW.xz,normalize(vec2(-vWN.z,vWN.x)+1e-5)),vW.y);vec4 n1=texture2D(tNoise,q*.21),n2=texture2D(tNoise,q*1.7),n3=texture2D(tNoise,q*.037);vec2 aa=fwidth(vT)+1e-4,sg=vec2(vT.x,100.-vT.y)*.01;vec4 pic=texture2D(tSheet,sg);pR=.86;pE=0.;
    float dist_=distance(vW,cameraPosition),near=1.-smoothstep(10.,45.,dist_);vec3 raw=col*(.8+.4*n1.g)*mix(1.,.86+.28*n2.r,near)*mix(1.,.72,smoothstep(.55,.8,n3.b)*(1.-an.y));
    if(pat==1)col=raw*(1.-.22*near*max(line_(q.x/2.4,.003,fwidth(q.x)/2.4),line_(q.y/1.25,.005,fwidth(q.y)/1.25))*step(an.y,.6));
    else if(pat==2){vec2 t=vT/.15,a=aa/.15;vec2 id=floor(t);float h=fract(sin(dot(id,vec2(12.98,78.23)))*43758.5),k=1.-smoothstep(.25,.6,max(a.x,a.y));float g=max(line_(t.x,.022,a.x),line_(t.y,.022,a.y))*k;
      col*=(.9+.2*h*k)*(.88+.24*n1.g);col=mix(col,vec3(.24,.235,.22),g*.8+.05*(1.-k));col*=mix(.55,1.,smoothstep(0.,.35,vT.y+.12*n2.g));pR=mix(.24,.8,g);}
    else if(pat==3){vec2 t=vT/.6,a=aa/.6;float k=1.-smoothstep(.2,.5,max(a.x,a.y)),h=fract(sin(dot(floor(t),vec2(39.3,11.1)))*43758.5);col=raw*(.93+.14*h*k);col*=1.-.45*k*max(line_(t.x,.006,a.x),line_(t.y,.006,a.y));}
    else if(pat==4)col=raw*.82;
    else if(pat==5){col=pic.rgb;pR=.35;}
    else if(pat==9){if(pic.a<.45)discard;col=pic.rgb*(.72+.4*n1.g);}
    else if(pat==6)pE=1.;else if(pat==7)pE=uFlick;else pR=.4;
    if(an.y>.9&&vWN.y>0.&&(pat==3||pat==4)){float w=9.;for(int i=0;i<5;i++)w=min(w,distance(vW.xz,uPud[i].xy)/uPud[i].z);float wet=smoothstep(.95,.8,w+(n1.b-.5)*.9);col*=mix(1.,.42,smoothstep(1.25,.8,w+(n1.b-.5)*.9));pR=mix(pR,.05,wet);}
    diffuseColor.rgb=col;`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=pR;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(1.,.95,.84)*pE*mix(1.5,1.1,uNight);').replace('#include <lights_fragment_begin>', lights)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
    float day_=1.-uNight;vec3 in_=(vL.x+vL.z*uFlick)*vec3(1.,.93,.8)*mix(1.05,.95,uNight)+vL.y*(day_*vec3(.9,.97,1.05)*1.6+uNight*vec3(.02,.025,.04));
    reflectedLight.indirectDiffuse=material.diffuseColor*(in_+.012);float fr_=pow(1.-clamp(dot(geometryNormal,geometryViewDir),0.,1.),4.);reflectedLight.indirectSpecular=reflectedLight.indirectSpecular*vL.y*.8+in_*fr_*mix(.0,.55,smoothstep(.45,.05,pR));`);      // puddles and tiles shine at a flat angle
  }; return m;
}

export class Passages {
  constructor(d, q) {
    this.places = d.places; this.lamps = d.places.flatMap(p => Array.from({ length: p.lamps.length / 3 }, (_, i) => Object.assign(new THREE.Vector3(...p.lamps.slice(i * 3, i * 3 + 3).map(v => v / 100)), { k: .1 }))); const g = new THREE.BufferGeometry(), a = (k, v, n, t) => g.setAttribute(k, new THREE.BufferAttribute(v, n, t)), rgb = new Uint8Array(d.c.length), pat = new Uint8Array(d.c.length / 4), C = new THREE.Color(); for (let i = 0; i < d.c.length; i += 4) { C.setRGB(d.c[i] / 255, d.c[i + 1] / 255, d.c[i + 2] / 255, THREE.SRGBColorSpace); rgb.set([C.r * 255 + .5, C.g * 255 + .5, C.b * 255 + .5, 255], i); pat[i / 4] = d.c[i + 3]; }
    a('position', d.p, 3); a('normal', d.n, 4, true); a('color', rgb, 4, true); a('aL', d.l, 4, true); a('aU', d.u, 2); a('aP', pat, 1, true); g.setIndex(new THREE.BufferAttribute(d.i, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4); slim(g);
    this.mesh = nearOnly(new THREE.Mesh(g, material(sheet(q.view > 5000 && q.masks > 4 ? 1024 : 512)))); this.mesh.receiveShadow = true; this.mesh.castShadow = this.all = q.things > .5; this.t = 0;      // all: with handrails and picture frames this.on = new Set(); this.show(new Set());
  }
  show(on) {                                                 // on: numbers of the places to draw. They are sorted from east to west, so one range of triangles is enough
    this.on = on; const l = [...on].sort((a, b) => a - b), { mesh: m, places: P } = this; m.visible = l.length > 0; if (!l.length) return; const a = P[l[0]], b = P[l.at(-1)]; m.geometry.setDrawRange(a.i[0], b.i[0] + b.i[this.all ? 1 : 2] - a.i[0]);
    const box = new THREE.Box3(); for (let k = l[0]; k <= l.at(-1); k++) box.union(new THREE.Box3(new THREE.Vector3(...P[k].box.slice(0, 3)), new THREE.Vector3(...P[k].box.slice(3)))); box.getBoundingSphere(m.geometry.boundingSphere);
  }
  tick(dt) { this.t += dt; const t = this.t * 7; FLICK.value = Math.sin(t * 1.7) + Math.sin(t * .61 + 1) + Math.sin(this.t * .37) * 1.4 > 1.1 ? (Math.sin(t * 9) > .2 ? .25 : .8) : 1; }      // a tube that is about to give up
}
