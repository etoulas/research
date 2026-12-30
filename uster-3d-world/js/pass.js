// One full-screen step of the picture pipeline: a triangle that covers the target, with its own small shader.
import * as THREE from 'three';

const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const VERT = 'in vec3 position;out vec2 v;void main(){v=position.xy*.5+.5;gl_Position=vec4(position.xy,1.,1.);}';

export class Pass {
  constructor(frag, uniforms, { defines = {}, blend } = {}) {      // blend: what to add to the target instead of replacing it
    this.u = uniforms; this.mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'precision highp float;' + VERT, fragmentShader: 'precision highp float;precision highp int;precision highp sampler3D;precision highp sampler2DShadow;in vec2 v;out vec4 o;\n' + frag, uniforms, defines, depthTest: false, depthWrite: false, toneMapped: false, ...(blend ? { blending: blend, transparent: true } : { blending: THREE.NoBlending }) });
    this.mesh = new THREE.Mesh(geo, this.mat); this.mesh.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.matrixWorldAutoUpdate = false; this.scene.add(this.mesh);
  }
  draw(r, target, layer) { const auto = r.autoClear; r.autoClear = false; r.setRenderTarget(target, layer); r.render(this.scene, cam); r.autoClear = auto; }
  dispose() { this.mat.dispose(); }
}
// a picture to draw into; f16: with values above 1
export function target(w, h, { f16 = true, format = THREE.RGBAFormat, filter = THREE.LinearFilter, ...more } = {}) {
  return new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: f16 ? THREE.HalfFloatType : THREE.UnsignedByteType, format, minFilter: filter, magFilter: filter, depthBuffer: false, generateMipmaps: false, colorSpace: THREE.NoColorSpace, ...more });
}
