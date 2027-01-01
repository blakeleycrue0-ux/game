/**
 * Mochila médica y su contenido. Ejes de la mochila: x a la derecha, y hacia arriba (base en 0) y z desde la espalda hacia fuera.
 * En la nieve descansa sobre la espaldera: +z mira al cielo y la tapa se abre por arriba, como una maleta.
 */
import * as THREE from 'three';
import { Builder, M, type P3 } from './build';

export const BAG = { w: 0.17, h: 0.54, body: 0.125, lid: 0.045, r: 0.055 };
const C = { shell: 0x23262b, panel: 0x2c3036, trim: 0x121417, red: 0x9c1a10, lining: 0x8d949b, divider: 0x5d646c, mesh: 0x3a4047, web: 0x3b4046, metal: 0x9aa0a6, band: 0xb9bcbd };

/** rectángulo de esquinas redondeadas: n puntos por esquina, en sentido antihorario visto desde +z */
function outline(w: number, y0: number, y1: number, r: number, n = 6) {
  const o: [number, number, number, number][] = [];
  for (const [cx, cy, a0] of [[w - r, y1 - r, 0], [-w + r, y1 - r, 1], [-w + r, y0 + r, 2], [w - r, y0 + r, 3]] as const) for (let i = 0; i <= n; i++) { const a = (a0 + i / n) * Math.PI / 2, c = Math.cos(a), s = Math.sin(a); o.push([cx + c * r, cy + s * r, c, s]); }
  return o;
}
/** pared entre dos alturas siguiendo un contorno; `out` -1: cara interior */
function wall(b: Builder, p: ReturnType<typeof outline>, z: [number, number, number][], out: 1 | -1, mat: number, col: number, open = false) {
  const id = z.map(([h, d, nz]) => p.map(([x, y, nx, ny]) => b.vert([x + nx * d, y + ny * d, h], [nx * out, ny * out, nz], col, mat)));
  for (let k = 0; k < z.length - 1; k++) for (let i = 0; i < p.length - (open ? 1 : 0); i++) { const j = (i + 1) % p.length, [a, c, d, e] = [id[k][i], id[k][j], id[k + 1][j], id[k + 1][i]]; if (out > 0) { b.tri(a, c, d); b.tri(a, d, e); } else { b.tri(a, d, c); b.tri(a, e, d); } }
}
function face(b: Builder, p: ReturnType<typeof outline>, z: number, up: 1 | -1, mat: number, col: number, inset = 0, puff = 0) {
  let cx = 0, cy = 0; for (const q of p) { cx += q[0] / p.length; cy += q[1] / p.length; } const R = [1, 0.92, 0.72, 0.4], ids = R.map((k) => p.map(([x, y, nx, ny]) => b.vert([cx + (x - nx * inset - cx) * k, cy + (y - ny * inset - cy) * k, z + up * puff * (1 - k ** 4)], [nx * (k > 0.9 ? 0.25 : 0.08), ny * (k > 0.9 ? 0.25 : 0.08), up], col, mat))), c = b.vert([cx, cy, z + up * puff], [0, 0, up], col, mat);
  for (let i = 0; i < p.length; i++) { const j = (i + 1) % p.length; for (let k = 0; k < R.length - 1; k++) { const [q, r, s, t] = [ids[k][i], ids[k][j], ids[k + 1][j], ids[k + 1][i]]; if (up > 0) { b.tri(q, r, s); b.tri(q, s, t); } else { b.tri(q, s, r); b.tri(q, t, s); } } const e = ids[R.length - 1]; if (up > 0) b.tri(e[i], e[j], c); else b.tri(e[i], c, e[j]); }
}
/** cinta plana que pasa por varios puntos, con ancho a lo largo de `side` */
function band(b: Builder, pts: P3[], side: P3, w: number, t: number, mat: number, col: number) {
  const S = new THREE.Vector3(...side).normalize(), q = pts.map((p) => new THREE.Vector3(...p)), up = q.map((_, i) => { const d = q[Math.min(q.length - 1, i + 1)].clone().sub(q[Math.max(0, i - 1)]); return d.cross(S).normalize(); });
  const P = (i: number, s: number, k: number): P3 => { const v = q[i].clone().addScaledVector(S, s * w / 2).addScaledVector(up[i], k * t / 2); return [v.x, v.y, v.z]; };
  for (let i = 0; i < q.length - 1; i++) for (const [s0, k0, s1, k1] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]] as const) b.quad(P(i, s1, k1), P(i, s0, k0), P(i + 1, s0, k0), P(i + 1, s1, k1), mat, col);
}

