// GOLDWAKE sound: every noise is synthesised with WebAudio — bell chimes
// with inharmonic partials, water against the hull, wind, and a dawn chord.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.master = null;
    this.waterGain = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(this.ctx.destination);
    this.startWater();
    return true;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  }

  // Looping filtered noise: water and wind, breathing slowly.
  startWater() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    this.waterGain = ctx.createGain();
    this.waterGain.gain.value = 0.05;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.13;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.02;
    lfo.connect(lfoGain).connect(this.waterGain.gain);
    src.connect(filter).connect(this.waterGain).connect(this.master);
    src.start();
    lfo.start();
  }

  setSailing(speedFrac, turning) {
    if (!this.ctx || !this.waterGain) return;
    const target = 0.035 + speedFrac * 0.075 + Math.abs(turning) * 0.02;
    this.waterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.25);
  }

  // A sunken bell: fundamental plus inharmonic partials, long decay.
  bell(freq, delay = 0, strength = 1) {
    if (!this.ensure()) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const partials = [
      [1.0, 0.50, 3.4], [2.02, 0.28, 2.4], [2.74, 0.16, 1.7],
      [3.76, 0.09, 1.1], [5.4, 0.045, 0.6],
    ];
    for (const [mul, amp, decay] of partials) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq * mul;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(amp * 0.34 * strength, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + decay);
      osc.connect(gain).connect(this.master);
      osc.start(t0);
      osc.stop(t0 + decay + 0.1);
    }
    // Soft mallet thump under the ring.
    const thump = ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(freq / 2, t0);
    thump.frequency.exponentialRampToValueAtTime(freq / 4, t0 + 0.18);
    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.12 * strength, t0);
    tg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
    thump.connect(tg).connect(this.master);
    thump.start(t0);
    thump.stop(t0 + 0.3);
  }

  emptyLoop() {
    if (!this.ensure()) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, t0);
    osc.frequency.exponentialRampToValueAtTime(147, t0 + 0.35);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.05, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.4);
    osc.connect(gain).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + 0.45);
  }

  dawnChord() {
    if (!this.ensure()) return;
    [261.63, 329.63, 392.0, 523.25, 659.25].forEach((f, i) => {
      this.bell(f, i * 0.16, 0.8);
    });
  }

  click() {
    if (!this.ensure()) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = 740;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.06, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.09);
    osc.connect(gain).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + 0.1);
  }
}
