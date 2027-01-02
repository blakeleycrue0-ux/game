/** Sonido: ambiente, motores y sirena sintetizados por código; voces desde archivos, con filtro de radio o de megafonía. */
import { clamp01, smoothstep } from './math';
import type { Way } from './air';
import { bytes } from './assets';
import { BREATH, type Clip } from './voices';

export interface Heard { mode: 'walk' | 'ski' | 'drive'; speed: number; groom: number; steer: number; skid: number; landed: number; crashed: number; inside: boolean; gas: number; engine: number; heli: { state: string; touch: boolean; rpm: number; engine: number; load: number; dist: number; away: number }; storm: number; motion: boolean; van: { dist: number; speed: number; on: boolean; horn: boolean };
  /** moto de otro equipo que se oye */ sled: { k: number; speed: number; gas: number }; /** sirena de la base: distancia y lado */ siren: { on: boolean; dist: number; pan: number } }

export class Sound {
  private c?: AudioContext;
  private out!: GainNode;
  private wind!: { g: GainNode; f: BiquadFilterNode };
  private glide!: { g: GainNode; f: BiquadFilterNode };
  private skid!: { g: GainNode; f: BiquadFilterNode };
  private noise!: AudioBuffer;
  private motor!: { g: GainNode; o: OscillatorNode; o2: OscillatorNode; f: BiquadFilterNode };
  private heli!: { out: GainNode; air: BiquadFilterNode; slap: GainNode; am: GainNode; depth: GainNode; lfo: OscillatorNode; whine: GainNode; o1: OscillatorNode; o2: OscillatorNode; jet: GainNode; jf: BiquadFilterNode; tail: GainNode; to: OscillatorNode };
  private hiss!: { g: GainNode; f: BiquadFilterNode }; private crackle!: GainNode; private horn!: { g: GainNode; o: OscillatorNode }; private diesel!: { g: GainNode; o: OscillatorNode; o2: OscillatorNode; f: BiquadFilterNode; am: GainNode; lfo: OscillatorNode };
  private tick = 0; private touched = false;
  /** salida común, tras el limitador */ private master!: GainNode; private bus!: Record<Way, AudioNode>; private vox!: GainNode; private siren!: { g: GainNode; o: OscillatorNode; o2: OscillatorNode; f: BiquadFilterNode; pan: StereoPannerNode; low: GainNode };
  private playing: AudioScheduledSourceNode[] = []; private turn = 0;
  muted = false; /** volumen de las voces 0..1 */ volume = 0.9; /** voces activadas */ voices = true;

