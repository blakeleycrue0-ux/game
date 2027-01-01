/** Zonas de estar junto a la telecabina: mesas con bancos, esquieros, plano, punto de la escuela y papeleras. Arriba y en el valle. */
import * as THREE from 'three';
import { rng } from '../core/math';
import { Builder, M, type Aabb } from './build';
import { SIGN } from './signs';
import { local } from './lift';
import { stn, STN_TABLES } from './station';
import type { HeightField } from './terrain';

/** sitio donde alguien se para o se sienta. `via`: por dónde se entra */
export interface Spot { x: number; z: number; h: number; seat: boolean; via?: [number, number]; top: boolean }
const TABLES: [x: number, z: number, top: boolean][] = [[34.6, 30.6, true], [40.4, 29.2, true], [36.4, 38.4, true], [42.6, 37.0, true], [-35.5, -1291, false], [-29.6, -1290, false]];
/** corros de pie: centro y cuántos */
const RINGS: [x: number, z: number, n: number, r: number, top: boolean][] = [[29.6, 35.2, 3, 0.95, true], [46.6, 32.8, 4, 1.05, true], [32.0, 24.6, 4, 1.15, true], [24.8, 29.6, 5, 1.35, true], [45.2, 42.4, 2, 0.62, true], [38.2, 22.8, 2, 0.60, true], [-43.5, -1283.4, 4, 1.1, false], [-38.6, -1280.2, 3, 0.95, false], [-24.6, -1284.6, 2, 0.62, false], [-47.8, -1280.6, 2, 0.6, false]];
export const SPOTS: Spot[] = [];
for (const [x, z, top] of TABLES) for (const s of [-1, 1]) for (const e of [-1, 1]) SPOTS.push({ x: x + e * 0.44, z: z + s * 0.84, h: s > 0 ? 0 : Math.PI, seat: true, via: [x + e * 1.45, z + s * 0.80], top });
for (const [x, z, n, r, top] of RINGS) for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + x; SPOTS.push({ x: x + Math.sin(a) * r, z: z - Math.cos(a) * r, h: a + Math.PI, seat: false, top }); }
// dentro del edificio del valle: mesas, corro, taquilla y alquiler
for (const [u, v] of STN_TABLES) for (const s of [-1, 1]) for (const e of [-1, 1]) { const [x, z] = stn(u, v); SPOTS.push({ x: x + e * 0.44, z: z + s * 0.84, h: s > 0 ? 0 : Math.PI, seat: true, via: [x + e * 1.45, z + s * 0.80], top: false }); }
for (const [u, v, n, r] of [[-0.6, -1.0, 3, 0.95], [4.6, 0.2, 2, 0.62]]) for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + u, [x, z] = stn(u, v); SPOTS.push({ x: x + Math.sin(a) * r, z: z - Math.cos(a) * r, h: a + Math.PI, seat: false, top: false }); }
for (const [u, v, h] of [[2.4, -6.95, 0], [5.7, -6.95, 0], [-8.7, 2.4, Math.PI], [-6.1, 2.4, Math.PI]]) { const [x, z] = stn(u, v); SPOTS.push({ x, z, h, seat: false, top: false }); }
const indoors = (x: number, z: number) => { const [a, b] = stn(0, 0); return Math.abs(x - a) < 11.4 && Math.abs(z - b) < 11.4; }, H = (x: number, z: number): [number, number] => { const p = local(1, x, z); return [p.x, p.z]; };
/** De la calle al vestíbulo: nave de la telecabina, por detrás de la polea, galería y tornos. Y la puerta principal. */
const THROUGH = [H(-9.6, -6), H(-6.5, -6), H(-6.35, 1.6), H(-5.2, 4.8), H(-3.7, 7.3), H(0, 8.32), H(3.7, 7.3), H(5.1, 4.6), H(5.35, -5.2), H(7.5, -6), stn(12.4, 5.3), stn(9.3, 4.92), stn(6.5, 4.92)], FRONT = [stn(2.7, 16.4), stn(2.7, 9.4)];
/** mesas y esquieros, con holgura, para rodearlos a pie */
const BLOCKS = [...TABLES.map(([x, z]) => [x - 1.32, z - 1.52, x + 1.32, z + 1.52]), [28.5, 30.5, 32.5, 31.9], [37.9, 33.2, 42.2, 34.6], [-42, -1288.3, -38, -1286.9], ...STN_TABLES.map(([u, v]) => { const [x, z] = stn(u, v); return [x - 1.32, z - 1.52, x + 1.32, z + 1.52]; }), ...[[-11, 2.85, -3.8, 6.8], [0.4, -11.6, 7.8, -7.35]].map(([a, b, c, d]) => [...stn(a, b), ...stn(c, d)])];
const cuts = (b: number[], ax: number, az: number, cx: number, cz: number) => { let t0 = 0, t1 = 1; for (const [o, d, lo, hi] of [[ax, cx - ax, b[0], b[2]], [az, cz - az, b[1], b[3]]]) { if (Math.abs(d) < 1e-6) { if (o <= lo || o >= hi) return false; continue; } const u = (lo - o) / d, w = (hi - o) / d; t0 = Math.max(t0, Math.min(u, w)); t1 = Math.min(t1, Math.max(u, w)); } return t1 - t0 > 1e-3; };
/** Camino a pie de un punto a otro rodeando el mobiliario. */
export function route(ax: number, az: number, cx: number, cz: number, depth = 0): [number, number][] {
  if (!depth && indoors(ax, az) !== indoors(cx, cz)) { const inn = indoors(cx, cz), x = inn ? ax : cx, z = inn ? az : cz, W = x < -76 && z > -1281 ? FRONT : THROUGH, P = inn ? W : [...W].reverse(); return [...route(ax, az, ...P[0], 1), ...P.slice(1).map((q) => [...q] as [number, number]), ...route(...P[P.length - 1], cx, cz, 1)]; }
  if (depth < 5) for (const b of BLOCKS) {
    const inA = ax > b[0] && ax < b[2] && az > b[1] && az < b[3], inC = cx > b[0] && cx < b[2] && cz > b[1] && cz < b[3]; if (inA || inC || !cuts(b, ax, az, cx, cz)) continue;
    let best: [number, number] | null = null, d0 = 1e9; for (const x of [b[0] - 0.12, b[2] + 0.12]) for (const z of [b[1] - 0.12, b[3] + 0.12]) { const d = Math.hypot(x - ax, z - az) + Math.hypot(x - cx, z - cz) + (cuts(b, ax, az, x, z) ? 20 : 0) + (cuts(b, x, z, cx, cz) ? 4 : 0); if (Math.hypot(x - ax, z - az) > 0.05 && d < d0) { d0 = d; best = [x, z]; } }
    if (best) return [...(cuts(b, ax, az, ...best) ? [best] : route(ax, az, ...best, depth + 1)), ...route(...best, cx, cz, depth + 1)];
  }
  return [[cx, cz]];
}
/** se talan los árboles que caerían encima */
export const inPlaza = (x: number, z: number, m = 1.6) => SPOTS.some((s) => Math.hypot(s.x - x, s.z - z) < m + 0.8) || Math.hypot(x - 12, z - 12) < 6;

