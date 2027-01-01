/** Piezas metálicas del snowpark: por dónde se desliza, contra qué se choca y su malla. */
import * as THREE from 'three';
import { clamp } from '../core/math';
import { Builder, M, type P3 } from './build';
import { JUMPS, LANES, PIECES, type Piece } from './park';
import { CUT } from './runs';
import type { HeightField } from './terrain';

export interface RailPoint { x: number; y: number; z: number; /** recorrido sobre la pieza */ s: number }
export interface Rail { p: Piece; pts: RailPoint[]; len: number; /** semiancho de apoyo */ r: number }
export interface OnRail { rail: Rail; /** recorrido y desvío lateral (+ derecha) */ s: number; lat: number; /** dirección horizontal unitaria, pendiente (dy/ds) y altura de la superficie */ dx: number; dz: number; slope: number; y: number; x: number; z: number }
/** punto de la pista 8 a `s` metros del principio y `u` a la derecha, con su dirección */
export function parkAt(s: number, u: number) {
  const P = CUT.find((r) => r.id === 'park')!.path; let i = 1; while (i < P.length - 1 && P[i].s < s) i++; const a = P[i - 1], b = P[i], t = (s - a.s) / (b.s - a.s), L = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / L, dz = (b.z - a.z) / L;
  return { x: a.x + (b.x - a.x) * t - dz * u, z: a.z + (b.z - a.z) * t + dx * u, dx, dz };
}
export class Rails {
  readonly list: Rail[] = [];
  constructor(f: HeightField) {
    for (const p of PIECES) {
      const u = LANES[p.lane], N = Math.ceil(p.len / 0.5), a = parkAt(p.s, u), b = parkAt(p.s + p.len, u), lip = parkAt(p.s - 0.45, u), yb = f.height(b.x, b.z) + p.h, y0 = f.height(lip.x, lip.z) - 0.06, k = (y0 - yb) / p.len, pts: RailPoint[] = [];
      const ex = (b.x - a.x) / p.len, ez = (b.z - a.z) / p.len;
      for (let i = 0; i <= N; i++) {
        const t = i / N, c = p.shape === 'curva' ? Math.sin(t * Math.PI) * 0.9 : 0;
        // recta: paralela a la nieve. Quebrada: plana, baja y plana. Arcoíris: se curva en el centro
        const fall = p.shape === 'descendente' ? (t < 0.3 ? t * 0.45 : t < 0.72 ? 0.135 + (t - 0.3) * 1.81 : 0.895 + (t - 0.72) * 0.375) : t;
        pts.push({ x: a.x + ex * p.len * t - ez * c, z: a.z + ez * p.len * t + ex * c, y: y0 - k * p.len * fall + (p.shape === 'arcoiris' ? Math.sin(t * Math.PI) * 0.55 : 0), s: 0 });
      }
      for (let i = 1; i < pts.length; i++) pts[i].s = pts[i - 1].s + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
      this.list.push({ p, pts, len: pts.at(-1)!.s, r: p.w / 2 });
    }
  }
  /** Pieza bajo un punto, o la más cercana a menos de `m` metros de lado. `s` puede salirse un poco por los extremos. */
  at(x: number, z: number, m = 1, over = 0): OnRail | null {
    let best: OnRail | null = null;
    for (const r of this.list) {
      const a = r.pts[0], e = r.pts[r.pts.length - 1]; if (Math.abs(x - (a.x + e.x) / 2) > r.len / 2 + m + 2 || Math.abs(z - (a.z + e.z) / 2) > r.len / 2 + m + 2) continue;
      const q = this.on(r, x, z); if (q.s < -over || q.s > r.len + over || Math.abs(q.lat) > m || (best && Math.abs(best.lat) < Math.abs(q.lat))) continue; best = q;
    }
    return best;
  }
  on(r: Rail, x: number, z: number): OnRail {
    let b = 1, D = 1e9; for (let i = 1; i < r.pts.length; i++) { const a = r.pts[i - 1], c = r.pts[i], t = clamp(((x - a.x) * (c.x - a.x) + (z - a.z) * (c.z - a.z)) / (c.s - a.s) ** 2, 0, 1), d = Math.hypot(a.x + (c.x - a.x) * t - x, a.z + (c.z - a.z) * t - z); if (d < D) { D = d; b = i; } }
    const a = r.pts[b - 1], c = r.pts[b], L = c.s - a.s, dx = (c.x - a.x) / L, dz = (c.z - a.z) / L, t = ((x - a.x) * dx + (z - a.z) * dz) / L, slope = (c.y - a.y) / L;
    return { rail: r, s: a.s + t * L, lat: (x - a.x) * -dz + (z - a.z) * dx, dx, dz, slope, y: a.y + slope * t * L, x: a.x + dx * t * L, z: a.z + dz * t * L };
  }
  /** estorbo para quien va a pie, la moto y la cámara */
  solids(f: HeightField) { return this.list.flatMap((r) => { const o = [], n = Math.max(1, Math.round(r.len / 2.5)); for (let i = 0; i < n; i++) { const a = r.pts[Math.round((i / n) * (r.pts.length - 1))], b = r.pts[Math.round(((i + 1) / n) * (r.pts.length - 1))]; o.push({ x0: a.x, z0: a.z, x1: b.x, z1: b.z, r: r.r + 0.03, y0: f.height((a.x + b.x) / 2, (a.z + b.z) / 2) - 0.5, y1: Math.max(a.y, b.y) }); } return o; }); }
}

