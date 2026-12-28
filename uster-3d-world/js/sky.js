// Sky dome with clouds, sun, image based lighting, and the sun with two shadow maps: a sharp one around the player that
// is redrawn every frame (or every other one, see half), and a wide one for everything that stands still, redrawn only when the player or the sun has moved.
// From the air both cover more ground.
import * as THREE from 'three';
import { U } from './materials.js';
const LAT = 47.35 * Math.PI / 180, DECL = 17 * Math.PI / 180;      // early August sun path

// Only the first directional light shines. The second one exists for its shadow map, used where the first one's ends.
{ const C = THREE.ShaderChunk, a = C.lights_fragment_begin.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )'), end = '#pragma unroll_loop_end\n#endif', b = C.lights_fragment_begin.indexOf(end, a) + end.length; if (a < 0 || b < a) throw Error('three.js has changed: sun shadows');
  const one = i => `getShadow(directionalShadowMap[${i}],directionalLightShadows[${i}].shadowMapSize,directionalLightShadows[${i}].shadowIntensity,directionalLightShadows[${i}].shadowBias,directionalLightShadows[${i}].shadowRadius,vDirectionalShadowCoord[${i}])`, edge = (i, a, b) => `smoothstep(${a},${b},max(abs(vDirectionalShadowCoord[${i}].x-.5),abs(vDirectionalShadowCoord[${i}].y-.5)))`;
  C.lights_fragment_begin = C.lights_fragment_begin.slice(0, a) + `#if NUM_DIR_LIGHTS > 0 && defined( RE_Direct )
  DirectionalLight directionalLight=directionalLights[0];getDirectionalLightInfo(directionalLight,directLight);
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  if(receiveShadow){float sh=1.;
    #if NUM_DIR_LIGHT_SHADOWS > 1
    float ed=${edge(0, '.42', '.49')};if(ed<1.)sh=${one(0)};if(ed>0.)sh=mix(sh,mix(${one(1)},1.,${edge(1, '.42', '.5')}),ed);
    #else
    sh=mix(${one(0)},1.,${edge(0, '.42', '.5')});
    #endif
    directLight.color*=sh;}
  #endif
  RE_Direct(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
#endif` + C.lights_fragment_begin.slice(b); }

