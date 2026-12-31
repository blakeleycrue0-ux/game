/**
 * Turno de palabra: nunca hablan dos a la vez. Los mensajes esperan por prioridad y, dentro de la misma, por orden de llegada.
 * Una emergencia crítica corta lo que se esté diciendo; lo cortado se repite después una sola vez, salvo la charla.
 */
export const PRIO = { charla: 0, equipos: 1, mision: 2, critica: 3 } as const;
/** `face`: delante de ti, sin radio. `pa`: megafonía de la base. */
export type Way = 'near' | 'field' | 'own' | 'face' | 'pa';
export interface Line { who: string; text: string; way: Way; prio: number; /** pregunta que espera respuesta */ ask?: boolean; again?: boolean; at?: number }
/** cuánto espera un mensaje antes de perder sentido */
const LIFE = [14, 60, 1e9, 1e9], GAP = 0.28;

export class Air {
  now: Line | null = null; left = 0; readonly list: Line[] = []; private t = 0; private gap = 0;
  /** mensajes que han cortado a otro */ cuts = 0;
  constructor(private len: (l: Line) => number, private on: (l: Line, sec: number) => void, private off: () => void) {}
  get busy() { return !!this.now; }
  push(l: Line) {
    l.at = this.t;
    if (l.prio === PRIO.charla && (this.now || this.list.length)) return false; // la charla no hace cola
    const n = this.now;
    if (l.prio >= PRIO.critica && n && n.prio < PRIO.critica) {
      this.off(); this.now = null; this.left = 0; this.cuts++; this.gap = 0;
      if (n.prio > PRIO.charla && !n.again) { n.again = true; this.insert(n, true); }
    }
    this.insert(l); if (!this.now && this.gap <= 0) this.next(); return true;
  }
  private insert(l: Line, first = false) { let i = this.list.findIndex((q) => (first ? q.prio <= l.prio : q.prio < l.prio)); if (i < 0) i = this.list.length; this.list.splice(i, 0, l); }
  private next() {
    let l = this.list.shift(); while (l && this.t - l.at! > LIFE[l.prio]) l = this.list.shift();
    if (!l) return; this.now = l; this.left = this.len(l); this.on(l, this.left);
  }
  tick(dt: number) {
    this.t += dt; if (this.now) { if ((this.left -= dt) > 0) return; this.now = null; this.gap = GAP; return; }
    if (this.gap > 0) this.gap -= dt; if (this.gap <= 0 && this.list.length) this.next();
  }
  /** Quita mensajes; corta el que suena si también cumple. */
  drop(f: (l: Line) => boolean) { for (let i = this.list.length - 1; i >= 0; i--) if (f(this.list[i])) this.list.splice(i, 1); if (this.now && f(this.now)) { this.off(); this.now = null; this.left = 0; } }
}
