// Loads the town and runs the frame loop. What the player can do lives in the modes (walk.js, car.js).
import * as THREE from 'three';
import { makeNoise, U } from './materials.js';
import { World } from './world.js';
import { markings, crossings, railway, signs } from './town.js';
import { Trees, grass } from './nature.js';
import { Props } from './props.js';
import { Traffic, People, Trains } from './actors.js';
import { Sky } from './sky.js';
import { Obstacles } from './collide.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { TownMap, SPOTS } from './map.js';
import { Hud } from './hud.js';
import { Walk } from './walk.js';
import { Drive } from './car.js';

const $ = s => document.querySelector(s), Q = new URLSearchParams(location.search), { clamp } = THREE.MathUtils;
const touch = matchMedia('(pointer:coarse)').matches && !matchMedia('(any-pointer:fine)').matches, hi = !touch && Q.get('q') !== 'low'; if (touch) document.body.classList.add('touch');
const progress = (text, k) => { $('#go').textContent = text; $('#bar i').style.width = k * 100 + '%'; return new Promise(r => setTimeout(r, 0)); };

const r = new THREE.WebGLRenderer({ canvas: $('#c'), antialias: true, powerPreference: 'high-performance' });
r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping;
let pr = Math.min(devicePixelRatio, hi ? 1.75 : 1.25); r.setPixelRatio(pr);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(68, 1, .12, 9000); cam.rotation.order = 'YXZ';
const size = () => { r.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }; addEventListener('resize', size); size();

// Everything the modules share. The player's position is the feet on foot and the middle of the car when driving.
const p = { pos: new THREE.Vector3(), vy: 0, yaw: 0, pitch: 0, ground: true, bob: 0, car: null, v: 0, eye: 1.68 };
const game = { r, scene, cam, touch, p, playing: false, sound: new Sound() };