  /** Debe llamarse desde un gesto del usuario (requisito de iOS). */
  start() {
    if (this.c) { void this.c.resume(); return; }
    try {
      const c = (this.c = this.make());
      // todo pasa por un limitador: varias fuentes a la vez no saturan. El ambiente baja un poco cuando alguien habla
      const lim = c.createDynamicsCompressor(); lim.threshold.value = -7; lim.knee.value = 5; lim.ratio.value = 14; lim.attack.value = 0.003; lim.release.value = 0.16;
      this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 1; this.out = c.createGain(); this.out.gain.value = 0.8;
      this.out.connect(this.master); const end = c.createGain(); end.gain.value = 0.7; /* el limitador del navegador sube el nivel por su cuenta */ this.master.connect(lim).connect(end).connect(c.destination);
      this.speakers(c);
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
      { const g = c.createGain(), f = c.createBiquadFilter(), o = c.createOscillator(); g.gain.value = 0; o.type = 'square'; o.frequency.value = 435; f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.7; o.connect(f).connect(g).connect(this.out); o.start(); this.horn = { g, o }; }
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
  /** contexto de audio; las pruebas lo cambian por uno que graba */ make: () => AudioContext = () => new AudioContext();
  get ready() { return !!this.c; }
  /** Un camino por cada forma de oír a alguien: emisora cercana, emisora de montaña, tu propia voz, cara a cara y altavoz de la base. */
  private speakers(c: AudioContext) {
    this.vox = c.createGain(); this.vox.gain.value = this.volume; this.vox.connect(this.master);
    const F = (type: BiquadFilterType, f: number, q = 0.7, g = 0) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.gain.value = g; return n; };
    const G = (k: number) => { const g = c.createGain(); g.gain.value = k; return g; }, chain = (...n: AudioNode[]) => { for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); n[n.length - 1].connect(this.vox); return n[0]; };
    const clip = (k: number) => { const w = c.createWaveShaper(), v = new Float32Array(513); for (let i = 0; i < 513; i++) v[i] = Math.tanh((i / 256 - 1) * k) / Math.tanh(k); w.curve = v; return w; };
    // el altavoz de un transmisor: banda estrecha, nariz en 1,8 kHz y algo de saturación
    const near = chain(F('highpass', 340, 0.9), F('peaking', 1800, 0.8, 5), clip(2.2), F('lowpass', 3300, 0.9), G(0.62));
    const flutter = G(1), lfo = c.createOscillator(), dep = G(0.10); lfo.frequency.value = 5.3; lfo.connect(dep).connect(flutter.gain); lfo.start(); // la señal de montaña oscila
    const field = chain(F('highpass', 460, 1.1), F('peaking', 1700, 0.9, 6), clip(3.6), F('lowpass', 2500, 1.1), flutter, G(0.58));
    const own = chain(F('highpass', 160), F('lowpass', 6500), G(0.80)), face = chain(F('highpass', 110), G(0.85));
    // megafonía: bocina con eco en las fachadas
    const horn = F('bandpass', 1300, 0.55), dry = G(0.9), echo = c.createDelay(1), fb = G(0.34), wet = G(0.4), air = F('lowpass', 2600), pa = (this.pa = G(1)); echo.delayTime.value = 0.21; horn.connect(clip(2.6)).connect(dry).connect(pa); dry.connect(echo).connect(air).connect(wet).connect(pa); air.connect(fb).connect(echo); pa.connect(this.vox);
    this.bus = { near, field, own, face, pa: horn };
    // sirena electromecánica: dos sierras en paralelo que suben y bajan, por una bocina
    const o = c.createOscillator(), o2 = c.createOscillator(), f = F('bandpass', 900, 0.8), g = G(0), pan = c.createStereoPanner(); o.type = 'sawtooth'; o2.type = 'square'; o.frequency.value = o2.frequency.value = 300; const half = G(0.35); o.connect(f); o2.connect(half).connect(f); const low = G(1); f.connect(g).connect(low).connect(pan).connect(this.master); o.start(); o2.start(); this.siren = { g, o, o2, f, pan, low };
  }
  private pa!: GainNode; private wail = 0;
  setMuted(m: boolean) { this.muted = m; if (this.c) this.master.gain.setTargetAtTime(m ? 0 : 1, this.c.currentTime, 0.05); }
  setVoice(volume: number, on: boolean) { this.volume = volume; this.voices = on; if (this.c) this.vox.gain.setTargetAtTime(volume, this.c.currentTime, 0.05); if (!on) this.hush(); }
  suspend(p: boolean) { if (this.c) void (p ? this.c.suspend() : this.c.resume()); }

