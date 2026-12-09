// Sonido 100% generado en el navegador (Web Audio): no se descarga ningún archivo.
// Viento, pájaros, grillos, agua, pasos, golpes, ladridos y música medieval sencilla.

export class Sound {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private music!: GainNode;
  private amb!: GainNode;
  private noiseBuf!: AudioBuffer;
  private windGain!: GainNode;
  private windFilter!: BiquadFilterNode;
  private waterGain!: GainNode;
  private nextBird = 0;
  private nextCricket = 0;
  private nextNote = 0;
  private step = 0;
  private melodyIdx = 7;
  combat = 0; // 0..1 cuánta música de combate
  volume = { master: 0.8, music: 0.5, sfx: 0.9 };

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain(); this.master.connect(ctx.destination);
    this.sfx = ctx.createGain(); this.sfx.connect(this.master);
    this.music = ctx.createGain(); this.music.connect(this.master);
    this.amb = ctx.createGain(); this.amb.connect(this.master);
    this.applyVolume();
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // Viento continuo
    const wind = ctx.createBufferSource(); wind.buffer = this.noiseBuf; wind.loop = true;
    this.windFilter = ctx.createBiquadFilter(); this.windFilter.type = 'lowpass'; this.windFilter.frequency.value = 400;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0.05;
    wind.connect(this.windFilter).connect(this.windGain).connect(this.amb);
    wind.start();
    // Agua del lago
    const water = ctx.createBufferSource(); water.buffer = this.noiseBuf; water.loop = true; water.playbackRate.value = 0.7;
    const wf = ctx.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 900; wf.Q.value = 0.6;
    this.waterGain = ctx.createGain(); this.waterGain.gain.value = 0;
    water.connect(wf).connect(this.waterGain).connect(this.amb);
    water.start();
    this.nextNote = ctx.currentTime + 0.5;
  }

  applyVolume() {
    if (!this.ctx) return;
    this.master.gain.value = this.volume.master;
    this.music.gain.value = this.volume.music * 0.5;
    this.sfx.gain.value = this.volume.sfx;
  }

  private env(g: GainNode, t: number, a: number, peak: number, dec: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
  }

  private noise(dur: number, type: BiquadFilterType, freq: number, peak: number, q = 1, freqEnd?: number, dest?: AudioNode, when = 0) {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime + when;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    const g = ctx.createGain(); this.env(g, t, 0.005, peak, dur);
    src.connect(f).connect(g).connect(dest ?? this.sfx);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, peak: number, dest?: AudioNode, when = 0, attack = 0.005) {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain(); this.env(g, t, attack, peak, dur);
    o.connect(g).connect(dest ?? this.sfx);
    o.start(t); o.stop(t + dur + attack + 0.05);
  }

  // ---------------- Efectos
  footstep(run: boolean) { this.noise(0.08, 'lowpass', run ? 700 : 500, run ? 0.22 : 0.14, 1); }
  swing(heavy = false) { this.noise(heavy ? 0.32 : 0.2, 'bandpass', 600, heavy ? 0.4 : 0.28, 2, 3200); }
  hit() { this.tone('sine', 160, 50, 0.18, 0.5); this.noise(0.12, 'lowpass', 1500, 0.35); }
  crit() { this.hit(); this.tone('square', 900, 1400, 0.12, 0.08, undefined, 0.02); }
  block() {
    for (const f of [820, 1240, 1980]) this.tone('triangle', f, f * 0.98, 0.35, 0.12);
    this.noise(0.06, 'highpass', 3000, 0.2);
  }
  hurt() { this.tone('sawtooth', 220, 110, 0.22, 0.12); this.noise(0.1, 'lowpass', 900, 0.25); }
  jump() { this.noise(0.1, 'lowpass', 400, 0.15); }
  land() { this.noise(0.12, 'lowpass', 300, 0.28); }
  dodge() { this.noise(0.25, 'bandpass', 300, 0.25, 1, 1200); }
  spiderHiss() { this.noise(0.4, 'highpass', 3500, 0.12, 1, 5000); }
  spiderDie() { this.noise(0.5, 'bandpass', 1800, 0.2, 2, 300); this.tone('sawtooth', 300, 80, 0.4, 0.06); }
  bark() {
    for (let i = 0; i < 2; i++) {
      const ctx = this.ctx; if (!ctx) return;
      const t = ctx.currentTime + i * 0.22;
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(520, t); o.frequency.exponentialRampToValueAtTime(260, t + 0.12);
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = 2;
      const g = ctx.createGain(); this.env(g, t, 0.01, 0.35, 0.12);
      o.connect(f).connect(g).connect(this.sfx); o.start(t); o.stop(t + 0.2);
    }
  }
  whine() { this.tone('sine', 900, 1300, 0.3, 0.08); this.tone('sine', 1300, 1000, 0.25, 0.06, undefined, 0.3); }
  coin() { this.tone('square', 1320, 1320, 0.08, 0.06); this.tone('square', 1760, 1760, 0.15, 0.06, undefined, 0.08); }
  eat() { for (let i = 0; i < 3; i++) this.noise(0.06, 'bandpass', 2000, 0.25, 3, undefined, undefined, i * 0.12); }
  drink() { for (let i = 0; i < 4; i++) this.tone('sine', 400 + i * 60, 600 + i * 60, 0.08, 0.1, undefined, i * 0.1); }
  chest() { this.tone('sawtooth', 90, 140, 0.5, 0.08); this.coin(); }
  pickup() { this.tone('triangle', 660, 990, 0.12, 0.12); }
  levelUp() { [523, 659, 784, 1047].forEach((f, i) => this.tone('triangle', f, f, 0.3, 0.15, undefined, i * 0.12)); }
  questDone() { [392, 523, 659, 784, 659, 784].forEach((f, i) => this.tone('triangle', f, f, 0.25, 0.14, undefined, i * 0.13)); }
  ui() { this.tone('triangle', 880, 880, 0.05, 0.06); }
  poison() { this.tone('sine', 200, 150, 0.6, 0.1); }
  whoosh() { this.noise(0.5, 'bandpass', 200, 0.35, 1, 2500); }

  /** Se llama cada fotograma con el estado del mundo. */
  update(night: number, waterDist: number, dt: number) {
    const ctx = this.ctx; if (!ctx) return;
    const t = ctx.currentTime;
    // Viento que sube y baja
    this.windFilter.frequency.value = 300 + Math.sin(t * 0.2) * 150 + Math.sin(t * 0.07) * 100;
    this.windGain.gain.value = 0.04 + Math.sin(t * 0.13) * 0.02;
    this.waterGain.gain.value = Math.max(0, 1 - waterDist / 22) * 0.12;
    // Pájaros de día, grillos y búhos de noche
    if (t > this.nextBird && night < 0.5) {
      this.nextBird = t + 1.5 + Math.random() * 4;
      const base = 2000 + Math.random() * 2000, n = 2 + Math.floor(Math.random() * 4);
      for (let i = 0; i < n; i++) this.tone('sine', base, base * (1.2 + Math.random() * 0.4), 0.07, 0.03, this.amb, i * 0.11);
    }
    if (t > this.nextCricket && night > 0.4) {
      this.nextCricket = t + 0.6 + Math.random() * 1.2;
      for (let i = 0; i < 3; i++) this.tone('sine', 4200, 4300, 0.03, 0.015, this.amb, i * 0.06);
      if (Math.random() < 0.06) { this.tone('sine', 380, 340, 0.35, 0.05, this.amb); this.tone('sine', 360, 320, 0.5, 0.05, this.amb, 0.45); }
    }
    this.scheduleMusic(dt);
  }

  // ---------------- Música: laúd en modo dórico sobre un bordón, y tambores en combate
  private scheduleMusic(_dt: number) {
    const ctx = this.ctx!;
    const scale = [146.83, 164.81, 174.61, 196.0, 220.0, 246.94, 261.63, 293.66, 329.63, 349.23, 392.0, 440.0, 493.88, 523.25];
    const tempo = this.combat > 0.5 ? 0.18 : 0.32;
    while (this.nextNote < ctx.currentTime + 0.3) {
      const t = this.nextNote;
      const when = t - ctx.currentTime;
      const s = this.step % 16;
      if (s % 2 === 0 || Math.random() < 0.3) {
        this.melodyIdx += Math.round((Math.random() - 0.5) * 3.2);
        this.melodyIdx = Math.max(3, Math.min(scale.length - 1, this.melodyIdx));
        const f = scale[this.melodyIdx] * (this.combat > 0.5 ? 1 : 1);
        this.pluck(f, when);
      }
      if (s === 0) {
        // bordón (quinta abierta)
        this.tone('sine', 73.4, 73.4, tempo * 15, 0.07, this.music, when, 0.4);
        this.tone('sine', 110, 110, tempo * 15, 0.04, this.music, when, 0.4);
      }
      if (this.combat > 0.5) {
        if (s % 4 === 0) this.tone('sine', 110, 40, 0.25, 0.35, this.music, when);
        if (s % 4 === 2) this.noise(0.12, 'bandpass', 1800, 0.12, 1, undefined, this.music, when);
      } else if (s === 8) {
        this.tone('sine', 90, 50, 0.4, 0.12, this.music, when);
      }
      this.nextNote += tempo;
      this.step++;
    }
  }

  private pluck(f: number, when: number) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
    const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = f * 2.001;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3000, t); lp.frequency.exponentialRampToValueAtTime(400, t + 0.6);
    const g = ctx.createGain(); this.env(g, t, 0.004, 0.12, 0.9);
    const g2 = ctx.createGain(); g2.gain.value = 0.15;
    o.connect(lp); o2.connect(g2).connect(lp); lp.connect(g).connect(this.music);
    o.start(t); o2.start(t); o.stop(t + 1); o2.stop(t + 1);
  }
}

export const sound = new Sound();
