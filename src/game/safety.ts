/**
 * Seguridad: zonas que la gente respeta de verdad. Un vehículo en marcha, el rotor del helicóptero o una ambulancia cargando abren una zona;
 * quien anda no entra en ella, la rodea o espera fuera mirando, y quien ya estaba dentro se aparta. Los conos los pone y los recoge personal a pie.
 */
import * as THREE from 'three';
import { clamp } from '../core/math';
import { Builder, M } from '../world/build';
import type { World } from '../world/ground';

export type Why = 'helicóptero' | 'vehículo' | 'carga' | 'rescate';
/** Cápsula en el suelo: del punto a al b con un radio. */
export interface Zone { ax: number; az: number; bx: number; bz: number; r: number; why: Why }
export const disc = (x: number, z: number, r: number, why: Why): Zone => ({ ax: x, az: z, bx: x, bz: z, r, why });
/** Por donde va a pasar un vehículo en los próximos segundos. */
export function lane(x: number, z: number, vx: number, vz: number, half: number, nose: number, sec = 2.1): Zone | null { const v = Math.hypot(vx, vz); if (v < 1.2) return null; const k = (nose + v * sec) / v; return { ax: x - vx / v * nose, az: z - vz / v * nose, bx: x + vx * k, bz: z + vz * k, r: half + 0.75, why: 'vehículo' }; }
/** Punto de la cápsula más cercano, distancia y lado. */
export function near(q: Zone, x: number, z: number) { const dx = q.bx - q.ax, dz = q.bz - q.az, L = dx * dx + dz * dz, t = L ? clamp(((x - q.ax) * dx + (z - q.az) * dz) / L, 0, 1) : 0, cx = q.ax + dx * t, cz = q.az + dz * t; return { x: cx, z: cz, d: Math.hypot(x - cx, z - cz) }; }
/** Hacia dónde salir: lejos del eje, y de costado si se está justo encima. */
export function out(q: Zone, x: number, z: number) { const n = near(q, x, z); if (n.d > 0.15) return { x: (x - n.x) / n.d, z: (z - n.z) / n.d, d: n.d }; const dx = q.bx - q.ax, dz = q.bz - q.az, l = Math.hypot(dx, dz); return l > 0.01 ? { x: -dz / l, z: dx / l, d: n.d } : { x: 1, z: 0, d: n.d }; }
/**
 * Corrige el paso de quien va a (tx, tz): null si puede seguir, 'espera' si su destino está dentro o el paso es peligroso,
 * o un punto intermedio para rodear la zona.
 */
export function guard(Z: readonly Zone[], x: number, z: number, tx: number, tz: number): null | 'espera' | [number, number] {
  for (const q of Z) {
    const n = near(q, x, z); if (n.d > q.r + 2.6 || n.d < q.r) continue; const dx = tx - x, dz = tz - z, L = Math.hypot(dx, dz) || 1, ox = (x - n.x) / n.d, oz = (z - n.z) / n.d, toward = -(dx * ox + dz * oz) / L; if (toward < 0.02) continue;
    // ¿pasa el camino por dentro?
    let hit = false; for (let s = 0.6; s <= L && s < q.r * 2 + 6; s += 0.6) if (near(q, x + dx / L * s, z + dz / L * s).d < q.r + 0.15) { hit = true; break; } if (!hit) continue;
    if (q.why === 'vehículo' || near(q, tx, tz).d < q.r + 0.2) { if (n.d < q.r + 0.9) return 'espera'; continue; }
    const s = -oz * dx + ox * dz >= 0 ? 1 : -1, e = clamp(q.r + 1.1 - n.d, -1, 1); return [x + -oz * s * 2 + ox * e * 1.4, z + ox * s * 2 + oz * e * 1.4];
  }
  return null;
}
export const inside = (Z: readonly Zone[], x: number, z: number, m = 0) => Z.find((q) => near(q, x, z).d < q.r + m) ?? null;

/** Cono con banda reflectante y, encima, una luz ámbar. */
export function coneGeometry() {
  const b = new Builder(); b.rbox(-0.19, 0, -0.19, 0.19, 0.035, 0.19, 0.012, M.rubber, 0x1d1f22);
  const r = (y: number) => 0.145 - y * 0.165; for (const [a, c, k] of [[0.03, 0.26, 0xe0480f], [0.26, 0.40, 0xe8e6e0], [0.40, 0.50, 0xe0480f], [0.50, 0.58, 0xe8e6e0], [0.58, 0.70, 0xe0480f]] as const) b.tube([0, a, 0], [0, c, 0], r(a), M.rubber, k, 16, r(c));
  b.tube([0, 0.70, 0], [0, 0.72, 0], 0.034, M.rubber, 0x1d1f22, 12); b.tube([0, 0.72, 0], [0, 0.79, 0], 0.03, M.light, 0xff9320, 10, 0.022); return b.geometry();
}
/** Juego de conos: cada uno está en su sitio, en la mano de alguien o guardado. */
export class Cones {
  readonly list: THREE.Mesh[] = [];
  constructor(scene: THREE.Object3D, private w: World, mat: THREE.Material, n: number) { const g = coneGeometry(); for (let i = 0; i < n; i++) { const m = new THREE.Mesh(g, mat); m.visible = false; this.list.push(m); scene.add(m); } }
  get up() { return this.list.filter((m) => m.visible).length; }
  put(i: number, x: number, z: number) { const m = this.list[i]; m.position.set(x, this.w.height(x, z), z); m.visible = true; }
  take(i: number) { this.list[i].visible = false; }
  clear() { for (const m of this.list) m.visible = false; }
  save() { return this.list.map((m) => (m.visible ? [+m.position.x.toFixed(2), +m.position.z.toFixed(2)] : null)); }
  restore(s?: (number[] | null)[]) { this.clear(); s?.forEach((p, i) => { if (p && this.list[i]) this.put(i, p[0], p[1]); }); }
}
/** Encargo de señalizar una carga: poner los conos, quedarse de control y recogerlos. */
export interface Duty { x: number; z: number; spots: [number, number][]; post: [number, number]; k: number; t: number; phase: 'pone' | 'control' | 'recoge' }
export const ring = (x: number, z: number, r: number, from: number, to: number, n: number): [number, number][] => Array.from({ length: n }, (_, i) => { const a = from + (to - from) * (n > 1 ? i / (n - 1) : 0); return [x + Math.sin(a) * r, z - Math.cos(a) * r]; });
