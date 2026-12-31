/** Sonido sintetizado: viento, deslizamiento y derrape. Sin archivos. */
import { clamp01, smoothstep } from './math';
import type { SkierPhysics } from '../player/physics';

export class Sound {
  private c?: AudioContext;
  private out!: GainNode;
  private wind!: { g: GainNode; f: BiquadFilterNode };
  private glide!: { g: GainNode; f: BiquadFilterNode };
  private skid!: { g: GainNode; f: BiquadFilterNode };
  private noise!: AudioBuffer;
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
    } catch { this.c = undefined; }
  }
  setMuted(m: boolean) { this.muted = m; if (this.c) this.out.gain.setTargetAtTime(m ? 0 : 0.8, this.c.currentTime, 0.05); }
  suspend(p: boolean) { if (this.c) void (p ? this.c.suspend() : this.c.resume()); }

  update(p: SkierPhysics) {
    const c = this.c;
    if (!c) return;
    const v = p.speed, t = c.currentTime, on = p.mode === 'ski' ? 1 : 0, s = (n: AudioParam, x: number, k = 0.07) => n.setTargetAtTime(x, t, k);
    const gust = 1 + 0.18 * Math.sin(t * 0.7) + 0.1 * Math.sin(t * 1.9);
    s(this.wind.g.gain, (0.05 + 0.55 * smoothstep(3, 32, v)) * gust); s(this.wind.f.frequency, 260 + v * v * 1.7);
    s(this.glide.g.gain, on * smoothstep(0.4, 14, v) * (0.13 + 0.13 * Math.abs(p.steer)) * (0.6 + 0.4 * p.groom)); s(this.glide.f.frequency, 420 + v * 42 + p.groom * 320);
    s(this.skid.g.gain, on * clamp01(p.skid) * smoothstep(1.5, 12, v) * 0.55, 0.04); s(this.skid.f.frequency, 1300 + 1500 * p.groom + v * 30);
    if (p.landed > 1) this.thump(clamp01(p.landed / 8));
    if (p.crashed) this.thump(1);
  }
  private thump(k: number) {
    const c = this.c!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime;
    s.buffer = this.noise; f.type = 'lowpass';
    f.frequency.setValueAtTime(700, t); f.frequency.exponentialRampToValueAtTime(90, t + 0.22);
    g.gain.setValueAtTime(0.9 * k, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 2, 0.4);
  }
}