/** Malla de todas las piezas, marcas de tinte en los labios y banderolas. */
export function buildPark(f: HeightField, rails: Rails, mat: THREE.Material) {
  const b = new Builder(), STEEL = 0x4a5057;
  for (const { p, pts, r } of rails.list) {
    b.at(); const side = (i: number): P3 => { const a = pts[Math.max(0, i - 1)], c = pts[Math.min(pts.length - 1, i + 1)], L = Math.hypot(c.x - a.x, c.z - a.z); return [-(c.z - a.z) / L, 0, (c.x - a.x) / L]; };
    const P = (i: number, u: number, d: number): P3 => { const n = side(i), q = pts[i]; return [q.x + n[0] * u, q.y + d, q.z + n[2] * u]; };
    if (p.kind === 'cajon') {
      // superficie de polietileno con cantos de acero y costados de contrachapado
      for (let i = 0; i < pts.length - 1; i++) {
        b.quad(P(i, -r, 0), P(i, r, 0), P(i + 1, r, 0), P(i + 1, -r, 0), M.gloss, p.col);
        for (const s of [-1, 1]) { b.tube(P(i, s * r, -0.015), P(i + 1, s * r, -0.015), 0.022, M.metal, 0xb9bec3, 7); const q = [P(i, s * r, -0.03), P(i + 1, s * r, -0.03), P(i + 1, s * r, -0.20), P(i, s * r, -0.20)]; if (s < 0) q.reverse(); b.quad(q[0], q[1], q[2], q[3], M.planks, 0x6a5138); }
      }
      for (const i of [0, pts.length - 1]) { const q = [P(i, -r, 0), P(i, r, 0), P(i, r, -0.20), P(i, -r, -0.20)]; if (!i) q.reverse(); b.quad(q[0], q[1], q[2], q[3], M.planks, 0x6a5138); }
    } else if (p.kind === 'barandilla') {
      // perfil cuadrado de acero pintado con la cara de arriba gastada
      for (let i = 0; i < pts.length - 1; i++) { const h = 0.09; b.quad(P(i, -r, 0), P(i, r, 0), P(i + 1, r, 0), P(i + 1, -r, 0), M.metal, 0xc3c8cc); for (const s of [-1, 1]) { const q = [P(i, s * r, 0), P(i + 1, s * r, 0), P(i + 1, s * r, -h), P(i, s * r, -h)]; if (s < 0) q.reverse(); b.quad(q[0], q[1], q[2], q[3], M.metal, p.col); } b.quad(P(i, r, -h), P(i, -r, -h), P(i + 1, -r, -h), P(i + 1, r, -h), M.metal, p.col); }
      for (const i of [0, pts.length - 1]) { const e = i ? 1 : -1, q = pts[i], n = side(i), dx = n[2] * e, dz = -n[0] * e; b.tube([q.x, q.y - 0.045, q.z], [q.x + dx * 0.16, q.y - 0.14, q.z + dz * 0.16], 0.05, M.metal, p.col, 9); b.tube([q.x + dx * 0.16, q.y - 0.14, q.z + dz * 0.16], [q.x + dx * 0.18, f.height(q.x, q.z) - 0.5, q.z + dz * 0.18], 0.05, M.metal, p.col, 9); }
    } else for (let i = 0; i < pts.length - 1; i++) b.tube(P(i, 0, -r), P(i + 1, 0, -r), r, M.metal, p.col, 22, r, i === 0 || i === pts.length - 2);
    // patas ancladas en la nieve, con travesaño
    const n = Math.max(2, Math.round(p.len / 2.2)); for (let k = 0; k < n; k++) { const i = Math.round(((k + 0.5) / n) * (pts.length - 1)), d = p.kind === 'cajon' ? -0.18 : p.kind === 'tubo' ? -r * 1.9 : -0.08, w = p.kind === 'cajon' ? r * 0.8 : 0.28; for (const s of [-1, 1]) { const top = P(i, p.kind === 'cajon' ? s * w : 0, d), bot = P(i, s * w, 0); bot[1] = f.height(bot[0], bot[2]) - 0.4; b.tube(bot, top, 0.032, M.metal, STEEL, 7); } }
  }
  // tinte azul en el labio, la mesa y el final de la recepción: así se lee el salto de lejos
  const dye = (s: number, u0: number, u1: number, wide: number, col: number) => { b.at(); const n = Math.ceil((u1 - u0) / 0.8); for (let i = 0; i < n; i++) { const q = (e: number, k: number): P3 => { const p = parkAt(s + k * wide, u0 + ((u1 - u0) * (i + e)) / n); return [p.x, f.height(p.x, p.z) + 0.022, p.z]; }; b.quad(q(0, 1), q(1, 1), q(1, 0), q(0, 0), M.paint, col); } };
  for (const j of JUMPS) { const u = LANES[j.lane], w = j.w - 0.3; dye(j.s + j.R - 0.75, u - w, u + w, 0.5, 0x1f62a0); dye(j.s + j.R + j.D + 0.6, u - w, u + w, 0.5, 0x1f62a0); for (const e of [-1, 1]) for (let k = 0; k < 4; k++) dye(j.s + 0.6 + k * (j.R - 1.4) / 4, u + e * w - 0.09, u + e * w + 0.09, (j.R - 1.4) / 7, 0x2b6ea8);
    // banderolas flexibles a los lados del labio
    for (const e of [-1, 1]) { const q = parkAt(j.s + j.R, u + e * (j.w + 0.9)), y = f.height(q.x, q.z), c = [0x2f8f4a, 0x1d5fae, 0xb3261e][j.lane]; b.at(q.x, y, q.z, Math.atan2(-q.dx, -q.dz)); b.tube([0, -0.4, 0], [0, 1.5, 0], 0.014, M.metal, 0x24272b, 6); b.quad([0, 1.05, 0], [0.42, 1.10, 0], [0.42, 1.40, 0], [0, 1.48, 0], M.fabric, c); b.quad([0.42, 1.10, -0.002], [0, 1.05, -0.002], [0, 1.48, -0.002], [0.42, 1.40, -0.002], M.fabric, c); } }
  b.at(); return new THREE.Mesh(b.geometry(), mat);
}
