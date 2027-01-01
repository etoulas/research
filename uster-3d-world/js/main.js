// Loads the town and runs the frame loop. What the player can do lives in the modes (walk.js, car.js, heli.js, chute.js).
import * as THREE from 'three';
import { makeNoise, U } from './materials.js';
import { World } from './world.js';
import { markings, Crossings, railway } from './town.js';
import { Details } from './details.js';
import { labels } from './labels.js';
import { Trees, Lawn } from './nature.js';
import { Props } from './props.js';
import { Traffic, People, Trains } from './actors.js';
import { Sky } from './sky.js';
import { Lights } from './lights.js';
import { View } from './pool.js';
import { CLOUD } from './air.js';
import { Post } from './post.js';
import { Fx } from './fx.js';
import { Actor } from './folk.js';
import { makeDetail } from './detail.js';
import { MODES, Governor, choose, watch, store, session } from './quality.js';
import { Settings, restart, back } from './settings.js';
import { usage } from './usage.js';
import { Stats, stopped, where } from './stats.js';
import { Harbour, lakeSigns } from './harbour.js';
import { Physics } from './physics.js';
import { Outlines } from './collide.js';
import { Interiors, moveSigns } from './interiors.js';
import { Cars } from './cars.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { TownMap, SPOTS } from './map.js';
import { Hud } from './hud.js';
import { Shop } from './shop.js';
import { Walk } from './walk.js';
import { Drive } from './car.js';
import { Helis, Fly } from './heli.js';
import { Chute } from './chute.js';
import { Weather } from './weather.js';
import { Birds } from './life.js';
import { Music } from './music.js';
import { Play } from './play.js';
import { Breaks } from './breaks.js';
import { Menu, Photo } from './menu.js';

const $ = s => document.querySelector(s), Q = new URLSearchParams(location.search), { clamp } = THREE.MathUtils;
const touch = matchMedia('(pointer:coarse)').matches && !matchMedia('(any-pointer:fine)').matches; if (touch) document.body.classList.add('touch');
const TOWERS = [[-74, 555], [399, 128]];                       // churches whose bells strike the hours
const progress = (text, k) => { if (choice.why === 'test') where('while loading: ' + text); $('#go').textContent = text; $('#bar i').style.width = k * 100 + '%'; return new Promise(r => setTimeout(r, 0)); };

let choice = await choose(); if (choice.why === 'test' && choice.died) { stopped('the browser gave up'); choice = await choose(); }
const q = { ...MODES[choice.key] }, more = parseFloat(new URLSearchParams(location.search).get('extras')); let r; if (!q.extras && more > 0) q.extras = Math.min(more, 1);      // ?extras=0.5 tries the small real things in the modes without them
try { r = new THREE.WebGLRenderer({ canvas: $('#c'), antialias: q.msaa && !q.post, powerPreference: 'high-performance' }); } catch (e) { $('#go').textContent = 'This browser cannot show 3D graphics'; throw e; }
r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = q.post ? THREE.NoToneMapping : THREE.CustomToneMapping; r.info.autoReset = false;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(68, 1, .12, q.view * 1.1); cam.rotation.order = 'YXZ'; let scale = 1;
const size = () => { r.setPixelRatio(scale * Math.min(devicePixelRatio, Math.sqrt(q.pixels / (innerWidth * innerHeight)))); r.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }; addEventListener('resize', size); size();

// Everything the modules share. The player's position is the feet on foot, otherwise the middle of the car or helicopter at ground level.
const p = { pos: new THREE.Vector3(), vy: 0, yaw: 0, pitch: 0, ground: true, bob: 0, car: null, heli: null, chute: null, v: 0, eye: 1.68, tp: !Q.has('test') || Q.has('story') };      // fp: inside a car or helicopter, tp: seen from outside on foot
const game = { r, scene, cam, touch, p, q, choice, playing: false, first: true, sound: new Sound(), quiet: Q.has('test') && !Q.has('story') }, settings = game.settings = new Settings(game, choice);
addEventListener('touchstart', () => { game.touch = true; document.body.classList.add('touch'); }, { once: true });      // a tablet that also has a mouse
addEventListener('pointerdown', () => { if (game.playing) { game.sound.start(); game.back = false; } });
game.leave = watch(choice.key, hidden => { if (hidden) return document.addEventListener('visibilitychange', () => restart(game), { once: true }); if (choice.why === 'test') stopped('out of graphics memory'); else if (choice.key !== 'fallback') store.set('safe', choice.key); restart(game); });

