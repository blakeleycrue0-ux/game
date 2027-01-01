/** Vehículos: camilla-trineo, moto de nieve y helicóptero. Origen en el suelo, morro hacia -Z. */
import * as THREE from 'three';
import { Builder, M, type P3 } from './build';
import { SIGN } from './signs';

const RED = 0xa3170f, BLACK = 0x131518, STEEL = 0x8d9299;
const geo = (b: Builder) => b.geometry();

/** Tiradores de la camilla en su propio espacio (punta donde agarra el patrullero). */
export const SLED = { hx: 0.30, hy: 0.86, hz: -2.05, len: 1.95, bed: 0.25 };

export function sledGeometry() {
  const b = new Builder();
  // casco de fibra: fondo plano, bordas altas y proa levantada
  const st: [number, number, number, number][] = []; // z, semiancho, fondo, borda
  for (let i = 0; i <= 14; i++) { const t = i / 14, z = -1.05 + t * 2.1, n = Math.max(0, 1 - t / 0.22), p = Math.max(0, (t - 0.9) / 0.1); st.push([z, 0.335 - 0.115 * n * n - 0.03 * p, 0.045 + 0.25 * n ** 2.2 + 0.03 * p, 0.30 + 0.12 * n * n]); }
  const prof = (s: (typeof st)[0], inside: boolean): P3[] => { const [z, w, y0, y1] = s, k = inside ? 0.024 : 0; return [[-w - 0.03, y1, z], [-w + k, y1 - 0.03, z], [-w * 0.93 + k, y0 + 0.07 + k, z], [-w * 0.74 + k, y0 + k, z], [w * 0.74 - k, y0 + k, z], [w * 0.93 - k, y0 + 0.07 + k, z], [w - k, y1 - 0.03, z], [w + 0.03, y1, z]]; };
  for (const inside of [false, true]) for (let i = 0; i < st.length - 1; i++) { const a = prof(st[i], inside), c = prof(st[i + 1], inside); for (let k = 0; k < 7; k++) inside ? b.quad(a[k], c[k], c[k + 1], a[k + 1], M.gloss, k === 3 ? 0x2a2d31 : 0x7d130c) : b.quad(a[k], a[k + 1], c[k + 1], c[k], M.gloss, RED); }
  for (const e of [0, st.length - 1]) { const p = prof(st[e], false); for (let k = 1; k < 6; k++) { b.quad(p[0], p[k], p[k + 1], p[7], M.gloss, RED); b.quad(p[7], p[k + 1], p[k], p[0], M.gloss, RED); } }
  // patines, borda de goma, franja reflectante y cruz
  for (const x of [-0.17, 0.17]) b.pipe([[x, 0.17, -0.92], [x, 0.045, -0.66], [x, 0.022, -0.4], [x, 0.022, 0.95]], 0.021, M.metal, STEEL, 6);
  for (const s of [-1, 1]) { for (let i = 0; i < st.length - 1; i++) b.tube([s * (st[i][1] + 0.03), st[i][3], st[i][0]], [s * (st[i + 1][1] + 0.03), st[i + 1][3], st[i + 1][0]], 0.017, M.rubber, BLACK, 6, 0.017, false); const x = s * 0.342; b.quad(...(s > 0 ? [[x, 0.17, 0.72], [x, 0.17, -0.5], [x + 0.003, 0.225, -0.5], [x + 0.003, 0.225, 0.72]] : [[x, 0.17, -0.5], [x, 0.17, 0.72], [x - 0.003, 0.225, 0.72], [x - 0.003, 0.225, -0.5]]) as [P3, P3, P3, P3], M.metal, 0xb9bcc0); }
  // varas: de la proa a las manos, con empuñaduras y freno de cadena
  for (const s of [-1, 1]) { b.pipe([[s * 0.20, 0.33, -0.92], [s * 0.27, 0.52, -1.35], [s * SLED.hx, SLED.hy - 0.03, SLED.hz + 0.30], [s * SLED.hx, SLED.hy, SLED.hz - 0.10]], 0.017, M.metal, STEEL, 8); b.tube([s * SLED.hx, SLED.hy - 0.012, SLED.hz + 0.12], [s * SLED.hx, SLED.hy, SLED.hz - 0.12], 0.024, M.rubber, RED, 8); }
  b.tube([-0.235, 0.42, -1.12], [0.235, 0.42, -1.12], 0.015, M.metal, STEEL, 6); b.pipe([[-0.20, 0.32, -0.95], [-0.1, 0.10, -1.05], [0.1, 0.10, -1.05], [0.20, 0.32, -0.95]], 0.012, M.metal, 0x55595e, 5);
  b.pipe([[-0.24, 0.34, 1.04], [-0.24, 0.62, 1.10], [0.24, 0.62, 1.10], [0.24, 0.34, 1.04]], 0.017, M.metal, STEEL, 7);
  // colchoneta
  b.rbox(-0.265, 0.09, -0.78, 0.265, 0.19, 0.98, 0.04, M.fabric, 0x3a4048);
  return geo(b);
}
/** Lona y correas sobre la persona tumbada (o material recogido si no hay nadie). */
export function sledCover(patient: boolean) {
  const b = new Builder();
  if (patient) {
    // manta: cubre de pecho a pies y se mete entre las bordas
    const N = 16, S = 12, id: number[] = [], H = (t: number) => 0.445 + 0.075 * Math.exp(-(((t - 0.10) / 0.2) ** 2)) - 0.03 * t + 0.055 * Math.exp(-(((t - 0.97) / 0.07) ** 2)), P = (i: number, k: number): P3 => { const t = i / N, a = k / S * 2 - 1, z = 0.36 - t * 1.26; return [a * (0.315 - 0.06 * t), 0.27 + (H(t) - 0.27) * Math.pow(Math.max(0, 1 - Math.abs(a) ** 2.6), 0.62) + 0.006 * Math.sin(i * 1.7 + k * 1.1), z]; };
    for (let i = 0; i <= N; i++) for (let k = 0; k <= S; k++) { const p = P(i, k), a = P(i, Math.min(S, k + 1)), c = P(i, Math.max(0, k - 1)), d = P(Math.min(N, i + 1), k), e = P(Math.max(0, i - 1), k), u = [a[0] - c[0], a[1] - c[1], a[2] - c[2]], v = [d[0] - e[0], d[1] - e[1], d[2] - e[2]]; id.push(b.vert(p, [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], 0xc4561a, M.fabric)); }
    for (let i = 0; i < N; i++) for (let k = 0; k < S; k++) { const a = id[i * (S + 1) + k], c = a + S + 1; b.tri(a, a + 1, c); b.tri(a + 1, c + 1, c); }
    for (const i of [2, 6.5, 11]) for (let k = 0; k < S; k++) { const p = P(i, k), q = P(i, k + 1); b.quad([p[0], p[1] + 0.007, p[2] + 0.022], [q[0], q[1] + 0.007, q[2] + 0.022], [q[0], q[1] + 0.007, q[2] - 0.022], [p[0], p[1] + 0.007, p[2] - 0.022], M.fabric, BLACK); }
  } else {
    b.tube([-0.2, 0.28, 0.62], [0.2, 0.28, 0.62], 0.10, M.fabric, 0xc4561a, 14); b.tube([-0.21, 0.28, 0.36], [0.21, 0.28, 0.36], 0.085, M.fabric, 0x5a636c, 14); b.rbox(-0.2, 0.19, -0.35, 0.2, 0.40, 0.12, 0.05, M.fabric, RED); b.quad([-0.08, 0.402, -0.03], [0.08, 0.402, -0.03], [0.08, 0.402, -0.19], [-0.08, 0.402, -0.19], M.sign, 0xffffff, SIGN.cross);
    for (const z of [0.62, 0.36, -0.12]) for (const s of [-1, 1]) b.tube([s * 0.31, 0.30, z], [s * 0.05, 0.395, z], 0.012, M.fabric, BLACK, 5);
  }
  return geo(b);
}

