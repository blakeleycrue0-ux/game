/** Mando por Gamepad API. Pensado para DualSense; sirve cualquiera con disposición estándar. */
import { clamp, clamp01 } from './math';

export const B = { cross: 0, circle: 1, square: 2, triangle: 3, l1: 4, r1: 5, l2: 6, r2: 7, create: 8, options: 9, l3: 10, r3: 11, up: 12, down: 13, left: 14, right: 15, ps: 16, touch: 17 } as const;
export type Key = keyof typeof B;
const KEYS = Object.keys(B) as Key[];
export interface Raw { id: string; mapping: string; axes: readonly number[]; buttons: readonly { pressed: boolean; value: number }[] }
export interface State { lx: number; ly: number; rx: number; ry: number; b: number[] }

/** Zona muerta radial: fuera de ella vuelve a empezar en 0, así no hay salto al salir del centro. */
export function stick(x: number, y: number, dead: number, exp: number): [number, number] {
  const r = Math.hypot(x, y); if (r <= dead) return [0, 0];
  const k = Math.pow(clamp01((r - dead) / (0.97 - dead)), exp) / r; return [clamp(x * k, -1, 1), clamp(y * k, -1, 1)];
}
export const trigger = (v: number, dead: number) => clamp01((v - dead) / (0.98 - dead));

/**
 * Unifica navegadores. Chrome y Safari dan disposición estándar. Si llega sin remapear, el DualSense usa el orden HID:
 * □ ✕ ○ △ L1 R1 L2 R2 Create Options L3 R3 PS panel; ejes LX LY RX L2 R2 RY y cruceta en el eje 9.
 */
export function read(g: Raw, seen: Set<number> = new Set()): State {
  const b = new Array<number>(KEYS.length).fill(0), v = (i: number) => { const q = g.buttons[i]; return q ? Math.max(q.value, q.pressed ? 1 : 0) : 0; }, a = (i: number) => { const q = g.axes[i]; return Number.isFinite(q) ? q : 0; };
  if (g.mapping === 'standard' || !/054c|sony|dualsense|dualshock|wireless controller/i.test(g.id) || g.axes.length < 6) {
    for (let i = 0; i < b.length; i++) b[i] = v(i);
    // un gatillo digital marca pressed con value 1; uno analógico manda su valor
    for (const i of [B.l2, B.r2]) { const q = g.buttons[i]; b[i] = q ? q.value : 0; }
    return { lx: a(0), ly: a(1), rx: a(2), ry: a(3), b };
  }
  [1, 2, 0, 3, 4, 5, 6, 7, 8, 9, 10, 11].forEach((from, to) => { b[to] = v(from); }); b[B.ps] = v(12); b[B.touch] = v(13);
  // el eje de un gatillo vale 0 hasta que se mueve por primera vez, y 0 sería medio apretado
  for (const [k, i] of [[B.l2, 3], [B.r2, 4]]) { if (Math.abs(a(i)) > 0.004) seen.add(i); b[k] = seen.has(i) ? clamp01((a(i) + 1) / 2) : 0; }
  const h = g.axes[9];
  if (h !== undefined && Math.abs(h) <= 1.01) { const d = Math.round(((h + 1) * 7) / 2); b[B.up] = +(d === 7 || d <= 1); b[B.right] = +(d >= 1 && d <= 3); b[B.down] = +(d >= 3 && d <= 5); b[B.left] = +(d >= 5 && d <= 7); if (h === 0) b[B.up] = b[B.right] = b[B.down] = b[B.left] = 0; }
  return { lx: a(0), ly: a(1), rx: a(2), ry: a(5), b };
}

export interface Settings { left: number; right: number; trig: number; look: number; invert: boolean; rumble: boolean }
export const DEFAULTS: Settings = { left: 0.10, right: 0.12, trig: 0.04, look: 1, invert: false, rumble: true };
const NONE: State = { lx: 0, ly: 0, rx: 0, ry: 0, b: new Array(KEYS.length).fill(0) };

