import type { Controls } from '../player/physics';
import { clamp } from './math';

/** Teclado + táctil. El pulgar izquierdo gira arrastrando; el derecho tiene freno, salto y agachado. */
export class Input implements Controls {
  steer = 0; brake = 0; tuck = 0; jump = false;
  readonly touch = matchMedia('(pointer: coarse)').matches;
  private keys = new Set<string>();
  private btn = { brake: false, tuck: false, jump: false };
  private stick: { id: number; x: number } | null = null;
  private analog = 0;
  constructor(pad: HTMLElement, knob: HTMLElement, buttons: Record<'brake' | 'tuck' | 'jump', HTMLElement>, on: { restart(): void; pause(): void; mute(): void }) {
    addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey) return;
      const k = e.code;
      if (/^Arrow|Space/.test(k) && !(k === 'Space' && document.activeElement instanceof HTMLButtonElement)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(k);
      if (k === 'KeyR') on.restart();
      if (k === 'KeyP' || k === 'Escape') on.pause();
      if (k === 'KeyM') on.mute();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.release());
    const RANGE = 74;
    pad.addEventListener('pointerdown', (e) => {
      if (this.stick) return;
      this.stick = { id: e.pointerId, x: e.clientX };
      pad.setPointerCapture(e.pointerId);
      knob.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
      knob.classList.add('on');
    });
    pad.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.stick?.id) return;
      const d = e.clientX - this.stick.x;
      // si el pulgar se pasa, el centro le sigue: cambiar de lado siempre es inmediato
      if (Math.abs(d) > RANGE) this.stick.x = e.clientX - Math.sign(d) * RANGE;
      const a = clamp(d / RANGE, -1, 1);
      this.analog = Math.sign(a) * Math.pow(Math.abs(a), 1.25);
      knob.style.setProperty('--d', `${a * 34}px`);
    });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== this.stick?.id) return;
      this.stick = null; this.analog = 0;
      knob.classList.remove('on');
      knob.style.setProperty('--d', '0px');
    };
    pad.addEventListener('pointerup', end);
    pad.addEventListener('pointercancel', end);
    for (const k of ['brake', 'tuck', 'jump'] as const) {
      const b = buttons[k], set = (v: boolean) => (e: Event) => { e.preventDefault(); this.btn[k] = v; b.classList.toggle('on', v); };
      b.addEventListener('pointerdown', set(true));
      for (const t of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(t, set(false));
    }
    addEventListener('contextmenu', (e) => e.preventDefault());
  }
  release() {
    this.keys.clear(); this.stick = null; this.analog = 0;
    this.btn.brake = this.btn.tuck = this.btn.jump = false;
  }
  poll() {
    const k = this.keys, has = (...c: string[]) => c.some((x) => k.has(x));
    const d = (has('ArrowRight', 'KeyD') ? 1 : 0) - (has('ArrowLeft', 'KeyA') ? 1 : 0);
    this.steer = d || this.analog;
    this.brake = has('ArrowDown', 'KeyS') || this.btn.brake ? 1 : 0;
    this.tuck = has('ArrowUp', 'KeyW') || this.btn.tuck ? 1 : 0;
    this.jump = has('Space') || this.btn.jump;
  }
}
