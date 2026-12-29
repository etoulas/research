// Footsteps, engine and a soft town hum. Everything is synthesised, there are no sound files.
export class Sound {
  start() {                                                                    // browsers allow sound only after a click
    if (this.ac) return this.ac.resume(); let ac; try { ac = this.ac = new AudioContext(); } catch { return; }
    const n = this.noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.out = this.gain(1); this.out.connect(ac.destination); this.send = this.gain(0); const len = ac.sampleRate * .9 | 0, room = ac.createBuffer(2, len, ac.sampleRate); for (let c = 0; c < 2; c++) { const r = room.getChannelData(c); let low = 0; for (let i = 0; i < len; i++) { low += (Math.random() * 2 - 1 - low) * .35; r[i] = low * (1 - i / len) ** 3 * (i < 500 ? 0 : 1); } }
    this.echo = ac.createConvolver(); this.echo.buffer = room; this.send.connect(this.echo).connect(ac.destination);      // an underpass throws everything back; joined only while you are in one
    const hum = ac.createBufferSource(); hum.buffer = n; hum.loop = true; this.town = this.gain(.022); hum.connect(this.filter('lowpass', 260)).connect(this.town).connect(ac.destination); hum.start();
    this.osc = ac.createOscillator(); this.osc.type = 'sawtooth'; this.vol = this.gain(0); this.osc.connect(this.filter('lowpass', 340)).connect(this.vol).connect(this.out); this.osc.start();
    const loop = (rate = 1) => { const s = ac.createBufferSource(); s.buffer = n; s.loop = true; s.playbackRate.value = rate; s.start(); return s; }, wave = (type, f) => { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; };
    this.rot = this.gain(0); this.beat = wave('sawtooth', 13); this.whine = wave('triangle', 700); const chop = this.gain(.35); this.beat.connect(this.gain(.4)).connect(chop.gain); loop(.7).connect(this.filter('lowpass', 480)).connect(chop).connect(this.rot); this.whine.connect(this.gain(.012)).connect(this.rot); this.rot.connect(this.out);      // rotor: noise that swells with every blade, plus the turbine
    this.air = this.gain(0); loop(1.1).connect(this.filter('bandpass', 620)).connect(this.air).connect(ac.destination); this.hush(this.where || 0);
  }
  // ---- in a shop
  hush(k) {                                                                    // 1: in a shop, 2: in an underpass; the town is quieter there
    this.where = k; if (!this.town) return; const t = this.ac.currentTime, on = k === 2; this.town.gain.setTargetAtTime([.022, .006, .009][k], t, .25); this.send.gain.setTargetAtTime(on ? .75 : 0, t, .12); clearTimeout(this.late); if (on && !this.joined) { this.out.connect(this.send); this.joined = true; } else if (!on && this.joined) this.late = setTimeout(() => { this.out.disconnect(this.send); this.joined = false; }, 1500);
  }
  slide(k = 1) { this.burst('bandpass', 420, .12 * k, .45, .8); this.burst('highpass', 3000, .012 * k, .3); }                        // sliding door
  tone(f, at, vol, len, type = 'sine') {                                       // one note, `at` seconds from now
    const { ac } = this; if (!ac) return; const o = ac.createOscillator(), g = this.gain(0), t = ac.currentTime + at; o.type = type; o.frequency.value = f; g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + .01); g.gain.exponentialRampToValueAtTime(.0001, t + len); o.connect(g).connect(this.out); o.start(t); o.stop(t + len + .05);
  }
  chime() { this.tone(988, .15, .05, .7); this.tone(784, .45, .05, .9); }
  till() { this.tone(1900, 0, .03, .07, 'square'); this.tone(1900, .12, .03, .07, 'square'); this.tone(2637, .32, .035, .6); this.burst('lowpass', 700, .12, .12, .8); }
  brew() {                                                                     // coffee machine: hiss and pump for two seconds
    const { ac } = this; if (!ac) return; const t = ac.currentTime + .3, s = ac.createBufferSource(), g = this.gain(0), o = ac.createOscillator(), v = this.gain(0); s.buffer = this.noise; s.loop = true; o.type = 'sawtooth'; o.frequency.value = 52;
    for (const [q, k] of [[g, .035], [v, .05]]) { q.gain.setValueAtTime(.0001, t); q.gain.linearRampToValueAtTime(k, t + .15); q.gain.setValueAtTime(k, t + 1.8); q.gain.linearRampToValueAtTime(.0001, t + 2.2); } s.connect(this.filter('highpass', 2200)).connect(g).connect(this.out); o.connect(this.filter('lowpass', 200)).connect(v).connect(this.out); s.start(t); o.start(t); s.stop(t + 2.3); o.stop(t + 2.3);
  }
  bite(wet) { if (wet) this.burst('bandpass', 380, .1, .18, .7); else { this.burst('bandpass', 1500, .09, .06); setTimeout(() => this.burst('bandpass', 1100, .06, .08), 90); } }
  filter(type, f) { const q = this.ac.createBiquadFilter(); q.type = type; q.frequency.value = f; return q; }
  gain(v) { const q = this.ac.createGain(); q.gain.value = v; return q; }
  step() {
    const { ac } = this; if (!ac) return; const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = this.noise;
    g.gain.setValueAtTime(.07, ac.currentTime); g.gain.exponentialRampToValueAtTime(.001, ac.currentTime + .09);
    s.connect(this.filter('bandpass', 500 + Math.random() * 500)).connect(g).connect(this.out); s.start(0, Math.random(), .1);
  }
  burst(type, f, vol, len, rate = 1) {                                         // short filtered noise
    const { ac } = this; if (!ac) return; const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = this.noise; s.playbackRate.value = rate; g.gain.setValueAtTime(vol, ac.currentTime); g.gain.exponentialRampToValueAtTime(.001, ac.currentTime + len); s.connect(this.filter(type, f)).connect(g).connect(this.out); s.start(0, Math.random(), len);
  }
  thud(k) { this.burst('lowpass', 160, Math.min(.5, .15 + .3 * k), .22, .6); }                      // landing, k about 0 to 1
  crash(k) { this.burst('lowpass', 500 + 900 * k, .15 + .5 * k, .25 + .35 * k, .7); this.burst('highpass', 2500, .03 + .12 * k, .15 + .5 * k); }
  shout(k, s = 1) {                                                            // a short "hey"; s: size of the person
    const { ac } = this; if (!ac) return; const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime, f = 260 / s ** 4 * (.7 + Math.random() * .8), F = this.filter('bandpass', 900); F.Q.value = 2.5; o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 1.35, t + .08); o.frequency.linearRampToValueAtTime(f * .8, t + .32);
    F.frequency.setValueAtTime(700, t); F.frequency.linearRampToValueAtTime(1900, t + .3); g.gain.setValueAtTime(.001, t); g.gain.linearRampToValueAtTime(.22 * k, t + .04); g.gain.exponentialRampToValueAtTime(.001, t + .36); o.connect(F).connect(g).connect(this.out); o.start(); o.stop(t + .4);
  }
  rotor(vol, rate) { if (!this.rot) return; const t = this.ac.currentTime; this.rot.gain.setTargetAtTime(vol * .6, t, .06); this.beat.frequency.setTargetAtTime(3 + 10 * rate, t, .1); this.whine.frequency.setTargetAtTime(150 + 550 * rate, t, .1); }      // loudness and speed, both 0 to 1
  flap() { this.burst('lowpass', 900, .4, .5, .8); this.burst('bandpass', 300, .5, .3, .5); }                                        // the canopy opens
  wind(v) { this.air?.gain.setTargetAtTime(Math.min(.5, v), this.ac.currentTime, .1); }
  engine(v) {                                                                  // speed in m/s, or null for off
    if (!this.vol) return; if (v === null) { this.vol.gain.value = 0; return; }
    const s = Math.abs(v); this.vol.gain.value = .035; this.osc.frequency.value = 48 + s % 9 * 9 + s * 2;
  }
}
