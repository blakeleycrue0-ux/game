/**
 * Público del telesilla: llega esquiando, hace cola con los esquís puestos, pasa la puerta de cuatro en cuatro, se sienta cuando la silla
 * llega por detrás, viaja con la barra bajada y arriba sale deslizando hasta la pista. Todo el recorrido es continuo.
 */
import { clamp, smoothstep, wrapAngle } from '../core/math';
import type { World } from '../world/ground';
import { GATE, LEAVE, LOAD, SEAT, type ChairLift } from '../world/chair';
import type { Visitor } from './visitors';

type P = [number, number];
/** boca de la cola, donde se deja de bajar */
export const MOUTHQ = { x: GATE.x - 9.6, z: GATE.z }, LIMIT = 16, LATE = 1e6;
/** del punto de salida a la pista de Los Enebros */
const AWAY: P[] = [[LEAVE.x, LEAVE.z], [LEAVE.x - 0.5, LEAVE.z + 2.6], [LEAVE.x - 3.4, LEAVE.z + 5.6], [LEAVE.x - 9, LEAVE.z + 5.4], [LEAVE.x - 16, LEAVE.z + 0.6], [LEAVE.x - 23, LEAVE.z - 9], [LEAVE.x - 30, LEAVE.z - 21], [LEAVE.x - 36, LEAVE.z - 34], [LEAVE.x - 38, LEAVE.z - 46]];
const path: { x: number; z: number; s: number; h: number }[] = [];
for (let i = 0; i < AWAY.length - 1; i++) { const a = AWAY[Math.max(0, i - 1)], b = AWAY[i], c = AWAY[i + 1], d = AWAY[Math.min(AWAY.length - 1, i + 2)]; for (let k = 0; k < 10; k++) { const t = k / 10, q = (j: 0 | 1) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3), l = path[path.length - 1], x = q(0), z = q(1); path.push({ x, z, s: l ? l.s + Math.hypot(x - l.x, z - l.z) : 0, h: 0 }); } }
path.forEach((p, i) => { const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)]; p.h = Math.atan2(b.x - a.x, -(b.z - a.z)); });
const END = path[path.length - 1].s;
export const SNOW = new Set(['fila', 'monta', 'sale']);

/** De la puerta (o de donde esté) a la línea de embarque: deja la cola hacia el este y acaba mirando cuesta arriba. */
export function glide(x0: number, z0: number, x1: number, z1: number, u: number) {
  const cx = x1 - 0.2, cz = z0, k = 1 - u, x = k * k * x0 + 2 * k * u * cx + u * u * x1, z = k * k * z0 + 2 * k * u * cz + u * u * z1, dx = 2 * k * (cx - x0) + 2 * u * (x1 - cx), dz = 2 * k * (cz - z0) + 2 * u * (z1 - cz);
  return { x, z, h: u > 0.97 || Math.hypot(dx, dz) < 1e-4 ? Math.PI : Math.atan2(dx, -dz) };
}

export class ChairLine {
  open = true; /** el jugador, sentado o a punto */ guest: { pod: number; seat: number } | null = null;
  /** sillas ya llenas o que se dejan pasar */ private sent = -1;
  constructor(private c: ChairLift, private w: World) {}
  waiting(list: Visitor[]) { return list.filter((p) => p.state === 'fila').sort((a, b) => a.t - b.t); }
  slot(i: number): P { return [GATE.x - 0.55 - (i >> 2) * 1.95, GATE.z + ((i % 4) - 1.5) * 0.66]; }
  riders(pod: number, list: Visitor[]) { return list.filter((p) => p.pod === pod && (p.state === 'silla' || p.state === 'monta')); }
  /** ¿coge la silla al acabar esta bajada? Un grupo entero decide lo mismo. */
  wants(p: Visitor, list: Visitor[]) { const b = p.boss ?? p; return this.open && this.c.running && p.kind !== 'clase' && p.hurt === 0 && (p.route.id === 'enebros' || p.route.id === 'solana') && (b.id * 7 + p.lap * 3) % 5 < 3 && list.reduce((n, q) => n + (q.state === 'fila' ? 1 : 0), 0) < LIMIT; }
  /** Silla que le toca al jugador: la próxima a la que llega con calma. */
  next() { const { chairs } = this.c; let j = -1, t0 = 1e9; for (let i = 0; i < chairs.length; i++) { const t = this.c.toLoad(i); if (t > 4.6 && t < t0) { t0 = t; j = i; } } return j; }
  /** punto de la línea de embarque para cada plaza */
  spot(k: number): P { return [LOAD.x + (1.5 - k) * SEAT, LOAD.z + 0.1]; }