export function snowmobileGeometry(hull = RED) {
  const b = new Builder();
  // oruga y túnel
  const trk = (y0: number, y1: number, z0: number, z1: number) => { const p: P3[] = [], n = 7, r = (y1 - y0) / 2; for (let k = 0; k <= n; k++) { const a = -Math.PI / 2 + (k / n) * Math.PI; p.push([0, (y0 + y1) / 2 + Math.sin(a) * r, z1 + Math.cos(a) * r]); } for (let k = 0; k <= n; k++) { const a = Math.PI / 2 + (k / n) * Math.PI; p.push([0, (y0 + y1) / 2 + Math.sin(a) * r, z0 + Math.cos(a) * r]); } return p; };
  const t = trk(0.02, 0.36, -0.22, 1.18), w = 0.235;
  for (let i = 0; i < t.length; i++) { const p = t[i], q = t[(i + 1) % t.length]; b.quad([-w, p[1], p[2]], [w, p[1], p[2]], [w, q[1], q[2]], [-w, q[1], q[2]], M.rubber, 0x1d1f22); }
  for (const s of [-1, 1]) { const c = b.vert([s * w, 0.19, 0.48], [s, 0, 0], 0x0c0d0f, M.rubber), id = t.map((p) => b.vert([s * w, p[1], p[2]], [s, 0, 0], 0x1d1f22, M.rubber)); id.forEach((a, i) => { const q = id[(i + 1) % id.length]; s > 0 ? b.tri(c, a, q) : b.tri(c, q, a); }); for (const z of [-0.18, 0.14, 0.46, 0.80, 1.14]) b.tube([s * (w - 0.01), 0.16, z], [s * (w + 0.012), 0.16, z], z > 1 || z < -0.1 ? 0.125 : 0.085, M.metal, 0x5d6268, 14); }
  for (let k = 0; k < 22; k++) { const z = -0.2 + k * 0.066; b.box(-w, -0.008, z, w, 0.025, z + 0.018, M.rubber, 0x2a2d31); }
  b.loft([{ z: -0.35, y: 0.42, w: 0.27, u: 0.05, d: 0.08, r: 1 }, { z: 1.34, y: 0.42, w: 0.27, u: 0.05, d: 0.08, r: 1 }], M.metal, 0x34383d, 16); b.quad([-0.24, 0.10, 1.42], [0.24, 0.10, 1.42], [0.25, 0.40, 1.33], [-0.25, 0.40, 1.33], M.rubber, BLACK); b.quad([0.24, 0.10, 1.42], [-0.24, 0.10, 1.42], [-0.25, 0.40, 1.33], [0.25, 0.40, 1.33], M.rubber, BLACK);
  // carrocería: morro afilado, capó con nervio central, costados abiertos y paragolpes
  const hood: [number, number, number, number, number][] = [[-1.40, 0.40, 0.05, 0.03, 0.03], [-1.36, 0.41, 0.17, 0.06, 0.07], [-1.24, 0.43, 0.27, 0.11, 0.11], [-1.05, 0.455, 0.335, 0.175, 0.14], [-0.82, 0.48, 0.365, 0.25, 0.16], [-0.58, 0.51, 0.36, 0.305, 0.17], [-0.36, 0.54, 0.32, 0.33, 0.17], [-0.18, 0.56, 0.25, 0.30, 0.15], [0.02, 0.56, 0.18, 0.20, 0.12]];
  b.loft(hood.map(([z, y, ww, u, d]) => ({ z, y, w: ww, u, d })), M.sled, hull, 40);
  b.loft([[-1.14, 0.60, 0.05, 0.02], [-0.98, 0.665, 0.085, 0.045], [-0.7, 0.785, 0.10, 0.055], [-0.45, 0.855, 0.09, 0.04], [-0.32, 0.87, 0.05, 0.015]].map(([z, y, w2, u]) => ({ z, y, w: w2, u, d: 0.06 })), M.paint, BLACK, 16);
  for (const s of [-1, 1]) {
    // faro hundido, toma de aire con lamas, panel lateral y cruz
    b.loft([[-1.265, 0.03, 0.02], [-1.25, 0.095, 0.036], [-1.16, 0.115, 0.05]].map(([z, w2, u]) => ({ z, x: s * 0.150, y: 0.535 + (z + 1.265) * 0.35, w: w2, u, d: u })), M.glass, 0x14181d, 18); b.box(s * 0.150 - 0.055, 0.528, -1.272, s * 0.150 + 0.055, 0.548, -1.264, M.light, 0xd8d4c4);
    for (let k = 0; k < 4; k++) b.box(s * 0.345 - 0.014, 0.505 + k * 0.034, -0.52 + k * 0.012, s * 0.345 + 0.014, 0.518 + k * 0.034, -0.24 - k * 0.012, M.rubber, BLACK);
    const X = s * 0.372; b.quad(...(s > 0 ? [[X, 0.42, -0.62], [X, 0.42, -0.78], [X - 0.008, 0.58, -0.78], [X - 0.012, 0.58, -0.62]] : [[X, 0.42, -0.78], [X, 0.42, -0.62], [X + 0.012, 0.58, -0.62], [X + 0.008, 0.58, -0.78]]) as [P3, P3, P3, P3], M.sign, 0xffffff, SIGN.cross);
    b.pipe([[s * 0.10, 0.32, -1.42], [s * 0.24, 0.40, -1.44], [s * 0.30, 0.46, -1.30]], 0.015, M.metal, 0x23272c, 8);
    // rodillera, deflector de mano y retrovisor
    b.loft([[-0.22, 0.03, 0.09], [-0.08, 0.05, 0.14], [0.10, 0.045, 0.12], [0.22, 0.02, 0.06]].map(([z, w2, u]) => ({ z, x: s * 0.215, y: 0.60, w: w2, u, d: u * 1.2 })), M.rubber, 0x1d1f22, 12);
    b.loft([[-0.12, 0.02, 0.03], [-0.10, 0.09, 0.065], [-0.07, 0.10, 0.07]].map(([z, w2, u]) => ({ z, x: s * 0.33, y: 1.0, w: w2, u, d: u })), M.paint, 0x23272c, 14);
  }
  b.pipe([[-0.24, 0.40, -1.44], [0.24, 0.40, -1.44]], 0.015, M.metal, 0x23272c, 8);
  // parabrisas ahumado con reborde
  const ws: [P3[], P3[]] = [[], []]; for (let k = 0; k <= 14; k++) { const a = (k / 14 - 0.5) * 2.2; ws[0].push([Math.sin(a) * 0.30, 0.845 - 0.10 * a * a * 0.6, -0.27 - Math.cos(a) * 0.26]); ws[1].push([Math.sin(a) * 0.255, 1.20 - 0.14 * a * a * 0.6, -0.04 - Math.cos(a) * 0.17]); }
  for (let k = 0; k < 14; k++) { b.quad(ws[0][k + 1], ws[0][k], ws[1][k], ws[1][k + 1], M.glass, 0x0d1115); b.quad(ws[0][k], ws[0][k + 1], ws[1][k + 1], ws[1][k], M.glass, 0x0d1115); } b.pipe(ws[1], 0.008, M.rubber, BLACK, 6); b.pipe(ws[0], 0.010, M.rubber, BLACK, 6);
  // manillar, tablero
  b.pipe([[0, 0.70, -0.22], [0, 0.98, 0.0]], 0.022, M.metal, 0x34383d, 8); b.pipe([[-0.36, 1.0, 0.06], [-0.18, 1.01, -0.02], [0.18, 1.01, -0.02], [0.36, 1.0, 0.06]], 0.015, M.metal, 0x34383d, 8); for (const s of [-1, 1]) { b.tube([s * 0.25, 1.005, 0.01], [s * 0.38, 0.998, 0.068], 0.022, M.rubber, BLACK, 8); b.pipe([[s * 0.24, 1.0, 0.0], [s * 0.27, 1.0, -0.06], [s * 0.38, 0.99, -0.01]], 0.007, M.metal, STEEL, 5); } b.box(-0.10, 0.90, -0.17, 0.10, 0.92, -0.05, M.paint, BLACK); b.box(-0.07, 0.921, -0.15, 0.07, 0.925, -0.07, M.light, 0x23506e);
  // asiento largo, soporte trasero con caja sanitaria y luz de aviso
  b.loft([{ z: -0.02, y: 0.62, w: 0.10, u: 0.10, d: 0.13 }, { z: 0.10, y: 0.62, w: 0.165, u: 0.125, d: 0.15 }, { z: 0.55, y: 0.61, w: 0.18, u: 0.115, d: 0.15 }, { z: 0.72, y: 0.63, w: 0.175, u: 0.135, d: 0.17 }, { z: 0.90, y: 0.62, w: 0.13, u: 0.09, d: 0.14 }], M.fabric, BLACK, 20);
  b.rbox(-0.27, 0.50, 0.92, 0.27, 0.80, 1.36, 0.05, M.paint, 0x23272c); b.box(-0.272, 0.735, 0.95, 0.272, 0.745, 1.33, M.rubber, 0x0b0c0d); for (const s of [-1, 1]) { b.rbox(s * 0.16 - 0.03, 0.70, 1.355, s * 0.16 + 0.03, 0.78, 1.375, 0.01, M.metal, STEEL); b.tube([s * 0.30, 0.56, 0.98], [s * 0.30, 0.56, 1.30], 0.05, M.paint, s > 0 ? 0xa3170f : 0xb0851f, 12); } b.quad([-0.11, 0.56, 1.365], [0.11, 0.56, 1.365], [0.11, 0.78, 1.365], [-0.11, 0.78, 1.365], M.sign, 0xffffff, SIGN.cross); b.pipe([[-0.24, 0.47, 0.95], [-0.24, 0.90, 1.32], [0.24, 0.90, 1.32], [0.24, 0.47, 0.95]], 0.016, M.metal, BLACK, 7);
  b.tube([0.20, 0.88, 1.30], [0.20, 1.55, 1.34], 0.012, M.metal, 0x34383d, 6); b.tube([0.20, 1.55, 1.34], [0.20, 1.65, 1.34], 0.045, M.light, 0xff9320, 12); b.box(-0.24, 0.40, 1.365, -0.10, 0.45, 1.375, M.light, 0xc01208); b.box(0.10, 0.40, 1.365, 0.24, 0.45, 1.375, M.light, 0xc01208);
  // estribos
  for (const s of [-1, 1]) { b.box(s > 0 ? 0.25 : -0.40, 0.245, -0.30, s > 0 ? 0.40 : -0.25, 0.27, 1.10, M.metal, 0x34383d); b.pipe([[s * 0.40, 0.26, 1.10], [s * 0.40, 0.29, -0.28], [s * 0.36, 0.48, -0.42]], 0.016, M.metal, BLACK, 6);
    // tren delantero y esquís
    b.pipe([[s * 0.20, 0.42, -0.78], [s * 0.50, 0.26, -0.82]], 0.02, M.metal, 0x34383d, 7); b.pipe([[s * 0.20, 0.34, -0.60], [s * 0.50, 0.24, -0.82]], 0.017, M.metal, 0x34383d, 7); b.tube([s * 0.28, 0.58, -0.75], [s * 0.47, 0.28, -0.82], 0.034, M.metal, 0x23272c, 12); for (let k = 0; k < 7; k++) { const t = 0.12 + k * 0.11; b.tube([s * (0.28 + 0.19 * t), 0.58 - 0.30 * t, -0.75 - 0.07 * t], [s * (0.28 + 0.19 * (t + 0.05)), 0.58 - 0.30 * (t + 0.05), -0.75 - 0.07 * (t + 0.05)], 0.048, M.metal, 0x8e1710, 12, 0.048, false); } void 0; b.tube([s * 0.51, 0.38, -0.84], [s * 0.53, 0.06, -0.80], 0.024, M.metal, 0x34383d, 8);
    const sk: [number, number, number][] = [[-1.52, 0.20, 0.05], [-1.42, 0.10, 0.075], [-1.26, 0.035, 0.082], [-1.0, 0.012, 0.085], [-0.45, 0.012, 0.085], [-0.34, 0.03, 0.07]]; for (let i = 0; i < sk.length - 1; i++) { const [z0, y0, w0] = sk[i], [z1, y1, w1] = sk[i + 1], x = s * 0.53; b.quad([x - w0, y0 + 0.02, z0], [x - w1, y1 + 0.02, z1], [x + w1, y1 + 0.02, z1], [x + w0, y0 + 0.02, z0], M.gloss, BLACK); b.quad([x + w0, y0, z0], [x + w1, y1, z1], [x - w1, y1, z1], [x - w0, y0, z0], M.gloss, BLACK); for (const e of [-1, 1]) b.tube([x + e * w0, y0 + 0.01, z0], [x + e * w1, y1 + 0.01, z1], 0.013, M.rubber, hull, 5, 0.013, false); }
    b.pipe([[s * 0.53, 0.19, -1.50], [s * 0.53, 0.22, -1.30], [s * 0.53, 0.05, -1.08]], 0.011, M.metal, hull, 6); }
  // enganche alto para las varas de la camilla
  b.tube([0, 0.36, 1.54], [0, 0.88, 1.56], 0.022, M.metal, 0x34383d, 8); b.tube([-0.31, 0.86, 1.56], [0.31, 0.86, 1.56], 0.018, M.metal, 0x34383d, 8);
  b.tube([0, 0.36, 1.34], [0, 0.36, 1.56], 0.022, M.metal, STEEL, 8);
  return geo(b);
}

