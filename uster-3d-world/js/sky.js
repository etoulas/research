// Sky dome with clouds, sun, image based lighting and the shadow-casting sun light.
import * as THREE from 'three';
import { U } from './materials.js';
const LAT = 47.35 * Math.PI / 180, DECL = 17 * Math.PI / 180;      // early August sun path

export class Sky {
  constructor(scene, renderer, shadowSize) {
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
    this.light = new THREE.DirectionalLight(0xffffff, 3); const l = this.light; l.castShadow = true; l.shadow.mapSize.set(shadowSize, shadowSize);
    const R = this.R = shadowSize > 2048 ? 130 : 90; Object.assign(l.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 700 });
    l.shadow.bias = -.0002; l.shadow.normalBias = .06; l.shadow.radius = 2; scene.add(l, l.target);
    scene.fog = new THREE.FogExp2(0xffffff, .00042); this.dir = this.u.sun.value;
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
    this.r.toneMappingExposure = .9 + .45 * U.night.value;
  }
  follow(p) {
    const d = this.moon ? new THREE.Vector3(.4, .8, .3).normalize() : this.dir.clone().setY(Math.max(this.dir.y, .06)).normalize(), l = this.light, t = 2 * this.R / l.shadow.mapSize.x;
    // snap to shadow texels so edges do not crawl
    const z = d, x = new THREE.Vector3(0, 1, 0).cross(z).normalize(), y = z.clone().cross(x);
    const a = Math.round(p.dot(x) / t) * t, b = Math.round(p.dot(y) / t) * t, c = p.dot(z);
    l.target.position.set(0, 0, 0).addScaledVector(x, a).addScaledVector(y, b).addScaledVector(z, c);
    l.position.copy(l.target.position).addScaledVector(d, 350); l.target.updateMatrixWorld();
  }
}