/** Recorrido de la cremallera por el borde: 0 junto a la bisagra derecha, 1 junto a la izquierda. */
export function zipAt(u: number, out = new THREE.Vector3()) {
  const { w, h, r } = BAG, L = h - 0.05 - r, A = (Math.PI / 2) * r, W = 2 * (w - r), T = 2 * L + 2 * A + W; let s = Math.min(1, Math.max(0, u)) * T;
  if (s < L) return out.set(w, h - 0.05 - s, BAG.body); s -= L; if (s < A) { const a = s / r; return out.set(w - r + Math.cos(a) * r, r - Math.sin(a) * r, BAG.body); } s -= A;
  if (s < W) return out.set(w - r - s, 0, BAG.body); s -= W; if (s < A) { const a = Math.PI / 2 + s / r; return out.set(-w + r + Math.cos(a) * r, r - Math.sin(a) * r, BAG.body); } s -= A; return out.set(-w, r + s, BAG.body);
}

/** Cuerpo: espaldera, paredes con forro, separadores, asas, correas y media cremallera. */
export function bagBody(shell = C.shell) {
  const b = new Builder(), { w, h, body: z, r } = BAG, o = outline(w, 0, h, r);
  wall(b, o, [[0.000, -0.010, -0.7], [0.008, -0.002, -0.3], [0.030, 0.002, 0], [0.070, 0.004, 0], [z - 0.010, 0.001, 0], [z - 0.002, -0.001, 0.2]], 1, M.fabric, shell);
  face(b, o, 0.0, -1, M.fabric, C.trim, 0.010, 0.006); // espaldera
  for (const y of [0.12, 0.27, 0.42]) b.rbox(-0.105, y - 0.045, -0.018, 0.105, y + 0.045, 0.004, 0.012, M.fabric, C.web); // almohadillado
  wall(b, outline(w - 0.012, 0.012, h - 0.012, r - 0.012), [[0.016, 0, 0], [z - 0.004, 0, 0]], -1, M.fabric, C.lining); // forro
  face(b, outline(w - 0.012, 0.012, h - 0.012, r - 0.012), 0.016, 1, M.fabric, C.lining, 0, 0);
  { // canto de la pared, con el ribete
    const I = outline(w - 0.012, 0.012, h - 0.012, r - 0.012), a = o.map(([x, y, nx, ny]) => b.vert([x - nx * 0.001, y - ny * 0.001, z - 0.002], [0, 0, 1], C.trim, M.fabric)), c = I.map(([x, y]) => b.vert([x, y, z - 0.004], [0, 0, 1], C.trim, M.fabric)); for (let i = 0; i < a.length; i++) { const j = (i + 1) % a.length; b.tri(a[i], a[j], c[j]); b.tri(a[i], c[j], c[i]); } }
  // compartimentos: un separador a lo largo y dos atravesados, acolchados y con ribete rojo
  const sep = (x0: number, y0: number, x1: number, y1: number) => { b.rbox(x0, y0, 0.016, x1, y1, 0.092, 0.004, M.fabric, C.divider); b.rbox(x0 - 0.001, y0 - 0.001, 0.090, x1 + 0.001, y1 + 0.001, 0.097, 0.002, M.fabric, C.red); };
  sep(-0.006, 0.016, 0.006, h - 0.016); sep(-w + 0.014, 0.300, -0.008, 0.310); sep(0.008, 0.205, w - 0.014, 0.215);
  // cintas de sujeción dentro de cada hueco
  for (const [x, y] of [[-0.083, 0.16], [-0.083, 0.42], [0.083, 0.11], [0.083, 0.37]]) band(b, [[x - 0.07, y, 0.018], [x - 0.02, y, 0.0185], [x + 0.07, y, 0.018]], [0, 1, 0], 0.020, 0.0015, M.fabric, C.trim);
  // asas: la de arriba y las dos laterales
  for (const [p, s] of [[[[-0.06, h - 0.004, 0.03], [-0.052, h + 0.030, 0.03], [0, h + 0.040, 0.03], [0.052, h + 0.030, 0.03], [0.06, h - 0.004, 0.03]], [0, 0, 1]], [[[w, 0.20, 0.06], [w + 0.030, 0.215, 0.06], [w + 0.036, 0.27, 0.06], [w + 0.030, 0.325, 0.06], [w, 0.34, 0.06]], [0, 0, 1]], [[[-w, 0.20, 0.06], [-w - 0.030, 0.215, 0.06], [-w - 0.036, 0.27, 0.06], [-w - 0.030, 0.325, 0.06], [-w, 0.34, 0.06]], [0, 0, 1]]] as [P3[], P3][]) band(b, p, s, 0.026, 0.006, M.fabric, C.web);
  // tirantes: salen de arriba, se abren a los lados al apoyarla y vuelven a la base; hebilla y cinta ajustable
  for (const s of [-1, 1]) {
    band(b, [[s * 0.060, h - 0.04, -0.006], [s * 0.085, h - 0.09, -0.016], [s * 0.145, h - 0.19, -0.020], [s * 0.212, 0.27, -0.016], [s * 0.222, 0.185, -0.014]], [s * 0.95, 0.3, 0], 0.056, 0.012, M.fabric, C.web);
    band(b, [[s * 0.222, 0.190, -0.014], [s * 0.212, 0.125, -0.014], [s * 0.150, 0.045, -0.008]], [s * 0.9, 0.4, 0], 0.022, 0.003, M.fabric, C.trim); b.rbox(s * 0.222 - 0.020, 0.172, -0.021, s * 0.222 + 0.020, 0.196, -0.006, 0.004, M.rubber, C.trim);
  }
  // bolsillos laterales de malla y cinta de compresión
  for (const s of [-1, 1]) { b.rbox(s > 0 ? w - 0.004 : -w - 0.022, 0.035, 0.026, s > 0 ? w + 0.022 : -w + 0.004, 0.170, 0.100, 0.012, M.fabric, C.mesh); band(b, [[s * (w + 0.005), 0.44, 0.010], [s * (w + 0.007), 0.44, 0.060], [s * (w + 0.004), 0.44, 0.112]], [0, 1, 0], 0.020, 0.003, M.fabric, C.web); b.rbox(s * (w + 0.008) - 0.005, 0.428, 0.048, s * (w + 0.008) + 0.005, 0.452, 0.076, 0.003, M.rubber, C.trim); }
  // costuras
  for (const zz of [0.022, 0.104]) { const p = o.map(([x, y, nx, ny]) => [x + nx * 0.0045, y + ny * 0.0045, zz] as P3); p.push(p[0]); b.pipe(p, 0.0011, M.fabric, 0x555b62, 4); }
  zipTape(b, 0); return b.geometry();
}
/** media cremallera: cinta y dientes */
function zipTape(b: Builder, dz: number) { const n = 90, v = new THREE.Vector3(), p: P3[] = []; for (let i = 0; i <= n; i++) { zipAt(i / n, v); p.push([v.x, v.y, v.z + dz]); } b.pipe(p, 0.0026, M.metal, 0x6d7278, 5); }