function credits(by) {                                       // who took the street images: everybody by name, and a link to each image whose photo is in the game. They were straightened and retouched, which the licence wants to be said
  const link = (to, text) => Object.assign(document.createElement('a'), { href: 'https://www.mapillary.com/app/' + to, target: '_blank', rel: 'noopener', textContent: text }), list = document.createElement('details'), names = Object.keys(by); list.append(Object.assign(document.createElement('summary'), { textContent: 'Names and images' }), ' ');
  for (const n of names.sort((a, b) => by[b].length - by[a].length || (a < b ? -1 : 1))) list.append(link('user/' + encodeURIComponent(n), n), ...by[n].map((k, i) => link('?pKey=' + k, i + 1)));
  $('#who').replaceChildren('Façades of 372 houses and direction signs © ' + names.length + ' contributors of Mapillary, straightened and retouched, CC BY-SA 4.0. ', list, ' ');
}

async function boot() {
  await progress('Loading map data', .05); const engine = Physics.load().then(R => ({ R }), e => ({ e })), world = new World(r, q), w = await world.open(), ter = world.ter;
  const limits = { x0: w.x0 + w.edge, x1: w.x1 - w.edge, z0: w.z0 + w.edge, z1: w.z1 - w.edge }; Object.assign(game, { world, w, ter, limits });
  const noise = world.pool.run('noise3', {}), { R, e } = await engine; if (!R) { console.error(e); throw Error(typeof WebAssembly === 'object' ? 'the physics engine did not load' : 'this browser has WebAssembly turned off, for example by Lockdown Mode'); }
  await progress('Shaping the terrain', .35); const phys = game.phys = new Physics(R, w, ter, limits), rails = railway(w, ter); phys.meshes(rails.userData.solid); makeNoise(q.fine); makeDetail(r, q.detail, q.grain[1]); const sky = new Sky(scene, r, q, await noise), post = game.post = q.post ? new Post(r, scene, cam, q, sky) : null; scene.add(ter.grp, rails, markings(w, ter), world.lake.grp, world.town.grp);
  credits(world.face.credits); await progress('Hanging the shop signs', .45); moveSigns(w); lakeSigns(w, ter); const harbour = new Harbour(world.lake, q, phys); scene.add(harbour.grp); const shops = labels(w, ter, q.aniso, q.text, world.small?.ways, world.face.own), trees = new Trees(w, ter, r, q, w.count.trees), props = new Props(ter, q, (...v) => phys.small(...v)), bars = new Crossings(ter), lawn = q.grass ? new Lawn(ter, U.noise, q.grass, q.meadow) : null, small = game.small = world.small ? new Details(world.small, ter, q, props, phys) : null; if (small) scene.add(small.grp);
  props.place('plate', shops.posts); for (const k in shops.signs) if (shops.signs[k].length) props.place(k, shops.signs[k]); scene.add(shops.mesh, trees.grp, props.grp, bars.mesh); if (lawn) scene.add(lawn.grp);
  const fx = game.fx = new Fx(q.fx); scene.add(fx.grp); const traffic = new Traffic(w, ter, q.traffic, q.autos), people = new People(traffic.net, ter, q.people, q.faces), trains = new Trains(w, ter), hero = game.hero = new Actor(people.folk); scene.add(traffic.grp, people.grp, trains.grp, hero.mesh);
  const solid = new Outlines(ter, phys), view = new View(ter); Object.assign(game, { sky, trees, props, traffic, people, trains, solid, view }); const rooms = game.rooms = new Interiors(game); const shop = game.shop = new Shop(game), cars = game.cars = new Cars(game), breaks = game.breaks = new Breaks(game); trains.solid(phys); const helis = game.helis = new Helis(game); scene.add(cars.sparks, helis.grp); const lights = game.lights = new Lights(game, q.lamps), weather = game.weather = new Weather(game, q.rain), birds = new Birds(ter, q.birds), music = game.music = new Music(game.sound); scene.add(lights.grp, weather.grp, birds.mesh); if (weather.sky) scene.add(weather.sky);

  // ---- ways of moving
  const walk = game.walk = new Walk(game), drive = game.drive = new Drive(game), fly = game.fly = new Fly(game), chute = game.chute = new Chute(game); scene.add(chute.grp); let mode = walk;
  const use = (m, ...a) => { mode.leave(); mode = m; m.enter(...a); };
  game.use = use; const act = () => {                         // talk, get in or out, buy
    if (game.photo.on || play.act()) return;
    if (p.car) { if (Math.abs(p.v) < 4) use(walk, ...drive.beside()); return; } if (p.heli) { if (fly.landed) use(walk, ...fly.beside()); else fly.out(); return; } if (p.chute) return; if (shop.at) return shop.toggle();
    const o = helis.pick(), c = drive.pick(); if (o) use(fly, o); else if (c) use(drive, c);
  };
  const place = game.place = (x, z, yaw = p.yaw, y) => {      // y: height of the feet, if they were on a roof for example
    x = clamp(x, limits.x0 + 1, limits.x1 - 1); z = clamp(z, limits.z0 + 1, limits.z1 - 1); const at = solid.free(x, z, y), up = y > ter.walk(x, z, y) + .5 && phys.fits(solid.body, { x, y: y + 1, z }) && !solid.shut(x, y, z); use(walk, ...(up ? [x, z, y] : at)); cars.near(p.pos); phys.sync(); p.yaw = yaw; hud.t = 0;
    world.at = { x: p.pos.x, z: p.pos.z }; post?.jump(); world.pump(); world.cull(); ter.update(p.pos, true); view.dirty = true; pace.skip();
  };
  const face = (x, z) => Math.atan2(p.pos.x - x, p.pos.z - z), go = s => { if (s[5]?.heli >= 0) helis.home(helis.list[s[5].heli]); place(s[1], s[2], p.yaw, s[5]?.y); p.yaw = face(s[3], s[4]); p.pitch = .04; walk.face = p.yaw + Math.PI; };
  const travel = async (x, z, then) => { if (world.find(x, z).geo < 2) { hud.tip.textContent = 'Loading this part of town'; game.playing = false; await world.near(x, z); game.playing = true; } then(); };

  const map = game.map = new TownMap(game, (a, z) => Array.isArray(a) ? travel(a[1], a[2], () => go(a)) : travel(a, z, () => place(a, z))), hud = game.hud = new Hud(game), play = game.play = new Play(game, !game.quiet); scene.add(play.grp); const photo = game.photo = new Photo(game); game.on = (what, hit) => { if (what === 'crash') play.crash(hit); };
  const hour = game.hour = (h, soft) => {                     // soft: time that simply passes
    const jump = Math.abs(h - (sky.hour ?? -9)) > .08; sky.setHour(h); if (jump && !soft) { sky.ambient(); post?.jump(); } const m = Math.floor(h * 60 + .5) % 1440; $('#clock').textContent = String(m / 60 | 0).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); $('#hour').value = h;
    props.bulb.emissiveIntensity = U.night.value * 6; shops.mesh.userData.glow.value = U.night.value * .75;
  }; $('#hour').oninput = e => hour(+e.target.value);
  const input = game.input = new Input(game, { KeyE: act, Space: () => { if (!play.skip() && !photo.on) mode.jump?.(); }, Enter: () => { if (photo.on) photo.take = true; else play.skip(); }, KeyJ: () => { if (play.on && !photo.on) play.taxi(); }, KeyX: () => play.again(false), KeyP: () => photo.toggle(), KeyL: () => { if (photo.on) photo.style(photo.k + 1); }, KeyF: () => { if (photo.on) photo.focus(photo.f + 1); }, Tab: () => { if (!photo.on) game.menu.toggle(); }, KeyM: () => map.toggle(), KeyO: () => settings.toggle(), KeyT: () => hour((sky.hour + 1.5) % 24), KeyR: () => { if (p.car) { music.tune(music.at + 1); hud.say(music.name); } }, KeyC: () => { if (p.car || p.heli || p.chute) p.fp = !p.fp; else p.tp = !p.tp; }, Escape: () => { shop.toggle(false); if (photo.on) photo.escape(); }, ...Object.fromEntries(shop.rows.flatMap((_, i) => ['Digit', 'Numpad'].map(k => [k + (i + 1), () => { if (!photo.on) shop.key(i); else if (i < 5) photo.style(i); }]))) });

  const segs = []; world.onchunk = (c, d) => {                              // everything a map piece brings along
    trees.add(d.trees, d.b); world.lake.reeds.add(d.reeds, ter); if (d.props.zebra) bars.add(d.props.zebra); small?.add(c, d); props.add(d.props, d.boxes); phys.add(c, d); solid.add(d); if (Q.has('test')) segs.push(d.segs); map.buildings(d.b); helis.arrive(c); view.dirty = true;
  };

  // ---- frame loop
  const broken = e => {                                      // the engine cannot go on after an error of its own: load again, at the same place unless that was just tried
    if (!(e instanceof WebAssembly.RuntimeError) || Q.has('test')) return; r.setAnimationLoop(null); const again = Date.now() - (session.get('broke') || 0) < 2e4; session.set('broke', Date.now()); if (again) game.first = true; restart(game);
  };
  const advance = game.advance = dt => {                     // physics and everything that moves, in fixed steps
    if (p.pos.y - ter.top(p.pos.x, p.pos.z, p.pos.y) < 70 && phys.near(p.pos.x, p.pos.z)) cars.near(p.pos);      // from high up nothing small can be hit
    try { phys.advance(dt, h => { breaks.step(h); trains.step(h); traffic.step(h, game); people.step(h, game); if (game.playing) { mode.step?.(h); shop.step(h); } rooms.step(h); cars.stir(h); helis.step(h); }, h => { cars.after(); traffic.after(cars); if (p.car) drive.after(h); helis.after(); }); } catch (e) { broken(e); throw e; } trains.show(phys.a); traffic.show(phys.a); cars.show(phys.a, view, props.things.get('bin')); cars.fly(dt); helis.show(phys.a, dt); chute.show(dt);
  };
  const pace = game.pace = new Governor(s => { scale = s.scale ?? 1; size(); lawn?.thin(s.lawn ?? 1); trees.R = q.trees * (s.trees ?? 1); sky.half = !!s.half; view.dirty = true; }, () => settings.slow());
  let last = 0; if (Q.has('test')) weather.auto = weather.run = false;
  const stats = game.stats = new Stats(game, usage); game.tick = (now, fixed) => tick(now, fixed);
  const tick = (now, fixed) => {
    const t0 = performance.now(), raw = now - last, dt = fixed ?? Math.min(.05, raw / 1000 || .016); last = now; if (!photo.on) U.time.value += dt; r.info.reset(); sky.update(dt); if (game.playing && !fixed) pace.frame(raw);
    if (photo.on) photo.update(dt); else { weather.update(dt); advance(dt); } if (photo.on) ; else if (game.playing) { mode.update(dt); play.update(dt); } else if (game.first) { const a = U.time.value * .02 + 2.2; cam.position.set(p.pos.x + Math.sin(a) * 95, p.pos.y + 34, p.pos.z + Math.cos(a) * 95); cam.lookAt(p.pos.x, p.pos.y + 6, p.pos.z); }
    if (!photo.on) hero.update(dt); if (game.shake > .002 && !photo.on) { const s = game.shake, t = U.time.value * 38; cam.rotation.x += Math.sin(t) * s * .018; cam.rotation.z += Math.sin(t * 1.37 + 1) * s * .022; cam.position.y += Math.sin(t * .83) * s * .03; game.shake *= Math.exp(-5 * dt); }
    const c = cam.position; if (c.y < ter.lake + .12 && world.lake.over(c.x, c.z)) c.y = ter.lake + .12; const high = Math.max(0, c.y - ter.top(c.x, c.z, c.y) - 4), up = Math.max(0, p.pos.y - ter.top(p.pos.x, p.pos.z, p.pos.y)),      // the camera never goes under water
      far = sky.reach(high) * 1.1; sky.rise(high); if (Math.abs(cam.far / far - 1) > .04) { cam.far = far; cam.updateProjectionMatrix(); }      // what is seen from above
    const seen = q.view < 5000 && ter.levels.hall(c.x, c.y, c.z) ? 300 : far / 1.1; world.update(mode.ahead?.() || p.pos); world.rise(high, seen); ter.update(p.pos, false, high, seen);      // in an underpass Fallback leaves out the town far away
    const refill = view.update(cam), night = U.night.value;
    trees.update(view, refill, cam, sky, r.domElement.height); const again = refill || props.stale; props.update(view, refill); small?.update(view, refill); if (!photo.on) breaks.update(dt, view, again); traffic.draw(props.cars, view, night, cars.used, props.beams, CLOUD[7], p.car); fx.update(dt); people.gap = p.tp || photo.on ? .95 : p.car || p.heli ? 0 : .4; people.draw(view, phys.a);      // nobody stands in front of the camera
    lawn?.follow(p.pos, high); world.lake.update(cam, scene.fog, post); harbour.update(p.pos, photo.on ? 0 : dt);
    rooms.update(dt); ter.pass.tick(dt); shop.update(); lights.update(dt); sky.follow(p.pos, p.yaw, view.steps, up); trees.far.cast(sky); if (game.playing) { if (!photo.on) birds.update(dt, game); const inside = !!p.car && p.fp; game.sound.scene(dt, { rain: weather.rain, wind: weather.now.wind, day: 1 - night, high, inside, hour: sky.hour, bell: Math.max(0, 1 - Math.min(...TOWERS.map(([x, z]) => Math.hypot(x - c.x, z - c.z))) / 900), lake: Math.max(0, 1 - world.lake.near / 90) }); music.update(!!p.car, inside); } if (game.playing && !photo.on) { hud.update(dt); play.marks.label(); } stats.begin(); if (post) post.render(dt); else r.render(scene, cam); photo.after(); stats.end(raw, t0);
  };

  const at = back(), old = !at && !game.quiet && play.save.at, [sx, sz] = at ? [at.x, at.z] : old ? [old[0], old[2]] : SPOTS[0].slice(1); at?.helis?.forEach((v, i) => { helis.list[i].at = v; }); shop.state = at?.shop; hour(at?.h ?? +(Q.get('t') || (game.quiet ? 10.5 : old ? old[4] : 7.4)));
  world.progress = () => progress('Raising the buildings', .5 + .045 * world.c.filter(c => c.geo === 2 && world.dist(c, p.pos) < 420).length);
  await world.near(sx, sz, 400, true); world.progress = null; if (at) { place(sx, sz, at.yaw, at.y); const o = helis.list[at.fly]; if (o?.ready) { use(fly, o); p.pos.set(o.x, o.y, o.z); p.yaw = at.yaw; } p.pitch = at.pitch; } else if (old) { place(sx, sz, old[3], old[1]); } else go(SPOTS[0]); game.menu = new Menu(game);
  await progress('Compiling materials', .96); sky.finish(); post?.bind(); r.compile(scene, cam); lights.warm(); tick(0, .016);
  document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) game.locked = true; else if (game.locked) { game.locked = false; photo.freed = performance.now(); if (!game.quiet && game.playing && !photo.on && !document.querySelector('.panel.open')) game.menu.toggle(); } });      // Escape frees the mouse and opens the menu
  addEventListener('beforeunload', () => { if (!game.fresh) play.store(); });
  const start = () => { game.first = false; game.playing = true; $('#start').style.display = 'none'; document.body.classList.add('on'); };
  $('#go').disabled = false; $('#go').textContent = play.save.done.length ? 'Continue' : 'Start'; $('#bar').style.visibility = 'hidden'; $('#go').onclick = () => { start(); game.sound.start(); input.lock(); }; if (at || choice.why === 'test') { game.back = true; start(); } game.loop = on => r.setAnimationLoop(on ? tick : null); if (!Q.has('test')) { game.loop(true); world.live = true; } game.ready = lights.prepare().then(() => lights.later()); if (choice.why === 'test') where('after loading'); if (choice.why === 'test') game.ready.then(() => stats.run());
  window.uster = {                                         // for tools/check.cjs and tools/shots.cjs
    game, choice, settings, pace, stats, post, p, birds, world, w, ter, trees, traffic, trains, people, cam, r, scene, sky, solid, view, lights, pp: props, spots: SPOTS, phys, cars, helis, fly, chute, rooms, shop, get segs() { return segs.flatMap(a => Array.from({ length: a.length / 5 }, (_, i) => a.subarray(i * 5, i * 5 + 5))); }, key_: input.keys, mv: input.stick,
    travel, go, place, face, hour, tick, start, act, enter: c => use(drive, c), board: o => use(fly, o), inside: (x, z) => solid.inside(x, z), map: () => map.toggle(), usage: () => usage(game), sim: dt => { advance(dt); mode.update(dt); play.update(dt); }
  };
}
boot().catch(e => { console.error(e); $('#go').textContent = 'Could not load: ' + e.message; });
