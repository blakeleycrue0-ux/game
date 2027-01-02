/** Suelo que pisan todos (nieve + suelos construidos) y colisión con cajas. */
import { clamp01 } from '../core/math';
import type { Ground } from '../player/physics';
import type { Aabb } from './build';
import type { Log } from './under';
import type { HeightField } from './terrain';
import type { Nets } from './nets';
import type { Rails } from './rails';
import { AID, BASE, LIFT_BOT, LIFT_TOP } from './layout';
import { DECK_Y, inStation } from './station';
import { GAR, PAD_H, rampY, ROOM } from './base';
import { inWing, LINK, WING } from './wing';

export interface Floor { x0: number; z0: number; x1: number; z1: number; y: number; y1?: number; ax?: 'x' | 'z'; low?: boolean }
const CELL = 12, key = (x: number, z: number) => Math.floor(x / CELL) * 65536 + Math.floor(z / CELL);
const each = (b: { x0: number; z0: number; x1: number; z1: number }, f: (k: number) => void) => { for (let i = Math.floor(b.x0 / CELL); i <= Math.floor(b.x1 / CELL); i++) for (let j = Math.floor(b.z0 / CELL); j <= Math.floor(b.z1 / CELL); j++) f(i * 65536 + j); };
const NONE: Aabb[][] = [], NEAR: Aabb[][] = [];
function around(m: Map<number, Aabb[]>, x: number, z: number, r: number) { if (!m.size) return NONE; NEAR.length = 0; for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) { const c = m.get(i * 65536 + j); if (c) NEAR.push(c); } return NEAR; }
export class World implements Ground {
  /** obstáculos que se mueven (helicóptero posado) */
  readonly capsules: { x0: number; z0: number; x1: number; z1: number; r: number; y0: number; y1: number }[] = [];
  /** cabinas dentro de las estaciones */
  cabins: World['capsules'] = []; /** sillas del telesilla a ras de suelo */ chairs: World['capsules'] = []; /** cuerdas de pista cerrada */ ropes: World['capsules'] = [];
  nets: Nets | null = null;
  /** piezas del snowpark: quien esquía las trata aparte, porque se sube a ellas */
  rails: Rails | null = null; metal: World['capsules'] = [];
  onPad(x: number, z: number) { return Math.hypot(x - PAD_H.x, z - PAD_H.z) < PAD_H.r; }
  private logs = new Map<number, Log[]>();
  /** suelos construidos: planos o rampas (`y1`: altura en el extremo de `ax`). `low`: el que se pisa si no se dice a qué altura se está */
  private floors = new Map<number, Floor[]>(); private blocks = new Map<number, Aabb[]>();
  addFloors(a: Floor[]) { for (const f of a) each(f, (k) => (this.floors.get(k) ?? this.floors.set(k, []).get(k)!).push(f)); }
  /** cajas que no se mueven, repartidas en cuadrículas: así los edificios nuevos no cuestan nada lejos */
  addSolids(a: Aabb[]) { for (const b of a) each(b, (k) => (this.blocks.get(k) ?? this.blocks.set(k, []).get(k)!).push(b)); }
  /** suelo construido que pisa quien está a la altura `y` */
  floorAt(x: number, z: number, y?: number) { let o = -1e9; for (const f of this.floors.get(key(x, z)) ?? []) { if (x < f.x0 - 0.06 || x > f.x1 + 0.06 || z < f.z0 - 0.06 || z > f.z1 + 0.06) continue; const h = f.y1 === undefined ? f.y : f.y + (f.y1 - f.y) * clamp01(f.ax === 'x' ? (x - f.x0) / (f.x1 - f.x0) : (z - f.z0) / (f.z1 - f.z0)); if (y === undefined ? f.low : h <= y + 0.6) o = Math.max(o, h); } return o; }
  constructor(readonly field: HeightField, readonly solids: Aabb[], logs: Log[] = []) {
    for (const l of logs) for (let i = Math.floor((l.x - 4) / 8); i <= Math.floor((l.x + 4) / 8); i++) for (let j = Math.floor((l.z - 4) / 8); j <= Math.floor((l.z + 4) / 8); j++) { const k = i * 65536 + j; (this.logs.get(k) ?? this.logs.set(k, []).get(k)!).push(l); }
  }
  /** un tronco caído no es un muro: se pisa, se salta o te hace botar */
  private over(x: number, z: number) {
    let o = 0;
    for (const l of this.logs.get(Math.floor(x / 8) * 65536 + Math.floor(z / 8)) ?? []) {
      const s = Math.sin(l.rot), c = Math.cos(l.rot), dx = x - l.x, dz = z - l.z, a = Math.abs(dx * s + dz * c) - l.len / 2, d = Math.hypot(dx * c - dz * s, Math.max(0, a)) / 0.75;
      if (d < 1) o = Math.max(o, l.r * 1.35 * Math.cos(d * 1.5708) ** 2);
    }
    return o;
  }
  height(x: number, z: number, y?: number) { const f = this.floors.size ? this.floorAt(x, z, y) : -1e9; return f > -1e8 ? f : this.ground(x, z); }
  private ground(x: number, z: number) {
    const h = this.field.height(x, z) + this.over(x, z);
    if (x > -80 && x < -43 && z > 10 && z < 78) {
      if (x > ROOM.x0 && x < ROOM.x1 + 0.3 && z > ROOM.z0 && z < ROOM.z1 + 0.35) return BASE.y + 0.08;
      if (x > GAR.x0 && x < GAR.x1 + 0.3 && z > GAR.z0 && z < GAR.z1) return BASE.y + 0.05;
      if (inWing(x, z, 0.3) || (x > LINK.x0 && x < LINK.x1 && z > GAR.z1 - 0.1 && z < WING.z0)) return BASE.y + WING.fl;
      if (Math.hypot(x - PAD_H.x, z - PAD_H.z) < PAD_H.r) return BASE.y + PAD_H.y;
      if (x > PAD_H.x && x < PAD_H.x1 && Math.abs(z - PAD_H.z) < PAD_H.w + 0.1) return Math.max(h, BASE.y + rampY(x) + 0.02);
    }
    for (const p of [LIFT_TOP, LIFT_BOT]) if (Math.abs(x - p.x) < 8.4 && Math.abs(z - p.z) < 9.4) return Math.max(h, p.y + 0.12);
    if (x < -71 && z < -1274 && inStation(x, z, 0.4)) return Math.max(h, LIFT_BOT.y + DECK_Y);
    void AID;
    return h;
  }
  normal(x: number, z: number, out: any, r?: number) { return this.field.normal(x, z, out, r); }
  groomAt(x: number, z: number) { return this.field.groomAt(x, z); }
  iceAt(x: number, z: number) { return this.field.iceAt(x, z); }