  update(p: Heard) {
    const c = this.c;
    if (!c) return;
    const v = p.speed, t = c.currentTime, on = p.mode === 'ski' && p.motion ? 1 : 0, s = (n: AudioParam, x: number, k = 0.07) => n.setTargetAtTime(x, t, k);
    const gust = 1 + 0.18 * Math.sin(t * 0.7) + 0.1 * Math.sin(t * 1.9), wall = p.inside ? 0.22 : 1;
    s(this.wind.g.gain, (0.05 + 0.32 * p.storm + 0.55 * smoothstep(3, 32, v)) * gust * wall); s(this.wind.f.frequency, (260 + 420 * p.storm + v * v * 1.7) * (p.inside ? 0.6 : 1));
    s(this.glide.g.gain, on * smoothstep(0.4, 14, v) * (0.13 + 0.13 * Math.abs(p.steer)) * (0.6 + 0.4 * p.groom)); s(this.glide.f.frequency, 420 + v * 42 + p.groom * 320);
    s(this.skid.g.gain, on * clamp01(p.skid) * smoothstep(1.5, 12, v) * 0.55, 0.04); s(this.skid.f.frequency, 1300 + 1500 * p.groom + v * 30);
    const other = p.engine ? null : p.sled, gas = other ? other.gas : p.gas, rev = 46 + gas * 34 + (other ? other.speed : v) * 5.2;
    s(this.motor.g.gain, (other ? other.k * wall : p.engine) * (0.055 + 0.075 * gas), 0.12); s(this.motor.o.frequency, rev, 0.12); s(this.motor.o2.frequency, rev * 0.502, 0.12); s(this.motor.f.frequency, (260 + rev * 6 + gas * 500) * (other ? 0.5 + 0.5 * other.k : 1), 0.12);
    { const N = this.horn, a = p.van; s(N.g.gain, a.on && a.horn ? 0.11 * wall / (1 + Math.max(0, a.dist - 10) / 32) * smoothstep(420, 200, a.dist) : 0, 0.25); s(N.o.frequency, t % 1.1 < 0.55 ? 435 : 580, 0.008); }
    { const D = this.diesel, a = p.van, r = 27 + a.speed * 3.4; s(D.g.gain, a.on ? 0.30 * wall / (1 + Math.max(0, a.dist - 4) / 9) * smoothstep(260, 120, a.dist) : 0, 0.2); s(D.o.frequency, r, 0.2); s(D.o2.frequency, r * 2.02, 0.2); s(D.lfo.frequency, r / 2, 0.2); s(D.f.frequency, 190 + a.speed * 26, 0.2); }
    { const S = this.siren, a = p.siren, far = Math.max(0, a.dist - 6), k = a.on ? 0.34 / (1 + far / 34) * smoothstep(900, 420, a.dist) : 0; if (a.on) { if (this.wail === 0) this.wail = t; const u = ((t - this.wail) % 5.2) / 5.2, up = u < 0.42 ? 1 - Math.exp(-u * 9) : Math.exp(-(u - 0.42) * 2.6); s(S.o.frequency, 260 + 520 * up, 0.09); s(S.o2.frequency, 263 + 526 * up, 0.09); s(S.f.frequency, 700 + 700 * up, 0.09); } else this.wail = 0;
      s(S.g.gain, k * (p.inside ? 0.42 : 1), a.on ? 0.12 : 0.6); s(S.f.Q, p.inside ? 1.6 : 0.8); s(S.pan.pan, a.pan * smoothstep(3, 25, a.dist), 0.1); s(this.pa.gain, 1 / (1 + far / 30)); }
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
  /** Puerta corredera del helicóptero: roce del carril y golpe del cierre. Síntesis, como el resto de efectos. */
  door(shut: boolean) {
    const c = this.c; if (!c || !this.master) return; const t = c.currentTime, burst = (at: number, len: number, type: BiquadFilterType, f: number, q: number, v: number, f1 = f) => { const n = Math.ceil(c.sampleRate * len), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1; const s = c.createBufferSource(), w = c.createBiquadFilter(), g = c.createGain(); s.buffer = b; w.type = type; w.Q.value = q; w.frequency.setValueAtTime(f, t + at); w.frequency.linearRampToValueAtTime(f1, t + at + len); g.gain.setValueAtTime(0, t + at); g.gain.linearRampToValueAtTime(v, t + at + Math.min(0.02, len * 0.2)); g.gain.exponentialRampToValueAtTime(0.0008, t + at + len); s.connect(w).connect(g).connect(this.master!); s.start(t + at); };
    if (!shut) { burst(0, 0.05, 'bandpass', 1500, 2, 0.16); burst(0.05, 0.95, 'bandpass', 420, 0.9, 0.09, 700); } else { burst(0, 0.16, 'lowpass', 260, 0.8, 0.5); burst(0.01, 0.06, 'bandpass', 1900, 2, 0.10); }
  }
  /** Ruidos de la ambulancia: pestillo, portazo, pisada en la caja, ruedas de la camilla y anclaje. `v` ya incluye la distancia. */
  prop(k: 'pestillo' | 'portazo' | 'paso' | 'rueda' | 'ancla' | 'cremallera' | 'tela' | 'velcro' | 'nieve' | 'hebilla' | 'clava', v: number) {
    const c = this.c; if (!c || v < 0.04) return; const t = c.currentTime, hit = (at: number, len: number, type: BiquadFilterType, f: number, q: number, g0: number) => { const s = c.createBufferSource(), w = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; w.type = type; w.frequency.value = f; w.Q.value = q; g.gain.setValueAtTime(0, t + at); g.gain.linearRampToValueAtTime(g0 * v, t + at + 0.004); g.gain.exponentialRampToValueAtTime(0.0004, t + at + len); s.connect(w).connect(g).connect(this.out); s.start(t + at, Math.random() * 2, len + 0.02); };
    if (k === 'pestillo') { hit(0, 0.05, 'bandpass', 1700, 3, 0.55); hit(0.07, 0.09, 'bandpass', 620, 2, 0.5); }
    else if (k === 'portazo') { hit(0, 0.26, 'lowpass', 170, 1, 1.5); hit(0, 0.11, 'bandpass', 520, 1.2, 0.6); hit(0.03, 0.05, 'bandpass', 2100, 3, 0.28); }
    else if (k === 'paso') hit(0, 0.13, 'lowpass', 210, 1.2, 0.8);
    else if (k === 'cremallera') { for (let i = 0; i < 46; i++) { const u = i / 46; hit(u * 1.25 + Math.random() * 0.008, 0.022, 'bandpass', 2300 + 1500 * Math.sin(u * Math.PI) + Math.random() * 300, 5, 0.16 + 0.10 * Math.sin(u * Math.PI)); } }
    else if (k === 'tela') { hit(0, 0.24, 'bandpass', 900 + Math.random() * 300, 0.7, 0.15); hit(0.07, 0.20, 'highpass', 3200, 0.7, 0.06); }
    else if (k === 'velcro') { for (let i = 0; i < 20; i++) hit(i * 0.014 + Math.random() * 0.006, 0.02, 'highpass', 2500 + Math.random() * 1500, 0.8, 0.16); }
    else if (k === 'nieve') { hit(0, 0.20, 'lowpass', 420, 0.8, 0.7); hit(0.01, 0.16, 'bandpass', 1700, 0.8, 0.14); }
    else if (k === 'hebilla') { hit(0, 0.03, 'bandpass', 3100, 6, 0.5); hit(0.035, 0.04, 'bandpass', 1900, 5, 0.4); }
    else if (k === 'clava') { hit(0, 0.18, 'lowpass', 300, 1, 1.1); hit(0, 0.14, 'bandpass', 2000, 0.9, 0.24); }
    else if (k === 'rueda') { hit(0, 0.10, 'bandpass', 380 + Math.random() * 160, 2, 0.20); hit(0.05, 0.04, 'bandpass', 2600, 4, 0.05); }
    else { hit(0, 0.04, 'bandpass', 2300, 5, 0.6); hit(0.05, 0.12, 'bandpass', 420, 2, 0.7); }
  }
  step(run: boolean, inside: boolean) {
    const c = this.c; if (!c) return;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime;
    s.buffer = this.noise; f.type = inside ? 'lowpass' : 'bandpass'; f.frequency.value = inside ? 240 : 1500 + Math.random() * 700; f.Q.value = 0.7;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime((inside ? 0.5 : 0.17) * (run ? 1.3 : 1), t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + (inside ? 0.09 : 0.17));
    s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 2, 0.2);
  }
  /** Abre el canal, reproduce las frases seguidas y lo cierra al acabar. */
  speak(way: Way, list: Clip[], sec: number): void {
    const c = this.c; if (!c) return; const t = c.currentTime, end = t + sec, air = way === 'near' || way === 'field' || way === 'own', field = way === 'field', own = way === 'own';
    if (air) {
      this.blip(own ? [[1320, 0, 0.035]] : field ? [[980, 0, 0.03], [980, 0.05, 0.02]] : [[1180, 0, 0.045], [1560, 0.055, 0.045]], own ? 0.035 : 0.05); this.burst(field ? 0.15 : 0.09, field ? 1500 : 1900, field ? 0.22 : 0.12);
      const bed = own ? 0.006 : field ? 0.030 : 0.012; for (const [g, k] of [[this.hiss.g, bed], [this.crackle, own ? 0 : field ? 0.16 : 0.03]] as const) { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(k, t, 0.04); g.gain.setTargetAtTime(0, end - 0.15, 0.05); }
      this.hiss.f.frequency.setTargetAtTime(field ? 1500 : 2100, t, 0.05); this.blip([[field ? 760 : 940, sec - 0.12, 0.05]], 0.03); this.burst(0.07, 1700, 0.09, sec - 0.08);
    } else if (way === 'pa') this.blip([[660, 0, 0.32], [523, 0.36, 0.42]], 0.05);
    if (this.voices && list.length) void this.play(way, list, t + (way === 'pa' ? 0.95 : air ? 0.17 : 0.04));
  }
  /** Corta la voz que suena. */
  hush() { this.turn++; const c = this.c; for (const s of this.playing) try { s.stop(); } catch { /* aún no había empezado */ } this.playing = []; if (c) { for (const g of [this.hiss.g, this.crackle]) { g.gain.cancelScheduledValues(c.currentTime); g.gain.setTargetAtTime(0, c.currentTime, 0.03); } this.duck(0); } }
  private duck(sec: number) { const t = this.c!.currentTime; for (const [g, low, full] of [[this.out.gain, 0.42, 0.8], [this.siren.low.gain, 0.4, 1]] as const) { g.cancelScheduledValues(t); if (sec > 0) g.setTargetAtTime(low, t, 0.08); g.setTargetAtTime(full, t + sec, 0.25); } }
  private async play(way: Way, list: Clip[], at: number) {
    const c = this.c!, me = ++this.turn;
    try {
      const b = await Promise.all(list.map((q) => bytes(q.url).then((d) => c.decodeAudioData(d.buffer)))); if (me !== this.turn) return;
      let t = Math.max(at, c.currentTime + 0.01); const t0 = t; for (const [i, q] of b.entries()) { const s = c.createBufferSource(); s.buffer = q; s.connect(this.bus[way]); s.start(t); t += list[i].sec + BREATH; this.playing.push(s); s.onended = () => { this.playing = this.playing.filter((o) => o !== s); }; }
      this.duck(t - t0); this.played++;
    } catch (e) { this.failed = String(e); /* sin voz queda el texto */ }
  }
  /** último fallo al reproducir (pruebas) */ failed = '';
  /** voces reproducidas (pruebas) */ played = 0;
  private blip(P: [number, number, number][], k: number) { const c = this.c!, t = c.currentTime; for (const [f, d, l] of P) { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(k, t + d + 0.006); g.gain.setValueAtTime(k, t + d + l); g.gain.linearRampToValueAtTime(0, t + d + l + 0.015); o.connect(g).connect(this.out); o.start(t + d); o.stop(t + d + l + 0.04); } }
  private burst(k: number, f0: number, l: number, d = 0) { const c = this.c!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + d; s.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = f0; f.Q.value = 1.1; g.gain.setValueAtTime(k, t); g.gain.linearRampToValueAtTime(0, t + l); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 2, l + 0.05); }
  /** Tonos: `radio` abre canal, `ring` llamada, `beep` localizador, `ok` tarea hecha. */
  tone(k: 'radio' | 'ring' | 'beep' | 'ok' | 'no' | 'urge' | 'level', level = 1) {
    const c = this.c; if (!c) return;
    const t = c.currentTime, P: Record<string, [number, number, number][]> = { radio: [[1180, 0, 0.05], [880, 0.06, 0.05]], ring: [[740, 0, 0.12], [740, 0.2, 0.12]], beep: [[1900 + 500 * level, 0, 0.05]], ok: [[660, 0, 0.09], [990, 0.09, 0.16]], no: [[220, 0, 0.16]], level: [[587, 0, 0.1], [784, 0.11, 0.1], [1175, 0.22, 0.22]], urge: [[980, 0, 0.13], [740, 0.17, 0.13], [980, 0.34, 0.13], [740, 0.51, 0.13]] };
    for (const [f, d, l] of P[k]) { const o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(0.09, t + d + 0.008); g.gain.setValueAtTime(0.09, t + d + l); g.gain.linearRampToValueAtTime(0, t + d + l + 0.03); o.connect(g).connect(this.out); o.start(t + d); o.stop(t + d + l + 0.05); }
    if (k === 'radio') { const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = 1700; f.Q.value = 1.2; g.gain.setValueAtTime(0.16, t); g.gain.linearRampToValueAtTime(0, t + 0.28); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 2, 0.3); }
  }
  /** golpe entre personas: seco y amortiguado por la ropa */ knock(v: number) { if (this.c && v > 0.03) this.thump(clamp01(v) * 0.8); }
  private thump(k: number) {
    const c = this.c!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime;
    s.buffer = this.noise; f.type = 'lowpass';
    f.frequency.setValueAtTime(700, t); f.frequency.exponentialRampToValueAtTime(90, t + 0.22);
    g.gain.setValueAtTime(0.9 * k, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 2, 0.4);
  }
}
