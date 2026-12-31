/** Radio y avisos: volumen y activación de las voces, subtítulos y ritmo de las emergencias. Se guarda en el dispositivo. */
import type { Sound } from '../core/audio';
import type { Game } from '../game/game';
import { EVERY, RATES, type Rate } from '../game/ops';
import type { Hud } from './hud';

const $ = (id: string) => document.getElementById(id)!;
const every = (s: number) => (s < 90 ? `cada ${s} s` : `cada ${(s / 60).toFixed(1).replace('.0', '').replace('.', ',')} min`);
export interface Prefs { volume: number; voices: boolean; subs: boolean; rate: Rate; every: number }
const START: Prefs = { volume: 0.9, voices: true, subs: true, rate: 'normal', every: RATES.normal.every };

export class OptionScreen {
  open = false; readonly set: Prefs = { ...START };
  constructor(private sound: Sound, private hud: Hud, private game: Game) {
    try { const s = JSON.parse(localStorage.getItem('mr.radio') ?? '{}'); if (typeof s.volume === 'number') this.set.volume = Math.min(1, Math.max(0, s.volume)); if (typeof s.voices === 'boolean') this.set.voices = s.voices; if (typeof s.subs === 'boolean') this.set.subs = s.subs; if (s.rate in RATES) this.set.rate = s.rate; if (typeof s.every === 'number') this.set.every = Math.min(EVERY.max, Math.max(EVERY.min, s.every)); } catch { /* sin almacenamiento */ }
    this.apply(); $('optsBtn').onclick = () => this.show(true); $('optsX').onclick = () => this.show(false); $('optsTry').onclick = () => { this.sound.start(); this.sound.suspend(false); this.sound.setVoice(this.set.volume, this.set.voices); this.hud.test(); };
  }
  /** Lleva los ajustes al juego. Sin voces, el texto se muestra siempre: nadie se queda sin saber qué pasa. */
  apply() {
    const s = this.set; this.sound.setVoice(s.volume, s.voices); this.hud.voices = s.voices; document.body.dataset.subs = s.subs || !s.voices ? '1' : '0'; this.game.pacing(s.rate, s.every);
  }
  private save() { this.apply(); try { localStorage.setItem('mr.radio', JSON.stringify(this.set)); } catch { /* sin almacenamiento */ } }
  private form() {
    const s = this.set, range = (t: string, min: number, max: number, step: number, v: number, f: (v: number) => string, on: (v: number) => void) => { const l = document.createElement('label'), n = document.createElement('span'), o = document.createElement('output'), i = document.createElement('input'); Object.assign(i, { type: 'range', min: String(min), max: String(max), step: String(step) }); i.value = String(v); n.textContent = t; o.textContent = f(v); i.oninput = () => { on(Number(i.value)); o.textContent = f(Number(i.value)); this.save(); }; l.append(n, o, i); return l; };
    const tick = (t: string, v: boolean, on: (v: boolean) => void, off = false) => { const l = document.createElement('label'), n = document.createElement('span'), i = document.createElement('input'); l.className = 'tick'; i.type = 'checkbox'; i.checked = v; i.disabled = off; n.textContent = t; i.onchange = () => { on(i.checked); this.save(); this.form(); }; l.append(n, i); return l; };
    const pick = document.createElement('div'); pick.className = 'pick'; pick.setAttribute('role', 'group'); pick.setAttribute('aria-label', 'Frecuencia de los avisos');
    pick.append(...(Object.keys(RATES) as Rate[]).map((k) => { const b = document.createElement('button'); b.textContent = RATES[k].name; b.setAttribute('aria-pressed', String(k === s.rate)); b.dataset.rate = k; b.onclick = () => { s.rate = k; s.every = RATES[k].every; this.save(); this.form(); (document.querySelector(`#optsF [data-rate=${k}]`) as HTMLElement).focus({ preventScroll: true }); }; return b; }));
    const h = document.createElement('h3'); h.textContent = 'Frecuencia de los avisos'; const p = document.createElement('p'); p.textContent = `Hasta ${RATES[s.rate].max} incidencias abiertas a la vez. El intervalo es orientativo: se alarga si hay avisos sin cerrar o equipos ocupados.`;
    $('optsF').replaceChildren(range('Volumen de las voces', 0, 1, 0.05, s.volume, (v) => `${Math.round(v * 100)} %`, (v) => { s.volume = v; }), tick('Voces de radio', s.voices, (v) => { s.voices = v; }), tick('Subtítulos', s.subs || !s.voices, (v) => { s.subs = v; }, !s.voices), h, pick, p, range('Intervalo medio', EVERY.min, EVERY.max, 10, s.every, every, (v) => { s.every = v; }));
  }
  show(v: boolean) { this.open = v; if (v) this.form(); $('opts').classList.toggle('on', v); (v ? $('optsX') : $('optsBtn')).focus({ preventScroll: true }); }
}
