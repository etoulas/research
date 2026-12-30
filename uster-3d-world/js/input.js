// Keyboard, mouse and touch. Modes read `axes`, `run` and `down`; single key presses go to the actions given by main.js.
import { MathUtils } from 'three';

const $ = s => document.querySelector(s), SCROLL = ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];

export class Input {
  constructor(game, actions) {                                                 // actions: { KeyE: fn, ... }
    this.game = game; this.keys = {}; this.stick = { x: 0, y: 0 }; const { keys } = this;
    addEventListener('keydown', e => {
      if (e.target.tagName === 'INPUT' || !game.playing) return; if (SCROLL.includes(e.code)) e.preventDefault();
      if (e.repeat) return; keys[e.code] = 1; actions[e.code]?.();
    });
    addEventListener('keyup', e => { keys[e.code] = 0; }); addEventListener('blur', () => this.release());
    this.mouse(); this.touch(); $('#be').onclick = actions.KeyE; for (const [id, key] of [['#bj', 'Space'], ['#bd', 'KeyQ']]) { const b = $(id); b.addEventListener('pointerdown', () => { if (!game.playing) return; keys[key] = 1; actions[key]?.(); }); for (const v of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(v, () => { keys[key] = 0; }); }      // held to climb, as the hand brake, and to fly up and down
  }
  release() { for (const k in this.keys) this.keys[k] = 0; }
  down(...codes) { return !this.game.hold && codes.some(c => this.keys[c]); }      // hold: during conversations nothing moves
  get axes() {                                                                 // forward and right from the keys, -1 to 1
    const on = (a, b) => !this.game.p.locked && this.down(a, b) ? 1 : 0;
    return { fwd: on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown'), side: on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft') };
  }
  get run() { return this.down('ShiftLeft', 'ShiftRight') || Math.hypot(this.stick.x, this.stick.y) > .97; }

  look(dx, dy, k) { const { p } = this.game; k *= this.game.mouse || 1; p.yaw -= dx * k; p.pitch = MathUtils.clamp(p.pitch - dy * k, -1.45, 1.45); p.free = 1.5; }
  lock() { if (this.game.photo?.on) return; const cv = $('#c'); cv.focus(); if (!this.game.touch) try { cv.requestPointerLock()?.catch?.(() => { }); } catch { } }
  mouse() {
    const cv = $('#c'), { game } = this; let drag = false;
    addEventListener('mousemove', e => { if (game.playing && (drag || document.pointerLockElement === cv)) this.look(e.movementX, e.movementY, .0021); });
    cv.addEventListener('mousedown', () => { if (game.playing && document.pointerLockElement !== cv) { drag = true; this.lock(); } });
    addEventListener('mouseup', () => { drag = false; });
  }
  touch() {
    const cv = $('#c'), pad = $('#stick'), nub = pad.firstElementChild, { stick } = this, at = {};
    pad.addEventListener('touchmove', e => {
      e.preventDefault(); const b = pad.getBoundingClientRect(), t = e.targetTouches[0], x = (t.clientX - b.left - 65) / 50, y = (t.clientY - b.top - 65) / 50, l = Math.max(1, Math.hypot(x, y));
      stick.x = x / l; stick.y = y / l; nub.style.transform = `translate(${stick.x * 42}px,${stick.y * 42}px)`;
    }, { passive: false });
    for (const v of ['touchend', 'touchcancel']) pad.addEventListener(v, () => { stick.x = stick.y = 0; nub.style.transform = ''; });
    cv.addEventListener('touchstart', e => { for (const t of e.changedTouches) at[t.identifier] = [t.clientX, t.clientY]; });
    cv.addEventListener('touchmove', e => {
      e.preventDefault(); for (const t of e.changedTouches) { const o = at[t.identifier]; if (!o) continue; this.look(t.clientX - o[0], t.clientY - o[1], .005); at[t.identifier] = [t.clientX, t.clientY]; }
    }, { passive: false });
  }
}