export class Sky {
  constructor(scene, renderer, q) {
    this.scene = scene; this.r = renderer; this.pm = new THREE.PMREMGenerator(renderer); this.envScene = new THREE.Scene();
    this.u = { sun: { value: new THREE.Vector3() }, uTime: U.time, tNoise: U.noise, env: { value: 0 } };
    const mk = env => new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: !env, toneMapped: !env, uniforms: { ...this.u, env: { value: env } },
      vertexShader: `varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=${env ? 'p' : 'p.xyww'};}`,
      fragmentShader: `varying vec3 d;uniform vec3 sun;uniform float uTime,env;uniform sampler2D tNoise;
      void main(){vec3 v=normalize(d);float h=max(v.y,0.),s=sun.y,mu=dot(v,sun);
        float day=smoothstep(-.12,.22,s),gold=smoothstep(-.18,.02,s)*(1.-smoothstep(.08,.4,s));
        vec3 zen=mix(vec3(.004,.008,.022),vec3(.075,.21,.56),day),hor=mix(vec3(.014,.02,.04),vec3(.52,.68,.86),day);
        hor=mix(hor,vec3(1.,.50,.22),gold*(.35+.65*pow(max(mu*.5+.5,0.),3.)));
        vec3 c=mix(hor,zen,pow(smoothstep(0.,1.,h),.52));
        c+=vec3(1.,.8,.55)*(pow(max(mu,0.),8.)*.12+pow(max(mu,0.),180.)*.5)*max(day,gold);
        if(v.y>.015){vec2 q=v.xz/(v.y+.12)*.055+uTime*.0006;float n=texture2D(tNoise,q).g*.62+texture2D(tNoise,q*3.1+.3).b*.28+texture2D(tNoise,q*9.7).g*.13;
          float dens=smoothstep(.55,.82,n);float n2=texture2D(tNoise,q+sun.xz*.012).g*.62+texture2D(tNoise,q*3.1+.3+sun.xz*.03).b*.28+.065;
          vec3 lit=mix(vec3(.02,.025,.04),vec3(1.05,1.03,1.),day);lit=mix(lit,vec3(1.1,.55,.32),gold*.8);
          vec3 cl=lit*mix(1.,.62,smoothstep(.5,.85,n2))+vec3(.5)*pow(max(mu,0.),12.)*day;c=mix(c,cl,dens*.88*smoothstep(.015,.16,v.y));}
        float st=step(.9975,texture2D(tNoise,v.xz/(1.+v.y)*3.7).r)*(1.-day)*(1.-gold);c+=st*.5*step(.05,v.y);
        if(env>.5){c=mix(c,vec3(dot(c,vec3(.3,.5,.2)))*vec3(1.04,1.,.95),.62)*1.25;if(v.y<0.)c=mix(hor*.45,vec3(.26,.25,.21)*(day*.9+.03),smoothstep(0.,-.12,v.y));}
        else c+=smoothstep(.99985,.99993,mu)*vec3(14.,11.,7.)*smoothstep(-.03,.03,s);
        gl_FragColor=vec4(c,1.);${env ? '' : '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>'}}`
    }));
    this.dome = mk(0); this.dome.frustumCulled = false; this.dome.renderOrder = -1; scene.add(this.dome);
    this.envScene.add(mk(1));
    this.maps = [q.near, q.wide].filter(Boolean).map(([R, size]) => {
      const l = new THREE.DirectionalLight(0, 0), wide = R === q.wide[0], S = l.shadow; l.castShadow = true; S.mapSize.set(size, size); Object.assign(S.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 700 }); S.camera.updateProjectionMatrix(); S.camera.userData.wide = wide;
      S.bias = -.0002; S.normalBias = wide ? .11 : .05; S.radius = wide ? 1.3 : 2.4; S.autoUpdate = false; S.map = depthMap(size); scene.add(l, l.target); return { l, R, base: R, wide, at: new THREE.Vector3(1e9, 0, 0) };
    }); this.light = this.maps[0].l; this.steps = -1; this.half = false; this.n = 0; this.grow = 0; this.view = q.view;
    scene.fog = new THREE.FogExp2(0xffffff, q.view > 5000 ? .00042 : 1.9 / q.view); this.dir = this.u.sun.value;
  }
  setHour(h) {
    this.hour = h; const H = (h - 13.4) / 12 * Math.PI, sl = Math.sin(LAT), cl = Math.cos(LAT), sd = Math.sin(DECL), cd = Math.cos(DECL);
    const y = sl * sd + cl * cd * Math.cos(H), x = -cd * Math.sin(H), n = cl * sd - sl * cd * Math.cos(H);
    this.dir.set(x, y, -n).normalize();
    const day = THREE.MathUtils.smoothstep(y, -.1, .25), low = 1 - THREE.MathUtils.smoothstep(y, .05, .45);
    U.night.value = 1 - THREE.MathUtils.smoothstep(y, -.06, .14);
    this.moon = y < -.02; this.light.color.setRGB(1, .95 - low * .33, .86 - low * .55); this.light.intensity = 5.2 * THREE.MathUtils.smoothstep(y, -.01, .2);
    if (this.moon) { this.light.color.setRGB(.55, .68, 1); this.light.intensity = .16; }
    this.scene.fog.color.setRGB(.014, .02, .035).lerp(new THREE.Color(.55, .68, .82), day).lerp(new THREE.Color(.85, .5, .3), low * day * .45);
    const old = this.env; this.env = this.pm.fromScene(this.envScene, 0, .1, 10); this.scene.environment = this.env.texture; this.scene.environmentIntensity = 1.15; old?.dispose();
    this.r.toneMappingExposure = .9 + .45 * U.night.value; this.steps = -1;
  }
  reach(h) { return this.view > 5000 ? this.view : this.view + 2 * h; }      // how far the world is drawn from a height of h metres; the Fallback mode sees farther from above
  rise(h) {                                              // h: height of the camera above the ground
    const { fog } = this.scene; fog.density = this.view > 5000 ? .00042 / (1 + h / 1500) : 1.9 / this.reach(h);
    const g = Math.max(0, Math.log2(1 + Math.max(0, h - 25) / 90) * 2); if (Math.abs(g - this.grow) < .7) return; this.grow = Math.round(g); this.steps = -1;      // in steps, or shadow edges would crawl all the time
    for (const m of this.maps) { const k = 2 ** (this.grow / 2), R = m.R = Math.min(m.base * (m.wide ? 1 + (k - 1) * .6 : k), this.view > 5000 ? 1300 : 240), S = m.l.shadow; Object.assign(S.camera, { left: -R, right: R, top: R, bottom: -R, far: 700 + (R - m.base) * 2 }); S.camera.updateProjectionMatrix(); S.normalBias = (m.wide ? .11 : .05) * Math.sqrt(R / m.base); }
  }
  follow(p, yaw, steps, h = 0) {                         // steps: counts up when the set of static things around the player has changed; h: height of the player above the ground
    const d = this.moon ? new THREE.Vector3(.4, .8, .3).normalize() : this.dir.clone().setY(Math.max(this.dir.y, .06)).normalize(), x = new THREE.Vector3(0, 1, 0).cross(d).normalize(), y = d.clone().cross(x), fresh = steps !== this.steps; this.steps = steps; this.n++;
    for (const { l, R, base, wide, at } of this.maps) {
      const c = new THREE.Vector3().copy(p), ahead = wide ? (R - base) * .5 : R * .55; c.y -= h * THREE.MathUtils.smoothstep(h, 20, 80); c.x -= Math.sin(yaw) * ahead; c.z -= Math.cos(yaw) * ahead;      // the sharp map looks ahead, from high up both do
      if (wide ? !fresh && c.distanceTo(at) < Math.max(5, R * .05) : this.half && this.n & 1 && !fresh) continue; at.copy(c); l.shadow.needsUpdate = true; const t = 2 * R / l.shadow.mapSize.x;
      const a = Math.round(c.dot(x) / t) * t, b = Math.round(c.dot(y) / t) * t;                                                                          // snap to its pixels so edges do not crawl
      l.target.position.set(0, 0, 0).addScaledVector(x, a).addScaledVector(y, b).addScaledVector(d, c.dot(d)); l.position.copy(l.target.position).addScaledVector(d, l.shadow.camera.far / 2); l.target.updateMatrixWorld();
    }
  }
}
function depthMap(n) {                                   // three.js would add an unused colour picture and 32-bit depth: 8 instead of 3 bytes per pixel
  const t = new THREE.WebGLRenderTarget(n, n, { format: THREE.RedFormat, generateMipmaps: false }), d = t.depthTexture = new THREE.DepthTexture(n, n, THREE.UnsignedShortType); d.format = THREE.DepthFormat; d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; return t;
}