export class Pad {
  set: Settings = { ...DEFAULTS };
  connected = false; id = ''; blocked = false;
  /** valores sin filtrar, para la pantalla de prueba */
  raw: State = NONE;
  steer = 0; x = 0; y = 0; rx = 0; ry = 0; l2 = 0; r2 = 0;
  /** el mando ha hecho algo en esta lectura */
  active = false;
  onChange: ((on: boolean) => void) | null = null;
  private down = new Set<Key>(); private edge = new Set<Key>(); private eaten = new Set<Key>();
  private index = -1; private seen = new Set<number>(); private g: Gamepad | null = null;

  constructor() {
    try { const s = JSON.parse(localStorage.getItem('mr.pad') ?? '{}'); for (const k of Object.keys(DEFAULTS) as (keyof Settings)[]) if (typeof s[k] === typeof DEFAULTS[k]) (this.set as any)[k] = s[k]; } catch { /* sin almacenamiento */ }
    // solo sirven para que el navegador empiece a informar; la lectura va por fotograma
    addEventListener('gamepadconnected', () => {}); addEventListener('gamepaddisconnected', () => {});
  }
  save() { try { localStorage.setItem('mr.pad', JSON.stringify(this.set)); } catch { /* sin almacenamiento */ } }
  get sony() { return /054c|dualsense|dualshock|sony/i.test(this.id); }
  get name() { return /0ce6|dualsense/i.test(this.id) ? 'DualSense' : /0df2/i.test(this.id) ? 'DualSense Edge' : /dualshock|05c4|09cc/i.test(this.id) ? 'DualShock 4' : this.id.replace(/\s*\(.*$/, '').trim() || 'Mando'; }

  poll() {
    let list: (Gamepad | null)[] = [];
    try { list = navigator.getGamepads ? [...navigator.getGamepads()] : []; this.blocked = !navigator.getGamepads || (document as any).featurePolicy?.allowsFeature?.('gamepad') === false; } catch { this.blocked = true; }
    const busy = (g: Gamepad) => g.buttons.some((q) => q.pressed) || g.axes.slice(0, 2).some((q) => Math.abs(q) > 0.5), live = list.filter((g): g is Gamepad => !!g && g.connected);
    let g = live.find((q) => q.index === this.index) ?? null;
    // con varios mandos manda el último que se toca
    if (!g || !busy(g)) g = live.find((q) => q.index !== this.index && busy(q)) ?? g ?? live[0] ?? null;
    if ((g?.index ?? -1) !== this.index) { this.index = g?.index ?? -1; this.seen.clear(); this.down.clear(); }
    this.g = g; this.id = g?.id ?? '';
    const r = (this.raw = g ? read(g, this.seen) : NONE), s = this.set;
    [this.steer] = [stick(r.lx, 0, s.left, 1.45)[0]];
    [this.x, this.y] = stick(r.lx, -r.ly, s.left, 1.2); [this.rx, this.ry] = stick(r.rx, r.ry, s.right, 1.7);
    this.l2 = trigger(r.b[B.l2], s.trig); this.r2 = trigger(r.b[B.r2], s.trig);
    this.edge.clear();
    for (const k of KEYS) { const on = r.b[B[k]] > (this.down.has(k) ? 0.35 : 0.5); if (on && !this.down.has(k)) this.edge.add(k); if (on) this.down.add(k); else { this.down.delete(k); this.eaten.delete(k); } }
    this.active = this.edge.size > 0 || !!(this.x || this.y || this.rx || this.ry || this.l2 || this.r2);
    if (!!g !== this.connected) { this.connected = !!g; this.onChange?.(this.connected); }
  }
  /** Mantenido, salvo que la pulsación ya se haya gastado en un menú. */
  held(k: Key) { return this.down.has(k) && !this.eaten.has(k); }
  hit(k: Key) { return this.edge.has(k) && !this.eaten.has(k); }
  /** Lo que esté pulsado no cuenta hasta soltarlo. */
  eat() { for (const k of this.down) this.eaten.add(k); }
  rumble(strong: number, weak: number, ms: number) {
    if (!this.set.rumble) return;
    try { void (this.g as any)?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: clamp01(strong), weakMagnitude: clamp01(weak) })?.catch?.(() => {}); } catch { /* sin vibración */ }
  }
}
