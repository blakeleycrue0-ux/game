/** Pantalla del mando y manejo de los menús con él. */
import { B, DEFAULTS, type Key, type Pad, type Settings } from '../core/pad';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const put = (e: HTMLElement, s: string) => { if (e.textContent !== s) e.textContent = s; };
const SHOWN: [Key, string][] = [['cross', '✕'], ['circle', '○'], ['square', '□'], ['triangle', '△'], ['l1', 'L1'], ['r1', 'R1'], ['l3', 'L3'], ['r3', 'R3'], ['create', 'Create'], ['options', 'Options'], ['touch', 'Panel']];
const HELP: [string, string][] = [['Stick izquierdo', 'girar, andar'], ['Stick derecho', 'cámara'], ['R2', 'bola y remar; esprintar a pie; gas en la moto'], ['L2', 'frenar y derrapar; agacharse a pie'], ['✕', 'saltar: mantén y suelta'], ['○', 'levantarte; mantenido, reinicia la bajada'], ['△', 'usar lo que tienes cerca'], ['R3', 'recentrar la cámara'], ['□', 'poner o quitar esquís'], ['L1', 'radio'], ['Create', 'plano'], ['Options', 'pausa']];
const RANGES: [keyof Settings, string, number, number, number, (v: number) => string][] = [
  ['left', 'Zona muerta, stick izquierdo', 0, 0.35, 0.01, (v) => `${Math.round(v * 100)} %`], ['right', 'Zona muerta, stick derecho', 0, 0.35, 0.01, (v) => `${Math.round(v * 100)} %`],
  ['trig', 'Zona muerta, gatillos', 0, 0.3, 0.01, (v) => `${Math.round(v * 100)} %`], ['look', 'Velocidad de la cámara', 0.4, 2, 0.1, (v) => `×${v.toFixed(1).replace('.', ',')}`]];

export class PadScreen {
  open = false;
  private marks: [Key, HTMLElement][]; private repeat = 0;
  constructor(private pad: Pad, private touch: boolean) {
    $('padB').replaceChildren(...(this.marks = SHOWN.map(([k, t]) => { const e = document.createElement('span'); e.textContent = t; return [k, e] as [Key, HTMLElement]; })).map((q) => q[1]));
    $('padH').replaceChildren(...HELP.map(([a, b]) => { const d = document.createElement('div'), t = document.createElement('dt'), v = document.createElement('dd'); t.textContent = a; v.textContent = b; d.append(t, v); return d; }));
    this.form(); $('padX').onclick = () => this.show(false);
    $('padR').onclick = () => { Object.assign(pad.set, DEFAULTS); pad.save(); this.form(); };
  }
  private form() {
    const s = this.pad.set as any;
    $('padF').replaceChildren(...RANGES.map(([k, t, min, max, step, f]) => {
      const l = document.createElement('label'), n = document.createElement('span'), o = document.createElement('output'), i = document.createElement('input');
      Object.assign(i, { type: 'range', min: String(min), max: String(max), step: String(step) }); i.value = String(s[k]); n.textContent = t; o.textContent = f(s[k]);
      i.oninput = () => { s[k] = Number(i.value); o.textContent = f(s[k]); this.pad.save(); }; l.append(n, o, i); return l;
    }), ...([['invert', 'Invertir cámara vertical'], ['rumble', 'Vibración']] as const).map(([k, t]) => {
      const l = document.createElement('label'), n = document.createElement('span'), i = document.createElement('input'); l.className = 'tick'; i.type = 'checkbox'; i.checked = s[k]; n.textContent = t;
      i.onchange = () => { s[k] = i.checked; this.pad.save(); if (k === 'rumble') this.pad.rumble(0.5, 0.5, 160); }; l.append(n, i); return l;
    }));
  }
  show(v: boolean) { this.open = v; $('pads').classList.toggle('on', v); if (v) $('padX').focus({ preventScroll: true }); else $('padBtn').focus({ preventScroll: true }); }
  status() {
    const p = this.pad;
    return p.blocked ? 'Aquí el navegador no deja usar el mando. Abre el juego en su propia pestaña' : p.connected ? `${p.name} conectado` : this.touch ? 'Usar un mando' : 'Mando sin detectar: conéctalo y pulsa un botón';
  }
  update() {
    const p = this.pad, t = this.status();
    put($('padBtn'), t); $('padBtn').classList.toggle('yes', p.connected);
    if (!this.open) return;
    put($('padT'), p.connected ? `${p.name} conectado` : 'Mando sin detectar');
    put($('padP'), p.blocked ? 'Esta página está dentro de otra que no deja leer el mando. Abre el juego en su propia pestaña.' : p.connected ? 'Mueve los sticks y pulsa botones: debe responder aquí.' : 'Conecta el mando por USB o Bluetooth y pulsa cualquier botón. El navegador no lo muestra hasta la primera pulsación.');
    const r = p.raw, dot = (id: string, x: number, y: number, d: number) => { const e = $(id); e.style.setProperty('--x', x.toFixed(3)); e.style.setProperty('--y', y.toFixed(3)); e.style.setProperty('--z', d.toFixed(3)); };
    dot('padL', r.lx, r.ly, p.set.left); dot('padK', r.rx, r.ry, p.set.right);
    $('padL2').style.setProperty('--v', r.b[B.l2].toFixed(3)); $('padR2').style.setProperty('--v', r.b[B.r2].toFixed(3));
    for (const [k, e] of this.marks) e.classList.toggle('on', r.b[B[k]] > 0.5);
  }

  /** Cruceta o stick para moverse, ✕ para aceptar. Devuelve true si ha gastado la pulsación. */
  nav(root: HTMLElement, dt: number) {
    const p = this.pad, items = [...root.querySelectorAll<HTMLElement>('button, input')].filter((e) => !(e as HTMLButtonElement).disabled && e.offsetParent !== null);
    if (!items.length) return; const top = (e: HTMLElement) => e.getBoundingClientRect().top; if (root.id === 'menu') items.sort((a, b) => top(a) - top(b)); /* como se ve */ const main = Math.max(0, items.findIndex((e) => e.matches('#go, .pri')));
    const at = items.indexOf(document.activeElement as HTMLElement), st = this.open ? 0 : p.y; // en su pantalla los sticks son para probar
    const v = p.held('down') || st < -0.55 ? 1 : p.held('up') || st > 0.55 ? -1 : 0, h = p.held('right') ? 1 : p.held('left') ? -1 : 0;
    this.repeat = v || h ? this.repeat - dt : 0;
    if ((v || h) && this.repeat <= 0) {
      const first = this.repeat === 0 || !this.moving, cur = items[at] as HTMLInputElement | undefined; this.repeat = first ? 0.38 : 0.12; this.moving = true;
      if (h && cur?.type === 'range') { h > 0 ? cur.stepUp() : cur.stepDown(); cur.dispatchEvent(new Event('input')); }
      else if (v) { const n = items[at < 0 ? main : Math.min(items.length - 1, Math.max(0, at + v))]; n.focus({ preventScroll: true }); n.scrollIntoView({ block: 'nearest' }); }
    } else if (!v && !h) this.moving = false;
    if (p.hit('cross')) { const e = items[at < 0 ? main : at]; p.eat(); e.focus({ preventScroll: true }); e.click(); }
  }
  private moving = false;
}
