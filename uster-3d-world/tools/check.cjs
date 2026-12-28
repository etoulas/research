// Pass/fail checks in a headless browser: node tools/check.cjs THREE_DIR [group ...]      groups run in parallel, about three minutes in all
const open = require('./page.cjs'), [three, ...pick] = process.argv.slice(2);
const budget = async ([calls, tris, mem]) => {                                   // draw calls, thousand triangles and MB at every place, also on frames that redraw the wide shadow
  const u = uster, i = u.r.info.render, c = [], t = []; await u.world.settle(); u.start(); u.r.setPixelRatio(1); u.r.setSize(64, 36, false); for (const s of u.spots) { u.go(s); await u.world.settle(); for (const h of [11, 22]) { u.hour(h); u.tick(0, .03); u.sky.steps = -1; u.tick(0, .03); c.push(i.calls); t.push(Math.round(i.triangles / 1e3)); } }
  const m = Math.round(u.usage().total), C = Math.max(...c), T = Math.max(...t); return [[`at most ${calls} draw calls`, C <= calls, C], [`at most ${tris} 000 triangles`, T <= tris, T + ' 000'], [`at most ${mem} MB of textures and shapes`, m <= mem, m]];
};
const G = {
  high: ['high', budget, false, [500, 2000, 350]], laptop: ['laptop', budget, false, [300, 1200, 200]], phone: ['phone', budget, false, [200, 800, 130]], fallback: ['fallback', budget, false, [120, 400, 70]],
  world: ['laptop&keep', async () => {                                            // every piece arrives, fits its neighbours and stands on the ground
    const u = uster, { world: W, w, ter } = u, R = []; await W.settle(); R.push(['all 25 chunks loaded', W.c.every(c => c.geo === 2) && !W.failed]);
    R.push(['tree count matches', u.trees.count === w.count.trees, u.trees.count]);
    let gap = 0; ter.update({ x: 0, z: 0 }, true); for (const m of ter.grp.children) { const p = m.geometry.attributes.position, s = m.geometry.boundingSphere; if (!s || s.radius > 500) continue; for (let i = 0; i < p.count; i += 7) { const d = ter.h(p.getX(i), p.getZ(i)) - p.getY(i); if (d < -.001 || d > 12.51) gap = Math.max(gap, Math.abs(d)); } }
    R.push(['ground meshes follow the height grid', gap === 0, gap]);
    let n = 0, fl = 0; for (const s of u.segs) for (const [x, z] of [[s[0], s[1]], [s[2], s[3]]]) { n++; if (s[4] < ter.h(x, z) + .3) fl++; } R.push(['walls end above ground (99,5 %)', fl / n < .005, `${fl} of ${n}`]);
    let out = 0; for (const c of W.c) for (const m of c.meshes) { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i += 11) if (!w.inside(m.position.x + p.getX(i) / 80, m.position.z + p.getZ(i) / 80, -260)) out++; } R.push(['no stray vertices', out === 0, out]);
    for (const s of u.spots) { u.go(s); if (u.inside(u.p.pos.x, u.p.pos.z)) R.push([`spot ${s[0]} is outside buildings`, false]); if (Math.hypot(u.p.pos.x - s[1], u.p.pos.z - s[2]) > 12) R.push([`spot ${s[0]} is close to its place`, false, u.p.pos.toArray().map(Math.round)]); }
    u.place(9999, -9999); R.push(['player stays inside the limits', w.inside(u.p.pos.x, u.p.pos.z, w.edge - .1), u.p.pos.toArray().map(Math.round)]); return R;
  }],
  stream: ['laptop', async () => {                                           // sharp textures follow the player, memory does not grow
    const u = uster, W = u.world, R = [], gl = u.r.getContext(), tex = []; let bad = 0;
    for (const [x, z] of [[42, 54], [-900, 900], [1430, -1430], [1430, 900], [-900, -1430], [256, -256], [42, 54]]) {
      u.place(x, z); await W.settle(); u.tick(0, .03); tex.push(u.r.info.memory.textures); const near = [...W.c].sort((a, b) => W.dist(a, W.at) - W.dist(b, W.at)).slice(0, 4);
      for (const s of W.sets) { if (near.some(c => c[s.key] !== 2)) bad++; s.slots.forEach((c, l) => { if (c && W.idx.image.data[(c.j * W.w.ni + c.i) * 2 + s.ch] !== l) bad++; }); if ([...W.idx.image.data].filter((v, i) => i % 2 === s.ch && v < 255).length !== s.slots.filter(Boolean).length) bad++; }
    }
    R.push(['nearest chunks are sharp after 7 jumps', bad === 0 && !W.failed, bad]); R.push(['texture count is stable', tex.at(-1) - tex[1] <= 1, tex]); R.push(['no graphics error', gl.getError() === 0]);
    const p = u.p.pos; p.set(0, 0, 0); for (let i = 0; i < 400; i++) { p.x = Math.sin(i / 60) * 1300 + 256; p.z = Math.cos(i / 47) * 1200 - 256; W.update(p); u.ter.update(p); if (i % 20 === 0) await new Promise(r => setTimeout(r, 15)); }
    await W.settle(); R.push(['ground blocks are recycled', u.ter.blocks.size <= 170, u.ter.blocks.size]); return R;
  }],
  walk: ['fallback', async () => {                                            // 2 400 running and jumping frames from every spot, turning at random
    const u = uster, R = [], hit = crossing(); await u.world.settle(); hit.build(); u.start(); let cross = 0, stuck = 0, far = 0, seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (const s of u.spots) { u.go(s); u.key_.KeyW = u.key_.ShiftLeft = 1; const p0 = u.p.pos.clone(); let m = 0; for (let i = 0; i < 2400; i++) { const { x, y, z } = u.p.pos; if (i % 90 === 0) u.p.yaw += (rnd() - .5) * 2.4; if (i % 200 === 60) u.p.vy = 4.6, u.p.ground = false; u.sim(1 / 30); const q = u.p.pos; m = Math.max(m, Math.hypot(q.x - p0.x, q.z - p0.z)); if (hit(x, z, q.x, q.z, y + 1)) cross++; } far = Math.max(far, m); if (m < 15) stuck++; if (!(u.p.pos.y > -40 && u.p.pos.y < 90)) R.push(['height is sane at ' + s[0], false, u.p.pos.y]); }
    u.key_.KeyW = u.key_.ShiftLeft = 0; R.push([`never through a wall in ${2400 * u.spots.length} steps`, cross === 0, cross], ['can walk away from every spot', stuck === 0, `${stuck} stuck, farthest ${Math.round(far)} m`]); return R;
  }],
  touch: ['phone', async () => {                                            // touch layout, reduced version, uncompressed photos
    const u = uster, R = []; await u.world.settle(); u.start(); u.tick(0, .03); R.push(['touch layout is on', document.body.classList.contains('touch')], ['four sharp pieces', u.world.sets.every(s => s.slots.length === 4 && s.slots.every(Boolean))], ['photos work without compression', u.world.format === 1023, u.world.format], ['no graphics error', u.r.getContext().getError() === 0]);
    const a = u.p.pos.clone(); u.mv.y = -.9; for (let i = 0; i < 60; i++) u.sim(1 / 30); u.mv.y = 0; R.push(['the stick moves the player', u.p.pos.distanceTo(a) > 3, u.p.pos.distanceTo(a).toFixed(1) + ' m']); const c = document.createElement('canvas'); c.width = c.height = 32; u.tick(0, .03); const x = c.getContext('2d'); x.drawImage(u.r.domElement, 0, 0, 32, 32); const d = x.getImageData(0, 0, 32, 32).data; R.push(['picture is not black', d.reduce((s, v) => s + v, 0) / d.length > 60]); return R;
  }, true],
  traffic: ['high', async () => {                                          // cars and people keep out of buildings
    const u = uster, R = []; await u.world.settle(); const pk = u.pp.parked.filter(c => u.inside(c.x, c.z)).length; R.push(['parked cars outside buildings', pk === 0, `${pk} of ${u.pp.parked.length}`]);
    let n = 0, bad = 0, near = 0, slow = 0, t = 0; for (const s of u.spots.slice(0, 14)) { u.go(s); for (let i = 0; i < 500; i++) { const a = performance.now(); u.sim(1 / 30); t += performance.now() - a; if (i % 25 || i < 100) continue; for (const c of u.traffic.c) { if (!c.e || !c.o.visible) continue; n++; const { x, z } = c.o.position; if (u.inside(x, z)) bad++; for (const d of u.traffic.c) if (d !== c && d.e && Math.hypot(d.o.position.x - x, d.o.position.z - z) < 1.6) near++; } } }
    R.push(['driving cars outside buildings (99,5 %)', n > 1000 && bad / n < .005, `${bad} of ${n}`], ['cars do not overlap (99 %)', near / n < .01, near], ['simulation step below 1 ms', t / 7000 < 1, (t / 7000).toFixed(2) + ' ms']); return R;
  }],
  drive: ['fallback', async () => {                                           // take cars at several places and drive them blindly
    const u = uster, R = [], hit = crossing(); await u.world.settle(); hit.build(); u.start(); let cross = 0, runs = 0, top = 0, seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (const s of u.spots) { u.go(s); const c = u.pp.parked.filter(q => !q.gone).sort((a, b) => Math.hypot(a.x - s[1], a.z - s[2]) - Math.hypot(b.x - s[1], b.z - s[2]))[0]; u.p.pos.set(c.x + 1, c.y, c.z + 1); u.enter(c); runs++; u.key_.KeyW = 1; for (let i = 0; i < 900; i++) { if (i % 40 === 0) { u.key_.KeyA = +(rnd() < .3); u.key_.KeyD = +(rnd() < .3); } const { x, y, z } = c; u.sim(1 / 30); top = Math.max(top, u.p.v); if (hit(x, z, c.x, c.z, y + 1)) cross++; } u.key_.KeyW = u.key_.KeyA = u.key_.KeyD = 0; u.p.v = 0; u.act(); }
    R.push(['cars never through a wall', cross === 0, cross], ['cars reach town speed', top * 3.6 > 50, Math.round(top * 3.6) + ' km/h'], ['getting out works', !u.p.car]); return R;
  }],
  pace: ['fallback', async () => {                                            // keeping the frame rate, on made-up devices
    const { Governor, STEPS, speed, learn, automatic } = await import('/js/quality.js'), u = uster, R = [], run = (cost, secs, sync = 1000 / 60) => { let set = 0, slow = 0, bad = 0, all = 0; const g = new Governor(() => set++, () => slow++); for (let t = 0; t < secs * 1000;) { const ms = Math.max(sync, Math.ceil(cost(STEPS[g.level], t) / 16.67 - .02) * 1000 / 60) + (Math.random() - .5) * .6; if (t > secs * 500) { all++; if (ms > 19) bad++; } g.frame(ms); t += ms; } return { level: g.level, set, slow, bad: bad / all }; };
    let x = run(() => 8, 60); R.push(['a fast device is left alone', x.level === 0 && x.set === 0, x]); x = run(s => 26 * (s.scale || 1) ** 2, 240); R.push(['a slower one gets a lower resolution and stays smooth', x.level > 0 && x.level < 4 && x.bad < .06, x]);
    x = run(() => 8, 120, 1000 / 30); R.push(['a 30 fps limit does not cost picture quality', x.level === 0 && x.slow === 0, x]); x = run(() => 90, 60); R.push(['a far too slow one gets a hint', x.slow > 0, x]); x = run((s, t) => t < 20000 ? 30 * (s.scale || 1) ** 2 : 9, 200); R.push(['quality comes back when there is room', x.level === 0, x]);
    const c = document.createElement('canvas'), k = speed(c.getContext('webgl2')); R.push(['speed test gives a number', k > 0, k]);
    const row = (key, fps) => ({ key, rows: [{ fps }, { fps: fps - 1 }] }), best = l => { learn(l); const b = automatic().key; localStorage.removeItem('uster.best'); localStorage.removeItem('uster.auto'); return b; };
    x = [best([row('fallback', 60), row('phone', 60), row('laptop', 59.9), row('high', 41)]), best([row('laptop', 60), row('high', 60)]), best([row('laptop', 60), { key: 'high', failed: 'x' }]), best([row('fallback', 30)]), automatic().key]; R.push(['automatic choice follows the benchmark', x.join() === 'laptop,high,laptop,fallback,fallback', x]);
    u.start(); u.pace.set(5); u.tick(0, .03); const low = u.r.domElement.width; u.pace.set(0); u.tick(0, .03); R.push(['steps change the resolution', low < u.r.domElement.width * .6, [low, u.r.domElement.width]]); return R;
  }],
  night: ['phone', async () => {                                             // dusk, a car and its headlight must not build shaders while playing
    const u = uster, R = []; await u.world.settle(); await u.game.ready; u.start(); u.hour(11); u.tick(0, .03); const n = u.r.info.programs.length; u.hour(23); u.tick(0, .03); u.tick(0, .03); const m = u.r.info.programs.length;
    const c = u.pp.parked.sort((a, b) => Math.hypot(a.x - u.p.pos.x, a.z - u.p.pos.z) - Math.hypot(b.x - u.p.pos.x, b.z - u.p.pos.z))[0]; u.enter(c); u.tick(0, .03); u.tick(0, .03); const k = u.r.info.programs.length; R.push(['no new shaders from day to night', m === n, [n, m]], ['none for a car at night', k === n, k], ['headlight is on', u.lights.beam.intensity > 50, u.lights.beam.intensity]); return R;
  }],
  stats: [null, async ({ pg, load, ready }) => {                              // the benchmark with the real frame loop, short and small
    const R = []; await pg.setViewportSize({ width: 320, height: 180 }); await load(pg, 'fallback', 'stats&leg=1'); await pg.evaluate(() => { uster.start(); return uster.stats.single(); });
    let t = await pg.inputValue('#result textarea'), n = t.split('\n').filter(l => /^(Station|Centre|Castle|Hegets|From)/.test(l)); R.push(['benchmark reports six places', n.length === 6 && n.every(l => +l.slice(15, 23).replace(',', '.') > 0), n[0]]); const s = await pg.textContent('#stats pre'); R.push(['overlay shows frames, load and memory', /fps/.test(s) && /draw calls/.test(s) && /MB/.test(s), s.split('\n')[1]]);
    const old = await pg.evaluate(() => { window.old = 1; sessionStorage.setItem('uster.test', JSON.stringify({ modes: ['fallback', 'phone', 'fallback'], i: 0, done: [] })); const p = uster.p.pos; uster.settings.start.why = 'url'; uster.settings.use('fallback'); return [p.x, p.z]; });
    await pg.waitForFunction(() => window.uster?.choice.key === 'phone' && uster.stats.busy, null, { timeout: 90000 }); await pg.evaluate(() => { uster.r.forceContextLoss(); }); await pg.waitForFunction(() => document.querySelector('#result.open') && window.uster, null, { timeout: 90000 });
    t = await pg.inputValue('#result textarea'); R.push(['all modes in a row, a failing one is reported', /\nFallback, /.test(t) && /\nPhone Pro: stopped/.test(t) && t.match(/\nFallback, /g).length === 2, t.split('\n').filter(l => /^(Fallback|Phone)/.test(l))]);
    const b = await pg.evaluate(() => [uster.choice.key, uster.choice.why, sessionStorage.getItem('uster.test')]); R.push(['then back to the normal mode', b[1] === 'own' && !b[2], b]); return R;
  }],
  modes: [null, async ({ pg, page, load, ready }) => {                       // the page's own choice, the settings menu, crashes
    const R = [], get = p => p.evaluate(() => { const { choice, p, sky, game } = uster; return { key: choice.key, why: choice.why, x: p.pos.x, z: p.pos.z, yaw: p.yaw, h: sky.hour, on: game.playing, note: document.querySelector('#note').textContent }; });
    const again = async (p, f) => { await p.evaluate(() => { window.old = 1; }); await f(); await p.waitForFunction(() => !window.old); await ready(p); return get(p); }, same = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) < .5 && Math.abs(a.yaw - b.yaw) < .01 && a.h === b.h && b.on;
    let a = await get(pg); R.push(['software drawing gets Fallback', a.key === 'fallback' && a.why === 'auto', a.key]);
    await pg.evaluate(() => { uster.start(); uster.go(uster.spots[10]); uster.hour(17); uster.tick(0, .03); }); a = await get(pg); let b = await again(pg, async () => { await pg.click('#setb'); await pg.click('[data-mode=phone]'); }); R.push(['menu changes the mode and comes back to the same place', b.key === 'phone' && b.why === 'own' && same(a, b), b]);
    b = await again(pg, () => pg.reload()); R.push(['choice is remembered, reloading is no crash', b.key === 'phone' && b.why === 'own', b.why]);
    const two = await load(await page()); b = await get(two); R.push(['a second window is no crash', b.why === 'own', b.why]); await two.close(); await pg.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    pg.goto('chrome://crash').catch(() => { }); await new Promise(r => pg.once('crash', r)); const p2 = await load(await page()); b = await get(p2); R.push(['after a crash it starts in Fallback and says so', b.key === 'fallback' && b.why === 'crash' && /unexpectedly/.test(b.note), b.note]);
    b = await again(p2, () => p2.click('#note button')); R.push(['one click goes back', b.key === 'phone' && b.why === 'own' && !b.note, b.key]);
    await p2.evaluate(() => { uster.start(); uster.go(uster.spots[4]); uster.tick(0, .03); }); a = await get(p2); b = await again(p2, () => p2.evaluate(() => { uster.r.forceContextLoss(); })); R.push(['lost graphics memory: Fallback at the same place', b.key === 'fallback' && b.why === 'crash' && same(a, b), b]); return R;
  }],
};
// installed in the page: does a step from (x,z) to (X,Z) pass a building wall that is higher than y?
const helper = () => { window.crossing = () => { const g = new Map(), k = (x, z) => x * 8192 + z, side = (ax, az, bx, bz, cx, cz) => (bx - ax) * (cz - az) - (cx - ax) * (bz - az), f = (x, z, X, Z, y) => (g.get(k(Math.floor(X / 16), Math.floor(Z / 16))) || []).some(w => w[4] > y && side(x, z, X, Z, w[0], w[1]) * side(x, z, X, Z, w[2], w[3]) < 0 && side(w[0], w[1], w[2], w[3], x, z) * side(w[0], w[1], w[2], w[3], X, Z) < 0);
  f.build = () => { for (const w of uster.segs) for (let i = Math.floor((Math.min(w[0], w[2]) - 2) / 16); i <= Math.floor((Math.max(w[0], w[2]) + 2) / 16); i++) for (let j = Math.floor((Math.min(w[1], w[3]) - 2) / 16); j <= Math.floor((Math.max(w[1], w[3]) + 2) / 16); j++) (g.get(k(i, j)) || g.set(k(i, j), []).get(k(i, j))).push(w); }; return f; }; };
(async () => {
  const names = pick.length ? pick : Object.keys(G); let bad = 0;
  const one = async n => { const t = Date.now(), [q, f, phone, arg] = G[n], tab = await open(three, q, phone), { pg, errors, ms, close } = tab; const l = [`${n} (loaded in ${ms} ms)`]; let R; try { await pg.evaluate(helper); R = q ? await pg.evaluate(f, arg) : await f(tab); } catch (e) { R = [['group ran', false, String(e.message).slice(0, 400)]]; } R.push(['no errors in the console', errors.length === 0, errors.slice(0, 3).join(' | ')]); for (const [k, ok, v] of R) { if (!ok) bad++; l.push(`  ${ok ? 'ok  ' : 'FAIL'} ${k}${v !== undefined && v !== '' ? ': ' + (typeof v === 'object' ? JSON.stringify(v) : v) : ''}`); } l.push(`  ${((Date.now() - t) / 1000).toFixed(0)} s`); console.log(l.join('\n')); await close(); };
  const q = [...names]; await Promise.all([0, 1, 2].map(async () => { while (q.length) await one(q.shift()); }));
  console.log(bad ? bad + ' checks failed' : 'all checks passed'); process.exit(bad ? 1 : 0);
})();
