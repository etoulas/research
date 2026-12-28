// Buying at a counter: the list of goods, your money, what you hold in your hand, and what coffee does.
import * as THREE from 'three';
import { Shape } from './interiors.js';

// money in francs at the start; coffee: seconds it lasts and how much faster you run (24 km/h becomes 34); hold: seconds something stays in your hand
const FEEL = { money: 20, coffee: 30, faster: 1.4, hold: 6 }, SCALE = .62, $ = s => document.querySelector(s), { smoothstep, lerp } = THREE.MathUtils;
export const francs = cents => 'CHF ' + (cents / 100).toFixed(2);

export class Shop {
  constructor(game) {
    this.game = game; this.cash = FEEL.money * 100; this.coffee = 0; this.t = this.bites = 0; this.items = new Map(); this.el = $('#shop'); const room = this.room = game.rooms.list.find(r => r.plan.goods), P = room.plan.pics;
    for (const g of room.plan.goods) { const s = new Shape(); this.hand(s); const from = s.count; room.plan.item(s, g.kind, P); const geo = s.geometry(({ count }) => new Float32Array(count * 2).fill(1)); geo.userData = { from, count: s.count - from, whole: g.kind === 'cup' || g.kind === 'bottle' || g.kind === 'paper' }; this.items.set(g, geo); }
    const m = this.mesh = new THREE.Mesh(this.items.get(room.plan.goods[0]), room.inner.material); m.name = 'in hand'; m.receiveShadow = true; m.frustumCulled = m.visible = false; m.scale.setScalar(SCALE); game.scene.add(m);
    const b = this.rows = room.plan.goods.map((g, i) => { const b = document.createElement('button'), k = document.createElement('kbd'), n = document.createElement('span'), c = document.createElement('b'); k.textContent = i + 1; n.textContent = g.name; c.textContent = francs(g.price * 100); b.append(k, n, c); b.onclick = () => { this.buy(i); b.blur(); }; return b; }); this.el.querySelector('div').replaceChildren(...b); this.draw();
  }
  hand(s) {                                                  // your right hand, reaching in from below; middle of the item at 0, 0, 0
    const SKIN = 0xe0b394, RED = 0xd8232a; s.rod([.17, -.36, .2], [.075, -.06, .035], .062, .046, 10, RED); s.rod([.08, -.075, .04], [.062, -.03, .02], .031, .034, 8, SKIN); s.rod([.066, -.04, .02], [.056, .03, .004], .036, .028, 8, SKIN); s.rod([.056, .012, .03], [.004, .022, .05], .015, .012, 7, SKIN);
    for (let i = 0; i < 4; i++) { const y = .034 - i * .023; s.rod([.056, y, -.004], [.018, y, -.05], .0125, .0125, 6, SKIN); s.rod([.018, y, -.05], [-.04, y, -.034], .012, .0105, 6, SKIN); }
  }
  get at() { const { p } = this.game, { room } = this; if (p.car || p.heli || p.chute || Math.abs(p.pos.y - room.floor) > 1.3) return false; const [u, v] = room.in(p.pos.x, p.pos.z); return room.plan.counter.some(([a, b, c, d]) => u > a && u < b && v > c && v < d); }      // in front of the counter?
  get faster() { return this.coffee > 0 ? FEEL.faster : 1; }
  get here() { const { p } = this.game; return !p.car && !p.heli && !p.chute && this.room.has(p.pos.x, p.pos.z) && Math.abs(p.pos.y - this.room.floor) < 3; }
  get state() { return { cash: this.cash, coffee: this.coffee }; }
  set state(s) { if (s) { this.cash = s.cash; this.coffee = s.coffee; this.draw(); } }

  toggle(on = !this.open) { if (on === !!this.open) return; this.open = on; this.el.classList.toggle('open', on); this.draw(); this.game.hud.t = 0; }
  draw() { this.el.querySelector('h2').textContent = 'You have ' + francs(this.cash); this.rows.forEach((b, i) => { b.disabled = this.price(i) > this.cash; }); }
  price(i) { return Math.round(this.room.plan.goods[i].price * 100); }
  key(i) { if (this.open && i < this.rows.length) this.buy(i); }
  buy(i) {                                                   // true if you had enough
    const { game: { sound }, room } = this, g = room.plan.goods[i]; if (!this.open || !this.at || this.price(i) > this.cash) return false; this.cash -= this.price(i); this.take(g); sound.till(); if (g.kind === 'cup') { sound.brew(); this.coffee = FEEL.coffee; } this.draw(); this.game.hud.t = 0; return true;
  }
  take(g) { this.held = g; this.t = FEEL.hold; this.mesh.geometry = this.items.get(g); this.bites = 0; this.eat(0); this.lit = null; }
  eat(n) { const { from, count, whole } = this.mesh.geometry.userData; this.mesh.geometry.setDrawRange(0, from + (whole ? count : Math.round(count / 18 * (3 - n)) * 6)); }      // a third less with every bite

  step(h) { if (this.coffee > 0 && (this.coffee -= h) <= 0) { this.coffee = 0; this.game.hud.t = 0; } if (this.t > 0) this.t -= h; if (this.open && !this.at) this.toggle(false); }
  update() {
    const { game: { cam, p, sound }, mesh: m, held: g } = this; if (!g) return; const old = m.visible; m.visible = this.t > 0 && !p.car && !p.heli && !p.chute; if (this.t <= 0) this.held = null; if (!m.visible) return;
    const T = FEEL.hold - this.t, up = smoothstep(T, 0, .4) * smoothstep(this.t, 0, .4), n = g.kind === 'paper' ? 0 : Math.min(3, Math.floor((T - .9) / 1.5) + 1), w = T > .9 && n > 0 && T < 5.4 ? (T - .9) % 1.5 / 1.5 : 0, bite = g.kind === 'paper' ? 0 : Math.sin(Math.PI * Math.min(1, w * 1.6)) ** 2, eaten = T < .9 ? 0 : Math.min(2, Math.floor((T - .9 + 1.03) / 1.5));      // three bites or sips
    if (eaten !== this.bites) { this.bites = eaten; this.eat(eaten); sound.bite(g.kind === 'cup' || g.kind === 'bottle'); }
    const tip = m.geometry.userData.whole ? 1.1 * bite : .25 * bite; m.position.set(lerp(.125, .02, bite), lerp(-.42, lerp(-.13, -.095, bite), up), lerp(-.3, -.235, bite)).applyQuaternion(cam.quaternion).add(cam.position); m.quaternion.copy(cam.quaternion).multiply(Q.setFromEuler(E.set(tip - .1, g.kind === 'paper' ? .25 : 0, 0)));
    const lit = this.room.has(p.pos.x, p.pos.z) ? 1 : .3; if (lit !== this.lit || !old) { this.lit = lit; const a = m.geometry.attributes.aL; for (let i = 0; i < a.count; i++) a.setXY(i, lit, lit < 1 ? .9 : .5); a.needsUpdate = true; }
  }
}
const Q = new THREE.Quaternion(), E = new THREE.Euler();
