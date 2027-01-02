/**
 * Sala de operaciones: lista de incidencias, prioridades, evolución y ritmo de los avisos. Solo lógica, sin dibujo ni sonido.
 * Una incidencia nunca sustituye a otra: cada una conserva sus personas, su estado y lo que se haya hecho en ella.
 */
import { LEVEL, type Mission, type Prio } from './missions';
import type { Person } from './people';

export type State = 'PENDIENTE' | 'ASIGNADA' | 'EN CAMINO' | 'EN ATENCIÓN' | 'EVACUACIÓN' | 'RESUELTA' | 'CANCELADA';
export type Unit = 'Alfa' | 'Bravo' | 'Charlie';
const NEXT: Record<Prio, Prio> = { baja: 'media', media: 'alta', alta: 'máxima', máxima: 'máxima' };
/** segundos sin atender antes de empeorar; las leves se resuelven solas */
export const PATIENCE: Record<Prio, number> = { baja: 210, media: 300, alta: 240, máxima: Infinity };

export interface Incident {
  id: number; mission: Mission; type: string; prio: Prio; x: number; z: number;
  /** segundo de la jornada en que se creó y hora del reloj */ born: number; clock: string;
  state: State; log: { t: number; state: State; by: Unit | null }[];
  patients: Person[]; friends: Person[]; by: Unit | null; vehicles: string[];
  /** lo que falta para que cambie si nadie acude */ left: number; result: string | null; /** cuándo decide Central por su cuenta */ due?: number; /** lo ha enviado el jugador */ sent?: boolean; warned?: boolean;
  /** la patrulla del jugador la dejó a medias: se retoma donde estaba */ ctx?: unknown;
}
export interface Event { kind: 'empeora' | 'cancela'; inc: Incident }

export class Board {
  readonly list: Incident[] = []; t = 0; private n = 0;
  open(mission: Mission, clock: string): Incident {
    const i: Incident = { id: ++this.n, mission, type: mission.title, prio: mission.prio, x: mission.x, z: mission.z, born: this.t, clock, state: 'PENDIENTE', log: [], patients: [], friends: [], by: null, vehicles: [], left: PATIENCE[mission.prio], result: null };
    i.log.push({ t: this.t, state: i.state, by: null }); this.list.push(i); if (this.list.length > 60) { const k = this.list.findIndex((q) => !live(q)); if (k >= 0) this.list.splice(k, 1); }
    return i;
  }
  set(i: Incident, state: State, by: Unit | null = i.by, result: string | null = null) {
    if (i.state === state && i.by === by) return; i.state = state; i.by = by; if (result) i.result = result; i.log.push({ t: this.t, state, by });
    if (state === 'PENDIENTE') { if (isFinite(i.left)) i.left = PATIENCE[i.prio]; i.vehicles = []; }
  }
  /** abiertas, de más a menos urgente */
  get active() { return this.list.filter(live).sort((a, b) => LEVEL[b.prio] - LEVEL[a.prio] || a.id - b.id); }
  get pending() { return this.active.filter((i) => i.state === 'PENDIENTE'); }
  get closed() { return this.list.filter((i) => !live(i)); }
  of(u: Unit) { return this.active.find((i) => i.by === u) ?? null; }
  /** Partida guardada: se reponen las incidencias con su número; las nuevas siguen la cuenta. */
  get count() { return this.n; }
  refill(list: Incident[], n: number, t: number) { this.list.splice(0, this.list.length, ...list); this.n = n; this.t = t; }
  clear() { this.list.length = 0; this.n = 0; this.t = 0; }
  tick(dt: number): Event[] {
    this.t += dt; const out: Event[] = [];
    for (const i of this.list) {
      if (i.state !== 'PENDIENTE' || (i.left -= dt) > 0) continue;
      if ((i.prio === 'baja' || i.mission.job || i.mission.op) && !i.ctx) { this.set(i, 'CANCELADA', null, i.mission.gone ?? 'Se ha recuperado y sigue por su cuenta'); out.push({ kind: 'cancela', inc: i }); }
      else { i.prio = NEXT[i.prio]; i.left = PATIENCE[i.prio]; out.push({ kind: 'empeora', inc: i }); }
    }
    return out;
  }
}
export const live = (i: Incident) => i.state !== 'RESUELTA' && i.state !== 'CANCELADA';

export type Rate = 'tranquila' | 'normal' | 'intensa';
/** segundos medios entre avisos y cuántos puede haber abiertos a la vez */
export const RATES: Record<Rate, { every: number; max: number; name: string }> = { tranquila: { every: 300, max: 2, name: 'Tranquila' }, normal: { every: 150, max: 3, name: 'Normal' }, intensa: { every: 70, max: 4, name: 'Intensa' } };
export const EVERY = { min: 40, max: 480 };
/** Espera hasta el siguiente aviso: crece con los que siguen abiertos y con los equipos ocupados. `r` entre 0 y 1. */
export function wait(every: number, open: number, freeTeams: number, r: number) { return Math.max(EVERY.min, every) * (0.8 + 0.4 * r) * (1 + 0.35 * open) * (freeTeams > 0 ? 1 : 1.4); }
/** ¿Cabe otro ahora? Nunca con dos sin asignar ni por encima del tope del ritmo elegido. */
export const room = (rate: Rate, open: number, pending: number) => open < RATES[rate].max && pending < 2;
