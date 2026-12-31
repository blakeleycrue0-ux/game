import type { Controls } from '../player/physics';
import { clamp } from './math';
import { Pad } from './pad';

export interface Buttons { brake: HTMLElement; tuck: HTMLElement; jump: HTMLElement; gas: HTMLElement; act: HTMLElement }
export interface Hooks { pause(): void; mute(): void; map(): void; radio(): void; swap(): void; restart(): void; recover(): void; center(): void; /** elige una respuesta de radio; true si había alguna que elegir */ reply(i: number): boolean }

/** Teclado, ratón y táctil. Pulgar izquierdo: palanca. Resto de la pantalla: cámara. Botones según el contexto. */
export class Input implements Controls {
  steer = 0; brake = 0; tuck = 0; jump = false; gas = 0;
  /** palanca para andar: x derecha, y adelante */
  x = 0; y = 0; run = false; act = false; /** esprintar y agacharse, a pie */ sprint = false; low = false;
  touch = matchMedia('(pointer: coarse)').matches;
  /** arrastre de cámara acumulado desde la última lectura */
  dx = 0; dy = 0;
  readonly pad = new Pad();
  /** último dispositivo usado: decide qué botón se enseña */
  device: 'keys' | 'touch' | 'pad' = this.touch ? 'touch' : 'keys';
  private keys = new Set<string>();
  private btn = { brake: false, tuck: false, jump: false, gas: false, act: false };
  /** pulsado desde la última lectura: un toque más corto que un fotograma también cuenta */
  private tap = false;
  private stick: { id: number; x: number; y: number } | null = null;
  private look: { id: number; x: number; y: number } | null = null;
  private ax = 0; private ay = 0;
  constructor(pad: HTMLElement, eye: HTMLElement, private knob: HTMLElement, buttons: Buttons, on: Hooks) {
    addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.code, el = document.activeElement;
      if (/^Arrow|Space/.test(k) && !((k === 'Space') && el instanceof HTMLButtonElement)) e.preventDefault();
      if (e.repeat) return;
      this.device = 'keys';
      this.keys.add(k); if (k === 'KeyE' || k === 'Enter') this.tap = true;
      if (k === 'KeyP' || k === 'Escape') on.pause();
      else if (k === 'KeyN') on.mute();
      else if (k === 'KeyM') on.map();
      else if (/^(Digit|Numpad)[1-6]$/.test(k)) on.reply(Number(k.slice(-1)) - 1);
      else if (k === 'KeyR') on.radio();
      else if (k === 'KeyF') on.swap();
      else if (k === 'KeyT') on.restart();
      else if (k === 'KeyC') on.recover();
      else if (k === 'KeyV') on.center();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') this.device = 'touch'; }, true);
    addEventListener('blur', () => this.release());
    const R = 58;
    const startLook = (el: HTMLElement, e: PointerEvent) => { if (this.look) return; this.look = { id: e.pointerId, x: e.clientX, y: e.clientY }; el.setPointerCapture(e.pointerId); };
    const moveLook = (e: PointerEvent) => {
      if (e.pointerId !== this.look?.id) return;
      this.dx += e.clientX - this.look.x; this.dy += e.clientY - this.look.y; this.look.x = e.clientX; this.look.y = e.clientY;
    };
    const end = (e: PointerEvent) => {
      if (e.pointerId === this.look?.id) this.look = null;
      if (e.pointerId !== this.stick?.id) return;
      this.stick = null; this.ax = this.ay = 0;
      knob.classList.remove('on'); knob.style.setProperty('--d', '0px'); knob.style.setProperty('--e', '0px');
    };
    pad.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return startLook(pad, e);
      if (this.stick) return;
      this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY };
      pad.setPointerCapture(e.pointerId);
      knob.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
      knob.classList.add('on');
    });
    pad.addEventListener('pointermove', (e) => {
      moveLook(e);
      const s = this.stick;
      if (e.pointerId !== s?.id) return;
      let x = e.clientX - s.x, y = e.clientY - s.y;
      const d = Math.hypot(x, y);
      // si el pulgar se pasa, el centro le sigue: cambiar de lado siempre es inmediato
      if (d > R) { const k = (d - R) / d; s.x += x * k; s.y += y * k; x -= x * k; y -= y * k; }
      this.ax = clamp(x / R, -1, 1); this.ay = clamp(-y / R, -1, 1);
      knob.style.setProperty('--d', `${x * 0.62}px`); knob.style.setProperty('--e', `${y * 0.62}px`);
    });
    eye.addEventListener('pointerdown', (e) => startLook(eye, e));
    eye.addEventListener('pointermove', moveLook);
    for (const el of [pad, eye]) for (const t of ['pointerup', 'pointercancel'] as const) el.addEventListener(t, end);
    for (const k of Object.keys(buttons) as (keyof Buttons)[]) {
      const b = buttons[k], set = (v: boolean) => (e: Event) => { e.preventDefault(); this.btn[k] = v; if (v && k === 'act') this.tap = true; b.classList.toggle('on', v); };
      b.addEventListener('pointerdown', set(true));
      for (const t of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(t, set(false));
    }
    addEventListener('contextmenu', (e) => e.preventDefault());
  }
  release() {
    this.pad.eat();
    this.tap = false;
    this.keys.clear(); this.stick = this.look = null; this.ax = this.ay = 0;
    for (const k of Object.keys(this.btn) as (keyof Buttons)[]) this.btn[k] = false;
    this.knob.classList.remove('on');
    this.poll();
  }
  poll() {
    const k = this.keys, has = (...c: string[]) => c.some((x) => k.has(x));
    const d = (has('ArrowRight', 'KeyD') ? 1 : 0) - (has('ArrowLeft', 'KeyA') ? 1 : 0), u = (has('ArrowUp', 'KeyW') ? 1 : 0) - (has('ArrowDown', 'KeyS') ? 1 : 0);
    const p = this.pad;
    if (p.active) this.device = 'pad';
    this.steer = d || p.steer || Math.sign(this.ax) * Math.pow(Math.abs(this.ax), 1.25);
    this.brake = has('ArrowDown', 'KeyS') || this.btn.brake ? 1 : p.l2;
    this.tuck = has('ArrowUp', 'KeyW') || this.btn.tuck ? 1 : p.r2;
    this.gas = has('ArrowUp', 'KeyW') || this.btn.gas ? 1 : p.r2;
    this.jump = has('Space') || this.btn.jump || p.held('cross');
    this.act = has('KeyE', 'Enter') || this.btn.act || this.tap || p.held('triangle'); this.tap = false;
    this.run = has('ShiftLeft', 'ShiftRight') || Math.hypot(this.ax, this.ay) > 0.93 || Math.hypot(p.x, p.y) > 0.93;
    this.sprint = has('ShiftLeft', 'ShiftRight') || p.r2 > 0.5; this.low = has('KeyX', 'ControlLeft') || p.l2 > 0.5;
    const n = Math.max(1, Math.hypot(d, u));
    this.x = d || u ? d / n : this.ax || p.x; this.y = d || u ? u / n : this.ay || p.y;
  }
}
