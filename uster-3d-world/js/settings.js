// Settings menu, short notices, and starting again in another mode at the same place.
import { MODES, pick, store, session, automatic } from './quality.js';
import { G } from './materials.js';

const $ = s => document.querySelector(s), make = (tag, text, onclick) => { const e = document.createElement(tag); e.textContent = text; if (onclick) e.onclick = onclick; return e; };

export function panel(game, el, buttons, onopen) {           // a full-screen page that pauses the game; returns its toggle
  let was = false; const toggle = () => {
    const open = el.classList.toggle('open'); if (open) { was = game.playing; game.playing = false; game.input?.release(); document.exitPointerLock?.(); onopen(); el.querySelector('header button').focus(); } else { game.playing = was; if (was) game.input.lock(); }
  };
  for (const b of buttons) b.onclick = toggle; addEventListener('keydown', e => { if (e.code === 'Escape' && el.classList.contains('open')) toggle(); }); return toggle;
}
export function notice(text, ...choices) {                   // choices: [label, action]
  const el = $('#note'), close = () => el.replaceChildren(); el.replaceChildren(make('span', text), ...choices.map(([t, f]) => make('button', t, () => { close(); f(); })), make('button', 'OK', close));
}
export function restart(game) {                              // load the page again and come back to the same place and time
  const { p, sky, helis, shop } = game; if (game.over) return; game.over = true; if (!game.first) session.set('at', { x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.yaw, pitch: p.pitch, h: sky.hour, shop: shop?.state, fly: p.heli?.n, helis: helis?.list.map(o => o.ready ? [o.x, o.y, o.z, o.a] : o.at || null) });
  const u = new URL(location.href); u.searchParams.delete('q'); history.replaceState(null, '', u); free(game); setTimeout(() => location.reload(), 400);
}
function free({ r, world, sky, sound, leave }) {               // phones may still hold all of this when the next page loads, so it is given back first
  leave(); r.setAnimationLoop(null); $('#start').style.display = ''; document.body.classList.remove('on'); $('#go').disabled = true; $('#go').textContent = 'Changing the mode'; world?.close(); sound.ac?.close().catch(() => { });
  for (const { l } of sky?.maps || []) l.shadow.dispose(); for (const t of Object.values(G)) t.value?.isTexture && t.value.dispose(); r.dispose(); if (!r.getContext().isContextLost()) r.forceContextLoss(); r.domElement.width = r.domElement.height = 1;
}
export function back() { const at = session.get('at'); session.set('at', null); return at; }

export class Settings {
  constructor(game, start) {                                 // start: what choose() returned
    this.game = game; this.start = start; this.toggle = panel(game, $('#set'), [$('#setb'), $('#setx'), $('#seta')], () => this.draw()); $('#seta').textContent = `Mode: ${MODES[start.key].name}`;
    if (start.why === 'crash') notice(`The last visit stopped unexpectedly, so this is the light ${MODES.fallback.name} mode.`, [`Back to ${MODES[start.before].name}`, () => this.use(start.before)]);
  }
  use(key) { pick(key); if ((key || automatic().key) === this.start.key && this.start.why !== 'url') { this.start = { key: this.start.key, why: key ? 'own' : 'auto' }; this.draw(); } else restart(this.game); }
  draw() {
    const { key, why } = this.start, on = why === 'auto' ? null : key, list = [[null, 'Automatic', why === 'auto' ? `Picks a mode for this device, now ${MODES[key].name}` : 'Picks a mode for this device'], ...Object.entries(MODES).map(([k, m]) => [k, m.name, m.note])];
    $('#modes').replaceChildren(...list.map(([k, name, note]) => { const b = make('button', '', () => this.use(k)); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', k === on); b.dataset.mode = k || 'auto'; b.append(make('b', name), make('span', note)); return b; }));
  }
  slow() {                                                   // everything is reduced and it still stutters
    const { key, why } = this.start; if (key === 'fallback') return; if (why === 'auto') { store.set('best', null); store.set('auto', { ...store.get('auto'), key: 'fallback' }); }
    notice(`${MODES[key].name} mode is slow on this device.`, [`Switch to ${MODES.fallback.name}`, () => this.use('fallback')]);
  }
}
