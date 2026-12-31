/** Sonido sintetizado: viento, deslizamiento y derrape. Sin archivos. */
import { clamp01, smoothstep } from './math';
import { voiceUrl } from './voices';

export interface Heard { mode: 'walk' | 'ski' | 'drive'; speed: number; groom: number; steer: number; skid: number; landed: number; crashed: number; inside: boolean; gas: number; engine: number; heli: { state: string; touch: boolean; rpm: number; engine: number; load: number; dist: number; away: number }; storm: number; motion: boolean; van: { dist: number; speed: number; on: boolean } }

export class Sound {
  private c?: AudioContext;
  private out!: GainNode;
  private wind!: { g: GainNode; f: BiquadFilterNode };
  private glide!: { g: GainNode; f: BiquadFilterNode };
  private skid!: { g: GainNode; f: BiquadFilterNode };
  private noise!: AudioBuffer;
  private motor!: { g: GainNode; o: OscillatorNode; o2: OscillatorNode; f: BiquadFilterNode };
  private heli!: { out: GainNode; air: BiquadFilterNode; slap: GainNode; am: GainNode; depth: GainNode; lfo: OscillatorNode; whine: GainNode; o1: OscillatorNode; o2: OscillatorNode; jet: GainNode; jf: BiquadFilterNode; tail: GainNode; to: OscillatorNode };
  private hiss!: { g: GainNode; f: BiquadFilterNode }; private crackle!: GainNode; private diesel!: { g: GainNode; o: OscillatorNode; o2: OscillatorNode; f: BiquadFilterNode; am: GainNode; lfo: OscillatorNode };
  private tick = 0; private touched = false;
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
      // radio: siseo muy bajo mientras alguien habla y chasquidos sueltos cuando la señal viene de la montaña
      this.hiss = layer('bandpass', 1900, 0.9, 1); { const s = c.createBufferSource(), f = c.createBiquadFilter(), k = (this.crackle = c.createGain()), q = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), e = q.getChannelData(0); for (let i = 0; i < 26; i++) { const o = Math.floor(Math.random() * (e.length - 400)), a = Math.random() ** 2; for (let j = 0; j < 260; j++) e[o + j] += (Math.random() * 2 - 1) * a * Math.exp(-j / 45); } s.buffer = q; s.loop = true; f.type = 'bandpass'; f.frequency.value = 2300; f.Q.value = 0.6; k.gain.value = 0; s.connect(f).connect(k).connect(this.out); s.start(); }
      // diésel de la ambulancia
      { const g = c.createGain(), f = c.createBiquadFilter(), o = c.createOscillator(), o2 = c.createOscillator(), am = c.createGain(), lfo = c.createOscillator(), d = c.createGain(); g.gain.value = 0; f.type = 'lowpass'; f.frequency.value = 240; o.type = 'sawtooth'; o2.type = 'triangle'; am.gain.value = 0.75; d.gain.value = 0.25; lfo.type = 'square'; lfo.connect(d).connect(am.gain); o.connect(f); o2.connect(f); f.connect(am).connect(g).connect(this.out); o.start(); o2.start(); lfo.start(); this.diesel = { g, o, o2, f, am, lfo }; }
      // motor de dos tiempos: dos sierras desafinadas por un filtro
      const mg = c.createGain(), mf = c.createBiquadFilter(), o = c.createOscillator(), o2 = c.createOscillator();
      mg.gain.value = 0; mf.type = 'lowpass'; mf.frequency.value = 500; o.type = 'sawtooth'; o2.type = 'square'; o.connect(mf); o2.connect(mf); mf.connect(mg).connect(this.out); o.start(); o2.start();
      this.motor = { g: mg, o, o2, f: mf };
      // helicóptero, sintetizado por capas: palas, turbinas, soplido de escape y rotor de cola. Un filtro común hace de aire: de lejos solo llegan los graves
      const H = c.createGain(), air = c.createBiquadFilter(); H.gain.value = 0; air.type = 'lowpass'; air.frequency.value = 6000; air.connect(H).connect(this.out);
      const hs = c.createBufferSource(), hf = c.createBiquadFilter(), am = c.createGain(), slap = c.createGain(), lfo = c.createOscillator(), depth = c.createGain(), shape = c.createWaveShaper();
      const cv = new Float32Array(257); for (let i = 0; i < 257; i++) cv[i] = Math.pow(i / 256, 3) * 2 - 0.6; shape.curve = cv; // golpe seco de pala, no un seno
      hs.buffer = b; hs.loop = true; hs.playbackRate.value = 0.8; hf.type = 'lowpass'; hf.frequency.value = 480; am.gain.value = 0.45; depth.gain.value = 0.5; lfo.frequency.value = 1; lfo.connect(shape).connect(depth).connect(am.gain); slap.gain.value = 0; hs.connect(hf).connect(am).connect(slap).connect(air); hs.start(); lfo.start();
      const o1 = c.createOscillator(), o2b = c.createOscillator(), whine = c.createGain(); o1.type = 'triangle'; o2b.type = 'sine'; whine.gain.value = 0; o1.connect(whine); o2b.connect(whine); whine.connect(air); o1.start(); o2b.start();
      const js = c.createBufferSource(), jf = c.createBiquadFilter(), jet = c.createGain(); js.buffer = b; js.loop = true; js.playbackRate.value = 1.6; jf.type = 'bandpass'; jf.Q.value = 0.8; jet.gain.value = 0; js.connect(jf).connect(jet).connect(air); js.start();
      const to = c.createOscillator(), tf = c.createBiquadFilter(), tail = c.createGain(); to.type = 'sawtooth'; tf.type = 'bandpass'; tf.frequency.value = 620; tf.Q.value = 1.4; tail.gain.value = 0; to.connect(tf).connect(tail).connect(air); to.start();
      this.heli = { out: H, air, slap, am, depth, lfo, whine, o1, o2: o2b, jet, jf, tail, to };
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
    { const D = this.diesel, a = p.van, r = 27 + a.speed * 3.4; s(D.g.gain, a.on ? 0.30 * wall / (1 + Math.max(0, a.dist - 4) / 9) * smoothstep(260, 120, a.dist) : 0, 0.2); s(D.o.frequency, r, 0.2); s(D.o2.frequency, r * 2.02, 0.2); s(D.lfo.frequency, r / 2, 0.2); s(D.f.frequency, 190 + a.speed * 26, 0.2); }
    const h = p.heli, H = this.heli, on2 = h.state !== 'apagado' && h.dist < 1600, far = Math.max(0, h.dist - 8), dop = 1 / (1 + h.away / 340), e = h.engine, n = h.rpm;
    s(H.out.gain, on2 ? 1.5 * wall / (1 + far / 26) * smoothstep(1600, 900, h.dist) : 0, 0.15); s(H.air.frequency, (p.inside ? 420 : 9000 / (1 + far / 45) + 260), 0.2);
    if (on2) {
      // 4 palas a 395 rpm: 26 golpes por segundo; al arrancar se oyen de una en una
      s(H.lfo.frequency, Math.max(0.05, n * 26.3 * dop), 0.1); s(H.slap.gain, 0.75 * smoothstep(0.01, 0.35, n) * (0.55 + 0.6 * h.load), 0.12); s(H.depth.gain, 0.42 + 0.28 * h.load, 0.2);
      s(H.whine.gain, 0.030 * smoothstep(0.02, 0.3, e), 0.2); s(H.o1.frequency, (240 + 2500 * e) * dop, 0.12); s(H.o2.frequency, (352 + 3730 * e) * dop, 0.12);
      s(H.jet.gain, 0.20 * smoothstep(0.05, 0.6, e) * (0.7 + 0.4 * h.load), 0.2); s(H.jf.frequency, 500 + 1700 * e, 0.2);
      s(H.tail.gain, 0.040 * smoothstep(0.15, 0.9, n), 0.2); s(H.to.frequency, Math.max(1, 597 * n * dop), 0.1);
      if (h.state === 'arrancando' && e < 0.3 && h.dist < 60 && t > this.tick) { this.tick = t + 0.11; this.click(0.10 / (1 + far / 12)); } // chispa de encendido
      if (h.touch && !this.touched && h.dist < 90) this.thump(0.5 / (1 + far / 20)); this.touched = h.touch;
    }
    if (p.landed > 1) this.thump(clamp01(p.landed / 8));
    if (p.crashed) this.thump(1);
  }
  private click(k: number) {
    const c = this.c!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime; s.buffer = this.noise; f.type = 'highpass'; f.frequency.value = 2600;
    g.gain.setValueAtTime(k, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.02); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 2, 0.03);
  }
  /** Pisada en nieve o en suelo. */
  step(run: boolean, inside: boolean) {
    const c = this.c; if (!c) return;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime;
    s.buffer = this.noise; f.type = inside ? 'lowpass' : 'bandpass'; f.frequency.value = inside ? 240 : 1500 + Math.random() * 700; f.Q.value = 0.7;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime((inside ? 0.5 : 0.17) * (run ? 1.3 : 1), t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + (inside ? 0.09 : 0.17));
    s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 2, 0.2);
  }
  /** Abre el canal y lo cierra al acabar la frase. `field`: quien habla está en la montaña, con peor señal. Devuelve la duración si hay voz grabada. */
  channel(who: string, text: string, sec: number, field: boolean, own: boolean): void {
    const c = this.c; if (!c) return; const t = c.currentTime, end = t + sec;
    this.blip(own ? [[1320, 0, 0.035]] : field ? [[980, 0, 0.03], [980, 0.05, 0.02]] : [[1180, 0, 0.045], [1560, 0.055, 0.045]], own ? 0.035 : 0.05); this.burst(field ? 0.15 : 0.09, field ? 1500 : 1900, field ? 0.22 : 0.12);
    const bed = own ? 0.006 : field ? 0.030 : 0.012; for (const [g, k] of [[this.hiss.g, bed], [this.crackle, own ? 0 : field ? 0.16 : 0.03]] as const) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(k, t, 0.04); g.gain.setTargetAtTime(0, end, 0.05); }
    this.hiss.f.frequency.setTargetAtTime(field ? 1500 : 2100, t, 0.05); this.blip([[field ? 760 : 940, sec, 0.05]], 0.03); this.burst(0.07, 1700, 0.09, sec + 0.05);
    const url = voiceUrl(who, text); if (url) void this.voice(url, field);
  }
  /** Voz grabada pasada por el altavoz de un transmisor: banda estrecha y algo de saturación. */
  private async voice(url: string, field: boolean) {
    const c = this.c!; try { const b = await c.decodeAudioData(await (await fetch(url)).arrayBuffer()), s = c.createBufferSource(), hp = c.createBiquadFilter(), lp = c.createBiquadFilter(), ws = c.createWaveShaper(), g = c.createGain(), cv = new Float32Array(257); for (let i = 0; i < 257; i++) cv[i] = Math.tanh((i / 128 - 1) * (field ? 3.2 : 1.8)); s.buffer = b; hp.type = 'highpass'; hp.frequency.value = field ? 480 : 330; lp.type = 'lowpass'; lp.frequency.value = field ? 2500 : 3300; ws.curve = cv; g.gain.value = 0.55; s.connect(hp).connect(ws).connect(lp).connect(g).connect(this.out); s.start(); this.played++; } catch { /* sin voz: queda el texto */ }
  }
  /** voces reproducidas (pruebas) */ played = 0;
  private blip(P: [number, number, number][], k: number) { const c = this.c!, t = c.currentTime; for (const [f, d, l] of P) { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(k, t + d + 0.006); g.gain.setValueAtTime(k, t + d + l); g.gain.linearRampToValueAtTime(0, t + d + l + 0.015); o.connect(g).connect(this.out); o.start(t + d); o.stop(t + d + l + 0.04); } }
  private burst(k: number, f0: number, l: number, d = 0) { const c = this.c!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + d; s.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = f0; f.Q.value = 1.1; g.gain.setValueAtTime(k, t); g.gain.linearRampToValueAtTime(0, t + l); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 2, l + 0.05); }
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
