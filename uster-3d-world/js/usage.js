// How much the graphics chip has to hold: textures, shadow maps and shapes. Browsers do not tell, so this adds it up.
import * as THREE from 'three';
import { G, U, FAC } from './materials.js';
import { DET } from './detail.js';

const FULL = { [THREE.RGBAFormat]: 4, [THREE.RGFormat]: 2, [THREE.RGIntegerFormat]: 2, [THREE.RedFormat]: 1, [THREE.DepthFormat]: 1 }, HALF = [THREE.RGB_S3TC_DXT1_Format, THREE.RGBA_S3TC_DXT1_Format, THREE.RGB_ETC1_Format, THREE.RGB_ETC2_Format, THREE.RGBA_PVRTC_4BPPV1_Format, THREE.RGB_PVRTC_4BPPV1_Format];
const SIZE = { [THREE.FloatType]: 4, [THREE.HalfFloatType]: 2, [THREE.UnsignedShortType]: 2, [THREE.UnsignedIntType]: 4 };

function bytes(t) {
  const i = t.userData.size ? { width: t.userData.size[0], height: t.userData.size[1] } : t.image || {}, px = (i.width || 0) * (i.height || 0) * (i.depth || 1), per = t.isCompressedTexture || t.isCompressedArrayTexture ? (HALF.includes(t.format) ? .5 : 1) : (FULL[t.format] || 4) * (SIZE[t.type] || 1);
  return px * per * (t.generateMipmaps || t.mipmaps?.length > 1 ? 4 / 3 : 1);
}
export function usage({ scene, sky }) {
  const tex = new Set(), att = new Set(), sum = { photos: 0, masks: 0, shadows: 0, 'other textures': 0, shapes: 0 }, add = (k, t) => { if (t?.isTexture && !tex.has(t)) { tex.add(t); sum[k] += bytes(t); } };
  for (const k of ['tPhoto', 'tOver', 'tFar']) add('photos', G[k].value); add('photos', FAC.tPic.value); add('other textures', FAC.tFac.value); add('masks', G.tMa.value); add('masks', G.tMb.value);
  for (const { l } of sky.maps) { add('shadows', l.shadow.map.texture); add('shadows', l.shadow.map.depthTexture); }
  add('other textures', U.noise.value); add('other textures', scene.environment); add('other textures', sky.noise3); add('other textures', DET.tDet.value); add('other textures', sky.clear.texture); for (const t of sky.maps3) add('other textures', t.texture);
  scene.traverse(o => {
    for (const m of [].concat(o.material || [])) for (const v of Object.values(m)) add('other textures', v); add('other textures', o.userData.tex); if (o.userData.u) for (const u of Object.values(o.userData.u)) add('other textures', u.value); if (!o.geometry) return;
    for (const a of [...Object.values(o.geometry.attributes), o.geometry.index, o.instanceMatrix, o.instanceColor]) if (a && !att.has(a)) { att.add(a); sum.shapes += a.bytes ?? a.array?.byteLength ?? 0; }
  });
  for (const k in sum) sum[k] /= 2 ** 20; sum.total = Object.values(sum).reduce((a, b) => a + b, 0); return sum;
}