  /** Saca un círculo de las cajas. Devuelve la velocidad normal perdida (0 = sin contacto). */
  push(p: { x: number; y: number; z: number }, r: number, v?: { x: number; z: number }, h = 1.7, metal = true) {
    let hit = 0;
    for (const list of [this.solids, ...around(this.blocks, p.x, p.z, r)]) for (const b of list) {
      if (p.x < b.x0 - r || p.x > b.x1 + r || p.z < b.z0 - r || p.z > b.z1 + r || p.y + h < b.y0 || p.y + 0.35 > b.y1) continue;
      const cx = Math.max(b.x0, Math.min(p.x, b.x1)), cz = Math.max(b.z0, Math.min(p.z, b.z1));
      let nx = p.x - cx, nz = p.z - cz, d = Math.hypot(nx, nz);
      if (d >= r) continue;
      if (d < 1e-5) { // centro dentro: por la cara más cercana
        const e = [p.x - b.x0, b.x1 - p.x, p.z - b.z0, b.z1 - p.z], i = e.indexOf(Math.min(...e));
        nx = i === 0 ? -1 : i === 1 ? 1 : 0; nz = i === 2 ? -1 : i === 3 ? 1 : 0; d = -e[i];
      } else { nx /= d; nz /= d; }
      p.x += nx * (r - d); p.z += nz * (r - d);
      if (v) { const vn = v.x * nx + v.z * nz; if (vn < 0) { v.x -= vn * nx; v.z -= vn * nz; hit = Math.max(hit, -vn); } }
    }
    for (const set of metal ? [this.capsules, this.cabins, this.chairs, this.ropes, this.metal] : [this.capsules, this.cabins, this.chairs, this.ropes]) for (const b of set) {
      if (p.y + h < b.y0 || p.y + (set === this.metal ? 0.05 : 0.35) > b.y1) continue;
      const ex = b.x1 - b.x0, ez = b.z1 - b.z0, t = Math.max(0, Math.min(1, ((p.x - b.x0) * ex + (p.z - b.z0) * ez) / (ex * ex + ez * ez))), qx = p.x - b.x0 - ex * t, qz = p.z - b.z0 - ez * t, d = Math.hypot(qx, qz) || 1e-4, R = r + b.r;
      if (d >= R) continue; const nx = qx / d, nz = qz / d; p.x += nx * (R - d); p.z += nz * (R - d);
      if (v) { const vn = v.x * nx + v.z * nz; if (vn < 0) { v.x -= vn * nx; v.z -= vn * nz; hit = Math.max(hit, -vn); } }
    }
    return hit;
  }
  private *along(a: { x: number; z: number }, b: { x: number; z: number }) { yield* this.solids; if (!this.blocks.size) return; const i0 = Math.floor((Math.min(a.x, b.x) - 0.5) / CELL), i1 = Math.floor((Math.max(a.x, b.x) + 0.5) / CELL), j0 = Math.floor((Math.min(a.z, b.z) - 0.5) / CELL), j1 = Math.floor((Math.max(a.z, b.z) + 0.5) / CELL); for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const c = this.blocks.get(i * 65536 + j); if (c) yield* c; } }
  /** Primer choque de un segmento con las cajas, 0..1 (1 = libre). */
  ray(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, pad = 0.18, movable = true) {
    let best = 1;
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    for (const s of this.along(a, b)) {
      let t0 = 0, t1 = best;
      const ax = (o: number, d: number, lo: number, hi: number) => {
        if (Math.abs(d) < 1e-6) { if (o < lo || o > hi) t1 = -1; return; }
        const u = (lo - o) / d, w = (hi - o) / d; t0 = Math.max(t0, Math.min(u, w)); t1 = Math.min(t1, Math.max(u, w));
      };
      ax(a.x, dx, s.x0 - pad, s.x1 + pad); ax(a.y, dy, s.y0 - pad, s.y1 + pad); ax(a.z, dz, s.z0 - pad, s.z1 + pad);
      if (t0 < t1 && t0 > 0) best = t0;
    }
    if (movable) for (const c of this.capsules) for (let i = 1; i <= 14; i++) {
      const t = i / 14; if (t >= best) break; const x = a.x + dx * t, y = a.y + dy * t, z = a.z + dz * t; if (y < c.y0 || y > c.y1 + pad) continue;
      const ex = c.x1 - c.x0, ez = c.z1 - c.z0, q = Math.max(0, Math.min(1, ((x - c.x0) * ex + (z - c.z0) * ez) / (ex * ex + ez * ez)));
      if (Math.hypot(x - c.x0 - ex * q, z - c.z0 - ez * q) < c.r + pad + 0.1) { best = Math.max(0.05, t - 1 / 14); break; }
    }
    return best;
  }
}
