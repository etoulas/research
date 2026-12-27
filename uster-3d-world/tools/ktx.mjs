// usage: ktx.mjs KTX_DIR IN.rgba WIDTH HEIGHT OUT.ktx2 QUALITY    (KTX_DIR has node_modules/ktx2-encoder, MIT)
import fs from 'fs'; import path from 'path'; import { pathToFileURL } from 'url';
const [dir, i, w, h, o, q] = process.argv.slice(2);
const { encodeToKTX2 } = await import(pathToFileURL(path.resolve(dir, 'node_modules/ktx2-encoder/dist/node/index.js')).href);
const r = await encodeToKTX2(new Uint8Array(fs.readFileSync(i)), { isUASTC: false, generateMipmap: true, qualityLevel: +q, compressionLevel: 2, isPerceptual: true, isSetKTX2SRGBTransferFunc: true, enableDebug: false, imageDecoder: async b => ({ data: b, width: +w, height: +h }) });
fs.writeFileSync(o, r);