export function buildPlaza(f: HeightField, mat: THREE.Material) {
  const b = new Builder(), solids: Aabb[] = [], r = rng(77), PINE = 0x9a7148, WOOD = 0x6b4630, STEEL = 0x3b4147;
  const solid = (x0: number, z0: number, x1: number, z1: number, h: number) => { const y = f.height((x0 + x1) / 2, (z0 + z1) / 2); solids.push({ x0, x1, z0, z1, y0: y - 1, y1: y + h }); };
  for (const [x, z] of TABLES) {
    const y = f.height(x, z); b.at(x, y, z);
    for (let i = 0; i < 5; i++) b.box(-0.95, 0.70, -0.38 + i * 0.154, 0.95, 0.74, -0.24 + i * 0.154, M.planks, PINE); b.box(-0.9, 0.62, -0.03, 0.9, 0.70, 0.03, M.planks, WOOD);
    for (const s of [-1, 1]) { for (const e of [-1, 1]) b.tube([s * 0.72, -0.25, e * 0.34], [s * 0.72, 0.68, e * 0.10], 0.035, M.metal, STEEL, 6); b.box(s * 0.72 - 0.03, 0.30, -0.22, s * 0.72 + 0.03, 0.35, 0.22, M.metal, STEEL); }
    for (const e of [-1, 1]) { const q = e * 1.02, dy = f.height(x, z + q) - y; for (let i = 0; i < 2; i++) b.box(-0.95, 0.42 + dy, q - 0.15 + i * 0.16, 0.95, 0.46 + dy, q - 0.01 + i * 0.16, M.planks, PINE); for (const s of [-1, 1]) b.box(s * 0.72 - 0.03, -0.25, q - 0.12, s * 0.72 + 0.03, 0.42 + dy, q + 0.12, M.metal, STEEL); solid(x - 0.95, z + q - 0.16, x + 0.95, z + q + 0.16, 0.5); }
    // lo que deja la gente: vasos, termo, guantes
    for (let i = 0; i < 4; i++) { const cx = (r() - 0.5) * 1.4, cz = (r() < 0.5 ? -1 : 1) * (0.14 + r() * 0.14); b.tube([cx, 0.74, cz], [cx, 0.84, cz], 0.032, M.plaster, [0xd6d2c6, 0x8c2f22, 0x35566b][i % 3], 10, 0.038); }
    const tx = (r() - 0.5) * 0.8; b.tube([tx, 0.74, 0], [tx, 0.98, 0], 0.045, M.metal, 0x7f868c, 12); b.tube([tx, 0.98, 0], [tx, 1.04, 0], 0.038, M.rubber, 0x1d1f22, 10); b.rbox(-0.62, 0.74, -0.06, -0.44, 0.79, 0.08, 0.02, M.fabric, 0x23262b);
    b.drift(-0.9, -0.36, -0.2, 0.36, () => 0.735, 0.04, 4, 3);
    solid(x - 0.95, z - 0.40, x + 0.95, z + 0.40, 0.76);
  }
  // esquieros con material apoyado
  const SKI = [0xb5271c, 0x1f4f86, 0xd9d7d1, 0x23262a, 0x3c7a55, 0xd08a1e, 0x6d2f52];
  const rack = (x: number, z: number, n: number) => { const y = f.height(x, z); b.at(x, y, z); for (const e of [0, n * 0.27]) { b.box(e - 0.03, -0.2, -0.03, e + 0.03, 1.12, 0.03, M.metal, STEEL); b.box(e - 0.03, 0, -0.34, e + 0.03, 0.05, 0.34, M.metal, STEEL); } b.box(-0.03, 1.06, -0.05, n * 0.27 + 0.03, 1.13, 0.05, M.planks, 0x8a6844);
    for (let i = 0; i < n; i++) { const h = r(); if (h < 0.28) continue; const s = h < 0.64 ? 1 : -1, L = 1.5 + h * 0.3, c = SKI[Math.floor(r() * 7)], g = (q: number) => s * (0.34 - q * 0.26), e = 0.07 + i * 0.27; for (const d of [0, 0.085]) { b.quad([e + d, 0.02, g(0) + 0.011], [e + d + 0.072, 0.02, g(0) + 0.011], [e + d + 0.072, L, g(L) + 0.011], [e + d, L, g(L) + 0.011], M.gloss, c); b.quad([e + d + 0.072, 0.02, g(0) - 0.011], [e + d, 0.02, g(0) - 0.011], [e + d, L, g(L) - 0.011], [e + d + 0.072, L, g(L) - 0.011], M.gloss, c); b.box(e + d + 0.008, 0.62, g(0.68) - 0.045, e + d + 0.064, 0.74, g(0.68) + 0.045, M.rubber, 0x191b1d); } }
    solid(x - 0.1, z - 0.3, x + n * 0.27 + 0.1, z + 0.3, 1.1); };
  rack(29.0, 31.2, 11); rack(38.4, 33.9, 12); rack(-41.5, -1287.6, 11);
  // plano de pistas a la entrada de la terraza
  for (const [x, z, ry] of [[23.0, 24.4, -0.7], [-22.0, -1280.5, 0.5]] as const) { const y = f.height(x, z); b.at(x, y, z, ry); b.box(-1.6, 0.95, -0.05, 1.6, 2.66, 0, M.paint, 0x20242a); b.quad([-1.52, 1.03, 0.006], [1.52, 1.03, 0.006], [1.52, 2.58, 0.006], [-1.52, 2.58, 0.006], M.sign, 0xffffff, SIGN.map); for (const q of [-1.4, 1.4]) b.box(q - 0.05, -0.4, -0.07, q + 0.05, 2.72, -0.01, M.planks, WOOD); b.box(-1.72, 2.70, -0.34, 1.72, 2.76, 0.24, M.planks, WOOD); b.drift(-1.7, -0.32, 1.7, 0.22, () => 2.76, 0.10, 8, 2); solid(x - 1.3, z - 0.5, x + 1.3, z + 0.5, 2.6); }
  // punto de encuentro de la escuela: dos banderolas altas y conos
  for (const [x, z] of [[8.6, 12.6], [14.8, 10.2]]) { const y = f.height(x, z); b.at(x, y, z, 0.35); b.tube([0, -0.4, 0], [0, 3.4, 0], 0.022, M.metal, 0x2a2e33, 7, 0.014); for (let i = 0; i < 8; i++) { const a = i / 8, c = (i + 1) / 8, w = (q: number) => 0.62 * Math.sqrt(Math.max(0, 1 - q ** 5)), Y = (q: number) => 0.9 + q * 2.5, k = (q: number) => 0.06 * Math.sin(q * 5); for (const s of [1, -1]) { const A: [number, number, number] = [0.02, Y(a), 0.004 * s], B: [number, number, number] = [w(a), Y(a), k(a) + 0.004 * s], C: [number, number, number] = [w(c), Y(c), k(c) + 0.004 * s], D: [number, number, number] = [0.02, Y(c), 0.004 * s]; s > 0 ? b.quad(A, B, C, D, M.fabric, i === 3 ? 0xe4e1d8 : 0xa8160e) : b.quad(B, A, D, C, M.fabric, i === 3 ? 0xe4e1d8 : 0xa8160e); } } }
  for (let i = 0; i < 6; i++) { const x = 9.6 + (i % 2) * 2.4 + i * 0.25, z = 8.5 - i * 2.3, y = f.height(x, z); b.at(x, y, z); b.tube([0, 0, 0], [0, 0.34, 0], 0.11, M.rubber, 0xc8501a, 12, 0.02); b.box(-0.14, 0, -0.14, 0.14, 0.02, 0.14, M.rubber, 0xc8501a); b.tube([0, 0.15, 0], [0, 0.23, 0], 0.070, M.paint, 0xe4e1d8, 12, 0.05); }
  for (const [x, z] of [[31.6, 28.8], [45.2, 39.6], [-32.6, -1287.2]]) { const y = f.height(x, z); b.at(x, y, z); b.tube([0, -0.1, 0], [0, 0.82, 0], 0.20, M.metal, 0x565c63, 16); b.tube([0, 0.82, 0], [0, 0.86, 0], 0.22, M.paint, 0x1d2023, 16); solid(x - 0.2, z - 0.2, x + 0.2, z + 0.2, 0.86); }
  b.at(); const mesh = new THREE.Mesh(b.geometry(), mat); return { mesh, solids };
}
