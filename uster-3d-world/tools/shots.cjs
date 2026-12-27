// Headless check: node tools/shots.cjs OUTDIR THREE_DIR name:x,z,lookX,lookZ,hour[,eye,pitch] ... or name:SPOT_INDEX
// Serves this folder, maps the three.js CDN to a local copy, takes screenshots and reports errors.
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const [out, three, ...shots] = process.argv.slice(2), root = path.join(__dirname, '..'), MT = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' };
(async () => {
  const srv = http.createServer((q, s) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { s.writeHead(e ? 404 : 200, { 'content-type': MT[path.extname(f)] || 'application/octet-stream' }); s.end(d); }); }).listen(0);
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), pg = await b.newPage({ viewport: { width: 1280, height: 720 } });
  pg.on('console', m => { if (/error|warn/.test(m.type())) console.log(m.type(), m.text().slice(0, 1500)); }); pg.on('pageerror', e => console.log('PAGEERROR', e.stack));
  await pg.route(/cdn\.jsdelivr\.net/, r => { const f = path.join(three, new URL(r.request().url()).pathname.replace(/^\/npm\/three@[\d.]+/, '')); r.fulfill({ path: f, contentType: 'text/javascript' }); }); await pg.route(/fonts\.googleapis/, r => r.abort());
  const t0 = Date.now(); await pg.goto(`http://localhost:${srv.address().port}/index.html?test&q=${process.env.Q || 'hi'}`); await pg.waitForFunction(() => window.uster || /Could/.test(document.querySelector('#go').textContent), null, { timeout: 150000 }); console.log('loaded', Date.now() - t0, 'ms', await pg.textContent('#go'));
  if (process.env.TITLE) await pg.screenshot({ path: `${out}/title.png` });
  await pg.evaluate(() => { uster.start(); });
  for (const s of shots) { const [n, a] = s.split(':'), v = a.split(',').map(Number); const t = Date.now(); const info = await pg.evaluate(([x, z, lx, lz, h, e, pitch]) => { const u = uster; if (z === undefined) u.go(u.spots[x]); else { u.place(x, z); u.p.yaw = u.face(lx, lz); } lx ??= 0; h ??= 11; u.p.pitch = pitch || 0; u.p.eye = e || 1.68; u.hour(h); for (let i = 0; i < 2; i++) u.tick(0, .03); return { calls: u.r.info.render.calls, tris: u.r.info.render.triangles, pos: u.p.pos.toArray().map(Math.round), where: document.querySelector('#where').textContent }; }, v); await pg.screenshot({ path: `${out}/${n}.png` }); console.log(n, JSON.stringify(info), Date.now() - t, 'ms'); }
  if (process.env.EVAL) { console.log(JSON.stringify(await pg.evaluate(process.env.EVAL))); await pg.screenshot({ path: `${out}/eval.png` }); }
  await b.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