  /** Un paso de quien está en el telesilla. Devuelve true si este visitante lo lleva el telesilla. */
  step(p: Visitor, dt: number, queue: Visitor[], done: (p: Visitor) => void) {
    const { c, w } = this;
    if (p.state === 'fila') {
      if (!this.open) { done(p); return; }
      if (p.t >= LATE && p.pos.x > MOUTHQ.x + 0.4 && Math.abs(p.pos.z - GATE.z) < 1.6) p.t = 1 + queue.reduce((m, q) => (q.t < LATE ? Math.max(m, q.t) : m), 0); // el puesto se coge al entrar en el pasillo
      const i = queue.indexOf(p), s = this.slot(i), dx = s[0] - p.pos.x, dz = s[1] - p.pos.z, D = Math.hypot(dx, dz);
      // fuera del pasillo entra primero por la boca
      const out = p.t >= LATE || p.pos.x < MOUTHQ.x + 0.6 && Math.abs(p.pos.z - GATE.z) > 1.3, tx = out ? MOUTHQ.x + 0.8 : s[0], tz = out ? GATE.z + ((i % 4) - 1.5) * 0.4 : s[1], a = Math.atan2(tx - p.pos.x, -(tz - p.pos.z));
      const front = queue.some((q, j) => j < i && q.pos.x > p.pos.x + 0.2 && q.pos.x - p.pos.x < 1.7 && Math.abs(q.pos.z - p.pos.z) < 0.5), want = D < 0.06 || front && D > 0.3 ? 0 : Math.min(1.35, 0.25 + D * 0.9);
      p.speed += clamp(want - p.speed, -2.5 * dt, 1.1 * dt); const h = D > 0.9 || out ? a : Math.PI / 2; p.heading = wrapAngle(p.heading + clamp(wrapAngle(h - p.heading), -1.7 * dt, 1.7 * dt));
      const m = Math.min(D, p.speed * dt), L = Math.hypot(tx - p.pos.x, tz - p.pos.z) || 1; p.pos.x += ((tx - p.pos.x) / L) * m; p.pos.z += ((tz - p.pos.z) / L) * m;
    } else if (p.state === 'monta') {
      const [x1, z1] = this.spot(p.seat); p.t += dt; const u = clamp(p.t / 3.2, 0, 1), q = glide(p.from[0], p.from[1], x1, z1, u * u * (3 - 2 * u)), v = Math.hypot(q.x - p.pos.x, q.z - p.pos.z) / Math.max(dt, 1e-3);
      p.pos.x = q.x; p.pos.z = q.z; p.speed = Math.min(2.5, v); p.heading = wrapAngle(p.heading + clamp(wrapAngle(q.h - p.heading), -2.6 * dt, 2.6 * dt));
      const t = c.toLoad(p.pod); if (t < 0.12 || t > c.total / 2) { p.state = 'silla'; p.t = 0; p.act = 'silla'; p.from = [p.pos.x, p.pos.z]; p.fromY = p.pos.y; }
    } else if (p.state === 'silla') {
      p.t += dt; const s = c.seat(p.pod, p.seat), k = smoothstep(0, 0.55, p.t), y = s.y - 0.60 * p.size; p.speed = 0; p.low = s.bar; p.heading = s.h;
      p.pos.set(p.from[0] + (s.x - p.from[0]) * k, p.fromY + (y - p.fromY) * k, k < 1 ? p.from[1] + (s.z - p.from[1]) * Math.max(k, 0.5) : s.z);
      if (p.t > 2 && c.toLeave(p.pod) < 0.12 + 0.02 * p.seat) { p.state = 'sale'; p.t = 0; p.low = 0; p.act = 'stand'; p.speed = 1.05; p.slid = false; }
      return;
    } else if (p.state === 'sale') {
      const want = 3.3 + p.seat * 0.22 + (p.level ? 0.6 : 0); p.speed += clamp(want - p.speed, -2 * dt, 0.75 * dt); p.t += p.speed * dt; let i = 0; while (i < path.length - 2 && path[i + 1].s < p.t) i++; const a = path[i], b = path[i + 1], k = clamp((p.t - a.s) / (b.s - a.s), 0, 1), h = a.h + wrapAngle(b.h - a.h) * k;
      // cada uno por su lado: la fila se abre al alejarse de la silla
      const side = (p.seat - 1.5) * (SEAT + 0.75 * smoothstep(2, 22, p.t)), x = a.x + (b.x - a.x) * k, z = a.z + (b.z - a.z) * k; const X = x + Math.cos(h) * side, Z = z + Math.sin(h) * side, e = Math.max(0, 1 - p.t / 2.5); if (!p.slid) { p.slid = true; p.from = [p.pos.x - X, p.pos.z - Z]; p.fromY = p.pos.y - w.height(X, Z); } // se despega de la silla sin tirones
      p.pos.x = X + p.from[0] * e; p.pos.z = Z + p.from[1] * e;
      p.heading = h; if (p.t >= END - 1) { done(p); return; }
    }
    p.pos.y = w.height(p.pos.x, p.pos.z) + (p.state === 'sale' ? p.fromY * Math.max(0, 1 - p.t / 0.9) : 0);
  }
  /** Abre la puerta a la primera fila cuando la próxima silla viene con el tiempo justo. */
  dispatch(queue: Visitor[], list: Visitor[]) {
    const { c } = this; if (!c.running || c.rate !== 1 || !queue.length) return;
    for (let j = 0; j < c.chairs.length; j++) { const t = c.toLoad(j); if (t < 3.9 || t > 4.3 || this.riders(j, list).length) continue;
      const used = this.guest?.pod === j ? this.guest.seat : -1, go = queue.slice(0, 4).filter((p, i) => { const s = this.slot(i); return Math.hypot(s[0] - p.pos.x, s[1] - p.pos.z) < 0.35; }); if (!go.length || go.length < Math.min(4, queue.length) && this.sent !== j) { this.sent = j; return; }
      let k = 0; for (const p of go) { const s = (queue.indexOf(p)) % 4, free = (q: number) => q !== used && !go.some((o) => o !== p && o.state === 'monta' && o.seat === q); k = free(s) ? s : [0, 1, 2, 3].find(free) ?? -1; if (k < 0) continue; p.seat = k; p.pod = j; p.state = 'monta'; p.t = 0; p.from = [p.pos.x, p.pos.z]; }
      return; }
  }
  /** Postura con los esquís puestos sin física: posición, rumbo, impulso y pendiente para la animación. */
  ride(p: Visitor, dt: number, h0: number) { const q = p.phys; q.mode = 'ski'; q.pos.set(p.pos.x, p.pos.y, p.pos.z); const v = p.speed; q.vel.set(Math.sin(p.heading) * v, 0, -Math.cos(p.heading) * v); const r = clamp(wrapAngle(p.heading - h0) / Math.max(dt, 1e-3), -2, 2); q.heading = p.heading; q.steer = clamp(r * 0.35, -0.6, 0.6); q.edge = q.steer; q.yawRate = r; q.latAcc = r * v; q.brake = q.tuck = q.crouch = q.impact = q.wobble = 0; q.push = v > 0.25 && v < 1.6 ? 1 : 0; q.load = 1; this.w.normal(p.pos.x, p.pos.z, q.normal); }
}
