// Screenshots: node tools/shots.cjs OUTDIR THREE_DIR name:x,z,lookX,lookZ,hour[,eye,pitch] ... or name:SPOT_INDEX
// Q=high, laptop, phone or fallback picks the mode (laptop if not given), TITLE=1 adds the title screen, EVAL=... runs a script in the page and prints its result, OPT='test&story' switches the tasks on, SCALE=2 doubles the pixels.
const [out, three, ...shots] = process.argv.slice(2);
(async () => {
  const { pg, errors, ms, close } = await require('./page.cjs')(three, process.env.Q); console.log('loaded', ms, 'ms', await pg.textContent('#go'));
  if (process.env.TITLE) await pg.screenshot({ path: `${out}/title.png` });
  await pg.evaluate(async () => { await uster.world.settle(); uster.start(); });
  for (const s of shots) { const [n, a] = s.split(':'), v = a.split(',').map(Number); const t = Date.now(); const info = await pg.evaluate(async ([x, z, lx, lz, h, e, pitch]) => { const u = uster; if (z === undefined) u.go(u.spots[x]); else { u.place(x, z); u.p.yaw = u.face(lx, lz); } lx ??= 0; h ??= 11; u.p.pitch = pitch || 0; u.p.eye = e || 1.68; u.hour(h); await u.world.settle(); u.sky.finish(); for (let i = 0; i < 2; i++) u.tick(0, .03); return { calls: u.r.info.render.calls, tris: u.r.info.render.triangles, pos: u.p.pos.toArray().map(Math.round), where: document.querySelector('#where').textContent }; }, v); await pg.screenshot({ path: `${out}/${n}.png` }); console.log(n, JSON.stringify(info), Date.now() - t, 'ms'); }
  if (process.env.EVAL) { console.log(JSON.stringify(await pg.evaluate(process.env.EVAL))); await pg.screenshot({ path: `${out}/eval.png` }); }
  for (const e of errors) console.log(e); await close();
})().catch(e => { console.error(e); process.exit(1); });