/** Tapa. Su origen es la bisagra: baja hacia -y y abulta hacia +z. */
export function bagLid(shell = C.shell, panel = C.panel) {
  const b = new Builder(), { w, h, r, lid } = BAG, y0 = -h, o = outline(w, y0, 0, r);
  wall(b, o, [[0.001, 0.001, 0], [lid * 0.55, 0.002, 0.1], [lid * 0.85, -0.006, 0.5], [lid, -0.020, 0.9]], 1, M.fabric, panel);
  face(b, o, lid, 1, M.fabric, panel, 0.020, 0.006);
  // cara interior: forro, bolsillo de malla transparente y material suelto con sus gomas
  face(b, o, 0.0, -1, M.fabric, C.lining, 0.004, 0); wall(b, o, [[0.0, -0.004, -0.5], [0.001, 0.001, -0.5]], 1, M.fabric, C.trim);
  for (const [y, hh] of [[-0.30, 0.20], [-0.06, 0.17]]) { b.rbox(-w + 0.022, y - hh, -0.012, w - 0.022, y, 0.002, 0.008, M.fabric, 0x767e86); b.rbox(-w + 0.020, y - 0.012, -0.015, w - 0.020, y + 0.002, 0.002, 0.005, M.fabric, C.red); }
  for (let i = 0; i < 3; i++) b.rbox(-0.125 + i * 0.062, -0.385, -0.030, -0.073 + i * 0.062, -0.285, -0.010, 0.006, M.paint, [0xe6e4de, 0xdfe3e6, 0xe6e4de][i]); // sobres de gasas
  for (let i = 0; i < 3; i++) b.rbox(-0.112 + i * 0.062, -0.345, -0.0315, -0.086 + i * 0.062, -0.325, -0.029, 0.001, M.paint, [0x2d5f7f, 0x9c1a10, 0x2d5f7f][i]);
  b.rbox(0.072, -0.395, -0.034, 0.128, -0.285, -0.010, 0.008, M.paint, 0x3b6f92); // caja de guantes
  // tijeras de ropa
  for (const s of [-1, 1]) { b.tube([-0.06 + s * 0.004, -0.165, -0.018], [-0.06 - s * 0.010, -0.070, -0.018], 0.0045, M.metal, C.metal, 6, 0.002); const c: P3[] = []; for (let i = 0; i <= 10; i++) { const a = i / 10 * Math.PI * 2; c.push([-0.06 + s * 0.016 + Math.cos(a) * 0.013, -0.188 + Math.sin(a) * 0.022, -0.018]); } b.pipe(c, 0.0042, M.rubber, C.red, 6); }
  // suero y linterna
  b.tube([0.03, -0.19, -0.024], [0.03, -0.085, -0.024], 0.017, M.glass, 0xbfd3de, 12); b.tube([0.03, -0.085, -0.024], [0.03, -0.068, -0.024], 0.009, M.rubber, 0x2d5f7f, 10); b.tube([0.085, -0.19, -0.022], [0.085, -0.10, -0.022], 0.011, M.metal, 0x2a2d31, 10); b.tube([0.085, -0.10, -0.022], [0.085, -0.075, -0.022], 0.015, M.metal, 0x2a2d31, 10);
  // bolsillo exterior con su cremallera, tira reflectante, cinta MOLLE y parche
  b.rbox(-w + 0.030, -0.500, lid - 0.006, w - 0.030, -0.250, lid + 0.030, 0.020, M.fabric, shell); { const p: P3[] = [[-w + 0.036, -0.36, lid + 0.016], [-w + 0.040, -0.268, lid + 0.018], [0, -0.256, lid + 0.020], [w - 0.040, -0.268, lid + 0.018], [w - 0.036, -0.36, lid + 0.016]]; b.pipe(p, 0.0028, M.metal, 0x6d7278, 5); b.rbox(w - 0.046, -0.392, lid + 0.014, w - 0.032, -0.360, lid + 0.022, 0.003, M.fabric, C.red); }
  band(b, [[-w + 0.032, -0.445, lid + 0.0315], [0, -0.445, lid + 0.0325], [w - 0.032, -0.445, lid + 0.0315]], [0, 1, 0], 0.022, 0.002, M.paint, 0xb9bcbd);
  for (const y of [-0.075, -0.205]) { band(b, [[-w + 0.012, y, lid + 0.004], [0, y, lid + 0.0085], [w - 0.012, y, lid + 0.004]], [0, 1, 0], 0.022, 0.003, M.fabric, C.web); for (let i = -2; i <= 2; i++) b.rbox(i * 0.055 - 0.002, y - 0.012, lid + 0.006, i * 0.055 + 0.002, y + 0.012, lid + 0.011, 0.001, M.fabric, C.trim); }
  b.rbox(-0.040, -0.178, lid + 0.002, 0.040, -0.102, lid + 0.0095, 0.004, M.fabric, C.red); b.box(-0.0085, -0.168, lid + 0.0096, 0.0085, -0.112, lid + 0.0112, M.fabric, 0xe2e0da); b.box(-0.028, -0.1485, lid + 0.0096, 0.028, -0.1315, lid + 0.0112, M.fabric, 0xe2e0da);
  for (const s of [-1, 1]) for (const y of [-0.06, -0.52]) { b.rbox(s * (w - 0.02) - 0.012, y - 0.010, lid - 0.002, s * (w - 0.02) + 0.012, y + 0.010, lid + 0.010, 0.003, M.rubber, C.trim); } // hebillas
  return b.geometry();
}
/** tirador de la cremallera, con cordón rojo */
export function zipPull() { const b = new Builder(); b.rbox(-0.006, -0.009, -0.004, 0.006, 0.009, 0.008, 0.002, M.metal, 0xb6babd); b.pipe([[0.004, 0, 0.006], [0.014, 0, 0.004], [0.026, 0, -0.004]], 0.0028, M.fabric, 0xc02a18, 6); b.rbox(0.024, -0.005, -0.010, 0.046, 0.005, 0.000, 0.002, M.rubber, 0xc02a18); return b.geometry(); }