/** Helicóptero ligero de rescate con rotor de cola carenado. Devuelve fuselaje, rotor y disco. */
export function helicopterGeometry() {
  const b = new Builder(), CARB = 0x1c1f23, PRIM = 0x6f7478;
  // fuselaje: sección casi cuadrada con hombros, morro corto y caído, y viga alta
  const st: [number, number, number, number, number, number][] = [ // z, centro, semiancho, arriba, abajo, cuadratura 0..1
    [-2.94, 1.36, 0.05, 0.04, 0.04, 0], [-2.90, 1.37, 0.24, 0.13, 0.15, 0], [-2.76, 1.40, 0.45, 0.28, 0.30, 0.1], [-2.52, 1.45, 0.62, 0.46, 0.44, 0.2], [-2.20, 1.51, 0.75, 0.67, 0.55, 0.35], [-1.85, 1.56, 0.84, 0.83, 0.62, 0.5], [-1.40, 1.60, 0.90, 0.91, 0.67, 0.6], [-0.80, 1.62, 0.925, 0.92, 0.69, 0.65],
    [0.0, 1.62, 0.93, 0.92, 0.69, 0.65], [0.8, 1.63, 0.91, 0.91, 0.69, 0.6], [1.35, 1.68, 0.83, 0.86, 0.66, 0.5], [1.85, 1.80, 0.67, 0.74, 0.57, 0.4], [2.30, 1.94, 0.47, 0.58, 0.43, 0.3], [2.75, 2.05, 0.31, 0.42, 0.30, 0.2], [3.4, 2.13, 0.235, 0.31, 0.225, 0.15], [4.6, 2.22, 0.185, 0.24, 0.18, 0.1], [5.55, 2.29, 0.14, 0.19, 0.15, 0]];
  const N = 44, fine: typeof st = []; // spline de Catmull-Rom entre secciones: sin facetas a lo largo
  for (let i = 0; i < st.length - 1; i++) { const [a, c, d, e] = [st[Math.max(0, i - 1)], st[i], st[i + 1], st[Math.min(st.length - 1, i + 2)]], n = i < 2 ? 2 : 3; for (let k = 0; k < n; k++) { const t = k / n; fine.push(c.map((_, j) => j ? 0.5 * (2 * c[j] + (d[j] - a[j]) * t + (2 * a[j] - 5 * c[j] + 4 * d[j] - e[j]) * t * t + (3 * c[j] - a[j] - 3 * d[j] + e[j]) * t ** 3) : c[0] + (d[0] - c[0]) * t) as (typeof st)[0]); } } fine.push(st[st.length - 1]);
  const pt = (i: number, k: number): P3 => { const [z, y, w, u, d, q] = fine[Math.max(0, Math.min(fine.length - 1, i))], a = (k / N) * 6.28319, e = 1 - 0.42 * Math.max(0, q), c = Math.cos(a), s = Math.sin(a), X = Math.sign(c) * Math.abs(c) ** e, Y2 = Math.sign(s) * Math.abs(s) ** e; return [X * w, y + Y2 * (s > 0 ? u : d), z]; };
  const id: number[][] = fine.map((_, i) => Array.from({ length: N }, (_, k) => { const l = pt(i, k - 1), r = pt(i, k + 1), f = pt(i + 1, k), g = pt(i - 1, k), t = [r[0] - l[0], r[1] - l[1], r[2] - l[2]], v = [f[0] - g[0], f[1] - g[1], f[2] - g[2]]; return b.vert(pt(i, k), i ? [t[1] * v[2] - t[2] * v[1], t[2] * v[0] - t[0] * v[2], t[0] * v[1] - t[1] * v[0]] : [0, 0, -1], 0xffffff, M.heli); }));
  for (let i = 0; i < id.length - 1; i++) for (let k = 0; k < N; k++) { const q = (k + 1) % N; b.tri(id[i][k], id[i][q], id[i + 1][k]); b.tri(id[i][q], id[i + 1][q], id[i + 1][k]); }
  // carenado de motores: tomas con rejilla, escapes gemelos y tapa de transmisión
  b.loft([[-1.30, 2.44, 0.20, 0.06], [-1.05, 2.50, 0.42, 0.17], [-0.6, 2.53, 0.55, 0.28], [0.1, 2.54, 0.60, 0.35], [0.8, 2.52, 0.58, 0.34], [1.4, 2.44, 0.48, 0.27], [1.95, 2.32, 0.30, 0.16], [2.35, 2.24, 0.14, 0.06]].map(([z, y, w, u]) => ({ z, y, w, u, d: 0.28 })), M.paint, 0x8e1710, 30);
  for (const s of [-1, 1]) {
    b.rbox(s * 0.50 - 0.09, 2.52, -0.62, s * 0.50 + 0.09, 2.76, -0.12, 0.04, M.paint, CARB); for (let k = 0; k < 6; k++) b.box(s * 0.595 - 0.004, 2.55 + k * 0.033, -0.57, s * 0.595 + 0.004, 2.562 + k * 0.033, -0.17, M.metal, PRIM);
    b.pipe([[s * 0.26, 2.72, 1.05], [s * 0.36, 2.78, 1.45], [s * 0.50, 2.80, 1.72]], 0.115, M.metal, 0x3b3733, 16); b.tube([s * 0.485, 2.80, 1.69], [s * 0.505, 2.80, 1.73], 0.085, M.paint, 0x060606, 14);
    // junta y raíl de la puerta corredera, estribo y asidero
    b.tube([s * 0.905, 2.30, -0.45], [s * 0.86, 2.30, 1.55], 0.018, M.metal, PRIM, 6); b.tube([s * 0.955, 1.62, -0.52], [s * 0.955, 1.98, -0.52], 0.012, M.rubber, BLACK, 6);
    b.box(s * 1.02 - 0.10, 0.60, -1.25, s * 1.02 + 0.10, 0.63, 0.55, M.metal, CARB); for (const z of [-1.1, 0.4]) b.pipe([[s * 1.0, 0.61, z], [s * 0.80, 0.96, z]], 0.014, M.metal, CARB, 6);
    // cruz de rescate en el portón
    const X = s * 0.934; b.quad(...(s > 0 ? [[X, 1.14, 1.0], [X - 0.012, 1.14, 0.64], [X - 0.004, 1.42, 0.64], [X - 0.004, 1.42, 1.0]].map(([x, y, z]) => [x, y, z - 0.35]) : [[X, 1.14, 0.29], [X, 1.14, 0.65], [X + 0.004, 1.42, 0.65], [X + 0.004, 1.42, 0.29]]) as [P3, P3, P3, P3], M.sign, 0xffffff, SIGN.cross);
    // luces de posición, espejo y cortacables
    b.tube([s * 1.12, 2.42, 4.78], [s * 1.12, 2.42, 4.84], 0.028, M.light, s < 0 ? 0xff2a14 : 0x1fd060, 8); b.pipe([[s * 0.42, 1.12, -2.55], [s * 0.60, 0.98, -2.72]], 0.010, M.metal, CARB, 5); b.rbox(s * 0.62 - 0.08, 0.93, -2.78, s * 0.62 + 0.08, 1.03, -2.74, 0.015, M.glass, 0x202830);
    // limpiaparabrisas
    b.pipe([[s * 0.10, 1.70, -2.60], [s * 0.42, 1.93, -2.30]], 0.007, M.rubber, BLACK, 5);
  }
  b.pipe([[0, 2.36, -1.98], [0, 2.62, -2.10], [0, 2.72, -2.02]], 0.014, M.metal, CARB, 6); b.pipe([[0, 1.05, -2.62], [0, 0.80, -2.78], [0, 0.74, -2.66]], 0.014, M.metal, CARB, 6);
  // mástil: carenado, plato oscilante, bielas de paso y cabeza
  b.loft([[-0.55, 0.15], [-0.35, 0.30], [0.1, 0.36], [0.6, 0.30], [0.95, 0.12]].map(([z, w]) => ({ z, y: 2.86, w, u: 0.14, d: 0.1 })), M.paint, 0x8e1710, 20);
  b.tube([0, 2.9, 0.1], [0, 3.50, 0.1], 0.062, M.metal, PRIM, 14); b.tube([0, 3.08, 0.1], [0, 3.13, 0.1], 0.20, M.metal, 0x474c51, 18); b.tube([0, 3.14, 0.1], [0, 3.17, 0.1], 0.17, M.metal, PRIM, 18); for (let k = 0; k < 4; k++) { const a = (k / 4) * 6.283 + 0.4; b.tube([Math.cos(a) * 0.17, 3.15, 0.1 + Math.sin(a) * 0.17], [Math.cos(a) * 0.20, 3.38, 0.1 + Math.sin(a) * 0.20], 0.012, M.metal, PRIM, 6); }
  // grúa de rescate a la derecha: brazo, cabrestante, cable y gancho
  b.pipe([[0.62, 2.62, -0.30], [1.02, 2.72, -0.42], [1.26, 2.66, -0.48]], 0.04, M.metal, 0xb9bcc0, 10); b.tube([0.66, 2.66, -0.42], [0.66, 2.66, -0.12], 0.085, M.metal, 0x474c51, 14); b.tube([1.24, 2.66, -0.48], [1.24, 2.34, -0.48], 0.006, M.metal, CARB, 5); b.tube([1.24, 2.34, -0.48], [1.24, 2.24, -0.48], 0.022, M.metal, 0xc9932b, 8); b.pipe([[1.24, 2.24, -0.48], [1.27, 2.19, -0.48], [1.24, 2.15, -0.48], [1.215, 2.18, -0.48]], 0.009, M.metal, PRIM, 6);
  // carenado del rotor de cola: anillo perfilado, palas y árbol
  const fz = 6.10, fy = 2.36, R = 0.52, RO = 0.76, seg = 44, prof: [number, number][] = [[RO, 0], [RO - 0.03, 0.075], [RO - 0.12, 0.115], [R + 0.05, 0.13], [R, 0.115], [R - 0.012, 0.06], [R - 0.012, -0.06], [R, -0.115], [R + 0.05, -0.13], [RO - 0.12, -0.115], [RO - 0.03, -0.075]];
  const rg: number[][] = []; for (let k = 0; k <= seg; k++) { const a = (k / seg) * 6.28319; rg.push(prof.map(([r, x], j) => { const [r0, x0] = prof[(j + prof.length - 1) % prof.length], [r1, x1] = prof[(j + 1) % prof.length], nr = -(x1 - x0), nx = r1 - r0, sg = -1; return b.vert([x, fy + Math.sin(a) * r, fz + Math.cos(a) * r], [nx * sg, Math.sin(a) * nr * sg, Math.cos(a) * nr * sg], j >= 4 && j <= 7 ? 0x9a9c9c : 0x8e1710, M.paint); })); }
  for (let k = 0; k < seg; k++) for (let j = 0; j < prof.length; j++) { const q = (j + 1) % prof.length; b.tri(rg[k][j], rg[k + 1][j], rg[k][q]); b.tri(rg[k][q], rg[k + 1][j], rg[k + 1][q]); b.tri(rg[k][j], rg[k][q], rg[k + 1][j]); b.tri(rg[k][q], rg[k + 1][q], rg[k + 1][j]); }
  for (let k = 0; k < 11; k++) { const a = (k / 11) * 6.2832 + 0.05 * Math.sin(k * 2.3), c = Math.cos(a), s = Math.sin(a), p = (r: number, w: number, x: number): P3 => [x, fy + s * r + c * w, fz + c * r - s * w]; for (const f of [1, -1]) { const q: P3[] = [p(0.12, -0.035, 0.03), p(0.5, -0.042, 0.018), p(0.5, 0.042, -0.018), p(0.12, 0.035, -0.03)]; b.quad(...((f > 0 ? q : q.reverse()) as [P3, P3, P3, P3]), M.metal, 0x3b4046); } }
  b.tube([-0.09, fy, fz], [0.09, fy, fz], 0.13, M.metal, 0x474c51, 18); for (const a of [0.5, 2.6, 4.7]) b.tube([-0.06, fy, fz], [-0.06, fy + Math.sin(a) * 0.53, fz + Math.cos(a) * 0.53], 0.022, M.metal, 0x474c51, 6);
  // deriva en flecha, perfilada, y estabilizador con placas
  const foil = (p0: P3, c0: number, p1: P3, c1: number, th: number, vert: boolean, col: number) => { const pr = [[0, 0], [0.08, 0.7], [0.3, 1], [0.65, 0.62], [1, 0.06], [0.65, -0.62], [0.3, -1], [0.08, -0.7]], ring = (p: P3, c: number) => pr.map(([u, v], j) => { const [u0, v0] = pr[(j + 7) % 8], [u1, v1] = pr[(j + 1) % 8], nx = -(u1 - u0) * c, nz = (v1 - v0) * th, h = v * th * c; return b.vert(vert ? [p[0] + h, p[1], p[2] + u * c] : [p[0], p[1] + h, p[2] + u * c], vert ? [-nx, 0, -nz] : [0, -nx, -nz], col, M.paint); }); const A = ring(p0, c0), B = ring(p1, c1); for (let j = 0; j < 8; j++) { const q = (j + 1) % 8; b.tri(A[j], A[q], B[j]); b.tri(A[q], B[q], B[j]); b.tri(A[j], B[j], A[q]); b.tri(A[q], B[j], B[q]); } for (const e of [A, B]) for (let j = 1; j < 7; j++) { b.tri(e[0], e[j], e[j + 1]); b.tri(e[0], e[j + 1], e[j]); } };
  foil([0, 2.98, 5.72], 0.86, [0, 3.98, 6.42], 0.52, 0.065, true, 0x8e1710); b.tube([0, 3.98, 6.62], [0, 4.05, 6.62], 0.035, M.light, 0xff2010, 10); b.pipe([[0, 1.62, 6.0], [0, 1.44, 6.18], [0, 1.46, 6.36]], 0.018, M.metal, CARB, 6);
  for (const s of [-1, 1]) { foil([s * 0.12, 2.34, 4.62], 0.46, [s * 1.10, 2.34, 4.68], 0.38, 0.06, false, 0xcfcdc6); foil([s * 1.10, 2.10, 4.70], 0.36, [s * 1.10, 2.62, 4.60], 0.42, 0.05, true, 0x8e1710); }
  // antenas y luz anticolisión en la panza
  b.quad([0, 2.38, 3.3], [0, 2.38, 3.55], [0, 2.66, 3.62], [0, 2.66, 3.50], M.paint, 0xdddbd4); b.quad([0, 2.38, 3.55], [0, 2.38, 3.3], [0, 2.66, 3.50], [0, 2.66, 3.62], M.paint, 0xdddbd4); b.tube([0, 0.94, 0.6], [0, 0.88, 0.6], 0.05, M.light, 0xff2010, 10);
  // foco, cámara estabilizada y tren de patines con arcos
  b.tube([0.42, 0.98, -2.05], [0.42, 0.86, -2.05], 0.035, M.metal, CARB, 8); b.tube([0.42, 0.78, -1.98], [0.42, 0.78, -2.20], 0.115, M.metal, CARB, 16); b.tube([0.42, 0.78, -2.20], [0.42, 0.78, -2.205], 0.095, M.light, 0xb8b4a6, 16);
  b.loft([[-0.13, 0.3], [-0.09, 0.8], [0, 1], [0.09, 0.8], [0.13, 0.3]].map(([dz, k]) => ({ z: -2.12 + dz, x: -0.40, y: 0.80, w: 0.13 * k, u: 0.13 * k, d: 0.13 * k })), M.gloss, CARB, 16); b.tube([-0.40, 0.90, -2.12], [-0.40, 1.02, -2.12], 0.05, M.metal, CARB, 10);
  const arc = (z: number) => { const p: P3[] = []; for (let k = 0; k <= 14; k++) { const t = k / 14 * 2 - 1, a = Math.abs(t); p.push([Math.sign(t) * (1.16 * Math.min(1, a * 1.12) ** 0.9), 0.96 - 0.89 * a ** 3.2, z]); } return p; };
  for (const z of [-1.15, 0.85]) b.pipe(arc(z), 0.042, M.metal, CARB, 10);
  for (const s of [-1, 1]) { const x = s * 1.16; b.pipe([[x, 0.36, -2.36], [x, 0.22, -2.26], [x, 0.11, -2.06], [x, 0.06, -1.78], [x, 0.055, -1.4], [x, 0.055, 1.95]], 0.052, M.metal, 0x34383d, 12); for (const z of [-1.15, 0.85]) b.tube([x, 0.055, z - 0.14], [x, 0.055, z + 0.14], 0.066, M.metal, CARB, 12); b.rbox(x - 0.15, 0.005, 1.15, x + 0.15, 0.03, 1.75, 0.01, M.paint, CARB); } // zapatas de nieve

  // rotor: manguitos, palas con cuerda ancha, torsión y puntas en flecha
  const r = new Builder(); r.tube([0, -0.06, 0], [0, 0.10, 0], 0.15, M.metal, 0x474c51, 18); r.tube([0, 0.10, 0], [0, 0.15, 0], 0.10, M.metal, PRIM, 16);
  for (let k = 0; k < 4; k++) { r.at(0, 0, 0, (k / 4) * Math.PI * 2); r.loft([[-0.80, 0.055, 0.03], [-0.55, 0.075, 0.045], [-0.25, 0.085, 0.055], [-0.10, 0.10, 0.06]].map(([z, w, u]) => ({ z, y: 0, w, u, d: u })), M.metal, 0x34383d, 12); r.tube([0.11, -0.01, -0.55], [0.11, -0.01, -0.34], 0.022, M.metal, PRIM, 8);
    const S = 12, sec = (i: number): [P3, P3, P3, P3] => { const t = i / S, z = -0.72 - t * 4.42, dr = -0.30 * t ** 1.9, c = i === 0 ? 0.08 : 0.165 * (t > 0.92 ? 0.72 : 1), sw = t > 0.92 ? 0.06 : 0, tw = 0.03 * (1 - t); return [[-c + sw, dr - tw, z], [-c * 0.3 + sw, dr + 0.016 - tw * 0.3, z], [c + sw, dr + tw, z], [-c * 0.3 + sw, dr - 0.012 - tw * 0.3, z]]; };
    for (let i = 0; i < S; i++) { const a = sec(i), c = sec(i + 1), col = i === S - 1 ? 0xb5321a : i === S - 2 ? 0xd9d6cf : 0x23262a; for (let j = 0; j < 4; j++) { const q = (j + 1) % 4; r.quad(a[j], c[j], c[q], a[q], M.paint, col); r.quad(a[q], c[q], c[j], a[j], M.paint, col); } } } r.at();
  const d = new Builder(), c = d.vert([0, 0, 0], [0, 1, 0], 0, 0), n = 40, idd: number[] = []; for (let i = 0; i <= n; i++) idd.push(d.vert([Math.cos((i / n) * 6.2832) * 5.15, -0.1, Math.sin((i / n) * 6.2832) * 5.15], [0, 1, 0], 0, 0)); for (let i = 0; i < n; i++) d.tri(c, idd[i + 1], idd[i]);
  return { body: geo(b), rotor: geo(r), disc: geo(d), hub: 3.46, hubZ: 0.1 };
}
export type HeliGeometry = ReturnType<typeof helicopterGeometry>;
void THREE;