async function boot() {
  await progress('Loading map data', .05); const world = new World(r, hi ? 9 : 4), w = await world.open(), ter = world.ter;
  const limits = { x0: w.x0 + w.edge, x1: w.x1 - w.edge, z0: w.z0 + w.edge, z1: w.z1 - w.edge }; Object.assign(game, { world, w, ter, limits });
  await progress('Shaping the terrain', .35); makeNoise(); const sky = new Sky(scene, r, hi ? 4096 : 2048); scene.add(ter.grp, railway(w, ter), markings(w, ter));
  await progress('Hanging the shop signs', .45); const shops = signs(w, ter), trees = new Trees(ter, r, hi), lawn = grass(ter, hi ? 42000 : 9000), props = new Props(ter); scene.add(shops, trees.grp, lawn, props.grp);
  const traffic = new Traffic(w, ter, props.carGeos, hi ? 26 : 12), people = new People(traffic.net, ter, hi ? 46 : 18), trains = new Trains(w, ter); scene.add(traffic.grp, people.grp, trains.grp);
  const solid = new Obstacles(ter, limits); Object.assign(game, { sky, trees, props, traffic, people, trains, solid });
  const lamps = Array.from({ length: hi ? 5 : 2 }, () => { const l = new THREE.PointLight(0xffc98a, 0, 24, 1.6); scene.add(l); return l; });

  // ---- ways of moving
  const walk = game.walk = new Walk(game), drive = game.drive = new Drive(game); let mode = walk;
  const use = (m, ...a) => { mode.leave(); mode = m; m.enter(...a); };
  const act = () => { if (!p.car) { const c = drive.pick(); if (c) use(drive, c); } else if (Math.abs(p.v) < 4) { const at = drive.beside(); use(walk, ...at); } };
  const place = (x, z, yaw = p.yaw) => {
    use(walk, ...solid.free(clamp(x, limits.x0 + 1, limits.x1 - 1), clamp(z, limits.z0 + 1, limits.z1 - 1))); p.yaw = yaw; p.vy = 0; hud.t = 0;
    world.at = { x: p.pos.x, z: p.pos.z }; world.pump(); world.cull(); ter.update(p.pos, true); trees.update(p.pos, true);
  };
  const face = (x, z) => Math.atan2(p.pos.x - x, p.pos.z - z), go = s => { place(s[1], s[2]); p.yaw = face(s[3], s[4]); p.pitch = .04; };
  const travel = async (x, z, then) => { if (world.find(x, z).geo < 2) { hud.tip.textContent = 'Loading this part of town'; game.playing = false; await world.near(x, z); game.playing = true; } then(); };

  const map = game.map = new TownMap(game, (a, z) => Array.isArray(a) ? travel(a[1], a[2], () => go(a)) : travel(a, z, () => place(a, z))), hud = new Hud(game);
  const hour = h => {
    sky.setHour(h); const m = Math.floor(h * 60 + .5) % 1440; $('#clock').textContent = String(m / 60 | 0).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); $('#hour').value = h;
    props.bulb.emissiveIntensity = U.night.value * 6; shops.userData.mat.emissiveIntensity = U.night.value * .75;
  }; $('#hour').oninput = e => hour(+e.target.value);
  const input = game.input = new Input(game, { KeyE: act, Space: () => mode.jump?.(), KeyM: () => map.toggle(), KeyT: () => hour((sky.hour + 1.5) % 24), KeyC: () => { p.fp = !p.fp; } });

  world.onchunk = (c, d) => {                              // everything a map piece brings along
    scene.add(...c.meshes); trees.add(d.trees); if (d.props.zebra) scene.add(crossings(d.props.zebra, ter)); for (const s of props.add(d.props)) solid.wall(s); solid.add(d); map.buildings(d.b);
  };

  // ---- frame loop
  const actors = (dt, night, extra) => { traffic.update(dt, p.pos, night, extra); people.update(dt, p.pos, (x, z) => solid.inside(x, z)); trains.update(dt); };
  let last = 0, sum = 0, frames = 0, lampT = 0, first = true;
  const tick = (now, fixed) => {
    const raw = now - last, dt = fixed ?? Math.min(.05, raw / 1000 || .016); last = now; U.time.value += dt;
    if (game.playing) mode.update(dt); else if (first) { const a = U.time.value * .02 + 2.2; cam.position.set(p.pos.x + Math.sin(a) * 95, p.pos.y + 34, p.pos.z + Math.cos(a) * 95); cam.lookAt(p.pos.x, p.pos.y + 6, p.pos.z); }
    actors(dt, U.night.value, drive.used.filter(c => c !== p.car)); for (const q of [world, ter, trees, props]) q.update(p.pos); lawn.userData.u.uP.value.copy(p.pos); sky.follow(p.pos);
    if (U.night.value > .05 && (lampT -= dt) < 0) { lampT = .5; const near = props.lamps.map(l => [l.distanceToSquared(p.pos), l]).sort((a, b) => a[0] - b[0]); lamps.forEach((l, i) => l.position.copy(near[i][1])); }
    for (const l of lamps) l.intensity = U.night.value * 26; if (game.playing) hud.update(dt); r.render(scene, cam);
    if (fixed || !game.playing || raw > 250) return; sum += raw; if (++frames < 90) return;                                // drop resolution on slower machines
    if (sum / 90 > 24 && pr > .75) { pr = Math.max(.75, pr * .85); r.setPixelRatio(pr); size(); } frames = sum = 0;
  };

  hour(+(Q.get('t') || 10.5)); const [, sx, sz] = SPOTS[0];
  world.progress = () => progress('Raising the buildings', .5 + .045 * world.c.filter(c => c.geo === 2 && world.dist(c, p.pos) < 420).length);
  await world.near(sx, sz, 400, true); world.progress = null; go(SPOTS[0]);
  await progress('Compiling materials', .96); r.compile(scene, cam); tick(0, .016);
  const start = () => { game.sound.start(); first = false; game.playing = true; $('#start').style.display = 'none'; document.body.classList.add('on'); input.lock(); };
  $('#go').disabled = false; $('#go').textContent = 'Start walking'; $('#bar').style.visibility = 'hidden'; $('#go').onclick = start; if (!Q.has('test')) r.setAnimationLoop(tick);
  window.uster = {                                         // for tools/check.cjs and tools/shots.cjs
    game, p, world, w, ter, trees, traffic, trains, people, cam, r, scene, sky, solid, pp: props, spots: SPOTS, segs: solid.segs, key_: input.keys, mv: input.stick,
    travel, go, place, face, hour, tick, start, act, enter: c => use(drive, c), collide: (...a) => solid.push(...a), inside: (x, z) => solid.inside(x, z), map: () => map.toggle(), sim: dt => { mode.update(dt); actors(dt, 0, []); }
  };
}
boot().catch(e => { console.error(e); $('#go').textContent = 'Could not load: ' + e.message; });
