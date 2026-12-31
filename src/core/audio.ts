/** Sonido sintetizado: viento, deslizamiento y derrape. Sin archivos. */
import { clamp01, smoothstep } from './math';

export interface Heard { mode: 'walk' | 'ski' | 'drive'; speed: number; groom: number; steer: number; skid: number; landed: number; crashed: number; inside: boolean; gas: number; engine: number; heli: number; storm: number; motion: boolean }

export class Sound {
  private c?: AudioContext;
  private out!: GainNode;
  private wind!: { g: GainNode; f: BiquadFilterNode };
  private glide!: { g: GainNode; f: BiquadFilterNode };
  private skid!: { g: GainNode; f: BiquadFilterNode };
  private noise!: AudioBuffer;
  private motor!: { g: GainNode; o: OscillatorNode; o2: OscillatorNode; f: BiquadFilterNode };
  private blades!: { g: GainNode; am: GainNode };
  muted = false;

  /** Debe llamarse desde un gesto del usuario (requisito de iOS). */
  start() {
    if (this.c) { void this.c.resume(); return; }
    try {
      const c = (this.c = new AudioContext());
      this.out = c.createGain();
      this.out.gain.value = this.muted ? 0 : 0.8;
      this.out.connect(c.destination);
      const b = (this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate)), d = b.getChannelData(0);
      let p = 0;
      for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; p = p * 0.86 + w * 0.14; d[i] = p * 1.6 + w * 0.25; }
      const layer = (type: BiquadFilterType, freq: number, q: number, rate: number) => {
        const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
        s.buffer = b; s.loop = true; s.playbackRate.value = rate;
        f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0;
        s.connect(f).connect(g).connect(this.out); s.start(0, Math.random() * 2);
        return { g, f };
      };
      this.wind = layer('lowpass', 300, 0.6, 0.6);
      this.glide = layer('bandpass', 900, 0.7, 1);
      this.skid = layer('bandpass', 2400, 0.8, 1.15);
      // motor de dos tiempos: dos sierras desafinadas por un filtro
      const mg = c.createGain(), mf = c.createBiquadFilter(), o = c.createOscillator(), o2 = c.createOscillator();
      mg.gain.value = 0; mf.type = 'lowpass'; mf.frequency.value = 500; o.type = 'sawtooth'; o2.type = 'square'; o.connect(mf); o2.connect(mf); mf.connect(mg).connect(this.out); o.start(); o2.start();
      this.motor = { g: mg, o, o2, f: mf };
      // palas: ruido grave cortado a 22 Hz
      const hs = c.createBufferSource(), hf = c.createBiquadFilter(), am = c.createGain(), hg = c.createGain(), lfo = c.createOscillator(), ld = c.createGain();
      hs.buffer = b; hs.loop = true; hf.type = 'lowpass'; hf.frequency.value = 420; am.gain.value = 0.5; lfo.frequency.value = 21; ld.gain.value = 0.5; lfo.connect(ld).connect(am.gain); hg.gain.value = 0; hs.connect(hf).connect(am).connect(hg).connect(this.out); hs.start(); lfo.start();
      this.blades = { g: hg, am };
    } catch { this.c = undefined; }
  }
  setMuted(m: boolean) { this.muted = m; if (this.c) this.out.gain.setTargetAtTime(m ? 0 : 0.8, this.c.currentTime, 0.05); }
  suspend(p: boolean) { if (this.c) void (p ? this.c.suspend() : this.c.resume()); }

  update(p: Heard) {
    const c = this.c;
    if (!c) return;
    const v = p.speed, t = c.currentTime, on = p.mode === 'ski' && p.motion ? 1 : 0, s = (n: AudioParam, x: number, k = 0.07) => n.setTargetAtTime(x, t, k);
    const gust = 1 + 0.18 * Math.sin(t * 0.7) + 0.1 * Math.sin(t * 1.9), wall = p.inside ? 0.22 : 1;
    s(this.wind.g.gain, (0.05 + 0.32 * p.storm + 0.55 * smoothstep(3, 32, v)) * gust * wall); s(this.wind.f.frequency, (260 + 420 * p.storm + v * v * 1.7) * (p.inside ? 0.6 : 1));
    s(this.glide.g.gain, on * smoothstep(0.4, 14, v) * (0.13 + 0.13 * Math.abs(p.steer)) * (0.6 + 0.4 * p.groom)); s(this.glide.f.frequency, 420 + v * 42 + p.groom * 320);
    s(this.skid.g.gain, on * clamp01(p.skid) * smoothstep(1.5, 12, v) * 0.55, 0.04); s(this.skid.f.frequency, 1300 + 1500 * p.groom + v * 30);
    const rev = 46 + p.gas * 34 + v * 5.2;
    s(this.motor.g.gain, p.engine * (0.055 + 0.075 * p.gas), 0.12); s(this.motor.o.frequency, rev, 0.12); s(this.motor.o2.frequency, rev * 0.502, 0.12); s(this.motor.f.frequency, 260 + rev * 6 + p.gas * 500, 0.12);
    s(this.blades.g.gain, p.heli * wall * 0.9, 0.2);
    if (p.landed > 1) this.thump(clamp01(p.landed / 8));
    if (p.crashed) this.thump(1);
  }
  /** Pisada en nieve o en suelo. */
  step(run: boolean, inside: boolean) {
    const c = this.c; if (!c) return;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime;
    s.buffer = this.noise; f.type = inside ? 'lowpass' : 'bandpass'; f.frequency.value = inside ? 240 : 1500 + Math.random() * 700; f.Q.value = 0.7;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime((inside ? 0.5 : 0.17) * (run ? 1.3 : 1), t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + (inside ? 0.09 : 0.17));
    s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 2, 0.2);
  }
  /** Tonos: `radio` abre canal, `ring` llamada, `beep` localizador, `ok` tarea hecha. */
  tone(k: 'radio' | 'ring' | 'beep' | 'ok' | 'no', level = 1) {
    const c = this.c; if (!c) return;
    const t = c.currentTime, P: Record<string, [number, number, number][]> = { radio: [[1180, 0, 0.05], [880, 0.06, 0.05]], ring: [[740, 0, 0.12], [740, 0.2, 0.12]], beep: [[1900 + 500 * level, 0, 0.05]], ok: [[660, 0, 0.09], [990, 0.09, 0.16]], no: [[220, 0, 0.16]] };
    for (const [f, d, l] of P[k]) { const o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(0.09, t + d + 0.008); g.gain.setValueAtTime(0.09, t + d + l); g.gain.linearRampToValueAtTime(0, t + d + l + 0.03); o.connect(g).connect(this.out); o.start(t + d); o.stop(t + d + l + 0.05); }
    if (k === 'radio') { const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = 1700; f.Q.value = 1.2; g.gain.setValueAtTime(0.16, t); g.gain.linearRampToValueAtTime(0, t + 0.28); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 2, 0.3); }
  }
  private thump(k: number) {
    const c = this.c!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime;
    s.buffer = this.noise; f.type = 'lowpass';
    f.frequency.setValueAtTime(700, t); f.frequency.exponentialRampToValueAtTime(90, t + 0.22);
    g.gain.setValueAtTime(0.9 * k, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 2, 0.4);
  }
}
