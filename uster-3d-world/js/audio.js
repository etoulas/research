// Footsteps, engine and a soft town hum. Everything is synthesised, there are no sound files.
export class Sound {
  start() {                                                                    // browsers allow sound only after a click
    if (this.ac) return this.ac.resume(); let ac; try { ac = this.ac = new AudioContext(); } catch { return; }
    const n = this.noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const hum = ac.createBufferSource(); hum.buffer = n; hum.loop = true; hum.connect(this.filter('lowpass', 260)).connect(this.gain(.022)).connect(ac.destination); hum.start();
    this.osc = ac.createOscillator(); this.osc.type = 'sawtooth'; this.vol = this.gain(0); this.osc.connect(this.filter('lowpass', 340)).connect(this.vol).connect(ac.destination); this.osc.start();
  }
  filter(type, f) { const q = this.ac.createBiquadFilter(); q.type = type; q.frequency.value = f; return q; }
  gain(v) { const q = this.ac.createGain(); q.gain.value = v; return q; }
  step() {
    const { ac } = this; if (!ac) return; const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = this.noise;
    g.gain.setValueAtTime(.07, ac.currentTime); g.gain.exponentialRampToValueAtTime(.001, ac.currentTime + .09);
    s.connect(this.filter('bandpass', 500 + Math.random() * 500)).connect(g).connect(ac.destination); s.start(0, Math.random(), .1);
  }
  engine(v) {                                                                  // speed in m/s, or null for off
    if (!this.vol) return; if (v === null) { this.vol.gain.value = 0; return; }
    const s = Math.abs(v); this.vol.gain.value = .035; this.osc.frequency.value = 48 + s % 9 * 9 + s * 2;
  }
}
