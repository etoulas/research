// Opens the world in a headless browser. three.js comes from a local copy instead of the CDN; errors are collected.
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), MT = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' };
module.exports = async (three, q = 'hi', phone = false) => {        // phone: touch screen in landscape, and no compressed texture formats at all
  const srv = http.createServer((q, s) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { s.writeHead(e ? 404 : 200, { 'content-type': MT[path.extname(f)] || 'application/octet-stream' }); s.end(d); }); }).listen(0), errors = [];
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), pg = await b.newPage(phone ? { viewport: { width: 874, height: 402 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 } : { viewport: { width: 1280, height: 720 } });
  if (phone) await pg.addInitScript(() => { const f = WebGL2RenderingContext.prototype.getExtension; WebGL2RenderingContext.prototype.getExtension = function (n) { return /compressed_texture|texture_compression/.test(n) ? null : f.call(this, n); }; });
  pg.on('console', m => { const t = m.text(); if (/error|warn/.test(m.type()) && !/GPU stall|ERR_FAILED/.test(t)) errors.push(m.type() + ' ' + t.slice(0, 1500)); }); pg.on('pageerror', e => errors.push('PAGEERROR ' + e.stack));
  await pg.route(/cdn\.jsdelivr\.net/, r => { const f = path.join(three, new URL(r.request().url()).pathname.replace(/^\/npm\/three@[\d.]+/, '')); r.fulfill({ path: f, contentType: f.endsWith('.wasm') ? 'application/wasm' : 'text/javascript', headers: { 'access-control-allow-origin': '*' } }); }); await pg.route(/fonts\.googleapis/, r => r.abort());
  const t0 = Date.now(); await pg.goto(`http://localhost:${srv.address().port}/index.html?test&q=${q}`); await pg.waitForFunction(() => window.uster || /Could/.test(document.querySelector('#go').textContent), null, { timeout: 150000 });
  return { pg, errors, ms: Date.now() - t0, close: async () => { await b.close(); srv.close(); } };
};