// ---------------------------------------------------------------- material
/** media férula: canal acolchado; eje largo en y desde 0 (bisagra) hacia -y, abierta hacia -z */
export function splintHalf() {
  const b = new Builder(), N = 14, L = 0.265, R = 0.100, A = 2.05, P = (i: number, r: number, y: number): [P3, P3] => { const a = (i / N * 2 - 1) * A, q = r * (1 - 0.10 * (y / L)); return [[Math.sin(a) * q, -y, Math.cos(a) * q], [Math.sin(a), 0, Math.cos(a)]]; };
  for (let i = 0; i < N; i++) for (let k = 0; k < 6; k++) { const y0 = k / 6 * L, y1 = (k + 1) / 6 * L, v = (r: number, s: 1 | -1, c: number) => [P(i, r, y0), P(i + 1, r, y0), P(i + 1, r, y1), P(i, r, y1)].map(([p, n]) => b.vert(p, [n[0] * s, 0, n[2] * s], c, M.fabric)), o = v(R + 0.005, 1, 0xc2531a), n = v(R - 0.006, -1, 0x3a4047); b.tri(o[0], o[2], o[1]); b.tri(o[0], o[3], o[2]); b.tri(n[0], n[1], n[2]); b.tri(n[0], n[2], n[3]); }
  for (const s of [0, N]) b.pipe([P(s, R, 0)[0], P(s, R, L * 0.5)[0], P(s, R, L)[0]], 0.0065, M.fabric, 0x23262b, 6); for (const y of [0.002, L - 0.002]) { const p: P3[] = []; for (let i = 0; i <= N; i++) p.push(P(i, R, y)[0]); b.pipe(p, 0.0065, M.fabric, 0x23262b, 6); }
  for (const i of [3, 7, 11]) b.pipe([P(i, R + 0.006, 0.02)[0], P(i, R + 0.006, L - 0.02)[0]], 0.003, M.metal, 0x8a9096, 5); return b.geometry();
}
/** cinta de velcro que cierra la férula por delante; se dibuja poco a poco al abrocharla */
export function splintStrap() { const b = new Builder(), N = 24, p: P3[] = []; for (let i = 0; i <= N; i++) { const a = 1.45 + (i / N) * (Math.PI * 2 - 2.9); p.push([Math.sin(a) * 0.1115, 0, Math.cos(a) * 0.1115]); } band(b, p, [0, 1, 0], 0.036, 0.004, M.fabric, 0x8d9299); return b.geometry(); }
/** collarín rígido: cuello cónico con apoyo de barbilla; mira a -z */
export function collar() {
  const b = new Builder(), N = 30, hi = (a: number) => 0.050 + 0.022 * Math.exp(-((a / 0.75) ** 2)) + 0.010 * Math.exp(-(((Math.abs(a) - Math.PI) / 0.8) ** 2)), lo = (a: number) => -0.036 - 0.020 * Math.exp(-((a / 0.7) ** 2)), A = (i: number) => (i / N * 2 - 1) * 3.02;
  const R = (a: number, t: number) => 0.093 + 0.012 * t * t + (t < 0 ? 0.014 * Math.exp(-((a / 0.8) ** 2)) * -t : 0.008 * t), P = (i: number, t: number, d: number): P3 => { const a = A(i), y = t > 0 ? t * hi(a) : -t * lo(a), r = R(a, t) + d; return [Math.sin(a) * r, y, -Math.cos(a) * r]; }, T = [-1, -0.9, -0.45, 0, 0.45, 0.9, 1];
  for (let i = 0; i < N; i++) for (let k = 0; k < T.length - 1; k++) { const c = k === 0 || k === T.length - 2 ? 0x31485c : 0xe3e1da, v = (d: number, s: number) => [P(i, T[k], d), P(i + 1, T[k], d), P(i + 1, T[k + 1], d), P(i, T[k + 1], d)].map((p) => b.vert(p, [p[0] * s * 10, 0, p[2] * s * 10], s > 0 ? c : 0x31485c, M.paint)), o = v(0.004, 1), n = v(-0.007, -1); b.tri(o[0], o[2], o[1]); b.tri(o[0], o[3], o[2]); b.tri(n[0], n[1], n[2]); b.tri(n[0], n[2], n[3]); }
  for (const t of [-1, 1]) { const p: P3[] = []; for (let i = 0; i <= N; i++) p.push(P(i, t, -0.001)); b.pipe(p, 0.0062, M.rubber, 0x31485c, 6); } b.rbox(0.050, -0.022, 0.066, 0.100, 0.022, 0.084, 0.004, M.fabric, 0x31485c); return b.geometry();
}
/** rollo de venda elástica, eje en y */
export function roll() { const b = new Builder(); b.tube([0, -0.04, 0], [0, 0.04, 0], 0.034, M.fabric, 0xd9cdb4, 20); for (const y of [-0.0405, 0.0405]) { const p: P3[] = []; for (let i = 0; i <= 60; i++) { const a = i / 60 * Math.PI * 8, r = 0.006 + 0.026 * i / 60; p.push([Math.cos(a) * r, y, Math.sin(a) * r]); } b.pipe(p, 0.0012, M.fabric, 0xa89a7c, 4); } b.rbox(0.020, -0.012, 0.018, 0.036, 0.012, 0.030, 0.003, M.metal, C.metal); return b.geometry(); }
/** vueltas de venda sobre un miembro, eje en y: se enseñan con `drawRange` según avanza. Índices por tramo constantes. */
export function wrap(fit: (angle: number, y: number) => number, L: number, turns: number) {
  const b = new Builder(), N = turns * 20, w = 0.064; const at = (i: number): [number, number, number] => { const t = i / N; return [t * turns * Math.PI * 2, L / 2 - t * (L - w) - w / 2, 0.0035 + 0.0035 * t]; };
  for (let i = 0; i < N; i++) { const [a, y, r] = at(i), [c, v, q] = at(i + 1), p = (A: number, Y: number, o: number, s: number): P3 => { const R = fit(A, Y + s * w / 2) + o + (s > 0 ? 0.003 : 0); return [Math.cos(A) * R, Y + s * w / 2, Math.sin(A) * R]; }, col = i % 40 < 20 ? 0xd9cdb4 : 0xd2c5aa, id = [p(a, y, r, -1), p(c, v, q, -1), p(c, v, q, 1), p(a, y, r, 1)].map((P) => b.vert(P, [P[0], 0.02, P[2]], col, M.fabric)); b.tri(id[0], id[2], id[1]); b.tri(id[0], id[3], id[2]); }
  const g = b.geometry(); g.userData.n = N; return g;
}
/** manta doblada: capas con canto redondeado; centro en el origen, grosor en z */
export function folded() { const b = new Builder(); for (let i = 0; i < 4; i++) { const z = -0.030 + i * 0.015, d = i % 2 ? 0.002 : 0; b.rbox(-0.068 + d, -0.095 + d, z, 0.068 - d, 0.095 - d, z + 0.0155, 0.006, M.fabric, i % 2 ? 0x33445a : 0x3a4c63); } band(b, [[-0.070, 0, -0.032], [-0.0715, 0, 0], [-0.068, 0, 0.032], [0, 0, 0.0325], [0.068, 0, 0.032], [0.0715, 0, 0], [0.070, 0, -0.032]], [0, 1, 0], 0.024, 0.002, M.fabric, 0xb9bcbd); return b.geometry(); }
